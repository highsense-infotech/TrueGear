// Doc 25 Phase B3 — finance outcome details on Sales Order › Finance
// Application (only when VITE_VS_ELT_FORMS=true). Recording only:
//  - extra fields in the bank decision dialog (finance house, dates, amounts,
//    conditions, decline reasons), validated for shape only;
//  - amount mismatches show a highlighted warning and never block;
//  - the outcome's details with an expiry badge (blocking is Phase C3) and
//    conditions ticked one at a time (who / when recorded by the server).
// No letter upload: documents / KYC stay off.

import { useState } from "react";
import { AlertTriangle, CalendarClock, Check, ListChecks } from "lucide-react";
import { cn } from "../../../components/utils/cn";
import { Badge, Card, Field, FormGrid, KeyValueGrid, Notice, TextArea, TextInput } from "../components/ui";
import { previewToast } from "../components/helpers";
import { tickFinanceCondition } from "../../../api/vehicleSales.api";
import { salesStore, today, type Deal } from "../data/store";
import { fmtDate } from "../data/mock";
import {
  AMOUNT_KEYS, AMOUNT_LABELS, LIMITS, amountWarnings, defaultExpiry, expiryStatus, parseAmount,
  type DecisionKind, type DetailsForm, type FinanceAmounts, type FinanceListItem, type FinanceOutcomeDetails,
} from "../data/financeDetails";

const box = "accent-[#ff4f31] w-4 h-4 shrink-0";

/** The figures typed so far, for live warnings (malformed entries are left out). */
function typedAmounts(form: DetailsForm): FinanceAmounts {
  const out: FinanceAmounts = {};
  for (const k of AMOUNT_KEYS) {
    const v = parseAmount(form.amounts[k] ?? "");
    if (v !== null && !Number.isNaN(v)) out[k] = v;
  }
  return out;
}

export function AmountWarnings({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={14} /> Figures to check — the outcome is still saved as typed</p>
      <ul className="list-disc pl-5 mt-1 space-y-0.5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
    </div>
  );
}

