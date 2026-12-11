import { useEffect, useState } from "preact/hooks";
import { PALETTE } from "./palette";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type Settings,
  type ThemeName,
} from "./settings";
import { idbClear, idbGet, idbSet } from "./db";
import { parseDateKey, todayRef } from "./dates";
import { triggerFeedback } from "../ui/feedback";

export interface Tag {
  id: number;
  name: string;
  color: number;
}

export type EntryKind = "expense" | "income";

export interface Entry {
  id: string;
  kind: EntryKind;
  amount: number;
  label: string;
  tagId: number | null;
  date: string;
  createdAt: number;
}

export type SheetKind = "settings" | "tags" | null;
export type FilterMode = "all" | "tags" | "tag";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastData {
  id: number;
  message: string;
  action?: ToastAction;
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const LS_KEY = "xpns_data_v1";
const IDB_KEY_TAGS = "tags";
const IDB_KEY_ENTRIES = "entries";
const IDB_KEY_SETTINGS = "settings";

let tagsState: Tag[] = [];
let entriesState: Entry[] = [];
let settingsState: Settings = { ...DEFAULT_SETTINGS };
let yearState = todayRef().y;
let monthState = todayRef().m;
let selState = 0;
let filterModeState: FilterMode = "all";
let sheetState: SheetKind = null;
let toastState: ToastData | null = null;
let toastTimer: number | null = null;
let toastSeq = 0;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;

const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
}

function resolveTheme(theme: ThemeName): "light" | "dark" {
  if (theme === "light" || theme === "dark") return theme;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "dark";
}

export function applyTheme(theme: ThemeName): void {
  if (typeof document === "undefined") return;
  const resolved = resolveTheme(theme);
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]:not([media])',
  );
  if (meta) {
    meta.content = resolved === "dark" ? "#101014" : "#fafafa";
  }
}

function persistLocalFallback(): void {
  try {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({
        tags: tagsState,
        entries: entriesState,
        settings: settingsState,
      }),
    );
  } catch {}
}

function persistAll(): void {
  persistLocalFallback();
  void idbSet(IDB_KEY_TAGS, tagsState);
  void idbSet(IDB_KEY_ENTRIES, entriesState);
  void idbSet(IDB_KEY_SETTINGS, settingsState);
}

function normalizeTags(raw: unknown): Tag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: Tag[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<Tag>;
    const id = Number(obj.id);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    const name =
      typeof obj.name === "string" ? obj.name.trim().slice(0, 24) : "";
    if (!name) continue;
    const color =
      typeof obj.color === "number" && Number.isInteger(obj.color)
        ? ((obj.color % PALETTE.length) + PALETTE.length) % PALETTE.length
        : 0;
    seen.add(id);
    out.push({ id, name, color });
  }
  return out;
}

function normalizeEntries(raw: unknown, validTagIds: Set<number>): Entry[] {
  if (!Array.isArray(raw)) return [];
  const out: Entry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<Entry>;
    const kind: EntryKind = obj.kind === "income" ? "income" : "expense";
    const amount = Number(obj.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const date = typeof obj.date === "string" ? obj.date : "";
    if (!parseDateKey(date)) continue;
    const id =
      typeof obj.id === "string" && obj.id.length > 0
        ? obj.id
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const label =
      typeof obj.label === "string" ? obj.label.trim().slice(0, 120) : "";
    const tagId =
      typeof obj.tagId === "number" &&
      Number.isInteger(obj.tagId) &&
      validTagIds.has(obj.tagId)
        ? obj.tagId
        : null;
    const createdAt =
      typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now();
    out.push({
      id,
      kind,
      amount: Math.round(amount * 100) / 100,
      label,
      tagId,
      date,
      createdAt,
    });
  }
  return out;
}

export function showToast(
  message: string,
  action?: ToastAction,
  durationMs = 4500,
): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastSeq += 1;
  toastState = { id: toastSeq, message, action };
  notify();
  if (durationMs > 0) {
    const curId = toastSeq;
    toastTimer = window.setTimeout(() => {
      if (toastState?.id === curId) {
        toastState = null;
        notify();
      }
    }, durationMs);
  }
}

export function dismissToast(): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (toastState !== null) {
    toastState = null;
    notify();
  }
}

