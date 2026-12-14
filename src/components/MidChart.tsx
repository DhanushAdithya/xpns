import { useMemo } from "preact/hooks";
import {
  daysInYear,
  jan1MondayOffset,
  monthOfYear,
  parseDateKey,
  ymdToIdx,
} from "../state/dates";
import { EARNED_COLOR, PALETTE, SPENT_COLOR } from "../state/palette";
import type { ChartFrequency, ChartVariant } from "../state/settings";
import type { Entry, FilterMode, Tag } from "../state/store";
import { formatMoney, monthNames } from "../ui/i18n";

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
  currency: string;
  privacy: boolean;
  onSelectMonth: (m: number) => void;
  onSelectYear: (y: number) => void;
  onSelectTag: (id: number) => void;
}) {
  const monthsShort = useMemo(() => monthNames(), []);
  const isAll = props.filterMode === "all";
  const hasTagFilter = !isAll && props.selectedTagIds.length > 0;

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
  const svgH = 164;
  const padTop = 10;
  const padBottom = 22;
  const plotH = svgH - padTop - padBottom;
  const midY = padTop + plotH / 2;
  const halfH = plotH / 2 - 4;
  const count = Math.max(1, stats.buckets.length);
  const colW = svgW / count;
  const barW = Math.max(3, Math.min(28, colW * 0.62));

  const isSimple = props.chartVariant === "simple";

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
  const allLineColor = stats.totalNet >= 0 ? EARNED_COLOR : SPENT_COLOR;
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

  const freqPeriodLabel =
    props.chartFrequency === "week"
      ? "Weekly"
      : props.chartFrequency === "year"
        ? "Yearly"
        : "Monthly";

  return (
    <section class="chart-sec" aria-label={`${freqPeriodLabel} cashflow chart`}>
      <div class="chart-head">
        {isAll ? (
          <div class="chart-legend">
            {isSimple ? (
              <span class="chart-legend-item">
                <span class="dot" style={{ background: allLineColor }} />
                <span class="chart-legend-label">Saved</span>
                <b
                  class={`chart-legend-val${stats.totalNet >= 0 ? " pos" : " neg"}`}
                >
                  {stats.totalNet >= 0 ? "+" : ""}
                  {formatMoney(stats.totalNet, props.currency, props.privacy)}
                </b>
              </span>
            ) : (
              <>
                <span class="chart-legend-item">
                  <span class="dot" style={{ background: EARNED_COLOR }} />
                  <span class="chart-legend-label">Earned</span>
                  <b class="chart-legend-val">
                    {formatMoney(
                      stats.totalEarned,
                      props.currency,
                      props.privacy,
                    )}
                  </b>
                </span>
                <span class="chart-legend-item">
                  <span class="dot" style={{ background: SPENT_COLOR }} />
                  <span class="chart-legend-label">Spent</span>
                  <b class="chart-legend-val">
                    {formatMoney(
                      stats.totalSpent,
                      props.currency,
                      props.privacy,
                    )}
                  </b>
                </span>
                <span class="chart-legend-item chart-net">
                  <span class="chart-legend-label">Net</span>
                  <b
                    class={`chart-legend-val${stats.totalNet >= 0 ? " pos" : " neg"}`}
                  >
                    {stats.totalNet >= 0 ? "+" : ""}
                    {formatMoney(stats.totalNet, props.currency, props.privacy)}
                  </b>
                </span>
              </>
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
      </div>

      <svg
        class="chart-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label={`${freqPeriodLabel} ${isSimple ? "line" : "cashflow"} chart`}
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
                  <linearGradient id="xpnsGrad-pos" x1="0" y1="0" x2="0" y2="1">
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
                  <linearGradient id="xpnsGrad-neg" x1="0" y1="1" x2="0" y2="0">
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
                      stop-opacity={tagSeries.length > 1 ? "0.2" : "0.32"}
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
            />
            <line
              x1="0"
              y1={padTop + (plotH - 12) / 2 + 6}
              x2={svgW}
              y2={padTop + (plotH - 12) / 2 + 6}
              stroke="var(--line)"
              stroke-width="1"
              stroke-dasharray="3,3"
            />
            <line
              x1="0"
              y1={zeroY}
              x2={svgW}
              y2={zeroY}
              stroke="var(--line)"
              stroke-width="1"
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
                      <path d={ap} fill={`url(#xpnsGrad-${s.id ?? "none"})`} />
                    )}
                    <path
                      d={lp}
                      fill="none"
                      stroke={s.color}
                      stroke-width="2.2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </g>
                );
              })
            )}

            {stats.buckets.map((b, i) => {
              const val = lineVals[i];
              const cx = i * colW + colW / 2;
              const cy = yOf(val);
              const ptColor =
                val > 0 ? EARNED_COLOR : val < 0 ? SPENT_COLOR : "var(--muted)";
              const dotR =
                props.chartFrequency === "week"
                  ? b.active
                    ? 2.8
                    : 2
                  : b.active
                    ? 4
                    : 3;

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

              return (
                <g
                  key={b.key}
                  class={`chart-col${b.active ? " on" : ""}`}
                  onClick={b.onSelect}
                >
                  <title>
                    {isAll
                      ? `${b.fullLabel} — Saved: ${val >= 0 ? "+" : ""}${formatMoney(val, props.currency, props.privacy)} (Earned ${formatMoney(b.earned, props.currency, props.privacy)}, Spent ${formatMoney(b.spent, props.currency, props.privacy)})`
                      : `${b.fullLabel} — ${tagTooltip || "No activity"}`}
                  </title>
                  <rect
                    x={i * colW + 1}
                    y={padTop}
                    width={Math.max(1, colW - 2)}
                    height={plotH}
                    fill={b.active ? "var(--hover)" : "transparent"}
                  />
                  {isAll ? (
                    <circle cx={cx} cy={cy} r={dotR} fill={ptColor} />
                  ) : (
                    tagSeries.map((s) => {
                      const tv = b.byTag.get(s.id) ?? 0;
                      if (tv === 0) return null;
                      return (
                        <circle
                          key={String(s.id)}
                          cx={cx}
                          cy={yOf(tv)}
                          r={dotR}
                          fill={s.color}
                        />
                      );
                    })
                  )}
                  {b.label && (
                    <text
                      x={cx}
                      y={svgH - 5}
                      text-anchor="middle"
                      fill={b.active ? "var(--text)" : "var(--muted)"}
                      font-size="10.5"
                      font-weight={b.active ? "700" : "600"}
                      font-family="system-ui, -apple-system, sans-serif"
                    >
                      {b.label}
                    </text>
                  )}
                </g>
              );
            })}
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
            />
            {stats.buckets.map((b, i) => {
              const eH =
                b.earned > 0
                  ? Math.max(3, (b.earned / stats.maxVal) * halfH)
                  : 0;
              const sH =
                b.spent > 0 ? Math.max(3, (b.spent / stats.maxVal) * halfH) : 0;
              const x = i * colW + (colW - barW) / 2;

              return (
                <g
                  key={b.key}
                  class={`chart-col${b.active ? " on" : ""}`}
                  onClick={b.onSelect}
                >
                  <title>{`${b.fullLabel} — Earned: ${formatMoney(b.earned, props.currency, props.privacy)}, Spent: ${formatMoney(b.spent, props.currency, props.privacy)}`}</title>
                  <rect
                    x={i * colW + 1}
                    y={padTop}
                    width={Math.max(1, colW - 2)}
                    height={plotH}
                    fill={b.active ? "var(--hover)" : "transparent"}
                  />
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
                  {b.label && (
                    <text
                      x={i * colW + colW / 2}
                      y={svgH - 5}
                      text-anchor="middle"
                      fill={b.active ? "var(--text)" : "var(--muted)"}
                      font-size="10.5"
                      font-weight={b.active ? "700" : "600"}
                      font-family="system-ui, -apple-system, sans-serif"
                    >
                      {b.label}
                    </text>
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
            />
            {stats.buckets.map((b, i) => {
              const fullH = plotH - 6;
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

              const tipParts = tagSeries
                .map((s) => {
                  const amt = b.byTag.get(s.id) ?? 0;
                  return amt !== 0
                    ? `${s.name}: ${amt > 0 ? "+" : ""}${formatMoney(amt, props.currency, props.privacy)}`
                    : null;
                })
                .filter(Boolean);

              return (
                <g
                  key={b.key}
                  class={`chart-col${b.active ? " on" : ""}`}
                  onClick={b.onSelect}
                >
                  <title>
                    {`${b.fullLabel} — ${tipParts.length ? tipParts.join(", ") : "No activity"}`}
                  </title>
                  <rect
                    x={i * colW + 1}
                    y={padTop}
                    width={Math.max(1, colW - 2)}
                    height={plotH}
                    fill={b.active ? "var(--hover)" : "transparent"}
                  />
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
                  {b.label && (
                    <text
                      x={i * colW + colW / 2}
                      y={svgH - 5}
                      text-anchor="middle"
                      fill={b.active ? "var(--text)" : "var(--muted)"}
                      font-size="10.5"
                      font-weight={b.active ? "700" : "600"}
                      font-family="system-ui, -apple-system, sans-serif"
                    >
                      {b.label}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}
      </svg>
    </section>
  );
}
