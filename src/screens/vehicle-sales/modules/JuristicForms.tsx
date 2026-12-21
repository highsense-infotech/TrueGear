// Sales Order › Juristic Finance Application and UBO (Ownership Structure)
// Declaration (doc 25, Phase A6; only when VITE_VS_ELT_FORMS is on). Print
// only, for wet signature, for company customers — or blank.
//
// Pre-filled only with what TrueGear already holds for the customer (name,
// reg. no., phone, e-mail); everything else prints blank (Phase B1 / B2).
// Nothing is stored or uploaded, KYC stays off, nothing is gated.

import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { PageHeader, Card, Field, SelectInput, Notice, PrimaryButton, Toggle } from "../components/ui";
import { PrintDocument, Keep, PageBreak } from "../components/PrintDocument";
import { useLetterhead } from "../data/letterheadSettings";
import { CONFIRM_MARKER_RE, fillTermsTokens, isPlaceholder, termsFor } from "../data/letterhead";
import {
  CONFIRM_UBO_NOTE, ENTITY_TYPES, RELATED_PARTY_ROWS, UBO_ROWS, UBO_WORDING, isJuristicCustomer, juristicFields, uboFields,
  type JuristicFields, type UboFields,
} from "../data/juristicForms";
import { useSalesData, customerById, stockByNo, type Deal } from "../data/store";

const HIGHLIGHT = "bg-amber-100 text-amber-800 px-0.5 rounded";
const CELL = "border border-[#555] px-1 py-[1px] align-top";

// ── shared screen frame: pick a company deal, or print the blank form ─────────

function useJuristicDeal() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  // Company customers only: individual buyers use the existing Finance Application.
  const list = data.deals.filter((d) => d.status !== "Cancelled" && isJuristicCustomer(customerById(d.customerId)));
  const blank = params.get("blank") === "1" || list.length === 0;
  const deal = blank ? undefined : list.find((d) => d.id === params.get("deal")) ?? list[0];
  const select = (patch: Record<string, string | null>) => setParams((p) => {
    for (const [k, v] of Object.entries(patch)) { if (v === null) p.delete(k); else p.set(k, v); }
    return p;
  }, { replace: true });
  return { list, blank, deal, customer: customerById(deal?.customerId), select };
}

function Frame({ list, blank, deal, select, what, children }: {
  list: Deal[]; blank: boolean; deal?: Deal; select: (p: Record<string, string | null>) => void; what: string; children: ReactNode;
}) {
  return (
    <>
      <PageHeader actions={
        <>
          <label className="flex items-center gap-2 text-[12px] text-[#555] mr-2">
            <Toggle checked={blank} disabled={list.length === 0} onChange={(on) => select({ blank: on ? "1" : null })} label="Blank form for paper" /> Blank form (paper)
          </label>
          <PrimaryButton icon={Printer} onClick={() => window.print()}>Print {what}</PrimaryButton>
        </>
      } />
      {!blank && (
        <Card className="mb-5">
          <Field label="Company deal" htmlFor="jf-pick">
            <SelectInput id="jf-pick" value={deal?.id ?? ""} onChange={(e) => select({ deal: e.target.value })}
              options={list.map((d) => ({ value: d.id, label: `${d.id} — ${customerById(d.customerId)?.name ?? "Unknown"} · ${stockByNo(d.stockNo)?.model ?? d.stockNo}` }))} />
          </Field>
        </Card>
      )}
      <Notice tone="info" className="mb-5">
        {list.length === 0 ? "No deals with a company customer yet — showing the blank form. " : blank ? "Blank form for paper use. " : "Pre-filled only with what TrueGear holds for this customer; everything else is completed by hand. "}
        Print only, for wet signature: nothing is stored or uploaded.
      </Notice>
      {children}
    </>
  );
}

// ── Juristic Finance Application (2 pages) ────────────────────────────────────

