import type { PlayerConfig } from "../core/types.js";
import type { TerrainType, TurnTimer, WallMode } from "../core/constants.js";
import {
  DEFAULT_PRESENTATION,
  type PresentationSettings,
} from "../render/accessibility.js";

const KEY = "twe-2027-modern-settings";

export interface SavedSettings {
  seed: string;
  rounds: number;
  playerCount: number;
  players: PlayerConfig[];
  wall: WallMode;
  terrain: TerrainType;
  turnTimer: TurnTimer;
  presentation: PresentationSettings;
}

export function loadSettings(): SavedSettings | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSettings;
    parsed.presentation = { ...DEFAULT_PRESENTATION, ...parsed.presentation };
    return parsed;
  } catch {
    return null;
  }
}

export function saveSettings(s: SavedSettings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function defaultSettings(): SavedSettings {
  return {
    seed: String(Date.now() % 100000),
    rounds: 10,
    playerCount: 4,
    players: [
      { name: "Player 1", color: "#55ff55", type: "human" },
      {
        name: "CPU 2",
        color: "#ff5555",
        type: "cpu",
        cpu: { intelligence: 3, skill: 3, aggression: 3 },
      },
      {
        name: "CPU 3",
        color: "#5555ff",
        type: "cpu",
        cpu: { intelligence: 3, skill: 3, aggression: 3 },
      },
      {
        name: "CPU 4",
        color: "#ffff55",
        type: "cpu",
        cpu: { intelligence: 2, skill: 2, aggression: 3 },
      },
    ],
    wall: "bounce",
    terrain: "rolling",
    turnTimer: 0,
    presentation: { ...DEFAULT_PRESENTATION },
  };
}