import type { ApplyRunJob, PageStatus, RaidbotsMessage } from './shared/types';

const DROPTIMIZER_PATH = '/simbot/droptimizer';

interface CapturedSimcSnapshot {
  text: string;
  capturedAt: number;
  sourceTabId: number | null;
  sourceUrl: string;
}

function isSupportedPage(): boolean {
  return window.location.hostname === 'www.raidbots.com' && window.location.pathname === DROPTIMIZER_PATH;
}

function isVisible(element: Element): boolean {
  const htmlElement = element as HTMLElement;
  return !!(htmlElement.offsetWidth || htmlElement.offsetHeight || htmlElement.getClientRects().length);
}

function normalizeText(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function getCandidateTextareas(): HTMLTextAreaElement[] {
  return Array.from(document.querySelectorAll('textarea')).filter(isVisible);
}

function findNearbyHeading(pattern: RegExp): HTMLElement | null {
  const candidates = Array.from(
    document.querySelectorAll('h1, h2, h3, h4, h5, h6, label, legend, strong, p, span, div')
  );

  return (
    candidates.find((candidate) => isVisible(candidate) && pattern.test(candidate.textContent || '')) || null
  ) as HTMLElement | null;
}

function findSimcTextarea(): HTMLTextAreaElement | null {
  const candidates = getCandidateTextareas();
  const directMatch = candidates.find((textarea) => {
    const descriptor = normalizeText(
      [
        textarea.id,
        textarea.name,
        textarea.placeholder,
        textarea.getAttribute('aria-label'),
        textarea.getAttribute('data-testid')
      ].join(' ')
    );

    return descriptor.includes('simc') || descriptor.includes('simulationcraft');
  });

  if (directMatch) {
    return directMatch;
  }

  const heading = findNearbyHeading(/load from simc addon/i);
  if (!heading) {
    return candidates[0] || null;
  }

  return (
    candidates
      .map((textarea) => ({
        textarea,
        distance: Math.abs(textarea.getBoundingClientRect().top - heading.getBoundingClientRect().top)
      }))
      .sort((left, right) => left.distance - right.distance)[0]?.textarea || null
  );
}

function getSourceHints(): string[] {
  return Array.from(
    document.querySelectorAll('select option, [role="option"], button, [role="button"], div, span')
  )
    .filter(isVisible)
    .map((option) => option.textContent?.trim() || '')
    .filter((text) => text.length > 0)
    .filter((text, index, values) => values.indexOf(text) === index)
    .slice(0, 20);
}

function buildPageStatus(): PageStatus {
  const textarea = findSimcTextarea();
  return {
    isSupportedPage: isSupportedPage(),
    simcLength: textarea?.value.trim().length || 0,
    availableSourceHints: getSourceHints()
  };
}

function setTextareaValue(textarea: HTMLTextAreaElement, nextValue: string): void {
  const prototype = Object.getPrototypeOf(textarea) as HTMLTextAreaElement;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');

  descriptor?.set?.call(textarea, nextValue);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  textarea.dispatchEvent(new Event('change', { bubbles: true }));
  textarea.dispatchEvent(new Event('blur', { bubbles: true }));
}

function getStoredCapturedSimc(): Promise<CapturedSimcSnapshot | null> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get({ capturedSimc: null }, (items) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve((items.capturedSimc as CapturedSimcSnapshot | null) || null);
    });
  });
}

function clickElement(element: HTMLElement): void {
  element.scrollIntoView({ block: 'center', inline: 'center' });

  for (const eventName of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    element.dispatchEvent(
      new MouseEvent(eventName, {
        bubbles: true,
        cancelable: true,
        view: window
      })
    );
  }
}

function findButtonByText(targetText: string): HTMLElement | null {
  const normalizedTarget = normalizeText(targetText);
  const candidates = Array.from(
    document.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"], a')
  ).filter(isVisible) as HTMLElement[];

  return (
    candidates.find((candidate) => {
      const text = normalizeText(
        candidate instanceof HTMLInputElement ? candidate.value : candidate.textContent
      );

      return text === normalizedTarget || text.includes(normalizedTarget);
    }) || null
  );
}

async function clickButtonWhenReady(targetText: string, timeoutMs = 12000): Promise<boolean> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const button = findButtonByText(targetText);
    if (button) {
      clickElement(button);
      await new Promise((resolve) => setTimeout(resolve, 500));
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return false;
}

