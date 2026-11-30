import { contextBridge, ipcRenderer } from 'electron';
import type { WindowMode } from '../src/types';
import type { BlenderDeckDesktopBridge } from '../src/types/desktopBridge';

const desktopBridge: BlenderDeckDesktopBridge = {
  isDesktopApp: true,

  setAlwaysOnTop: (pinned: boolean) =>
    ipcRenderer.invoke('deck:set-always-on-top', pinned),

  setWindowMode: (mode: WindowMode) =>
    ipcRenderer.invoke('deck:set-window-mode', mode),

  resetWindowBounds: (mode: WindowMode) =>
    ipcRenderer.invoke('deck:reset-window-bounds', mode),

  minimizeToTray: () => ipcRenderer.invoke('deck:minimize-to-tray'),

  onTrayModeChange: (cb: (mode: WindowMode) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      mode: WindowMode
    ) => {
      cb(mode);
    };
    ipcRenderer.on('deck:tray-mode-change', listener);
    return () => {
      ipcRenderer.removeListener('deck:tray-mode-change', listener);
    };
  },

  fs: {
    getDataDir: () => ipcRenderer.invoke('deck:fs-get-data-dir'),
    readJson: <T>(fileName: string): Promise<T | null> =>
      ipcRenderer.invoke('deck:fs-read-json', fileName),
    writeJson: (fileName: string, data: unknown) =>
      ipcRenderer.invoke('deck:fs-write-json', fileName, data),
    clearAll: () => ipcRenderer.invoke('deck:fs-clear-all'),
  },
};

contextBridge.exposeInMainWorld('blenderDeckDesktop', desktopBridge);
