// Two-step corrections (doc 35, B02b): request → decision by another person.
//   StockIdentityPanel — VIN / engine number on Vehicle Details; only with
//     VITE_VS_RECEIVING_RULES (pairs with VS_RECEIVING_RULES_ENABLED).
//   WonCorrectionPanel — a wrong Won on Enquiry Details; only with
//     VITE_VS_CRM_RULES (pairs with VS_CRM_RULES_ENABLED).
// The server checks every rule and keeps the history; these forms only catch
// mistakes early.

import { useState } from "react";
import toast from "react-hot-toast";
import { Fingerprint, Undo2 } from "lucide-react";
import { Card, Field, FormGrid, PrimaryButton, SecondaryButton, SelectInput, SmallButton, TextArea, TextInput } from "../components/ui";
import { useAuth } from "../../../context/AuthContext";
import { useSalesAccess } from "../access";
import { COMPETITORS, LOST_REASONS, type Enquiry, type StockVehicle } from "../data/mock";
import { salesStore, useSalesData } from "../data/store";
import {
  WON_TARGETS, canRequestWon, correctionOf, decideBlock, emptyIdentity, emptyWon, identityBody, identityErrors, identityLocked, wonBody, wonErrors,
  type IdentityForm, type WonForm,
} from "../data/corrections";
import { errorOf } from "../data/legacyReview";
import {
  decideStockIdentityCorrection, decideWonCorrection, requestStockIdentityCorrection, requestWonCorrection,
} from "../../../api/vehicleSales.api";

const LABEL = { vin: "VIN", engineNo: "Engine number" } as const;

