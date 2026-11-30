import type { WindowMode } from './index';

export interface BlenderDeckDesktopBridge {
  isDesktopApp: boolean;
  setAlwaysOnTop: (pinned: boolean) => Promise<void>;
  setWindowMode: (mode: WindowMode) => Promise<void>;
  resetWindowBounds: (mode: WindowMode) => Promise<void>;
  minimizeToTray: () => Promise<void>;
  onTrayModeChange: (cb: (mode: WindowMode) => void) => () => void;
  fs: {
    getDataDir: () => Promise<string>;
    readJson: <T>(fileName: string) => Promise<T | null>;
    writeJson: (fileName: string, data: unknown) => Promise<void>;
    clearAll: () => Promise<void>;
  };
}

declare global {
  interface Window {
    blenderDeckDesktop?: BlenderDeckDesktopBridge;
  }
}
