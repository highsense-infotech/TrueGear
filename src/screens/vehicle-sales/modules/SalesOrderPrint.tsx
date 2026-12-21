// Sales Order › Print sales order (doc 25; only when VITE_VS_ELT_FORMS is on).
// The deal printed in the format of ELT's "Sales order.pdf" sample (an
// Evolve order print): letterhead left and logo right, Customer / Deliver To /
// document box, the vehicle details grid, the line table with tax per line,
// the important notice and Nett Total / VAT / ZAR Total, "Authorised By".
//
// The figures are the deal's own, calculated as on the quote and the proforma
// (data/salesOrderPrint.ts). Print only: nothing is stored or sent to Evolve.
// Letterhead and the notice text come from Settings › Letterhead & Terms
// ("Sales order (important notice)"); nothing is hard-coded. Evolve's own
// marks (software name, report reference, import/export code) are not printed.

import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Globe, Mail, MapPin, MapPinned, Phone, Printer, Wrench } from "lucide-react";
import { useCurrency } from "../../../context/CurrencyContext";
import { PageHeader, Card, Field, SelectInput, Notice, PrimaryButton, EmptyState } from "../components/ui";
import { PrintDocument, Keep } from "../components/PrintDocument";
import { AddressLine, HighlightedText, LetterheadValue } from "../components/LetterheadBlock";
import { useLetterhead } from "../data/letterheadSettings";
import { displayValue, fillTermsTokens, logosFor, termsFor, type Letterhead } from "../data/letterhead";
import { computeQuoteWith } from "../data/quoteMath";
import { CONFIRM_VAT_NOTE, dealQuoteInput, needsVatConfirm } from "../data/proforma";
import { dateLine, salesOrderRows, salesOrderTotals } from "../data/salesOrderPrint";
import { ACCESSORIES, FI_PRODUCTS, MAINTENANCE_PLANS, ON_ROAD, OEM_INCENTIVES } from "../data/mock";
import { useSalesData, customerById, stockByNo, userById } from "../data/store";

const HIGHLIGHT = "bg-amber-100 text-amber-800 px-0.5 rounded";
const GREY = "bg-[#e3e3e3]";
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ddmmyyyy = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const shown = (l: Letterhead, path: string) => displayValue(l, path).text.trim() !== "";

function OrderHeader({ make }: { make?: string }) {
  const { letterhead: l, logos } = useLetterhead();
  const { company } = logosFor(logos, make);
  const phones = l.phones.map((p, i) => ({ p, path: `phones.${i}.number` })).filter(({ path }) => shown(l, path));
  const [first, ...others] = phones;
  const icon = "inline shrink-0 mr-1 -mt-0.5";
  return (
    <div className="flex justify-between gap-6 text-[#111] mb-3">
      <div className="w-[56%] text-[9.5px] leading-snug">
        <p><LetterheadValue l={l} path="entityName" />{shown(l, "tradingName") && <> T/A <LetterheadValue l={l} path="tradingName" /></>}</p>
        <p className="text-[19px] font-bold leading-tight"><LetterheadValue l={l} path={shown(l, "tradingName") ? "tradingName" : "entityName"} /></p>
        <p className="border-t border-black pt-0.5 text-[8.5px]"><b>Reg No:</b> <LetterheadValue l={l} path="registrationNo" /> <b>| VAT No:</b> <LetterheadValue l={l} path="vatNo" /></p>
        <div className="mt-2 flex"><MapPin size={11} className={icon} /><AddressLine l={l} base="streetAddress" /></div>
        <div className="flex"><MapPinned size={11} className={icon} /><AddressLine l={l} base="postalAddress" /></div>
        {first && <p className="mt-2"><Phone size={11} className={icon} /><LetterheadValue l={l} path={first.path} /></p>}
        {others.length > 0 && (
          <p><Wrench size={11} className={icon} />{others.map(({ p, path }, i) => <span key={path}>{i > 0 && " | "}<LetterheadValue l={l} path={path} />{p.label ? ` (${p.label})` : ""}</span>)}</p>
        )}
        {shown(l, "email") && <p><Mail size={11} className={icon} /><LetterheadValue l={l} path="email" /></p>}
        {shown(l, "website") && <p><Globe size={11} className={icon} /><LetterheadValue l={l} path="website" /></p>}
      </div>
      <div className="text-right flex flex-col items-end">
        {company && <img src={company.dataUrl} alt={company.name} className="h-16 w-auto max-w-[260px] object-contain" />}
        <p className="mt-auto text-[11px] font-bold">Original</p>
        <p className="text-[20px] font-bold leading-tight">Sales Order</p>
        <p className="text-[11px] font-bold">VS</p>
      </div>
    </div>
  );
}

