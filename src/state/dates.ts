const MLEN = [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y: number, m: number): number {
  if (m === 1) return isLeap(y) ? 29 : 28;
  return MLEN[m];
}

export function todayRef(): { y: number; m: number; d: number } {
  const t = new Date();
  return {
    y: t.getFullYear(),
    m: t.getMonth(),
    d: t.getDate(),
  };
}

export function toDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function parseDateKey(
  key: string,
): { y: number; m: number; d: number } | null {
  const parts = key.split("-");
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return null;
  }
  if (m < 0 || m > 11 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}
