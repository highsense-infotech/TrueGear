// Sales Order › Maintenance Contract (doc 25, Phase B4; only when
// VITE_VS_ELT_FORMS is on). The deal's maintenance contract details and the
// operating details FAW's Quotation Request Form asks for — stored on the deal
// (deal.maintenanceContract, JSON; no migration). The server checks the shape
// and that only Sales Order users change it. No file attachment yet.

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Save, FileText, Eraser } from "lucide-react";
import toast from "react-hot-toast";
import { PageHeader, Card, Field, FormGrid, SelectInput, TextInput, TextArea, Notice, PrimaryButton, SecondaryButton, EmptyState, ConfirmDialog } from "../components/ui";
import { previewToast } from "../components/helpers";
import { screenPath } from "../registry";
import {
  GCM_OPTIONS, LIMIT_KEYS, LIMIT_LABELS, PROFILES, contractFormOf, parseContractForm, totalUsage,
} from "../data/maintenanceContract";
import { isFawMake } from "../data/maintenanceRequest";
import { useSalesData, salesStore, customerById, stockByNo, type Deal } from "../data/store";

export function MaintenanceContractDetails() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  const list = data.deals.filter((d) => !!stockByNo(d.stockNo));
  const deal = list.find((d) => d.id === params.get("deal")) ?? list[0];
  if (!deal) return (<><PageHeader /><EmptyState title="No deals with a vehicle" message="Maintenance contract details belong to a deal (Sales Order › Sale Details)." /></>);
  return (
    <>
      <PageHeader />
      <Card className="mb-5">
        <Field label="Deal" htmlFor="mc-pick">
          <SelectInput id="mc-pick" value={deal.id} onChange={(e) => setParams((p) => { p.set("deal", e.target.value); return p; }, { replace: true })}
            options={list.map((d) => ({ value: d.id, label: `${d.id} — ${customerById(d.customerId)?.name ?? "Unknown"} · ${stockByNo(d.stockNo)?.model ?? d.stockNo}` }))} />
        </Field>
      </Card>
      <ContractForm key={deal.id} deal={deal} />
    </>
  );
}

