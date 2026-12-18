import { useEffect, useMemo, useState } from "preact/hooks";
import { PALETTE } from "../state/palette";
import {
  getBankCurrentBalance,
  type BankAccount,
  type Entry,
} from "../state/store";
import { formatCompactMoney, formatMoney } from "../ui/i18n";

type BankChartMode = "pie" | "bar";

const PIE_SIZE = 180;
const PIE_CX = PIE_SIZE / 2;
const PIE_CY = PIE_SIZE / 2;
const PIE_R = 82;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function pieSlicePath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(3)} ${start.y.toFixed(3)}`,
    `A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(3)} ${end.y.toFixed(3)}`,
    "Z",
  ].join(" ");
}

function BankStatSheetBody(props: {
  banks: BankAccount[];
  entries: Entry[];
  currency: string;
  privacy: boolean;
  onClose: () => void;
  onManageBanks: () => void;
}) {
  const [chartMode, setChartMode] = useState<BankChartMode>("pie");
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [props.onClose]);

  const stats = useMemo(() => {
    const rows = props.banks
      .map((bank) => ({
        bank,
        current: getBankCurrentBalance(bank, props.entries),
      }))
      .sort((a, b) => b.current - a.current)
      .map((row, idx) => ({
        ...row,
        color: PALETTE[idx % PALETTE.length],
      }));

    const total = rows.reduce((sum, r) => sum + r.current, 0);
    const posRows = rows.filter((r) => r.current > 0);
    const posTotal = posRows.reduce((sum, r) => sum + r.current, 0);
    const maxPos = Math.max(0, ...rows.map((r) => r.current));
    const maxNeg = Math.max(
      0,
      ...rows.map((r) => (r.current < 0 ? -r.current : 0)),
    );
    const hasNeg = maxNeg > 0;

    let angle = 0;
    const slices = posRows.map((r) => {
      const share = posTotal > 0 ? r.current / posTotal : 0;
      const sweep = share * 360;
      const startAngle = angle;
      const endAngle = angle + sweep;
      angle = endAngle;
      return {
        ...r,
        share,
        startAngle,
        endAngle,
      };
    });

    return { rows, total, posTotal, maxPos, maxNeg, hasNeg, slices };
  }, [props.banks, props.entries]);

  const activeRow =
    activeId !== null
      ? (stats.rows.find((r) => r.bank.id === activeId) ?? null)
      : null;

  const posAreaPct = stats.hasNeg
    ? Math.max(
        25,
        Math.min(75, (stats.maxPos / (stats.maxPos + stats.maxNeg)) * 100),
      )
    : 100;
  const negAreaPct = 100 - posAreaPct;

  return (
    <>
      <div class="ovl" onClick={props.onClose} />
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Bank Statistics"
      >
        <div class="sh-head">
          <b>Stats</b>
          <div class="stat-head-actions">
            <button
              type="button"
              class="icon-btn stat-toggle-btn"
              aria-label={
                chartMode === "pie"
                  ? "Switch to bar chart"
                  : "Switch to pie chart"
              }
              title={
                chartMode === "pie"
                  ? "Switch to bar chart"
                  : "Switch to pie chart"
              }
              onClick={() => {
                setActiveId(null);
                setChartMode((m) => (m === "pie" ? "bar" : "pie"));
              }}
            >
              {chartMode === "pie" ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <line x1="18" y1="20" x2="18" y2="10" />
                  <line x1="12" y1="20" x2="12" y2="4" />
                  <line x1="6" y1="20" x2="6" y2="14" />
                </svg>
              ) : (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
                  <path d="M22 12A10 10 0 0 0 12 2v10z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              class="sh-install-btn sh-btn-secondary stat-manage-btn"
              onClick={props.onManageBanks}
            >
              Banks
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close"
              onClick={props.onClose}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>

        <div class="sh-body">
          <div class="stat-summary">
            <span class="stat-title">
              {stats.rows.length} {stats.rows.length === 1 ? "bank" : "banks"}
            </span>
            <b class={`stat-total${stats.total < 0 ? " neg" : " pos"}`}>
              {formatMoney(stats.total, props.currency, props.privacy)}
            </b>
          </div>

          {stats.rows.length === 0 ? (
            <div class="sh-empty">No banks added yet.</div>
          ) : (
            <>
              {chartMode === "pie" ? (
                <div class="stat-pie-wrap">
                  <svg
                    class="stat-pie-svg"
                    width={PIE_SIZE}
                    height={PIE_SIZE}
                    viewBox={`0 0 ${PIE_SIZE} ${PIE_SIZE}`}
                    role="img"
                    aria-label="Bank balance pie chart"
                    onMouseLeave={() => setActiveId(null)}
                  >
                    {stats.slices.length === 0 ? (
                      <circle
                        cx={PIE_CX}
                        cy={PIE_CY}
                        r={PIE_R}
                        fill="var(--cell)"
                      />
                    ) : stats.slices.length === 1 ? (
                      <circle
                        cx={PIE_CX}
                        cy={PIE_CY}
                        r={PIE_R}
                        fill={stats.slices[0].color}
                        onMouseEnter={() =>
                          setActiveId(stats.slices[0].bank.id)
                        }
                      >
                        <title>
                          {`${stats.slices[0].bank.name}: ${formatMoney(stats.slices[0].current, props.currency, props.privacy)} (100%)`}
                        </title>
                      </circle>
                    ) : (
                      stats.slices.map((slice) => {
                        const isActive =
                          activeId === null || activeId === slice.bank.id;
                        return (
                          <path
                            key={slice.bank.id}
                            class="stat-pie-slice"
                            d={pieSlicePath(
                              PIE_CX,
                              PIE_CY,
                              PIE_R,
                              slice.startAngle,
                              slice.endAngle,
                            )}
                            fill={slice.color}
                            stroke="var(--surface)"
                            stroke-width="1.5"
                            opacity={isActive ? 1 : 0.35}
                            onMouseEnter={() => setActiveId(slice.bank.id)}
                          >
                            <title>
                              {`${slice.bank.name}: ${formatMoney(slice.current, props.currency, props.privacy)} (${Math.round(slice.share * 100)}%)`}
                            </title>
                          </path>
                        );
                      })
                    )}
                  </svg>

                  <div class="stat-pie-note">
                    {stats.slices.length === 0 ? (
                      "No positive balance to chart."
                    ) : activeRow ? (
                      <>
                        <b>{activeRow.bank.name}</b>{" "}
                        <span>
                          {formatMoney(
                            activeRow.current,
                            props.currency,
                            props.privacy,
                          )}
                        </span>
                        {!props.privacy &&
                          activeRow.current > 0 &&
                          stats.posTotal > 0 && (
                            <span class="stat-legend-share">
                              {" "}
                              (
                              {Math.round(
                                (activeRow.current / stats.posTotal) * 100,
                              )}
                              %)
                            </span>
                          )}
                      </>
                    ) : stats.hasNeg ? (
                      "Negative balances excluded from pie chart."
                    ) : (
                      "\u00A0"
                    )}
                  </div>
                </div>
              ) : (
                <div
                  class="stat-bar-chart"
                  role="img"
                  aria-label="Bank balance bar chart"
                  onMouseLeave={() => setActiveId(null)}
                >
                  <div class="stat-bars-row">
                    {stats.rows.map(({ bank, current, color }) => {
                      const isNeg = current < 0;
                      const posHeight =
                        !isNeg && stats.maxPos > 0
                          ? (current / stats.maxPos) * 100
                          : 0;
                      const negHeight =
                        isNeg && stats.maxNeg > 0
                          ? (-current / stats.maxNeg) * 100
                          : 0;
                      const valLabel = props.privacy
                        ? "***"
                        : formatCompactMoney(current, props.currency);
                      const isDimmed =
                        activeId !== null && activeId !== bank.id;

                      return (
                        <div
                          key={bank.id}
                          class="stat-bar-col"
                          style={{ opacity: isDimmed ? 0.35 : 1 }}
                          title={`${bank.name}: ${formatMoney(current, props.currency, props.privacy)}`}
                          onMouseEnter={() => setActiveId(bank.id)}
                        >
                          <div class="stat-bar-track">
                            <div
                              class="stat-bar-pos-zone"
                              style={{ height: `${posAreaPct}%` }}
                            >
                              {!isNeg && (
                                <>
                                  <span
                                    class="stat-bar-val"
                                    style={{ color: "var(--text)" }}
                                  >
                                    {valLabel}
                                  </span>
                                  <div
                                    class="stat-bar-fill"
                                    style={{
                                      height: `${Math.max(current > 0 ? 3 : 0, posHeight * 0.82)}%`,
                                      background: color,
                                    }}
                                  />
                                </>
                              )}
                            </div>
                            <div class="stat-bar-baseline" />
                            {stats.hasNeg && (
                              <div
                                class="stat-bar-neg-zone"
                                style={{ height: `${negAreaPct}%` }}
                              >
                                {isNeg && (
                                  <>
                                    <div
                                      class="stat-bar-fill"
                                      style={{
                                        height: `${Math.max(3, negHeight * 0.82)}%`,
                                        background: color,
                                      }}
                                    />
                                    <span class="stat-bar-val neg">
                                      {valLabel}
                                    </span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                          <span class="stat-bar-label">{bank.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div class="stat-legend" onMouseLeave={() => setActiveId(null)}>
                {stats.rows.map(({ bank, current, color }) => {
                  const isNeg = current < 0;
                  const share =
                    !isNeg && stats.posTotal > 0
                      ? `${Math.round((current / stats.posTotal) * 100)}%`
                      : null;

                  return (
                    <div
                      key={bank.id}
                      class={`stat-legend-row${activeId === bank.id ? " on" : ""}`}
                      onMouseEnter={() => setActiveId(bank.id)}
                    >
                      <div class="stat-legend-left">
                        <span
                          class="stat-legend-dot"
                          style={{ background: color }}
                        />
                        <span class="stat-legend-name">{bank.name}</span>
                        {!props.privacy && share && (
                          <span class="stat-legend-share">{share}</span>
                        )}
                      </div>
                      <span class={`stat-legend-amt${isNeg ? " neg" : ""}`}>
                        {formatMoney(current, props.currency, props.privacy)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function BankStatSheet(props: {
  open: boolean;
  banks: BankAccount[];
  entries: Entry[];
  currency: string;
  privacy: boolean;
  onClose: () => void;
  onManageBanks: () => void;
}) {
  if (!props.open) return null;
  return (
    <BankStatSheetBody
      banks={props.banks}
      entries={props.entries}
      currency={props.currency}
      privacy={props.privacy}
      onClose={props.onClose}
      onManageBanks={props.onManageBanks}
    />
  );
}