function findSectionHeading(sectionLabel: string): HTMLElement | null {
  const normalizedLabel = normalizeText(sectionLabel);
  const candidates = Array.from(
    document.querySelectorAll('h1, h2, h3, h4, h5, h6, label, legend, strong, p, span, div')
  ).filter(isVisible) as HTMLElement[];

  return (
    candidates.find((candidate) => normalizeText(candidate.textContent) === normalizedLabel) || null
  );
}

function getVerticalBounds(sectionLabel: string): { top: number; bottom: number } | null {
  const currentHeading = findSectionHeading(sectionLabel);
  if (!currentHeading) {
    return null;
  }

  const headings = ['sources', 'dungeons', 'dungeon level']
    .map((label) => findSectionHeading(label))
    .filter(Boolean) as HTMLElement[];

  const currentTop = currentHeading.getBoundingClientRect().top;
  const nextHeading = headings
    .filter((heading) => heading.getBoundingClientRect().top > currentTop)
    .sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top)[0];

  return {
    top: currentTop,
    bottom: nextHeading ? nextHeading.getBoundingClientRect().top : Number.POSITIVE_INFINITY
  };
}

function findTileCandidate(targetText: string, sectionLabel: string): HTMLElement | null {
  const bounds = getVerticalBounds(sectionLabel);
  const normalizedTarget = normalizeText(targetText);

  if (!bounds) {
    return null;
  }

  const candidates = Array.from(
    document.querySelectorAll('button, [role="button"], [role="option"], a, div, span')
  ).filter(isVisible) as HTMLElement[];

  const scoped = candidates
    .filter((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const text = normalizeText(candidate.textContent);

      if (!text || rect.top < bounds.top || rect.top >= bounds.bottom) {
        return false;
      }

      return text === normalizedTarget || text.includes(normalizedTarget);
    })
    .sort((left, right) => {
      const leftText = normalizeText(left.textContent);
      const rightText = normalizeText(right.textContent);

      const leftScore = leftText === normalizedTarget ? 0 : leftText.length;
      const rightScore = rightText === normalizedTarget ? 0 : rightText.length;
      return leftScore - rightScore;
    });

  return scoped[0] || null;
}

async function trySelectSectionTile(targetText: string, sectionLabel: string, timeoutMs = 12000): Promise<boolean> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const candidate = findTileCandidate(targetText, sectionLabel);
    if (candidate) {
      clickElement(candidate);
      await new Promise((resolve) => setTimeout(resolve, 450));
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return false;
}

function getSelectDescriptor(select: HTMLSelectElement): string {
  return normalizeText(
    [
      select.id,
      select.name,
      select.getAttribute('aria-label'),
      select.closest('label')?.textContent,
      select.parentElement?.textContent
    ].join(' ')
  );
}

function findBestNativeSelect(contextHint: string): HTMLSelectElement | null {
  const selects = Array.from(document.querySelectorAll('select')).filter(isVisible) as HTMLSelectElement[];
  const normalizedHint = normalizeText(contextHint);

  return selects.find((select) => getSelectDescriptor(select).includes(normalizedHint)) || selects[0] || null;
}

