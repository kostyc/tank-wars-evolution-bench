/** Colorblind-safe alternate tank colors (Okabe–Ito inspired). */
export const COLORBLIND_PALETTE = [
  "#0072b2",
  "#e69f00",
  "#009e73",
  "#cc79a7",
  "#56b4e9",
  "#d55e00",
  "#f0e442",
  "#000000",
];

export function applyColorblindColors(colors: string[], enabled: boolean): string[] {
  if (!enabled) return colors;
  return colors.map((_, i) => COLORBLIND_PALETTE[i % COLORBLIND_PALETTE.length]);
}

export type GraphicsQuality = "low" | "medium" | "high";

export interface PresentationSettings {
  graphicsQuality: GraphicsQuality;
  colorblindMode: boolean;
  uiScale: number;
  reducedMotion: boolean;
}

export const DEFAULT_PRESENTATION: PresentationSettings = {
  graphicsQuality: "medium",
  colorblindMode: false,
  uiScale: 1,
  reducedMotion: false,
};