export async function initStore(): Promise<void> {
  if (initialized) return;
  initialized = true;

  let rawTags = await idbGet<unknown>(IDB_KEY_TAGS);
  let rawEntries = await idbGet<unknown>(IDB_KEY_ENTRIES);
  let rawSettings = await idbGet<unknown>(IDB_KEY_SETTINGS);

  if (!rawTags && !rawEntries && !rawSettings) {
    try {
      const lsRaw = localStorage.getItem(LS_KEY);
      if (lsRaw) {
        const parsed = JSON.parse(lsRaw) as {
          tags?: unknown;
          entries?: unknown;
          settings?: unknown;
        };
        rawTags = parsed.tags ?? null;
        rawEntries = parsed.entries ?? null;
        rawSettings = parsed.settings ?? null;
      }
    } catch {}
  }

  tagsState = normalizeTags(rawTags);
  const validTagIds = new Set(tagsState.map((t) => t.id));
  entriesState = normalizeEntries(rawEntries, validTagIds);
  settingsState = normalizeSettings(rawSettings as Partial<Settings> | null);

  applyTheme(settingsState.theme);

  if (typeof window !== "undefined") {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", () => {
      if (settingsState.theme === "system") {
        applyTheme("system");
      }
    });

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e as BeforeInstallPromptEvent;
      notify();
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      notify();
    });
  }

  persistAll();
  notify();
}