function trySelectNativeOption(targetText: string, contextHint: string): boolean {
  const select = findBestNativeSelect(contextHint);
  if (!select) {
    return false;
  }

  const target = normalizeText(targetText);
  const option = Array.from(select.options).find((candidate) => {
    const optionText = normalizeText(candidate.textContent);
    const optionValue = normalizeText(candidate.value);

    return optionText === target || optionText.includes(target) || optionValue === target;
  });

  if (!option) {
    return false;
  }

  select.value = option.value;
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function getTriggerDescriptor(trigger: HTMLElement): string {
  return normalizeText(
    [
      trigger.textContent,
      trigger.getAttribute('aria-label'),
      trigger.getAttribute('name'),
      trigger.getAttribute('id'),
      trigger.parentElement?.textContent
    ].join(' ')
  );
}

async function trySelectComboboxOption(targetText: string, contextHint: string): Promise<boolean> {
  const target = normalizeText(targetText);
  const normalizedHint = normalizeText(contextHint);
  const triggers = Array.from(
    document.querySelectorAll('[role="combobox"], button[aria-haspopup="listbox"], div[aria-haspopup="listbox"]')
  ).filter(isVisible) as HTMLElement[];

  const trigger =
    triggers.find((candidate) => getTriggerDescriptor(candidate).includes(normalizedHint)) ||
    triggers[0] ||
    null;

  if (!trigger) {
    return false;
  }

  trigger.click();
  await new Promise((resolve) => setTimeout(resolve, 150));

  const options = Array.from(
    document.querySelectorAll('[role="option"], [data-value], .react-select__option, li')
  ).filter(isVisible) as HTMLElement[];

  const match = options.find((candidate) => normalizeText(candidate.textContent).includes(target));
  if (!match) {
    document.body.click();
    return false;
  }

  match.click();
  return true;
}

async function applySelectionStep(targetText: string, contextHint: string): Promise<boolean> {
  if (!targetText.trim()) {
    return true;
  }

  const tileSectionMap: Record<string, string> = {
    source: 'sources',
    dungeon: 'dungeons',
    level: 'dungeon level',
    difficulty: 'difficulty'
  };

  const sectionLabel = tileSectionMap[normalizeText(contextHint)];
  const tileSelected = sectionLabel ? await trySelectSectionTile(targetText, sectionLabel) : false;
  if (tileSelected) {
    return true;
  }

  const nativeSelected = trySelectNativeOption(targetText, contextHint);
  const comboSelected = nativeSelected ? true : await trySelectComboboxOption(targetText, contextHint);

  if (!nativeSelected && !comboSelected) {
    return false;
  }

  await new Promise((resolve) => setTimeout(resolve, 320));
  return true;
}

async function waitForDroptimizerReady(timeoutMs = 20000): Promise<HTMLTextAreaElement> {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    if (!isSupportedPage()) {
      throw new Error('This tab is not the Raidbots Droptimizer page.');
    }

    const textarea = findSimcTextarea();
    if (textarea) {
      return textarea;
    }

    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  throw new Error('Timed out waiting for the Droptimizer SimC field.');
}

async function autoFillLatestSimc(): Promise<void> {
  if (!isSupportedPage()) {
    return;
  }

  const [textarea, capturedSimc] = await Promise.all([
    waitForDroptimizerReady(),
    getStoredCapturedSimc()
  ]);

  if (!capturedSimc?.text.trim()) {
    return;
  }

  if (textarea.value.trim()) {
    return;
  }

  setTextareaValue(textarea, capturedSimc.text);
}

async function captureSimc(): Promise<{ simcText: string; pageStatus: PageStatus }> {
  const textarea = await waitForDroptimizerReady();
  const simcText = textarea.value.trim();

  if (!simcText) {
    throw new Error('The LOAD FROM SIMC ADDON field is empty.');
  }

  return {
    simcText,
    pageStatus: buildPageStatus()
  };
}

async function applyRunJob(job: ApplyRunJob): Promise<{ ok: true; pageStatus: PageStatus }> {
  const textarea = await waitForDroptimizerReady();
  setTextareaValue(textarea, job.simcText);

  const steps = [
    { value: job.run.sourceLabel, context: 'source' },
    { value: job.run.raidDifficulty, context: 'difficulty' },
    { value: job.run.dungeonName, context: 'dungeon' },
    { value: job.run.dungeonLevel, context: 'level' },
    ...job.run.extraSelections.map((value) => ({ value, context: value }))
  ];

  for (const step of steps) {
    const selected = await applySelectionStep(step.value, step.context);
    if (!selected) {
      throw new Error(`Filled SimC successfully, but could not match the selection "${step.value}".`);
    }
  }

  const runClicked = await clickButtonWhenReady('RUN DROPTIMIZER');
  if (!runClicked) {
    throw new Error('All selections were applied, but the RUN DROPTIMIZER button could not be clicked.');
  }

  return {
    ok: true,
    pageStatus: buildPageStatus()
  };
}

chrome.runtime.onMessage.addListener((message: RaidbotsMessage, _sender, sendResponse) => {
  if (
    message.type !== 'raidbots:get-page-status' &&
    message.type !== 'raidbots:capture-simc' &&
    message.type !== 'raidbots:apply-run-job'
  ) {
    return false;
  }

  void (async () => {
    try {
      if (message.type === 'raidbots:get-page-status') {
        sendResponse(buildPageStatus());
        return;
      }

      if (message.type === 'raidbots:capture-simc') {
        sendResponse(await captureSimc());
        return;
      }

      sendResponse(await applyRunJob(message.payload));
    } catch (error) {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        pageStatus: buildPageStatus()
      });
    }
  })();

  return true;
});

void autoFillLatestSimc();

export {};