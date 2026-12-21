// Handover › Delivery & Acceptance Receipt (doc 25, Phase A4; only when
// VITE_VS_ELT_FORMS is on). ELT's one-page receipt on the shared A4 layout,
// filled from the handover record — or blank, for paper use.
//
// Read-only: nothing is stored or saved here, and nothing is gated by it (C4
// will gate gate-pass redemption later). Anything TrueGear does not capture
// prints as an empty line. The customer signature, when the handover has one,
// is shown through the existing authorised (audited) file link. Parts that
// depend on an open ELT question (25a questions 13 and 14) print highlighted.

import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { PageHeader, Card, Field, SelectInput, Notice, PrimaryButton, Toggle } from "../components/ui";
import { PrintDocument, Keep } from "../components/PrintDocument";
import { useStoredFileUrl } from "../components/useStoredFileUrl";
import type { StoredFile } from "../components/files";
import { useLetterhead } from "../data/letterheadSettings";
import { fillTermsTokens, termsFor } from "../data/letterhead";
import { useChecklistTemplate } from "../data/salesSettings";
import {
  COMPANY_REPRESENTATIVE_SENTENCE, CONFIRM_EXTERIOR_MEANING, CONFIRM_INDIVIDUAL_WORDING, DA_SECTIONS, ELT_DA_ITEMS, EXTERIOR_YES_MEANS,
  declarationText, receiptFields, type ReceiptFields, type ReceiptInput,
} from "../data/deliveryReceipt";
import { useSalesData, usePersistentState, customerById, dealById, stockByNo, type Handover } from "../data/store";

const HIGHLIGHT = "bg-amber-100 text-amber-800 px-0.5 rounded";

/** An answer line: the value underlined, or an empty underlined space. */
function Line({ value, className = "min-w-[45mm]" }: { value?: string; className?: string }) {
  return <span className={`inline-block border-b border-[#555] align-bottom px-1 ${className}`}>{value || " "}</span>;
}

function SectionBar({ children }: { children: ReactNode }) {
  return <div className="border-2 border-[#333] text-center text-[9.5px] font-bold tracking-wide py-px mt-1.5 mb-1">{children}</div>;
}

function CustomerSignature({ file }: { file: StoredFile }) {
  const url = useStoredFileUrl(file);
  return url ? <img src={url} alt="Customer signature" className="h-9 w-auto max-w-[55mm] object-contain" /> : <Line />;
}

