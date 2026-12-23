// Settings › Finance Lists (doc 25, Phase B3; only when VITE_VS_ELT_FORMS=true).
// The bank conditions and decline reasons offered when a bank decision is
// recorded on Sales Order › Finance Application. Editable by Settings editors
// (admin); defaults from the WesBank sample letters, without names.
// Recorded outcomes keep the wording they were recorded with.

import { ListChecks, Ban } from "lucide-react";
import { PageHeader, Notice } from "../components/ui";
import { ListEditor } from "../components/ListEditor";
import { useFinanceLists } from "../data/financeListsSettings";
import { DEFAULT_DECLINE_REASONS, DEFAULT_FINANCE_CONDITIONS, LIMITS } from "../data/financeDetails";

export function FinanceLists() {
  const { conditions, declineReasons, saveConditions, saveDeclineReasons } = useFinanceLists();
  return (
    <>
      <PageHeader />
      <Notice tone="info" className="mb-5">
        Offered when a bank decision is recorded on Sales Order › Finance Application. Changes save as you make them and apply to the next decision recorded;
        decisions already recorded keep the wording they were recorded with. Defaults come from the WesBank sample letters.
      </Notice>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <ListEditor title="Approval conditions" icon={ListChecks} items={conditions} defaults={DEFAULT_FINANCE_CONDITIONS} maxLabel={LIMITS.conditionLabel}
          onSave={saveConditions} inputId="fl-condition" placeholder="e.g. Signed instalment sale agreement" />
        <ListEditor title="Decline reasons" icon={Ban} items={declineReasons} defaults={DEFAULT_DECLINE_REASONS} maxLabel={LIMITS.reason}
          onSave={saveDeclineReasons} inputId="fl-reason" placeholder="e.g. Insufficient bank statements" />
      </div>
    </>
  );
}
