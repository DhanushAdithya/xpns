import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Dropdown } from "./Menu";
import {
  CURRENCIES,
  type AmountFormat,
  type ChartFrequency,
  type ChartVariant,
  type Settings,
  type ThemeName,
} from "../state/settings";
import type { BankAccount, Entry, Tag } from "../state/store";
import type { SyncConfig, SyncStatus } from "../state/sync";

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const DEFAULT_APP_SIZE = 70 * 1024;

function getLoadedAppSize(): number {
  if (typeof window === "undefined" || !window.performance) {
    return DEFAULT_APP_SIZE;
  }
  try {
    let total = 0;
    const nav = window.performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (nav) {
      total +=
        nav.decodedBodySize || nav.encodedBodySize || nav.transferSize || 0;
    }
    const resources = window.performance.getEntriesByType(
      "resource",
    ) as PerformanceResourceTiming[];
    for (const r of resources) {
      if (
        r.name.startsWith(window.location.origin) ||
        r.initiatorType === "script" ||
        r.initiatorType === "link" ||
        r.initiatorType === "css" ||
        r.initiatorType === "img"
      ) {
        total += r.decodedBodySize || r.encodedBodySize || r.transferSize || 0;
      }
    }
    return total > 1024 ? total : DEFAULT_APP_SIZE;
  } catch {
    return DEFAULT_APP_SIZE;
  }
}

function Switch(props: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      class="switch"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={props.onToggle}
    />
  );
}