function TotalRow({ label, value, grey, bold, rule }: { label: string; value: string; grey?: boolean; bold?: boolean; rule?: boolean }) {
  return (
    <div className={`flex justify-between px-1.5 py-0.5 ${grey ? GREY : ""} ${bold ? "font-bold" : ""} ${rule ? "border-b-2 border-[#333]" : ""}`}>
      <span>{label}</span><span className="tabular-nums">{value}</span>
    </div>
  );
}

/** One label / value grid row group of the vehicle block (grey label row, value row). */
function GridRows({ cells }: { cells: [string, ReactNode][] }) {
  return (
    <>
      {cells.map(([label], i) => <div key={`l${i}`} className={`${GREY} font-bold px-1`}>{label}</div>)}
      {cells.map(([, value], i) => <div key={`v${i}`} className="px-1 min-h-[14px]">{value}</div>)}
    </>
  );
}

export function SalesOrderPrint() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  const { taxConfig } = useCurrency();
  const { letterhead } = useLetterhead();
  const list = data.deals.filter((d) => d.status !== "Cancelled" && !!stockByNo(d.stockNo));
  const deal = list.find((d) => d.id === params.get("deal")) ?? list[0];

  if (!deal) {
    return (<><PageHeader /><EmptyState title="No deals with a vehicle" message="A sales order is printed from a deal with a stock vehicle (Sales Order › Sale Details)." /></>);
  }

  const customer = customerById(deal.customerId);
  const v = stockByNo(deal.stockNo);
  const rep = userById(deal.repId);
  const manager = userById(deal.managerId);
  const meta = (data.extra["quotes.meta"] ?? {}) as Record<string, { onRoad?: boolean; promotion?: string }>;
  const q = computeQuoteWith(dealQuoteInput(deal, meta[`${deal.quoteId}-v${deal.quoteVersion}`], OEM_INCENTIVES), taxConfig.percentage, {
    vehicle: v, accessories: ACCESSORIES, fi: FI_PRODUCTS, plans: MAINTENANCE_PLANS, onRoad: ON_ROAD, incentives: OEM_INCENTIVES,
  });
  const rows = salesOrderRows(q.lines, taxConfig.percentage, v ? { make: v.make, model: v.model, stockNo: v.stockNo, vin: v.vin } : undefined);
  const totals = salesOrderTotals(q);
  const notice = fillTermsTokens(termsFor(letterhead, "salesOrder", v?.make), letterhead).split("\n").filter((x) => x.trim());
  const confirmVat = needsVatConfirm(q.lines);
  const unconfirmed = confirmVat || notice.some((x) => /\[[^\]\n]*\]/.test(x));
  const now = new Date();
  const printedAt = now.toTimeString().slice(0, 8);
  const printedOn = `${ddmmyyyy(now.toISOString().slice(0, 10))} ${printedAt}`;

  const docRows: [string, ReactNode][] = [
    ["Document No", deal.id],
    ["Document Date", ddmmyyyy(deal.created)],
    ["Account No", deal.arAccount || "-"],
    ["Quote No", deal.quoteId ? `${deal.quoteId}-V${deal.quoteVersion}` : "-"],
    ["Evolve Deal No", deal.evolveDealNo || "-"],
    ["Invoice No", deal.invoiceNo || "-"],
    ["Sales Rep", rep?.name ?? "-"],
    ["Sales Manager", manager?.name ?? "-"],
    ["Time Printed", printedAt],
  ];

  return (
    <>
      <PageHeader actions={<PrimaryButton icon={Printer} onClick={() => window.print()}>Print sales order</PrimaryButton>} />
      <Card className="mb-5">
        <Field label="Deal" htmlFor="so-pick">
          <SelectInput id="so-pick" value={deal.id} onChange={(e) => setParams((p) => { p.set("deal", e.target.value); return p; }, { replace: true })}
            options={list.map((d) => ({ value: d.id, label: `${d.id} — ${customerById(d.customerId)?.name ?? "Unknown"} · ${stockByNo(d.stockNo)?.model ?? d.stockNo}` }))} />
        </Field>
      </Card>
      <Notice tone="info" className="mb-5">
        Print only, in ELT's order format: nothing is stored or sent to Evolve. The figures are the deal's, calculated as on the quote. The notice text comes from
        Settings › Letterhead &amp; Terms › “Sales order (important notice)”.
      </Notice>

      <PrintDocument
        title="Sales Order"
        make={v?.make}
        header={<OrderHeader make={v?.make} />}
        headerIsLetterhead
        unconfirmed={unconfirmed}
        reference={<>Document No: {deal.id} · <b>**Original**</b> · Printed On {printedOn}</>}
      >
        <div className="text-[9.5px] text-[#111] leading-snug">
          {/* Customer / Deliver To / document box */}
          <Keep className="grid grid-cols-[1fr_1fr_auto] border-t border-b border-[#999]">
            <div className="pr-2">
              <p className={`${GREY} font-bold text-[11px] px-1`}>Customer</p>
              <div className="px-1 pt-0.5">
                <p className="uppercase">{customer?.name ?? "—"}</p>
                <p>{customer?.city ?? ""}</p>
                <p>{customer?.phone ?? ""}</p>
                <p>{customer?.email ?? ""}</p>
                {/* The customer's VAT no. is not captured (25a question 6): an empty value. */}
                <p className="mt-2">Vat No:</p>
                <p>Reg No: {customer?.type === "Company" ? customer.regNumber ?? "" : ""}</p>
              </div>
            </div>
            <div className="pr-2 border-r-2 border-[#666]">
              <p className={`${GREY} font-bold text-[11px] px-1`}>Deliver To</p>
              {/* TrueGear holds no separate delivery address: the customer's name and city. */}
              <div className="px-1 pt-0.5">
                <p>{customer?.name ?? ""}</p>
                <p>{customer?.city ?? ""}</p>
              </div>
            </div>
            <table className="ml-2 text-[9.5px] w-auto">
              <tbody>
                {docRows.map(([label, value]) => (
                  <tr key={label}><td className={`${GREY} font-bold text-right px-1 whitespace-nowrap`}>{label}</td><td className="px-1.5 whitespace-nowrap">{value}</td></tr>
                ))}
              </tbody>
            </table>
          </Keep>

          {/* Vehicle details */}
          <Keep className="mt-3 border-b-2 border-[#333]">
            <div className={`${GREY} flex justify-between font-bold px-1 border-t border-[#999]`}>
              <span>Vehicle Details :: {v ? `${v.make} ${v.model}` : deal.stockNo} | Deal No :: {deal.id}</span>
              <span className="pr-24"># {deal.stockNo}</span>
            </div>
            <div className="grid grid-cols-5">
              <GridRows cells={[["VIN No", v?.vin], ["Engine No", v?.engineNo], ["Reg No", v?.registration ?? ""], ["Stock No", v?.stockNo], ["M&M Code", v?.modelCode]]} />
              <GridRows cells={[["Year Model", v?.year], ["Registration Date", ""], ["Colour", v?.colour?.toUpperCase()], ["Odo Reading", v ? String(v.odometer ?? 0) : ""], ["Factory Job No", ""]]} />
              <GridRows cells={[["Contact/Driver", customer?.name ?? ""], ["Contact No", customer?.phone || "-"], ["Contact No Alternative", "-"], ["101 Check", ""], ["Selling Dealer", v?.branch ?? ""]]} />
            </div>
          </Keep>

          {/* Lines */}
          <table className="mt-4 text-[9.5px] border-b border-[#333]">
            <thead>
              <tr className="font-bold border-b border-[#333]">
                <th className="text-left px-1 py-1 w-[4%]">#</th>
                <th className="text-left px-1 py-1 w-[36%]">Description</th>
                <th className="text-right px-1 py-1 border-l border-[#333]">Amount Excl. Tax</th>
                <th className="text-center px-1 py-1">Tax Code</th>
                <th className="text-center px-1 py-1">Tax Rate</th>
                <th className="text-right px-1 py-1">Tax Amount</th>
                <th className="text-right px-1 py-1 border-l border-[#333]">Amount Incl. Tax</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.no} className="align-bottom break-inside-avoid">
                  <td className="px-1 py-0.5">{r.no}</td>
                  <td className="px-1 py-0.5">{r.description.map((d, i) => <p key={i}>{d}</p>)}</td>
                  <td className="px-1 py-0.5 text-right tabular-nums border-l border-[#333]">{money(r.excl)}</td>
                  <td className="px-1 py-0.5 text-center">{r.taxCode}</td>
                  <td className="px-1 py-0.5 text-center">{r.taxRate.toFixed(2)}%</td>
                  <td className="px-1 py-0.5 text-right tabular-nums">{money(r.tax)}</td>
                  <td className="px-1 py-0.5 text-right tabular-nums font-bold border-l border-[#333]">{money(r.incl)}</td>
                </tr>
              ))}
              {/* Empty space under the lines, as on the sample (columns ruled down to the notice). */}
              <tr aria-hidden><td className="h-28" /><td /><td className="border-l border-[#333]" /><td /><td /><td /><td className="border-l border-[#333]" /></tr>
            </tbody>
          </table>

          <Keep className="mt-2 text-[8.5px] leading-tight">
            <p className="text-center font-bold text-[9.5px] mb-1.5">IMPORTANT NOTICE:</p>
            {notice.map((line, i) => <p key={i} className="mb-0.5"><HighlightedText text={line} /></p>)}
          </Keep>

          <Keep className="mt-3 border-t border-[#333] pt-1 flex justify-end">
            <div className="w-[42%] text-[10px]">
              <TotalRow label="Nett Total:" value={money(totals.nett)} grey bold />
              <TotalRow label={`${taxConfig.label} @ ${taxConfig.percentage}%`} value={money(totals.vat)} />
              <TotalRow label="ZAR TOTAL" value={money(totals.total)} grey bold rule />
              {totals.lessTradeIn !== undefined && (
                <>
                  <TotalRow label="Less trade-in" value={money(totals.lessTradeIn)} />
                  <TotalRow label="Balance" value={money(totals.balance!)} grey bold />
                </>
              )}
            </div>
          </Keep>
          {confirmVat && <p className="text-right text-[8.5px] mt-1"><span className={HIGHLIGHT}>{CONFIRM_VAT_NOTE}</span></p>}

          <Keep className="mt-6 flex items-end gap-6 text-[10px]">
            <div className="w-[38mm]"><div className="border-b border-[#333] h-6" /><p className="font-bold mt-0.5">Authorised By</p></div>
            <div className="w-[30mm]"><p className="text-center border-b border-[#333] pb-0.5">{dateLine(now)}</p><p className="font-bold mt-0.5">Date</p></div>
          </Keep>
        </div>
      </PrintDocument>
    </>
  );
}