const Bar = ({ children }: { children: ReactNode }) => (
  <tr><td colSpan={6} className="bg-[#bdbdbd] border border-[#555] px-2 py-[1px] text-[8.5px]"><span className="underline">{children}</span></td></tr>
);
const FieldRow = ({ label, value, n }: { label: string; value?: ReactNode; n?: string }) => (
  <tr><td className={CELL}>{n && <span className="mr-1">{n}</span>}{label}</td><td colSpan={5} className={CELL}>{value}</td></tr>
);
const AddressRow = ({ label, value }: { label: string; value?: ReactNode }) => (
  <tr className="h-[26px]">
    <td className={CELL}>{label}</td><td colSpan={3} className={CELL}>{value}</td>
    <td className={`${CELL} text-center text-[7.5px]`}>YEARS AT<br />ADDRESS:</td><td className={CELL} />
  </tr>
);
const Tick = ({ on }: { on?: boolean }) => <span className="inline-block w-[9px] h-[9px] border border-[#555] align-middle ml-1 text-center leading-[8px] text-[8px]">{on ? "×" : ""}</span>;
/** A row of option cells (label + box), e.g. legal entity. `spans` lets 4 options fill 5 columns. */
const OptionRow = ({ label, options, ticked, spans }: { label: string; options: readonly string[]; ticked?: string | null; spans?: number[] }) => (
  <tr>
    <td className={CELL}>{label}</td>
    {options.map((o, i) => <td key={o} colSpan={spans?.[i] ?? 1} className={`${CELL} text-center`}>{o}<Tick on={ticked === o} /></td>)}
  </tr>
);
/** Options header row with an empty answer row under it (marital status, property ownership …). */
const OptionGrid = ({ label, options, rand }: { label: string; options: readonly string[]; rand?: boolean }) => (
  <>
    <tr><td rowSpan={2} className={CELL}>{label}</td>{options.map((o, i) => <td key={o} colSpan={i === options.length - 1 && options.length === 4 ? 2 : 1} className={`${CELL} text-center`}>{o}</td>)}</tr>
    <tr className="h-[15px]">{options.map((o, i) => <td key={o} colSpan={i === options.length - 1 && options.length === 4 ? 2 : 1} className={CELL}>{rand && i === options.length - 1 ? "R" : ""}</td>)}</tr>
  </>
);
const PROPERTY = ["OWNED", "RENTED", "BOND HOLDER", "OUTSTANDING BALANCE"] as const;

function Person({ n, kind }: { n: string; kind: "shareholder" | "director" }) {
  return kind === "shareholder" ? (
    <>
      <FieldRow n={n} label="NAME:" />
      <FieldRow label="ID / REG. NO:" />
      <OptionRow label="LEGAL ENTITY:" options={ENTITY_TYPES} />
      <AddressRow label="PHYSICAL / RESIDENTIAL ADDRESS:" />
      <OptionGrid label="PROPERTY OWNERSHIP" options={PROPERTY} rand />
    </>
  ) : (
    <>
      <FieldRow n={n} label={n === "1" ? "FULL NAME:" : "NAME:"} />
      <FieldRow label="ID / REG NO:" />
      <FieldRow label="CELLPHONE NUMBER:" />
      <AddressRow label="PHYSICAL / RESIDENTIAL ADDRESS:" />
      <FieldRow label="MONTHLY GROSS INCOME" value="R" />
      <OptionGrid label="MARITAL STATUS" options={["SINGLE", "MARRIED", "DIVORCED", "WIDOWED"]} />
      <OptionGrid label="IF MARRIED" options={["OCOP / ANC", "ICOP / COP", "TRIBAL LAW", "OTHER"]} />
      <OptionGrid label="PROPERTY OWNERSHIP" options={PROPERTY} rand />
    </>
  );
}

function Colgroup() {
  return <colgroup><col className="w-[29%]" /><col /><col /><col /><col /><col /></colgroup>;
}

