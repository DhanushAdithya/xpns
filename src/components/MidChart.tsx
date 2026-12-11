import { useMemo } from "preact/hooks";
import { parseDateKey } from "../state/dates";
import { EARNED_COLOR, PALETTE, SPENT_COLOR } from "../state/palette";
import type { Entry, Tag } from "../state/store";
import { formatCompactMoney, formatMoney, monthNames } from "../ui/i18n";

export function MidChart(props: {
  year: number;
  month: number;
  entries: Entry[];
  activeTag: Tag | undefined;
  showAll: boolean;
  currency: string;
  onSelectMonth: (m: number) => void;
}) {
  const monthsShort = useMemo(() => monthNames(), []);

  const stats = useMemo(() => {
    const earned = new Array<number>(12).fill(0);
    const spent = new Array<number>(12).fill(0);

    for (const e of props.entries) {
      if (!props.showAll && props.activeTag && e.tagId !== props.activeTag.id) {
        continue;
      }
      const p = parseDateKey(e.date);
      if (!p || p.y !== props.year) continue;
      if (e.kind === "income") {
        earned[p.m] += e.amount;
      } else {
        spent[p.m] += e.amount;
      }
    }

    const totalEarned = earned.reduce((a, b) => a + b, 0);
    const totalSpent = spent.reduce((a, b) => a + b, 0);
    const maxVal = Math.max(1, ...earned, ...spent);

    return { earned, spent, totalEarned, totalSpent, maxVal };
  }, [props.entries, props.year, props.showAll, props.activeTag]);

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
  const colW = svgW / 12;
  const barW = Math.min(26, colW * 0.56);

  return (
    <section class="chart-sec" aria-label={`Cashflow chart for ${props.year}`}>
      <div class="chart-head">
        {props.showAll ? (
          <div class="chart-legend">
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
                class={`chart-legend-val${stats.totalEarned - stats.totalSpent >= 0 ? " pos" : " neg"}`}
              >
                {stats.totalEarned - stats.totalSpent >= 0 ? "+" : ""}
                {formatMoney(
                  stats.totalEarned - stats.totalSpent,
                  props.currency,
                )}
              </b>
            </span>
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
          Peak{" "}
          {formatCompactMoney(
            stats.maxVal > 1 ? stats.maxVal : 0,
            props.currency,
          )}
        </span>
      </div>

      <svg
        class="chart-svg"
        viewBox={`0 0 ${svgW} ${svgH}`}
        role="img"
        aria-label={
          props.showAll
            ? `Monthly earned vs spent chart for ${props.year}`
            : `Monthly spent chart for ${props.activeTag?.name ?? "tag"} in ${props.year}`
        }
      >
        {props.showAll ? (
          <>
            <line
              x1="0"
              y1={midY}
              x2={svgW}
              y2={midY}
              stroke="var(--line)"
              stroke-width="1.5"
            />
            {monthsShort.map((mName, m) => {
              const eVal = stats.earned[m];
              const sVal = stats.spent[m];
              const eH =
                eVal > 0 ? Math.max(3, (eVal / stats.maxVal) * halfH) : 0;
              const sH =
                sVal > 0 ? Math.max(3, (sVal / stats.maxVal) * halfH) : 0;
              const x = m * colW + (colW - barW) / 2;
              const isActive = m === props.month;

              return (
                <g
                  key={m}
                  class={`chart-col${isActive ? " on" : ""}`}
                  onClick={() => props.onSelectMonth(m)}
                >
                  <title>{`${mName} ${props.year} — Earned: ${formatMoney(eVal, props.currency)}, Spent: ${formatMoney(sVal, props.currency)}`}</title>
                  <rect
                    x={m * colW + 2}
                    y={padTop}
                    width={colW - 4}
                    height={plotH}
                    fill={isActive ? "var(--hover)" : "transparent"}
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
                  <text
                    x={m * colW + colW / 2}
                    y={svgH - 5}
                    text-anchor="middle"
                    fill={isActive ? "var(--text)" : "var(--muted)"}
                    font-size="10.5"
                    font-weight={isActive ? "700" : "600"}
                    font-family="system-ui, -apple-system, sans-serif"
                  >
                    {mName}
                  </text>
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
            {monthsShort.map((mName, m) => {
              const sVal = stats.spent[m];
              const fullH = plotH - 6;
              const sH =
                sVal > 0 ? Math.max(3, (sVal / stats.maxVal) * fullH) : 0;
              const x = m * colW + (colW - barW) / 2;
              const isActive = m === props.month;

              return (
                <g
                  key={m}
                  class={`chart-col${isActive ? " on" : ""}`}
                  onClick={() => props.onSelectMonth(m)}
                >
                  <title>{`${mName} ${props.year} (${props.activeTag?.name ?? "Tag"}): ${formatMoney(sVal, props.currency)}`}</title>
                  <rect
                    x={m * colW + 2}
                    y={padTop}
                    width={colW - 4}
                    height={plotH}
                    fill={isActive ? "var(--hover)" : "transparent"}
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
                  <text
                    x={m * colW + colW / 2}
                    y={svgH - 5}
                    text-anchor="middle"
                    fill={isActive ? "var(--text)" : "var(--muted)"}
                    font-size="10.5"
                    font-weight={isActive ? "700" : "600"}
                    font-family="system-ui, -apple-system, sans-serif"
                  >
                    {mName}
                  </text>
                </g>
              );
            })}
          </>
        )}
      </svg>
    </section>
  );
}
