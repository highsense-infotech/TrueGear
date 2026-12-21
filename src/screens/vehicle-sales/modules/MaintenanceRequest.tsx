// Sales Order › FAW Maintenance Contract Quotation Request (doc 25, Phase A5;
// only when VITE_VS_ELT_FORMS is on). FAW's own one-page form — FAW logo,
// FAW's layout and section order — filled from a FAW deal, or blank.
//
// Print only: nothing is e-mailed, uploaded, stored or sent to FAW, and nothing
// is gated. Only data TrueGear already has is filled; the operating details
// (body type, period, km, shifts, GCM %, profile …) print as empty lines and
// boxes until Phase B4 captures them. Dealer details and the "Please e-mail …
// to" address come from Settings › Letterhead & Terms, highlighted while they
// still need confirming.

import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { PageHeader, Card, Field, SelectInput, Notice, PrimaryButton, Toggle } from "../components/ui";
import { PrintDocument, Keep } from "../components/PrintDocument";
import { LetterheadValue } from "../components/LetterheadBlock";
import { useLetterhead } from "../data/letterheadSettings";
import { displayValue, logosFor, termsFor, type Letterhead } from "../data/letterhead";
import { footerNotes, isFawMake, requestFields, type RequestFields } from "../data/maintenanceRequest";
import { MAINTENANCE_PLANS } from "../data/mock";
import { useSalesData, customerById, stockByNo, userById } from "../data/store";

const HIGHLIGHT = "bg-amber-100 text-amber-800 px-0.5 rounded";
/** Letterhead & Terms fields printed on the form. */
const DEALER_PATHS = ["tradingName", "streetAddress.line1", "streetAddress.suburb", "streetAddress.city", "streetAddress.postalCode", "phones.0.number", "email", "fawMaintenanceRequestEmail"];

/** An answer line: the value underlined, or an empty underlined space. */
function Line({ children, className = "flex-1" }: { children?: ReactNode; className?: string }) {
  return <span className={`inline-block border-b border-[#555] min-h-[13px] px-1 align-bottom ${className}`}>{children || " "}</span>;
}

/** A labelled row: right-aligned label, then the answer line. */
function Row({ label, labelWidth = "w-[40mm]", children }: { label: string; labelWidth?: string; children?: ReactNode }) {
  return (
    <div className="flex items-end gap-2 mt-1">
      <span className={`${labelWidth} shrink-0 text-right`}>{label}</span>
      <Line>{children}</Line>
    </div>
  );
}

function Box({ ticked, label }: { ticked?: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 mr-5">
      <span className="inline-flex items-center justify-center w-[11px] h-[11px] border border-[#333] text-[9px] leading-none">{ticked ? "×" : ""}</span>
      {label}
    </span>
  );
}

function Bar({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`bg-[#111] text-white font-bold px-1.5 py-px mt-3 ${className}`}>{children}</div>;
}