function useRun() {
  const [busy, setBusy] = useState(false);
  const run = async (done: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      after?.();
      await salesStore.hydrate();
    } catch (err) {
      toast.error(errorOf(err, `${done} failed`));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function Decide({ blocked, busy, onApprove, onReject }: { blocked: string | null; busy: boolean; onApprove: () => void; onReject: (note: string) => void }) {
  const [note, setNote] = useState("");
  if (blocked) return <p className="text-[12px] text-[#777] mt-2">{blocked}</p>;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <PrimaryButton disabled={busy} onClick={onApprove}>Approve</PrimaryButton>
      <TextInput aria-label="Reason for rejecting" placeholder="Reason for rejecting" value={note} onChange={(e) => setNote(e.target.value)} className="max-w-xs" />
      <SecondaryButton disabled={busy || note.trim().length < 3} onClick={() => onReject(note.trim())}>Reject</SecondaryButton>
    </div>
  );
}

// ── VIN / engine number ──────────────────────────────────────────────────────

export function StockIdentityPanel({ vehicle, receipt, invoiced, gatePass }: { vehicle: StockVehicle; receipt?: Record<string, unknown>; invoiced: boolean; gatePass: boolean }) {
  const { can } = useSalesAccess();
  const { user } = useAuth();
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<IdentityForm>(emptyIdentity);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const state = correctionOf(receipt?.identityCorrection);
  const locked = identityLocked(vehicle, { invoiced, gatePass });
  const canRequest = can("goods-receipt", "create") && !locked && !state.pending && !!receipt;
  const blocked = decideBlock(state, user?.id ?? "", can("goods-receipt", "approve") || can("stock", "approve"));
  if (!receipt) return null;

  const submit = () => {
    const e = identityErrors(f, { vin: vehicle.vin, engineNo: vehicle.engineNo });
    setErrors(e);
    if (Object.keys(e).length) return;
    void run("Correction requested", () => requestStockIdentityCorrection(vehicle.stockNo, identityBody(f)), () => { setOpen(false); setF(emptyIdentity()); });
  };
  const p = state.pending;

  return (
    <Card title="VIN / engine-number correction" icon={Fingerprint} className="mb-5">
      {locked && <p className="text-[12px] text-[#777]">This vehicle is sold, invoiced or has a gate pass — Evolve holds its VIN and engine number; correct them in Evolve.</p>}
      {p && (
        <div className="border border-amber-200 bg-amber-50 rounded-lg p-3">
          <p className="text-[13px] font-medium">{LABEL[p.field as "vin" | "engineNo"] ?? "Value"}: {String(p.from)} → {String(p.to)} — requested by {p.requestedByName}</p>
          <p className="text-[12px] text-[#555] mt-1">{String(p.reason)} · Evidence: {String(p.evidence)}</p>
          <Decide blocked={blocked} busy={busy}
            onApprove={() => void run("Correction approved", () => decideStockIdentityCorrection(vehicle.stockNo, { requestId: p.id, decision: "Approved" }))}
            onReject={(note) => void run("Correction rejected", () => decideStockIdentityCorrection(vehicle.stockNo, { requestId: p.id, decision: "Rejected", note }))} />
        </div>
      )}
      {canRequest && !open && <SmallButton onClick={() => setOpen(true)}>Request a correction</SmallButton>}
      {open && (
        <div className="space-y-3 mt-2">
          <FormGrid>
            <Field label="Field" required>
              <SelectInput value={f.field} onChange={(e) => setF({ ...f, field: e.target.value as IdentityForm["field"] })} options={[{ value: "vin", label: "VIN" }, { value: "engineNo", label: "Engine number" }]} />
            </Field>
            <Field label={`Corrected ${LABEL[f.field].toLowerCase()}`} required error={errors.value} hint={`Now: ${f.field === "vin" ? vehicle.vin : vehicle.engineNo}`}>
              <TextInput value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} className="font-mono uppercase" error={!!errors.value} />
            </Field>
          </FormGrid>
          <Field label="Reason" required error={errors.reason}><TextArea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
          <Field label="Evidence" required error={errors.evidence} hint="e.g. photo of the VIN plate, supplier invoice, registration papers"><TextInput value={f.evidence} onChange={(e) => setF({ ...f, evidence: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton disabled={busy} onClick={submit}>Request correction</PrimaryButton>
          </div>
        </div>
      )}
      {state.history.length > 0 && (
        <ul className="mt-3 text-[12px] text-[#555] space-y-1">
          {[...state.history].reverse().map((h, i) => (
            <li key={i}>{String(h.at ?? "").slice(0, 16).replace("T", " ")} · {String(h.action)} · {LABEL[h.field as "vin" | "engineNo"] ?? ""} {String(h.from)} → {String(h.to)}{h.decidedByName ? ` · ${String(h.decidedByName)}` : ` · ${String(h.requestedByName ?? "")}`}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ── Won correction ───────────────────────────────────────────────────────────

export function WonCorrectionPanel({ enquiry }: { enquiry: Enquiry }) {
  const { can } = useSalesAccess();
  const { user } = useAuth();
  const data = useSalesData();
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<WonForm>(emptyWon);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const state = correctionOf((enquiry as unknown as Record<string, unknown>).wonCorrection);
  const invoiced = data.deals.some((d) => d.enquiryId === enquiry.id && !!d.invoiceNo && d.status !== "Cancelled");
  const reasons = ((data.extra["salesProgress.lostReasons"] as { name: string; active: boolean }[] | undefined) ?? LOST_REASONS).filter((r) => r.active).map((r) => r.name);
  const canRequest = (can("crm", "create") || can("crm", "edit")) && canRequestWon(enquiry, invoiced) && !state.pending;
  const blocked = decideBlock(state, user?.id ?? "", can("crm", "approve"));
  if (enquiry.status !== "Won" && !state.pending) return null;

  const submit = () => {
    const e = wonErrors(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    void run("Won correction requested", () => requestWonCorrection(enquiry.id, wonBody(f)), () => { setOpen(false); setF(emptyWon()); });
  };
  const p = state.pending;

  return (
    <Card title="Won correction" icon={Undo2} className="mb-4">
      {invoiced && !p && <p className="text-[12px] text-[#777]">Won through a recorded Evolve invoice — it is correct. If the sale was invoiced in error, cancel it (Payment › Cancel Sale).</p>}
      {p && (
        <div className="border border-amber-200 bg-amber-50 rounded-lg p-3">
          <p className="text-[13px] font-medium">Won → {String(p.targetStatus)} — requested by {p.requestedByName}</p>
          <p className="text-[12px] text-[#555] mt-1">{String(p.reason)}</p>
          <Decide blocked={blocked} busy={busy}
            onApprove={() => void run("Won correction approved", () => decideWonCorrection(enquiry.id, { requestId: p.id, decision: "Approved" }))}
            onReject={(note) => void run("Won correction rejected", () => decideWonCorrection(enquiry.id, { requestId: p.id, decision: "Rejected", note }))} />
        </div>
      )}
      {canRequest && !open && <SmallButton onClick={() => setOpen(true)}>Request Won correction</SmallButton>}
      {open && (
        <div className="space-y-3 mt-2">
          <Field label="Stage it should be in" required error={errors.targetStatus}>
            <SelectInput value={f.targetStatus} onChange={(e) => setF({ ...f, targetStatus: e.target.value })} placeholder="Choose" options={[...WON_TARGETS]} />
          </Field>
          <Field label="Reason" required error={errors.reason}><TextArea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
          {f.targetStatus === "Lost" && (
            <FormGrid>
              <Field label="Lost reason" required error={errors.lostReason}><SelectInput value={f.lostReason} onChange={(e) => setF({ ...f, lostReason: e.target.value })} placeholder="Choose" options={reasons} /></Field>
              <Field label="Competitor" required error={errors.competitor}><SelectInput value={f.competitor} onChange={(e) => setF({ ...f, competitor: e.target.value })} placeholder="Choose" options={COMPETITORS} /></Field>
              <Field label="Note" required error={errors.note}><TextInput value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            </FormGrid>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton disabled={busy} onClick={submit}>Request correction</PrimaryButton>
          </div>
        </div>
      )}
    </Card>
  );
}
