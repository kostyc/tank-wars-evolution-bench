import { createDefaultMatchConfig } from './engine/game';
import type { GraphicsQuality, MatchConfig, UiScale } from './engine/types';

export interface SavedSettings {
  muted: boolean;
  volume: number;
  legendCollapsed: boolean;
  graphicsQuality: GraphicsQuality;
  colorblindMode: boolean;
  uiScale: UiScale;
  reducedMotion: boolean;
  autoKillReplay: boolean;
  lastMatchConfig: MatchConfig;
}

interface ElectronStorageBridge {
  loadSettings: () => SavedSettings | null;
  saveSettings: (data: SavedSettings) => void;
  toggleFullscreen: () => void;
  quitApp: () => void;
}

declare global {
  interface Window {
    tankWarsStorage?: ElectronStorageBridge;
  }
}

const LOCAL_KEY = 'tank-wars-evolution-2027-settings-v1';

export function getDefaultSettings(): SavedSettings {
  const defaultMatch = createDefaultMatchConfig();
  defaultMatch.seed = '2027';
  return {
    muted: false,
    volume: 0.45,
    legendCollapsed: false,
    graphicsQuality: 'medium',
    colorblindMode: false,
    uiScale: 1,
    reducedMotion: false,
    autoKillReplay: true,
    lastMatchConfig: defaultMatch,
  };
}

export function loadSettings(): SavedSettings {
  const defaults = getDefaultSettings();
  try {
    if (window.tankWarsStorage) {
      const loaded = window.tankWarsStorage.loadSettings();
      if (loaded && loaded.lastMatchConfig && Array.isArray(loaded.lastMatchConfig.players)) {
        return { ...defaults, ...loaded };
      }
    }
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedSettings>;
      if (parsed.lastMatchConfig && Array.isArray(parsed.lastMatchConfig.players)) {
        return { ...defaults, ...parsed };
      }
    }
  } catch {
    // Fallback to defaults if stored settings are corrupt
  }
  return defaults;
}

export function saveSettings(settings: SavedSettings): void {
  try {
    if (window.tankWarsStorage) {
      window.tankWarsStorage.saveSettings(settings);
    }
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / sandbox errors
  }
}

export function toggleFullscreen(): void {
  if (window.tankWarsStorage) {
    window.tankWarsStorage.toggleFullscreen();
    return;
  }
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen?.();
  } else {
    void document.exitFullscreen?.();
  }
}

export function quitApp(): void {
  if (window.tankWarsStorage) {
    window.tankWarsStorage.quitApp();
  }
}
