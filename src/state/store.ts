import { useEffect, useState } from "preact/hooks";
import { PALETTE } from "./palette";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type Settings,
  type ThemeName,
} from "./settings";
import { idbClear, idbGet, idbSet } from "./db";
import { daysInMonth, parseDateKey, toDateKey, todayRef } from "./dates";
import { triggerFeedback } from "../ui/feedback";
import {
  createSyncConfig,
  decryptPayload,
  encryptPayload,
  fetchRemoteSnapshot,
  loadSyncConfig,
  openSyncSocket,
  pairFromCode,
  putRemoteSnapshot,
  saveSyncConfig,
  type SyncConfig,
  type SyncStatus,
} from "./sync";

export interface Tag {
  id: number;
  name: string;
  color: number;
}

export type EntryKind = "expense" | "income" | "transfer";

export interface Entry {
  id: string;
  kind: EntryKind;
  amount: number;
  label: string;
  tagIds: number[];
  bankId: string | null;
  toBankId: string | null;
  date: string;
  createdAt: number;
  recurringId?: string;
}

export interface Template {
  id: string;
  kind: EntryKind;
  amount: number;
  label: string;
  tagIds: number[];
  bankId: string | null;
  toBankId: string | null;
}

export type RecurringFrequency = "monthly" | "quarterly" | "yearly";

export interface RecurringRule {
  id: string;
  frequency: RecurringFrequency;
  month: number;
  day: number;
  kind: EntryKind;
  amount: number;
  label: string;
  tagIds: number[];
  bankId: string | null;
  toBankId: string | null;
  lastAppliedDate: string;
  skippedPeriods?: string[];
}

export interface BankAccount {
  id: string;
  name: string;
  balance: number;
  checkpointDate: string;
  checkpointAt: number;
}

function currentDayKey(): string {
  const t = todayRef();
  return toDateKey(t.y, t.m, t.d);
}

export function getBankCurrentBalance(
  bank: BankAccount,
  entries: Entry[],
): number {
  let delta = 0;
  for (const e of entries) {
    const afterCheckpoint =
      e.date > bank.checkpointDate ||
      (e.date === bank.checkpointDate && e.createdAt > bank.checkpointAt);
    if (!afterCheckpoint) continue;

    if (e.kind === "transfer") {
      if (e.bankId === bank.id) delta -= e.amount;
      if (e.toBankId === bank.id) delta += e.amount;
    } else if (e.bankId === bank.id) {
      delta += e.kind === "income" ? e.amount : -e.amount;
    }
  }
  return Math.round((bank.balance + delta) * 100) / 100;
}

export interface BulkEntryPatch {
  kind?: EntryKind;
  date?: string;
  tagIds?: number[];
  bankId?: string | null;
}

export type SheetKind =
  | "settings"
  | "tags"
  | "banks"
  | "stats"
  | "search"
  | null;
export type FilterMode = "all" | "tags";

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
const IDB_KEY_TEMPLATES = "templates";
const IDB_KEY_RECURRING = "recurring";
const IDB_KEY_BANKS = "banks";
const IDB_KEY_BANKS_SEEDED = "banks_seeded";
const IDB_KEY_SETTINGS = "settings";
const IDB_KEY_UPDATED_AT = "updated_at";

interface SyncPayload {
  v: 1;
  tags: Tag[];
  entries: Entry[];
  templates: Template[];
  recurring: RecurringRule[];
  banks: BankAccount[];
  banksSeeded: boolean;
  settings: Settings;
  updatedAt: number;
}

let tagsState: Tag[] = [];
let entriesState: Entry[] = [];
let templatesState: Template[] = [];
let recurringState: RecurringRule[] = [];
let banksState: BankAccount[] = [];
let banksSeededState = false;
let settingsState: Settings = { ...DEFAULT_SETTINGS };
let dataUpdatedAtState = 0;
let syncConfigState: SyncConfig | null = null;
let syncStatusState: SyncStatus = "off";
let syncErrorState: string | null = null;
let syncSocket: WebSocket | null = null;
let syncPushTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight = false;
let syncDirtyState = false;
let syncQueuedState = false;
let yearState = todayRef().y;
let monthState = todayRef().m;
let selectedTagIdsState: number[] = [];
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
        templates: templatesState,
        recurring: recurringState,
        banks: banksState,
        banksSeeded: banksSeededState,
        settings: settingsState,
      }),
    );
  } catch {}
}

function writeLocalStorageOnly(): void {
  persistLocalFallback();
  void idbSet(IDB_KEY_TAGS, tagsState);
  void idbSet(IDB_KEY_ENTRIES, entriesState);
  void idbSet(IDB_KEY_TEMPLATES, templatesState);
  void idbSet(IDB_KEY_RECURRING, recurringState);
  void idbSet(IDB_KEY_BANKS, banksState);
  void idbSet(IDB_KEY_BANKS_SEEDED, banksSeededState);
  void idbSet(IDB_KEY_SETTINGS, settingsState);
  void idbSet(IDB_KEY_UPDATED_AT, dataUpdatedAtState);
}

function persistAll(): void {
  dataUpdatedAtState = Date.now();
  syncDirtyState = true;
  writeLocalStorageOnly();
  scheduleSyncPush();
}

function applyRemotePayload(remote: SyncPayload): void {
  tagsState = normalizeTags(remote.tags);
  banksState = normalizeBanks(remote.banks);
  banksSeededState = Boolean(remote.banksSeeded);
  if (banksState.length === 0 && !banksSeededState) {
    banksState = [createCashBank()];
    banksSeededState = true;
  }
  const validTagIds = new Set(tagsState.map((t) => t.id));
  const validBankIds = new Set(banksState.map((b) => b.id));
  entriesState = normalizeEntries(remote.entries, validTagIds, validBankIds);
  templatesState = normalizeTemplates(
    remote.templates,
    validTagIds,
    validBankIds,
  );
  recurringState = normalizeRecurring(
    remote.recurring,
    validTagIds,
    validBankIds,
  );
  settingsState = normalizeSettings(remote.settings);
  if (
    settingsState.defaultBankId !== null &&
    !validBankIds.has(settingsState.defaultBankId)
  ) {
    settingsState = { ...settingsState, defaultBankId: null };
  }
  dataUpdatedAtState =
    typeof remote.updatedAt === "number" && Number.isFinite(remote.updatedAt)
      ? remote.updatedAt
      : Date.now();
  applyTheme(settingsState.theme);
  syncDirtyState = false;
  writeLocalStorageOnly();
}

function closeSyncSocket(): void {
  if (syncSocket) {
    try {
      syncSocket.close();
    } catch {}
    syncSocket = null;
  }
}

