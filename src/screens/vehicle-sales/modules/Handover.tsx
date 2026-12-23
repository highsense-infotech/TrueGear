// Module 10 — Delivery / Handover. Vehicles enter the handover queue when their
// Evolve invoice is recorded (Sale Status & Invoice). A vehicle with an open
// Body Building job stays locked until it is back and passes the return check.
// PDI is outside the Vehicle Sales scope (BRD §1) and never blocks handover or
// the gate pass; the Pre-Delivery Check screen remains as an optional record.
// The handover checklist is the Delivery template from Settings › Checklists;
// its photos and the customer signature are stored on the server.

import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Wrench, UserCheck, ShieldCheck, Droplets, Check, Lock, Unlock, Ticket, DoorOpen, CircleCheck, KeyRound, ClipboardCheck, Car, Receipt, Printer,
} from "lucide-react";
import { ELT_FORMS_ENABLED, GATE_PASS_RULES_ENABLED, QUOTE_DEAL_RULES_ENABLED } from "../featureFlags";
import { NO_SNAPSHOT_FIGURE_NOTE } from "../data/quoteTotals";
import {
  HANDOVER_STEPS, HANDOVER_STEPS_KEY, HANDOVER_STEP_LABELS, canAnswer, captureLabel, checklistView, countedPayments, itemsFrom, passState,
  readHandoverSteps, reasonsOf,
} from "../data/gatePass";
import { useSalesAccess } from "../access";
import { EXTERIOR_YES_MEANS, isEltExteriorItem } from "../data/deliveryReceipt";
import SignaturePad from "../../../components/common/SignaturePad";
import { cn } from "../../../components/utils/cn";
import { useCurrency } from "../../../context/CurrencyContext";
import {
  PageHeader, Card, KpiGrid, KpiCard, Toolbar, SearchInput, FilterSelect, DataTable, StatusBadge, SmallButton,
  PrimaryButton, Field, TextArea, KeyValueGrid, Notice, EmptyState, Badge, ProgressBar, ConfirmDialog,
  SelectInput, TextInput, type Column,
} from "../components/ui";
import { currentUserName, previewToast } from "../components/helpers";
import { StoredPhotoSlot, StoredSignature } from "../components/StoredFiles";
import { NOT_STORED, storeSignature, type StoredFile } from "../components/files";
import { usePrivateDocuments } from "../components/usePrivateDocuments";
import { useChecklistTemplate, byCategory, type CheckItem } from "../data/salesSettings";
import { screenPath } from "../registry";
import { ACCESSORIES, FI_PRODUCTS, MAINTENANCE_PLANS, ON_ROAD, PDI_STAGES, BRANCHES, fmtDate } from "../data/mock";
import { EvolveLiveCard } from "../components/evolve";
import { listEvolveReadyForCollection } from "../../../api/vehicleSalesEvolve.api";
import { issueGatePass, recordHandoverStep, redeemGatePass, voidGatePass, type HandoverStepBody } from "../../../api/vehicleSales.api";
import toast from "react-hot-toast";
import {
  salesStore, useSalesData, usePersistentState, stockByNo, customerById, dealById, openBodyJobFor,
  type Deal, type Handover,
} from "../data/store";

const STAGE_ICONS = [Wrench, UserCheck, ShieldCheck, Droplets];
const stamp = () => new Date().toISOString().slice(0, 16).replace("T", " ");

// Amount the customer owes after trade-in; mirrors the deal maths on the Sale screens.
function amountDue(deal: Deal, vatPct: number) {
  const acc = ACCESSORIES.filter((a) => deal.accessories.includes(a.code)).reduce((n, a) => n + a.price, 0);
  const fi = FI_PRODUCTS.filter((f) => deal.fi.includes(f.code)).reduce((n, f) => n + f.price, 0);
  const plan = MAINTENANCE_PLANS.find((m) => m.code === deal.maintenance)?.price ?? 0;
  const onRoad = ON_ROAD.reduce((n, o) => n + o.price, 0);
  const vehicleNet = deal.vehiclePrice - deal.discount;
  const vat = (vehicleNet + acc + plan) * (vatPct / 100);
  const tradeNet = deal.tradeIn ? deal.tradeIn.value - deal.tradeIn.settlement : 0;
  return vehicleNet + acc + fi + plan + onRoad + vat - tradeNet;
}

type PaymentState = "Paid in full" | "Finance approved" | "Deposit only" | "Not paid";

function paymentState(deal: Deal | undefined, vatPct: number): PaymentState {
  if (!deal) return "Not paid";
  if (QUOTE_DEAL_RULES_ENABLED) {
    // B05a: the server's figures replace the older browser formula (paid = counted payments; within a cent).
    const f = deal.figures;
    if (f && f.balanceDue < 0.01) return "Paid in full";
    if (deal.financeStatus === "Approved") return "Finance approved";
    return (f ? f.paid : countedPayments(deal.payments).paid) > 0 ? "Deposit only" : "Not paid";
  }
  const paid = deal.payments.reduce((n, p) => n + p.amount, 0);
  if (paid >= amountDue(deal, vatPct) - 0.5) return "Paid in full";
  if (deal.financeStatus === "Approved") return "Finance approved";
  return paid > 0 ? "Deposit only" : "Not paid";
}
const paymentOk = (s: PaymentState) => s === "Paid in full" || s === "Finance approved";

// B05 (VITE_VS_QUOTE_DEAL_RULES): the server's balance due, for information.
// Readiness and the gate pass are still decided by paymentState above (B08
// moves that to the server; "paid in full" is not redefined — ELT E-2).
// B05a: the server's figure for the deal (deals without a snapshot: the
// server's legacy figure, labelled). No browser-vs-server comparison.
function ServerBalance({ deal }: { deal?: Deal }) {
  const { formatCurrency } = useCurrency();
  if (!deal) return <span className="text-[#bbb]">—</span>;
  const f = deal.figures;
  if (!f) return <span className="text-[11px] text-[#999]" title="The server holds no amount for this deal">No server figure</span>;
  return (
    <div>
      <span className="tabular-nums">{formatCurrency(f.balanceDue)}</span>
      {f.noSnapshot && <p className="text-[11px] text-[#999]" title={NO_SNAPSHOT_FIGURE_NOTE[f.source]}>No snapshot</p>}
    </div>
  );
}
const SERVER_BALANCE_NOTE = GATE_PASS_RULES_ENABLED
  ? "Balance due and readiness come from the server. The gate pass is issued by the server when the deal is paid in full or finance is approved and the handover is complete."
  : "Balance due and the payment status come from the server's figures for each deal (deals without a line snapshot are labelled).";

