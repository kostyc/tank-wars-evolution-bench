import type { ActiveTerrainType } from '../engine/types';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface TerrainPalette {
  skyBands: readonly string[];
  surface: RGB;
  dirtLight: RGB;
  dirtMid: RGB;
  dirtDark: RGB;
  rock: RGB;
  addedDirt: RGB;
}

/**
 * Authentic 1990s DOS VGA limited palette (< 64 distinct colors across the whole game).
 */
export const DOS_UI = {
  bgDeep: '#000080',
  bgPanel: '#0000AA',
  bgDark: '#000022',
  border: '#55FFFF',
  borderDim: '#00AAAA',
  text: '#FFFFFF',
  textMuted: '#AAAAAA',
  accent: '#FFFF55',
  danger: '#FF5555',
  success: '#55FF55',
  waterTop: '#55FFFF',
  waterBody: '#0055AA',
  waterDeep: '#000088',
} as const;

export const TERRAIN_PALETTES: Record<ActiveTerrainType, TerrainPalette> = {
  rolling_hills: {
    skyBands: ['#000055', '#000088', '#0033AA', '#0055CC', '#3388DD'],
    surface: { r: 0x33, g: 0xbb, b: 0x33 },
    dirtLight: { r: 0x99, g: 0x66, b: 0x33 },
    dirtMid: { r: 0x77, g: 0x44, b: 0x22 },
    dirtDark: { r: 0x55, g: 0x33, b: 0x11 },
    rock: { r: 0x55, g: 0x55, b: 0x55 },
    addedDirt: { r: 0xcc, g: 0x99, b: 0x44 },
  },
  mountains: {
    skyBands: ['#000033', '#111166', '#222288', '#4444AA', '#6666CC'],
    surface: { r: 0xdd, g: 0xee, b: 0xff },
    dirtLight: { r: 0x88, g: 0x88, b: 0x99 },
    dirtMid: { r: 0x66, g: 0x66, b: 0x77 },
    dirtDark: { r: 0x44, g: 0x44, b: 0x55 },
    rock: { r: 0x33, g: 0x33, b: 0x44 },
    addedDirt: { r: 0xbb, g: 0xaa, b: 0x88 },
  },
  canyons: {
    skyBands: ['#220033', '#551133', '#883322', '#BB5522', '#DD8833'],
    surface: { r: 0xdd, g: 0x77, b: 0x33 },
    dirtLight: { r: 0xbb, g: 0x55, b: 0x22 },
    dirtMid: { r: 0x99, g: 0x33, b: 0x11 },
    dirtDark: { r: 0x66, g: 0x22, b: 0x11 },
    rock: { r: 0x44, g: 0x22, b: 0x22 },
    addedDirt: { r: 0xee, g: 0xaa, b: 0x55 },
  },
  islands: {
    skyBands: ['#001155', '#003388', '#0066BB', '#2299DD', '#55CCEE'],
    surface: { r: 0xee, g: 0xdd, b: 0x77 },
    dirtLight: { r: 0xcc, g: 0xaa, b: 0x55 },
    dirtMid: { r: 0x99, g: 0x77, b: 0x33 },
    dirtDark: { r: 0x66, g: 0x55, b: 0x22 },
    rock: { r: 0x44, g: 0x44, b: 0x44 },
    addedDirt: { r: 0xdd, g: 0xcc, b: 0x66 },
  },
};