function JuristicBody({ f, consent }: { f: JuristicFields; consent: string }) {
  const placeholderConsent = isPlaceholder(consent);
  return (
    <div className="text-[8px] leading-tight">
      <table className="table-fixed">
        <Colgroup />
        <tbody>
          <Bar>APPLICANT</Bar>
          <FieldRow label="APPLICANT NAME:" value={f.applicantName} />
          <FieldRow label="REG NO / ID NO:" value={f.regNo} />
          <OptionRow label="LEGAL ENTITY:" options={ENTITY_TYPES} ticked={f.entityType} />
          <FieldRow label="VAT NO:" value={f.vatNo} />
          <FieldRow label="TAX NO:" />
          <AddressRow label="PHYSICAL ADDRESS:" value={f.physicalAddress} />
          <FieldRow label="PO BOX ADDRESS:" />
          <FieldRow label="TEL NO:" value={f.tel} />
          <FieldRow label="FAX NO:" />
          <FieldRow label="E-MAIL ADDRESS:" value={f.email} />
          <FieldRow label="TRADING COMMENCED:" />
          <FieldRow label="NATURE OF BUSINESS:" />
          <FieldRow label="NUMBER OF EMPLOYEES:" />
          <FieldRow label="HOLDING CO. NAME (If applicable):" />
          <FieldRow label="REG NO:" />
          <Bar>SHAREHOLDERS DETAILS</Bar>
          <Person n="1" kind="shareholder" />
          <Person n="2" kind="shareholder" />
          <Bar>DIRECTOR / MEMBER / TRUSTEE / REPRESENTATIVE / INDIVIDUAL DETAILS</Bar>
          <Person n="1" kind="director" />
          <Person n="2" kind="director" />
        </tbody>
      </table>
      <PageBreak />
      <table className="table-fixed">
        <Colgroup />
        <tbody>
          <Bar>4. BANKING DETAILS</Bar>
          {["BANK NAME:", "BRANCH:", "BRANCH CODE:", "ACCOUNT NO:", "DATE ACC. OPENED:", "OVERDRAFT LIMIT:", "SECURITY HELD ON O/D:"].map((l) => <FieldRow key={l} label={l} />)}
          <Bar>5. AUDITOR / ACCOUNTING OFFICER DETAILS</Bar>
          {["NAME:", "CONTACT PERSON:", "CONTACT DETAILS:", "FINANCIAL YEAR END:", "ANNUAL TURNOVER:", "NET ASSET VALUE:"].map((l) => <FieldRow key={l} label={l} />)}
          <Bar>6. INSURANCE DETAILS</Bar>
          {["NAME OF INSURER:", "CONTACT PERSON:", "CONTACT DETAILS:"].map((l) => <FieldRow key={l} label={l} />)}
          <Bar>7. LANDLORD DETAILS</Bar>
          {["NAME OF LANDLORD:", "CONTACT PERSON:", "LANDLORD ADDRESS:", "CONTACT DETAILS:"].map((l) => <FieldRow key={l} label={l} />)}
          <Bar>8. BUSINESS PREMISES</Bar>
          <OptionGrid label="PROPERTY OWNERSHIP" options={PROPERTY} rand />
          <tr><td colSpan={6} className="bg-[#d9d9d9] border border-[#555] px-1 py-[1px]">IF OWNED:-</td></tr>
          <FieldRow label="REGISTERED OWNER:" />
          <FieldRow label="TERM OUTSTANDING:" />
          <OptionRow label="EQUIPPED WITH:" options={["OFFICES", "YARD", "WORKSHOP", "OTHER"]} spans={[2, 1, 1, 1]} />
          <OptionRow label="SECURITY:" options={["ELECTRIC FENCING", "24 HOUR GUARDS", "FENCED", "OTHER"]} spans={[2, 1, 1, 1]} />
          <Bar>9. CONSENT</Bar>
        </tbody>
      </table>
      <Keep className="border-x border-b border-[#555] px-1.5 py-1 text-[7px]">
        <p className={`whitespace-pre-line ${placeholderConsent ? HIGHLIGHT : ""}`}>{consent}</p>
        <p className="font-bold mt-1.5">I confirm that:</p>
        {["I/We would like to be included in any Telemarketing Campaign.", "I/We would like to be included in any Marketing list that you may sell or distribute.", "I/We would like to be included in any mass distribution of emails or SMS messages"].map((l) => (
          <div key={l} className="grid grid-cols-[1fr_30mm_30mm] items-center mt-0.5"><span>{l}</span><span>Yes<Tick /></span><span>No<Tick /></span></div>
        ))}
        <table className="mt-1.5 table-fixed text-[8px]">
          <thead><tr>{["SIGNATURE", "FULL NAME", "DESIGNATION", "DATE"].map((h) => <th key={h} className="border border-[#555] font-bold py-[1px]">{h}</th>)}</tr></thead>
          <tbody><tr className="h-[42px]">{[0, 1, 2, 3].map((i) => <td key={i} className="border border-[#555]" />)}</tr></tbody>
        </table>
      </Keep>
    </div>
  );
}

export function JuristicFinancePrint() {
  const { list, blank, deal, customer, select } = useJuristicDeal();
  const { letterhead } = useLetterhead();
  const f = juristicFields(blank ? null : customer ? { ...customer, entityType: (customer as { entityType?: unknown }).entityType } : null);
  const consent = fillTermsTokens(termsFor(letterhead, "juristicFinance"), letterhead);
  return (
    <Frame list={list} blank={blank} deal={deal} select={select} what="application">
      <PrintDocument
        title="JURISTIC APPLICATION FOR FINANCE"
        header={<p className="text-right text-[13px] font-bold border-b border-[#555] pb-1 mb-1">JURISTIC APPLICATION FOR FINANCE</p>}
        // No ELT letterhead here: warn only while the consent text is unconfirmed.
        unconfirmed={isPlaceholder(consent) || CONFIRM_MARKER_RE.test(consent)}
        reference={blank ? "Juristic Application for Finance · blank form" : <>Juristic Application for Finance · {deal?.id}</>}
      >
        <JuristicBody f={f} consent={consent} />
      </PrintDocument>
    </Frame>
  );
}