export function DecisionDetailsFields({ decision, form, setForm, errors, conditions, declineReasons, dealTotal, fmt }: {
  decision: DecisionKind;
  form: DetailsForm;
  setForm: (f: DetailsForm) => void;
  errors: Record<string, string>;
  conditions: FinanceListItem[];
  declineReasons: FinanceListItem[];
  dealTotal: number;
  fmt: (n: number) => string;
}) {
  const declined = decision === "Declined";
  const set = <K extends keyof DetailsForm>(k: K, v: DetailsForm[K]) => setForm({ ...form, [k]: v });
  const warnings = amountWarnings(typedAmounts(form), dealTotal, fmt);
  const shownConditions = conditions.filter((c) => c.active || form.conditions[c.id]);
  const pickable = declineReasons.filter((r) => r.active);

  return (
    <div className="space-y-4 border-t border-[#f0f0f0] pt-4" data-testid="finance-details-fields">
      <p className="text-[12px] font-semibold text-[#999] uppercase tracking-wide">Bank letter details</p>
      <FormGrid>
        <Field label="Finance house" error={errors.financeHouse} htmlFor="fin-house">
          <TextInput id="fin-house" value={form.financeHouse} maxLength={LIMITS.financeHouse} onChange={(e) => set("financeHouse", e.target.value)} error={!!errors.financeHouse} />
        </Field>
        <Field label="Decision date" error={errors.decisionDate} htmlFor="fin-decided">
          <TextInput id="fin-decided" type="date" value={form.decisionDate} onChange={(e) => set("decisionDate", e.target.value)} error={!!errors.decisionDate} />
        </Field>
        {!declined && (
          <Field label="Approval expires" error={errors.expiryDate} htmlFor="fin-expiry"
            hint={form.expiryDate ? "Typed from the bank letter" : "Default: decision date + 7 days"}>
            <TextInput id="fin-expiry" type="date" value={form.expiryDate || defaultExpiry(form.decisionDate)} min={form.decisionDate || undefined}
              onChange={(e) => set("expiryDate", e.target.value === defaultExpiry(form.decisionDate) ? "" : e.target.value)} error={!!errors.expiryDate} />
          </Field>
        )}
      </FormGrid>

      <div>
        <p className="text-[13px] font-medium text-[#333] mb-2">Amounts on the bank letter</p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {AMOUNT_KEYS.map((k) => (
            <Field key={k} label={AMOUNT_LABELS[k]} error={errors[`amounts.${k}`]} htmlFor={`fin-amt-${k}`}>
              <TextInput id={`fin-amt-${k}`} inputMode="decimal" value={form.amounts[k]} placeholder="0.00"
                onChange={(e) => set("amounts", { ...form.amounts, [k]: e.target.value })} error={!!errors[`amounts.${k}`]} />
            </Field>
          ))}
        </div>
        <div className="mt-2"><AmountWarnings warnings={warnings} /></div>
      </div>

      {!declined && (
        <div>
          <p className="text-[13px] font-medium text-[#333] mb-1">Conditions on the approval</p>
          <p className="text-[11px] text-[#999] mb-2">Untick “On letter” for conditions the bank did not set. Tick “Met” for those already met; the rest can be ticked later.</p>
          {shownConditions.length === 0 ? <p className="text-[12px] text-[#999]">No conditions in Settings › Finance Lists.</p> : (
            <ul className="border border-[#e5e7eb] rounded-lg divide-y divide-[#f0f0f0]">
              {shownConditions.map((c) => {
                const v = form.conditions[c.id] ?? { included: false, done: false };
                const setC = (patch: Partial<typeof v>) => set("conditions", { ...form.conditions, [c.id]: { ...v, ...patch } });
                return (
                  <li key={c.id} className={cn("flex items-center gap-3 px-3 py-1.5 text-[12px]", !v.included && "bg-[#fafafa]")}>
                    <span className={cn("flex-1", v.included ? "text-[#333]" : "text-[#aaa] line-through")}>{c.label}</span>
                    <label className="flex items-center gap-1 text-[#555] cursor-pointer whitespace-nowrap">
                      <input type="checkbox" className={box} checked={v.included} onChange={(e) => setC({ included: e.target.checked, done: e.target.checked && v.done })} aria-label={`${c.label}: on letter`} /> On letter
                    </label>
                    <label className={cn("flex items-center gap-1 whitespace-nowrap", v.included ? "text-[#555] cursor-pointer" : "text-[#ccc]")}>
                      <input type="checkbox" className={box} disabled={!v.included} checked={v.done} onChange={(e) => setC({ done: e.target.checked })} aria-label={`${c.label}: met`} /> Met
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {errors.conditions && <p className="text-[12px] text-[#FE2B73] mt-1">{errors.conditions}</p>}
        </div>
      )}

      {declined && (
        <div>
          <p className="text-[13px] font-medium text-[#333] mb-2">Decline reasons</p>
          <ul className="space-y-1.5 mb-3">
            {pickable.map((r) => (
              <li key={r.id}>
                <label className="flex items-center gap-2 text-[12px] text-[#333] cursor-pointer">
                  <input type="checkbox" className={box} checked={form.declineReasons.includes(r.label)}
                    onChange={(e) => set("declineReasons", e.target.checked ? [...form.declineReasons, r.label] : form.declineReasons.filter((x) => x !== r.label))} />
                  {r.label}
                </label>
              </li>
            ))}
            {pickable.length === 0 && <li className="text-[12px] text-[#999]">No decline reasons in Settings › Finance Lists.</li>}
          </ul>
          <Field label="Other reason / bank's note" error={errors.declineNote} htmlFor="fin-decline-note">
            <TextArea id="fin-decline-note" value={form.declineNote} maxLength={LIMITS.declineNote} onChange={(e) => set("declineNote", e.target.value)} />
          </Field>
        </div>
      )}
    </div>
  );
}

export function ExpiryBadge({ expiryDate }: { expiryDate: string | null | undefined }) {
  const s = expiryStatus(expiryDate, today());
  return <Badge tone={s.tone}><CalendarClock size={11} /> {s.label}</Badge>;
}

/** The current outcome's details: expiry badge, amounts (with warnings), conditions to tick, decline reasons. */
export function OutcomeDetailsCard({ deal, details, outcomeId, dealTotal, fmt, canTick }: {
  deal: Deal;
  details: FinanceOutcomeDetails;
  outcomeId: string;
  dealTotal: number;
  fmt: (n: number) => string;
  canTick: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const approval = details.expiryDate !== null;
  const amounts = details.amounts ?? {};
  const shown = AMOUNT_KEYS.filter((k) => typeof amounts[k] === "number");
  const met = details.conditions.filter((c) => c.done).length;
  const closed = deal.status === "Cancelled" || deal.status === "Cancellation requested";

  const tick = async (conditionId: string, done: boolean) => {
    setBusy(conditionId);
    setError("");
    try {
      const res = await tickFinanceCondition(deal.id, { outcomeId, conditionId, done });
      if (!res.success) throw new Error(res.error?.message || "Not recorded");
      previewToast(done ? "Condition ticked" : "Condition reopened");
      await salesStore.hydrate();
    } catch (err) {
      setError((err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? (err as Error)?.message ?? "Not recorded");
      if ((err as { response?: { status?: number } })?.response?.status === 409) void salesStore.hydrate();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Bank letter details" icon={ListChecks} subtitle="Recorded with the bank's decision." actions={approval ? <ExpiryBadge expiryDate={details.expiryDate} /> : undefined}>
      <div className="space-y-4" data-testid="finance-outcome-details">
        <KeyValueGrid cols={2} items={[
          { label: "Finance house", value: details.financeHouse || "—" },
          { label: "Decision date", value: fmtDate(details.decisionDate) },
          ...(approval ? [{ label: "Expires", value: <>{fmtDate(details.expiryDate!)}{details.expiryDefaulted && <span className="text-[11px] text-[#999]"> (default +7 days)</span>}</> }] : []),
        ]} />
        {shown.length > 0 && (
          <div>
            <dl className="text-[12px] divide-y divide-[#f5f5f5]">
              {shown.map((k) => (
                <div key={k} className="flex justify-between py-1"><dt className="text-[#666]">{AMOUNT_LABELS[k]}</dt><dd className="text-[#333] tabular-nums">{fmt(amounts[k] as number)}</dd></div>
              ))}
            </dl>
            <div className="mt-2"><AmountWarnings warnings={amountWarnings(amounts, dealTotal, fmt)} /></div>
          </div>
        )}
        {approval && details.conditions.length > 0 && (
          <div>
            <p className="text-[12px] font-semibold text-[#333] mb-1.5">Conditions · {met} of {details.conditions.length} met</p>
            <ul className="space-y-1.5">
              {details.conditions.map((c) => (
                <li key={c.id} className="flex items-start gap-2 text-[12px]">
                  <input type="checkbox" className={cn(box, "mt-0.5")} checked={c.done} disabled={!canTick || closed || busy !== null}
                    onChange={(e) => tick(c.id, e.target.checked)} aria-label={c.label} />
                  <span className="flex-1">
                    <span className={c.done ? "text-[#333]" : "text-[#555]"}>{c.label}</span>
                    {c.done && c.byName && c.at && <span className="block text-[11px] text-[#999]"><Check size={10} className="inline" /> {c.byName} · {c.at.slice(0, 16).replace("T", " ")}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {!canTick && <p className="text-[11px] text-[#999] mt-1.5">Only Sales Order users can tick conditions.</p>}
          </div>
        )}
        {!approval && (details.declineReasons.length > 0 || details.declineNote) && (
          <div className="text-[12px]">
            <p className="font-semibold text-[#333] mb-1">Decline reasons</p>
            <ul className="list-disc pl-5 text-[#555]">{details.declineReasons.map((r) => <li key={r}>{r}</li>)}</ul>
            {details.declineNote && <p className="text-[#555] mt-1">{details.declineNote}</p>}
          </div>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
      </div>
    </Card>
  );
}
