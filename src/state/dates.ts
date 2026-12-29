const MLEN = [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInYear(y: number): number {
  return isLeap(y) ? 366 : 365;
}

export function daysInMonth(y: number, m: number): number {
  if (m === 1) return isLeap(y) ? 29 : 28;
  return MLEN[m];
}

export function monthStarts(y: number): number[] {
  const s: number[] = [];
  let a = 0;
  for (let m = 0; m < 12; m++) {
    s.push(a);
    a += daysInMonth(y, m);
  }
  return s;
}

export function ymdToIdx(y: number, m: number, d: number): number {
  return monthStarts(y)[m] + d - 1;
}

export function monthOfYear(y: number, idx: number): number {
  const s = monthStarts(y);
  let m = 11;
  while (m > 0 && idx < s[m]) m--;
  return m;
}

export function dayOfMonth(y: number, idx: number): number {
  const s = monthStarts(y);
  return idx - s[monthOfYear(y, idx)] + 1;
}

function jan1Weekday(y: number): number {
  return ((Math.round(Date.UTC(y, 0, 1) / 86_400_000) % 7) + 11) % 7;
}

export function weekdayOf(y: number, idx: number): number {
  return (jan1Weekday(y) + idx) % 7;
}

export function jan1MondayOffset(y: number): number {
  return (jan1Weekday(y) - 1 + 7) % 7;
}

export function matrixMonthLabels(
  y: number,
  weekStart: 0 | 1 = 0,
): { m: number; col: number }[] {
  const o = (jan1Weekday(y) - weekStart + 7) % 7;
  const starts = monthStarts(y);
  const out: { m: number; col: number }[] = [];
  let prev = -99;
  for (let m = 0; m < 12; m++) {
    const inCol = (starts[m] + o) % 7;
    let col = Math.floor((starts[m] + o) / 7);
    if (inCol > 3) col--;
    col = Math.max(0, col);
    if (col - prev < 3) continue;
    prev = col;
    out.push({ m, col });
  }
  return out;
}

export function matrixLayout(y: number, weekStart: 0 | 1 = 0) {
  const o = (jan1Weekday(y) - weekStart + 7) % 7;
  const rows = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
  const colCount = Math.ceil((o + daysInYear(y)) / 7);
  return {
    colCount,
    rows,
    rowOf: (wd: number) => rows.indexOf(wd) + 1,
    colOf: (idx: number) => Math.floor((idx + o) / 7) + 1,
  };
}

export function narrowWeekdayNames(): string[] {
  const fmt = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
  return Array.from({ length: 7 }, (_, wd) =>
    fmt.format(new Date(2023, 0, 1 + wd)),
  );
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
