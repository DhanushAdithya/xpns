import { useMemo, useRef, useState } from "preact/hooks";
import {
  CURRENCIES,
  type ChartVariant,
  type Settings,
  type ThemeName,
} from "../state/settings";
import type { Entry, Tag } from "../state/store";

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  entries: Entry[];
  onSet: <K extends keyof Settings>(k: K, v: Settings[K]) => void;
  onClose: () => void;
  onExportJson: () => string;
  onExportCsv: () => string;
  onImportJson: (raw: string) => boolean;
  onDeleteAllData: () => void;
}) {
  if (!props.open) return null;

  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const s = props.settings;

  const storageStats = useMemo(() => {
    const enc = new TextEncoder();
    const entriesBytes = enc.encode(JSON.stringify(props.entries)).length;
    const tagsBytes = enc.encode(JSON.stringify(props.tags)).length;
    const setBytes = enc.encode(JSON.stringify(props.settings)).length;
    const total = entriesBytes + tagsBytes + setBytes;
    const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);
    return {
      entriesBytes,
      tagsBytes,
      setBytes,
      total,
      pctEntries: pct(entriesBytes),
      pctTags: pct(tagsBytes),
      pctSet: pct(setBytes),
    };
  }, [props.entries, props.tags, props.settings]);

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
            <span>Currency</span>
            <Seg
              label="Currency"
              value={s.currency}
              options={CURRENCIES.map((c) => ({ v: c, label: c }))}
              onPick={(v) => props.onSet("currency", v)}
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
              <span class="sh-storage-item">
                <span class="sh-storage-dot sh-dot-entries" />
                <span class="sh-storage-label">Entries</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.entriesBytes)}
                </span>
              </span>
              <span class="sh-storage-item">
                <span class="sh-storage-dot sh-dot-tasks" />
                <span class="sh-storage-label">Tags</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.tagsBytes)}
                </span>
              </span>
              <span class="sh-storage-item">
                <span class="sh-storage-dot sh-dot-settings" />
                <span class="sh-storage-label">Settings</span>
                <span class="sh-storage-val">
                  {formatBytes(storageStats.setBytes)}
                </span>
              </span>
            </div>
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