function RequestBody({ f, l, sendTo, notes }: { f: RequestFields; l: Letterhead; sendTo: ReactNode; notes: string[] }) {
  const v = (path: string) => <LetterheadValue l={l} path={path} />;
  return (
    <div className="text-[10px] leading-snug">
      <div className="grid grid-cols-2 gap-x-6">
        <div>
          <Row label="Customer's Company Name">{f.companyName}</Row>
          <Row label="Customers Address">{f.address}</Row>
          <Row label="Area">{f.area}</Row>
          <Row label="Postal code">{f.postalCode}</Row>
        </div>
        <div>
          <Row label="Dealer" labelWidth="w-[26mm]">{v("tradingName")}</Row>
          <Row label="Physical adress" labelWidth="w-[26mm]">{v("streetAddress.line1")}</Row>
          <Row label="" labelWidth="w-[26mm]">{v("streetAddress.suburb")}{" "}{v("streetAddress.city")}</Row>
          <Row label="" labelWidth="w-[26mm]">{v("streetAddress.postalCode")}</Row>
          <Row label="Contact Number" labelWidth="w-[26mm]">{v("phones.0.number")}</Row>
          <Row label="Contact Person" labelWidth="w-[26mm]">{f.dealerContactPerson}</Row>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-6 mt-2">
        <div>
          <p className="font-bold">For attention:</p>
          <Row label="Client name">{f.clientName}</Row>
          <Row label="Contact number">{f.contactNumber}</Row>
          <Row label="Email address">{f.email}</Row>
          <Row label="Co registration number">{f.coRegNo}</Row>
          <Row label="Co VAT number">{f.coVatNo}</Row>
        </div>
        <div className="flex items-center"><div className="w-[60mm]"><Row label="Date:" labelWidth="w-[12mm]">{f.date}</Row></div></div>
      </div>

      <Bar>General Principles</Bar>
      <p className="mt-1">This Quotation Request Form covers the cost of servicing or maintaining of the Customer's vehicle within the scope of the following parameters (Set parameters are based on information provided by the Customer):</p>

      <div className="grid grid-cols-[1fr_52mm] gap-x-6">
        <div>
          <Bar>Select from the options below</Bar>
          <Row label="Body Type" labelWidth="w-[30mm] !text-left">{f.bodyType}</Row>
          <Row label="Application" labelWidth="w-[30mm] !text-left">{f.application}</Row>
          <Row label="Extra's E.g. Crane" labelWidth="w-[30mm] !text-left">{f.extras}</Row>
          <Row label="Sitework Conditions" labelWidth="w-[30mm] !text-left">{f.siteworkConditions}</Row>
        </div>
        <div className="border border-[#333] mt-3 self-start">
          <div className="bg-[#111] text-white font-bold px-1.5 py-px">Contract Type</div>
          <div className="p-2 space-y-1.5">
            <div><Box ticked={f.contractType === "service"} label="Service Contract" /></div>
            <div><Box ticked={f.contractType === "maintenance"} label="Maintenance Contract" /></div>
          </div>
        </div>
      </div>
      <p className="text-right italic mt-1">Indicate box with an: <span className="inline-flex items-center justify-center w-[11px] h-[11px] border border-[#333] text-[9px] not-italic">×</span></p>

      <Bar className="w-1/2">Vehicle Model Selection</Bar>
      <table className="mt-1 w-[60%] border border-[#333] text-[10px]">
        <tbody>
          {([["Vehicle Model", f.vehicleModel], ["Contract Period (months)", f.contractPeriod], ["Service Measure", f.serviceMeasure], ["Estimated usage per month", f.usagePerMonth]] as const).map(([label, value]) => (
            <tr key={label}>
              <td className="border border-[#333] px-1.5 py-0.5 w-[45%]">{label}</td>
              <td className="border border-[#333] px-1.5 py-0.5">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[8.5px] italic w-[60%] text-right">*Customers estimated kilometre usage per month*</p>

      <Bar className="w-1/2">Additional Information</Bar>
      <Row label="Shifts per day" labelWidth="w-[44mm] !text-left">{f.shiftsPerDay}</Row>
      <div className="flex items-end gap-2 mt-1"><span className="w-[44mm] shrink-0">Ancillary equipment</span><Line className="w-[60mm]">{f.ancillaryEquipment}</Line><span>E.g (P.T.O)</span></div>
      <Row label="Brief explanation of the operation" labelWidth="w-[44mm] !text-left">{f.operation}</Row>
      {!f.operation && <div className="mt-1.5"><Line className="w-full" /></div>}
      <Row label="Type of goods:" labelWidth="w-[44mm] !text-left">{f.typeOfGoods}</Row>
      <Row label="Lead distance per delivery (round trip kms):" labelWidth="w-[60mm] !text-left">{f.leadDistance}</Row>

      <div className="mt-3 flex items-center"><span className="w-[30mm] shrink-0">GCM Utilization:</span>{([25, 50, 75, 100] as const).map((g) => <Box key={g} label={`${g}%`} ticked={f.gcmUtilisation === g} />)}</div>
      <div className="mt-1.5 flex items-center"><span className="w-[30mm] shrink-0">Operation profile:</span>{(["On Road", "Off Road", "Extreme", "Mountainous"] as const).map((p) => <Box key={p} label={p} ticked={f.operationProfile.includes(p)} />)}</div>

      <Keep className="mt-4 space-y-1.5">
        <div className="grid grid-cols-2 gap-x-6">
          <Row label="Selling dealer:" labelWidth="w-[30mm] !text-left">{v("tradingName")}</Row>
          <Row label="E-mail address:" labelWidth="w-[24mm] !text-left">{v("email")}</Row>
        </div>
        <div className="grid grid-cols-2 gap-x-6">
          <Row label="Dealer Principal:" labelWidth="w-[30mm] !text-left" />
          <Row label="Signature:" labelWidth="w-[24mm] !text-left" />
        </div>
        <div className="grid grid-cols-2 gap-x-6">
          <Row label="Confirmed by the Client:" labelWidth="w-[30mm] !text-left" />
          <Row label="Signature:" labelWidth="w-[24mm] !text-left" />
        </div>
        <p className="font-bold mt-3">Please E-mail &lt;Quotation Request Form To&gt; <span className="underline">{sendTo}</span></p>
        <div className="flex justify-between mt-3 text-[9px]">
          <span>{notes[0]}</span>
          <span>{notes.slice(1).join(" ")}</span>
        </div>
      </Keep>
    </div>
  );
}

export function MaintenanceRequest() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  const { letterhead, logos } = useLetterhead();
  // FAW's form: only deals whose vehicle is a FAW (no Tata version).
  const list = data.deals.filter((d) => d.status !== "Cancelled" && isFawMake(stockByNo(d.stockNo)?.make));
  const blank = params.get("blank") === "1" || list.length === 0;
  const deal = blank ? undefined : list.find((d) => d.id === params.get("deal")) ?? list[0];
  const customer = customerById(deal?.customerId);
  const vehicle = stockByNo(deal?.stockNo);
  const f = requestFields(blank ? {} : {
    customer: customer ? { name: customer.name, type: customer.type, phone: customer.phone, email: customer.email, city: customer.city, regNumber: customer.regNumber } : undefined,
    vehicleModel: vehicle?.model,
    planName: MAINTENANCE_PLANS.find((m) => m.code === deal?.maintenance)?.name,
    repName: userById(deal?.repId)?.name,
    today: new Date(),
    contract: deal?.maintenanceContract,
  });
  const notes = footerNotes(termsFor(letterhead, "maintenanceRequest", "FAW")).split("\n").filter((x) => x.trim());
  const fawLogos = logosFor(logos, "FAW").brands;
  const select = (patch: Record<string, string | null>) => setParams((p) => {
    for (const [k, v] of Object.entries(patch)) { if (v === null) p.delete(k); else p.set(k, v); }
    return p;
  }, { replace: true });

  const header = (
    <div className="flex items-start justify-between pb-3 mb-1">
      <p className="text-[16px] font-bold mt-6 ml-[30%]">Quotation Request Form</p>
      {fawLogos.length
        ? <img src={fawLogos[0].dataUrl} alt={fawLogos[0].name} className="h-12 w-auto max-w-[150px] object-contain" />
        : <span className={`${HIGHLIGHT} text-[10px]`}>[FAW logo — add it in Letterhead &amp; Terms › Logos]</span>}
    </div>
  );

  return (
    <>
      <PageHeader actions={
        <>
          <label className="flex items-center gap-2 text-[12px] text-[#555] mr-2">
            <Toggle checked={blank} disabled={list.length === 0} onChange={(on) => select({ blank: on ? "1" : null })} label="Blank form for paper" /> Blank form (paper)
          </label>
          <PrimaryButton icon={Printer} onClick={() => window.print()}>Print request</PrimaryButton>
        </>
      } />
      {!blank && (
        <Card className="mb-5">
          <Field label="FAW deal" htmlFor="mr-pick">
            <SelectInput id="mr-pick" value={deal?.id ?? ""} onChange={(e) => select({ deal: e.target.value })}
              options={list.map((d) => ({ value: d.id, label: `${d.id} — ${stockByNo(d.stockNo)?.model ?? d.stockNo} · ${customerById(d.customerId)?.name ?? "Unknown"}` }))} />
          </Field>
        </Card>
      )}
      <Notice tone="info" className="mb-5">
        {list.length === 0 ? "No FAW deals yet — showing the blank form. " : blank ? "Blank form for paper use. " : "Filled from the deal; the operating details print empty until they are captured. "}
        Print only: nothing is e-mailed, stored or sent to FAW. Highlighted parts still need confirming in Settings › Letterhead &amp; Terms.
      </Notice>
      <PrintDocument
        title="Quotation Request Form"
        header={header}
        // Dealer details and the send-to address come from Letterhead & Terms: warn while any of them (or the FAW logo) is unconfirmed.
        unconfirmed={!fawLogos.length || DEALER_PATHS.some((p) => displayValue(letterhead, p).flagged)}
        reference={blank ? "FAW Maintenance Contract Quotation Request · blank form" : <>FAW Maintenance Contract Quotation Request · {deal?.id}</>}
      >
        <RequestBody f={f} l={letterhead} notes={notes} sendTo={<LetterheadValue l={letterhead} path="fawMaintenanceRequestEmail" />} />
      </PrintDocument>
    </>
  );
}

