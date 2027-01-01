import { useEffect, useMemo, useState } from "preact/hooks";
import { Dropdown } from "./Menu";
import { parseDateKey, toDateKey, todayRef } from "../state/dates";
import { EARNED_COLOR, PALETTE, SPENT_COLOR } from "../state/palette";
import {
  getPendingRecurringForMonth,
  type BankAccount,
  type BulkEntryPatch,
  type Entry,
  type EntryKind,
  type FilterMode,
  type RecurringFrequency,
  type RecurringRule,
  type Tag,
  type Template,
} from "../state/store";
import type { AmountFormat } from "../state/settings";
import {
  formatLegendMoney,
  formatMoney,
  monthNames,
  monthTitle,
} from "../ui/i18n";

function BankDropdown(props: {
  banks: BankAccount[];
  selectedId: string | null;
  placeholder?: string;
  excludeId?: string | null;
  allowNone?: boolean;
  onChange: (nextId: string | null) => void;
}) {
  const available =
    props.excludeId !== undefined && props.excludeId !== null
      ? props.banks.filter((b) => b.id !== props.excludeId)
      : props.banks;
  const selected =
    props.selectedId !== null
      ? available.find((b) => b.id === props.selectedId)
      : undefined;

  return (
    <Dropdown
      menuClass="xp-tag-menu"
      label={
        <span class="dd-cur">
          {selected ? selected.name : (props.placeholder ?? "Bank")}
        </span>
      }
    >
      {props.allowNone !== false && (
        <button
          type="button"
          class={`dd-item${selected === undefined ? " on" : ""}`}
          onClick={() => props.onChange(null)}
        >
          <span class="dd-name">None</span>
          {selected === undefined && <span class="dd-check">✓</span>}
        </button>
      )}
      {available.length === 0 ? (
        <div class="dd-empty">No banks available</div>
      ) : (
        available.map((b) => {
          const isSel = b.id === props.selectedId;
          return (
            <button
              key={b.id}
              type="button"
              class={`dd-item${isSel ? " on" : ""}`}
              onClick={() => props.onChange(b.id)}
            >
              <span class="dd-name">{b.name}</span>
              {isSel && <span class="dd-check">✓</span>}
            </button>
          );
        })
      )}
    </Dropdown>
  );
}

function TagMultiDropdown(props: {
  tags: Tag[];
  selectedIds: number[];
  onChange: (nextIds: number[]) => void;
}) {
  const selectedSet = new Set(props.selectedIds);
  const selectedTags = props.tags.filter((t) => selectedSet.has(t.id));

  const toggleId = (id: number) => {
    if (selectedSet.has(id)) {
      props.onChange(props.selectedIds.filter((tid) => tid !== id));
    } else {
      props.onChange([...props.selectedIds, id]);
    }
  };

  return (
    <Dropdown
      menuClass="xp-tag-menu"
      label={
        selectedTags.length === 0 ? (
          <>
            <span class="dot dot-muted" />
            <span class="dd-cur">None</span>
          </>
        ) : (
          <>
            <span class="dd-dots">
              {selectedTags.slice(0, 3).map((t) => (
                <span
                  key={t.id}
                  class="dot"
                  style={{ background: PALETTE[t.color] }}
                />
              ))}
            </span>
            <span class="dd-cur">
              {selectedTags.length === 1
                ? selectedTags[0].name
                : `${selectedTags.length} tags`}
            </span>
          </>
        )
      }
    >
      <button
        type="button"
        class={`dd-item${selectedTags.length === 0 ? " on" : ""}`}
        onClick={() => props.onChange([])}
      >
        <span class="dot dot-muted" />
        <span class="dd-name">None</span>
        {selectedTags.length === 0 && <span class="dd-check">✓</span>}
      </button>
      {props.tags.map((t) => {
        const checked = selectedSet.has(t.id);
        return (
          <button
            key={t.id}
            type="button"
            class={`dd-item${checked ? " on" : ""}`}
            data-keep-open="true"
            aria-pressed={checked}
            onClick={() => toggleId(t.id)}
          >
            <span class={`dd-chk-box${checked ? " on" : ""}`}>
              {checked && "✓"}
            </span>
            <span class="dot" style={{ background: PALETTE[t.color] }} />
            <span class="dd-name">{t.name}</span>
          </button>
        );
      })}
    </Dropdown>
  );
}

function RecurringScheduleBar(props: {
  frequency: RecurringFrequency;
  month: number;
  day: number;
  monthsShort: string[];
  onChangeFrequency: (freq: RecurringFrequency) => void;
  onChangeMonth: (month: number) => void;
  onChangeDay: (day: number) => void;
}) {
  return (
    <div class="xp-rec-bar">
      <div class="seg" role="group" aria-label="Recurring frequency">
        {(["monthly", "quarterly", "yearly"] as const).map((freq) => (
          <button
            key={freq}
            type="button"
            aria-pressed={props.frequency === freq}
            onClick={() => props.onChangeFrequency(freq)}
          >
            {freq === "monthly"
              ? "Monthly"
              : freq === "quarterly"
                ? "Quarterly"
                : "Yearly"}
          </button>
        ))}
      </div>
      {props.frequency !== "monthly" && (
        <Dropdown
          menuClass="xp-rec-menu"
          label={<span class="dd-cur">{props.monthsShort[props.month]}</span>}
        >
          {props.monthsShort.map((name, idx) => (
            <button
              key={name}
              type="button"
              class={`dd-item${props.month === idx ? " on" : ""}`}
              onClick={() => props.onChangeMonth(idx)}
            >
              <span class="dd-name">{name}</span>
              {props.month === idx && <span class="dd-check">✓</span>}
            </button>
          ))}
        </Dropdown>
      )}
      <Dropdown
        menuClass="xp-rec-menu"
        label={<span class="dd-cur">Day {props.day}</span>}
      >
        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
          <button
            key={d}
            type="button"
            class={`dd-item${props.day === d ? " on" : ""}`}
            onClick={() => props.onChangeDay(d)}
          >
            <span class="dd-name">{d}</span>
            {props.day === d && <span class="dd-check">✓</span>}
          </button>
        ))}
      </Dropdown>
    </div>
  );
}