function Seg(props: {
  options: { v: string; label: string }[];
  value: string;
  onPick: (v: string) => void;
  label: string;
}) {
  return (
    <div class="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.v}
          type="button"
          aria-pressed={o.v === props.value}
          onClick={() => props.onPick(o.v)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SettingsSheet(props: {
  open: boolean;
  settings: Settings;
  tags: Tag[];
  banks: BankAccount[];
  entries: Entry[];
  onSet: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  onClose: () => void;
  onExportJson: () => string;
  onExportCsv: () => string;
  onImportJson: (raw: string) => boolean;
  onDeleteAllData: () => void;
  canInstall?: boolean;
  onInstall?: () => void;
  syncConfig: SyncConfig | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  onSetupSync: (serverUrl: string, passphrase: string) => Promise<SyncConfig>;
  onPairSync: (pairingCode: string, passphrase: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onDisconnectSync: () => void;
}) {
  if (!props.open) return null;

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [syncMode, setSyncMode] = useState<"idle" | "create" | "pair">("idle");
  const [syncUrl, setSyncUrl] = useState("");
  const [syncPass, setSyncPass] = useState("");
  const [syncCode, setSyncCode] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFormErr, setSyncFormErr] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [appBytes, setAppBytes] = useState<number>(() => getLoadedAppSize());
  const [visible, setVisible] = useState({
    app: true,
    entries: true,
    tags: true,
    settings: true,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const s = props.settings;

  const toggleCategory = (k: "app" | "entries" | "tags" | "settings") => {
    setVisible((prev) => ({ ...prev, [k]: !prev[k] }));
  };

  useEffect(() => {
    let active = true;
    if (typeof caches !== "undefined") {
      caches
        .keys()
        .then(async (keys) => {
          let total = 0;
          for (const k of keys) {
            if (k.startsWith("xpns")) {
              const cache = await caches.open(k);
              const reqs = await cache.keys();
              for (const req of reqs) {
                const res = await cache.match(req);
                if (res) {
                  const blob = await res.blob();
                  total += blob.size;
                }
              }
            }
          }
          if (active && total > 0) {
            setAppBytes(total);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  const storageStats = useMemo(() => {
    const enc = new TextEncoder();
    const entriesBytes = enc.encode(JSON.stringify(props.entries)).length;
    const tagsBytes = enc.encode(JSON.stringify(props.tags)).length;
    const setBytes = enc.encode(JSON.stringify(props.settings)).length;
    const total = appBytes + entriesBytes + tagsBytes + setBytes;
    const activeSum =
      (visible.app ? appBytes : 0) +
      (visible.entries ? entriesBytes : 0) +
      (visible.tags ? tagsBytes : 0) +
      (visible.settings ? setBytes : 0);
    const pct = (v: number, show: boolean) =>
      show && activeSum > 0 ? (v / activeSum) * 100 : 0;
    return {
      appBytes,
      entriesBytes,
      tagsBytes,
      setBytes,
      total,
      pctApp: pct(appBytes, visible.app),
      pctEntries: pct(entriesBytes, visible.entries),
      pctTags: pct(tagsBytes, visible.tags),
      pctSet: pct(setBytes, visible.settings),
    };
  }, [appBytes, props.entries, props.tags, props.settings, visible]);

  return (
    <>
      <div class="ovl" onClick={props.onClose} />
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Settings">
        <div class="sh-head">
          <b>Settings</b>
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
          {props.canInstall && props.onInstall && (
            <div class="sh-row">
              <div>
                <div>Install xpns</div>
                <div class="sh-sub">Use offline as a standalone app</div>
              </div>
              <button
                type="button"
                class="sh-install-btn"
                onClick={props.onInstall}
              >
                Install
              </button>
            </div>
          )}

          <div class="sh-row">
            <span>Theme</span>
            <Seg
              label="Theme"
              value={s.theme}
              options={[
                { v: "system", label: "System" },
                { v: "light", label: "Light" },
                { v: "dark", label: "Dark" },
              ]}
              onPick={(v) => props.onSet("theme", v as ThemeName)}
            />
          </div>

          <div class="sh-row">
            <span>Chart</span>
            <Seg
              label="Chart variant"
              value={s.chartVariant}
              options={[
                { v: "mid", label: "Mid" },
                { v: "simple", label: "Simple" },
              ]}
              onPick={(v) => props.onSet("chartVariant", v as ChartVariant)}
            />
          </div>

          <div class="sh-row">
            <span>Frequency</span>
            <Seg
              label="Chart frequency"
              value={s.chartFrequency}
              options={[
                { v: "week", label: "Week" },
                { v: "month", label: "Month" },
                { v: "year", label: "Year" },
              ]}
              onPick={(v) => props.onSet("chartFrequency", v as ChartFrequency)}
            />
          </div>

          <div class="sh-row">
            <span>Currency</span>
            <Seg
              label="Currency"
              value={s.currency}
              options={CURRENCIES.map((c) => ({ v: c, label: c }))}
              onPick={(v) => props.onSet("currency", v)}
            />
          </div>

          <div class="sh-row">
            <span>Chart numbers</span>
            <Seg
              label="Chart number format"
              value={s.amountFormat}
              options={[
                { v: "full", label: "Full" },
                { v: "intl", label: "K/M/B" },
                { v: "indian", label: "K/L/Cr" },
              ]}
              onPick={(v) => props.onSet("amountFormat", v as AmountFormat)}
            />
          </div>

          <div class="sh-row">
            <span>Default bank</span>
            <Dropdown
              align="right"
              menuClass="xp-tag-menu"
              label={
                <span class="dd-cur">
                  {s.defaultBankId !== null
                    ? (props.banks.find((b) => b.id === s.defaultBankId)
                        ?.name ?? "None")
                    : "None"}
                </span>
              }
            >
              <button
                type="button"
                class={`dd-item${s.defaultBankId === null ? " on" : ""}`}
                onClick={() => props.onSet("defaultBankId", null)}
              >
                <span class="dd-name">None</span>
                {s.defaultBankId === null && <span class="dd-check">✓</span>}
              </button>
              {props.banks.map((b) => {
                const isSel = b.id === s.defaultBankId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    class={`dd-item${isSel ? " on" : ""}`}
                    onClick={() => props.onSet("defaultBankId", b.id)}
                  >
                    <span class="dd-name">{b.name}</span>
                    {isSel && <span class="dd-check">✓</span>}
                  </button>
                );
              })}
            </Dropdown>
          </div>

          <div class="sh-row">
            <span>Privacy mode</span>
            <Switch
              label="Privacy mode"
              checked={s.privacy}
              onToggle={() => props.onSet("privacy", !s.privacy)}
            />
          </div>

          <div class="sh-row">
            <span>Show app switcher</span>
            <Switch
              label="Show app switcher"
              checked={s.showAppSwitcher}
              onToggle={() =>
                props.onSet("showAppSwitcher", !s.showAppSwitcher)
              }
            />
          </div>

          <div class="sh-row">
            <span>Sound</span>
            <Switch
              label="Sound"
              checked={s.sound}
              onToggle={() => props.onSet("sound", !s.sound)}
            />
          </div>

          <div class="sh-row">
            <span>Haptics</span>
            <Switch
              label="Haptics"
              checked={s.haptics}
              onToggle={() => props.onSet("haptics", !s.haptics)}
            />
          </div>

          <div class="sh-storage-box">
            <div class="sh-storage-head">
              <span class="sh-storage-title">Local storage</span>
              <span class="sh-storage-total">
                {formatBytes(storageStats.total)}
              </span>
            </div>
            <div class="sh-storage-bar">
              <div
                class="sh-storage-seg sh-seg-app"
                style={{ width: `${storageStats.pctApp}%` }}
              />
              <div
                class="sh-storage-seg sh-seg-entries"
                style={{ width: `${storageStats.pctEntries}%` }}
              />
              <div
                class="sh-storage-seg sh-seg-tasks"
                style={{ width: `${storageStats.pctTags}%` }}
              />
              <div
                class="sh-storage-seg sh-seg-settings"
                style={{ width: `${storageStats.pctSet}%` }}
              />
            </div>
            <div class="sh-storage-legend">
              <div
                class="sh-storage-item"
                role="button"
                tabIndex={0}
                aria-pressed={visible.app}
                onClick={() => toggleCategory("app")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleCategory("app");
                  }
                }}
              >
                <span
                  class={`sh-storage-dot ${visible.app ? "sh-dot-app" : "sh-dot-off"}`}
                />
                <span class="sh-storage-label">App</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.appBytes)}
                </span>
              </div>
              <div
                class="sh-storage-item"
                role="button"
                tabIndex={0}
                aria-pressed={visible.entries}
                onClick={() => toggleCategory("entries")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleCategory("entries");
                  }
                }}
              >
                <span
                  class={`sh-storage-dot ${visible.entries ? "sh-dot-entries" : "sh-dot-off"}`}
                />
                <span class="sh-storage-label">Entries</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.entriesBytes)}
                </span>
              </div>
              <div
                class="sh-storage-item"
                role="button"
                tabIndex={0}
                aria-pressed={visible.tags}
                onClick={() => toggleCategory("tags")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleCategory("tags");
                  }
                }}
              >
                <span
                  class={`sh-storage-dot ${visible.tags ? "sh-dot-tasks" : "sh-dot-off"}`}
                />
                <span class="sh-storage-label">Tags</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.tagsBytes)}
                </span>
              </div>
              <div
                class="sh-storage-item"
                role="button"
                tabIndex={0}
                aria-pressed={visible.settings}
                onClick={() => toggleCategory("settings")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleCategory("settings");
                  }
                }}
              >
                <span
                  class={`sh-storage-dot ${visible.settings ? "sh-dot-settings" : "sh-dot-off"}`}
                />
                <span class="sh-storage-label">Settings</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.setBytes)}
                </span>
              </div>
            </div>
          </div>

          <div class="sh-row sh-sync-row">
            <div class="sh-sync-head">
              <div>
                <div>Private sync</div>
                <div class="sh-sub">
                  {props.syncConfig
                    ? props.syncStatus === "syncing"
                      ? "Syncing..."
                      : props.syncStatus === "offline"
                        ? "Offline — changes queued locally"
                        : props.syncStatus === "error"
                          ? (props.syncError ?? "Sync error")
                          : props.syncConfig.lastSyncedAt
                            ? `Synced · ${new Date(props.syncConfig.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} (v${props.syncConfig.version})`
                            : "Connected"
                    : "End-to-end encrypted via apps-sync"}
                </div>
              </div>
              {props.syncConfig ? (
                <div class="sh-row-actions">
                  <button
                    type="button"
                    class="sh-install-btn sh-btn-secondary"
                    disabled={props.syncStatus === "syncing"}
                    onClick={() => void props.onSyncNow()}
                  >
                    Sync
                  </button>
                  <button
                    type="button"
                    class="sh-install-btn sh-danger-btn"
                    onClick={props.onDisconnectSync}
                  >
                    Off
                  </button>
                </div>
              ) : (
                syncMode === "idle" && (
                  <div class="sh-row-actions">
                    <button
                      type="button"
                      class="sh-install-btn sh-btn-secondary"
                      onClick={() => {
                        setSyncFormErr(null);
                        setSyncMode("pair");
                      }}
                    >
                      Pair
                    </button>
                    <button
                      type="button"
                      class="sh-install-btn"
                      onClick={() => {
                        setSyncFormErr(null);
                        setSyncMode("create");
                      }}
                    >
                      Enable
                    </button>
                  </div>
                )
              )}
            </div>

            {props.syncConfig && (
              <div class="sh-sync-actions">
                <button
                  type="button"
                  class="sh-install-btn sh-btn-secondary"
                  onClick={() => {
                    if (!props.syncConfig || !navigator.clipboard) return;
                    void navigator.clipboard
                      .writeText(props.syncConfig.pairingCode)
                      .then(() => {
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1600);
                      });
                  }}
                >
                  {copiedCode ? "Copied pairing code" : "Copy pairing code"}
                </button>
              </div>
            )}

            {!props.syncConfig && syncMode !== "idle" && (
              <div class="sh-sync-form">
                {syncMode === "create" ? (
                  <input
                    type="url"
                    class="sh-input"
                    placeholder="https://apps-sync.<you>.workers.dev"
                    aria-label="Sync Worker URL"
                    value={syncUrl}
                    onInput={(e) =>
                      setSyncUrl((e.target as HTMLInputElement).value)
                    }
                  />
                ) : (
                  <input
                    type="text"
                    class="sh-input"
                    placeholder="Paste pairing code..."
                    aria-label="Pairing code"
                    value={syncCode}
                    onInput={(e) =>
                      setSyncCode((e.target as HTMLInputElement).value)
                    }
                  />
                )}
                <input
                  type="password"
                  class="sh-input"
                  placeholder="Passphrase"
                  aria-label="Sync passphrase"
                  value={syncPass}
                  onInput={(e) =>
                    setSyncPass((e.target as HTMLInputElement).value)
                  }
                />
                {syncFormErr && <div class="sh-sync-err">{syncFormErr}</div>}
                <div class="sh-delete-actions">
                  <button
                    type="button"
                    class="sh-install-btn sh-btn-secondary"
                    disabled={syncBusy}
                    onClick={() => {
                      setSyncMode("idle");
                      setSyncFormErr(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="sh-install-btn"
                    disabled={syncBusy}
                    onClick={() => {
                      setSyncBusy(true);
                      setSyncFormErr(null);
                      const action =
                        syncMode === "create"
                          ? props.onSetupSync(syncUrl, syncPass)
                          : props.onPairSync(syncCode, syncPass);
                      action
                        .then(() => {
                          setSyncMode("idle");
                          setSyncPass("");
                          setSyncCode("");
                        })
                        .catch((err) => {
                          setSyncFormErr(
                            err instanceof Error ? err.message : "Sync error",
                          );
                        })
                        .finally(() => setSyncBusy(false));
                    }}
                  >
                    {syncBusy
                      ? "Connecting..."
                      : syncMode === "create"
                        ? "Create vault"
                        : "Pair device"}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div class="sh-row">
            <span>Backup &amp; Export</span>
            <div class="sh-row-actions">
              <button
                type="button"
                class="sh-install-btn sh-btn-secondary"
                onClick={() =>
                  downloadFile(
                    `xpns-backup-${new Date().toISOString().slice(0, 10)}.json`,
                    props.onExportJson(),
                    "application/json",
                  )
                }
              >
                JSON
              </button>
              <button
                type="button"
                class="sh-install-btn sh-btn-secondary"
                onClick={() =>
                  downloadFile(
                    `xpns-export-${new Date().toISOString().slice(0, 10)}.csv`,
                    props.onExportCsv(),
                    "text/csv",
                  )
                }
              >
                CSV
              </button>
              <button
                type="button"
                class="sh-install-btn sh-btn-secondary"
                onClick={() => fileRef.current?.click()}
              >
                Import
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = (e.target as HTMLInputElement).files?.[0];
                  if (!file) return;
                  file.text().then((txt) => {
                    props.onImportJson(txt);
                  });
                  (e.target as HTMLInputElement).value = "";
                }}
              />
            </div>
          </div>

          <div class="sh-row sh-delete-row sh-last">
            <div class="sh-delete-head">
              <div>
                <div>Delete all data</div>
                <div class="sh-sub">Reset tags, settings, and all entries</div>
              </div>
              {!confirmDelete && (
                <button
                  type="button"
                  class="sh-install-btn sh-danger-btn"
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete
                </button>
              )}
            </div>
            {confirmDelete && (
              <div class="sh-delete-confirm">
                <div class="sh-delete-warn">
                  This permanently deletes all local entries and tags. This
                  cannot be undone.
                </div>
                <div class="sh-delete-actions">
                  <button
                    type="button"
                    class="sh-install-btn sh-btn-secondary"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    class="sh-install-btn sh-danger-btn"
                    onClick={() => {
                      setConfirmDelete(false);
                      props.onDeleteAllData();
                    }}
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