export const storeActions = {
  setYear(y: number): void {
    yearState = y;
    notify();
  },
  setMonth(m: number): void {
    monthState = Math.max(0, Math.min(11, m));
    notify();
  },
  prevMonth(): void {
    if (monthState === 0) {
      monthState = 11;
      yearState -= 1;
    } else {
      monthState -= 1;
    }
    notify();
  },
  nextMonth(): void {
    if (monthState === 11) {
      monthState = 0;
      yearState += 1;
    } else {
      monthState += 1;
    }
    notify();
  },
  jumpToday(): void {
    const t = todayRef();
    yearState = t.y;
    monthState = t.m;
    notify();
  },
  setSel(idx: number): void {
    if (tagsState.length === 0) {
      selState = 0;
      filterModeState = "all";
    } else {
      selState = Math.max(0, Math.min(tagsState.length - 1, idx));
      filterModeState = "tag";
    }
    notify();
  },
  toggleAll(): void {
    filterModeState = filterModeState === "all" ? "tags" : "all";
    notify();
  },
  setFilterMode(mode: FilterMode): void {
    if (mode === "tag" && tagsState.length === 0) {
      filterModeState = "tags";
    } else {
      filterModeState = mode;
    }
    notify();
  },
  setSheet(s: SheetKind): void {
    sheetState = s;
    notify();
  },
  setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void {
    settingsState = normalizeSettings({ ...settingsState, [k]: v });
    if (k === "theme") {
      applyTheme(settingsState.theme);
    }
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  addEntry(
    kind: EntryKind,
    amount: number,
    date: string,
    label: string,
    tagId: number | null,
  ): Entry | null {
    const rounded = Math.round(amount * 100) / 100;
    if (!Number.isFinite(rounded) || rounded <= 0) return null;
    if (!parseDateKey(date)) return null;

    const validTagId =
      tagId !== null && tagsState.some((t) => t.id === tagId) ? tagId : null;

    const item: Entry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      amount: rounded,
      label: label.trim().slice(0, 120),
      tagId: validTagId,
      date,
      createdAt: Date.now(),
    };
    entriesState = [item, ...entriesState];
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
    return item;
  },
  updateEntry(
    id: string,
    patch: Partial<Pick<Entry, "kind" | "amount" | "date" | "label" | "tagId">>,
  ): void {
    entriesState = entriesState.map((entry) => {
      if (entry.id !== id) return entry;
      const nextKind: EntryKind =
        patch.kind === "income" || patch.kind === "expense"
          ? patch.kind
          : entry.kind;
      const nextAmount =
        patch.amount !== undefined
          ? Math.round(patch.amount * 100) / 100
          : entry.amount;
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) return entry;
      const nextDate =
        patch.date && parseDateKey(patch.date) ? patch.date : entry.date;
      const nextLabel =
        patch.label !== undefined
          ? patch.label.trim().slice(0, 120)
          : entry.label;
      let nextTagId = entry.tagId;
      if (patch.tagId !== undefined) {
        nextTagId =
          patch.tagId !== null && tagsState.some((t) => t.id === patch.tagId)
            ? patch.tagId
            : null;
      }
      return {
        ...entry,
        kind: nextKind,
        amount: nextAmount,
        date: nextDate,
        label: nextLabel,
        tagId: nextTagId,
      };
    });
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  deleteEntry(id: string): void {
    const target = entriesState.find((e) => e.id === id);
    if (!target) return;
    entriesState = entriesState.filter((e) => e.id !== id);
    triggerFeedback(settingsState, "off");
    persistAll();
    notify();
    showToast("Entry deleted", {
      label: "Undo",
      onClick: () => {
        if (!entriesState.some((e) => e.id === target.id)) {
          entriesState = [target, ...entriesState];
          persistAll();
          notify();
        }
      },
    });
  },
  createTag(name: string, color: number): void {
    const trimmed = name.trim().slice(0, 24);
    if (!trimmed) return;
    const maxId = tagsState.reduce((m, t) => Math.max(m, t.id), 0);
    const tag: Tag = {
      id: maxId + 1,
      name: trimmed,
      color: ((color % PALETTE.length) + PALETTE.length) % PALETTE.length,
    };
    tagsState = [...tagsState, tag];
    selState = tagsState.length - 1;
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  updateTag(id: number, patch: { name?: string; color?: number }): void {
    tagsState = tagsState.map((tag) => {
      if (tag.id !== id) return tag;
      const nextName =
        patch.name !== undefined
          ? patch.name.trim().slice(0, 24) || tag.name
          : tag.name;
      const nextColor =
        patch.color !== undefined
          ? ((patch.color % PALETTE.length) + PALETTE.length) % PALETTE.length
          : tag.color;
      return { id: tag.id, name: nextName, color: nextColor };
    });
    persistAll();
    notify();
  },
  deleteTag(id: number): void {
    const idx = tagsState.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const removed = tagsState[idx];
    const prevEntries = entriesState;

    tagsState = tagsState.filter((t) => t.id !== id);
    entriesState = entriesState.map((e) =>
      e.tagId === id ? { ...e, tagId: null } : e,
    );

    if (tagsState.length === 0) {
      selState = 0;
      if (filterModeState === "tag") filterModeState = "tags";
    } else if (selState >= tagsState.length) {
      selState = Math.max(0, tagsState.length - 1);
    }

    triggerFeedback(settingsState, "off");
    persistAll();
    notify();

    showToast(`Deleted tag "${removed.name}"`, {
      label: "Undo",
      onClick: () => {
        const restored = [...tagsState];
        restored.splice(Math.min(idx, restored.length), 0, removed);
        tagsState = restored;
        entriesState = prevEntries;
        persistAll();
        notify();
      },
    });
  },
  reorderTag(from: number, to: number): void {
    if (
      from < 0 ||
      to < 0 ||
      from >= tagsState.length ||
      to >= tagsState.length ||
      from === to
    ) {
      return;
    }
    const activeId = tagsState[selState]?.id;
    const next = [...tagsState];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    tagsState = next;
    if (activeId !== undefined) {
      const nextIdx = tagsState.findIndex((t) => t.id === activeId);
      if (nextIdx >= 0) selState = nextIdx;
    }
    persistAll();
    notify();
  },
  exportJson(): string {
    return JSON.stringify(
      {
        app: "xpns",
        version: 1,
        exportedAt: new Date().toISOString(),
        tags: tagsState,
        entries: entriesState,
        settings: settingsState,
      },
      null,
      2,
    );
  },
  exportCsv(): string {
    const tagMap = new Map(tagsState.map((t) => [t.id, t.name]));
    const rows = ["date,type,tag,amount,label"];
    const sorted = [...entriesState].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    for (const e of sorted) {
      const tagName =
        e.tagId !== null ? (tagMap.get(e.tagId) ?? "").replace(/"/g, '""') : "";
      const label = e.label.replace(/"/g, '""');
      rows.push(
        `${e.date},${e.kind},"${tagName}",${e.amount.toFixed(2)},"${label}"`,
      );
    }
    return rows.join("\n");
  },
  importJson(rawText: string): boolean {
    try {
      const parsed = JSON.parse(rawText) as {
        tags?: unknown;
        entries?: unknown;
        settings?: unknown;
      };
      if (!parsed || typeof parsed !== "object") return false;
      const tags = normalizeTags(parsed.tags);
      const validIds = new Set(tags.map((t) => t.id));
      const entries = normalizeEntries(parsed.entries, validIds);
      const sets = parsed.settings
        ? normalizeSettings(parsed.settings as Partial<Settings>)
        : settingsState;
      tagsState = tags;
      entriesState = entries;
      settingsState = sets;
      selState = 0;
      filterModeState = "all";
      applyTheme(settingsState.theme);
      persistAll();
      notify();
      showToast(`Imported ${entries.length} entries`);
      return true;
    } catch {
      showToast("Invalid JSON file");
      return false;
    }
  },
  async deleteAllData(): Promise<void> {
    tagsState = [];
    entriesState = [];
    settingsState = { ...DEFAULT_SETTINGS };
    selState = 0;
    filterModeState = "all";
    sheetState = null;
    applyTheme(settingsState.theme);
    try {
      localStorage.removeItem(LS_KEY);
    } catch {}
    await idbClear();
    persistAll();
    notify();
    showToast("All data deleted");
  },
  async installApp(): Promise<void> {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    notify();
  },
};

export function useStore() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onUpdate = () => setTick((t) => t + 1);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return {
    tags: tagsState,
    entries: entriesState,
    settings: settingsState,
    year: yearState,
    month: monthState,
    sel: selState,
    filterMode: filterModeState,
    sheet: sheetState,
    toast: toastState,
    canInstall: deferredPrompt !== null,
    ...storeActions,
    dismissToast,
  };
}
