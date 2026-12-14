import { useMemo, useState } from "preact/hooks";
import {
  getBankCurrentBalance,
  type BankAccount,
  type Entry,
} from "../state/store";
import { formatMoney } from "../ui/i18n";

export function BankSheet(props: {
  open: boolean;
  banks: BankAccount[];
  entries: Entry[];
  defaultBankId: string | null;
  currency: string;
  privacy: boolean;
  onClose: () => void;
  onAdd: (name: string, balance: number) => void;
  onUpdate: (
    id: string,
    patch: { name?: string; balance?: number; checkpointDate?: string },
  ) => void;
  onSetDefault: (id: string | null) => void;
  onDelete: (id: string) => void;
}) {
  if (!props.open) return null;

  const [newName, setNewName] = useState("");
  const [newBalance, setNewBalance] = useState("");

  const balances = useMemo(
    () =>
      props.banks.map((b) => ({
        bank: b,
        current: getBankCurrentBalance(b, props.entries),
      })),
    [props.banks, props.entries],
  );

  const totalBalance = useMemo(
    () => balances.reduce((sum, row) => sum + row.current, 0),
    [balances],
  );

  const handleCreate = (e?: Event) => {
    e?.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const val = newBalance.trim() === "" ? 0 : parseFloat(newBalance);
    props.onAdd(trimmed, Number.isFinite(val) ? val : 0);
    setNewName("");
    setNewBalance("");
  };

  return (
    <>
      <div class="ovl" onClick={props.onClose} />
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Bank Balances"
      >
        <div class="sh-head">
          <b>Banks</b>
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
              <input
                type="text"
                class="sh-input"
                placeholder="Bank name or label..."
                maxLength={40}
                aria-label="Bank name"
                value={newName}
                onInput={(e) =>
                  setNewName((e.target as HTMLInputElement).value)
                }
                autoFocus
              />
              <div class="xp-amount-wrap sh-bank-bal-wrap">
                <span class="xp-curr">{props.currency}</span>
                <input
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  class="sh-input xp-amount-input"
                  placeholder="0.00"
                  aria-label="Bank balance"
                  value={newBalance}
                  onInput={(e) =>
                    setNewBalance((e.target as HTMLInputElement).value)
                  }
                />
              </div>
              <button
                type="submit"
                class="sh-btn-add"
                disabled={!newName.trim()}
              >
                Add
              </button>
            </div>
          </form>

          <div class="sh-groups-list">
            {balances.length === 0 ? (
              <div class="sh-empty">
                No banks yet. Add a bank or account above.
              </div>
            ) : (
              balances.map(({ bank: b, current }) => {
                const isDefault = props.defaultBankId === b.id;
                const hasDelta = current !== b.balance;
                return (
                  <div key={b.id} class="sh-group-card">
                    <div class="sh-group-row">
                      <input
                        type="text"
                        class="sh-input-name"
                        value={b.name}
                        maxLength={40}
                        aria-label={`Bank name for ${b.name}`}
                        onChange={(e) => {
                          const v = (e.target as HTMLInputElement).value.trim();
                          if (v && v !== b.name) {
                            props.onUpdate(b.id, { name: v });
                          }
                        }}
                      />
                      <div class="xp-amount-wrap sh-bank-bal-row">
                        <span class="xp-curr">{props.currency}</span>
                        {props.privacy ? (
                          <div
                            class="sh-input xp-amount-input sh-bank-bal-input xp-masked-val"
                            aria-label={`Balance hidden for ${b.name}`}
                          >
                            {formatMoney(current, "", true)}
                          </div>
                        ) : (
                          <input
                            type="number"
                            step="0.01"
                            inputMode="decimal"
                            class="sh-input xp-amount-input sh-bank-bal-input"
                            aria-label={`Balance for ${b.name}`}
                            value={current}
                            onChange={(e) => {
                              const v = parseFloat(
                                (e.target as HTMLInputElement).value,
                              );
                              const nextVal = Number.isFinite(v)
                                ? Math.round(v * 100) / 100
                                : 0;
                              if (nextVal !== current) {
                                props.onUpdate(b.id, { balance: nextVal });
                              }
                            }}
                          />
                        )}
                      </div>
                      <button
                        type="button"
                        class={`sh-default-btn${isDefault ? " on" : ""}`}
                        aria-pressed={isDefault}
                        title={
                          isDefault ? "Default bank" : "Set as default bank"
                        }
                        onClick={() =>
                          props.onSetDefault(isDefault ? null : b.id)
                        }
                      >
                        Default
                      </button>
                      <button
                        type="button"
                        class="sh-icon-act sh-del"
                        aria-label={`Delete ${b.name}`}
                        title="Delete bank"
                        onClick={() => props.onDelete(b.id)}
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
                    <div class="sh-bank-meta">
                      <label class="sh-bank-date-wrap">
                        <span>Since</span>
                        <input
                          type="date"
                          class="sh-bank-date"
                          aria-label={`Checkpoint date for ${b.name}`}
                          value={b.checkpointDate}
                          onChange={(e) => {
                            const val = (e.target as HTMLInputElement).value;
                            if (val && val !== b.checkpointDate) {
                              props.onUpdate(b.id, { checkpointDate: val });
                            }
                          }}
                        />
                      </label>
                      {hasDelta && (
                        <span class="sh-bank-cp">
                          Checkpoint:{" "}
                          {formatMoney(
                            b.balance,
                            props.currency,
                            props.privacy,
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div class="sh-row sh-last sh-bank-total-row">
            <span>Total</span>
            <b class="sh-bank-total-val">
              {formatMoney(totalBalance, props.currency, props.privacy)}
            </b>
          </div>
        </div>
      </div>
    </>
  );
}
