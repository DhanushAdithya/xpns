import { useEffect, useMemo } from "preact/hooks";
import { EARNED_COLOR, SPENT_COLOR } from "../state/palette";
import {
  getBankCurrentBalance,
  type BankAccount,
  type Entry,
} from "../state/store";
import { formatCompactMoney, formatMoney } from "../ui/i18n";

function BankStatSheetBody(props: {
  banks: BankAccount[];
  entries: Entry[];
  currency: string;
  privacy: boolean;
  onClose: () => void;
  onManageBanks: () => void;
}) {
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
      .sort((a, b) => b.current - a.current);

    const total = rows.reduce((sum, r) => sum + r.current, 0);
    const maxPos = Math.max(0, ...rows.map((r) => r.current));
    const maxNeg = Math.max(
      0,
      ...rows.map((r) => (r.current < 0 ? -r.current : 0)),
    );
    const hasNeg = maxNeg > 0;
    const scaleMax = Math.max(maxPos, maxNeg, 1);
    const posTotal = rows.reduce(
      (sum, r) => (r.current > 0 ? sum + r.current : sum),
      0,
    );

    return { rows, total, maxPos, maxNeg, hasNeg, scaleMax, posTotal };
  }, [props.banks, props.entries]);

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
              <div
                class="stat-bar-chart"
                role="img"
                aria-label="Bank balance bar chart"
              >
                <div class="stat-bars-row">
                  {stats.rows.map(({ bank, current }) => {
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

                    return (
                      <div
                        key={bank.id}
                        class="stat-bar-col"
                        title={`${bank.name}: ${formatMoney(current, props.currency, props.privacy)}`}
                      >
                        <div class="stat-bar-track">
                          <div
                            class="stat-bar-pos-zone"
                            style={{ height: `${posAreaPct}%` }}
                          >
                            {!isNeg && (
                              <>
                                <span class="stat-bar-val">{valLabel}</span>
                                <div
                                  class="stat-bar-fill"
                                  style={{
                                    height: `${Math.max(current > 0 ? 3 : 0, posHeight * 0.82)}%`,
                                    background: EARNED_COLOR,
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
                                      background: SPENT_COLOR,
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

              <div class="stat-legend">
                {stats.rows.map(({ bank, current }) => {
                  const isNeg = current < 0;
                  const share =
                    !isNeg && stats.posTotal > 0
                      ? `${Math.round((current / stats.posTotal) * 100)}%`
                      : null;

                  return (
                    <div key={bank.id} class="stat-legend-row">
                      <div class="stat-legend-left">
                        <span
                          class="stat-legend-dot"
                          style={{
                            background: isNeg ? SPENT_COLOR : EARNED_COLOR,
                          }}
                        />
                        <span class="stat-legend-name">{bank.name}</span>
                        {!props.privacy && share && (
                          <span class="stat-legend-share">{share}</span>
                        )}
                      </div>
                      <span class={`stat-legend-amt${isNeg ? " neg" : " pos"}`}>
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
