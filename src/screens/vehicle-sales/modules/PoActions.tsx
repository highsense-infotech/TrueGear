// Purchase-order edit and short-close panels (doc 35, B02b), shown in the PO
// view on Purchase Orders. Edit only with VITE_VS_RECEIVING_RULES (pairs with
// VS_RECEIVING_RULES_ENABLED); short-close only with VITE_VS_RECEIVING_RULES and
// VITE_VS_PO_SHORT_CLOSE (pairs with VS_PO_SHORT_CLOSE_ENABLED + migration 0083).
// The server checks every rule; the forms only catch mistakes early.

import { useState } from "react";
import toast from "react-hot-toast";
import { PackageX, Pencil, Plus, Trash2 } from "lucide-react";
import { Field, FormGrid, Notice, PrimaryButton, SecondaryButton, SmallButton, TextArea, TextInput } from "../components/ui";
import { evolveErrorMessage, unwrap } from "../components/evolveHooks";
import { useSalesAccess } from "../access";
import { BRANCHES, fmtDate, type PurchaseOrder } from "../data/mock";
import { salesStore } from "../data/store";
import {
  canShortClose, editBody, editErrors, editableFields, lineRemaining, shortCloseBody, shortCloseErrors, type DraftForm,
} from "../data/poActions";
import { shortClosePurchaseOrder, updatePurchaseOrder } from "../../../api/vehicleSales.api";

const today = () => new Date().toISOString().slice(0, 10);

const formOf = (po: PurchaseOrder): DraftForm => ({
  supplier: po.supplier, branch: po.branch ?? "", expected: po.expected ?? "", notes: po.notes ?? "",
  lines: po.lines.map((l) => ({ modelCode: l.modelCode, model: l.model, colour: l.colour, qty: String(l.qty), unitCost: String(l.unitCost), spec: l.spec ?? "", make: l.make, series: l.series, year: l.year })),
});

/** Draft: header and lines. After submit: notes, and the receiving branch until the first unit is received. */
export function PoEditPanel({ po }: { po: PurchaseOrder }) {
  const { can } = useSalesAccess();
  const allowed = can("purchase-order", "create") || can("purchase-order", "edit");
  const fields = editableFields(po);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<DraftForm>(() => formOf(po));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  if (!allowed || !(fields.notes || fields.branch || fields.header)) return null;

  const setLine = (i: number, k: keyof DraftForm["lines"][number], v: string) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const save = async () => {
    const e = editErrors(po, f, today());
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const updated = unwrap(await updatePurchaseOrder(po.id, editBody(po, f)));
      if (updated) salesStore.applyServer({ purchaseOrder: updated });
      toast.success(`${po.id} updated`);
      setOpen(false);
    } catch (err) {
      toast.error(evolveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <div className="flex justify-end">
        <SmallButton icon={Pencil} onClick={() => { setF(formOf(po)); setErrors({}); setOpen(true); }}>
          {po.status === "Draft" ? "Edit draft" : fields.branch ? "Edit notes / branch" : "Edit notes"}
        </SmallButton>
      </div>
    );
  }
  return (
    <div className="border border-[#e5e7eb] rounded-lg p-3 space-y-3">
      <p className="text-[13px] font-medium text-[#333]">{po.status === "Draft" ? "Edit draft purchase order" : "Edit purchase order"}</p>
      {po.status !== "Draft" && (
        <Notice tone="info">
          After submit only the notes{fields.branch ? " and, until the first unit is received, the receiving branch" : ""} can change.
          For a new delivery date use <span className="font-medium">Revise ETA</span>.
        </Notice>
      )}
      <FormGrid>
        {fields.header && (
          <>
            <Field label="Supplier" required error={errors.supplier} htmlFor={`pe-sup-${po.id}`}><TextInput id={`pe-sup-${po.id}`} value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} error={!!errors.supplier} /></Field>
            <Field label="Expected date" error={errors.expected} htmlFor={`pe-exp-${po.id}`}><TextInput id={`pe-exp-${po.id}`} type="date" min={today()} value={f.expected} onChange={(e) => setF({ ...f, expected: e.target.value })} error={!!errors.expected} /></Field>
          </>
        )}
        {fields.branch && (
          <Field label="Receiving branch" htmlFor={`pe-br-${po.id}`}>
            <select id={`pe-br-${po.id}`} className="w-full border border-[#e5e7eb] rounded-lg px-3 py-2 text-[13px]" value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}>
              <option value="">Select branch</option>
              {BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
        )}
      </FormGrid>
      {fields.notes && <Field label="Notes" htmlFor={`pe-notes-${po.id}`}><TextArea id={`pe-notes-${po.id}`} rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>}
      {fields.lines && (
        <div className="space-y-2">
          <p className="text-[12px] font-medium text-[#333]">Vehicle lines</p>
          {errors.lines && <p className="text-[12px] text-red-600">{errors.lines}</p>}
          {f.lines.map((l, i) => (
            <div key={i} className="grid grid-cols-2 md:grid-cols-6 gap-2 items-end">
              <Field label="Model code" error={errors[`line.${i}.modelCode`]}><TextInput value={l.modelCode} onChange={(e) => setLine(i, "modelCode", e.target.value)} /></Field>
              <Field label="Model" error={errors[`line.${i}.model`]}><TextInput value={l.model} onChange={(e) => setLine(i, "model", e.target.value)} /></Field>
              <Field label="Colour"><TextInput value={l.colour} onChange={(e) => setLine(i, "colour", e.target.value)} /></Field>
              <Field label="Qty" error={errors[`line.${i}.qty`]}><TextInput type="number" min={1} value={l.qty} onChange={(e) => setLine(i, "qty", e.target.value)} /></Field>
              <Field label="Unit cost" error={errors[`line.${i}.unitCost`]}><TextInput type="number" min={0} value={l.unitCost} onChange={(e) => setLine(i, "unitCost", e.target.value)} /></Field>
              <SmallButton icon={Trash2} onClick={() => setF((x) => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))}>Remove</SmallButton>
            </div>
          ))}
          <SmallButton icon={Plus} onClick={() => setF((x) => ({ ...x, lines: [...x.lines, { modelCode: "", model: "", colour: "", qty: "1", unitCost: "", spec: "" }] }))}>Add line</SmallButton>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <SecondaryButton onClick={() => setOpen(false)}>Cancel</SecondaryButton>
        <PrimaryButton disabled={saving} onClick={save}>{saving ? "Saving…" : "Save changes"}</PrimaryButton>
      </div>
    </div>
  );
}

