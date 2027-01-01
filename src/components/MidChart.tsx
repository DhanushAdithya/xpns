import { useMemo, useState } from "preact/hooks";
import {
  dayOfMonth,
  daysInYear,
  jan1MondayOffset,
  matrixLayout,
  matrixMonthLabels,
  monthOfYear,
  narrowWeekdayNames,
  parseDateKey,
  toDateKey,
  todayRef,
  weekdayOf,
  ymdToIdx,
} from "../state/dates";
import { EARNED_COLOR, PALETTE, SPENT_COLOR } from "../state/palette";
import type {
  AmountFormat,
  ChartFrequency,
  ChartVariant,
} from "../state/settings";
import type { Entry, FilterMode, Tag } from "../state/store";
import { formatLegendMoney, formatMoney, monthNames } from "../ui/i18n";

type HeatMetric = "earned" | "spent" | "net";

function heatLevel(val: number, maxVal: number): 0 | 1 | 2 | 3 | 4 {
  if (val <= 0) return 0;
  if (maxVal <= 1) return 4;
  const ratio = val / maxVal;
  if (ratio > 0.75) return 4;
  if (ratio > 0.5) return 3;
  if (ratio > 0.25) return 2;
  return 1;
}

interface ChartBucket {
  key: string | number;
  label: string;
  fullLabel: string;
  earned: number;
  spent: number;
  byTag: Map<number | null, number>;
  active: boolean;
  onSelect: () => void;
}