function ReceiptBody({ f, declaration }: { f: ReceiptFields; declaration: string }) {
  const tick = (id: string, col: "YES" | "NO") => (f.answers[id] === col ? "✓" : "");
  return (
    <div className="text-[10px] leading-snug">
      <SectionBar>CUSTOMER DETAILS:</SectionBar>
      <div className="flex justify-between gap-4">
        <p>Company Name: <Line value={f.companyName} className="min-w-[60mm]" /></p>
        <p>Responsible person: <Line value={f.responsiblePerson} className="min-w-[50mm]" /></p>
      </div>
      <p className="mt-0.5">Contact Number: <Line value={f.contactNumber} /></p>

      <SectionBar>VEHICLE DETAILS:</SectionBar>
      <div className="grid grid-cols-3 gap-x-4 gap-y-0.5">
        <p>Make: <Line value={f.make} className="min-w-[30mm]" /></p>
        <p>Model: <Line value={f.model} className="min-w-[35mm]" /></p>
        <p>Year: <Line value={f.year} className="min-w-[20mm]" /></p>
        <p>VIN No: <Line value={f.vin} className="min-w-[38mm]" /></p>
        <p>Eng no: <Line value={f.engineNo} className="min-w-[34mm]" /></p>
        <p>Mileage at delivery: <Line value={f.mileageAtDelivery} className="min-w-[20mm]" /></p>
      </div>

      <table className="mt-1.5 border-2 border-[#333] text-[9px] leading-tight">
        <thead>
          <tr>
            <th className="text-left font-bold italic px-1.5 py-0.5 border border-[#333]">ITEM CHECKED / RECEIVED</th>
            <th className="w-[16mm] font-bold italic px-1 py-0.5 border border-[#333]">YES</th>
            <th className="w-[16mm] font-bold italic px-1 py-0.5 border border-[#333]">NO</th>
          </tr>
        </thead>
        <tbody>
          {DA_SECTIONS.map((section) => [
            <tr key={section}>
              <td colSpan={3} className="px-1.5 py-0 border border-[#333] font-bold italic uppercase">
                {section}
                {section === "Exterior" && <span className={`${HIGHLIGHT} ml-2 normal-case not-italic font-normal`}>{CONFIRM_EXTERIOR_MEANING}</span>}
              </td>
            </tr>,
            ...ELT_DA_ITEMS.filter((i) => i.category === section).map((it, n) => (
              <tr key={it.id}>
                <td className="px-1.5 py-[2px] border border-[#333]"><span className="inline-block w-5 text-right mr-2">{n + 1}</span>{it.label.toUpperCase()}</td>
                <td className="text-center border border-[#333]">{tick(it.id, "YES")}</td>
                <td className="text-center border border-[#333]">{tick(it.id, "NO")}</td>
              </tr>
            )),
          ])}
        </tbody>
      </table>

      <Keep className="mt-2">
        <p className="font-bold italic">DECLARATION:</p>
        <p className="whitespace-pre-line mt-0.5">{declaration}</p>
        <p className="mt-2 font-semibold">
          Signed at <Line value={f.signedAt} className="min-w-[38mm]" /> on this day <Line value={f.day} className="min-w-[12mm]" /> of this month{" "}
          <Line value={f.month} className="min-w-[26mm]" /> 20<Line value={f.yearSuffix} className="min-w-[8mm]" />
        </p>
        <div className="mt-2">
          {f.buyer === "individual" ? (
            <p><span className={HIGHLIGHT}>{CONFIRM_INDIVIDUAL_WORDING}</span></p>
          ) : (
            <>
              <p>I <Line value={f.representativeName} className="min-w-[50mm]" /> {COMPANY_REPRESENTATIVE_SENTENCE}</p>
              {f.buyer === "unknown" && <p className="mt-1">For a private buyer: <span className={HIGHLIGHT}>{CONFIRM_INDIVIDUAL_WORDING}</span></p>}
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-8 mt-3 font-semibold">
          <div className="flex items-end gap-2">
            <span className="whitespace-nowrap">Customer signature:</span>
            {f.customerSignatureFile ? <CustomerSignature file={f.customerSignatureFile as StoredFile} />
              : f.customerSignedNotStored ? <span className="font-normal italic text-[#555]">Signed on screen at handover — not stored</span>
              : <Line />}
          </div>
          <div className="flex items-end gap-2">
            <span className="whitespace-nowrap">Sales executive signature:</span><Line />
          </div>
        </div>
      </Keep>
    </div>
  );
}

export function DeliveryReceipt() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  const list: Handover[] = data.handovers.filter((h) => dealById(h.dealId)?.status !== "Cancelled");
  const blank = params.get("blank") === "1" || list.length === 0;
  const handover = blank ? undefined : list.find((h) => h.stockNo === params.get("stock")) ?? list[0];
  const { letterhead } = useLetterhead();
  const { items } = useChecklistTemplate("delivery");
  // Read only — this screen never writes the checklist record.
  const [checklist] = usePersistentState<ReceiptInput["checklist"] | null>(`handover.checklist.${handover?.stockNo ?? "-"}`, null);

  const deal = dealById(handover?.dealId);
  const customer = customerById(deal?.customerId);
  const vehicle = stockByNo(handover?.stockNo);
  const f = receiptFields(blank ? {} : {
    customer: customer ? { name: customer.name, type: customer.type, phone: customer.phone } : undefined,
    vehicle: vehicle ? { make: vehicle.make, model: vehicle.model, year: vehicle.year, vin: vehicle.vin, engineNo: vehicle.engineNo } : undefined,
    checklist: checklist ?? undefined,
    items,
  });
  const declaration = fillTermsTokens(declarationText(termsFor(letterhead, "deliveryAcceptance", vehicle?.make)), letterhead);
  const select = (patch: Record<string, string | null>) => setParams((p) => {
    for (const [k, v] of Object.entries(patch)) { if (v === null) p.delete(k); else p.set(k, v); }
    return p;
  }, { replace: true });

  return (
    <>
      <PageHeader actions={
        <>
          <label className="flex items-center gap-2 text-[12px] text-[#555] mr-2">
            <Toggle checked={blank} disabled={list.length === 0} onChange={(v) => select({ blank: v ? "1" : null })} label="Blank form for paper" /> Blank form (paper)
          </label>
          <PrimaryButton icon={Printer} onClick={() => window.print()}>Print receipt</PrimaryButton>
        </>
      } />
      {!blank && (
        <Card className="mb-5">
          <Field label="Vehicle" htmlFor="dar-pick">
            <SelectInput id="dar-pick" value={handover?.stockNo ?? ""} onChange={(e) => select({ stock: e.target.value })}
              options={list.map((h) => ({ value: h.stockNo, label: `${h.stockNo} — ${stockByNo(h.stockNo)?.model ?? ""} · ${customerById(dealById(h.dealId)?.customerId)?.name ?? "Unknown"}` }))} />
          </Field>
        </Card>
      )}
      <Notice tone="info" className="mb-5">
        {blank ? "Blank form for paper use. " : "Filled from the handover record; anything TrueGear does not capture prints as an empty line. "}
        Nothing is stored or saved here. Highlighted parts wait for ELT's answers (25a questions 13 and 14) or for the letterhead to be confirmed.
      </Notice>
      <PrintDocument
        title="DELIVERY AND ACCEPTANCE RECEIPT"
        make={vehicle?.make}
        reference={blank ? "Delivery & Acceptance Receipt · blank form" : <>Delivery & Acceptance Receipt · {handover?.dealId} · {handover?.stockNo}</>}
        aside={blank ? undefined : <><p>Deal {handover?.dealId}</p><p>Stock {handover?.stockNo}</p></>}
        // Open ELT questions print as [confirm] notes: Exterior YES / NO (q. 14) and the individual-buyer wording (q. 13).
        unconfirmed={EXTERIOR_YES_MEANS === null || f.buyer !== "company"}
      >
        <ReceiptBody f={f} declaration={declaration} />
      </PrintDocument>
    </>
  );
}
