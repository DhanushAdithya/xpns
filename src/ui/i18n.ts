const cache = new Map<string, string[]>();

function monthNamesOf(style: "short" | "long"): string[] {
  const key = `m:${style}`;
  let out = cache.get(key);
  if (!out) {
    const f = new Intl.DateTimeFormat(undefined, { month: style });
    out = Array.from({ length: 12 }, (_, m) => f.format(new Date(2000, m, 1)));
    cache.set(key, out);
  }
  return out;
}

export const monthNames = (): string[] => monthNamesOf("short");

export function monthTitle(y: number, m: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(new Date(y, m, 1));
}

export function formatMoney(
  amount: number,
  currency: string,
  privacy = false,
): string {
  if (privacy) {
    return amount < 0 ? `-${currency}***` : `${currency}***`;
  }
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${currency}${formatted}` : `${currency}${formatted}`;
}

export function formatCompactMoney(amount: number, currency: string): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}${currency}${k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `${sign}${currency}${Math.round(abs)}`;
}

function fmtShort(val: number): string {
  if (val >= 100) return String(Math.round(val));
  if (val >= 10) return val.toFixed(1).replace(/\.0$/, "");
  return val.toFixed(2).replace(/\.?0+$/, "");
}

export function formatLegendMoney(
  amount: number,
  currency: string,
  privacy = false,
  format: "full" | "intl" | "indian" = "full",
): string {
  if (format === "full" || privacy) {
    return formatMoney(amount, currency, privacy);
  }
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (format === "indian") {
    if (abs >= 10_000_000)
      return `${sign}${currency}${fmtShort(abs / 10_000_000)}Cr`;
    if (abs >= 100_000) return `${sign}${currency}${fmtShort(abs / 100_000)}L`;
    if (abs >= 1_000) return `${sign}${currency}${fmtShort(abs / 1_000)}K`;
    return `${sign}${currency}${Math.round(abs)}`;
  }
  if (abs >= 1_000_000_000)
    return `${sign}${currency}${fmtShort(abs / 1_000_000_000)}B`;
  if (abs >= 1_000_000)
    return `${sign}${currency}${fmtShort(abs / 1_000_000)}M`;
  if (abs >= 1_000) return `${sign}${currency}${fmtShort(abs / 1_000)}K`;
  return `${sign}${currency}${Math.round(abs)}`;
}
