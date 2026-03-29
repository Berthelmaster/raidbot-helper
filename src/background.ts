import { getCapturedSimc, getProfiles, getSettings, saveCapturedSimc } from './shared/storage';
import type {
  CapturedSimc,
  PageStatus,
  RaidbotsMessage,
  RunProfileRequest,
  RunProfileResponse
} from './shared/types';

const DROPTIMIZER_URL = 'https://www.raidbots.com/simbot/droptimizer';

function sendMessageToTab<T>(tabId: number, message: RaidbotsMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      if (
        response &&
        typeof response === 'object' &&
        'ok' in response &&
        response.ok === false &&
        'error' in response
      ) {
        reject(new Error(String(response.error)));
        return;
      }

      resolve(response as T);
    });
  });
}

function createTab(url: string, active: boolean): Promise<chrome.tabs.Tab> {
  return new Promise((resolve, reject) => {
    chrome.tabs.create({ url, active }, (tab) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      if (!tab?.id) {
        reject(new Error('Chrome created a tab without an id.'));
        return;
      }

      resolve(tab);
    });
  });
}

function waitForTabComplete(tabId: number, timeoutMs = 30000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(handleUpdated);
      reject(new Error(`Tab ${tabId} did not finish loading before timeout.`));
    }, timeoutMs);

    function cleanup(): void {
      clearTimeout(timeoutId);
      chrome.tabs.onUpdated.removeListener(handleUpdated);
    }

    function handleUpdated(updatedTabId: number, changeInfo: { status?: string }): void {
      if (updatedTabId !== tabId || changeInfo.status !== 'complete') {
        return;
      }

      cleanup();
      resolve();
    }

    chrome.tabs.get(tabId, (tab) => {
      const error = chrome.runtime.lastError;

      if (error) {
        cleanup();
        reject(new Error(error.message));
        return;
      }

      if (tab.status === 'complete') {
        cleanup();
        resolve();
        return;
      }

      chrome.tabs.onUpdated.addListener(handleUpdated);
    });
  });
}

async function sendMessageWithRetry<T>(
  tabId: number,
  message: RaidbotsMessage,
  attempts = 10,
  delayMs = 500
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await sendMessageToTab<T>(tabId, message);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError || new Error('Failed to reach the content script.');
}

async function ensureDefaults(): Promise<void> {
  await Promise.all([getSettings(), getProfiles()]);
}

function buildCaptureRecord(text: string, tabId: number | null, sourceUrl: string): CapturedSimc {
  return {
    text,
    capturedAt: Date.now(),
    sourceTabId: tabId,
    sourceUrl
  };
}

async function getUsableSimc(originTabId: number): Promise<{ simcText: string; pageStatus: PageStatus }> {
  const pageStatus = await sendMessageWithRetry<PageStatus>(originTabId, {
    type: 'raidbots:get-page-status'
  });

  if (!pageStatus.isSupportedPage) {
    throw new Error('Open Raidbots Droptimizer before launching a profile.');
  }

  try {
    return await sendMessageWithRetry<{ simcText: string; pageStatus: PageStatus }>(originTabId, {
      type: 'raidbots:capture-simc'
    });
  } catch {
    const storedSimc = await getCapturedSimc();

    if (!storedSimc?.text.trim()) {
      throw new Error('No SimC was found on the page and no saved manual SimC snapshot exists.');
    }

    return {
      simcText: storedSimc.text,
      pageStatus
    };
  }
}

async function runProfile(payload: RunProfileRequest): Promise<RunProfileResponse> {
  const settings = await getSettings();
  const profiles = await getProfiles();
  const profile = profiles.find((entry) => entry.id === payload.profileId && entry.enabled);

  if (!settings.enabled) {
    throw new Error('The extension is currently disabled in settings.');
  }

  if (!profile) {
    throw new Error('Choose an enabled profile before running a batch.');
  }

  if (!profile.runs.length) {
    throw new Error('The selected profile does not contain any runs.');
  }

  const sourcePage = await getUsableSimc(payload.originTabId);

  await saveCapturedSimc(
    buildCaptureRecord(
      sourcePage.simcText,
      payload.originTabId,
      `${DROPTIMIZER_URL}`
    )
  );

  const failures: string[] = [];
  const runId = `run-${Date.now()}`;

  await Promise.all(
    profile.runs.map(async (run, index) => {
      try {
        const createdTab = await createTab(DROPTIMIZER_URL, settings.openTabsInBackground ? false : index === 0);
        await waitForTabComplete(createdTab.id!);
        await sendMessageWithRetry(createdTab.id!, {
          type: 'raidbots:apply-run-job',
          payload: {
            simcText: sourcePage.simcText,
            run
          }
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${run.label}: ${message}`);
      }
    })
  );

  return {
    runId,
    launchedTabs: profile.runs.length - failures.length,
    totalRuns: profile.runs.length,
    failures
  };
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureDefaults();
});

chrome.runtime.onMessage.addListener((message: RaidbotsMessage, _sender, sendResponse) => {
  if (message?.type !== 'raidbots:run-profile') {
    return false;
  }

  void (async () => {
    try {
      sendResponse(await runProfile(message.payload));
    } catch (error) {
      sendResponse({
        runId: `run-${Date.now()}`,
        launchedTabs: 0,
        totalRuns: 0,
        failures: [error instanceof Error ? error.message : String(error)]
      } satisfies RunProfileResponse);
    }
  })();

  return true;
});

export {};