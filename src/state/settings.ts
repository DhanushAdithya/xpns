export type ThemeName = "system" | "light" | "dark";

export const CURRENCIES = ["$", "€", "£", "₹", "¥"] as const;

export interface Settings {
  currency: string;
  theme: ThemeName;
  sound: boolean;
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  currency: "$",
  theme: "system",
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
    sound: typeof raw.sound === "boolean" ? raw.sound : DEFAULT_SETTINGS.sound,
    haptics:
      typeof raw.haptics === "boolean" ? raw.haptics : DEFAULT_SETTINGS.haptics,
  };
}