function connectSyncSocket(): void {
  closeSyncSocket();
  if (!syncConfigState) return;
  syncSocket = openSyncSocket(syncConfigState, (remoteVersion) => {
    if (syncConfigState && remoteVersion > syncConfigState.version) {
      void syncNow();
    }
  });
}

function ensureSyncSocket(): void {
  if (!syncConfigState) return;
  if (
    syncSocket &&
    (syncSocket.readyState === WebSocket.OPEN ||
      syncSocket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }
  connectSyncSocket();
}

function buildSyncPayload(): SyncPayload {
  return {
    v: 1,
    tags: tagsState,
    entries: entriesState,
    templates: templatesState,
    recurring: recurringState,
    banks: banksState,
    banksSeeded: banksSeededState,
    settings: settingsState,
    updatedAt: dataUpdatedAtState,
  };
}

function scheduleSyncPush(): void {
  if (!syncConfigState) return;
  if (syncPushTimer !== null) clearTimeout(syncPushTimer);
  syncPushTimer = setTimeout(() => {
    syncPushTimer = null;
    void pushSync();
  }, 1200);
}

async function pushSync(): Promise<void> {
  if (!syncConfigState || syncInFlight) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    syncStatusState = "offline";
    notify();
    return;
  }
  syncInFlight = true;
  syncStatusState = "syncing";
  syncErrorState = null;
  notify();

  try {
    const cfg = syncConfigState;
    const { ciphertext, iv } = await encryptPayload(cfg, buildSyncPayload());
    const res = await putRemoteSnapshot(cfg, cfg.version, ciphertext, iv);

    if (res.ok) {
      syncDirtyState = false;
      syncConfigState = {
        ...cfg,
        version: res.version,
        lastSyncedAt: res.updatedAt,
      };
      saveSyncConfig(syncConfigState);
      syncStatusState = "synced";
    } else if (res.conflict.ciphertext && res.conflict.iv) {
      const remote = await decryptPayload<SyncPayload>(
        cfg,
        res.conflict.ciphertext,
        res.conflict.iv,
      );
      if ((remote.updatedAt ?? 0) >= dataUpdatedAtState) {
        applyRemotePayload(remote);
        syncConfigState = {
          ...cfg,
          version: res.conflict.version,
          lastSyncedAt: res.conflict.updatedAt ?? Date.now(),
        };
        saveSyncConfig(syncConfigState);
        syncStatusState = "synced";
      } else {
        const enc = await encryptPayload(cfg, buildSyncPayload());
        const retry = await putRemoteSnapshot(
          cfg,
          res.conflict.version,
          enc.ciphertext,
          enc.iv,
        );
        if (retry.ok) {
          syncDirtyState = false;
          syncConfigState = {
            ...cfg,
            version: retry.version,
            lastSyncedAt: retry.updatedAt,
          };
          saveSyncConfig(syncConfigState);
          syncStatusState = "synced";
        } else {
          syncStatusState = "error";
          syncErrorState = "Conflict — try Sync now";
        }
      }
    }
  } catch (err) {
    syncStatusState =
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "error";
    syncErrorState = err instanceof Error ? err.message : "Sync failed";
  } finally {
    syncInFlight = false;
    notify();
    if (syncQueuedState) {
      syncQueuedState = false;
      void syncNow();
    }
  }
}

export async function syncNow(): Promise<void> {
  if (!syncConfigState) return;
  if (syncInFlight) {
    syncQueuedState = true;
    return;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    syncStatusState = "offline";
    notify();
    return;
  }
  syncInFlight = true;
  syncStatusState = "syncing";
  syncErrorState = null;
  notify();

  try {
    const cfg = syncConfigState;
    const remote = await fetchRemoteSnapshot(cfg);
    if (remote.ciphertext && remote.iv) {
      const decrypted = await decryptPayload<SyncPayload>(
        cfg,
        remote.ciphertext,
        remote.iv,
      );
      const shouldPull =
        (!syncDirtyState && remote.version >= cfg.version) ||
        (decrypted.updatedAt ?? 0) >= dataUpdatedAtState;
      if (shouldPull) {
        if (remote.version > cfg.version || !syncDirtyState) {
          applyRemotePayload(decrypted);
        }
        syncDirtyState = false;
        syncConfigState = {
          ...cfg,
          version: remote.version,
          lastSyncedAt: remote.updatedAt ?? Date.now(),
        };
        saveSyncConfig(syncConfigState);
        syncStatusState = "synced";
        return;
      }
    }

    if (!syncDirtyState && remote.ciphertext && remote.iv) {
      syncStatusState = "synced";
      return;
    }

    const { ciphertext, iv } = await encryptPayload(cfg, buildSyncPayload());
    const put = await putRemoteSnapshot(cfg, remote.version, ciphertext, iv);
    if (put.ok) {
      syncDirtyState = false;
      syncConfigState = {
        ...cfg,
        version: put.version,
        lastSyncedAt: put.updatedAt,
      };
      saveSyncConfig(syncConfigState);
      syncStatusState = "synced";
    } else {
      syncStatusState = "error";
      syncErrorState = "Conflict — try again";
    }
  } catch (err) {
    syncStatusState =
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "error";
    syncErrorState = err instanceof Error ? err.message : "Sync failed";
  } finally {
    syncInFlight = false;
    notify();
    if (syncQueuedState) {
      syncQueuedState = false;
      void syncNow();
    }
  }
}

export async function setupSync(
  serverUrl: string,
  passphrase: string,
): Promise<SyncConfig> {
  const cfg = await createSyncConfig(serverUrl, passphrase);
  syncConfigState = cfg;
  saveSyncConfig(cfg);
  syncStatusState = "idle";
  syncErrorState = null;
  notify();
  await syncNow();
  connectSyncSocket();
  showToast("Sync enabled");
  return cfg;
}

export async function pairSync(
  pairingCode: string,
  passphrase: string,
): Promise<void> {
  const cfg = await pairFromCode(pairingCode, passphrase);
  syncConfigState = cfg;
  saveSyncConfig(cfg);
  dataUpdatedAtState = 0;
  syncStatusState = "idle";
  syncErrorState = null;
  notify();
  await syncNow();
  connectSyncSocket();
  showToast("Device paired & synced");
}

