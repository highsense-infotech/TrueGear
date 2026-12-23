// Settings › Handover Steps (B08, doc 43; only when VITE_VS_GATE_PASS_RULES=true).
// The items of handover steps (a) condition, (b) features, (c) warranty and
// service, (d) driver training — answered in that order on Handover ›
// Handover Checklist, then the observations and (e) the recipient's signature
// and photo. Saved as settings.handoverSteps (Settings write; the server
// checks the shape: every step keeps at least one active item). A handover
// already started keeps the items it started with. The starting items are
// examples — replace them when ELT answers (ELT-11-2…5 are content).

import { ClipboardCheck } from "lucide-react";
import { PageHeader, Notice } from "../components/ui";
import { usePersistentState } from "../data/store";
import type { FinanceListItem } from "../data/financeDetails";
import { DEFAULT_HANDOVER_STEPS, HANDOVER_STEPS, HANDOVER_STEPS_KEY, HANDOVER_STEP_LABELS, readHandoverSteps, type HandoverStep } from "../data/gatePass";
import { ListEditor } from "../components/ListEditor";

export function HandoverSteps() {
  const [stored, save] = usePersistentState<unknown>(HANDOVER_STEPS_KEY, null);
  const cfg = readHandoverSteps(stored);
  const saveStep = (step: HandoverStep, list: FinanceListItem[]) => save({ ...cfg, [step]: list });
  return (
    <>
      <PageHeader />
      <Notice tone="warning" className="mb-5" title="Replace when ELT answers">
        Every active item must be answered (Yes / No) in order before the observations and the recipient&apos;s signature and photo. Each step keeps at least one
        active item. A handover already started keeps the items it started with. The starting items are examples.
      </Notice>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {HANDOVER_STEPS.map((step) => (
          <ListEditor key={step} title={HANDOVER_STEP_LABELS[step]} icon={ClipboardCheck} items={cfg[step]} defaults={DEFAULT_HANDOVER_STEPS[step]} maxLabel={160}
            onSave={(l: FinanceListItem[]) => saveStep(step, l)} inputId={`hs-${step}`} placeholder="e.g. Tyres and spare checked with the customer"
            removeNote="Handovers already started keep it." />
        ))}
      </div>
    </>
  );
}
