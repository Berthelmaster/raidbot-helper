export interface ExtensionSettings extends Record<string, unknown> {
  enabled: boolean;
  openTabsInBackground: boolean;
  themeVariant: 'azeroth';
}

export type RunType = 'generic' | 'raid' | 'mythic-plus';

export interface SavedRun extends Record<string, unknown> {
  id: string;
  label: string;
  runType: RunType;
  sourceLabel: string;
  raidDifficulty: string;
  dungeonName: string;
  dungeonLevel: string;
  extraSelections: string[];
}

export interface SavedProfile extends Record<string, unknown> {
  id: string;
  name: string;
  runs: SavedRun[];
  enabled: boolean;
}

export interface CapturedSimc extends Record<string, unknown> {
  text: string;
  capturedAt: number;
  sourceTabId: number | null;
  sourceUrl: string;
}

export interface PageStatus {
  isSupportedPage: boolean;
  simcLength: number;
  availableSourceHints: string[];
}

export interface ApplyRunJob {
  simcText: string;
  run: SavedRun;
}

export interface RunProfileRequest {
  originTabId: number;
  profileId: string;
}

export interface RunProfileResponse {
  runId: string;
  launchedTabs: number;
  totalRuns: number;
  failures: string[];
}

export type RaidbotsMessage =
  | { type: 'raidbots:get-page-status' }
  | { type: 'raidbots:capture-simc' }
  | { type: 'raidbots:apply-run-job'; payload: ApplyRunJob }
  | { type: 'raidbots:run-profile'; payload: RunProfileRequest };