export function disconnectSync(): void {
  if (syncPushTimer !== null) {
    clearTimeout(syncPushTimer);
    syncPushTimer = null;
  }
  closeSyncSocket();
  syncConfigState = null;
  syncStatusState = "off";
  syncErrorState = null;
  saveSyncConfig(null);
  notify();
  showToast("Sync disconnected");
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

function createCashBank(): BankAccount {
  return {
    id: "cash",
    name: "Cash",
    balance: 0,
    checkpointDate: currentDayKey(),
    checkpointAt: Date.now(),
  };
}

function normalizeBanks(raw: unknown): BankAccount[] {
  if (!Array.isArray(raw)) return [];
  const fallbackDate = currentDayKey();
  const out: BankAccount[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<BankAccount>;
    const name =
      typeof obj.name === "string" ? obj.name.trim().slice(0, 40) : "";
    if (!name) continue;
    const balance = Number(obj.balance);
    if (!Number.isFinite(balance)) continue;
    const id =
      typeof obj.id === "string" && obj.id.length > 0
        ? obj.id
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const checkpointDate =
      typeof obj.checkpointDate === "string" && parseDateKey(obj.checkpointDate)
        ? obj.checkpointDate
        : fallbackDate;
    const checkpointAt =
      typeof obj.checkpointAt === "number" && Number.isFinite(obj.checkpointAt)
        ? obj.checkpointAt
        : Date.now();
    out.push({
      id,
      name,
      balance: Math.round(balance * 100) / 100,
      checkpointDate,
      checkpointAt,
    });
  }
  return out;
}

function normalizeTagIds(
  rawTagIds: unknown,
  legacyTagId: unknown,
  validTagIds: Set<number>,
): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  if (Array.isArray(rawTagIds)) {
    for (const rawId of rawTagIds) {
      const id = Number(rawId);
      if (Number.isInteger(id) && validTagIds.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }
  if (
    typeof legacyTagId === "number" &&
    Number.isInteger(legacyTagId) &&
    validTagIds.has(legacyTagId)
  ) {
    return [legacyTagId];
  }
  return [];
}

function normalizeEntries(
  raw: unknown,
  validTagIds: Set<number>,
  validBankIds: Set<string>,
): Entry[] {
  if (!Array.isArray(raw)) return [];
  const out: Entry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<Entry> & { tagId?: unknown };
    const kind: EntryKind =
      obj.kind === "income" || obj.kind === "transfer" ? obj.kind : "expense";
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
    const tagIds = normalizeTagIds(obj.tagIds, obj.tagId, validTagIds);
    const bankId =
      typeof obj.bankId === "string" && validBankIds.has(obj.bankId)
        ? obj.bankId
        : null;
    const toBankId =
      kind === "transfer" &&
      typeof obj.toBankId === "string" &&
      validBankIds.has(obj.toBankId) &&
      obj.toBankId !== bankId
        ? obj.toBankId
        : null;
    const createdAt =
      typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now();
    const recurringId =
      typeof obj.recurringId === "string" && obj.recurringId.length > 0
        ? obj.recurringId
        : undefined;
    out.push({
      id,
      kind,
      amount: Math.round(amount * 100) / 100,
      label,
      tagIds,
      bankId,
      toBankId,
      date,
      createdAt,
      ...(recurringId ? { recurringId } : {}),
    });
  }
  return out;
}

function normalizeTemplates(
  raw: unknown,
  validTagIds: Set<number>,
  validBankIds: Set<string>,
): Template[] {
  if (!Array.isArray(raw)) return [];
  const out: Template[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<Template>;
    const kind: EntryKind =
      obj.kind === "income" || obj.kind === "transfer" ? obj.kind : "expense";
    const amount = Number(obj.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const id =
      typeof obj.id === "string" && obj.id.length > 0
        ? obj.id
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const label =
      typeof obj.label === "string" ? obj.label.trim().slice(0, 120) : "";
    const tagIds = normalizeTagIds(obj.tagIds, null, validTagIds);
    const bankId =
      typeof obj.bankId === "string" && validBankIds.has(obj.bankId)
        ? obj.bankId
        : null;
    const toBankId =
      kind === "transfer" &&
      typeof obj.toBankId === "string" &&
      validBankIds.has(obj.toBankId) &&
      obj.toBankId !== bankId
        ? obj.toBankId
        : null;
    out.push({
      id,
      kind,
      amount: Math.round(amount * 100) / 100,
      label,
      tagIds,
      bankId,
      toBankId,
    });
  }
  return out;
}

function normalizeRecurring(
  raw: unknown,
  validTagIds: Set<number>,
  validBankIds: Set<string>,
): RecurringRule[] {
  if (!Array.isArray(raw)) return [];
  const fallbackDate = currentDayKey();
  const out: RecurringRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<RecurringRule>;
    const frequency: RecurringFrequency =
      obj.frequency === "quarterly" || obj.frequency === "yearly"
        ? obj.frequency
        : "monthly";
    const month =
      typeof obj.month === "number" &&
      Number.isInteger(obj.month) &&
      obj.month >= 0 &&
      obj.month <= 11
        ? obj.month
        : todayRef().m;
    const day =
      typeof obj.day === "number" &&
      Number.isInteger(obj.day) &&
      obj.day >= 1 &&
      obj.day <= 31
        ? obj.day
        : todayRef().d;
    const kind: EntryKind =
      obj.kind === "income" || obj.kind === "transfer" ? obj.kind : "expense";
    const amount = Number(obj.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const id =
      typeof obj.id === "string" && obj.id.length > 0
        ? obj.id
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const label =
      typeof obj.label === "string" ? obj.label.trim().slice(0, 120) : "";
    const tagIds = normalizeTagIds(obj.tagIds, null, validTagIds);
    const bankId =
      typeof obj.bankId === "string" && validBankIds.has(obj.bankId)
        ? obj.bankId
        : null;
    const toBankId =
      kind === "transfer" &&
      typeof obj.toBankId === "string" &&
      validBankIds.has(obj.toBankId) &&
      obj.toBankId !== bankId
        ? obj.toBankId
        : null;
    const lastAppliedDate =
      typeof obj.lastAppliedDate === "string" &&
      parseDateKey(obj.lastAppliedDate)
        ? obj.lastAppliedDate
        : fallbackDate;
    const skippedPeriods = Array.isArray(obj.skippedPeriods)
      ? Array.from(
          new Set(
            obj.skippedPeriods.filter(
              (p): p is string => typeof p === "string" && p.length > 0,
            ),
          ),
        )
      : undefined;
    out.push({
      id,
      frequency,
      month,
      day,
      kind,
      amount: Math.round(amount * 100) / 100,
      label,
      tagIds,
      bankId,
      toBankId,
      lastAppliedDate,
      ...(skippedPeriods && skippedPeriods.length > 0
        ? { skippedPeriods }
        : {}),
    });
  }
  return out;
}

function isRuleDueInMonth(rule: RecurringRule, month: number): boolean {
  if (rule.frequency === "monthly") return true;
  if (rule.frequency === "quarterly") {
    return (((month - rule.month) % 3) + 3) % 3 === 0;
  }
  return month === rule.month;
}

function recurringPeriodKey(
  rule: RecurringRule,
  year: number,
  month: number,
): string {
  if (rule.frequency === "monthly") return `M:${year}-${month}`;
  if (rule.frequency === "quarterly") {
    return `Q:${Math.floor((year * 12 + month - rule.month) / 3)}`;
  }
  return `Y:${year}`;
}

function hasEntryForRecurringPeriod(
  entries: Entry[],
  rule: RecurringRule,
  year: number,
  month: number,
): boolean {
  const targetPeriod = recurringPeriodKey(rule, year, month);
  const toBank = rule.kind === "transfer" ? rule.toBankId : null;
  const ruleLabel = rule.label.trim().toLowerCase();
  for (const e of entries) {
    const parsed = parseDateKey(e.date);
    if (!parsed) continue;
    if (recurringPeriodKey(rule, parsed.y, parsed.m) !== targetPeriod) continue;
    if (e.recurringId === rule.id) return true;
    if (e.kind !== rule.kind) continue;
    if (ruleLabel.length > 0) {
      if (e.label.trim().toLowerCase() === ruleLabel) {
        return true;
      }
    } else if (
      e.amount === rule.amount &&
      e.bankId === rule.bankId &&
      e.toBankId === toBank
    ) {
      return true;
    }
  }
  return false;
}

export function getPendingRecurringForMonth(
  recurring: RecurringRule[],
  entries: Entry[],
  year: number,
  month: number,
): { rule: RecurringRule; date: string }[] {
  const maxDay = daysInMonth(year, month);
  const out: { rule: RecurringRule; date: string }[] = [];
  for (const rule of recurring) {
    if (!isRuleDueInMonth(rule, month)) continue;
    const period = recurringPeriodKey(rule, year, month);
    if (rule.skippedPeriods?.includes(period)) continue;
    if (hasEntryForRecurringPeriod(entries, rule, year, month)) continue;
    const occDate = toDateKey(year, month, Math.min(rule.day, maxDay));
    out.push({ rule, date: occDate });
  }
  return out;
}

function nextOccurrenceDate(rule: RecurringRule): string {
  const parsed = parseDateKey(rule.lastAppliedDate) ?? todayRef();
  if (rule.frequency === "monthly") {
    const rawMonth = parsed.m + 1;
    const nextY = parsed.y + Math.floor(rawMonth / 12);
    const nextM = rawMonth % 12;
    return toDateKey(
      nextY,
      nextM,
      Math.min(rule.day, daysInMonth(nextY, nextM)),
    );
  }
  if (rule.frequency === "quarterly") {
    for (let offset = 0; offset <= 4; offset++) {
      const totalM = parsed.y * 12 + parsed.m + offset;
      const candY = Math.floor(totalM / 12);
      const candM = totalM % 12;
      if ((((candM - rule.month) % 3) + 3) % 3 !== 0) continue;
      const candDate = toDateKey(
        candY,
        candM,
        Math.min(rule.day, daysInMonth(candY, candM)),
      );
      if (candDate > rule.lastAppliedDate) return candDate;
    }
  }
  const sameYearDate = toDateKey(
    parsed.y,
    rule.month,
    Math.min(rule.day, daysInMonth(parsed.y, rule.month)),
  );
  if (sameYearDate > rule.lastAppliedDate) return sameYearDate;
  const nextY = parsed.y + 1;
  return toDateKey(
    nextY,
    rule.month,
    Math.min(rule.day, daysInMonth(nextY, rule.month)),
  );
}

function applyDueRecurring(): number {
  const todayKey = currentDayKey();
  let addedCount = 0;
  const newEntries: Entry[] = [];

  recurringState = recurringState.map((rule) => {
    let curRule = rule;
    let guard = 0;
    while (guard < 60) {
      const nextDate = nextOccurrenceDate(curRule);
      if (nextDate > todayKey) break;
      guard += 1;
      const parsedNext = parseDateKey(nextDate);
      if (
        parsedNext &&
        !hasEntryForRecurringPeriod(
          [...newEntries, ...entriesState],
          curRule,
          parsedNext.y,
          parsedNext.m,
        )
      ) {
        addedCount += 1;
        newEntries.push({
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}-${addedCount}`,
          kind: curRule.kind,
          amount: curRule.amount,
          label: curRule.label,
          tagIds: [...curRule.tagIds],
          bankId: curRule.bankId,
          toBankId: curRule.kind === "transfer" ? curRule.toBankId : null,
          date: nextDate,
          createdAt: Date.now() + addedCount,
          recurringId: curRule.id,
        });
      }
      curRule = { ...curRule, lastAppliedDate: nextDate };
    }
    return curRule;
  });

  if (newEntries.length > 0) {
    entriesState = [...newEntries, ...entriesState];
  }
  return addedCount;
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
  let rawTemplates = await idbGet<unknown>(IDB_KEY_TEMPLATES);
  let rawRecurring = await idbGet<unknown>(IDB_KEY_RECURRING);
  let rawBanks = await idbGet<unknown>(IDB_KEY_BANKS);
  let rawBanksSeeded = await idbGet<boolean>(IDB_KEY_BANKS_SEEDED);
  let rawSettings = await idbGet<unknown>(IDB_KEY_SETTINGS);
  const rawUpdatedAt = await idbGet<number>(IDB_KEY_UPDATED_AT);
  if (typeof rawUpdatedAt === "number" && Number.isFinite(rawUpdatedAt)) {
    dataUpdatedAtState = rawUpdatedAt;
  }

  if (
    !rawTags &&
    !rawEntries &&
    !rawTemplates &&
    !rawRecurring &&
    !rawBanks &&
    !rawSettings
  ) {
    try {
      const lsRaw = localStorage.getItem(LS_KEY);
      if (lsRaw) {
        const parsed = JSON.parse(lsRaw) as {
          tags?: unknown;
          entries?: unknown;
          templates?: unknown;
          recurring?: unknown;
          banks?: unknown;
          banksSeeded?: boolean;
          settings?: unknown;
        };
        rawTags = parsed.tags ?? null;
        rawEntries = parsed.entries ?? null;
        rawTemplates = parsed.templates ?? null;
        rawRecurring = parsed.recurring ?? null;
        rawBanks = parsed.banks ?? null;
        rawBanksSeeded = parsed.banksSeeded ?? null;
        rawSettings = parsed.settings ?? null;
      }
    } catch {}
  }

  tagsState = normalizeTags(rawTags);
  banksState = normalizeBanks(rawBanks);
  if (!rawBanksSeeded) {
    if (!banksState.some((b) => b.name.toLowerCase() === "cash")) {
      banksState = [createCashBank(), ...banksState];
    }
    banksSeededState = true;
  } else {
    banksSeededState = true;
  }
  const validTagIds = new Set(tagsState.map((t) => t.id));
  const validBankIds = new Set(banksState.map((b) => b.id));
  entriesState = normalizeEntries(rawEntries, validTagIds, validBankIds);
  templatesState = normalizeTemplates(rawTemplates, validTagIds, validBankIds);
  recurringState = normalizeRecurring(rawRecurring, validTagIds, validBankIds);
  const autoAdded = applyDueRecurring();
  settingsState = normalizeSettings(rawSettings as Partial<Settings> | null);
  if (
    settingsState.defaultBankId !== null &&
    !validBankIds.has(settingsState.defaultBankId)
  ) {
    settingsState = { ...settingsState, defaultBankId: null };
  }

  applyTheme(settingsState.theme);

  syncConfigState = loadSyncConfig();
  if (syncConfigState) {
    syncStatusState = "idle";
    connectSyncSocket();
    void syncNow();
  }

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

    const onWake = () => {
      if (!syncConfigState) return;
      ensureSyncSocket();
      void syncNow();
    };
    window.addEventListener("online", onWake);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") onWake();
    });
  }

  if (autoAdded > 0) {
    persistAll();
  } else {
    writeLocalStorageOnly();
  }
  notify();
  if (autoAdded > 0) {
    showToast(
      `Added ${autoAdded} recurring ${autoAdded === 1 ? "entry" : "entries"}`,
    );
  }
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
  toggleTagFilter(id: number): void {
    if (!tagsState.some((t) => t.id === id)) return;
    if (filterModeState === "all") {
      selectedTagIdsState = [id];
      filterModeState = "tags";
    } else if (selectedTagIdsState.includes(id)) {
      selectedTagIdsState = selectedTagIdsState.filter((tid) => tid !== id);
    } else {
      selectedTagIdsState = [...selectedTagIdsState, id];
    }
    notify();
  },
  selectLegendTag(id: number): void {
    if (!tagsState.some((t) => t.id === id)) return;
    if (
      filterModeState === "tags" &&
      selectedTagIdsState.length === 1 &&
      selectedTagIdsState[0] === id
    ) {
      selectedTagIdsState = [];
    } else {
      selectedTagIdsState = [id];
      filterModeState = "tags";
    }
    notify();
  },
  selectAllTags(): void {
    selectedTagIdsState = [];
    filterModeState = "tags";
    notify();
  },
  toggleAll(): void {
    filterModeState = filterModeState === "all" ? "tags" : "all";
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
    tagIds: number[],
    bankId: string | null = null,
    toBankId: string | null = null,
    recurringId?: string,
  ): Entry | null {
    const rounded = Math.round(amount * 100) / 100;
    if (!Number.isFinite(rounded) || rounded <= 0) return null;
    if (!parseDateKey(date)) return null;

    const validSet = new Set(tagsState.map((t) => t.id));
    const cleanTagIds = Array.from(
      new Set(tagIds.filter((id) => validSet.has(id))),
    );
    const validBankId =
      bankId !== null && banksState.some((b) => b.id === bankId)
        ? bankId
        : null;
    const validToBankId =
      kind === "transfer" &&
      toBankId !== null &&
      toBankId !== validBankId &&
      banksState.some((b) => b.id === toBankId)
        ? toBankId
        : null;

    const item: Entry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      amount: rounded,
      label: label.trim().slice(0, 120),
      tagIds: cleanTagIds,
      bankId: validBankId,
      toBankId: validToBankId,
      date,
      createdAt: Date.now(),
      ...(recurringId ? { recurringId } : {}),
    };
    entriesState = [item, ...entriesState];
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
    return item;
  },
  updateEntry(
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
  ): void {
    const validSet = new Set(tagsState.map((t) => t.id));
    const validBanks = new Set(banksState.map((b) => b.id));
    entriesState = entriesState.map((entry) => {
      if (entry.id !== id) return entry;
      const nextKind: EntryKind =
        patch.kind === "income" ||
        patch.kind === "expense" ||
        patch.kind === "transfer"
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
      const nextTagIds =
        patch.tagIds !== undefined
          ? Array.from(new Set(patch.tagIds.filter((tid) => validSet.has(tid))))
          : entry.tagIds;
      const nextBankId =
        patch.bankId !== undefined
          ? patch.bankId !== null && validBanks.has(patch.bankId)
            ? patch.bankId
            : null
          : entry.bankId;
      const rawToBankId =
        patch.toBankId !== undefined ? patch.toBankId : entry.toBankId;
      const nextToBankId =
        nextKind === "transfer" &&
        rawToBankId !== null &&
        rawToBankId !== nextBankId &&
        validBanks.has(rawToBankId)
          ? rawToBankId
          : null;
      const nextRecurringId =
        patch.recurringId !== undefined ? patch.recurringId : entry.recurringId;
      return {
        ...entry,
        kind: nextKind,
        amount: nextAmount,
        date: nextDate,
        label: nextLabel,
        tagIds: nextTagIds,
        bankId: nextBankId,
        toBankId: nextToBankId,
        ...(nextRecurringId ? { recurringId: nextRecurringId } : {}),
      };
    });
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  mergeEntriesAsTransfer(
    ids: [string, string],
    data: {
      amount: number;
      date: string;
      label: string;
      bankId: string | null;
      toBankId: string | null;
      tagIds: number[];
    },
  ): void {
    const [idA, idB] = ids;
    const entryA = entriesState.find((e) => e.id === idA);
    const entryB = entriesState.find((e) => e.id === idB);
    if (!entryA || !entryB || idA === idB) return;

    const rounded = Math.round(data.amount * 100) / 100;
    if (!Number.isFinite(rounded) || rounded <= 0) return;
    if (!parseDateKey(data.date)) return;

    const validTags = new Set(tagsState.map((t) => t.id));
    const validBanks = new Set(banksState.map((b) => b.id));
    const cleanTagIds = Array.from(
      new Set(data.tagIds.filter((tid) => validTags.has(tid))),
    );
    const fromBank =
      data.bankId !== null && validBanks.has(data.bankId) ? data.bankId : null;
    const toBank =
      data.toBankId !== null &&
      data.toBankId !== fromBank &&
      validBanks.has(data.toBankId)
        ? data.toBankId
        : null;
    if (!fromBank || !toBank) return;

    const prevEntries = entriesState;
    const merged: Entry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      kind: "transfer",
      amount: rounded,
      label: data.label.trim().slice(0, 120),
      tagIds: cleanTagIds,
      bankId: fromBank,
      toBankId: toBank,
      date: data.date,
      createdAt: Math.max(entryA.createdAt, entryB.createdAt),
    };

    const next: Entry[] = [];
    let inserted = false;
    for (const e of entriesState) {
      if (e.id === idA || e.id === idB) {
        if (!inserted) {
          next.push(merged);
          inserted = true;
        }
        continue;
      }
      next.push(e);
    }
    entriesState = next;
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();

    showToast("Merged as transfer", {
      label: "Undo",
      onClick: () => {
        entriesState = prevEntries;
        persistAll();
        notify();
      },
    });
  },
  bulkUpdateEntries(ids: string[], patch: BulkEntryPatch): void {
    if (ids.length === 0) return;
    const targetIds = new Set(ids);
    const validTags = new Set(tagsState.map((t) => t.id));
    const validBanks = new Set(banksState.map((b) => b.id));
    const hasValidDate =
      patch.date !== undefined && Boolean(parseDateKey(patch.date));
    const nextTagIds =
      patch.tagIds !== undefined
        ? Array.from(new Set(patch.tagIds.filter((tid) => validTags.has(tid))))
        : undefined;
    const nextBankId =
      patch.bankId !== undefined
        ? patch.bankId !== null && validBanks.has(patch.bankId)
          ? patch.bankId
          : null
        : undefined;

    entriesState = entriesState.map((entry) => {
      if (!targetIds.has(entry.id)) return entry;
      return {
        ...entry,
        ...(patch.kind === "income" || patch.kind === "expense"
          ? { kind: patch.kind }
          : {}),
        ...(hasValidDate ? { date: patch.date! } : {}),
        ...(nextTagIds !== undefined ? { tagIds: nextTagIds } : {}),
        ...(nextBankId !== undefined ? { bankId: nextBankId } : {}),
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
  addTemplate(
    kind: EntryKind,
    amount: number,
    label: string,
    tagIds: number[],
    bankId: string | null = null,
    toBankId: string | null = null,
  ): void {
    const rounded = Math.round(amount * 100) / 100;
    if (!Number.isFinite(rounded) || rounded <= 0) return;
    const cleanLabel = label.trim().slice(0, 120);
    const validSet = new Set(tagsState.map((t) => t.id));
    const cleanTagIds = Array.from(
      new Set(tagIds.filter((id) => validSet.has(id))),
    ).sort((a, b) => a - b);
    const validBankId =
      bankId !== null && banksState.some((b) => b.id === bankId)
        ? bankId
        : null;
    const validToBankId =
      kind === "transfer" &&
      toBankId !== null &&
      toBankId !== validBankId &&
      banksState.some((b) => b.id === toBankId)
        ? toBankId
        : null;

    const exists = templatesState.some(
      (t) =>
        t.kind === kind &&
        t.amount === rounded &&
        t.label === cleanLabel &&
        t.bankId === validBankId &&
        t.toBankId === validToBankId &&
        t.tagIds.length === cleanTagIds.length &&
        t.tagIds.every((id, idx) => id === cleanTagIds[idx]),
    );
    if (exists) return;

    templatesState = [
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        amount: rounded,
        label: cleanLabel,
        tagIds: cleanTagIds,
        bankId: validBankId,
        toBankId: validToBankId,
      },
      ...templatesState,
    ];
    persistAll();
    notify();
  },
  updateTemplate(
    id: string,
    patch: Partial<
      Pick<
        Template,
        "kind" | "amount" | "label" | "tagIds" | "bankId" | "toBankId"
      >
    >,
  ): void {
    const validSet = new Set(tagsState.map((t) => t.id));
    const validBanks = new Set(banksState.map((b) => b.id));
    templatesState = templatesState.map((tpl) => {
      if (tpl.id !== id) return tpl;
      const nextKind: EntryKind =
        patch.kind === "income" ||
        patch.kind === "expense" ||
        patch.kind === "transfer"
          ? patch.kind
          : tpl.kind;
      const nextAmount =
        patch.amount !== undefined
          ? Math.round(patch.amount * 100) / 100
          : tpl.amount;
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) return tpl;
      const nextLabel =
        patch.label !== undefined
          ? patch.label.trim().slice(0, 120)
          : tpl.label;
      const nextTagIds =
        patch.tagIds !== undefined
          ? Array.from(
              new Set(patch.tagIds.filter((tid) => validSet.has(tid))),
            ).sort((a, b) => a - b)
          : tpl.tagIds;
      const nextBankId =
        patch.bankId !== undefined
          ? patch.bankId !== null && validBanks.has(patch.bankId)
            ? patch.bankId
            : null
          : tpl.bankId;
      const rawToBankId =
        patch.toBankId !== undefined ? patch.toBankId : tpl.toBankId;
      const nextToBankId =
        nextKind === "transfer" &&
        rawToBankId !== null &&
        rawToBankId !== nextBankId &&
        validBanks.has(rawToBankId)
          ? rawToBankId
          : null;
      return {
        ...tpl,
        kind: nextKind,
        amount: nextAmount,
        label: nextLabel,
        tagIds: nextTagIds,
        bankId: nextBankId,
        toBankId: nextToBankId,
      };
    });
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  deleteTemplate(id: string): void {
    const target = templatesState.find((t) => t.id === id);
    if (!target) return;
    templatesState = templatesState.filter((t) => t.id !== id);
    triggerFeedback(settingsState, "off");
    persistAll();
    notify();
    showToast("Template removed", {
      label: "Undo",
      onClick: () => {
        if (!templatesState.some((t) => t.id === target.id)) {
          templatesState = [target, ...templatesState];
          persistAll();
          notify();
        }
      },
    });
  },
  addRecurring(data: {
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
  }): RecurringRule | null {
    const rounded = Math.round(data.amount * 100) / 100;
    if (!Number.isFinite(rounded) || rounded <= 0) return null;
    const cleanLabel = data.label.trim().slice(0, 120);
    const validSet = new Set(tagsState.map((t) => t.id));
    const cleanTagIds = Array.from(
      new Set(data.tagIds.filter((id) => validSet.has(id))),
    ).sort((a, b) => a - b);
    const validBankId =
      data.bankId !== null && banksState.some((b) => b.id === data.bankId)
        ? data.bankId
        : null;
    const validToBankId =
      data.kind === "transfer" &&
      data.toBankId &&
      data.toBankId !== validBankId &&
      banksState.some((b) => b.id === data.toBankId)
        ? data.toBankId
        : null;
    const month = Math.max(0, Math.min(11, Math.trunc(data.month)));
    const day = Math.max(1, Math.min(31, Math.trunc(data.day)));
    const lastAppliedDate =
      data.lastAppliedDate && parseDateKey(data.lastAppliedDate)
        ? data.lastAppliedDate
        : currentDayKey();

    const rule: RecurringRule = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      frequency: data.frequency,
      month,
      day,
      kind: data.kind,
      amount: rounded,
      label: cleanLabel,
      tagIds: cleanTagIds,
      bankId: validBankId,
      toBankId: validToBankId,
      lastAppliedDate,
    };
    recurringState = [rule, ...recurringState];
    persistAll();
    notify();
    return rule;
  },
  updateRecurring(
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
  ): void {
    const validSet = new Set(tagsState.map((t) => t.id));
    const validBanks = new Set(banksState.map((b) => b.id));
    recurringState = recurringState.map((rule) => {
      if (rule.id !== id) return rule;
      const nextFrequency: RecurringFrequency =
        patch.frequency === "monthly" ||
        patch.frequency === "quarterly" ||
        patch.frequency === "yearly"
          ? patch.frequency
          : rule.frequency;
      const nextMonth =
        patch.month !== undefined
          ? Math.max(0, Math.min(11, Math.trunc(patch.month)))
          : rule.month;
      const nextDay =
        patch.day !== undefined
          ? Math.max(1, Math.min(31, Math.trunc(patch.day)))
          : rule.day;
      const nextKind: EntryKind =
        patch.kind === "income" ||
        patch.kind === "expense" ||
        patch.kind === "transfer"
          ? patch.kind
          : rule.kind;
      const nextAmount =
        patch.amount !== undefined
          ? Math.round(patch.amount * 100) / 100
          : rule.amount;
      if (!Number.isFinite(nextAmount) || nextAmount <= 0) return rule;
      const nextLabel =
        patch.label !== undefined
          ? patch.label.trim().slice(0, 120)
          : rule.label;
      const nextTagIds =
        patch.tagIds !== undefined
          ? Array.from(
              new Set(patch.tagIds.filter((tid) => validSet.has(tid))),
            ).sort((a, b) => a - b)
          : rule.tagIds;
      const nextBankId =
        patch.bankId !== undefined
          ? patch.bankId !== null && validBanks.has(patch.bankId)
            ? patch.bankId
            : null
          : rule.bankId;
      const rawToBankId =
        patch.toBankId !== undefined ? patch.toBankId : rule.toBankId;
      const nextToBankId =
        nextKind === "transfer" &&
        rawToBankId !== null &&
        rawToBankId !== nextBankId &&
        validBanks.has(rawToBankId)
          ? rawToBankId
          : null;
      return {
        ...rule,
        frequency: nextFrequency,
        month: nextMonth,
        day: nextDay,
        kind: nextKind,
        amount: nextAmount,
        label: nextLabel,
        tagIds: nextTagIds,
        bankId: nextBankId,
        toBankId: nextToBankId,
      };
    });
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  deleteRecurring(id: string): void {
    const target = recurringState.find((r) => r.id === id);
    if (!target) return;
    recurringState = recurringState.filter((r) => r.id !== id);
    triggerFeedback(settingsState, "off");
    persistAll();
    notify();
    showToast("Recurring removed", {
      label: "Undo",
      onClick: () => {
        if (!recurringState.some((r) => r.id === target.id)) {
          recurringState = [target, ...recurringState];
          persistAll();
          notify();
        }
      },
    });
  },
  skipRecurringForMonth(ruleId: string, year: number, month: number): void {
    const target = recurringState.find((r) => r.id === ruleId);
    if (!target) return;
    const period = recurringPeriodKey(target, year, month);
    if (target.skippedPeriods?.includes(period)) return;
    const prevSkipped = target.skippedPeriods
      ? [...target.skippedPeriods]
      : undefined;

    recurringState = recurringState.map((r) =>
      r.id === ruleId
        ? { ...r, skippedPeriods: [...(r.skippedPeriods ?? []), period] }
        : r,
    );
    triggerFeedback(settingsState, "off");
    persistAll();
    notify();

    showToast(
      `Skipped ${target.label ? `"${target.label}"` : "recurring entry"} for this month`,
      {
        label: "Undo",
        onClick: () => {
          recurringState = recurringState.map((r) => {
            if (r.id !== ruleId) return r;
            if (prevSkipped && prevSkipped.length > 0) {
              return { ...r, skippedPeriods: prevSkipped };
            }
            const { skippedPeriods: _omit, ...rest } = r;
            return rest;
          });
          persistAll();
          notify();
        },
      },
    );
  },
  syncRecurringForMonth(year: number, month: number, ruleId?: string): void {
    const allPending = getPendingRecurringForMonth(
      recurringState,
      entriesState,
      year,
      month,
    );
    const pending = ruleId
      ? allPending.filter((p) => p.rule.id === ruleId)
      : allPending;
    if (pending.length === 0) {
      showToast("All recurring entries already synced");
      return;
    }
    const prevRecurring = recurringState;
    const now = Date.now();
    const newEntries: Entry[] = pending.map(({ rule, date }, idx) => ({
      id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
      kind: rule.kind,
      amount: rule.amount,
      label: rule.label,
      tagIds: [...rule.tagIds],
      bankId: rule.bankId,
      toBankId: rule.kind === "transfer" ? rule.toBankId : null,
      date,
      createdAt: now + idx,
      recurringId: rule.id,
    }));
    const createdIds = new Set(newEntries.map((e) => e.id));
    const appliedByRule = new Map(pending.map((p) => [p.rule.id, p.date]));

    recurringState = recurringState.map((rule) => {
      const occDate = appliedByRule.get(rule.id);
      if (!occDate) return rule;
      if (!rule.lastAppliedDate || occDate > rule.lastAppliedDate) {
        return { ...rule, lastAppliedDate: occDate };
      }
      return rule;
    });
    entriesState = [...newEntries, ...entriesState];
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();

    showToast(
      `Synced ${newEntries.length} recurring ${newEntries.length === 1 ? "entry" : "entries"}`,
      {
        label: "Undo",
        onClick: () => {
          entriesState = entriesState.filter((e) => !createdIds.has(e.id));
          const prevMap = new Map(prevRecurring.map((r) => [r.id, r]));
          recurringState = recurringState.map((r) => {
            if (!appliedByRule.has(r.id)) return r;
            const snap = prevMap.get(r.id);
            return snap ? { ...r, lastAppliedDate: snap.lastAppliedDate } : r;
          });
          persistAll();
          notify();
        },
      },
    );
  },
  addBank(name: string, balance: number): void {
    const trimmed = name.trim().slice(0, 40);
    if (!trimmed) return;
    const rounded = Number.isFinite(balance)
      ? Math.round(balance * 100) / 100
      : 0;
    const bank: BankAccount = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      balance: rounded,
      checkpointDate: currentDayKey(),
      checkpointAt: Date.now(),
    };
    banksState = [...banksState, bank];
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  updateBank(
    id: string,
    patch: { name?: string; balance?: number; checkpointDate?: string },
  ): void {
    const today = currentDayKey();
    banksState = banksState.map((bank) => {
      if (bank.id !== id) return bank;
      const nextName =
        patch.name !== undefined
          ? patch.name.trim().slice(0, 40) || bank.name
          : bank.name;
      let nextBalance = bank.balance;
      let nextDate = bank.checkpointDate;
      let nextAt = bank.checkpointAt;

      if (patch.balance !== undefined && Number.isFinite(patch.balance)) {
        nextBalance = Math.round(patch.balance * 100) / 100;
        nextDate = today;
        nextAt = Date.now();
      } else if (
        patch.checkpointDate !== undefined &&
        parseDateKey(patch.checkpointDate)
      ) {
        nextDate = patch.checkpointDate;
        nextAt = patch.checkpointDate === today ? Date.now() : 0;
      }

      return {
        ...bank,
        name: nextName,
        balance: nextBalance,
        checkpointDate: nextDate,
        checkpointAt: nextAt,
      };
    });
    persistAll();
    notify();
  },
  setDefaultBank(id: string | null): void {
    const validId =
      id !== null && banksState.some((b) => b.id === id) ? id : null;
    settingsState = { ...settingsState, defaultBankId: validId };
    triggerFeedback(settingsState, "on");
    persistAll();
    notify();
  },
  deleteBank(id: string): void {
    const target = banksState.find((b) => b.id === id);
    if (!target) return;
    const prevEntries = entriesState;
    const prevTemplates = templatesState;
    const prevRecurring = recurringState;
    const prevDefaultBankId = settingsState.defaultBankId;
    banksState = banksState.filter((b) => b.id !== id);
    entriesState = entriesState.map((e) =>
      e.bankId === id || e.toBankId === id
        ? {
            ...e,
            bankId: e.bankId === id ? null : e.bankId,
            toBankId: e.toBankId === id ? null : e.toBankId,
          }
        : e,
    );
    templatesState = templatesState.map((t) =>
      t.bankId === id || t.toBankId === id
        ? {
            ...t,
            bankId: t.bankId === id ? null : t.bankId,
            toBankId: t.toBankId === id ? null : t.toBankId,
          }
        : t,
    );
    recurringState = recurringState.map((r) =>
      r.bankId === id || r.toBankId === id
        ? {
            ...r,
            bankId: r.bankId === id ? null : r.bankId,
            toBankId: r.toBankId === id ? null : r.toBankId,
          }
        : r,
    );
    if (settingsState.defaultBankId === id) {
      settingsState = { ...settingsState, defaultBankId: null };
    }
    triggerFeedback(settingsState, "off");
    persistAll();
    notify();
    showToast(`Deleted "${target.name}"`, {
      label: "Undo",
      onClick: () => {
        if (!banksState.some((b) => b.id === target.id)) {
          banksState = [...banksState, target];
          entriesState = prevEntries;
          templatesState = prevTemplates;
          recurringState = prevRecurring;
          if (prevDefaultBankId === target.id) {
            settingsState = { ...settingsState, defaultBankId: target.id };
          }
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
    const prevTemplates = templatesState;
    const prevRecurring = recurringState;

    tagsState = tagsState.filter((t) => t.id !== id);
    selectedTagIdsState = selectedTagIdsState.filter((tid) => tid !== id);
    entriesState = entriesState.map((e) =>
      e.tagIds.includes(id)
        ? { ...e, tagIds: e.tagIds.filter((tid) => tid !== id) }
        : e,
    );
    templatesState = templatesState.map((t) =>
      t.tagIds.includes(id)
        ? { ...t, tagIds: t.tagIds.filter((tid) => tid !== id) }
        : t,
    );
    recurringState = recurringState.map((r) =>
      r.tagIds.includes(id)
        ? { ...r, tagIds: r.tagIds.filter((tid) => tid !== id) }
        : r,
    );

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
        templatesState = prevTemplates;
        recurringState = prevRecurring;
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
    const next = [...tagsState];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    tagsState = next;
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
        templates: templatesState,
        recurring: recurringState,
        banks: banksState,
        settings: settingsState,
      },
      null,
      2,
    );
  },
  exportCsv(): string {
    const tagMap = new Map(tagsState.map((t) => [t.id, t.name]));
    const bankMap = new Map(banksState.map((b) => [b.id, b.name]));
    const rows = ["date,type,tag,bank,to_bank,amount,label"];
    const sorted = [...entriesState].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    for (const e of sorted) {
      const tagNames = e.tagIds
        .map((tid) => tagMap.get(tid))
        .filter((n): n is string => Boolean(n))
        .join("; ")
        .replace(/"/g, '""');
      const bankName =
        e.bankId !== null
          ? (bankMap.get(e.bankId) ?? "").replace(/"/g, '""')
          : "";
      const toBankName =
        e.toBankId !== null
          ? (bankMap.get(e.toBankId) ?? "").replace(/"/g, '""')
          : "";
      const label = e.label.replace(/"/g, '""');
      rows.push(
        `${e.date},${e.kind},"${tagNames}","${bankName}","${toBankName}",${e.amount.toFixed(2)},"${label}"`,
      );
    }
    return rows.join("\n");
  },
  importJson(rawText: string): boolean {
    try {
      const parsed = JSON.parse(rawText) as {
        tags?: unknown;
        entries?: unknown;
        templates?: unknown;
        recurring?: unknown;
        banks?: unknown;
        settings?: unknown;
      };
      if (!parsed || typeof parsed !== "object") return false;
      const tags = normalizeTags(parsed.tags);
      const banks = normalizeBanks(parsed.banks);
      const validIds = new Set(tags.map((t) => t.id));
      const validBankIds = new Set(banks.map((b) => b.id));
      const entries = normalizeEntries(parsed.entries, validIds, validBankIds);
      const templates = normalizeTemplates(
        parsed.templates,
        validIds,
        validBankIds,
      );
      const recurring = normalizeRecurring(
        parsed.recurring,
        validIds,
        validBankIds,
      );
      const sets = parsed.settings
        ? normalizeSettings(parsed.settings as Partial<Settings>)
        : settingsState;
      tagsState = tags;
      entriesState = entries;
      templatesState = templates;
      recurringState = recurring;
      banksState = banks;
      banksSeededState = true;
      settingsState =
        sets.defaultBankId !== null && !validBankIds.has(sets.defaultBankId)
          ? { ...sets, defaultBankId: null }
          : sets;
      selectedTagIdsState = [];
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
    templatesState = [];
    recurringState = [];
    banksState = [createCashBank()];
    banksSeededState = true;
    settingsState = { ...DEFAULT_SETTINGS };
    selectedTagIdsState = [];
    filterModeState = "all";
    sheetState = null;
    disconnectSync();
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
    templates: templatesState,
    recurring: recurringState,
    banks: banksState,
    settings: settingsState,
    year: yearState,
    month: monthState,
    selectedTagIds: selectedTagIdsState,
    filterMode: filterModeState,
    sheet: sheetState,
    toast: toastState,
    canInstall: deferredPrompt !== null,
    syncConfig: syncConfigState,
    syncStatus: syncStatusState,
    syncError: syncErrorState,
    setupSync,
    pairSync,
    syncNow,
    disconnectSync,
    ...storeActions,
    dismissToast,
  };
}