// PDI is not a condition (BRD §1 — out of scope).
function readiness(h: Handover, pay: PaymentState) {
  if (h.gatePass?.redeemed) return "Delivered";
  if (openBodyJobFor(h.stockNo)) return "At body builder";
  // B08: Ready to Hand Over computed by the server (invoiced + payment condition + no pass yet).
  if (GATE_PASS_RULES_ENABLED) {
    const gate = dealById(h.dealId)?.gate;
    return gate?.readyToHandOver.ready || (h.gatePass && !h.gatePass.voided) ? "Ready" : "Not ready";
  }
  return paymentOk(pay) ? "Ready" : "Not ready";
}

// Active handovers (deal not cancelled), newest first.
function useHandovers() {
  const data = useSalesData();
  return data.handovers.filter((h) => dealById(h.dealId)?.status !== "Cancelled");
}

function NoHandovers() {
  const navigate = useNavigate();
  return (
    <EmptyState icon={Car} title="No vehicles in the handover queue" message="A vehicle joins the queue when its deal is invoiced on Sale Status & Invoice."
      action={<SmallButton variant="primary" icon={Receipt} onClick={() => navigate(screenPath("sales-invoice", "sale-status-invoice"))}>Sale status & invoice</SmallButton>} />
  );
}

function HandoverPicker({ list, value, onChange }: { list: Handover[]; value: string; onChange: (stockNo: string) => void }) {
  return (
    <Card className="mb-5">
      <Field label="Vehicle" htmlFor="ho-pick">
        <SelectInput id="ho-pick" value={value} onChange={(e) => onChange(e.target.value)}
          options={list.map((h) => ({ value: h.stockNo, label: `${h.stockNo} — ${stockByNo(h.stockNo)?.model ?? ""} · ${customerById(dealById(h.dealId)?.customerId)?.name ?? "Unknown"}${h.checklistDone ? " · handed over" : ""}` }))} />
      </Field>
    </Card>
  );
}

function useStockParam(list: Handover[], prefer?: (h: Handover) => boolean) {
  const [params, setParams] = useSearchParams();
  const selected = list.find((h) => h.stockNo === params.get("stock")) ?? (prefer && list.find(prefer)) ?? list[0];
  const select = (stockNo: string) => setParams({ stock: stockNo }, { replace: true });
  return [selected, select] as const;
}

function BodyLockNotice({ stockNo }: { stockNo: string }) {
  const navigate = useNavigate();
  const job = openBodyJobFor(stockNo);
  if (!job) return null;
  return (
    <Notice tone="danger" title={`At body builder — job ${job.id} (${job.status})`} className="mb-5"
      action={<SmallButton onClick={() => navigate(`${screenPath("body-building", "body-building-job")}?job=${job.id}`)}>Open job</SmallButton>}>
      Handover and release stay locked until the vehicle is back and passes the body building return check.
    </Notice>
  );
}

// ── Pre-Delivery Check ───────────────────────────────────────────────────────
type ItemState = "pending" | "pass" | "fail";
interface Defect { id: string; item: number; text: string; status: "Open" | "Cleared" }

const PDI_ITEMS = [
  { cat: "Exterior", item: "Paint & panels free of transport damage" },
  { cat: "Exterior", item: "All lights, indicators and hazards" },
  { cat: "Interior", item: "Infotainment, Bluetooth and reverse camera" },
  { cat: "Interior", item: "Seats, belts and airbag warning light" },
  { cat: "Mechanical", item: "Fluid levels topped up" },
  { cat: "Mechanical", item: "Tyre pressures incl. spare" },
  { cat: "Mechanical", item: "Road test — brakes, steering, noises" },
  { cat: "Accessories", item: "Fitted accessories match the deal" },
];

export function PreDeliveryCheck() {
  const navigate = useNavigate();
  const list = useHandovers();
  const [selected, select] = useStockParam(list, (h) => h.pdiStage < PDI_STAGES.length);
  return (
    <>
      <PageHeader actions={<SmallButton onClick={() => navigate(screenPath("handover", "ready-to-hand-over"))}>Ready-to-hand-over list</SmallButton>} />
      <Notice tone="info" className="mb-5" title="Optional — not part of the Vehicle Sales flow">
        Pre-delivery inspection is outside the Vehicle Sales scope (BRD §1). Anything recorded here is kept for reference only and does not block the handover or the gate pass.
      </Notice>
      {!selected ? <NoHandovers /> : (
        <>
          <HandoverPicker list={list} value={selected.stockNo} onChange={select} />
          <PdiForVehicle key={selected.stockNo} handover={selected} />
        </>
      )}
    </>
  );
}

