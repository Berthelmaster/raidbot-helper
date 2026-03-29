import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  defaultSettings,
  getProfiles,
  getSettings,
  removeProfile,
  saveSettings,
  upsertProfile
} from '../shared/storage';
import type { ExtensionSettings, RunType, SavedProfile, SavedRun } from '../shared/types';

interface ProfileDraft {
  name: string;
}

interface RunDraft {
  id: string;
  label: string;
  runType: RunType;
  sourceLabel: string;
  raidDifficulty: string;
  dungeonName: string;
  dungeonLevel: string;
  extraSelections: string;
}

const emptyProfileDraft: ProfileDraft = {
  name: ''
};

const emptyRunDraft: RunDraft = {
  id: '',
  label: '',
  runType: 'mythic-plus',
  sourceLabel: 'Mythic+ Dungeons',
  raidDifficulty: '',
  dungeonName: '',
  dungeonLevel: '',
  extraSelections: ''
};

const mythicPlusSourceOptions = ['Mythic+ Dungeons'];

const mythicPlusDungeonOptions = [
  'All Dungeons',
  "Algeth'ar Academy",
  "Magisters' Terrace",
  'Maisara Caverns',
  'Nexus-Point Xenas',
  'Pit of Saron',
  'Seat of the Triumvirate',
  'Skyreach',
  'Windrunner Spire'
];

const mythicPlusLevelOptions = [
  'Heroic',
  'Mythic',
  'Mythic 2',
  'Mythic 3',
  'Mythic 4',
  'Mythic 5',
  'Mythic 6',
  'Mythic 7',
  'Mythic 8',
  'Mythic 9',
  'Mythic 10',
  '+7-9 Vault',
  '+10 Vault'
];

function withCurrentOption(options: string[], currentValue: string): string[] {
  if (!currentValue || options.includes(currentValue)) {
    return options;
  }

  return [currentValue, ...options];
}

