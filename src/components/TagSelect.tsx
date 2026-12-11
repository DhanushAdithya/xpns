import { Dropdown } from "./Menu";
import { PALETTE } from "../state/palette";
import type { FilterMode, Tag } from "../state/store";

export function TagSelect(props: {
  tags: Tag[];
  selectedTagIds: number[];
  filterMode: FilterMode;
  onToggleTag: (id: number) => void;
  onSelectAllTags: () => void;
  onDelete: (id: number) => void;
  onEdit: () => void;
  onNew: () => void;
}) {
  const selectedSet = new Set(props.selectedTagIds);
  const selectedTags = props.tags.filter((t) => selectedSet.has(t.id));
  const isTagFilterActive =
    props.filterMode === "tags" && selectedTags.length > 0;

  return (
    <Dropdown
      label={
        isTagFilterActive ? (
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
        ) : (
          <>
            <span class="dot dot-muted" />
            <span class="dd-cur">
              {props.tags.length
                ? props.filterMode === "tags"
                  ? "All tags"
                  : "Tags"
                : "Add tag"}
            </span>
          </>
        )
      }
    >
      {props.tags.length > 0 && (
        <button
          type="button"
          class={`dd-item${props.filterMode === "tags" && selectedTags.length === 0 ? " on" : ""}`}
          onClick={props.onSelectAllTags}
        >
          <span class="dot dot-muted" />
          <span class="dd-name">All tags</span>
          {props.filterMode === "tags" && selectedTags.length === 0 && (
            <span class="dd-check">✓</span>
          )}
        </button>
      )}
      {props.tags.length === 0 ? (
        <div class="dd-empty">No tags yet</div>
      ) : (
        props.tags.map((t) => {
          const checked = props.filterMode === "tags" && selectedSet.has(t.id);
          return (
            <div key={t.id} class={`dd-row${checked ? " on" : ""}`}>
              <button
                type="button"
                class="dd-pick"
                data-keep-open="true"
                aria-pressed={checked}
                onClick={() => props.onToggleTag(t.id)}
              >
                <span class={`dd-chk-box${checked ? " on" : ""}`}>
                  {checked && "✓"}
                </span>
                <span class="dot" style={{ background: PALETTE[t.color] }} />
                <span class="dd-name">{t.name}</span>
              </button>
              <div class="dd-actions">
                <button
                  type="button"
                  class="dd-icon-btn"
                  title={`Edit ${t.name}`}
                  aria-label={`Edit ${t.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onEdit();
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
                    <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="dd-icon-btn dd-del-btn"
                  title={`Delete ${t.name}`}
                  aria-label={`Delete ${t.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onDelete(t.id);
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
        })
      )}
      <button type="button" class="dd-item dd-new" onClick={props.onNew}>
        + New tag
      </button>
    </Dropdown>
  );
}
