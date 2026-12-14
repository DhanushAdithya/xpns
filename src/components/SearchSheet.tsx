import { useMemo, useState } from "preact/hooks";
import { Dropdown } from "./Menu";
import { parseDateKey } from "../state/dates";
import { EARNED_COLOR, PALETTE, SPENT_COLOR } from "../state/palette";
import type { BankAccount, Entry, Tag } from "../state/store";
import { formatMoney, monthNames } from "../ui/i18n";

const NONE_KEY = "__none__";

export function SearchSheet(props: {
  open: boolean;
  entries: Entry[];
  tags: Tag[];
  banks: BankAccount[];
  currency: string;
  privacy: boolean;
  onClose: () => void;
  onSelectYearMonth: (y: number, m: number) => void;
  onDeleteEntry: (id: string) => void;
}) {
  if (!props.open) return null;

  const [query, setQuery] = useState("");
  const [bankFilter, setBankFilter] = useState<string[]>([]);
  const [tagFilter, setTagFilter] = useState<(number | typeof NONE_KEY)[]>([]);

  const months = useMemo(() => monthNames(), []);
  const tagMap = useMemo(
    () => new Map(props.tags.map((t) => [t.id, t])),
    [props.tags],
  );
  const bankMap = useMemo(
    () => new Map(props.banks.map((b) => [b.id, b])),
    [props.banks],
  );

  const toggleBankFilter = (key: string) => {
    setBankFilter((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
    );
  };

  const toggleTagFilter = (key: number | typeof NONE_KEY) => {
    setTagFilter((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
    );
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qNum = q.replace(/,/g, "");
    const bankSet = bankFilter.length > 0 ? new Set(bankFilter) : null;
    const tagSet = tagFilter.length > 0 ? new Set(tagFilter) : null;

    return [...props.entries]
      .filter((e) => {
        if (bankSet) {
          const matchesFrom = bankSet.has(e.bankId ?? NONE_KEY);
          const matchesTo =
            e.kind === "transfer" &&
            e.toBankId !== null &&
            bankSet.has(e.toBankId);
          if (!matchesFrom && !matchesTo) return false;
        }
        if (tagSet) {
          if (e.tagIds.length === 0) {
            if (!tagSet.has(NONE_KEY)) return false;
          } else if (!e.tagIds.some((tid) => tagSet.has(tid))) {
            return false;
          }
        }
        if (!q) return true;

        const labelMatch = e.label.toLowerCase().includes(q);
        const amountStr = String(e.amount);
        const amountFixed = e.amount.toFixed(2);
        const amountMatch =
          amountStr.includes(qNum) || amountFixed.includes(qNum);
        return labelMatch || amountMatch;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt - a.createdAt;
      });
  }, [props.entries, query, bankFilter, tagFilter]);

  const totals = useMemo(() => {
    let earned = 0;
    let spent = 0;
    for (const e of results) {
      if (e.kind === "income") earned += e.amount;
      else if (e.kind === "expense") spent += e.amount;
    }
    return { earned, spent };
  }, [results]);

  const hasActiveFilter =
    query.trim() !== "" || bankFilter.length > 0 || tagFilter.length > 0;

  return (
    <>
      <div class="ovl" onClick={props.onClose} />
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Search Entries"
      >
        <div class="sh-head">
          <b>Search</b>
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

        <div class="sh-body">
          <div class="notes-search-wrap">
            <input
              type="search"
              class="sh-input notes-search-input"
              placeholder="Search by name or amount..."
              aria-label="Search by name or amount"
              value={query}
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
              autoFocus
            />
          </div>

          <div class="xp-search-filters">
            <Dropdown
              menuClass="xp-tag-menu"
              label={
                <span class="dd-cur">
                  {bankFilter.length === 0
                    ? "All banks"
                    : bankFilter.length === 1
                      ? bankFilter[0] === NONE_KEY
                        ? "No bank"
                        : (bankMap.get(bankFilter[0])?.name ?? "1 bank")
                      : `${bankFilter.length} banks`}
                </span>
              }
            >
              <button
                type="button"
                class={`dd-item${bankFilter.length === 0 ? " on" : ""}`}
                onClick={() => setBankFilter([])}
              >
                <span class="dd-name">All banks</span>
                {bankFilter.length === 0 && <span class="dd-check">✓</span>}
              </button>
              <button
                type="button"
                class={`dd-item${bankFilter.includes(NONE_KEY) ? " on" : ""}`}
                data-keep-open="true"
                onClick={() => toggleBankFilter(NONE_KEY)}
              >
                <span
                  class={`dd-chk-box${bankFilter.includes(NONE_KEY) ? " on" : ""}`}
                >
                  {bankFilter.includes(NONE_KEY) && "✓"}
                </span>
                <span class="dd-name">None (unlinked)</span>
              </button>
              {props.banks.map((b) => {
                const checked = bankFilter.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    class={`dd-item${checked ? " on" : ""}`}
                    data-keep-open="true"
                    onClick={() => toggleBankFilter(b.id)}
                  >
                    <span class={`dd-chk-box${checked ? " on" : ""}`}>
                      {checked && "✓"}
                    </span>
                    <span class="dd-name">{b.name}</span>
                  </button>
                );
              })}
            </Dropdown>

            <Dropdown
              menuClass="xp-tag-menu"
              label={
                <span class="dd-cur">
                  {tagFilter.length === 0
                    ? "All tags"
                    : tagFilter.length === 1
                      ? tagFilter[0] === NONE_KEY
                        ? "Untagged"
                        : (tagMap.get(tagFilter[0])?.name ?? "1 tag")
                      : `${tagFilter.length} tags`}
                </span>
              }
            >
              <button
                type="button"
                class={`dd-item${tagFilter.length === 0 ? " on" : ""}`}
                onClick={() => setTagFilter([])}
              >
                <span class="dot dot-muted" />
                <span class="dd-name">All tags</span>
                {tagFilter.length === 0 && <span class="dd-check">✓</span>}
              </button>
              <button
                type="button"
                class={`dd-item${tagFilter.includes(NONE_KEY) ? " on" : ""}`}
                data-keep-open="true"
                onClick={() => toggleTagFilter(NONE_KEY)}
              >
                <span
                  class={`dd-chk-box${tagFilter.includes(NONE_KEY) ? " on" : ""}`}
                >
                  {tagFilter.includes(NONE_KEY) && "✓"}
                </span>
                <span class="dot dot-muted" />
                <span class="dd-name">Untagged</span>
              </button>
              {props.tags.map((t) => {
                const checked = tagFilter.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    class={`dd-item${checked ? " on" : ""}`}
                    data-keep-open="true"
                    onClick={() => toggleTagFilter(t.id)}
                  >
                    <span class={`dd-chk-box${checked ? " on" : ""}`}>
                      {checked && "✓"}
                    </span>
                    <span
                      class="dot"
                      style={{ background: PALETTE[t.color] }}
                    />
                    <span class="dd-name">{t.name}</span>
                  </button>
                );
              })}
            </Dropdown>

            {hasActiveFilter && (
              <button
                type="button"
                class="xp-search-clear"
                onClick={() => {
                  setQuery("");
                  setBankFilter([]);
                  setTagFilter([]);
                }}
              >
                Clear
              </button>
            )}
          </div>

          {results.length === 0 ? (
            <div class="sh-empty">
              {props.entries.length === 0
                ? "No entries recorded yet."
                : "No matching entries."}
            </div>
          ) : (
            <div class="notes-list">
              <div class="xp-search-summary">
                <span>
                  {results.length} {results.length === 1 ? "entry" : "entries"}
                </span>
                <div class="xp-search-totals">
                  {totals.earned > 0 && (
                    <span style={{ color: EARNED_COLOR }}>
                      +
                      {formatMoney(
                        totals.earned,
                        props.currency,
                        props.privacy,
                      )}
                    </span>
                  )}
                  {totals.spent > 0 && (
                    <span style={{ color: SPENT_COLOR }}>
                      -
                      {formatMoney(totals.spent, props.currency, props.privacy)}
                    </span>
                  )}
                </div>
              </div>
              {results.map((item) => {
                const parsed = parseDateKey(item.date);
                const dateLabel = parsed
                  ? `${months[parsed.m]} ${parsed.d}, ${parsed.y}`
                  : item.date;
                const itemTags = item.tagIds
                  .map((tid) => tagMap.get(tid))
                  .filter((t): t is Tag => Boolean(t));
                const itemBank =
                  item.bankId !== null ? bankMap.get(item.bankId) : undefined;
                const itemToBank =
                  item.kind === "transfer" && item.toBankId !== null
                    ? bankMap.get(item.toBankId)
                    : undefined;
                const isTransfer = item.kind === "transfer";
                const bankLabel = isTransfer
                  ? `${itemBank?.name ?? "None"} → ${itemToBank?.name ?? "None"}`
                  : itemBank?.name;

                return (
                  <div
                    key={item.id}
                    class="notes-item"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (parsed) {
                        props.onSelectYearMonth(parsed.y, parsed.m);
                        props.onClose();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (parsed) {
                          props.onSelectYearMonth(parsed.y, parsed.m);
                          props.onClose();
                        }
                      }
                    }}
                  >
                    <div class="notes-item-head">
                      <span class="notes-item-date">
                        {item.label ||
                          (isTransfer
                            ? bankLabel
                            : itemTags.map((t) => t.name).join(", ") ||
                              (item.kind === "income" ? "Earned" : "Spent"))}
                      </span>
                      <span
                        class={`xp-row-amt ${isTransfer ? "xfer" : item.kind === "income" ? "pos" : "neg"}`}
                      >
                        {isTransfer ? "⇄ " : item.kind === "income" ? "+" : "-"}
                        {formatMoney(
                          item.amount,
                          props.currency,
                          props.privacy,
                        )}
                      </span>
                    </div>
                    <div class="notes-item-head">
                      <div class="xp-row-tags">
                        <span class="sh-sub" style={{ marginTop: 0 }}>
                          {dateLabel}
                        </span>
                        {bankLabel && (
                          <span class="xp-row-bank">{bankLabel}</span>
                        )}
                        {itemTags.map((t) => (
                          <span key={t.id} class="xp-row-tag">
                            <span
                              class="dot xp-tag-dot"
                              style={{ background: PALETTE[t.color] }}
                            />
                            {t.name}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        class="sh-icon-act sh-del"
                        aria-label="Delete entry"
                        onClick={(e) => {
                          e.stopPropagation();
                          props.onDeleteEntry(item.id);
                        }}
                      >
                        <svg
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        >
                          <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
