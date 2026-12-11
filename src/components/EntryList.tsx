import { useEffect, useMemo, useState } from "preact/hooks";
import { Dropdown } from "./Menu";
import { parseDateKey, toDateKey, todayRef } from "../state/dates";
import { EARNED_COLOR, PALETTE, SPENT_COLOR } from "../state/palette";
import type { Entry, EntryKind, FilterMode, Tag } from "../state/store";
import { formatMoney, monthNames, monthTitle } from "../ui/i18n";

export function EntryList(props: {
  year: number;
  month: number;
  tags: Tag[];
  activeTag: Tag | undefined;
  filterMode: FilterMode;
  entries: Entry[];
  currency: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onAddEntry: (
    kind: EntryKind,
    amount: number,
    date: string,
    label: string,
    tagId: number | null,
  ) => void;
  onUpdateEntry: (
    id: string,
    patch: Partial<Pick<Entry, "kind" | "amount" | "date" | "label" | "tagId">>,
  ) => void;
  onDeleteEntry: (id: string) => void;
  onSelectYearMonth: (y: number, m: number) => void;
}) {
  const today = todayRef();
  const defaultDateForView = (y: number, m: number) =>
    y === today.y && m === today.m
      ? toDateKey(today.y, today.m, today.d)
      : toDateKey(y, m, 1);

  const [formOpen, setFormOpen] = useState(false);
  const [kind, setKind] = useState<EntryKind>("expense");
  const [amountInput, setAmountInput] = useState("");
  const [dateInput, setDateInput] = useState(() =>
    defaultDateForView(props.year, props.month),
  );
  const [labelInput, setLabelInput] = useState("");
  const [tagInput, setTagInput] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<EntryKind>("expense");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [editTag, setEditTag] = useState<string>("");

  useEffect(() => {
    setDateInput(defaultDateForView(props.year, props.month));
  }, [props.year, props.month]);

  useEffect(() => {
    if (tagInput !== "" && !props.tags.some((t) => String(t.id) === tagInput)) {
      setTagInput("");
    }
  }, [props.tags, tagInput]);

  const tagMap = useMemo(
    () => new Map(props.tags.map((t) => [t.id, t])),
    [props.tags],
  );
  const monthsShort = useMemo(() => monthNames(), []);
  const todayKey = toDateKey(today.y, today.m, today.d);

  const monthEntries = useMemo(() => {
    const prefix = `${props.year}-${String(props.month + 1).padStart(2, "0")}-`;
    return props.entries
      .filter((e) => {
        if (!e.date.startsWith(prefix)) return false;
        if (props.filterMode === "tag" && props.activeTag) {
          return e.tagId === props.activeTag.id;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.createdAt - a.createdAt;
      });
  }, [
    props.entries,
    props.year,
    props.month,
    props.filterMode,
    props.activeTag,
  ]);

  const totals = useMemo(() => {
    let earned = 0;
    let spent = 0;
    for (const e of monthEntries) {
      if (e.kind === "income") earned += e.amount;
      else spent += e.amount;
    }
    return { earned, spent };
  }, [monthEntries]);

  const groupedByDate = useMemo(() => {
    const groups: {
      date: string;
      earned: number;
      spent: number;
      items: Entry[];
    }[] = [];
    let current: (typeof groups)[number] | null = null;
    for (const item of monthEntries) {
      if (!current || current.date !== item.date) {
        current = { date: item.date, earned: 0, spent: 0, items: [] };
        groups.push(current);
      }
      current.items.push(item);
      if (item.kind === "income") current.earned += item.amount;
      else current.spent += item.amount;
    }
    return groups;
  }, [monthEntries]);

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    const val = parseFloat(amountInput);
    if (!Number.isFinite(val) || val <= 0) return;
    const tagId = tagInput === "" ? null : Number(tagInput);
    props.onAddEntry(kind, val, dateInput, labelInput, tagId);
    const parsed = parseDateKey(dateInput);
    if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
      props.onSelectYearMonth(parsed.y, parsed.m);
    }
    setAmountInput("");
    setLabelInput("");
    setTagInput("");
    setFormOpen(false);
  };

  const startEdit = (item: Entry) => {
    setEditingId(item.id);
    setEditKind(item.kind);
    setEditAmount(String(item.amount));
    setEditDate(item.date);
    setEditLabel(item.label);
    setEditTag(item.tagId !== null ? String(item.tagId) : "");
  };

  const saveEdit = (e: Event, id: string) => {
    e.preventDefault();
    const val = parseFloat(editAmount);
    if (!Number.isFinite(val) || val <= 0) return;
    const tagId = editTag === "" ? null : Number(editTag);
    props.onUpdateEntry(id, {
      kind: editKind,
      amount: val,
      date: editDate,
      label: editLabel,
      tagId,
    });
    const parsed = parseDateKey(editDate);
    if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
      props.onSelectYearMonth(parsed.y, parsed.m);
    }
    setEditingId(null);
  };

  const formatDateHeading = (dateKey: string): string => {
    const p = parseDateKey(dateKey);
    if (!p) return dateKey;
    const base = `${monthsShort[p.m]} ${p.d}`;
    return dateKey === todayKey ? `Today · ${base}` : base;
  };

  return (
    <section class="xp-sec" aria-label={monthTitle(props.year, props.month)}>
      <div class="mg-head">
        <h2 class="mg-title">{monthTitle(props.year, props.month)}</h2>
        <div class="mg-summary">
          {props.filterMode === "tag" ? (
            <span class="mg-sum-spent">
              {formatMoney(totals.spent, props.currency)}
            </span>
          ) : (
            <>
              {totals.earned > 0 && (
                <span class="mg-sum-earned">
                  +{formatMoney(totals.earned, props.currency)}
                </span>
              )}
              <span class="mg-sum-spent">
                -{formatMoney(totals.spent, props.currency)}
              </span>
            </>
          )}
        </div>
        <div class="mg-nav">
          <button
            type="button"
            class={`xp-toggle-add${formOpen ? " on" : ""}`}
            aria-expanded={formOpen}
            onClick={() => setFormOpen((v) => !v)}
          >
            {formOpen ? "Close" : "+ Add"}
          </button>
          <button
            type="button"
            class="mg-nav-btn"
            aria-label="Previous month"
            onClick={props.onPrevMonth}
          >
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
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button
            type="button"
            class="mg-nav-btn"
            aria-label="Next month"
            onClick={props.onNextMonth}
          >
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
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      </div>

      {formOpen && (
        <form class="xp-form-card" onSubmit={handleSubmit}>
          <div class="xp-form-top">
            <div class="seg" role="group" aria-label="Entry type">
              <button
                type="button"
                aria-pressed={kind === "expense"}
                onClick={() => setKind("expense")}
              >
                Spent
              </button>
              <button
                type="button"
                aria-pressed={kind === "income"}
                onClick={() => setKind("income")}
              >
                Earned
              </button>
            </div>
            <div class="xp-amount-wrap">
              <span class="xp-curr">{props.currency}</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                class="sh-input xp-amount-input"
                placeholder="0.00"
                aria-label="Amount"
                value={amountInput}
                onInput={(e) =>
                  setAmountInput((e.target as HTMLInputElement).value)
                }
                autoFocus
                required
              />
            </div>
            <input
              type="date"
              class="xp-date-input"
              aria-label="Date"
              value={dateInput}
              onChange={(e) =>
                setDateInput((e.target as HTMLInputElement).value)
              }
              required
            />
          </div>

          <div class="xp-form-bottom">
            <input
              type="text"
              class="sh-input xp-label-input"
              placeholder={
                kind === "income"
                  ? "Label (e.g. Salary)"
                  : "Label (e.g. Coffee)"
              }
              maxLength={120}
              aria-label="Label"
              value={labelInput}
              onInput={(e) =>
                setLabelInput((e.target as HTMLInputElement).value)
              }
            />
            <Dropdown
              menuClass="xp-tag-menu"
              label={(() => {
                const selectedTag =
                  tagInput !== "" ? tagMap.get(Number(tagInput)) : undefined;
                return selectedTag ? (
                  <>
                    <span
                      class="dot"
                      style={{ background: PALETTE[selectedTag.color] }}
                    />
                    <span class="dd-cur">{selectedTag.name}</span>
                  </>
                ) : (
                  <>
                    <span class="dot dot-muted" />
                    <span class="dd-cur">None</span>
                  </>
                );
              })()}
            >
              <button
                type="button"
                class={`dd-item${tagInput === "" ? " on" : ""}`}
                onClick={() => setTagInput("")}
              >
                <span class="dot dot-muted" />
                <span class="dd-name">None</span>
                {tagInput === "" && <span class="dd-check">✓</span>}
              </button>
              {props.tags.map((t) => {
                const isSelected = tagInput === String(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    class={`dd-item${isSelected ? " on" : ""}`}
                    onClick={() => setTagInput(String(t.id))}
                  >
                    <span
                      class="dot"
                      style={{ background: PALETTE[t.color] }}
                    />
                    <span class="dd-name">{t.name}</span>
                    {isSelected && <span class="dd-check">✓</span>}
                  </button>
                );
              })}
            </Dropdown>
            <button
              type="submit"
              class="sh-btn-add xp-add-btn"
              disabled={!(parseFloat(amountInput) > 0)}
            >
              Add
            </button>
          </div>
        </form>
      )}

      {groupedByDate.length === 0 ? (
        <div class="xp-empty">
          No entries in {monthsShort[props.month]} {props.year}
          {props.filterMode === "tag" && props.activeTag
            ? ` for ${props.activeTag.name}`
            : ""}
          .
        </div>
      ) : (
        <div class="xp-groups">
          {groupedByDate.map((grp) => (
            <div key={grp.date} class="xp-day-group">
              <div class="xp-day-head">
                <span class="xp-day-label">{formatDateHeading(grp.date)}</span>
                <span class="xp-day-total">
                  {grp.earned > 0 && (
                    <span class="mg-sum-earned">
                      +{formatMoney(grp.earned, props.currency)}
                    </span>
                  )}
                  {grp.earned > 0 && grp.spent > 0 && " · "}
                  {grp.spent > 0 && (
                    <span class="mg-sum-spent">
                      -{formatMoney(grp.spent, props.currency)}
                    </span>
                  )}
                </span>
              </div>
              <div class="xp-list">
                {grp.items.map((item) => {
                  const tag =
                    item.tagId !== null ? tagMap.get(item.tagId) : undefined;
                  const dotColor = tag
                    ? PALETTE[tag.color]
                    : item.kind === "income"
                      ? EARNED_COLOR
                      : SPENT_COLOR;
                  const isEditing = editingId === item.id;

                  if (isEditing) {
                    return (
                      <form
                        key={item.id}
                        class="xp-form-card xp-edit-card"
                        onSubmit={(e) => saveEdit(e, item.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingId(null);
                        }}
                      >
                        <div class="xp-form-top">
                          <div class="seg" role="group" aria-label="Entry type">
                            <button
                              type="button"
                              aria-pressed={editKind === "expense"}
                              onClick={() => setEditKind("expense")}
                            >
                              Spent
                            </button>
                            <button
                              type="button"
                              aria-pressed={editKind === "income"}
                              onClick={() => setEditKind("income")}
                            >
                              Earned
                            </button>
                          </div>
                          <div class="xp-amount-wrap">
                            <span class="xp-curr">{props.currency}</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              inputMode="decimal"
                              class="sh-input xp-amount-input"
                              aria-label="Amount"
                              value={editAmount}
                              onInput={(e) =>
                                setEditAmount(
                                  (e.target as HTMLInputElement).value,
                                )
                              }
                              autoFocus
                              required
                            />
                          </div>
                          <input
                            type="date"
                            class="xp-date-input"
                            aria-label="Date"
                            value={editDate}
                            onChange={(e) =>
                              setEditDate((e.target as HTMLInputElement).value)
                            }
                            required
                          />
                        </div>
                        <div class="xp-form-bottom">
                          <input
                            type="text"
                            class="sh-input xp-label-input"
                            placeholder="Label"
                            maxLength={120}
                            aria-label="Label"
                            value={editLabel}
                            onInput={(e) =>
                              setEditLabel((e.target as HTMLInputElement).value)
                            }
                          />
                          <Dropdown
                            menuClass="xp-tag-menu"
                            label={(() => {
                              const selectedTag =
                                editTag !== ""
                                  ? tagMap.get(Number(editTag))
                                  : undefined;
                              return selectedTag ? (
                                <>
                                  <span
                                    class="dot"
                                    style={{
                                      background: PALETTE[selectedTag.color],
                                    }}
                                  />
                                  <span class="dd-cur">{selectedTag.name}</span>
                                </>
                              ) : (
                                <>
                                  <span class="dot dot-muted" />
                                  <span class="dd-cur">None</span>
                                </>
                              );
                            })()}
                          >
                            <button
                              type="button"
                              class={`dd-item${editTag === "" ? " on" : ""}`}
                              onClick={() => setEditTag("")}
                            >
                              <span class="dot dot-muted" />
                              <span class="dd-name">None</span>
                              {editTag === "" && (
                                <span class="dd-check">✓</span>
                              )}
                            </button>
                            {props.tags.map((t) => {
                              const isSelected = editTag === String(t.id);
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  class={`dd-item${isSelected ? " on" : ""}`}
                                  onClick={() => setEditTag(String(t.id))}
                                >
                                  <span
                                    class="dot"
                                    style={{ background: PALETTE[t.color] }}
                                  />
                                  <span class="dd-name">{t.name}</span>
                                  {isSelected && (
                                    <span class="dd-check">✓</span>
                                  )}
                                </button>
                              );
                            })}
                          </Dropdown>
                          <button
                            type="submit"
                            class="sh-btn-add xp-add-btn"
                            disabled={!(parseFloat(editAmount) > 0)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            class="sh-install-btn sh-btn-secondary xp-cancel-btn"
                            onClick={() => setEditingId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div key={item.id} class="xp-row">
                      <span class="dot" style={{ background: dotColor }} />
                      <div
                        class="xp-row-main xp-row-clickable"
                        role="button"
                        tabIndex={0}
                        title="Click to edit"
                        onClick={() => startEdit(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            startEdit(item);
                          }
                        }}
                      >
                        <span class="xp-row-note">
                          {item.label ||
                            tag?.name ||
                            (item.kind === "income" ? "Earned" : "Spent")}
                        </span>
                        {tag && <span class="xp-row-tag">{tag.name}</span>}
                      </div>
                      <span
                        class={`xp-row-amt ${item.kind === "income" ? "pos" : "neg"}`}
                      >
                        {item.kind === "income" ? "+" : "-"}
                        {formatMoney(item.amount, props.currency)}
                      </span>
                      <button
                        type="button"
                        class="sh-icon-act sh-del"
                        aria-label="Delete entry"
                        title="Delete"
                        onClick={() => props.onDeleteEntry(item.id)}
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
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
