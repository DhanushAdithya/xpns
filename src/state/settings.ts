export type ThemeName = "system" | "light" | "dark";
export type ChartVariant = "mid" | "simple";
export type ChartFrequency = "week" | "month" | "year";
export type AmountFormat = "full" | "intl" | "indian";

export const CURRENCIES = ["₹", "$", "€", "£", "¥"] as const;

export interface Settings {
  currency: string;
  theme: ThemeName;
  chartVariant: ChartVariant;
  chartFrequency: ChartFrequency;
  amountFormat: AmountFormat;
  defaultBankId: string | null;
  privacy: boolean;
  showAppSwitcher: boolean;
  sound: boolean;
  haptics: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  currency: "$",
  theme: "system",
  chartVariant: "mid",
  chartFrequency: "month",
  amountFormat: "full",
  defaultBankId: null,
  privacy: false,
  showAppSwitcher: true,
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
    chartFrequency:
      raw.chartFrequency === "week" ||
      raw.chartFrequency === "month" ||
      raw.chartFrequency === "year"
        ? raw.chartFrequency
        : DEFAULT_SETTINGS.chartFrequency,
    amountFormat:
      raw.amountFormat === "full" ||
      raw.amountFormat === "intl" ||
      raw.amountFormat === "indian"
        ? raw.amountFormat
        : DEFAULT_SETTINGS.amountFormat,
    defaultBankId:
      typeof raw.defaultBankId === "string" && raw.defaultBankId.length > 0
        ? raw.defaultBankId
        : null,
    privacy:
      typeof raw.privacy === "boolean" ? raw.privacy : DEFAULT_SETTINGS.privacy,
    showAppSwitcher:
      typeof raw.showAppSwitcher === "boolean"
        ? raw.showAppSwitcher
        : DEFAULT_SETTINGS.showAppSwitcher,
    sound: typeof raw.sound === "boolean" ? raw.sound : DEFAULT_SETTINGS.sound,
    haptics:
      typeof raw.haptics === "boolean" ? raw.haptics : DEFAULT_SETTINGS.haptics,
  };
}
