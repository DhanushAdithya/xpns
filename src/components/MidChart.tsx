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
import { formatCompactMoney, formatMoney, monthNames } from "../ui/i18n";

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
  activeTag: Tag | undefined;
  filterMode: FilterMode;
  chartVariant: ChartVariant;
  chartFrequency: ChartFrequency;
  currency: string;
  onSelectMonth: (m: number) => void;
  onSelectYear: (y: number) => void;
  onSelectTag: (idx: number) => void;
}) {
  const monthsShort = useMemo(() => monthNames(), []);

  const stats = useMemo(() => {
    const scoped = props.entries.filter(
      (e) =>
        props.filterMode !== "tag" ||
        !props.activeTag ||
        e.tagId === props.activeTag.id,
    );

    const buckets: ChartBucket[] = [];

    const addToBucket = (b: ChartBucket, e: Entry) => {
      if (e.kind === "income") {
        b.earned += e.amount;
      } else {
        b.spent += e.amount;
        b.byTag.set(e.tagId, (b.byTag.get(e.tagId) ?? 0) + e.amount);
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
    props.filterMode,
    props.activeTag,
    props.chartFrequency,
    monthsShort,
  ]);

  const tagSeries = useMemo(() => {
    const series: {
      id: number | null;
      name: string;
      color: string;
      total: number;
      tagIndex: number;
    }[] = [];
    props.tags.forEach((t, idx) => {
      series.push({
        id: t.id,
        name: t.name,
        color: PALETTE[t.color],
        total: stats.tagTotals.get(t.id) ?? 0,
        tagIndex: idx,
      });
    });
    const untagged = stats.tagTotals.get(null) ?? 0;
    if (untagged > 0 || series.length === 0) {
      series.push({
        id: null,
        name: "Untagged",
        color: "var(--muted)",
        total: untagged,
        tagIndex: -1,
      });
    }
    return series;
  }, [props.tags, stats.tagTotals]);

  const tagColor = props.activeTag
    ? PALETTE[props.activeTag.color]
    : SPENT_COLOR;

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
  const isAll = props.filterMode === "all";
  const isAllTags = props.filterMode === "tags";

  const lineVals = isAll ? stats.net : stats.buckets.map((b) => b.spent);
  const maxTagSeriesVal = useMemo(() => {
    if (!isAllTags) return 1;
    let m = 1;
    for (const b of stats.buckets) {
      for (const s of tagSeries) {
        const v = b.byTag.get(s.id) ?? 0;
        if (v > m) m = v;
      }
    }
    return m;
  }, [isAllTags, stats.buckets, tagSeries]);

  const minLine = isAllTags ? 0 : Math.min(0, ...lineVals);
  const maxLine = isAllTags ? maxTagSeriesVal : Math.max(0, ...lineVals);
  const lineSpan = maxLine - minLine || 1;
  const yOf = (val: number) =>
    padTop + 6 + ((maxLine - val) / lineSpan) * (plotH - 12);
  const zeroY = yOf(0);
  const linePoints = lineVals
    .map((v, i) => `${i * colW + colW / 2},${yOf(v)}`)
    .join(" ");
  const lineColor = isAll
    ? stats.totalNet >= 0
      ? EARNED_COLOR
      : SPENT_COLOR
    : tagColor;
  const peakDisplay = isSimple
    ? isAllTags
      ? maxTagSeriesVal > 1
        ? maxTagSeriesVal
        : 0
      : lineVals.reduce(
          (best, v) => (Math.abs(v) > Math.abs(best) ? v : best),
          0,
        )
    : stats.maxVal > 1
      ? stats.maxVal
      : 0;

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
                <span class="dot" style={{ background: lineColor }} />
                <span class="chart-legend-label">Saved</span>
                <b
                  class={`chart-legend-val${stats.totalNet >= 0 ? " pos" : " neg"}`}
                >
                  {stats.totalNet >= 0 ? "+" : ""}
                  {formatMoney(stats.totalNet, props.currency)}
                </b>
              </span>
            ) : (
              <>
                <span class="chart-legend-item">
                  <span class="dot" style={{ background: EARNED_COLOR }} />
                  <span class="chart-legend-label">Earned</span>
                  <b class="chart-legend-val">
                    {formatMoney(stats.totalEarned, props.currency)}
                  </b>
                </span>
                <span class="chart-legend-item">
                  <span class="dot" style={{ background: SPENT_COLOR }} />
                  <span class="chart-legend-label">Spent</span>
                  <b class="chart-legend-val">
                    {formatMoney(stats.totalSpent, props.currency)}
                  </b>
                </span>
                <span class="chart-legend-item chart-net">
                  <span class="chart-legend-label">Net</span>
                  <b
                    class={`chart-legend-val${stats.totalNet >= 0 ? " pos" : " neg"}`}
                  >
                    {stats.totalNet >= 0 ? "+" : ""}
                    {formatMoney(stats.totalNet, props.currency)}
                  </b>
                </span>
              </>
            )}
          </div>
        ) : isAllTags ? (
          <div class="chart-legend">
            {tagSeries.map((s) =>
              s.tagIndex >= 0 ? (
                <button
                  key={String(s.id)}
                  type="button"
                  class="chart-legend-item chart-legend-btn"
                  onClick={() => props.onSelectTag(s.tagIndex)}
                  title={`Filter by ${s.name}`}
                >
                  <span class="dot" style={{ background: s.color }} />
                  <span class="chart-legend-label">{s.name}</span>
                  <b class="chart-legend-val">
                    {formatMoney(s.total, props.currency)}
                  </b>
                </button>
              ) : (
                <span key="untagged" class="chart-legend-item">
                  <span class="dot" style={{ background: s.color }} />
                  <span class="chart-legend-label">{s.name}</span>
                  <b class="chart-legend-val">
                    {formatMoney(s.total, props.currency)}
                  </b>
                </span>
              ),
            )}
          </div>
        ) : (
          <div class="chart-legend">
            <span class="chart-legend-item">
              <span class="dot" style={{ background: tagColor }} />
              <span class="chart-legend-label">
                {props.activeTag?.name ?? "Tag"} spent
              </span>
              <b class="chart-legend-val">
                {formatMoney(stats.totalSpent, props.currency)}
              </b>
            </span>
          </div>
        )}
        <span class="chart-peak">
          Peak {formatCompactMoney(peakDisplay, props.currency)}
        </span>
      </div>

      <svg
        class="chart-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label={`${freqPeriodLabel} ${isSimple ? "line" : "cashflow"} chart`}
      >
        {isSimple ? (
          <>
            <line
              x1="0"
              y1={zeroY}
              x2={svgW}
              y2={zeroY}
              stroke="var(--line)"
              stroke-width="1.5"
              stroke-dasharray={minLine < 0 && maxLine > 0 ? "4 3" : undefined}
            />
            {isAllTags ? (
              tagSeries.map((s) => {
                const pts = stats.buckets
                  .map(
                    (b, i) =>
                      `${i * colW + colW / 2},${yOf(b.byTag.get(s.id) ?? 0)}`,
                  )
                  .join(" ");
                return (
                  <polyline
                    key={String(s.id)}
                    fill="none"
                    stroke={s.color}
                    stroke-width="2"
                    stroke-linejoin="miter"
                    points={pts}
                  />
                );
              })
            ) : (
              <polyline
                fill="none"
                stroke={lineColor}
                stroke-width="2"
                stroke-linejoin="miter"
                points={linePoints}
              />
            )}
            {stats.buckets.map((b, i) => {
              const val = lineVals[i];
              const cx = i * colW + colW / 2;
              const cy = yOf(val);
              const ptColor = isAll
                ? val > 0
                  ? EARNED_COLOR
                  : val < 0
                    ? SPENT_COLOR
                    : "var(--muted)"
                : tagColor;
              const ptSize =
                props.chartFrequency === "week"
                  ? b.active
                    ? 5
                    : 4
                  : b.active
                    ? 8
                    : 6;

              const tagTooltip = isAllTags
                ? tagSeries
                    .map(
                      (s) =>
                        `${s.name}: ${formatMoney(b.byTag.get(s.id) ?? 0, props.currency)}`,
                    )
                    .filter(
                      (_, idx) => (b.byTag.get(tagSeries[idx].id) ?? 0) > 0,
                    )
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
                      ? `${b.fullLabel} — Saved: ${val >= 0 ? "+" : ""}${formatMoney(val, props.currency)} (Earned ${formatMoney(b.earned, props.currency)}, Spent ${formatMoney(b.spent, props.currency)})`
                      : isAllTags
                        ? `${b.fullLabel} — ${tagTooltip || "No spend"}`
                        : `${b.fullLabel} (${props.activeTag?.name ?? "Tag"}): ${formatMoney(val, props.currency)}`}
                  </title>
                  <rect
                    x={i * colW + 1}
                    y={padTop}
                    width={Math.max(1, colW - 2)}
                    height={plotH}
                    fill={b.active ? "var(--hover)" : "transparent"}
                  />
                  {isAllTags ? (
                    tagSeries.map((s) => {
                      const tv = b.byTag.get(s.id) ?? 0;
                      if (tv <= 0) return null;
                      return (
                        <rect
                          key={String(s.id)}
                          x={cx - ptSize / 2}
                          y={yOf(tv) - ptSize / 2}
                          width={ptSize}
                          height={ptSize}
                          fill={s.color}
                          stroke="var(--surface)"
                          stroke-width="1.2"
                        />
                      );
                    })
                  ) : (
                    <rect
                      x={cx - ptSize / 2}
                      y={cy - ptSize / 2}
                      width={ptSize}
                      height={ptSize}
                      fill={ptColor}
                      stroke="var(--surface)"
                      stroke-width="1.2"
                    />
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
                  <title>{`${b.fullLabel} — Earned: ${formatMoney(b.earned, props.currency)}, Spent: ${formatMoney(b.spent, props.currency)}`}</title>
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
        ) : isAllTags ? (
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
              const x = i * colW + (colW - barW) / 2;
              const totalBarH =
                b.spent > 0 ? Math.max(3, (b.spent / stats.maxVal) * fullH) : 0;

              let curY = padTop + plotH;
              const segs: {
                key: string;
                y: number;
                h: number;
                color: string;
              }[] = [];
              if (totalBarH > 0) {
                for (const s of tagSeries) {
                  const amt = b.byTag.get(s.id) ?? 0;
                  if (amt <= 0) continue;
                  const h = (amt / b.spent) * totalBarH;
                  curY -= h;
                  segs.push({
                    key: String(s.id),
                    y: curY,
                    h,
                    color: s.color,
                  });
                }
              }

              const tipParts = tagSeries
                .map((s) => {
                  const amt = b.byTag.get(s.id) ?? 0;
                  return amt > 0
                    ? `${s.name}: ${formatMoney(amt, props.currency)}`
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
                    {`${b.fullLabel} — ${tipParts.length ? tipParts.join(", ") : "No spend"}`}
                  </title>
                  <rect
                    x={i * colW + 1}
                    y={padTop}
                    width={Math.max(1, colW - 2)}
                    height={plotH}
                    fill={b.active ? "var(--hover)" : "transparent"}
                  />
                  {segs.length > 0 ? (
                    segs.map((seg) => (
                      <rect
                        key={seg.key}
                        x={x}
                        y={seg.y}
                        width={barW}
                        height={Math.max(1, seg.h)}
                        fill={seg.color}
                      />
                    ))
                  ) : (
                    <rect
                      x={x}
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
              const sH =
                b.spent > 0 ? Math.max(3, (b.spent / stats.maxVal) * fullH) : 0;
              const x = i * colW + (colW - barW) / 2;

              return (
                <g
                  key={b.key}
                  class={`chart-col${b.active ? " on" : ""}`}
                  onClick={b.onSelect}
                >
                  <title>{`${b.fullLabel} (${props.activeTag?.name ?? "Tag"}): ${formatMoney(b.spent, props.currency)}`}</title>
                  <rect
                    x={i * colW + 1}
                    y={padTop}
                    width={Math.max(1, colW - 2)}
                    height={plotH}
                    fill={b.active ? "var(--hover)" : "transparent"}
                  />
                  {sH > 0 ? (
                    <rect
                      x={x}
                      y={padTop + plotH - sH}
                      width={barW}
                      height={sH}
                      fill={tagColor}
                    />
                  ) : (
                    <rect
                      x={x}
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