function createEntityId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(defaultSettings);
  const [profiles, setProfiles] = useState<SavedProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>(emptyProfileDraft);
  const [runDraft, setRunDraft] = useState<RunDraft>(emptyRunDraft);
  const [status, setStatus] = useState('Loading profile library...');

  useEffect(() => {
    void (async () => {
      const [nextSettings, nextProfiles] = await Promise.all([getSettings(), getProfiles()]);
      setSettings(nextSettings);
      setProfiles(nextProfiles);
      setSelectedProfileId(nextProfiles.find((profile) => profile.enabled)?.id || nextProfiles[0]?.id || '');
      setStatus('Profile library ready.');
    })();
  }, []);

  async function updateField(patch: Partial<ExtensionSettings>): Promise<void> {
    const nextSettings = { ...settings, ...patch };
    setSettings(nextSettings);
    setStatus('Saving settings...');
    await saveSettings(nextSettings);
    setStatus('Settings saved.');
  }

  async function saveSelectedProfile(profile: SavedProfile): Promise<SavedProfile[]> {
    const nextProfiles = await upsertProfile(profile);
    setProfiles(nextProfiles);
    return nextProfiles;
  }

  async function addProfile(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const name = profileDraft.name.trim();

    if (!name) {
      setStatus('Enter a profile name before saving.');
      return;
    }

    setStatus('Saving profile...');
    const nextProfiles = await upsertProfile({
      id: createEntityId('profile'),
      name,
      runs: [],
      enabled: true
    });

    setProfiles(nextProfiles);
    setSelectedProfileId(nextProfiles[nextProfiles.length - 1]?.id || '');
    setProfileDraft(emptyProfileDraft);
    setStatus('Profile saved.');
  }

  async function addRun(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId);
    if (!selectedProfile) {
      setStatus('Create or select a profile before adding runs.');
      return;
    }

    if (!runDraft.sourceLabel.trim() || !runDraft.dungeonName.trim() || !runDraft.dungeonLevel.trim()) {
      setStatus('Choose the Mythic+ source, dungeon, and dungeon level before saving the run.');
      return;
    }

    const nextLabel = runDraft.label.trim() || `${runDraft.dungeonName} - ${runDraft.dungeonLevel}`;

    const nextRun: SavedRun = {
      id: runDraft.id || createEntityId('run'),
      label: nextLabel,
      runType: runDraft.runType,
      sourceLabel: runDraft.sourceLabel.trim(),
      raidDifficulty: runDraft.raidDifficulty.trim(),
      dungeonName: runDraft.dungeonName.trim(),
      dungeonLevel: runDraft.dungeonLevel.trim(),
      extraSelections: runDraft.extraSelections
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    };

    const isEditingRun = Boolean(runDraft.id);

    setStatus(isEditingRun ? 'Updating run...' : 'Saving run...');
    await saveSelectedProfile({
      ...selectedProfile,
      runs: isEditingRun
        ? selectedProfile.runs.map((run) => (run.id === nextRun.id ? nextRun : run))
        : [...selectedProfile.runs, nextRun]
    });
    setRunDraft(emptyRunDraft);
    setStatus(isEditingRun ? 'Run updated.' : 'Run saved.');
  }

  async function toggleProfileEnabled(profile: SavedProfile, enabled: boolean): Promise<void> {
    setStatus('Updating profile...');
    await saveSelectedProfile({ ...profile, enabled });
    setStatus('Profile updated.');
  }

  async function removeSelectedProfile(): Promise<void> {
    if (!selectedProfileId) {
      return;
    }

    setStatus('Removing profile...');
    const nextProfiles = await removeProfile(selectedProfileId);
    setProfiles(nextProfiles);
    setSelectedProfileId(nextProfiles[0]?.id || '');
    setStatus('Profile removed.');
  }

  async function removeRun(runId: string): Promise<void> {
    const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId);
    if (!selectedProfile) {
      return;
    }

    setStatus('Removing run...');
    await saveSelectedProfile({
      ...selectedProfile,
      runs: selectedProfile.runs.filter((run) => run.id !== runId)
    });
    if (runDraft.id === runId) {
      setRunDraft(emptyRunDraft);
    }
    setStatus('Run removed.');
  }

  function editRun(run: SavedRun): void {
    setRunDraft({
      id: run.id,
      label: run.label,
      runType: run.runType,
      sourceLabel: run.sourceLabel,
      raidDifficulty: run.raidDifficulty,
      dungeonName: run.dungeonName,
      dungeonLevel: run.dungeonLevel,
      extraSelections: run.extraSelections.join(', ')
    });
    setStatus(`Editing run: ${run.label}`);
  }

  function cancelRunEdit(): void {
    setRunDraft(emptyRunDraft);
    setStatus('Run editor reset.');
  }

  const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId) || null;

  return (
    <main className="options-shell">
      <section className="hero">
        <p className="eyebrow">Raidbots profile library</p>
        <h1>Define full run profiles for raids, Mythic+, and mixed loot plans.</h1>
        <p className="lede">
          Each profile can contain multiple runs. The run editor now follows the Droptimizer flow
          from the page itself, starting with Mythic+ Dungeons.
        </p>
      </section>

      <section className="settings-grid">
        <article className="card">
          <p className="section-title">Automation settings</p>
          <label className="field-row">
            <span>Enable Droptimizer automation</span>
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                void updateField({ enabled: event.target.checked })
              }
            />
          </label>

          <label className="field-row">
            <span>Open generated tabs in the background</span>
            <input
              type="checkbox"
              checked={settings.openTabsInBackground}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                void updateField({ openTabsInBackground: event.target.checked })
              }
            />
          </label>

          <form className="source-form" onSubmit={(event) => void addProfile(event)}>
            <p className="section-title">Add a profile</p>
            <label className="field-column">
              <span>Profile name</span>
              <input
                className="text-input"
                type="text"
                placeholder="Season 1 weekly plan, Mythic+ farm, raid sweep..."
                value={profileDraft.name}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setProfileDraft({ name: event.target.value })
                }
              />
            </label>

            <button className="reset-button" type="submit">
              Save profile
            </button>
          </form>

          <form className="source-form" onSubmit={(event) => void addRun(event)}>
            <p className="section-title">{runDraft.id ? 'Edit run' : 'Add a run to a profile'}</p>
            <p className="status-copy">
              This selector currently supports the Mythic+ Dungeons path shown in Raidbots. Other
              source trees can be added after this flow is solid.
            </p>
            <label className="field-column">
              <span>Selected profile</span>
              <select
                className="text-input"
                value={selectedProfileId}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => setSelectedProfileId(event.target.value)}
              >
                <option value="">Choose a profile</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-column">
              <span>Run label</span>
              <input
                className="text-input"
                type="text"
                placeholder="Optional. Defaults to Dungeon - Level"
                value={runDraft.label}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setRunDraft((current) => ({ ...current, label: event.target.value }))
                }
              />
            </label>

            <label className="field-column">
              <span>Source</span>
              <select
                className="text-input"
                value={runDraft.sourceLabel}
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setRunDraft((current) => ({
                    ...current,
                    runType: 'mythic-plus',
                    sourceLabel: event.target.value,
                    raidDifficulty: ''
                  }))
                }
              >
                {withCurrentOption(mythicPlusSourceOptions, runDraft.sourceLabel).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-column">
              <span>Dungeon</span>
              <select
                className="text-input"
                value={runDraft.dungeonName}
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setRunDraft((current) => ({ ...current, dungeonName: event.target.value }))
                }
              >
                <option value="">Choose a dungeon</option>
                {withCurrentOption(mythicPlusDungeonOptions, runDraft.dungeonName).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-column">
              <span>Dungeon level</span>
              <select
                className="text-input"
                value={runDraft.dungeonLevel}
                onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                  setRunDraft((current) => ({ ...current, dungeonLevel: event.target.value }))
                }
              >
                <option value="">Choose a level</option>
                {withCurrentOption(mythicPlusLevelOptions, runDraft.dungeonLevel).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-column">
              <span>Extra chained selections</span>
              <input
                className="text-input"
                type="text"
                placeholder="Optional comma-separated selections after the level, if needed"
                value={runDraft.extraSelections}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setRunDraft((current) => ({ ...current, extraSelections: event.target.value }))
                }
              />
            </label>

            <button className="reset-button" type="submit">
              {runDraft.id ? 'Save run changes' : 'Add run to profile'}
            </button>
            {runDraft.id ? (
              <button className="ghost-button form-secondary-button" type="button" onClick={cancelRunEdit}>
                Cancel edit
              </button>
            ) : null}
          </form>
        </article>

        <aside className="card preview-card">
          <p className="preview-label">Saved profiles</p>
          <div className="source-library">
            {profiles.length ? (
              profiles.map((profile) => (
                <div className="source-entry" key={profile.id}>
                  <div>
                    <strong>{profile.name}</strong>
                    <p>{profile.runs.length} run(s)</p>
                  </div>
                  <div className="source-actions">
                    <label className="mini-toggle">
                      <span>Enabled</span>
                      <input
                        type="checkbox"
                        checked={profile.enabled}
                        onChange={(event: ChangeEvent<HTMLInputElement>) =>
                          void toggleProfileEnabled(profile, event.target.checked)
                        }
                      />
                    </label>
                    <button className="ghost-button" onClick={() => setSelectedProfileId(profile.id)}>
                      Edit
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="status-copy">No saved profiles yet. Add a profile, then add the runs you want opened together.</p>
            )}
          </div>

          {selectedProfile ? (
            <div className="source-library">
              <p className="preview-label">Runs in selected profile</p>
              {selectedProfile.runs.length ? (
                selectedProfile.runs.map((run) => (
                  <div className="source-entry" key={run.id}>
                    <div>
                      <strong>{run.label}</strong>
                      <p>
                        {run.sourceLabel}
                        {run.raidDifficulty ? ` | ${run.raidDifficulty}` : ''}
                        {run.dungeonName ? ` | ${run.dungeonName}` : ''}
                        {run.dungeonLevel ? ` | +${run.dungeonLevel}` : ''}
                      </p>
                    </div>
                    <div className="source-actions">
                      <button className="ghost-button" onClick={() => editRun(run)}>
                        Edit run
                      </button>
                      <button className="ghost-button" onClick={() => void removeRun(run.id)}>
                        Remove run
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="status-copy">This profile has no runs yet.</p>
              )}
              <button className="ghost-button" onClick={() => void removeSelectedProfile()}>
                Remove selected profile
              </button>
            </div>
          ) : null}

          <p className="status-copy">{status}</p>
        </aside>
      </section>
    </main>
  );
}