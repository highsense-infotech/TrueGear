// Settings › Finance Lists (doc 25, Phase B3; only when VITE_VS_ELT_FORMS=true).
// The bank conditions and decline reasons offered when a bank decision is
// recorded on Sales Order › Finance Application. Editable by Settings editors
// (admin); defaults from the WesBank sample letters, without names.
// Recorded outcomes keep the wording they were recorded with.

import { useState } from "react";
import { Plus, Trash2, RotateCcw, ListChecks, Ban } from "lucide-react";
import { cn } from "../../../components/utils/cn";
import { PageHeader, Card, SmallButton, PrimaryButton, Field, TextInput, Notice, Toggle, EmptyState, ConfirmDialog, Badge } from "../components/ui";
import { previewToast } from "../components/helpers";
import { useFinanceLists } from "../data/financeListsSettings";
import {
  DEFAULT_DECLINE_REASONS, DEFAULT_FINANCE_CONDITIONS, LIMITS, addListItem, missingDefaults, type FinanceListItem,
} from "../data/financeDetails";

function ListEditor({ title, icon, items, defaults, maxLabel, onSave, inputId, placeholder }: {
  title: string; icon: typeof ListChecks; items: FinanceListItem[]; defaults: FinanceListItem[]; maxLabel: number;
  onSave: (l: FinanceListItem[]) => void; inputId: string; placeholder: string;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<FinanceListItem | null>(null);
  const missing = missingDefaults(items, defaults);

  const add = () => {
    const r = addListItem(items, draft, maxLabel);
    if ("error" in r) return setError(r.error);
    onSave(r.next);
    setDraft("");
    previewToast(`${title}: item added`);
  };

  return (
    <Card
      title={title}
      icon={icon}
      subtitle={`${items.filter((i) => i.active).length} active · ${items.length} in all`}
      actions={missing.length ? <SmallButton icon={RotateCcw} onClick={() => { onSave([...items, ...missing]); previewToast(`${missing.length} default item(s) restored`); }}>Restore {missing.length} default(s)</SmallButton> : undefined}
    >
      {items.length === 0 ? <EmptyState icon={icon} title="No items" message="Add the first item below." /> : (
        <ul className="border border-[#e5e7eb] rounded-lg divide-y divide-[#f0f0f0] mb-4">
          {items.map((i) => (
            <li key={i.id} className={cn("flex items-center gap-3 px-3 py-2", !i.active && "bg-[#fafafa]")}>
              <p className={cn("flex-1 text-[13px]", i.active ? "text-[#333]" : "text-[#999] line-through")}>{i.label}</p>
              {defaults.some((d) => d.id === i.id) && <Badge tone="gray">Default</Badge>}
              <Toggle label={`${i.label} active`} checked={i.active} onChange={(v) => onSave(items.map((x) => (x.id === i.id ? { ...x, active: v } : x)))} />
              <SmallButton variant="ghost" icon={Trash2} aria-label={`Remove ${i.label}`} onClick={() => setRemoving(i)} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        <Field label="Add item" error={error} htmlFor={inputId} className="flex-1">
          <TextInput id={inputId} value={draft} maxLength={maxLabel} placeholder={placeholder} error={!!error}
            onChange={(e) => { setDraft(e.target.value); setError(""); }} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        </Field>
        <PrimaryButton icon={Plus} onClick={add}>Add</PrimaryButton>
      </div>
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => { if (removing) onSave(items.filter((x) => x.id !== removing.id)); setRemoving(null); previewToast("Item removed"); }}
        danger
        title="Remove item"
        confirmLabel="Remove"
        message={<>Remove “{removing?.label}”? Outcomes already recorded keep it. To hide it for now, switch it off instead.</>}
      />
    </Card>
  );
}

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
