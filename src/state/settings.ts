export type ThemeName = "system" | "light" | "dark";
export type ChartVariant = "mid" | "simple";

export const CURRENCIES = ["₹", "$", "€", "£", "¥"] as const;

export interface Settings {
  currency: string;
  theme: ThemeName;
  chartVariant: ChartVariant;
  sound: boolean;
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  currency: "$",
  theme: "system",
  chartVariant: "mid",
  sound: true,
  haptics: true,
};

export function normalizeSettings(
  raw: Partial<Settings> | null | undefined,
): Settings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  return {
    currency:
      typeof raw.currency === "string" && raw.currency.trim().length > 0
        ? raw.currency.trim().slice(0, 4)
        : DEFAULT_SETTINGS.currency,
    theme:
      raw.theme === "light" || raw.theme === "dark" || raw.theme === "system"
        ? raw.theme
        : DEFAULT_SETTINGS.theme,
    chartVariant:
      raw.chartVariant === "mid" || raw.chartVariant === "simple"
        ? raw.chartVariant
        : DEFAULT_SETTINGS.chartVariant,
    sound: typeof raw.sound === "boolean" ? raw.sound : DEFAULT_SETTINGS.sound,
    haptics:
      typeof raw.haptics === "boolean" ? raw.haptics : DEFAULT_SETTINGS.haptics,
  };
}