/** Close the units the supplier will not deliver (PO › approve; reason required). */
export function PoShortClosePanel({ po }: { po: PurchaseOrder }) {
  const { can } = useSalesAccess();
  const [open, setOpen] = useState(false);
  const [close, setClose] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const closedLines = po.lines.filter((l) => (l.closedQty ?? 0) > 0);

  const submit = async () => {
    const e = shortCloseErrors(po, close, reason);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const updated = unwrap(await shortClosePurchaseOrder(po.id, shortCloseBody(po, close, reason)));
      if (updated) salesStore.applyServer({ purchaseOrder: updated });
      toast.success(updated?.status === "Closed" ? `${po.id} closed` : `Units closed on ${po.id}`);
      setOpen(false); setClose({}); setReason("");
    } catch (err) {
      toast.error(evolveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      {po.closedAt && (
        <p className="text-[12px] text-[#555]">
          <span className="font-medium text-[#333]">Short-closed</span> {fmtDate(po.closedAt.slice(0, 10))} by {po.closedByName ?? "—"} — {po.closedReason}
          {closedLines.length > 0 && <> · {closedLines.map((l) => `${l.id}: ${l.closedQty} closed`).join(", ")}</>}
        </p>
      )}
      {canShortClose(po) && can("purchase-order", "approve") && !open && (
        <div className="flex justify-end"><SmallButton icon={PackageX} onClick={() => setOpen(true)}>Short-close units</SmallButton></div>
      )}
      {open && (
        <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-3">
          <p className="text-[13px] font-medium">Close units the supplier will not deliver</p>
          {errors.form && <p className="text-[12px] text-red-600">{errors.form}</p>}
          {errors.lines && <p className="text-[12px] text-red-600">{errors.lines}</p>}
          {po.lines.filter((l) => lineRemaining(l) > 0).map((l) => (
            <Field key={l.id} label={`${l.id} · ${l.model} ${l.colour} — ${lineRemaining(l)} still expected`} error={errors[`line.${l.id}`]}>
              <TextInput type="number" min={0} max={lineRemaining(l)} value={close[l.id] ?? ""} onChange={(e) => setClose({ ...close, [l.id]: e.target.value })} placeholder="0" />
            </Field>
          ))}
          <Field label="Reason" required error={errors.reason}><TextArea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2">
            <SecondaryButton onClick={() => setOpen(false)}>Cancel</SecondaryButton>
            <PrimaryButton disabled={saving} onClick={submit}>{saving ? "Closing…" : "Close units"}</PrimaryButton>
          </div>
        </div>
      )}
    </div>
  );
}
