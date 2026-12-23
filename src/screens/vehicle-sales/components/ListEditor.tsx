// Editable settings list (label + on/off), saved as a whole on every change.
// Moved unchanged out of modules/FinanceLists.tsx (doc 25 B3) so Settings ›
// Quote Applications (B01) can use it too; the remove-dialog note is a prop
// whose default is the Finance Lists wording.

import { useState } from "react";
import { Plus, Trash2, RotateCcw, type LucideIcon } from "lucide-react";
import { cn } from "../../../components/utils/cn";
import { Card, SmallButton, PrimaryButton, Field, TextInput, Toggle, EmptyState, ConfirmDialog, Badge } from "./ui";
import { previewToast } from "./helpers";
import { addListItem, missingDefaults, type FinanceListItem } from "../data/financeDetails";

export function ListEditor({ title, icon, items, defaults, maxLabel, onSave, inputId, placeholder, removeNote = "Outcomes already recorded keep it." }: {
  title: string; icon: LucideIcon; items: FinanceListItem[]; defaults: FinanceListItem[]; maxLabel: number;
  onSave: (l: FinanceListItem[]) => void; inputId: string; placeholder: string;
  /** Shown in the remove dialog (B01: also used by Settings › Quote Applications). */
  removeNote?: string;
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
        message={<>Remove “{removing?.label}”? {removeNote} To hide it for now, switch it off instead.</>}
      />
    </Card>
  );
}
