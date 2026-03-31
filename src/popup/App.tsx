import { useEffect, useState } from 'react';
import {
  getProfiles,
  getSettings,
  updateSettings
} from '../shared/storage';
import type {
  ExtensionSettings,
  RaidbotsMessage,
  RunProfileResponse,
  SavedProfile
} from '../shared/types';

interface ActiveTabState {
  id: number | null;
  title: string;
  url: string;
  isSupportedPage: boolean;
}

function formatRunSummary(
  run: Pick<SavedRun, 'sourceLabel' | 'raidDifficulty' | 'dungeonName' | 'dungeonLevel' | 'extraSelections'>
): string {
  return [run.sourceLabel, run.raidDifficulty, run.dungeonName, run.dungeonLevel, ...run.extraSelections]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(' | ');
}

function getActiveTab(): Promise<ActiveTabState> {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      const tab = tabs[0];
      const url = tab?.url || '';

      resolve({
        id: tab?.id ?? null,
        title: tab?.title || 'Current tab',
        url,
        isSupportedPage:
          url.startsWith('https://www.raidbots.com/simbot/droptimizer') &&
          /^https:\/\/www\.raidbots\.com\/simbot\/droptimizer/.test(url)
      });
    });
  });
}

function sendTabMessage<T>(tabId: number, message: RaidbotsMessage): Promise<T> {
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

function sendRuntimeMessage<T>(message: RaidbotsMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(response as T);
    });
  });
}

export default function App() {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTabState | null>(null);
  const [profiles, setProfiles] = useState<SavedProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [statusMessage, setStatusMessage] = useState('Loading Raidbots control panel...');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [nextSettings, nextActiveTab, nextProfiles] = await Promise.all([
        getSettings(),
        getActiveTab(),
        getProfiles()
      ]);

      setSettings(nextSettings);
      setActiveTab(nextActiveTab);
      setProfiles(nextProfiles);
      setSelectedProfileId(nextProfiles.find((profile) => profile.enabled)?.id || nextProfiles[0]?.id || '');

      if (nextActiveTab.id && nextActiveTab.isSupportedPage) {
        setStatusMessage('Droptimizer detected. Launch a profile when ready.');
        return;
      }

      setStatusMessage('Open Raidbots Droptimizer to use the automation actions.');
    })();
  }, []);

  async function handleToggleEnabled(): Promise<void> {
    if (!settings) {
      return;
    }

    setIsBusy(true);

    try {
      const nextSettings = await updateSettings({ enabled: !settings.enabled });
      setSettings(nextSettings);
      setStatusMessage(
        nextSettings.enabled ? 'Automation enabled for Droptimizer.' : 'Automation paused.'
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function runSelectedProfile(): Promise<void> {
    if (!activeTab?.id || !activeTab.isSupportedPage) {
      setStatusMessage('Open Raidbots Droptimizer before launching a profile.');
      return;
    }

    if (!selectedProfileId) {
      setStatusMessage('Choose a profile before launching a batch.');
      return;
    }

    setIsBusy(true);

    try {
      const response = await sendRuntimeMessage<RunProfileResponse>({
        type: 'raidbots:run-profile',
        payload: {
          originTabId: activeTab.id,
          profileId: selectedProfileId
        }
      });

      if (response.failures.length) {
        setStatusMessage(
          `Launched ${response.launchedTabs}/${response.totalRuns} run tab(s). ${response.failures.join(' | ')}`
        );
      } else {
        setStatusMessage(`Opened ${response.launchedTabs} Droptimizer tab(s) from the selected profile.`);
      }
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsBusy(false);
    }
  }

  function openOptions(): void {
    chrome.runtime.openOptionsPage();
  }

  const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId) || null;

  if (!settings || !activeTab) {
    return (
      <main className="popup-shell loading-state">
        <div className="panel">
          <p className="eyebrow">Forging the toolset</p>
          <h1>Loading Raidbots helper...</h1>
        </div>
      </main>
    );
  }

  return (
    <main className="popup-shell">
      <section className="panel hero-panel">
        <p className="eyebrow">Raidbots Droptimizer</p>
        <h1>Store a whole weekly loot plan and open every run with one click.</h1>
        <p className="lede">
          Profiles can combine raids, Mythic+ runs, and any extra chained selections Raidbots asks for.
        </p>
        <div className="pill-row">
          <span className="pill">{settings.enabled ? 'Automation ready' : 'Paused'}</span>
          <span className={`pill ${activeTab.isSupportedPage ? 'pill-on' : 'pill-off'}`}>
            {activeTab.isSupportedPage ? 'Droptimizer detected' : 'Wrong tab'}
          </span>
        </div>
      </section>

      <section className="panel status-panel">
        <div>
          <p className="label">Current tab</p>
          <strong>{activeTab.title}</strong>
          <p className="subcopy">{activeTab.url || 'No active tab URL available.'}</p>
        </div>
      </section>

      <section className="panel source-panel">
        <div className="section-head">
          <div>
            <p className="label">Run profiles</p>
            <strong>{profiles.length ? 'Choose one profile to launch' : 'No profiles saved yet'}</strong>
          </div>
          <button className="link-button" onClick={openOptions}>
            Manage profiles
          </button>
        </div>
        {profiles.length ? (
          <>
            <select
              className="profile-select"
              value={selectedProfileId}
              onChange={(event) => setSelectedProfileId(event.target.value)}
            >
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name} ({profile.runs.length} runs)
                </option>
              ))}
            </select>
            <div className="source-list">
              {selectedProfile?.runs.map((run) => (
                <div className="source-item" key={run.id}>
                  <span>
                    <strong>{run.label}</strong>
                    <small>{formatRunSummary(run)}</small>
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="subcopy">Create a profile in the options page and add all the runs you want to open together.</p>
        )}
      </section>

      <section className="panel actions-panel">
        <button className="primary-button" onClick={() => void runSelectedProfile()} disabled={isBusy || !settings.enabled || !activeTab.isSupportedPage || !selectedProfileId}>
          Open profile tabs
        </button>
        <button className="secondary-button" onClick={() => void handleToggleEnabled()} disabled={isBusy}>
          {settings.enabled ? 'Pause automation' : 'Resume automation'}
        </button>
        <p className="status-banner">{statusMessage}</p>
      </section>
    </main>
  );
}