export function MidChart(props: {
  year: number;
  month: number;
  entries: Entry[];
  tags: Tag[];
  selectedTagIds: number[];
  filterMode: FilterMode;
  chartVariant: ChartVariant;
  chartFrequency: ChartFrequency;
  amountFormat: AmountFormat;
  currency: string;
  privacy: boolean;
  onSelectMonth: (m: number) => void;
  onSelectYear: (y: number) => void;
  onSelectTag: (id: number) => void;
}) {
  const monthsShort = useMemo(() => monthNames(), []);
  const wdNames = useMemo(() => narrowWeekdayNames(), []);
  const today = useMemo(() => todayRef(), []);
  const isAll = props.filterMode === "all";
  const hasTagFilter = !isAll && props.selectedTagIds.length > 0;
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [heatMetric, setHeatMetric] = useState<HeatMetric | null>(null);

  const showMatrix = matrixOpen || (isAll && heatMetric !== null);
  const activeHeat: HeatMetric = heatMetric ?? "net";

  const onToggleMetric = (metric: HeatMetric) => {
    if (heatMetric === metric) {
      setHeatMetric(null);
      return;
    }
    setHeatMetric(metric);
  };

  const onToggleMatrixView = () => {
    if (showMatrix) {
      setMatrixOpen(false);
      setHeatMetric(null);
    } else {
      setMatrixOpen(true);
    }
  };

  const stats = useMemo(() => {
    const allowed = hasTagFilter ? new Set(props.selectedTagIds) : null;
    const scoped = props.entries.filter(
      (e) => !allowed || e.tagIds.some((tid) => allowed.has(tid)),
    );

    const buckets: ChartBucket[] = [];

    const addToBucket = (b: ChartBucket, e: Entry) => {
      if (e.kind === "transfer") return;
      const signed = e.kind === "income" ? e.amount : -e.amount;
      if (e.kind === "income") {
        b.earned += e.amount;
      } else {
        b.spent += e.amount;
      }
      if (e.tagIds.length === 0) {
        b.byTag.set(null, (b.byTag.get(null) ?? 0) + signed);
      } else {
        for (const tid of e.tagIds) {
          if (allowed && !allowed.has(tid)) continue;
          b.byTag.set(tid, (b.byTag.get(tid) ?? 0) + signed);
        }
      }
    };

    if (props.chartFrequency === "week") {
      const totalDays = daysInYear(props.year);
      const offset = jan1MondayOffset(props.year);
      const weekCount = Math.ceil((offset + totalDays) / 7);

      for (let w = 0; w < weekCount; w++) {
        const startIdx = Math.max(0, w * 7 - offset);
        const endIdx = Math.min(totalDays - 1, (w + 1) * 7 - 1 - offset);
        const startM = monthOfYear(props.year, startIdx);
        const endM = monthOfYear(props.year, endIdx);
        const isActive = props.month >= startM && props.month <= endM;
        const showLabel = w === 0 || (w + 1) % 10 === 0 || w === weekCount - 1;
        buckets.push({
          key: `w${w}`,
          label: showLabel ? `W${w + 1}` : "",
          fullLabel: `W${w + 1} (${monthsShort[startM]}) ${props.year}`,
          earned: 0,
          spent: 0,
          byTag: new Map(),
          active: isActive,
          onSelect: () => props.onSelectMonth(startM),
        });
      }

      for (const e of scoped) {
        const p = parseDateKey(e.date);
        if (!p || p.y !== props.year) continue;
        const idx = ymdToIdx(p.y, p.m, p.d);
        const w = Math.floor((idx + offset) / 7);
        if (buckets[w]) addToBucket(buckets[w], e);
      }
    } else if (props.chartFrequency === "year") {
      let minYear = props.year - 4;
      let maxYear = props.year;

      for (const e of scoped) {
        const p = parseDateKey(e.date);
        if (!p) continue;
        if (p.y < minYear) minYear = p.y;
        if (p.y > maxYear) maxYear = p.y;
      }

      const byYear = new Map<number, ChartBucket>();
      for (let y = minYear; y <= maxYear; y++) {
        const b: ChartBucket = {
          key: y,
          label: String(y),
          fullLabel: String(y),
          earned: 0,
          spent: 0,
          byTag: new Map(),
          active: y === props.year,
          onSelect: () => props.onSelectYear(y),
        };
        buckets.push(b);
        byYear.set(y, b);
      }

      for (const e of scoped) {
        const p = parseDateKey(e.date);
        if (!p) continue;
        const b = byYear.get(p.y);
        if (b) addToBucket(b, e);
      }
    } else {
      for (let m = 0; m < 12; m++) {
        buckets.push({
          key: m,
          label: monthsShort[m],
          fullLabel: `${monthsShort[m]} ${props.year}`,
          earned: 0,
          spent: 0,
          byTag: new Map(),
          active: m === props.month,
          onSelect: () => props.onSelectMonth(m),
        });
      }

      for (const e of scoped) {
        const p = parseDateKey(e.date);
        if (!p || p.y !== props.year) continue;
        if (buckets[p.m]) addToBucket(buckets[p.m], e);
      }
    }

    const totalEarned = buckets.reduce((s, b) => s + b.earned, 0);
    const totalSpent = buckets.reduce((s, b) => s + b.spent, 0);
    const net = buckets.map((b) => b.earned - b.spent);
    const totalNet = totalEarned - totalSpent;
    const maxVal = Math.max(
      1,
      ...buckets.map((b) => b.earned),
      ...buckets.map((b) => b.spent),
    );

    const tagTotals = new Map<number | null, number>();
    for (const b of buckets) {
      for (const [tid, amt] of b.byTag.entries()) {
        tagTotals.set(tid, (tagTotals.get(tid) ?? 0) + amt);
      }
    }

    return {
      buckets,
      net,
      totalEarned,
      totalSpent,
      totalNet,
      maxVal,
      tagTotals,
    };
  }, [
    props.entries,
    props.year,
    props.month,
    hasTagFilter,
    props.selectedTagIds,
    props.chartFrequency,
    monthsShort,
  ]);

  const tagSeries = useMemo(() => {
    const allowed = hasTagFilter ? new Set(props.selectedTagIds) : null;
    const series: {
      id: number | null;
      name: string;
      color: string;
      total: number;
    }[] = [];

    for (const t of props.tags) {
      if (allowed && !allowed.has(t.id)) continue;
      series.push({
        id: t.id,
        name: t.name,
        color: PALETTE[t.color],
        total: stats.tagTotals.get(t.id) ?? 0,
      });
    }

    if (!allowed) {
      const untagged = stats.tagTotals.get(null) ?? 0;
      if (untagged > 0 || series.length === 0) {
        series.push({
          id: null,
          name: "Untagged",
          color: "var(--muted)",
          total: untagged,
        });
      }
    }
    return series;
  }, [props.tags, props.selectedTagIds, hasTagFilter, stats.tagTotals]);

  const svgW = 688;
  const svgH = 128;
  const padTop = 6;
  const padBottom = 6;
  const plotH = svgH - padTop - padBottom;
  const midY = svgH / 2;
  const halfH = plotH / 2 - 2;
  const count = Math.max(1, stats.buckets.length);
  const colW = svgW / count;
  const barW = Math.max(3, Math.min(28, colW * 0.62));

  const tagBounds = useMemo(() => {
    if (isAll) return { min: 0, max: 1, maxAbs: 1 };
    let min = 0;
    let max = 0;
    let maxAbs = 1;
    for (const b of stats.buckets) {
      for (const s of tagSeries) {
        const v = b.byTag.get(s.id) ?? 0;
        if (v < min) min = v;
        if (v > max) max = v;
        const abs = Math.abs(v);
        if (abs > maxAbs) maxAbs = abs;
      }
    }
    return { min, max, maxAbs };
  }, [isAll, stats.buckets, tagSeries]);

  const lineVals = isAll ? stats.net : stats.buckets.map((b) => b.spent);
  const minLine = isAll ? Math.min(0, ...lineVals) : tagBounds.min;
  const maxLine = isAll ? Math.max(0, ...lineVals) : tagBounds.max;
  const lineSpan = maxLine - minLine || 1;
  const yOf = (val: number) =>
    padTop + 6 + ((maxLine - val) / lineSpan) * (plotH - 12);
  const zeroY = yOf(0);
  const allCoords = lineVals.map((v, i) => ({
    x: i * colW + colW / 2,
    y: yOf(v),
  }));
  const buildLinePath = (coords: { x: number; y: number }[]) =>
    coords
      .map(
        (c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`,
      )
      .join(" ");
  const buildAreaPath = (coords: { x: number; y: number }[], baseY: number) => {
    if (coords.length === 0) return "";
    const lp = buildLinePath(coords);
    const last = coords[coords.length - 1];
    const first = coords[0];
    return `${lp} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${first.x.toFixed(1)} ${baseY.toFixed(1)} Z`;
  };
  const allLinePath = buildLinePath(allCoords);
  const allAreaPath = buildAreaPath(allCoords, zeroY);

  const matrixData = useMemo(() => {
    const allowed = hasTagFilter ? new Set(props.selectedTagIds) : null;
    const earnedByDay = new Map<string, number>();
    const spentByDay = new Map<string, number>();
    let maxEarned = 0;
    let maxSpent = 0;
    let maxAbsNet = 0;

    for (const e of props.entries) {
      if (e.kind === "transfer") continue;
      if (allowed && !e.tagIds.some((tid) => allowed.has(tid))) continue;
      const p = parseDateKey(e.date);
      if (!p || p.y !== props.year) continue;
      if (e.kind === "income") {
        earnedByDay.set(e.date, (earnedByDay.get(e.date) ?? 0) + e.amount);
      } else {
        spentByDay.set(e.date, (spentByDay.get(e.date) ?? 0) + e.amount);
      }
    }

    const totalDays = daysInYear(props.year);
    for (let idx = 0; idx < totalDays; idx++) {
      const m = monthOfYear(props.year, idx);
      const d = dayOfMonth(props.year, idx);
      const key = toDateKey(props.year, m, d);
      const e = earnedByDay.get(key) ?? 0;
      const s = spentByDay.get(key) ?? 0;
      const n = Math.abs(e - s);
      if (e > maxEarned) maxEarned = e;
      if (s > maxSpent) maxSpent = s;
      if (n > maxAbsNet) maxAbsNet = n;
    }

    return { earnedByDay, spentByDay, maxEarned, maxSpent, maxAbsNet };
  }, [props.entries, props.year, hasTagFilter, props.selectedTagIds]);

  const layout = useMemo(() => matrixLayout(props.year, 0), [props.year]);
  const monthLabels = useMemo(
    () => matrixMonthLabels(props.year, 0),
    [props.year],
  );
  const heatColor =
    activeHeat === "earned"
      ? "var(--earned)"
      : activeHeat === "spent"
        ? "var(--spent)"
        : "var(--text)";

  const freqPeriodLabel =
    props.chartFrequency === "week"
      ? "Weekly"
      : props.chartFrequency === "year"
        ? "Yearly"
        : "Monthly";

  const isSimple = props.chartVariant === "simple";

  return (
    <section
      class="chart-sec"
      aria-label={
        showMatrix
          ? `${props.year} ${activeHeat} heatmap matrix`
          : `${freqPeriodLabel} cashflow chart`
      }
    >
      <div class="chart-head">
        {isAll ? (
          <div class="chart-legend chart-legend-metrics">
            {(heatMetric === null || heatMetric === "earned") && (
              <button
                type="button"
                class={`chart-legend-item chart-legend-btn chart-metric-btn${heatMetric === "earned" ? " on" : ""}`}
                aria-pressed={heatMetric === "earned"}
                onClick={() => onToggleMetric("earned")}
                title={
                  heatMetric === "earned" ? "Show all" : "Show earned heatmap"
                }
              >
                <span class="dot" style={{ background: EARNED_COLOR }} />
                <span class="chart-legend-label">Earned</span>
                <b class="chart-legend-val">
                  {formatLegendMoney(
                    stats.totalEarned,
                    props.currency,
                    props.privacy,
                    props.amountFormat,
                  )}
                </b>
              </button>
            )}
            {(heatMetric === null || heatMetric === "spent") && (
              <button
                type="button"
                class={`chart-legend-item chart-legend-btn chart-metric-btn${heatMetric === "spent" ? " on" : ""}`}
                aria-pressed={heatMetric === "spent"}
                onClick={() => onToggleMetric("spent")}
                title={
                  heatMetric === "spent" ? "Show all" : "Show spent heatmap"
                }
              >
                <span class="dot" style={{ background: SPENT_COLOR }} />
                <span class="chart-legend-label">Spent</span>
                <b class="chart-legend-val">
                  {formatLegendMoney(
                    stats.totalSpent,
                    props.currency,
                    props.privacy,
                    props.amountFormat,
                  )}
                </b>
              </button>
            )}
            {(heatMetric === null || heatMetric === "net") && (
              <button
                type="button"
                class={`chart-legend-item chart-legend-btn chart-metric-btn chart-net${heatMetric === "net" ? " on" : ""}`}
                aria-pressed={heatMetric === "net"}
                onClick={() => onToggleMetric("net")}
                title={heatMetric === "net" ? "Show all" : "Show net heatmap"}
              >
                <span class="chart-legend-label">Net</span>
                <b
                  class={`chart-legend-val${stats.totalNet >= 0 ? " pos" : " neg"}`}
                >
                  {stats.totalNet >= 0 ? "+" : ""}
                  {formatLegendMoney(
                    stats.totalNet,
                    props.currency,
                    props.privacy,
                    props.amountFormat,
                  )}
                </b>
              </button>
            )}
          </div>
        ) : (
          <div class="chart-legend">
            {tagSeries.map((s) =>
              s.id !== null ? (
                <button
                  key={String(s.id)}
                  type="button"
                  class="chart-legend-item chart-legend-btn"
                  onClick={() => props.onSelectTag(s.id!)}
                  title={`Focus ${s.name}`}
                >
                  <span class="dot" style={{ background: s.color }} />
                  <span class="chart-legend-label">{s.name}</span>
                  <b class="chart-legend-val">
                    {s.total > 0 ? "+" : ""}
                    {formatMoney(s.total, props.currency, props.privacy)}
                  </b>
                </button>
              ) : (
                <span key="untagged" class="chart-legend-item">
                  <span class="dot" style={{ background: s.color }} />
                  <span class="chart-legend-label">{s.name}</span>
                  <b class="chart-legend-val">
                    {s.total > 0 ? "+" : ""}
                    {formatMoney(s.total, props.currency, props.privacy)}
                  </b>
                </span>
              ),
            )}
          </div>
        )}

        <button
          type="button"
          class={`chart-mode-btn${showMatrix ? " on" : ""}`}
          onClick={onToggleMatrixView}
          aria-pressed={showMatrix}
          aria-label={showMatrix ? "Show chart view" : "Show matrix view"}
          title={showMatrix ? "Show chart" : "Show matrix"}
        >
          {showMatrix ? (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <line x1="6" y1="20" x2="6" y2="14" />
              <line x1="12" y1="20" x2="12" y2="6" />
              <line x1="18" y1="20" x2="18" y2="10" />
            </svg>
          ) : (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="5" height="5" />
              <rect x="10" y="3" width="5" height="5" />
              <rect x="17" y="3" width="4" height="5" />
              <rect x="3" y="10" width="5" height="5" />
              <rect x="10" y="10" width="5" height="5" />
              <rect x="17" y="10" width="4" height="5" />
              <rect x="3" y="17" width="5" height="4" />
              <rect x="10" y="17" width="5" height="4" />
              <rect x="17" y="17" width="4" height="4" />
            </svg>
          )}
        </button>
      </div>

      <div class="chart-body">
        {showMatrix ? (
          <div
            class="chart-matrix-wrap"
            style={{ "--heat-color": heatColor } as Record<string, string>}
          >
            <div class="chart-mx-scroll">
              <div
                class="mx"
                style={{
                  gridTemplateColumns: `14px repeat(${layout.colCount}, var(--mx))`,
                  gridTemplateRows: `12px repeat(${layout.rows.length}, var(--mx))`,
                }}
              >
                {monthLabels.map((l) => (
                  <button
                    key={`m${l.m}`}
                    type="button"
                    class={`mx-lab${l.m === props.month ? " on" : ""}`}
                    style={{ gridColumn: `${l.col + 2} / span 2`, gridRow: 1 }}
                    aria-label={`Jump to ${monthsShort[l.m]} ${props.year}`}
                    onClick={() => props.onSelectMonth(l.m)}
                  >
                    {monthsShort[l.m]}
                  </button>
                ))}
                {layout.rows.map((wd, i) => (
                  <span key={`w${wd}`} class="mx-wd" style={{ gridRow: i + 2 }}>
                    {wdNames[wd]}
                  </span>
                ))}
                {Array.from({ length: daysInYear(props.year) }, (_, idx) => {
                  const wd = weekdayOf(props.year, idx);
                  const row = layout.rowOf(wd);
                  const col = layout.colOf(idx);
                  const m = monthOfYear(props.year, idx);
                  const d = dayOfMonth(props.year, idx);
                  const key = toDateKey(props.year, m, d);
                  const earned = matrixData.earnedByDay.get(key) ?? 0;
                  const spent = matrixData.spentByDay.get(key) ?? 0;
                  const net = earned - spent;
                  const val =
                    activeHeat === "earned"
                      ? earned
                      : activeHeat === "spent"
                        ? spent
                        : Math.abs(net);
                  const maxVal =
                    activeHeat === "earned"
                      ? matrixData.maxEarned
                      : activeHeat === "spent"
                        ? matrixData.maxSpent
                        : matrixData.maxAbsNet;
                  const level = heatLevel(val, maxVal);
                  const isToday =
                    props.year === today.y && m === today.m && d === today.d;
                  const isFuture =
                    props.year > today.y ||
                    (props.year === today.y &&
                      (m > today.m || (m === today.m && d > today.d)));
                  const metricText =
                    activeHeat === "earned"
                      ? `Earned ${formatMoney(earned, props.currency, props.privacy)}`
                      : activeHeat === "spent"
                        ? `Spent ${formatMoney(spent, props.currency, props.privacy)}`
                        : `Net ${net >= 0 ? "+" : ""}${formatMoney(net, props.currency, props.privacy)}`;
                  const label =
                    val > 0
                      ? `${monthsShort[m]} ${d}, ${props.year}: ${metricText}`
                      : `${monthsShort[m]} ${d}, ${props.year}`;

                  return (
                    <button
                      key={idx}
                      type="button"
                      class={`mx-cell${level > 0 ? ` lv${level}` : ""}${isFuture ? " f" : ""}${isToday ? " t" : ""}${m === props.month ? " cur-m" : ""}`}
                      style={{ gridColumn: col + 1, gridRow: row + 1 }}
                      aria-label={label}
                      title={label}
                      onClick={() => props.onSelectMonth(m)}
                    />
                  );
                })}
              </div>
            </div>
            <div class="mx-legend" aria-hidden="true">
              <span>Less</span>
              <span class="mx-leg-cell" />
              <span class="mx-leg-cell lv1" />
              <span class="mx-leg-cell lv2" />
              <span class="mx-leg-cell lv3" />
              <span class="mx-leg-cell lv4" />
              <span>More</span>
            </div>
          </div>
        ) : (
          <div
            class="chart-stage"
            role="img"
            aria-label={`${freqPeriodLabel} ${isSimple ? "line" : "cashflow"} chart`}
          >
            <div class="chart-plot">
              <svg
                class="chart-plot-svg"
                viewBox={`0 0 ${svgW} ${svgH}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {isSimple ? (
                  <>
                    <defs>
                      {isAll ? (
                        <>
                          <clipPath id="xpnsClip-pos">
                            <rect x="0" y="0" width={svgW} height={zeroY} />
                          </clipPath>
                          <clipPath id="xpnsClip-neg">
                            <rect
                              x="0"
                              y={zeroY}
                              width={svgW}
                              height={Math.max(0, svgH - zeroY)}
                            />
                          </clipPath>
                          <linearGradient
                            id="xpnsGrad-pos"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stop-color={EARNED_COLOR}
                              stop-opacity="0.32"
                            />
                            <stop
                              offset="100%"
                              stop-color={EARNED_COLOR}
                              stop-opacity="0.02"
                            />
                          </linearGradient>
                          <linearGradient
                            id="xpnsGrad-neg"
                            x1="0"
                            y1="1"
                            x2="0"
                            y2="0"
                          >
                            <stop
                              offset="0%"
                              stop-color={SPENT_COLOR}
                              stop-opacity="0.32"
                            />
                            <stop
                              offset="100%"
                              stop-color={SPENT_COLOR}
                              stop-opacity="0.02"
                            />
                          </linearGradient>
                        </>
                      ) : (
                        tagSeries.map((s) => (
                          <linearGradient
                            id={`xpnsGrad-${s.id ?? "none"}`}
                            key={String(s.id)}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stop-color={s.color}
                              stop-opacity={
                                tagSeries.length > 1 ? "0.2" : "0.32"
                              }
                            />
                            <stop
                              offset="100%"
                              stop-color={s.color}
                              stop-opacity="0.02"
                            />
                          </linearGradient>
                        ))
                      )}
                    </defs>

                    <line
                      x1="0"
                      y1={padTop + 6}
                      x2={svgW}
                      y2={padTop + 6}
                      stroke="var(--line)"
                      stroke-width="1"
                      stroke-dasharray="3,3"
                      vector-effect="non-scaling-stroke"
                    />
                    <line
                      x1="0"
                      y1={padTop + (plotH - 12) / 2 + 6}
                      x2={svgW}
                      y2={padTop + (plotH - 12) / 2 + 6}
                      stroke="var(--line)"
                      stroke-width="1"
                      stroke-dasharray="3,3"
                      vector-effect="non-scaling-stroke"
                    />
                    <line
                      x1="0"
                      y1={zeroY}
                      x2={svgW}
                      y2={zeroY}
                      stroke="var(--line)"
                      stroke-width="1"
                      vector-effect="non-scaling-stroke"
                    />

                    {isAll ? (
                      <>
                        <g clip-path="url(#xpnsClip-pos)">
                          {allAreaPath && (
                            <path d={allAreaPath} fill="url(#xpnsGrad-pos)" />
                          )}
                          <path
                            d={allLinePath}
                            fill="none"
                            stroke={EARNED_COLOR}
                            stroke-width="2.2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            vector-effect="non-scaling-stroke"
                          />
                        </g>
                        <g clip-path="url(#xpnsClip-neg)">
                          {allAreaPath && (
                            <path d={allAreaPath} fill="url(#xpnsGrad-neg)" />
                          )}
                          <path
                            d={allLinePath}
                            fill="none"
                            stroke={SPENT_COLOR}
                            stroke-width="2.2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            vector-effect="non-scaling-stroke"
                          />
                        </g>
                      </>
                    ) : (
                      tagSeries.map((s) => {
                        const coords = stats.buckets.map((b, i) => ({
                          x: i * colW + colW / 2,
                          y: yOf(b.byTag.get(s.id) ?? 0),
                        }));
                        const lp = buildLinePath(coords);
                        const ap = buildAreaPath(coords, zeroY);
                        return (
                          <g key={String(s.id)}>
                            {ap && (
                              <path
                                d={ap}
                                fill={`url(#xpnsGrad-${s.id ?? "none"})`}
                              />
                            )}
                            <path
                              d={lp}
                              fill="none"
                              stroke={s.color}
                              stroke-width="2.2"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                              vector-effect="non-scaling-stroke"
                            />
                          </g>
                        );
                      })
                    )}
                  </>
                ) : isAll ? (
                  <>
                    <line
                      x1="0"
                      y1={midY}
                      x2={svgW}
                      y2={midY}
                      stroke="var(--line)"
                      stroke-width="1.5"
                      vector-effect="non-scaling-stroke"
                    />
                    {stats.buckets.map((b, i) => {
                      const eH =
                        b.earned > 0
                          ? Math.max(3, (b.earned / stats.maxVal) * halfH)
                          : 0;
                      const sH =
                        b.spent > 0
                          ? Math.max(3, (b.spent / stats.maxVal) * halfH)
                          : 0;
                      const x = i * colW + (colW - barW) / 2;

                      return (
                        <g key={b.key}>
                          {eH > 0 ? (
                            <rect
                              x={x}
                              y={midY - eH}
                              width={barW}
                              height={eH}
                              fill={EARNED_COLOR}
                            />
                          ) : (
                            <rect
                              x={x}
                              y={midY - 2}
                              width={barW}
                              height={2}
                              fill="var(--cell)"
                            />
                          )}
                          {sH > 0 ? (
                            <rect
                              x={x}
                              y={midY + 1}
                              width={barW}
                              height={sH}
                              fill={SPENT_COLOR}
                            />
                          ) : (
                            <rect
                              x={x}
                              y={midY + 1}
                              width={barW}
                              height={2}
                              fill="var(--cell)"
                            />
                          )}
                        </g>
                      );
                    })}
                  </>
                ) : (
                  <>
                    <line
                      x1="0"
                      y1={padTop + plotH}
                      x2={svgW}
                      y2={padTop + plotH}
                      stroke="var(--line)"
                      stroke-width="1.5"
                      vector-effect="non-scaling-stroke"
                    />
                    {stats.buckets.map((b, i) => {
                      const fullH = plotH - 4;
                      const activeTags = tagSeries
                        .map((s) => ({
                          key: String(s.id),
                          amt: b.byTag.get(s.id) ?? 0,
                          color: s.color,
                        }))
                        .filter((s) => s.amt !== 0)
                        .sort((a, c) => Math.abs(c.amt) - Math.abs(a.amt));

                      const n = activeTags.length;
                      const segW =
                        n <= 1
                          ? barW
                          : Math.max(
                              2.5,
                              Math.min(
                                barW * 0.78,
                                (colW * 0.84) / (1 + (n - 1) * 0.62),
                              ),
                            );
                      const step = segW * 0.62;
                      const groupW = n <= 1 ? barW : segW + (n - 1) * step;
                      const startX = i * colW + (colW - groupW) / 2;

                      return (
                        <g key={b.key}>
                          {n > 0 ? (
                            activeTags.map((seg, k) => {
                              const h = Math.max(
                                3,
                                (Math.abs(seg.amt) / tagBounds.maxAbs) * fullH,
                              );
                              return (
                                <rect
                                  key={seg.key}
                                  x={startX + k * step}
                                  y={padTop + plotH - h}
                                  width={segW}
                                  height={h}
                                  fill={seg.color}
                                  stroke={n > 1 ? "var(--surface)" : undefined}
                                  stroke-width={n > 1 ? "1" : undefined}
                                  vector-effect="non-scaling-stroke"
                                />
                              );
                            })
                          ) : (
                            <rect
                              x={i * colW + (colW - barW) / 2}
                              y={padTop + plotH - 2}
                              width={barW}
                              height={2}
                              fill="var(--cell)"
                            />
                          )}
                        </g>
                      );
                    })}
                  </>
                )}
              </svg>

              <div class="chart-overlay">
                {stats.buckets.map((b, i) => {
                  const val = lineVals[i];
                  const ptColor =
                    val > 0
                      ? EARNED_COLOR
                      : val < 0
                        ? SPENT_COLOR
                        : "var(--muted)";
                  const dotSize =
                    props.chartFrequency === "week"
                      ? b.active
                        ? 5.5
                        : 4
                      : b.active
                        ? 8
                        : 6;
                  const tagTooltip = !isAll
                    ? tagSeries
                        .map((s) => {
                          const amt = b.byTag.get(s.id) ?? 0;
                          return amt !== 0
                            ? `${s.name}: ${amt > 0 ? "+" : ""}${formatMoney(amt, props.currency, props.privacy)}`
                            : null;
                        })
                        .filter(Boolean)
                        .join(", ")
                    : "";
                  const tip = isSimple
                    ? isAll
                      ? `${b.fullLabel} — Saved: ${val >= 0 ? "+" : ""}${formatMoney(val, props.currency, props.privacy)} (Earned ${formatMoney(b.earned, props.currency, props.privacy)}, Spent ${formatMoney(b.spent, props.currency, props.privacy)})`
                      : `${b.fullLabel} — ${tagTooltip || "No activity"}`
                    : isAll
                      ? `${b.fullLabel} — Earned: ${formatMoney(b.earned, props.currency, props.privacy)}, Spent: ${formatMoney(b.spent, props.currency, props.privacy)}`
                      : `${b.fullLabel} — ${tagTooltip || "No activity"}`;

                  return (
                    <button
                      key={b.key}
                      type="button"
                      class={`chart-col-btn${b.active ? " on" : ""}`}
                      title={tip}
                      aria-label={tip}
                      onClick={b.onSelect}
                    >
                      {isSimple &&
                        (isAll ? (
                          <span
                            class="chart-dot"
                            style={{
                              top: `${(yOf(val) / svgH) * 100}%`,
                              width: `${dotSize}px`,
                              height: `${dotSize}px`,
                              background: ptColor,
                            }}
                          />
                        ) : (
                          tagSeries.map((s) => {
                            const tv = b.byTag.get(s.id) ?? 0;
                            if (tv === 0) return null;
                            return (
                              <span
                                key={String(s.id)}
                                class="chart-dot"
                                style={{
                                  top: `${(yOf(tv) / svgH) * 100}%`,
                                  width: `${dotSize}px`,
                                  height: `${dotSize}px`,
                                  background: s.color,
                                }}
                              />
                            );
                          })
                        ))}
                    </button>
                  );
                })}
              </div>
            </div>

            <div class="chart-labels" aria-hidden="true">
              {stats.buckets.map((b) => (
                <span key={b.key} class={`chart-label${b.active ? " on" : ""}`}>
                  {b.label}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
