import { contextBridge, ipcRenderer } from 'electron';
import type {
  CalcGridDesktopAPI,
  OpenFileResult,
  SaveFileResult,
  UpdaterState,
} from '../src/types/desktopBridge';

const desktopAPI: CalcGridDesktopAPI = {
  isElectron: true,
  version: process.env.npm_package_version || '1.0.1',

  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:maximize-toggle'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximizedChanged: (cb: (isMaximized: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => {
      cb(Boolean(maximized));
    };
    ipcRenderer.on('window:maximized-changed', listener);
    return () => {
      ipcRenderer.removeListener('window:maximized-changed', listener);
    };
  },

  saveJsonFile: (defaultFilename: string, content: string): Promise<SaveFileResult> =>
    ipcRenderer.invoke('fs:save-json', { defaultFilename, content }),
  openJsonFile: (): Promise<OpenFileResult> => ipcRenderer.invoke('fs:open-json'),
  saveMarkdownFile: (defaultFilename: string, content: string): Promise<SaveFileResult> =>
    ipcRenderer.invoke('fs:save-markdown', { defaultFilename, content }),

  getUpdaterState: (): Promise<UpdaterState> => ipcRenderer.invoke('updater:get-state'),
  checkForUpdates: (): Promise<UpdaterState> => ipcRenderer.invoke('updater:check'),
  downloadUpdate: (): Promise<UpdaterState> => ipcRenderer.invoke('updater:download'),
  installUpdate: () => {
    ipcRenderer.send('updater:install');
  },
  onUpdaterStateChanged: (cb: (state: UpdaterState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdaterState) => {
      cb(state);
    };
    ipcRenderer.on('updater:state', listener);
    return () => {
      ipcRenderer.removeListener('updater:state', listener);
    };
  },
};

contextBridge.exposeInMainWorld('calcGridDesktop', desktopAPI);
