import { CapturedSimc, ExtensionSettings, SavedProfile } from './types';

interface LegacySavedSource extends Record<string, unknown> {
  id: string;
  label: string;
  matchText: string;
  enabled: boolean;
}

export const defaultSettings: ExtensionSettings = {
  enabled: true,
  openTabsInBackground: true,
  themeVariant: 'azeroth'
};

const syncDefaults = {
  settings: defaultSettings,
  profiles: [] as SavedProfile[],
  savedSources: [] as LegacySavedSource[]
};

const localDefaults = {
  capturedSimc: null as CapturedSimc | null
};

function getLastError(): Error | null {
  const error = chrome.runtime.lastError;
  return error ? new Error(error.message) : null;
}

function migrateLegacySavedSources(savedSources: LegacySavedSource[]): SavedProfile[] {
  if (!savedSources.length) {
    return [];
  }

  return [
    {
      id: 'legacy-import',
      name: 'Imported legacy sources',
      enabled: true,
      runs: savedSources.map((source) => ({
        id: source.id,
        label: source.label,
        runType: 'generic' as const,
        sourceLabel: source.matchText,
        raidDifficulty: '',
        dungeonName: '',
        dungeonLevel: '',
        extraSelections: []
      }))
    }
  ];
}

export function getSettings(): Promise<ExtensionSettings> {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get(syncDefaults, (items) => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      resolve((items.settings as ExtensionSettings) || defaultSettings);
    });
  });
}

export function saveSettings(nextSettings: ExtensionSettings): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set({ settings: nextSettings }, () => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>
): Promise<ExtensionSettings> {
  const nextSettings = {
    ...(await getSettings()),
    ...patch
  };

  await saveSettings(nextSettings);
  return nextSettings;
}

export function getProfiles(): Promise<SavedProfile[]> {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.get(syncDefaults, (items) => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      const profiles = (items.profiles as SavedProfile[]) || [];
      if (profiles.length) {
        resolve(profiles);
        return;
      }

      resolve(migrateLegacySavedSources((items.savedSources as LegacySavedSource[]) || []));
    });
  });
}

export function saveProfiles(profiles: SavedProfile[]): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set({ profiles }, () => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

export async function upsertProfile(profile: SavedProfile): Promise<SavedProfile[]> {
  const current = await getProfiles();
  const next = current.some((entry) => entry.id === profile.id)
    ? current.map((entry) => (entry.id === profile.id ? profile : entry))
    : [...current, profile];

  await saveProfiles(next);
  return next;
}

export async function removeProfile(profileId: string): Promise<SavedProfile[]> {
  const current = await getProfiles();
  const next = current.filter((entry) => entry.id !== profileId);
  await saveProfiles(next);
  return next;
}

export function getCapturedSimc(): Promise<CapturedSimc | null> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(localDefaults, (items) => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      resolve((items.capturedSimc as CapturedSimc | null) || null);
    });
  });
}

export function saveCapturedSimc(capturedSimc: CapturedSimc): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ capturedSimc }, () => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

export function clearCapturedSimc(): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.remove('capturedSimc', () => {
      const error = getLastError();

      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}