// ── Ownership Structure (UBO) Declaration (1 page, ELT letterhead) ────────────

function Line({ value, className }: { value?: string; className: string }) {
  return <span className={`inline-block border-b border-[#555] px-1 align-bottom ${className}`}>{value || " "}</span>;
}

function UboBody({ f }: { f: UboFields }) {
  const w = UBO_WORDING;
  return (
    <div className="text-[10px] leading-snug">
      <p className="text-center text-[#555]">{w.intro}</p>
      <p className="mt-4 text-center"><Line value={f.businessName} className="min-w-[95mm]" /> <span className="font-semibold">{w.nameHint}</span></p>
      <p className="mt-2 text-center">{w.regLabel} <Line value={f.registrationNumber} className="min-w-[60mm]" /> {w.regHint}</p>
      <p className="mt-4 font-semibold text-[#555]">{w.disclosed}</p>
      <p className="mt-3 font-semibold">{w.structure}</p>
      <table className="mt-1.5 border border-[#999]">
        <thead><tr>{w.relatedHeaders.map((h) => <th key={h} className="border border-[#999] font-normal px-1 py-1 text-[9px]">{h}</th>)}</tr></thead>
        <tbody>{Array.from({ length: RELATED_PARTY_ROWS }, (_, i) => <tr key={i} className="h-[24px]">{w.relatedHeaders.map((h) => <td key={h} className="border border-[#999]" />)}</tr>)}</tbody>
      </table>
      <div className="mt-5 bg-[#d9d9d9] border border-[#999] px-2 py-1.5">
        <p className="text-center font-bold text-[11px]">{w.uboHeading}</p>
        <p className="text-[8px] mt-1">{w.uboNote} <span className={HIGHLIGHT}>{CONFIRM_UBO_NOTE}</span></p>
      </div>
      <table className="border border-[#999]">
        <colgroup><col className="w-[22%]" /><col className="w-[22%]" /><col /></colgroup>
        <thead><tr>{w.uboHeaders.map((h) => <th key={h} className="border border-[#999] font-normal px-1 py-1 text-[9px]">{h}</th>)}</tr></thead>
        <tbody>{Array.from({ length: UBO_ROWS }, (_, i) => <tr key={i} className="h-[24px]">{w.uboHeaders.map((h) => <td key={h} className="border border-[#999]" />)}</tr>)}</tbody>
      </table>
      <Keep className="mt-8">
        <table className="border border-[#999] text-[9px]">
          <colgroup><col className="w-[22%]" /><col className="w-[30%]" /><col className="w-[18%]" /><col /></colgroup>
          <tbody>
            <tr className="h-[20px]"><td className="border border-[#999] px-1">{w.signature.name}</td><td className="border border-[#999]" /><td className="border border-[#999] px-1">{w.signature.place}</td><td className="border border-[#999]" /></tr>
            <tr className="h-[20px]"><td className="border border-[#999] px-1">{w.signature.id}</td><td className="border border-[#999]" /><td className="border border-[#999] px-1">{w.signature.date}</td><td className="border border-[#999]" /></tr>
            <tr className="h-[60px]"><td className="border border-[#999] px-1 align-bottom">{w.signature.signature}</td><td className="border border-[#999]" /><td colSpan={2} className="border border-[#999]" /></tr>
          </tbody>
        </table>
      </Keep>
    </div>
  );
}

export function UboDeclarationPrint() {
  const { list, blank, deal, customer, select } = useJuristicDeal();
  const f = uboFields(blank ? null : customer ?? null);
  return (
    <Frame list={list} blank={blank} deal={deal} select={select} what="declaration">
      <PrintDocument
        title={UBO_WORDING.title}
        // The UBO note prints with a [confirm] marker (25a question 16).
        unconfirmed
        reference={blank ? "Ownership Structure Declaration · blank form" : <>Ownership Structure Declaration · {deal?.id}</>}
      >
        <UboBody f={f} />
      </PrintDocument>
    </Frame>
  );
}
