export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'unsupported';

export interface UpdaterState {
  status: UpdaterStatus;
  currentVersion: string;
  availableVersion?: string;
  progress?: number;
  error?: string;
}

export interface SaveFileResult {
  canceled: boolean;
  filePath?: string;
}

export interface OpenFileResult {
  canceled: boolean;
  filePath?: string;
  content?: string;
}

export interface CalcGridDesktopAPI {
  isElectron: true;
  version: string;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onWindowMaximizedChanged: (cb: (isMaximized: boolean) => void) => () => void;
  saveJsonFile: (defaultFilename: string, content: string) => Promise<SaveFileResult>;
  openJsonFile: () => Promise<OpenFileResult>;
  saveMarkdownFile: (defaultFilename: string, content: string) => Promise<SaveFileResult>;
  getUpdaterState: () => Promise<UpdaterState>;
  checkForUpdates: () => Promise<UpdaterState>;
  downloadUpdate: () => Promise<UpdaterState>;
  installUpdate: () => void;
  onUpdaterStateChanged: (cb: (state: UpdaterState) => void) => () => void;
}

declare global {
  interface Window {
    calcGridDesktop?: CalcGridDesktopAPI;
  }
}
