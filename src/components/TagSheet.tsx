import { useState } from "preact/hooks";
import { PALETTE } from "../state/palette";
import type { Tag } from "../state/store";

export function TagSheet(props: {
  open: boolean;
  tags: Tag[];
  onClose: () => void;
  onCreate: (name: string, color: number) => void;
  onUpdate: (id: number, patch: { name?: string; color?: number }) => void;
  onDelete: (id: number) => void;
  onReorder: (from: number, to: number) => void;
}) {
  if (!props.open) return null;

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(0);
  const [editingColorTagId, setEditingColorTagId] = useState<number | null>(
    null,
  );

  const handleCreate = (e?: Event) => {
    e?.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    props.onCreate(trimmed, newColor);
    setNewName("");
    setNewColor((newColor + 1) % PALETTE.length);
  };

  return (
    <>
      <div class="ovl" onClick={props.onClose} />
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Manage Tags"
      >
        <div class="sh-head">
          <b>Manage Tags</b>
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
          <form class="sh-new-form" onSubmit={handleCreate}>
            <div class="sh-new-row">
              <span
                class="dot-preview"
                style={{ background: PALETTE[newColor] }}
              />
              <input
                type="text"
                class="sh-input"
                placeholder="New tag name..."
                maxLength={24}
                value={newName}
                onInput={(e) =>
                  setNewName((e.target as HTMLInputElement).value)
                }
                autoFocus
              />
              <button
                type="submit"
                class="sh-btn-add"
                disabled={!newName.trim()}
              >
                Add
              </button>
            </div>
            <div class="palette-swatches">
              {PALETTE.map((hex, idx) => (
                <button
                  key={hex}
                  type="button"
                  class={`swatch-btn${idx === newColor ? " sel" : ""}`}
                  style={{ background: hex }}
                  aria-label={`Color ${idx + 1}`}
                  onClick={() => setNewColor(idx)}
                />
              ))}
            </div>
          </form>

          <div class="sh-groups-list">
            {props.tags.length === 0 ? (
              <div class="sh-empty">
                No tags yet. Create a tag above to group spend.
              </div>
            ) : (
              props.tags.map((t, idx) => (
                <div key={t.id} class="sh-group-card">
                  <div class="sh-group-row">
                    <button
                      type="button"
                      class="sh-color-pill"
                      style={{ background: PALETTE[t.color] }}
                      title="Change color"
                      aria-label={`Change color for ${t.name}`}
                      onClick={() =>
                        setEditingColorTagId(
                          editingColorTagId === t.id ? null : t.id,
                        )
                      }
                    />
                    <input
                      type="text"
                      class="sh-input-name"
                      value={t.name}
                      maxLength={24}
                      aria-label={`Tag name for ${t.name}`}
                      onChange={(e) => {
                        const v = (e.target as HTMLInputElement).value.trim();
                        if (v) props.onUpdate(t.id, { name: v });
                      }}
                    />
                    <div class="sh-item-actions">
                      <button
                        type="button"
                        class="sh-icon-act"
                        disabled={idx === 0}
                        aria-label="Move up"
                        title="Move up"
                        onClick={() => props.onReorder(idx, idx - 1)}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                        >
                          <path d="M18 15l-6-6-6 6" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="sh-icon-act"
                        disabled={idx === props.tags.length - 1}
                        aria-label="Move down"
                        title="Move down"
                        onClick={() => props.onReorder(idx, idx + 1)}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                        >
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="sh-icon-act sh-del"
                        aria-label={`Delete ${t.name}`}
                        title="Delete tag"
                        onClick={() => props.onDelete(t.id)}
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
                        >
                          <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  </div>
                  {editingColorTagId === t.id && (
                    <div class="palette-swatches compact">
                      {PALETTE.map((hex, pIdx) => (
                        <button
                          key={hex}
                          type="button"
                          class={`swatch-btn${pIdx === t.color ? " sel" : ""}`}
                          style={{ background: hex }}
                          aria-label={`Color ${pIdx + 1}`}
                          onClick={() => {
                            props.onUpdate(t.id, { color: pIdx });
                            setEditingColorTagId(null);
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}
