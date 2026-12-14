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