function ContractForm({ deal }: { deal: Deal }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(() => contractFormOf(deal.maintenanceContract));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [clearing, setClearing] = useState(false);
  const locked = deal.status === "Cancelled";
  const hasStored = !!deal.maintenanceContract;
  const vehicle = stockByNo(deal.stockNo);
  const v = (k: string) => (typeof form[k] === "string" ? (form[k] as string) : "");
  const set = (k: string, value: string | string[]) => { setForm((f) => ({ ...f, [k]: value })); setErrors((e) => ({ ...e, [k]: "" })); };
  const unit = v("measure") === "hours" ? "hours" : "km";
  const preview = parseContractForm(form).value;
  const total = totalUsage(preview);
  const profiles = (Array.isArray(form.operationProfile) ? form.operationProfile : []) as string[];

  const save = () => {
    const { value, errors: e } = parseContractForm(form);
    setErrors(e);
    if (Object.keys(e).length) { toast.error("Fix the highlighted fields first"); return; }
    salesStore.update("deals", (d) => d.id === deal.id, { maintenanceContract: value });
    previewToast(`Maintenance contract details saved on ${deal.id}`);
  };

  const num = (k: string, label: string, hint?: string) => (
    <Field label={label} error={errors[k]} hint={hint} htmlFor={`mc-${k}`}>
      <TextInput id={`mc-${k}`} inputMode="decimal" className="no-spinner" value={v(k)} disabled={locked} onChange={(e) => set(k, e.target.value)} error={!!errors[k]} />
    </Field>
  );
  const txt = (k: string, label: string, hint?: string) => (
    <Field label={label} error={errors[k]} hint={hint} htmlFor={`mc-${k}`}>
      <TextInput id={`mc-${k}`} value={v(k)} disabled={locked} onChange={(e) => set(k, e.target.value)} error={!!errors[k]} />
    </Field>
  );

  return (
    <>
      <div className="flex justify-end gap-2 mb-5 flex-wrap">
        {isFawMake(vehicle?.make) && <SecondaryButton icon={FileText} onClick={() => navigate(`${screenPath("sales-order", "maintenance-request")}?deal=${deal.id}`)}>FAW maintenance request</SecondaryButton>}
        {hasStored && <SecondaryButton icon={Eraser} disabled={locked} onClick={() => setClearing(true)}>Clear details</SecondaryButton>}
        <PrimaryButton icon={Save} disabled={locked} onClick={save}>Save details</PrimaryButton>
      </div>
      <ConfirmDialog
        open={clearing}
        onClose={() => setClearing(false)}
        onConfirm={() => {
          // Sent as an explicit null: the server treats only null as a removal (an absent field is left as stored).
          salesStore.update("deals", (d) => d.id === deal.id, { maintenanceContract: null });
          setForm(contractFormOf(null));
          setErrors({});
          setClearing(false);
          previewToast(`Maintenance contract details cleared on ${deal.id}`);
        }}
        danger
        title="Clear maintenance contract details"
        confirmLabel="Clear"
        message={`Remove all maintenance contract and operating details from ${deal.id}? FAW's request form then prints them empty again.`}
      />
      {locked && <Notice tone="warning" className="mb-5">The deal is cancelled — its maintenance contract details cannot change.</Notice>}
      <Notice tone="info" className="mb-5">Saved on the deal. Only Sales Order users can change these details (checked by the server). They fill FAW's Maintenance Contract Quotation Request; no file is attached yet.</Notice>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        <Card title="Contract">
          <FormGrid>
            <Field label="Contract type" htmlFor="mc-type">
              <SelectInput id="mc-type" value={v("contractType")} disabled={locked} onChange={(e) => set("contractType", e.target.value)}
                options={[{ value: "", label: "Not set" }, { value: "service", label: "Service contract" }, { value: "maintenance", label: "Maintenance contract" }]} />
            </Field>
            {num("periodMonths", "Contract period (months)", "1 – 120")}
            <Field label="Service measure" htmlFor="mc-measure">
              <SelectInput id="mc-measure" value={v("measure")} disabled={locked} onChange={(e) => set("measure", e.target.value)}
                options={[{ value: "", label: "Not set" }, { value: "km", label: "Kilometres" }, { value: "hours", label: "Hours" }]} />
            </Field>
            {num("usagePerMonth", `Estimated usage per month (${unit})`)}
            {num("serviceInterval", `Service interval (${unit})`)}
            {num("costPerUnit", `Cost per ${unit === "hours" ? "hour" : "km"} (R, excl. VAT)`)}
          </FormGrid>
          <p className="text-[12px] text-[#666] mt-3">Total contract usage: <span className="font-medium text-[#333]">{total === null ? "—" : `${total.toLocaleString("en-ZA")} ${unit}`}</span></p>
        </Card>
        <Card title="Contract provisions" subtitle="Limitation / replacement counts from FAW's quotation.">
          <FormGrid>
            {LIMIT_KEYS.map((k) => num(`limits.${k}`, LIMIT_LABELS[k], "0 – 99"))}
            <Field label="Breakdown servicing" htmlFor="mc-breakdown">
              <SelectInput id="mc-breakdown" value={v("limits.breakdownServicing")} disabled={locked} onChange={(e) => set("limits.breakdownServicing", e.target.value)}
                options={[{ value: "", label: "Not set" }, { value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />
            </Field>
          </FormGrid>
        </Card>
        <Card title="Operating details" subtitle="As FAW's Quotation Request Form asks for them." className="xl:col-span-2">
          <FormGrid cols={3}>
            {txt("bodyType", "Body type")}
            {txt("application", "Application")}
            {txt("extras", "Extras (e.g. crane)")}
            {txt("siteworkConditions", "Sitework conditions")}
            {txt("shiftsPerDay", "Shifts per day", "e.g. 1 shift of 9 hours")}
            {txt("ancillaryEquipment", "Ancillary equipment", "e.g. PTO")}
            {txt("typeOfGoods", "Type of goods")}
            {num("leadDistanceKm", "Lead distance per delivery (round trip, km)")}
            <Field label="GCM utilisation" htmlFor="mc-gcm">
              <SelectInput id="mc-gcm" value={v("gcmUtilisation")} disabled={locked} onChange={(e) => set("gcmUtilisation", e.target.value)}
                options={[{ value: "", label: "Not set" }, ...GCM_OPTIONS.map((g) => ({ value: String(g), label: `${g}%` }))]} />
            </Field>
          </FormGrid>
          <Field label="Brief explanation of the operation" className="mt-4" error={errors.operation} htmlFor="mc-operation">
            <TextArea id="mc-operation" value={v("operation")} disabled={locked} onChange={(e) => set("operation", e.target.value)} maxLength={1000} />
          </Field>
          <div className="mt-4">
            <p className="text-[13px] font-medium text-[#333] mb-1.5">Operation profile</p>
            <div className="flex gap-4 flex-wrap text-[13px] text-[#444]">
              {PROFILES.map((p) => (
                <label key={p} className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" className="accent-[#ff4f31]" disabled={locked} checked={profiles.includes(p)}
                    onChange={(e) => set("operationProfile", e.target.checked ? [...profiles, p] : profiles.filter((x) => x !== p))} /> {p}
                </label>
              ))}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