export function EntryList(props: {
  year: number;
  month: number;
  tags: Tag[];
  banks: BankAccount[];
  defaultBankId: string | null;
  templates: Template[];
  recurring: RecurringRule[];
  selectedTagIds: number[];
  filterMode: FilterMode;
  entries: Entry[];
  currency: string;
  amountFormat: AmountFormat;
  privacy: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onAddEntry: (
    kind: EntryKind,
    amount: number,
    date: string,
    label: string,
    tagIds: number[],
    bankId: string | null,
    toBankId?: string | null,
    recurringId?: string,
  ) => void;
  onAddTemplate: (
    kind: EntryKind,
    amount: number,
    label: string,
    tagIds: number[],
    bankId: string | null,
    toBankId?: string | null,
  ) => void;
  onUpdateTemplate: (
    id: string,
    patch: Partial<
      Pick<
        Template,
        "kind" | "amount" | "label" | "tagIds" | "bankId" | "toBankId"
      >
    >,
  ) => void;
  onDeleteTemplate: (id: string) => void;
  onAddRecurring: (data: {
    frequency: RecurringFrequency;
    month: number;
    day: number;
    kind: EntryKind;
    amount: number;
    label: string;
    tagIds: number[];
    bankId: string | null;
    toBankId?: string | null;
    lastAppliedDate?: string;
  }) => RecurringRule | null;
  onUpdateRecurring: (
    id: string,
    patch: Partial<
      Pick<
        RecurringRule,
        | "frequency"
        | "month"
        | "day"
        | "kind"
        | "amount"
        | "label"
        | "tagIds"
        | "bankId"
        | "toBankId"
      >
    >,
  ) => void;
  onDeleteRecurring: (id: string) => void;
  onSyncRecurring: (year: number, month: number, ruleId?: string) => void;
  onSkipRecurring: (ruleId: string, year: number, month: number) => void;
  onUpdateEntry: (
    id: string,
    patch: Partial<
      Pick<
        Entry,
        | "kind"
        | "amount"
        | "date"
        | "label"
        | "tagIds"
        | "bankId"
        | "toBankId"
        | "recurringId"
      >
    >,
  ) => void;
  onBulkUpdateEntries: (ids: string[], patch: BulkEntryPatch) => void;
  onMergeEntriesAsTransfer: (
    ids: [string, string],
    data: {
      amount: number;
      date: string;
      label: string;
      bankId: string | null;
      toBankId: string | null;
      tagIds: number[];
    },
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
  const [tagIdsInput, setTagIdsInput] = useState<number[]>([]);
  const [bankIdInput, setBankIdInput] = useState<string | null>(
    props.defaultBankId,
  );
  const [toBankIdInput, setToBankIdInput] = useState<string | null>(null);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [saveAsRecurring, setSaveAsRecurring] = useState(false);
  const [recFrequency, setRecFrequency] =
    useState<RecurringFrequency>("monthly");
  const [recMonth, setRecMonth] = useState(() => {
    const p = parseDateKey(defaultDateForView(props.year, props.month));
    return p ? p.m : today.m;
  });
  const [recDay, setRecDay] = useState(() => {
    const p = parseDateKey(defaultDateForView(props.year, props.month));
    return p ? p.d : today.d;
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<EntryKind>("expense");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editLabel, setEditLabel] = useState("");
  const [editTagIds, setEditTagIds] = useState<number[]>([]);
  const [editBankId, setEditBankId] = useState<string | null>(null);
  const [editToBankId, setEditToBankId] = useState<string | null>(null);
  const [editAsTemplate, setEditAsTemplate] = useState(false);
  const [editAsRecurring, setEditAsRecurring] = useState(false);
  const [editEntryRecFreq, setEditEntryRecFreq] =
    useState<RecurringFrequency>("monthly");
  const [editEntryRecMonth, setEditEntryRecMonth] = useState(today.m);
  const [editEntryRecDay, setEditEntryRecDay] = useState(today.d);

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [bulkKind, setBulkKind] = useState<"keep" | "expense" | "income">(
    "keep",
  );
  const [bulkDate, setBulkDate] = useState("");
  const [bulkTagsMode, setBulkTagsMode] = useState<"keep" | "set">("keep");
  const [bulkTagIds, setBulkTagIds] = useState<number[]>([]);
  const [bulkBankMode, setBulkBankMode] = useState<"keep" | "set">("keep");
  const [bulkBankId, setBulkBankId] = useState<string | null>(null);

  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeFromBankId, setMergeFromBankId] = useState<string | null>(null);
  const [mergeToBankId, setMergeToBankId] = useState<string | null>(null);
  const [mergeAmount, setMergeAmount] = useState("");
  const [mergeDate, setMergeDate] = useState("");
  const [mergeLabel, setMergeLabel] = useState("");
  const [mergeTagIds, setMergeTagIds] = useState<number[]>([]);

  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [editTplKind, setEditTplKind] = useState<EntryKind>("expense");
  const [editTplAmount, setEditTplAmount] = useState("");
  const [editTplLabel, setEditTplLabel] = useState("");
  const [editTplTagIds, setEditTplTagIds] = useState<number[]>([]);
  const [editTplBankId, setEditTplBankId] = useState<string | null>(null);
  const [editTplToBankId, setEditTplToBankId] = useState<string | null>(null);

  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [editRecFreq, setEditRecFreq] = useState<RecurringFrequency>("monthly");
  const [editRecMonth, setEditRecMonth] = useState(today.m);
  const [editRecDay, setEditRecDay] = useState(today.d);
  const [editRecKind, setEditRecKind] = useState<EntryKind>("expense");
  const [editRecAmount, setEditRecAmount] = useState("");
  const [editRecLabel, setEditRecLabel] = useState("");
  const [editRecTagIds, setEditRecTagIds] = useState<number[]>([]);
  const [editRecBankId, setEditRecBankId] = useState<string | null>(null);
  const [editRecToBankId, setEditRecToBankId] = useState<string | null>(null);

  useEffect(() => {
    setDateInput(defaultDateForView(props.year, props.month));
    setSelectedEntryIds([]);
    setMergeOpen(false);
  }, [props.year, props.month]);

  useEffect(() => {
    if (saveAsRecurring) return;
    const parsed = parseDateKey(dateInput);
    if (parsed) {
      setRecMonth(parsed.m);
      setRecDay(parsed.d);
    }
  }, [dateInput, saveAsRecurring]);

  useEffect(() => {
    if (editAsRecurring) return;
    const parsed = parseDateKey(editDate);
    if (parsed) {
      setEditEntryRecMonth(parsed.m);
      setEditEntryRecDay(parsed.d);
    }
  }, [editDate, editAsRecurring]);

  useEffect(() => {
    const valid = new Set(props.tags.map((t) => t.id));
    setTagIdsInput((prev) => prev.filter((id) => valid.has(id)));
    setEditTagIds((prev) => prev.filter((id) => valid.has(id)));
    setEditTplTagIds((prev) => prev.filter((id) => valid.has(id)));
    setEditRecTagIds((prev) => prev.filter((id) => valid.has(id)));
  }, [props.tags]);

  useEffect(() => {
    const valid = new Set(props.banks.map((b) => b.id));
    if (bankIdInput !== null && !valid.has(bankIdInput)) setBankIdInput(null);
    if (toBankIdInput !== null && !valid.has(toBankIdInput))
      setToBankIdInput(null);
    if (editBankId !== null && !valid.has(editBankId)) setEditBankId(null);
    if (editToBankId !== null && !valid.has(editToBankId))
      setEditToBankId(null);
    if (editTplBankId !== null && !valid.has(editTplBankId))
      setEditTplBankId(null);
    if (editTplToBankId !== null && !valid.has(editTplToBankId))
      setEditTplToBankId(null);
    if (editRecBankId !== null && !valid.has(editRecBankId))
      setEditRecBankId(null);
    if (editRecToBankId !== null && !valid.has(editRecToBankId))
      setEditRecToBankId(null);
  }, [
    props.banks,
    bankIdInput,
    toBankIdInput,
    editBankId,
    editToBankId,
    editTplBankId,
    editTplToBankId,
    editRecBankId,
    editRecToBankId,
  ]);

  useEffect(() => {
    if (!formOpen) {
      setBankIdInput(props.defaultBankId);
    }
  }, [props.defaultBankId, formOpen]);

  const tagMap = useMemo(
    () => new Map(props.tags.map((t) => [t.id, t])),
    [props.tags],
  );
  const bankMap = useMemo(
    () => new Map(props.banks.map((b) => [b.id, b])),
    [props.banks],
  );
  const monthsShort = useMemo(() => monthNames(), []);
  const todayKey = toDateKey(today.y, today.m, today.d);
  const [syncOpen, setSyncOpen] = useState(false);
  const [matchingRuleId, setMatchingRuleId] = useState<string | null>(null);

  const pendingRecurring = useMemo(
    () =>
      getPendingRecurringForMonth(
        props.recurring,
        props.entries,
        props.year,
        props.month,
      ),
    [props.recurring, props.entries, props.year, props.month],
  );
  const pendingRecurringCount = pendingRecurring.length;

  useEffect(() => {
    if (pendingRecurringCount === 0 && syncOpen) {
      setSyncOpen(false);
      setMatchingRuleId(null);
    }
  }, [pendingRecurringCount, syncOpen]);

  const monthEntries = useMemo(() => {
    const prefix = `${props.year}-${String(props.month + 1).padStart(2, "0")}-`;
    const hasFilter =
      props.filterMode === "tags" && props.selectedTagIds.length > 0;
    const allowed = hasFilter ? new Set(props.selectedTagIds) : null;
    return props.entries
      .filter((e) => {
        if (!e.date.startsWith(prefix)) return false;
        if (allowed) {
          return e.tagIds.some((tid) => allowed.has(tid));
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
    props.selectedTagIds,
  ]);

  const totals = useMemo(() => {
    let earned = 0;
    let spent = 0;
    for (const e of monthEntries) {
      if (e.kind === "income") earned += e.amount;
      else if (e.kind === "expense") spent += e.amount;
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
      else if (item.kind === "expense") current.spent += item.amount;
    }
    return groups;
  }, [monthEntries]);

  const isAddValid =
    parseFloat(amountInput) > 0 &&
    (kind !== "transfer" ||
      (bankIdInput !== null &&
        toBankIdInput !== null &&
        bankIdInput !== toBankIdInput));

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    if (!isAddValid) return;
    const val = parseFloat(amountInput);
    const toBank = kind === "transfer" ? toBankIdInput : null;
    const createdRule = saveAsRecurring
      ? props.onAddRecurring({
          frequency: recFrequency,
          month: recMonth,
          day: recDay,
          kind,
          amount: val,
          label: labelInput,
          tagIds: tagIdsInput,
          bankId: bankIdInput,
          toBankId: toBank,
          lastAppliedDate: dateInput,
        })
      : null;
    props.onAddEntry(
      kind,
      val,
      dateInput,
      labelInput,
      tagIdsInput,
      bankIdInput,
      toBank,
      createdRule?.id,
    );
    if (saveAsTemplate) {
      props.onAddTemplate(
        kind,
        val,
        labelInput,
        tagIdsInput,
        bankIdInput,
        toBank,
      );
    }
    const parsed = parseDateKey(dateInput);
    if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
      props.onSelectYearMonth(parsed.y, parsed.m);
    }
    setAmountInput("");
    setLabelInput("");
    setTagIdsInput([]);
    setBankIdInput(props.defaultBankId);
    setToBankIdInput(null);
    setSaveAsTemplate(false);
    setSaveAsRecurring(false);
    setFormOpen(false);
  };

  const handleQuickAddTemplate = (tpl: Template, recurringId?: string) => {
    props.onAddEntry(
      tpl.kind,
      tpl.amount,
      dateInput,
      tpl.label,
      tpl.tagIds,
      tpl.bankId,
      tpl.kind === "transfer" ? tpl.toBankId : null,
      recurringId,
    );
    const parsed = parseDateKey(dateInput);
    if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
      props.onSelectYearMonth(parsed.y, parsed.m);
    }
  };

  const NEW_ITEM_ID = "__new__";

  const startNewTemplate = () => {
    setEditingRecId(null);
    setEditingTplId(NEW_ITEM_ID);
    setEditTplKind("expense");
    setEditTplAmount("");
    setEditTplLabel("");
    setEditTplTagIds([]);
    setEditTplBankId(props.defaultBankId);
    setEditTplToBankId(null);
  };

  const startEditTemplate = (tpl: Template) => {
    setEditingRecId(null);
    setEditingTplId(tpl.id);
    setEditTplKind(tpl.kind);
    setEditTplAmount(String(tpl.amount));
    setEditTplLabel(tpl.label);
    setEditTplTagIds(tpl.tagIds);
    setEditTplBankId(tpl.bankId);
    setEditTplToBankId(tpl.toBankId);
  };

  const isTplEditValid =
    parseFloat(editTplAmount) > 0 &&
    (editTplKind !== "transfer" ||
      (editTplBankId !== null &&
        editTplToBankId !== null &&
        editTplBankId !== editTplToBankId));

  const saveEditTemplate = () => {
    if (!editingTplId || !isTplEditValid) return;
    if (editingTplId === NEW_ITEM_ID) {
      props.onAddTemplate(
        editTplKind,
        parseFloat(editTplAmount),
        editTplLabel,
        editTplTagIds,
        editTplBankId,
        editTplKind === "transfer" ? editTplToBankId : null,
      );
    } else {
      props.onUpdateTemplate(editingTplId, {
        kind: editTplKind,
        amount: parseFloat(editTplAmount),
        label: editTplLabel,
        tagIds: editTplTagIds,
        bankId: editTplBankId,
        toBankId: editTplKind === "transfer" ? editTplToBankId : null,
      });
    }
    setEditingTplId(null);
  };

  const formatRecurringSchedule = (rule: RecurringRule): string => {
    if (rule.frequency === "monthly") return `Monthly · ${rule.day}`;
    const freqLabel = rule.frequency === "quarterly" ? "Quarterly" : "Yearly";
    return `${freqLabel} · ${monthsShort[rule.month]} ${rule.day}`;
  };

  const startNewRecurring = () => {
    const p = parseDateKey(dateInput) ?? today;
    setEditingTplId(null);
    setEditingRecId(NEW_ITEM_ID);
    setEditRecFreq("monthly");
    setEditRecMonth(p.m);
    setEditRecDay(p.d);
    setEditRecKind("expense");
    setEditRecAmount("");
    setEditRecLabel("");
    setEditRecTagIds([]);
    setEditRecBankId(props.defaultBankId);
    setEditRecToBankId(null);
  };

  const startEditRecurring = (rule: RecurringRule) => {
    setEditingTplId(null);
    setEditingRecId(rule.id);
    setEditRecFreq(rule.frequency);
    setEditRecMonth(rule.month);
    setEditRecDay(rule.day);
    setEditRecKind(rule.kind);
    setEditRecAmount(String(rule.amount));
    setEditRecLabel(rule.label);
    setEditRecTagIds(rule.tagIds);
    setEditRecBankId(rule.bankId);
    setEditRecToBankId(rule.toBankId);
  };

  const isRecEditValid =
    parseFloat(editRecAmount) > 0 &&
    (editRecKind !== "transfer" ||
      (editRecBankId !== null &&
        editRecToBankId !== null &&
        editRecBankId !== editRecToBankId));

  const saveEditRecurring = () => {
    if (!editingRecId || !isRecEditValid) return;
    if (editingRecId === NEW_ITEM_ID) {
      props.onAddRecurring({
        frequency: editRecFreq,
        month: editRecMonth,
        day: editRecDay,
        kind: editRecKind,
        amount: parseFloat(editRecAmount),
        label: editRecLabel,
        tagIds: editRecTagIds,
        bankId: editRecBankId,
        toBankId: editRecKind === "transfer" ? editRecToBankId : null,
      });
    } else {
      props.onUpdateRecurring(editingRecId, {
        frequency: editRecFreq,
        month: editRecMonth,
        day: editRecDay,
        kind: editRecKind,
        amount: parseFloat(editRecAmount),
        label: editRecLabel,
        tagIds: editRecTagIds,
        bankId: editRecBankId,
        toBankId: editRecKind === "transfer" ? editRecToBankId : null,
      });
    }
    setEditingRecId(null);
  };

  const startEdit = (item: Entry) => {
    setEditingId(item.id);
    setEditKind(item.kind);
    setEditAmount(String(item.amount));
    setEditDate(item.date);
    setEditLabel(item.label);
    setEditTagIds(item.tagIds);
    setEditBankId(item.bankId);
    setEditToBankId(item.toBankId);
    setEditAsTemplate(false);
    setEditAsRecurring(false);
    setEditEntryRecFreq("monthly");
    const parsed = parseDateKey(item.date);
    setEditEntryRecMonth(parsed ? parsed.m : today.m);
    setEditEntryRecDay(parsed ? parsed.d : today.d);
  };

  const isEditValid =
    parseFloat(editAmount) > 0 &&
    (editKind !== "transfer" ||
      (editBankId !== null &&
        editToBankId !== null &&
        editBankId !== editToBankId));

  const saveEdit = (e: Event, id: string) => {
    e.preventDefault();
    if (!isEditValid) return;
    const val = parseFloat(editAmount);
    const toBank = editKind === "transfer" ? editToBankId : null;
    if (editAsTemplate) {
      props.onAddTemplate(
        editKind,
        val,
        editLabel,
        editTagIds,
        editBankId,
        toBank,
      );
    }
    const createdRule = editAsRecurring
      ? props.onAddRecurring({
          frequency: editEntryRecFreq,
          month: editEntryRecMonth,
          day: editEntryRecDay,
          kind: editKind,
          amount: val,
          label: editLabel,
          tagIds: editTagIds,
          bankId: editBankId,
          toBankId: toBank,
          lastAppliedDate: editDate,
        })
      : null;
    props.onUpdateEntry(id, {
      kind: editKind,
      amount: val,
      date: editDate,
      label: editLabel,
      tagIds: editTagIds,
      bankId: editBankId,
      toBankId: toBank,
      ...(createdRule ? { recurringId: createdRule.id } : {}),
    });
    const parsed = parseDateKey(editDate);
    if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
      props.onSelectYearMonth(parsed.y, parsed.m);
    }
    setEditingId(null);
  };

  const resetBulkState = () => {
    setSelectedEntryIds([]);
    setBulkKind("keep");
    setBulkDate("");
    setBulkTagsMode("keep");
    setBulkTagIds([]);
    setBulkBankMode("keep");
    setBulkBankId(null);
    setMergeOpen(false);
  };

  const toggleBulkMode = () => {
    setBulkMode((prev) => {
      const next = !prev;
      if (next) {
        setFormOpen(false);
        setEditingId(null);
        setEditingTplId(null);
        setEditingRecId(null);
      }
      resetBulkState();
      return next;
    });
  };

  const toggleBulkSelectEntry = (id: string) => {
    setMergeOpen(false);
    setSelectedEntryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const allMonthIds = monthEntries.map((e) => e.id);
  const allSelected =
    allMonthIds.length > 0 &&
    allMonthIds.every((id) => selectedEntryIds.includes(id));

  const toggleSelectAllMonth = () => {
    setMergeOpen(false);
    if (allSelected) {
      setSelectedEntryIds([]);
    } else {
      setSelectedEntryIds(allMonthIds);
    }
  };

  const hasBulkChanges =
    bulkKind !== "keep" ||
    bulkDate !== "" ||
    bulkTagsMode === "set" ||
    bulkBankMode === "set";

  const handleBulkApply = (e: Event) => {
    e.preventDefault();
    if (selectedEntryIds.length === 0 || !hasBulkChanges) return;
    const patch: BulkEntryPatch = {};
    if (bulkKind !== "keep") patch.kind = bulkKind;
    if (bulkDate !== "") patch.date = bulkDate;
    if (bulkTagsMode === "set") patch.tagIds = bulkTagIds;
    if (bulkBankMode === "set") patch.bankId = bulkBankId;
    props.onBulkUpdateEntries(selectedEntryIds, patch);
    if (bulkDate !== "") {
      const parsed = parseDateKey(bulkDate);
      if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
        props.onSelectYearMonth(parsed.y, parsed.m);
      }
    }
    setBulkMode(false);
    resetBulkState();
  };

  const openMergePanel = () => {
    if (selectedEntryIds.length !== 2) return;
    const first = monthEntries.find((e) => e.id === selectedEntryIds[0]);
    const second = monthEntries.find((e) => e.id === selectedEntryIds[1]);
    if (!first || !second) return;

    const spentEntry =
      first.kind === "expense"
        ? first
        : second.kind === "expense"
          ? second
          : first;
    const earnedEntry =
      spentEntry === first
        ? second.kind === "income"
          ? second
          : second
        : first;

    const fromId = spentEntry.bankId ?? props.defaultBankId;
    const rawToId = earnedEntry.bankId;
    const toId = rawToId !== fromId ? rawToId : null;

    setMergeFromBankId(fromId);
    setMergeToBankId(toId);
    setMergeAmount(String(spentEntry.amount));
    setMergeDate(spentEntry.date);
    setMergeLabel(spentEntry.label || earnedEntry.label || "Self transfer");
    setMergeTagIds(
      Array.from(new Set([...spentEntry.tagIds, ...earnedEntry.tagIds])),
    );
    setMergeOpen(true);
  };

  const isMergeValid =
    selectedEntryIds.length === 2 &&
    parseFloat(mergeAmount) > 0 &&
    parseDateKey(mergeDate) !== null &&
    mergeFromBankId !== null &&
    mergeToBankId !== null &&
    mergeFromBankId !== mergeToBankId;

  const handleConfirmMerge = (e: Event) => {
    e.preventDefault();
    if (!isMergeValid) return;
    props.onMergeEntriesAsTransfer([selectedEntryIds[0], selectedEntryIds[1]], {
      amount: parseFloat(mergeAmount),
      date: mergeDate,
      label: mergeLabel,
      bankId: mergeFromBankId,
      toBankId: mergeToBankId,
      tagIds: mergeTagIds,
    });
    const parsed = parseDateKey(mergeDate);
    if (parsed && (parsed.y !== props.year || parsed.m !== props.month)) {
      props.onSelectYearMonth(parsed.y, parsed.m);
    }
    setBulkMode(false);
    resetBulkState();
  };

  const formatDateHeading = (dateKey: string): string => {
    const p = parseDateKey(dateKey);
    if (!p) return dateKey;
    const base = `${monthsShort[p.m]} ${p.d}`;
    return dateKey === todayKey ? `Today · ${base}` : base;
  };

  return (
    <section class="xp-sec" aria-label={monthTitle(props.year, props.month)}>
      <div class="mg-sticky">
        <div class="mg-head">
          <h2 class="mg-title">{monthTitle(props.year, props.month)}</h2>
          <div class="mg-nav">
            <button
              type="button"
              class={`xp-toggle-add${formOpen ? " on" : ""}`}
              aria-expanded={formOpen}
              onClick={() => {
                setBulkMode(false);
                resetBulkState();
                setEditingTplId(null);
                setEditingRecId(null);
                setFormOpen((v) => !v);
              }}
            >
              {formOpen ? "Close" : "+ Add"}
            </button>
            <button
              type="button"
              class={`xp-toggle-edit${bulkMode ? " on" : ""}`}
              aria-expanded={bulkMode}
              disabled={monthEntries.length === 0 && !bulkMode}
              onClick={toggleBulkMode}
            >
              {bulkMode ? "Done" : "Bulk edit"}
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

        <div class="mg-summary">
          <div class="mg-summary-stats">
            {(() => {
              const net = totals.earned - totals.spent;
              return (
                <>
                  <span class="chart-legend-item">
                    <span class="dot" style={{ background: EARNED_COLOR }} />
                    <span class="chart-legend-label">Earned</span>
                    <b class="chart-legend-val">
                      {formatLegendMoney(
                        totals.earned,
                        props.currency,
                        props.privacy,
                        props.amountFormat,
                      )}
                    </b>
                  </span>
                  <span class="chart-legend-item">
                    <span class="dot" style={{ background: SPENT_COLOR }} />
                    <span class="chart-legend-label">Spent</span>
                    <b class="chart-legend-val">
                      {formatLegendMoney(
                        totals.spent,
                        props.currency,
                        props.privacy,
                        props.amountFormat,
                      )}
                    </b>
                  </span>
                  <span class="chart-legend-item chart-net">
                    <span class="chart-legend-label">Net</span>
                    <b class={`chart-legend-val${net >= 0 ? " pos" : " neg"}`}>
                      {net >= 0 ? "+" : ""}
                      {formatLegendMoney(
                        net,
                        props.currency,
                        props.privacy,
                        props.amountFormat,
                      )}
                    </b>
                  </span>
                </>
              );
            })()}
          </div>
          {pendingRecurringCount > 0 && (
            <div class="xp-sync-wrap">
              <button
                type="button"
                class={`xp-sync-btn${syncOpen ? " on" : ""}`}
                aria-expanded={syncOpen}
                title={`Pending for ${monthTitle(props.year, props.month)}: ${pendingRecurring
                  .map(
                    ({ rule, date }) =>
                      `${rule.label || (rule.kind === "income" ? "Earned" : rule.kind === "transfer" ? "Transfer" : "Spent")} (${formatMoney(rule.amount, props.currency, props.privacy)}, ${date})`,
                  )
                  .join(", ")}`}
                onClick={() => setSyncOpen((v) => !v)}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.1"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="17 1 21 5 17 9" />
                  <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                  <polyline points="7 23 3 19 7 15" />
                  <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                </svg>
                <span>Sync recurring</span>
                <span class="xp-sync-cnt">{pendingRecurringCount}</span>
              </button>
              {syncOpen && (
                <div
                  class="xp-sync-menu"
                  role="dialog"
                  aria-label="Pending recurring entries"
                >
                  <div class="xp-sync-list">
                    {pendingRecurring.map(({ rule, date }) => {
                      const recTags = rule.tagIds
                        .map((tid) => tagMap.get(tid))
                        .filter((t): t is Tag => Boolean(t));
                      const recDot =
                        rule.kind === "transfer"
                          ? "var(--muted)"
                          : recTags[0]
                            ? PALETTE[recTags[0].color]
                            : rule.kind === "income"
                              ? EARNED_COLOR
                              : SPENT_COLOR;
                      const label =
                        rule.label ||
                        recTags.map((t) => t.name).join(", ") ||
                        (rule.kind === "income"
                          ? "Earned"
                          : rule.kind === "transfer"
                            ? "Transfer"
                            : "Spent");
                      const isMatching = matchingRuleId === rule.id;
                      const monthPrefix = `${props.year}-${String(props.month + 1).padStart(2, "0")}-`;
                      const candidates = isMatching
                        ? props.entries
                            .filter(
                              (e) =>
                                e.date.startsWith(monthPrefix) &&
                                e.kind === rule.kind &&
                                !e.recurringId,
                            )
                            .sort((a, b) => {
                              const aExact = a.amount === rule.amount ? 0 : 1;
                              const bExact = b.amount === rule.amount ? 0 : 1;
                              if (aExact !== bExact) return aExact - bExact;
                              return b.date.localeCompare(a.date);
                            })
                        : [];

                      return (
                        <div key={rule.id} class="xp-sync-item-wrap">
                          <div class="xp-sync-item">
                            <button
                              type="button"
                              class="xp-sync-add-btn"
                              title={`Add ${label} (${date})`}
                              onClick={() => {
                                props.onSyncRecurring(
                                  props.year,
                                  props.month,
                                  rule.id,
                                );
                                if (matchingRuleId === rule.id) {
                                  setMatchingRuleId(null);
                                }
                                if (pendingRecurringCount <= 1) {
                                  setSyncOpen(false);
                                }
                              }}
                            >
                              <span
                                class="dot"
                                style={{ background: recDot }}
                              />
                              <span class="xp-sync-item-main">
                                <span class="xp-sync-item-name">{label}</span>
                                <span class="xp-sync-item-date">{date}</span>
                              </span>
                              <span
                                class={`xp-tpl-amt ${rule.kind === "transfer" ? "xfer" : rule.kind === "income" ? "pos" : "neg"}`}
                              >
                                {rule.kind === "transfer"
                                  ? "⇄ "
                                  : rule.kind === "income"
                                    ? "+"
                                    : "-"}
                                {formatMoney(
                                  rule.amount,
                                  props.currency,
                                  props.privacy,
                                )}
                              </span>
                            </button>
                            <button
                              type="button"
                              class={`xp-sync-match-btn${isMatching ? " on" : ""}`}
                              aria-expanded={isMatching}
                              title="Link to an existing manual entry in this month"
                              onClick={() =>
                                setMatchingRuleId(isMatching ? null : rule.id)
                              }
                            >
                              Match
                            </button>
                            <button
                              type="button"
                              class="xp-sync-del-btn"
                              aria-label={`Skip ${label} for this month`}
                              title="Skip for this month"
                              onClick={() => {
                                props.onSkipRecurring(
                                  rule.id,
                                  props.year,
                                  props.month,
                                );
                                if (matchingRuleId === rule.id) {
                                  setMatchingRuleId(null);
                                }
                                if (pendingRecurringCount <= 1) {
                                  setSyncOpen(false);
                                }
                              }}
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="2.2"
                                stroke-linecap="round"
                                aria-hidden="true"
                              >
                                <path d="M6 6l12 12M18 6L6 18" />
                              </svg>
                            </button>
                          </div>
                          {isMatching && (
                            <div class="xp-sync-candidates">
                              {candidates.length === 0 ? (
                                <div class="xp-sync-empty">
                                  No unlinked{" "}
                                  {rule.kind === "income"
                                    ? "earned"
                                    : rule.kind === "transfer"
                                      ? "transfer"
                                      : "spent"}{" "}
                                  entries this month.
                                </div>
                              ) : (
                                candidates.map((cand) => {
                                  const candLabel =
                                    cand.label ||
                                    cand.tagIds
                                      .map((tid) => tagMap.get(tid)?.name)
                                      .filter(Boolean)
                                      .join(", ") ||
                                    (cand.kind === "income"
                                      ? "Earned"
                                      : cand.kind === "transfer"
                                        ? "Transfer"
                                        : "Spent");
                                  return (
                                    <button
                                      key={cand.id}
                                      type="button"
                                      class="xp-sync-cand"
                                      onClick={() => {
                                        props.onUpdateEntry(cand.id, {
                                          recurringId: rule.id,
                                        });
                                        setMatchingRuleId(null);
                                      }}
                                    >
                                      <span class="xp-sync-cand-main">
                                        <span class="xp-sync-cand-name">
                                          {candLabel}
                                        </span>
                                        <span class="xp-sync-item-date">
                                          {cand.date}
                                        </span>
                                      </span>
                                      <span
                                        class={`xp-tpl-amt ${cand.kind === "transfer" ? "xfer" : cand.kind === "income" ? "pos" : "neg"}`}
                                      >
                                        {cand.kind === "transfer"
                                          ? "⇄ "
                                          : cand.kind === "income"
                                            ? "+"
                                            : "-"}
                                        {formatMoney(
                                          cand.amount,
                                          props.currency,
                                          props.privacy,
                                        )}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div class="xp-sync-actions">
                    <button
                      type="button"
                      class="sh-install-btn sh-btn-secondary"
                      onClick={() => {
                        setSyncOpen(false);
                        setMatchingRuleId(null);
                      }}
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      class="sh-btn-add"
                      onClick={() => {
                        props.onSyncRecurring(props.year, props.month);
                        setSyncOpen(false);
                      }}
                    >
                      Sync all ({pendingRecurringCount})
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {bulkMode && !mergeOpen && (
        <form class="xp-form-card xp-bulk-card" onSubmit={handleBulkApply}>
          <div class="xp-bulk-head">
            <button
              type="button"
              class="xp-tpl-toggle"
              onClick={toggleSelectAllMonth}
            >
              <span class={`dd-chk-box${allSelected ? " on" : ""}`}>
                {allSelected && "✓"}
              </span>
              <span>
                {allSelected ? "Deselect all" : "Select all"} (
                {selectedEntryIds.length}/{allMonthIds.length})
              </span>
            </button>
            <div class="seg" role="group" aria-label="Entry type">
              <button
                type="button"
                aria-pressed={bulkKind === "keep"}
                onClick={() => setBulkKind("keep")}
              >
                Keep
              </button>
              <button
                type="button"
                aria-pressed={bulkKind === "expense"}
                onClick={() => setBulkKind("expense")}
              >
                Spent
              </button>
              <button
                type="button"
                aria-pressed={bulkKind === "income"}
                onClick={() => setBulkKind("income")}
              >
                Earned
              </button>
            </div>
          </div>

          <div class="xp-form-bottom">
            <input
              type="date"
              class="xp-date-input"
              aria-label="Bulk date"
              title="Leave empty to keep existing dates"
              value={bulkDate}
              onChange={(e) =>
                setBulkDate((e.target as HTMLInputElement).value)
              }
            />
            <Dropdown
              menuClass="xp-tag-menu"
              label={
                bulkTagsMode === "keep" ? (
                  <span class="dd-cur">Tags: Keep</span>
                ) : bulkTagIds.length === 0 ? (
                  <>
                    <span class="dot dot-muted" />
                    <span class="dd-cur">Tags: None</span>
                  </>
                ) : (
                  <>
                    <span class="dd-dots">
                      {props.tags
                        .filter((t) => bulkTagIds.includes(t.id))
                        .slice(0, 3)
                        .map((t) => (
                          <span
                            key={t.id}
                            class="dot"
                            style={{ background: PALETTE[t.color] }}
                          />
                        ))}
                    </span>
                    <span class="dd-cur">{bulkTagIds.length} tags</span>
                  </>
                )
              }
            >
              <button
                type="button"
                class={`dd-item${bulkTagsMode === "keep" ? " on" : ""}`}
                onClick={() => {
                  setBulkTagsMode("keep");
                  setBulkTagIds([]);
                }}
              >
                <span class="dd-name">Keep existing</span>
                {bulkTagsMode === "keep" && <span class="dd-check">✓</span>}
              </button>
              <button
                type="button"
                class={`dd-item${bulkTagsMode === "set" && bulkTagIds.length === 0 ? " on" : ""}`}
                onClick={() => {
                  setBulkTagsMode("set");
                  setBulkTagIds([]);
                }}
              >
                <span class="dot dot-muted" />
                <span class="dd-name">None (clear)</span>
                {bulkTagsMode === "set" && bulkTagIds.length === 0 && (
                  <span class="dd-check">✓</span>
                )}
              </button>
              {props.tags.map((t) => {
                const checked =
                  bulkTagsMode === "set" && bulkTagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    class={`dd-item${checked ? " on" : ""}`}
                    data-keep-open="true"
                    onClick={() => {
                      setBulkTagsMode("set");
                      setBulkTagIds((prev) =>
                        prev.includes(t.id)
                          ? prev.filter((id) => id !== t.id)
                          : [...prev, t.id],
                      );
                    }}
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

            <Dropdown
              menuClass="xp-tag-menu"
              label={
                <span class="dd-cur">
                  {bulkBankMode === "keep"
                    ? "Bank: Keep"
                    : bulkBankId === null
                      ? "Bank: None"
                      : (bankMap.get(bulkBankId)?.name ?? "Bank: None")}
                </span>
              }
            >
              <button
                type="button"
                class={`dd-item${bulkBankMode === "keep" ? " on" : ""}`}
                onClick={() => {
                  setBulkBankMode("keep");
                  setBulkBankId(null);
                }}
              >
                <span class="dd-name">Keep existing</span>
                {bulkBankMode === "keep" && <span class="dd-check">✓</span>}
              </button>
              <button
                type="button"
                class={`dd-item${bulkBankMode === "set" && bulkBankId === null ? " on" : ""}`}
                onClick={() => {
                  setBulkBankMode("set");
                  setBulkBankId(null);
                }}
              >
                <span class="dd-name">None (clear)</span>
                {bulkBankMode === "set" && bulkBankId === null && (
                  <span class="dd-check">✓</span>
                )}
              </button>
              {props.banks.map((b) => {
                const isSel = bulkBankMode === "set" && bulkBankId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    class={`dd-item${isSel ? " on" : ""}`}
                    onClick={() => {
                      setBulkBankMode("set");
                      setBulkBankId(b.id);
                    }}
                  >
                    <span class="dd-name">{b.name}</span>
                    {isSel && <span class="dd-check">✓</span>}
                  </button>
                );
              })}
            </Dropdown>

            <button
              type="submit"
              class="sh-btn-add xp-add-btn"
              disabled={selectedEntryIds.length === 0 || !hasBulkChanges}
            >
              Update ({selectedEntryIds.length})
            </button>

            {selectedEntryIds.length === 2 && (
              <button
                type="button"
                class="xp-merge-btn"
                onClick={openMergePanel}
              >
                Merge as Transfer
              </button>
            )}
          </div>
        </form>
      )}

      {bulkMode && mergeOpen && (
        <form class="xp-form-card xp-merge-card" onSubmit={handleConfirmMerge}>
          <div class="xp-merge-head">
            <span class="xp-tpl-title">Merge 2 entries as Transfer</span>
          </div>
          <div class="xp-form-top">
            <div class="xp-xfer-pair">
              <BankDropdown
                banks={props.banks}
                selectedId={mergeFromBankId}
                placeholder="From bank"
                allowNone={false}
                onChange={(id) => {
                  setMergeFromBankId(id);
                  if (id !== null && id === mergeToBankId) {
                    setMergeToBankId(null);
                  }
                }}
              />
              <span class="xp-xfer-arrow">→</span>
              <BankDropdown
                banks={props.banks}
                selectedId={mergeToBankId}
                placeholder="To bank"
                excludeId={mergeFromBankId}
                allowNone={false}
                onChange={setMergeToBankId}
              />
            </div>
            <div class="xp-amount-wrap">
              <span class="xp-curr">{props.currency}</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                inputMode="decimal"
                class="sh-input xp-amount-input"
                aria-label="Transfer amount"
                value={mergeAmount}
                onInput={(e) =>
                  setMergeAmount((e.target as HTMLInputElement).value)
                }
                required
              />
            </div>
            <input
              type="date"
              class="xp-date-input"
              aria-label="Transfer date"
              value={mergeDate}
              onChange={(e) =>
                setMergeDate((e.target as HTMLInputElement).value)
              }
              required
            />
          </div>
          <div class="xp-form-bottom">
            <input
              type="text"
              class="sh-input xp-label-input"
              placeholder="Label (e.g. ATM withdrawal)"
              maxLength={120}
              aria-label="Transfer label"
              value={mergeLabel}
              onInput={(e) =>
                setMergeLabel((e.target as HTMLInputElement).value)
              }
            />
            <button
              type="submit"
              class="sh-btn-add xp-add-btn"
              disabled={!isMergeValid}
            >
              Merge
            </button>
            <button
              type="button"
              class="sh-install-btn sh-btn-secondary xp-cancel-btn"
              onClick={() => setMergeOpen(false)}
            >
              Back
            </button>
          </div>
        </form>
      )}

      {formOpen && (
        <form class="xp-form-card" onSubmit={handleSubmit}>
          <div class="xp-tpl-sec">
            <div class="xp-tpl-head">
              <span class="xp-tpl-title">Quick add</span>
              <button
                type="button"
                class={`xp-tpl-add-btn${editingTplId === NEW_ITEM_ID ? " on" : ""}`}
                aria-label="Add template without entry"
                title="Add template"
                onClick={() =>
                  editingTplId === NEW_ITEM_ID
                    ? setEditingTplId(null)
                    : startNewTemplate()
                }
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>
            {props.templates.length === 0 && editingTplId !== NEW_ITEM_ID ? (
              <span class="xp-tpl-hint">
                Save an entry as a template below (e.g. Daily travel, SIP,
                Subscription)
              </span>
            ) : (
              <div class="xp-tpl-list">
                {props.templates.map((tpl) => {
                  const tplTags = tpl.tagIds
                    .map((tid) => tagMap.get(tid))
                    .filter((t): t is Tag => Boolean(t));
                  const fromBank =
                    tpl.bankId !== null ? bankMap.get(tpl.bankId) : undefined;
                  const toBank =
                    tpl.kind === "transfer" && tpl.toBankId !== null
                      ? bankMap.get(tpl.toBankId)
                      : undefined;
                  const tplDot =
                    tpl.kind === "transfer"
                      ? "var(--muted)"
                      : tplTags[0]
                        ? PALETTE[tplTags[0].color]
                        : tpl.kind === "income"
                          ? EARNED_COLOR
                          : SPENT_COLOR;
                  const tplLabel =
                    tpl.label ||
                    (tpl.kind === "transfer"
                      ? `${fromBank?.name ?? "None"} → ${toBank?.name ?? "None"}`
                      : tplTags.map((t) => t.name).join(", ") ||
                        (tpl.kind === "income" ? "Earned" : "Spent"));

                  return (
                    <div key={tpl.id} class="xp-tpl-chip">
                      <button
                        type="button"
                        class="xp-tpl-btn"
                        title={`Quick add ${tplLabel} (${formatMoney(tpl.amount, props.currency, props.privacy)})`}
                        onClick={() => handleQuickAddTemplate(tpl)}
                      >
                        <span class="dot" style={{ background: tplDot }} />
                        <span class="xp-tpl-name">{tplLabel}</span>
                        <span
                          class={`xp-tpl-amt ${tpl.kind === "transfer" ? "xfer" : tpl.kind === "income" ? "pos" : "neg"}`}
                        >
                          {tpl.kind === "transfer"
                            ? "⇄ "
                            : tpl.kind === "income"
                              ? "+"
                              : "-"}
                          {formatMoney(
                            tpl.amount,
                            props.currency,
                            props.privacy,
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        class="xp-tpl-edit"
                        aria-label={`Edit ${tplLabel} template`}
                        title="Edit template"
                        onClick={() => startEditTemplate(tpl)}
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="xp-tpl-del"
                        aria-label={`Remove ${tplLabel} template`}
                        title="Remove template"
                        onClick={() => {
                          if (editingTplId === tpl.id) setEditingTplId(null);
                          props.onDeleteTemplate(tpl.id);
                        }}
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.4"
                          stroke-linecap="round"
                          aria-hidden="true"
                        >
                          <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {editingTplId && (
              <div
                class="xp-tpl-edit-card"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setEditingTplId(null);
                  }
                }}
              >
                <div class="xp-form-top">
                  <div class="seg" role="group" aria-label="Template type">
                    <button
                      type="button"
                      aria-pressed={editTplKind === "expense"}
                      onClick={() => setEditTplKind("expense")}
                    >
                      Spent
                    </button>
                    <button
                      type="button"
                      aria-pressed={editTplKind === "income"}
                      onClick={() => setEditTplKind("income")}
                    >
                      Earned
                    </button>
                    <button
                      type="button"
                      aria-pressed={editTplKind === "transfer"}
                      onClick={() => setEditTplKind("transfer")}
                    >
                      Transfer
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
                      aria-label="Template amount"
                      value={editTplAmount}
                      onInput={(e) =>
                        setEditTplAmount((e.target as HTMLInputElement).value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          saveEditTemplate();
                        }
                      }}
                    />
                  </div>
                </div>
                <div class="xp-form-bottom">
                  <input
                    type="text"
                    class="sh-input xp-label-input"
                    placeholder="Template label"
                    maxLength={120}
                    aria-label="Template label"
                    value={editTplLabel}
                    onInput={(e) =>
                      setEditTplLabel((e.target as HTMLInputElement).value)
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveEditTemplate();
                      }
                    }}
                  />
                  <TagMultiDropdown
                    tags={props.tags}
                    selectedIds={editTplTagIds}
                    onChange={setEditTplTagIds}
                  />
                  {editTplKind === "transfer" ? (
                    <div class="xp-xfer-pair">
                      <BankDropdown
                        banks={props.banks}
                        selectedId={editTplBankId}
                        placeholder="From"
                        allowNone={false}
                        onChange={(id) => {
                          setEditTplBankId(id);
                          if (id !== null && id === editTplToBankId) {
                            setEditTplToBankId(null);
                          }
                        }}
                      />
                      <span class="xp-xfer-arrow">→</span>
                      <BankDropdown
                        banks={props.banks}
                        selectedId={editTplToBankId}
                        placeholder="To"
                        excludeId={editTplBankId}
                        allowNone={false}
                        onChange={setEditTplToBankId}
                      />
                    </div>
                  ) : (
                    <BankDropdown
                      banks={props.banks}
                      selectedId={editTplBankId}
                      onChange={setEditTplBankId}
                    />
                  )}
                  <button
                    type="button"
                    class="sh-btn-add xp-add-btn"
                    disabled={!isTplEditValid}
                    onClick={saveEditTemplate}
                  >
                    {editingTplId === NEW_ITEM_ID ? "Add" : "Save"}
                  </button>
                  <button
                    type="button"
                    class="sh-install-btn sh-btn-secondary xp-cancel-btn"
                    onClick={() => setEditingTplId(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div class="xp-tpl-sec">
            <div class="xp-tpl-head">
              <span class="xp-tpl-title">Recurring</span>
              <button
                type="button"
                class={`xp-tpl-add-btn${editingRecId === NEW_ITEM_ID ? " on" : ""}`}
                aria-label="Add recurring rule without entry"
                title="Add recurring rule"
                onClick={() =>
                  editingRecId === NEW_ITEM_ID
                    ? setEditingRecId(null)
                    : startNewRecurring()
                }
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>
            {props.recurring.length === 0 && editingRecId !== NEW_ITEM_ID ? (
              <span class="xp-tpl-hint">
                Mark an entry as recurring below to schedule monthly, quarterly,
                or yearly repeats
              </span>
            ) : (
              <div class="xp-tpl-list">
                {props.recurring.map((rule) => {
                  const recTags = rule.tagIds
                    .map((tid) => tagMap.get(tid))
                    .filter((t): t is Tag => Boolean(t));
                  const fromBank =
                    rule.bankId !== null ? bankMap.get(rule.bankId) : undefined;
                  const toBank =
                    rule.kind === "transfer" && rule.toBankId !== null
                      ? bankMap.get(rule.toBankId)
                      : undefined;
                  const recDot =
                    rule.kind === "transfer"
                      ? "var(--muted)"
                      : recTags[0]
                        ? PALETTE[recTags[0].color]
                        : rule.kind === "income"
                          ? EARNED_COLOR
                          : SPENT_COLOR;
                  const recLabel =
                    rule.label ||
                    (rule.kind === "transfer"
                      ? `${fromBank?.name ?? "None"} → ${toBank?.name ?? "None"}`
                      : recTags.map((t) => t.name).join(", ") ||
                        (rule.kind === "income" ? "Earned" : "Spent"));
                  const sched = formatRecurringSchedule(rule);

                  return (
                    <div key={rule.id} class="xp-tpl-chip">
                      <button
                        type="button"
                        class="xp-tpl-btn"
                        title={`Log ${recLabel} (${sched}) on ${dateInput}`}
                        onClick={() => handleQuickAddTemplate(rule, rule.id)}
                      >
                        <span class="dot" style={{ background: recDot }} />
                        <span class="xp-tpl-name">{recLabel}</span>
                        <span class="xp-rec-meta">{sched}</span>
                        <span
                          class={`xp-tpl-amt ${rule.kind === "transfer" ? "xfer" : rule.kind === "income" ? "pos" : "neg"}`}
                        >
                          {rule.kind === "transfer"
                            ? "⇄ "
                            : rule.kind === "income"
                              ? "+"
                              : "-"}
                          {formatMoney(
                            rule.amount,
                            props.currency,
                            props.privacy,
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        class="xp-tpl-edit"
                        aria-label={`Edit ${recLabel} recurring rule`}
                        title="Edit recurring"
                        onClick={() => startEditRecurring(rule)}
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="xp-tpl-del"
                        aria-label={`Remove ${recLabel} recurring rule`}
                        title="Remove recurring"
                        onClick={() => {
                          if (editingRecId === rule.id) setEditingRecId(null);
                          props.onDeleteRecurring(rule.id);
                        }}
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.4"
                          stroke-linecap="round"
                          aria-hidden="true"
                        >
                          <path d="M6 6l12 12M18 6L6 18" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {editingRecId && (
              <div
                class="xp-tpl-edit-card"
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setEditingRecId(null);
                  }
                }}
              >
                <div class="xp-form-top">
                  <div class="seg" role="group" aria-label="Recurring type">
                    <button
                      type="button"
                      aria-pressed={editRecKind === "expense"}
                      onClick={() => setEditRecKind("expense")}
                    >
                      Spent
                    </button>
                    <button
                      type="button"
                      aria-pressed={editRecKind === "income"}
                      onClick={() => setEditRecKind("income")}
                    >
                      Earned
                    </button>
                    <button
                      type="button"
                      aria-pressed={editRecKind === "transfer"}
                      onClick={() => setEditRecKind("transfer")}
                    >
                      Transfer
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
                      aria-label="Recurring amount"
                      value={editRecAmount}
                      onInput={(e) =>
                        setEditRecAmount((e.target as HTMLInputElement).value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          saveEditRecurring();
                        }
                      }}
                    />
                  </div>
                </div>
                <RecurringScheduleBar
                  frequency={editRecFreq}
                  month={editRecMonth}
                  day={editRecDay}
                  monthsShort={monthsShort}
                  onChangeFrequency={setEditRecFreq}
                  onChangeMonth={setEditRecMonth}
                  onChangeDay={setEditRecDay}
                />
                <div class="xp-form-bottom">
                  <input
                    type="text"
                    class="sh-input xp-label-input"
                    placeholder="Recurring label"
                    maxLength={120}
                    aria-label="Recurring label"
                    value={editRecLabel}
                    onInput={(e) =>
                      setEditRecLabel((e.target as HTMLInputElement).value)
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        saveEditRecurring();
                      }
                    }}
                  />
                  <TagMultiDropdown
                    tags={props.tags}
                    selectedIds={editRecTagIds}
                    onChange={setEditRecTagIds}
                  />
                  {editRecKind === "transfer" ? (
                    <div class="xp-xfer-pair">
                      <BankDropdown
                        banks={props.banks}
                        selectedId={editRecBankId}
                        placeholder="From"
                        allowNone={false}
                        onChange={(id) => {
                          setEditRecBankId(id);
                          if (id !== null && id === editRecToBankId) {
                            setEditRecToBankId(null);
                          }
                        }}
                      />
                      <span class="xp-xfer-arrow">→</span>
                      <BankDropdown
                        banks={props.banks}
                        selectedId={editRecToBankId}
                        placeholder="To"
                        excludeId={editRecBankId}
                        allowNone={false}
                        onChange={setEditRecToBankId}
                      />
                    </div>
                  ) : (
                    <BankDropdown
                      banks={props.banks}
                      selectedId={editRecBankId}
                      onChange={setEditRecBankId}
                    />
                  )}
                  <button
                    type="button"
                    class="sh-btn-add xp-add-btn"
                    disabled={!isRecEditValid}
                    onClick={saveEditRecurring}
                  >
                    {editingRecId === NEW_ITEM_ID ? "Add" : "Save"}
                  </button>
                  <button
                    type="button"
                    class="sh-install-btn sh-btn-secondary xp-cancel-btn"
                    onClick={() => setEditingRecId(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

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
              <button
                type="button"
                aria-pressed={kind === "transfer"}
                onClick={() => setKind("transfer")}
              >
                Transfer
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
                kind === "transfer"
                  ? "Label (e.g. ATM withdrawal)"
                  : kind === "income"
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
            <TagMultiDropdown
              tags={props.tags}
              selectedIds={tagIdsInput}
              onChange={setTagIdsInput}
            />
            {kind === "transfer" ? (
              <div class="xp-xfer-pair">
                <BankDropdown
                  banks={props.banks}
                  selectedId={bankIdInput}
                  placeholder="From"
                  allowNone={false}
                  onChange={(id) => {
                    setBankIdInput(id);
                    if (id !== null && id === toBankIdInput) {
                      setToBankIdInput(null);
                    }
                  }}
                />
                <span class="xp-xfer-arrow">→</span>
                <BankDropdown
                  banks={props.banks}
                  selectedId={toBankIdInput}
                  placeholder="To"
                  excludeId={bankIdInput}
                  allowNone={false}
                  onChange={setToBankIdInput}
                />
              </div>
            ) : (
              <BankDropdown
                banks={props.banks}
                selectedId={bankIdInput}
                onChange={setBankIdInput}
              />
            )}
            <button
              type="button"
              class={`xp-tpl-toggle${saveAsTemplate ? " on" : ""}`}
              aria-pressed={saveAsTemplate}
              onClick={() => setSaveAsTemplate((v) => !v)}
              title="Save this entry as a quick-add template"
            >
              <span class={`dd-chk-box${saveAsTemplate ? " on" : ""}`}>
                {saveAsTemplate && "✓"}
              </span>
              <span>Template</span>
            </button>
            <button
              type="button"
              class={`xp-tpl-toggle${saveAsRecurring ? " on" : ""}`}
              aria-pressed={saveAsRecurring}
              onClick={() => setSaveAsRecurring((v) => !v)}
              title="Repeat this entry on a monthly, quarterly, or yearly schedule"
            >
              <span class={`dd-chk-box${saveAsRecurring ? " on" : ""}`}>
                {saveAsRecurring && "✓"}
              </span>
              <span>Recurring</span>
            </button>
            <button
              type="submit"
              class="sh-btn-add xp-add-btn"
              disabled={!isAddValid}
            >
              Add
            </button>
          </div>
          {saveAsRecurring && (
            <RecurringScheduleBar
              frequency={recFrequency}
              month={recMonth}
              day={recDay}
              monthsShort={monthsShort}
              onChangeFrequency={setRecFrequency}
              onChangeMonth={setRecMonth}
              onChangeDay={setRecDay}
            />
          )}
        </form>
      )}

      {groupedByDate.length === 0 ? (
        <div class="xp-empty">
          No entries in {monthsShort[props.month]} {props.year}
          {props.filterMode === "tags" && props.selectedTagIds.length > 0
            ? " for selected tags"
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
                      +{formatMoney(grp.earned, props.currency, props.privacy)}
                    </span>
                  )}
                  {grp.earned > 0 && grp.spent > 0 && " · "}
                  {grp.spent > 0 && (
                    <span class="mg-sum-spent">
                      -{formatMoney(grp.spent, props.currency, props.privacy)}
                    </span>
                  )}
                </span>
              </div>
              <div class="xp-list">
                {grp.items.map((item) => {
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
                  const bankBadge = isTransfer
                    ? `${itemBank?.name ?? "None"} → ${itemToBank?.name ?? "None"}`
                    : itemBank?.name;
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
                            <button
                              type="button"
                              aria-pressed={editKind === "transfer"}
                              onClick={() => setEditKind("transfer")}
                            >
                              Transfer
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
                          <TagMultiDropdown
                            tags={props.tags}
                            selectedIds={editTagIds}
                            onChange={setEditTagIds}
                          />
                          {editKind === "transfer" ? (
                            <div class="xp-xfer-pair">
                              <BankDropdown
                                banks={props.banks}
                                selectedId={editBankId}
                                placeholder="From"
                                allowNone={false}
                                onChange={(id) => {
                                  setEditBankId(id);
                                  if (id !== null && id === editToBankId) {
                                    setEditToBankId(null);
                                  }
                                }}
                              />
                              <span class="xp-xfer-arrow">→</span>
                              <BankDropdown
                                banks={props.banks}
                                selectedId={editToBankId}
                                placeholder="To"
                                excludeId={editBankId}
                                allowNone={false}
                                onChange={setEditToBankId}
                              />
                            </div>
                          ) : (
                            <BankDropdown
                              banks={props.banks}
                              selectedId={editBankId}
                              onChange={setEditBankId}
                            />
                          )}
                          <button
                            type="button"
                            class={`xp-tpl-toggle${editAsTemplate ? " on" : ""}`}
                            aria-pressed={editAsTemplate}
                            onClick={() => setEditAsTemplate((v) => !v)}
                            title="Save this entry as a quick-add template"
                          >
                            <span
                              class={`dd-chk-box${editAsTemplate ? " on" : ""}`}
                            >
                              {editAsTemplate && "✓"}
                            </span>
                            <span>Template</span>
                          </button>
                          <button
                            type="button"
                            class={`xp-tpl-toggle${editAsRecurring ? " on" : ""}`}
                            aria-pressed={editAsRecurring}
                            onClick={() => setEditAsRecurring((v) => !v)}
                            title="Repeat this entry on a monthly, quarterly, or yearly schedule"
                          >
                            <span
                              class={`dd-chk-box${editAsRecurring ? " on" : ""}`}
                            >
                              {editAsRecurring && "✓"}
                            </span>
                            <span>Recurring</span>
                          </button>
                          <button
                            type="submit"
                            class="sh-btn-add xp-add-btn"
                            disabled={!isEditValid}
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
                        {editAsRecurring && (
                          <RecurringScheduleBar
                            frequency={editEntryRecFreq}
                            month={editEntryRecMonth}
                            day={editEntryRecDay}
                            monthsShort={monthsShort}
                            onChangeFrequency={setEditEntryRecFreq}
                            onChangeMonth={setEditEntryRecMonth}
                            onChangeDay={setEditEntryRecDay}
                          />
                        )}
                      </form>
                    );
                  }

                  const isBulkSelected =
                    bulkMode && selectedEntryIds.includes(item.id);

                  return (
                    <div
                      key={item.id}
                      class={`xp-row${isBulkSelected ? " xp-row-sel" : ""}`}
                    >
                      {bulkMode && (
                        <button
                          type="button"
                          class="xp-row-chk-btn"
                          aria-label="Select entry"
                          aria-pressed={isBulkSelected}
                          onClick={() => toggleBulkSelectEntry(item.id)}
                        >
                          <span
                            class={`dd-chk-box${isBulkSelected ? " on" : ""}`}
                          >
                            {isBulkSelected && "✓"}
                          </span>
                        </button>
                      )}
                      <div
                        class="xp-row-main xp-row-clickable"
                        role="button"
                        tabIndex={0}
                        title={bulkMode ? "Click to select" : "Click to edit"}
                        onClick={() =>
                          bulkMode
                            ? toggleBulkSelectEntry(item.id)
                            : startEdit(item)
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (bulkMode) {
                              toggleBulkSelectEntry(item.id);
                            } else {
                              startEdit(item);
                            }
                          }
                        }}
                      >
                        <span class="xp-row-note">
                          {item.label ||
                            (isTransfer
                              ? bankBadge
                              : itemTags.map((t) => t.name).join(", ") ||
                                (item.kind === "income" ? "Earned" : "Spent"))}
                        </span>
                        {(itemTags.length > 0 || bankBadge) && (
                          <span class="xp-row-tags">
                            {bankBadge && (
                              <span class="xp-row-bank">{bankBadge}</span>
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
                          </span>
                        )}
                      </div>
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