function PdiForVehicle({ handover }: { handover: Handover }) {
  const navigate = useNavigate();
  const vehicle = stockByNo(handover.stockNo);
  const [pdi, setPdi] = usePersistentState<{ items: ItemState[]; defects: Defect[] }>(`handover.pdi.${handover.stockNo}`, { items: PDI_ITEMS.map(() => "pending"), defects: [] });
  const stage = handover.pdiStage;
  const passed = stage >= PDI_STAGES.length;
  const { items, defects } = pdi;

  const setItem = (i: number, s: ItemState) => {
    setPdi((p) => ({
      items: p.items.map((x, idx) => (idx === i ? s : x)),
      defects: s === "fail" && !p.defects.some((d) => d.item === i && d.status === "Open")
        ? [...p.defects, { id: `D-${i}-${Date.now()}`, item: i, text: PDI_ITEMS[i].item, status: "Open" }]
        : p.defects,
    }));
  };
  const clearDefect = (d: Defect) => {
    setPdi((p) => ({
      items: p.items.map((s, idx) => (idx === d.item ? "pass" : s)),
      defects: p.defects.map((x) => (x.id === d.id ? { ...x, status: "Cleared" } : x)),
    }));
  };

  const allPass = items.every((s) => s === "pass") && defects.every((d) => d.status === "Cleared");
  const atBodyBuilder = !!openBodyJobFor(handover.stockNo);

  const advance = () => {
    if (atBodyBuilder || (stage === 2 && !allPass)) return;
    salesStore.update("handovers", (h) => h.stockNo === handover.stockNo, { pdiStage: stage + 1 });
    previewToast(stage === PDI_STAGES.length - 1 ? "PDI passed" : `${PDI_STAGES[stage]} stage signed off`);
  };

  return (
    <>
      <BodyLockNotice stockNo={handover.stockNo} />
      {passed && (
        <Notice tone="success" title="PDI recorded as passed" className="mb-5" action={<SmallButton variant="primary" onClick={() => navigate(`${screenPath("handover", "handover-checklist")}?stock=${handover.stockNo}`)}>Handover checklist</SmallButton>}>
          Optional record only (job card status is not changed).
        </Notice>
      )}

      <Card title={`${handover.stockNo} · ${vehicle?.model ?? ""}`} subtitle={`VIN ${vehicle?.vin ?? "—"} · PDI job card`} className="mb-5">
        <ol className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {PDI_STAGES.map((s, i) => {
            const Icon = STAGE_ICONS[i];
            const state = i < stage ? "done" : i === stage ? "current" : "todo";
            return (
              <li key={s} className={cn("rounded-lg border px-3 py-3 flex items-center gap-3", state === "done" ? "border-green-200 bg-green-50" : state === "current" ? "border-[#ff4f31] bg-[#fff6f4]" : "border-[#e5e7eb] bg-white")}>
                <span className={cn("w-9 h-9 rounded-full flex items-center justify-center shrink-0", state === "done" ? "bg-green-500 text-white" : state === "current" ? "bg-linear-to-b from-[#ff4f31] to-[#fe2b73] text-white" : "bg-[#f3f3f3] text-[#999]")}>
                  {state === "done" ? <Check size={16} /> : <Icon size={16} />}
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#333]">{i + 1}. {s}</p>
                  <p className="text-[11px] text-[#999]">{state === "done" ? "Signed off" : state === "current" ? "In progress" : "Waiting"}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-2" title="PDI inspection checklist" icon={ClipboardCheck}>
          <ul className="divide-y divide-[#f0f0f0]">
            {PDI_ITEMS.map((it, i) => (
              <li key={it.item} className="flex items-center justify-between gap-3 py-2.5 flex-wrap">
                <div className="min-w-0">
                  <p className="text-[13px] text-[#333]">{it.item}</p>
                  <p className="text-[11px] text-[#999]">{it.cat}</p>
                </div>
                <div className="flex gap-1" role="group" aria-label={it.item}>
                  {(["pass", "fail"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={passed}
                      onClick={() => setItem(i, s)}
                      aria-pressed={items[i] === s}
                      className={cn("px-3 py-1 rounded-md text-[12px] border cursor-pointer disabled:cursor-not-allowed",
                        items[i] === s ? (s === "pass" ? "bg-green-500 text-white border-green-500" : "bg-red-500 text-white border-red-500") : "bg-white border-[#e5e7eb] text-[#555] hover:bg-[#f5f5f5]")}
                    >
                      {s === "pass" ? "Pass" : "Fail"}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-5">
          <Card title="Defects & reinspection">
            {defects.length === 0 ? <p className="text-[12px] text-[#999]">No defects recorded. Failing an item adds one here.</p> : (
              <ul className="space-y-2">
                {defects.map((d) => (
                  <li key={d.id} className="border border-[#f0f0f0] rounded-lg px-3 py-2">
                    <p className="text-[12px] text-[#333]">{d.text}</p>
                    <div className="flex items-center justify-between mt-1.5">
                      <StatusBadge status={d.status} tone={d.status === "Cleared" ? "green" : "red"} />
                      {d.status !== "Cleared" && !passed && <SmallButton onClick={() => clearDefect(d)}>Reinspected — clear</SmallButton>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Stage sign-off">
            {passed ? <Badge tone="green"><CircleCheck size={12} /> All stages complete</Badge> : (
              <>
                <p className="text-[12px] text-[#666] mb-3">Current stage: <span className="font-medium text-[#333]">{PDI_STAGES[stage]}</span></p>
                {stage === 2 && !allPass && <Notice tone="warning" className="mb-3">QC-Out needs every item passed and all defects cleared.</Notice>}
                <PrimaryButton className="w-full!" disabled={atBodyBuilder || (stage === 2 && !allPass)} onClick={advance}>Sign off {PDI_STAGES[stage]}</PrimaryButton>
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

// ── Handover Checklist ───────────────────────────────────────────────────────
// Items come from Settings › Checklists › Delivery (active items only), plus one
// "fitted and checked" line per accessory on the deal. A customer signature is
// always required (BRD §11) — added if the template has no Signature item.
// Answers are saved under handover.checklist.<stockNo>; the items are frozen
// into the record when the handover is completed.

interface ChecklistState {
  answers: Record<string, string>;
  files: Record<string, StoredFile>;
  notes: string;
  items?: CheckItem[];
  completedAt?: string;
  completedBy?: string;
}
const EMPTY_CHECKLIST: ChecklistState = { answers: {}, files: {}, notes: "" };
const CUSTOMER_SIGNATURE: CheckItem = { id: "sig-customer", category: "Sign-off", label: "Customer signature", field: "Signature", required: true, active: true };

// A photo / signature is done when stored, or — while the private document
// store is off — when it was confirmed on screen and recorded as not stored.
function itemDone(it: CheckItem, s: ChecklistState): boolean {
  if (it.field === "Photo" || it.field === "Signature") return !!s.files[it.id] || s.answers[it.id] === NOT_STORED;
  return !!(s.answers[it.id] ?? "").trim();
}

export function HandoverChecklist() {
  const list = useHandovers();
  const [selected, select] = useStockParam(list, (h) => !h.checklistDone && !openBodyJobFor(h.stockNo));
  return (
    <>
      <PageHeader />
      {!selected ? <NoHandovers /> : (
        <>
          <HandoverPicker list={list} value={selected.stockNo} onChange={select} />
          {GATE_PASS_RULES_ENABLED
            ? <ServerChecklistForVehicle key={selected.stockNo} handover={selected} />
            : <ChecklistForVehicle key={selected.stockNo} handover={selected} />}
        </>
      )}
    </>
  );
}

function ChecklistForVehicle({ handover }: { handover: Handover }) {
  const navigate = useNavigate();
  const vehicle = stockByNo(handover.stockNo);
  const deal = dealById(handover.dealId);
  const customer = customerById(deal?.customerId);
  const { items: templateItems, templateActive } = useChecklistTemplate("delivery");
  const [raw, setState] = usePersistentState<ChecklistState>(`handover.checklist.${handover.stockNo}`, EMPTY_CHECKLIST);
  const state: ChecklistState = { ...EMPTY_CHECKLIST, ...raw, answers: raw.answers ?? {}, files: raw.files ?? {} };
  const [signature, setSignature] = useState<string | null>(null);
  const [savingSig, setSavingSig] = useState<string | null>(null);
  const complete = handover.checklistDone;
  const locked = complete || !!openBodyJobFor(handover.stockNo);
  // Handover documents belong to the deal (they stay with it if the handover
  // record is removed by a cancellation). Customer photos and signatures are
  // confidential: stored only in the private document store.
  const ownerKey = handover.dealId;
  const privateOn = usePrivateDocuments();

  const liveItems = useMemo(() => {
    const accessories: CheckItem[] = ACCESSORIES.filter((a) => deal?.accessories.includes(a.code))
      .map((a) => ({ id: `acc-${a.code}`, category: "Accessories on the deal", label: `${a.name} fitted and checked`, field: "Yes / No", required: true, active: true }));
    const all = [...templateItems, ...accessories];
    return all.some((i) => i.field === "Signature") ? all : [...all, CUSTOMER_SIGNATURE];
  }, [templateItems, deal]);
  const items = complete && state.items?.length ? state.items : liveItems;
  const required = items.filter((i) => i.required);
  const doneCount = required.filter((i) => itemDone(i, state)).length;
  const ready = doneCount === required.length;

  const update = (patch: (s: ChecklistState) => Partial<ChecklistState>) =>
    setState((s) => {
      const cur: ChecklistState = { ...EMPTY_CHECKLIST, ...s, answers: s.answers ?? {}, files: s.files ?? {} };
      return { ...cur, ...patch(cur) };
    });
  const setAnswer = (id: string, v: string) => update((s) => ({ answers: { ...s.answers, [id]: v } }));
  const setFile = (id: string, f: StoredFile) => update((s) => ({ files: { ...s.files, [id]: f } }));
  const saveSignature = async (it: CheckItem) => {
    if (!signature) return;
    setSavingSig(it.id);
    const f = await storeSignature(signature, "handover_signature", ownerKey, `${it.label} — ${handover.dealId}`);
    setSavingSig(null);
    if (f) { setFile(it.id, f); setSignature(null); }
  };

  const finish = () => {
    if (!ready || locked) return;
    update(() => ({ items: liveItems, completedAt: new Date().toISOString(), completedBy: currentUserName() }));
    salesStore.update("handovers", (h) => h.stockNo === handover.stockNo, { checklistDone: true });
    previewToast("Handover checklist completed");
  };

  return (
    <>
      <Card className="mb-5">
        <KeyValueGrid cols={4} items={[
          { label: "Vehicle", value: `${handover.stockNo} · ${vehicle?.model ?? ""}` },
          { label: "VIN", value: <span className="font-mono text-[12px]">{vehicle?.vin ?? "—"}</span> },
          { label: "Customer", value: customer?.name ?? "—" },
          { label: "Completed", value: state.completedAt ? `${new Date(state.completedAt).toLocaleString("en-GB")} · ${state.completedBy ?? ""}` : "—" },
        ]} />
        <div className="mt-4">
          <div className="flex justify-between text-[12px] text-[#666] mb-1"><span>Required items</span><span>{doneCount} / {required.length}</span></div>
          <ProgressBar value={doneCount} max={Math.max(1, required.length)} tone={ready ? "green" : "brand"} label="Handover completion" />
        </div>
      </Card>

      {ELT_FORMS_ENABLED && (
        <div className="flex justify-end mb-5">
          <SmallButton icon={Printer} onClick={() => navigate(`${screenPath("handover", "delivery-receipt")}?stock=${handover.stockNo}`)}>Delivery &amp; Acceptance receipt</SmallButton>
        </div>
      )}
      <BodyLockNotice stockNo={handover.stockNo} />
      {!templateActive && !complete && <Notice tone="warning" className="mb-5">The Delivery checklist is switched off in Settings › Checklists — only the accessories on the deal and the customer signature are asked for.</Notice>}
      {complete && (
        <Notice tone="success" title="Handover checklist completed" className="mb-5" action={<SmallButton variant="primary" onClick={() => navigate(screenPath("handover", "gate-pass"))}>Gate pass</SmallButton>}>
          Saved with its photos and signature. Issue the gate pass to release the vehicle.
        </Notice>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          {byCategory(items).map((g) => {
            const n = g.items.filter((i) => itemDone(i, state)).length;
            return (
              <Card key={g.category} title={g.category} actions={<Badge tone={n === g.items.length ? "green" : "gray"}>{n}/{g.items.length}</Badge>}>
                <ul className="divide-y divide-[#f0f0f0]">
                  {g.items.map((it) => (
                    <li key={it.id} className="py-2.5">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <span className="text-[13px] text-[#333]">{it.label}{it.required && <span className="text-[#FE2B73]"> *</span>}</span>
                        {(it.field === "Yes / No" || it.field === "Pass / Conditional / Fail") && (
                          <div className="flex gap-1" role="radiogroup" aria-label={it.label}>
                            {(it.field === "Yes / No" ? ["Yes", "No"] : ["Pass", "Conditional", "Fail"]).map((v) => {
                              const on = state.answers[it.id] === v;
                              // ELT Exterior items: what YES / NO mean is open (25a question 14), so no green / red until it is answered.
                              const neutral = ELT_FORMS_ENABLED && EXTERIOR_YES_MEANS === null && isEltExteriorItem(it);
                              return (
                                <button key={v} type="button" role="radio" aria-checked={on} disabled={locked} onClick={() => setAnswer(it.id, v)}
                                  className={cn("px-2.5 py-1 text-[11px] rounded-md border cursor-pointer disabled:cursor-default",
                                    on ? (neutral ? "bg-[#444] border-[#444] text-white" : v === "Yes" || v === "Pass" ? "bg-green-600 border-green-600 text-white" : v === "Conditional" ? "bg-amber-500 border-amber-500 text-white" : "bg-red-600 border-red-600 text-white")
                                      : "bg-white border-[#e5e7eb] text-[#666] hover:bg-[#f5f5f5]")}>{v}</button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      {it.field === "Text" && (
                        <TextArea className="mt-2" value={state.answers[it.id] ?? ""} disabled={locked} onChange={(e) => setAnswer(it.id, e.target.value)} aria-label={it.label} />
                      )}
                      {it.field === "Photo" && (
                        <div className="mt-2 w-40">
                          {privateOn === false && !state.files[it.id] ? (
                            state.answers[it.id] === NOT_STORED
                              ? <p className="text-[12px] text-[#666]">Taken — not stored (private document store is off).</p>
                              : <SmallButton disabled={locked} onClick={() => setAnswer(it.id, NOT_STORED)}>Photo taken — not stored</SmallButton>
                          ) : (
                            <StoredPhotoSlot label={it.label} file={state.files[it.id]} docType="handover_photo" ownerKey={ownerKey} disabled={locked || privateOn === null} onStored={(f) => setFile(it.id, f)} />
                          )}
                        </div>
                      )}
                      {it.field === "Signature" && (
                        <div className="mt-2 max-w-md">
                          {state.files[it.id] ? <StoredSignature file={state.files[it.id]} />
                            : state.answers[it.id] === NOT_STORED ? <p className="text-[12px] text-[#666]">Signed on screen — not stored (private document store is off).</p>
                            : locked ? <p className="text-[12px] text-[#999]">Not signed.</p> : (
                            <>
                              <SignaturePad onChange={setSignature} />
                              {privateOn === false ? (
                                <SmallButton className="mt-2" variant="primary" disabled={!signature} onClick={() => { setAnswer(it.id, NOT_STORED); setSignature(null); }}>
                                  Confirm signature (not stored)
                                </SmallButton>
                              ) : (
                                <SmallButton className="mt-2" variant="primary" disabled={!signature || savingSig === it.id || privateOn === null} onClick={() => void saveSignature(it)}>
                                  {savingSig === it.id ? "Saving…" : "Save signature"}
                                </SmallButton>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
        <div className="space-y-5">
          <Card title="Observations" subtitle="Anything the customer raised before accepting">
            <TextArea value={state.notes} disabled={complete} onChange={(e) => { const v = e.target.value; update(() => ({ notes: v })); }} placeholder="Anything the customer raised at handover" aria-label="Handover observations" />
          </Card>
          <PrimaryButton className="w-full!" disabled={!ready || locked} onClick={finish}>
            {complete ? "Handover completed" : ready ? "Complete handover" : `${required.length - doneCount} required item(s) remaining`}
          </PrimaryButton>
        </div>
      </div>
    </>
  );
}

// ── Handover checklist on the server (B08; VITE_VS_GATE_PASS_RULES) ──────────
// BRD §11 order: (a) condition, (b) features, (c) warranty / service, (d) driver
// training, then the observations (acknowledged before acceptance, 11-017),
// then (e) the recipient's signature and photo. Every step is one server call
// (who / when stamped there); the server decides when it is complete. Photos
// and signatures are stored in the private document store when it is on;
// while it is off they are recorded as "confirmed, not stored" — no file kept.

const serverMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? (err as Error)?.message ?? fallback;

function ServerChecklistForVehicle({ handover }: { handover: Handover }) {
  const navigate = useNavigate();
  const vehicle = stockByNo(handover.stockNo);
  const deal = dealById(handover.dealId);
  const customer = customerById(deal?.customerId);
  const [savedSteps] = usePersistentState<unknown>(HANDOVER_STEPS_KEY, null);
  const c = handover.checklist;
  const items = c?.items ?? itemsFrom(readHandoverSteps(savedSteps));
  const view = checklistView(c);
  const privateOn = usePrivateDocuments();
  const [busy, setBusy] = useState(false);
  const [obsText, setObsText] = useState(c?.observations?.text ?? "");
  const [ack, setAck] = useState(false);
  const [recipient, setRecipient] = useState(c?.signature?.recipientName ?? customer?.name ?? "");
  const [signature, setSignature] = useState<string | null>(null);
  const locked = view.completed || !!openBodyJobFor(handover.stockNo) || deal?.status !== "Invoiced";

  const send = async (body: HandoverStepBody, done?: string) => {
    setBusy(true);
    try {
      const res = await recordHandoverStep(handover.dealId, body);
      if (!res.success) throw new Error(res.error?.message || "Not saved");
      await salesStore.hydrate();
      if (done) previewToast(done);
    } catch (err) {
      toast.error(serverMessage(err, "The handover step was not saved"));
    } finally {
      setBusy(false);
    }
  };
  const saveSignature = async () => {
    if (!signature || recipient.trim().length < 2) return;
    if (privateOn === false) return send({ action: "signature", recipientName: recipient.trim() }, "Signature confirmed (not stored)");
    const f = await storeSignature(signature, "handover_signature", handover.dealId, `Recipient signature — ${handover.dealId}`);
    if (f?.documentId) await send({ action: "signature", recipientName: recipient.trim(), documentId: f.documentId }, "Signature stored");
  };
  const stampText = (s?: { byName: string; at: string }) => (s ? `${s.byName} · ${new Date(s.at).toLocaleString("en-GB")}` : "");

  return (
    <>
      <Card className="mb-5">
        <KeyValueGrid cols={4} items={[
          { label: "Vehicle", value: `${handover.stockNo} · ${vehicle?.model ?? ""}` },
          { label: "VIN", value: <span className="font-mono text-[12px]">{vehicle?.vin ?? "—"}</span> },
          { label: "Customer", value: customer?.name ?? "—" },
          { label: "Completed", value: c?.completedAt ? `${new Date(c.completedAt).toLocaleString("en-GB")} · ${c.completedByName ?? ""}` : "—" },
        ]} />
        {!view.completed && <p className="mt-3 text-[12px] text-[#666]">Next: {view.next === "observations" ? "observations" : view.next === "e" ? "(e) recipient signature and photo" : view.next ? HANDOVER_STEP_LABELS[view.next] : "complete the handover"}</p>}
      </Card>
      <BodyLockNotice stockNo={handover.stockNo} />
      {deal?.status !== "Invoiced" && !view.completed && <Notice tone="warning" className="mb-5">The handover is recorded once the deal is invoiced.</Notice>}
      {view.completed && (
        <Notice tone="success" title="Handover completed on the server" className="mb-5" action={<SmallButton variant="primary" onClick={() => navigate(screenPath("handover", "gate-pass"))}>Gate pass</SmallButton>}>
          Every step is recorded with who and when. The gate pass can now be issued once the deal is paid in full or finance is approved.
        </Notice>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          {HANDOVER_STEPS.map((step) => {
            const stepItems = items.filter((i) => i.step === step);
            const n = stepItems.filter((i) => c?.answers[i.id]).length;
            return (
              <Card key={step} title={HANDOVER_STEP_LABELS[step]} actions={<Badge tone={n === stepItems.length ? "green" : "gray"}>{n}/{stepItems.length}</Badge>}>
                <ul className="divide-y divide-[#f0f0f0]">
                  {stepItems.map((it) => {
                    const a = c?.answers[it.id];
                    const open = !locked && !busy && canAnswer(c, items, it.id);
                    return (
                      <li key={it.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <span className="text-[13px] text-[#333]">{it.label}<span className="text-[#FE2B73]"> *</span></span>
                          {a && <p className="text-[11px] text-[#999]">{stampText(a)}</p>}
                        </div>
                        <div className="flex gap-1" role="radiogroup" aria-label={it.label}>
                          {(["Yes", "No"] as const).map((v) => (
                            <button key={v} type="button" role="radio" aria-checked={a?.value === v} disabled={!open} onClick={() => void send({ action: "answer", itemId: it.id, value: v })}
                              className={cn("px-2.5 py-1 text-[11px] rounded-md border cursor-pointer disabled:cursor-default disabled:opacity-60",
                                a?.value === v ? (v === "Yes" ? "bg-green-600 border-green-600 text-white" : "bg-red-600 border-red-600 text-white") : "bg-white border-[#e5e7eb] text-[#666] hover:bg-[#f5f5f5]")}>{v}</button>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
        <div className="space-y-5">
          <Card title="Observations" subtitle="Read back to the customer and acknowledged before acceptance">
            {c?.observations ? (
              <>
                <p className="text-[13px] text-[#333] whitespace-pre-wrap">{c.observations.text || "No observations."}</p>
                <p className="text-[11px] text-[#999] mt-1">Acknowledged · {stampText(c.observations)}</p>
              </>
            ) : (
              <>
                <TextArea value={obsText} disabled={locked || view.next !== "observations"} onChange={(e) => setObsText(e.target.value)} placeholder="Anything the customer raised (leave empty if none)" aria-label="Handover observations" />
                <label className="flex items-start gap-2 text-[12px] text-[#555] mt-2">
                  <input type="checkbox" checked={ack} disabled={locked || view.next !== "observations"} onChange={(e) => setAck(e.target.checked)} className="accent-[#ff4f31] mt-0.5" />
                  The observations were read back to the customer and acknowledged.
                </label>
                <SmallButton className="mt-2" variant="primary" disabled={locked || busy || !ack || view.next !== "observations"}
                  onClick={() => void send({ action: "observations", text: obsText, acknowledged: true }, "Observations acknowledged")}>Save observations</SmallButton>
              </>
            )}
          </Card>
          <Card title="(e) Recipient signature and photo" subtitle={privateOn === false ? "The private document store is off: recorded as confirmed, not stored" : "Stored in the private document store"}>
            <Field label="Received by" htmlFor="ho-recipient">
              <TextInput id="ho-recipient" value={recipient} disabled={locked || !!c?.signature} onChange={(e) => setRecipient(e.target.value)} />
            </Field>
            <div className="mt-3">
              <p className="text-[12px] text-[#666] mb-1">Signature — {captureLabel(c?.signature?.mode)}{c?.signature ? ` · ${stampText(c.signature)}` : ""}</p>
              {!c?.signature && !locked && c?.observations && (
                <>
                  <SignaturePad onChange={setSignature} />
                  <SmallButton className="mt-2" variant="primary" disabled={busy || !signature || recipient.trim().length < 2 || privateOn === null} onClick={() => void saveSignature()}>
                    {privateOn === false ? "Confirm signature (not stored)" : "Save signature"}
                  </SmallButton>
                </>
              )}
            </div>
            <div className="mt-4">
              <p className="text-[12px] text-[#666] mb-1">Recipient photo — {captureLabel(c?.photo?.mode)}{c?.photo ? ` · ${stampText(c.photo)}` : ""}</p>
              {!c?.photo && !locked && c?.observations && (privateOn === false
                ? <SmallButton disabled={busy} onClick={() => void send({ action: "photo" }, "Photo confirmed (not stored)")}>Photo taken — not stored</SmallButton>
                : <div className="w-40"><StoredPhotoSlot label="Recipient photo" docType="handover_photo" ownerKey={handover.dealId} disabled={busy || privateOn === null}
                    onStored={(f) => { if (f.documentId) void send({ action: "photo", documentId: f.documentId }, "Photo stored"); }} /></div>)}
            </div>
          </Card>
          <PrimaryButton className="w-full!" disabled={locked || busy || !view.complete} onClick={() => void send({ action: "complete" }, "Handover completed")}>
            {view.completed ? "Handover completed" : view.complete ? "Complete handover" : `${view.missing.length} step(s) remaining`}
          </PrimaryButton>
        </div>
      </div>
    </>
  );
}

// ── Ready to Hand Over ───────────────────────────────────────────────────────
interface ReadyRow { h: Handover; deal?: Deal; pay: PaymentState; ready: string }

export function ReadyToHandOver() {
  const navigate = useNavigate();
  const { taxConfig } = useCurrency();
  const list = useHandovers();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("All");
  const [branch, setBranch] = useState("All branches");

  const all: ReadyRow[] = list.map((h) => {
    const deal = dealById(h.dealId);
    const pay = paymentState(deal, taxConfig.percentage);
    return { h, deal, pay, ready: readiness(h, pay) };
  });

  const rows = all
    .filter((r) => status === "All" || r.ready === status)
    .filter((r) => branch === "All branches" || stockByNo(r.h.stockNo)?.branch === branch)
    .filter((r) => {
      const v = stockByNo(r.h.stockNo);
      return [r.h.stockNo, v?.vin, r.h.registration, v?.engineNo, customerById(r.deal?.customerId)?.name].join(" ").toLowerCase().includes(q.toLowerCase());
    });

  const columns: Column<ReadyRow>[] = [
    { key: "stock", header: "Stock no.", render: (r) => <span className="font-medium text-[#ff4f31]">{r.h.stockNo}</span>, sortValue: (r) => r.h.stockNo },
    { key: "vehicle", header: "Vehicle", render: (r) => stockByNo(r.h.stockNo)?.model },
    { key: "vin", header: "VIN", render: (r) => <span className="font-mono text-[12px]">{stockByNo(r.h.stockNo)?.vin}</span> },
    { key: "reg", header: "Registration", render: (r) => r.h.registration },
    { key: "customer", header: "Customer", render: (r) => customerById(r.deal?.customerId)?.name ?? "—" },
    { key: "deal", header: "Deal", render: (r) => r.h.dealId },
    { key: "pay", header: "Payment", render: (r) => <StatusBadge status={r.pay} tone={paymentOk(r.pay) ? "green" : r.pay === "Deposit only" ? "amber" : "red"} /> },
    ...(QUOTE_DEAL_RULES_ENABLED ? [{ key: "srvbal", header: "Balance due (server)", render: (r: ReadyRow) => <ServerBalance deal={r.deal} /> }] : []),
    { key: "ready", header: "Readiness", render: (r) => <StatusBadge status={r.ready} tone={r.ready === "Delivered" ? "gray" : undefined} /> },
    {
      key: "act", header: "", align: "right",
      render: (r) => r.ready === "Ready"
        ? <div className="flex justify-end gap-1.5">
            {ELT_FORMS_ENABLED && <SmallButton icon={Printer} aria-label={`Delivery & Acceptance receipt for ${r.h.stockNo}`} onClick={(e) => { e.stopPropagation(); navigate(`${screenPath("handover", "delivery-receipt")}?stock=${r.h.stockNo}`); }}>Receipt</SmallButton>}
            <SmallButton variant="primary" onClick={(e) => { e.stopPropagation(); navigate(`${screenPath("handover", "handover-checklist")}?stock=${r.h.stockNo}`); }}>Hand over</SmallButton>
          </div>
        : r.ready === "Not ready"
          ? <SmallButton onClick={(e) => { e.stopPropagation(); navigate(`${screenPath("payment", "customer-payments")}?deal=${r.h.dealId}`); }}>Payments</SmallButton>
          : r.ready === "At body builder"
            ? <SmallButton onClick={(e) => { e.stopPropagation(); navigate(`${screenPath("body-building", "body-building-job")}?job=${openBodyJobFor(r.h.stockNo)?.id ?? ""}`); }}>Body job</SmallButton>
            : null,
    },
  ];

  return (
    <>
      <PageHeader actions={ELT_FORMS_ENABLED ? <SmallButton icon={Printer} onClick={() => navigate(`${screenPath("handover", "delivery-receipt")}?blank=1`)}>Blank Delivery &amp; Acceptance receipt</SmallButton> : undefined} />
      {QUOTE_DEAL_RULES_ENABLED && <Notice tone="info" className="mb-5">{SERVER_BALANCE_NOTE}</Notice>}
      <KpiGrid>
        <KpiCard label="Ready for collection" value={all.filter((r) => r.ready === "Ready").length} icon={CircleCheck} />
        <KpiCard label="At body builder" value={all.filter((r) => r.ready === "At body builder").length} icon={Wrench} />
        <KpiCard label="Not ready" value={all.filter((r) => r.ready === "Not ready").length} hint="Payment outstanding" icon={Lock} />
        <KpiCard label="Delivered" value={all.filter((r) => r.ready === "Delivered").length} icon={Car} />
      </KpiGrid>
      {list.length === 0 ? <NoHandovers /> : (
        <Card>
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder="Search stock no., VIN, registration, engine no. or customer" />
            <FilterSelect label="Readiness" value={status} onChange={setStatus} options={["All", "Ready", "At body builder", "Not ready", "Delivered"]} />
            <FilterSelect label="Branch" value={branch} onChange={setBranch} options={["All branches", ...BRANCHES]} />
          </Toolbar>
          <DataTable columns={columns} rows={rows} rowKey={(r) => r.h.stockNo} empty={<EmptyState icon={Car} title="No vehicles match" message="Change the readiness or branch filter." />} />
        </Card>
      )}
      <EvolveLiveCard className="mt-5" title="Ready for collection in Evolve" icon={Car} api="32 GetAllRFCVehicles" load={() => listEvolveReadyForCollection()}
        empty={(rfc) => rfc.length === 0}>
        {(rfc) => {
          // Match Evolve RFC rows to TrueGear handovers by VIN.
          const byVin = new Map(all.map((r) => [stockByNo(r.h.stockNo)?.vin, r]));
          return (
            <DataTable paginate={false} rows={rfc} rowKey={(v) => v.stockNo || v.vin} columns={[
              { key: "rfc", header: "RFC date", render: (v) => (v.rfcDate ? fmtDate(v.rfcDate) : "—"), sortValue: (v) => v.rfcDate ?? "" },
              { key: "stock", header: "Evolve stock no.", render: (v) => v.stockNo },
              { key: "vin", header: "VIN", render: (v) => <span className="font-mono text-[12px]">{v.vin}</span> },
              { key: "reg", header: "Registration", render: (v) => v.registrationNo || "—" },
              { key: "engine", header: "Engine no.", render: (v) => <span className="font-mono text-[12px]">{v.engineNo || "—"}</span> },
              { key: "tg", header: "In TrueGear", render: (v) => { const r = byVin.get(v.vin); return r ? <StatusBadge status={r.ready} /> : <span className="text-[#bbb]">Not in handover list</span>; } },
            ]} />
          );
        }}
      </EvolveLiveCard>
    </>
  );
}

// ── Gate Pass ────────────────────────────────────────────────────────────────
export function GatePass() {
  const { taxConfig } = useCurrency();
  const list = useHandovers();
  const [action, setAction] = useState<{ type: "issue" | "redeem" | "void"; stockNo: string } | null>(null);
  const [guard, setGuard] = useState("");
  const [guardError, setGuardError] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [filter, setFilter] = useState("All");
  // B08: the server issues and voids the pass; a refusal lists every reason; void is for managers (Sales Order approve).
  const [refusal, setRefusal] = useState<string[]>([]);
  const [voidReason, setVoidReason] = useState("");
  const canVoid = useSalesAccess().can("sales-order", "approve");

  const passStatus = (h: Handover) => (GATE_PASS_RULES_ENABLED ? passState(h.gatePass) : h.gatePass?.redeemed ? "Redeemed" : h.gatePass ? "Issued" : "Not issued");
  const rows = useMemo(() => list.filter((h) => filter === "All" || passStatus(h) === filter), [list, filter]);
  const target = list.find((h) => h.stockNo === action?.stockNo);
  const payOf = (h: Handover) => paymentState(dealById(h.dealId), taxConfig.percentage);

  const apply = async () => {
    if (!action || !target) return;
    if (action.type === "redeem" && !guard) { setGuardError("Select the gate officer"); return; }
    if (GATE_PASS_RULES_ENABLED && (action.type === "issue" || action.type === "void")) {
      if (action.type === "void" && voidReason.trim().length < 5) { setGuardError("Give the reason (at least 5 characters)"); return; }
      setRedeeming(true);
      try {
        const res = action.type === "issue" ? await issueGatePass(target.dealId) : await voidGatePass(target.dealId, voidReason.trim());
        if (!res.success) throw new Error(res.error?.message || "Refused");
        previewToast(action.type === "issue" ? "Gate pass issued by the server" : "Gate pass voided");
        await salesStore.hydrate();
      } catch (err) {
        setRefusal(reasonsOf(serverMessage(err, "Refused by the server")));
        return; // keep the dialog open with the reasons
      } finally {
        setRedeeming(false);
      }
      setAction(null);
      setVoidReason("");
      setRefusal([]);
      return;
    }
    if (action.type === "issue") {
      const no = await salesStore.nextNumber("GP");
      salesStore.update("handovers", (h) => h.stockNo === target.stockNo, { gatePass: { no, issued: stamp() } });
      previewToast(`Gate pass ${no} issued`);
    } else {
      // RN-1: the server checks the delivery conditions and redeems the pass,
      // marks the deal Delivered and logs the activity in one step.
      setRedeeming(true);
      try {
        const res = await redeemGatePass(target.dealId, guard);
        if (!res.success) throw new Error(res.error?.message || "Not redeemed");
        previewToast("Gate pass redeemed — deal marked Delivered");
        await salesStore.hydrate();
      } catch (err) {
        toast.error((err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? (err as Error)?.message ?? "The gate pass was not redeemed");
        return; // keep the dialog open so the officer can see what is missing
      } finally {
        setRedeeming(false);
      }
    }
    setAction(null);
    setGuard("");
  };

  return (
    <>
      <PageHeader />
      <Notice tone="info" className="mb-5">A gate pass can only be issued once any body building is completed and the deal is paid in full or finance is approved (PDI is not required — BRD §1). This is the Vehicle Sales gate pass — it is not linked to the workshop gate-out yet.</Notice>
      {QUOTE_DEAL_RULES_ENABLED && <Notice tone="info" className="mb-5">{SERVER_BALANCE_NOTE}</Notice>}
      {list.length === 0 ? <NoHandovers /> : (
        <Card>
          <Toolbar>
            <FilterSelect label="Status" value={filter} onChange={setFilter} options={GATE_PASS_RULES_ENABLED ? ["All", "Not issued", "Issued", "Voided", "Redeemed"] : ["All", "Not issued", "Issued", "Redeemed"]} />
          </Toolbar>
          <DataTable
            rows={rows}
            rowKey={(h) => h.stockNo}
            empty={<EmptyState icon={Ticket} title="No gate passes match" message="Change the status filter." />}
            columns={[
              { key: "pass", header: "Gate pass no.", render: (h) => h.gatePass ? <span className="font-medium text-[#ff4f31]">{h.gatePass.no}</span> : <span className="text-[#bbb]">—</span> },
              { key: "vehicle", header: "Vehicle", render: (h) => (<div><p>{stockByNo(h.stockNo)?.model}</p><p className="text-[11px] text-[#999]">{h.stockNo}</p></div>) },
              { key: "customer", header: "Customer", render: (h) => customerById(dealById(h.dealId)?.customerId)?.name ?? "—" },
              { key: "pay", header: "Payment / finance", render: (h) => <StatusBadge status={payOf(h)} tone={paymentOk(payOf(h)) ? "green" : "red"} /> },
              ...(QUOTE_DEAL_RULES_ENABLED ? [{ key: "srvbal", header: "Balance due (server)", render: (h: Handover) => <ServerBalance deal={dealById(h.dealId)} /> }] : []),
              { key: "status", header: "Redemption", render: (h) => (<div><StatusBadge status={passStatus(h)} tone={passStatus(h) === "Not issued" ? "gray" : undefined} />{h.gatePass?.redeemed ? <p className="text-[11px] text-[#999] mt-0.5">Out {h.gatePass.redeemed}</p> : h.gatePass ? <p className="text-[11px] text-[#999] mt-0.5">Issued {h.gatePass.issued}</p> : null}</div>) },
              {
                key: "act", header: "", align: "right",
                render: (h) => {
                  if (GATE_PASS_RULES_ENABLED) {
                    // B08: the server's issue conditions (returned with the deal); the server re-checks on issue.
                    const st = passState(h.gatePass);
                    const blockers = dealById(h.dealId)?.gate?.issueBlockers ?? [];
                    const open = () => { setGuardError(""); setRefusal([]); };
                    if (st === "Not issued" || st === "Voided") {
                      return (
                        <span title={blockers.join(" ")}>
                          <SmallButton variant="primary" icon={blockers.length ? Lock : Ticket} disabled={blockers.length > 0} onClick={() => { open(); setAction({ type: "issue", stockNo: h.stockNo }); }}>
                            {st === "Voided" ? "Issue new pass" : "Issue"}
                          </SmallButton>
                        </span>
                      );
                    }
                    if (st === "Issued") {
                      return (
                        <div className="flex justify-end gap-1.5">
                          {canVoid && <SmallButton variant="danger" onClick={() => { open(); setVoidReason(""); setAction({ type: "void", stockNo: h.stockNo }); }}>Void</SmallButton>}
                          <SmallButton icon={DoorOpen} onClick={() => { open(); setAction({ type: "redeem", stockNo: h.stockNo }); }}>Redeem at gate</SmallButton>
                        </div>
                      );
                    }
                    return <Badge tone="green"><Unlock size={12} /> Released</Badge>;
                  }
                  const eligible = paymentOk(payOf(h)) && !openBodyJobFor(h.stockNo);
                  return !h.gatePass ? (
                    <span title={eligible ? "" : openBodyJobFor(h.stockNo) ? "Vehicle is still at the body builder" : "Requires full payment or approved finance"}>
                      <SmallButton variant="primary" icon={eligible ? Ticket : Lock} disabled={!eligible} onClick={() => setAction({ type: "issue", stockNo: h.stockNo })}>Issue</SmallButton>
                    </span>
                  ) : !h.gatePass.redeemed ? (
                    <SmallButton icon={DoorOpen} onClick={() => { setGuardError(""); setAction({ type: "redeem", stockNo: h.stockNo }); }}>Redeem at gate</SmallButton>
                  ) : <Badge tone="green"><Unlock size={12} /> Released</Badge>;
                },
              },
            ]}
          />
        </Card>
      )}
      <ConfirmDialog
        open={!!action}
        onClose={() => !redeeming && setAction(null)}
        onConfirm={apply}
        confirmDisabled={redeeming}
        title={action?.type === "issue" ? "Issue gate pass" : action?.type === "void" ? "Void gate pass" : "Redeem gate pass"}
        danger={action?.type === "void"}
        confirmLabel={action?.type === "issue" ? "Issue pass" : action?.type === "void" ? "Void pass" : redeeming ? "Redeeming…" : "Redeem"}
        message={target && <>{action?.type === "issue" ? "Issue a gate pass for" : action?.type === "void" ? `Void gate pass ${target.gatePass?.no ?? ""} for` : "Record gate-out for"} <span className="font-semibold text-[#333]">{target.stockNo}</span> ({customerById(dealById(target.dealId)?.customerId)?.name ?? "customer"})?</>}
      >
        {GATE_PASS_RULES_ENABLED && refusal.length > 0 && (
          <Notice tone="danger" title="Refused by the server" className="mb-3">
            <ul className="list-disc pl-4 space-y-0.5">{refusal.map((r) => <li key={r}>{r}</li>)}</ul>
          </Notice>
        )}
        {action?.type === "void" && (
          <Field label="Reason" required error={guardError} htmlFor="gp-void-reason">
            <TextArea id="gp-void-reason" value={voidReason} onChange={(e) => { setVoidReason(e.target.value); setGuardError(""); }} placeholder="Why this pass is voided (kept in the history)" />
          </Field>
        )}
        {action?.type === "redeem" && (
          <Field label="Gate officer" required error={guardError} htmlFor="gp-guard">
            <SelectInput id="gp-guard" value={guard} onChange={(e) => { setGuard(e.target.value); setGuardError(""); }} placeholder="Select officer" options={["Gate 1 — Officer A", "Gate 1 — Officer B", "Gate 2 — Officer C"]} error={!!guardError} />
          </Field>
        )}
        {action?.type === "issue" && <p className="text-[12px] text-[#666] flex items-center gap-1.5"><KeyRound size={12} /> The customer presents this pass at the gate.</p>}
      </ConfirmDialog>
    </>
  );
}
