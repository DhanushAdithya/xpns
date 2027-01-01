import { useMemo } from "preact/hooks";
import { todayRef } from "./state/dates";
import { Header } from "./components/Header";
import { TagSelect } from "./components/TagSelect";
import { YearSelect } from "./components/YearSelect";
import { MidChart } from "./components/MidChart";
import { MonthTabs } from "./components/MonthTabs";
import { EntryList } from "./components/EntryList";
import { SettingsSheet } from "./components/SettingsSheet";
import { TagSheet } from "./components/TagSheet";
import { BankSheet } from "./components/BankSheet";
import { BankStatSheet } from "./components/BankStatSheet";
import { SearchSheet } from "./components/SearchSheet";
import { Toast } from "./components/Toast";
import { getBankCurrentBalance, useStore } from "./state/store";
import { formatMoney } from "./ui/i18n";

export function App() {
  const ui = useStore();
  const today = todayRef();
  const { bankTotal, hasBankAmount } = useMemo(() => {
    let total = 0;
    let hasAny = false;
    for (const b of ui.banks) {
      const current = getBankCurrentBalance(b, ui.entries);
      total += current;
      if (current !== 0 || b.balance !== 0) {
        hasAny = true;
      }
    }
    return { bankTotal: total, hasBankAmount: hasAny };
  }, [ui.banks, ui.entries]);

  return (
    <>
      <Header
        showAppSwitcher={ui.settings.showAppSwitcher}
        onSearch={() => ui.setSheet(ui.sheet === "search" ? null : "search")}
        onBanks={() => ui.setSheet(ui.sheet === "banks" ? null : "banks")}
        onGear={() => ui.setSheet(ui.sheet === "settings" ? null : "settings")}
      />

      <main class="wrap">
        <section class="row1">
          <div class="row1-left">
            <TagSelect
              tags={ui.tags}
              selectedTagIds={ui.selectedTagIds}
              filterMode={ui.filterMode}
              onToggleTag={ui.toggleTagFilter}
              onSelectAllTags={ui.selectAllTags}
              onDelete={ui.deleteTag}
              onEdit={() => ui.setSheet("tags")}
              onNew={() => ui.setSheet("tags")}
            />
            <button
              type="button"
              class={`all-btn${ui.filterMode === "all" ? " on" : ""}`}
              onClick={ui.toggleAll}
              aria-pressed={ui.filterMode === "all"}
              aria-label={
                ui.filterMode === "all"
                  ? "Show tag colors"
                  : "Show all earned and spent"
              }
              title={
                ui.filterMode === "all"
                  ? "Showing earned & spent (click to show tag colors)"
                  : "Show all earned & spent"
              }
            >
              All
            </button>
          </div>

          <div class="row1-right">
            {hasBankAmount && (
              <button
                type="button"
                class={`bank-total-btn${bankTotal < 0 ? " neg" : ""}${ui.sheet === "stats" ? " on" : ""}`}
                onClick={() =>
                  ui.setSheet(ui.sheet === "stats" ? null : "stats")
                }
                aria-expanded={ui.sheet === "stats"}
                aria-label={`Total bank balance: ${formatMoney(bankTotal, ui.settings.currency, ui.settings.privacy)}`}
                title="View bank balance stats"
              >
                {formatMoney(
                  bankTotal,
                  ui.settings.currency,
                  ui.settings.privacy,
                )}
              </button>
            )}
            <button
              type="button"
              class="today-btn"
              onClick={ui.jumpToday}
              aria-label="Jump to today"
              title="Jump to today"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="18" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
                <text
                  x="12"
                  y="16"
                  text-anchor="middle"
                  dominant-baseline="central"
                  fill="currentColor"
                  stroke="none"
                  font-size="9"
                  font-weight="700"
                  font-family="system-ui, -apple-system, sans-serif"
                >
                  {today.d}
                </text>
              </svg>
            </button>
            <YearSelect year={ui.year} onSet={ui.setYear} />
          </div>
        </section>

        <MidChart
          year={ui.year}
          month={ui.month}
          entries={ui.entries}
          tags={ui.tags}
          selectedTagIds={ui.selectedTagIds}
          filterMode={ui.filterMode}
          chartVariant={ui.settings.chartVariant}
          chartFrequency={ui.settings.chartFrequency}
          amountFormat={ui.settings.amountFormat}
          currency={ui.settings.currency}
          privacy={ui.settings.privacy}
          onSelectMonth={ui.setMonth}
          onSelectYear={ui.setYear}
          onSelectTag={ui.selectLegendTag}
        />

        <MonthTabs month={ui.month} onSet={ui.setMonth} />

        <EntryList
          year={ui.year}
          month={ui.month}
          tags={ui.tags}
          banks={ui.banks}
          defaultBankId={ui.settings.defaultBankId}
          templates={ui.templates}
          recurring={ui.recurring}
          selectedTagIds={ui.selectedTagIds}
          filterMode={ui.filterMode}
          entries={ui.entries}
          currency={ui.settings.currency}
          amountFormat={ui.settings.amountFormat}
          privacy={ui.settings.privacy}
          onPrevMonth={ui.prevMonth}
          onNextMonth={ui.nextMonth}
          onAddEntry={ui.addEntry}
          onAddTemplate={ui.addTemplate}
          onUpdateTemplate={ui.updateTemplate}
          onDeleteTemplate={ui.deleteTemplate}
          onAddRecurring={ui.addRecurring}
          onUpdateRecurring={ui.updateRecurring}
          onDeleteRecurring={ui.deleteRecurring}
          onSyncRecurring={ui.syncRecurringForMonth}
          onSkipRecurring={ui.skipRecurringForMonth}
          onUpdateEntry={ui.updateEntry}
          onBulkUpdateEntries={ui.bulkUpdateEntries}
          onMergeEntriesAsTransfer={ui.mergeEntriesAsTransfer}
          onDeleteEntry={ui.deleteEntry}
          onSelectYearMonth={(y, m) => {
            ui.setYear(y);
            ui.setMonth(m);
          }}
        />
      </main>

      <SettingsSheet
        open={ui.sheet === "settings"}
        settings={ui.settings}
        tags={ui.tags}
        banks={ui.banks}
        entries={ui.entries}
        onSet={ui.setSetting}
        onClose={() => ui.setSheet(null)}
        onExportJson={ui.exportJson}
        onExportCsv={ui.exportCsv}
        onImportJson={ui.importJson}
        onDeleteAllData={ui.deleteAllData}
        canInstall={ui.canInstall}
        onInstall={ui.installApp}
        syncConfig={ui.syncConfig}
        syncStatus={ui.syncStatus}
        syncError={ui.syncError}
        onSetupSync={ui.setupSync}
        onPairSync={ui.pairSync}
        onSyncNow={ui.syncNow}
        onDisconnectSync={ui.disconnectSync}
      />

      <TagSheet
        open={ui.sheet === "tags"}
        tags={ui.tags}
        onClose={() => ui.setSheet(null)}
        onCreate={ui.createTag}
        onUpdate={ui.updateTag}
        onDelete={ui.deleteTag}
        onReorder={ui.reorderTag}
      />

      <BankSheet
        open={ui.sheet === "banks"}
        banks={ui.banks}
        entries={ui.entries}
        defaultBankId={ui.settings.defaultBankId}
        currency={ui.settings.currency}
        privacy={ui.settings.privacy}
        onClose={() => ui.setSheet(null)}
        onAdd={ui.addBank}
        onUpdate={ui.updateBank}
        onSetDefault={ui.setDefaultBank}
        onDelete={ui.deleteBank}
      />

      <BankStatSheet
        open={ui.sheet === "stats"}
        banks={ui.banks}
        entries={ui.entries}
        currency={ui.settings.currency}
        privacy={ui.settings.privacy}
        onClose={() => ui.setSheet(null)}
        onManageBanks={() => ui.setSheet("banks")}
      />

      <SearchSheet
        open={ui.sheet === "search"}
        entries={ui.entries}
        tags={ui.tags}
        banks={ui.banks}
        currency={ui.settings.currency}
        privacy={ui.settings.privacy}
        onClose={() => ui.setSheet(null)}
        onSelectYearMonth={(y, m) => {
          ui.setYear(y);
          ui.setMonth(m);
        }}
        onDeleteEntry={ui.deleteEntry}
      />

      <Toast toast={ui.toast} onDismiss={ui.dismissToast} />
    </>
  );
}
