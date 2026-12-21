// Sales Order › Proforma Invoice (doc 25, Phase A3; only when VITE_VS_ELT_FORMS
// is on). ELT's proforma layout on the shared A4 layout, for a deal with a
// vehicle. There is no blank version: a proforma without amounts is useless.
//
// The figures are the deal's own, computed by quoteMath exactly as the quote
// (data/proforma.ts dealQuoteInput). Print only: no proforma number is issued
// or saved (the deal reference PF-<deal> is printed), nothing is stored,
// e-mailed or sent to Evolve, and nothing is gated. "Invoice To" is the
// customer, also for financed deals (addressing the bank is B3 / C3).
// While any bank field is unconfirmed, a diagonal DRAFT mark covers the page.

import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { useCurrency } from "../../../context/CurrencyContext";
import { PageHeader, Card, Field, SelectInput, Notice, PrimaryButton, EmptyState } from "../components/ui";
import { PrintDocument, Keep } from "../components/PrintDocument";
import { HighlightedText, LetterheadValue } from "../components/LetterheadBlock";
import { useLetterhead } from "../data/letterheadSettings";
import { fillTermsTokens, termsFor, type Letterhead } from "../data/letterhead";
import { computeQuoteWith, quoteSummaryRows } from "../data/quoteMath";
import {
  BANK_DRAFT_MARK, CONFIRM_VAT_NOTE, bankDetailsUnconfirmed, dealQuoteInput, needsVatConfirm, proformaNumber, proformaRows, vatSummary,
} from "../data/proforma";
import { ACCESSORIES, FI_PRODUCTS, MAINTENANCE_PLANS, ON_ROAD, OEM_INCENTIVES, fmtDate } from "../data/mock";
import { useSalesData, customerById, stockByNo, today } from "../data/store";

const HIGHLIGHT = "bg-amber-100 text-amber-800 px-0.5 rounded";
const NAVY = "text-[#2b2f8f]";

function Lines({ first, rows = 3 }: { first?: ReactNode; rows?: number }) {
  return (
    <div className="flex-1">
      <div className="border-b border-[#333] min-h-[15px] px-1">{first}</div>
      {Array.from({ length: rows - 1 }, (_, i) => <div key={i} className="border-b border-[#333] h-[15px]" />)}
    </div>
  );
}

function Banking({ l }: { l: Letterhead }) {
  const row = (label: string, path: string) => <p>{label} <LetterheadValue l={l} path={path} /></p>;
  return (
    <div className="border-2 border-[#333] px-2 py-1 text-center font-bold text-[9.5px] leading-snug">
      <p className="underline">Banking Details:</p>
      {row("Acc. Name:", "bank.accountName")}
      {row("", "bank.bankName")}
      {row("Branch:", "bank.branchName")}
      {row("Branch code:", "bank.branchCode")}
      {row("", "bank.accountType")}
      {row("Account No.", "bank.accountNumber")}
    </div>
  );
}

export function ProformaInvoice() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  const { formatCurrency, taxConfig } = useCurrency();
  const { letterhead } = useLetterhead();
  const list = data.deals.filter((d) => d.status !== "Cancelled" && !!stockByNo(d.stockNo));
  const deal = list.find((d) => d.id === params.get("deal")) ?? list[0];

  if (!deal) {
    return (<><PageHeader /><EmptyState title="No deals with a vehicle" message="A proforma is printed from a deal with a stock vehicle (Sales Order › Sale Details)." /></>);
  }

  const customer = customerById(deal.customerId);
  const vehicle = stockByNo(deal.stockNo);
  const meta = (data.extra["quotes.meta"] ?? {}) as Record<string, { onRoad?: boolean; promotion?: string }>;
  const input = dealQuoteInput(deal, meta[`${deal.quoteId}-v${deal.quoteVersion}`], OEM_INCENTIVES);
  const q = computeQuoteWith(input, taxConfig.percentage, {
    vehicle, accessories: ACCESSORIES, fi: FI_PRODUCTS, plans: MAINTENANCE_PLANS, onRoad: ON_ROAD, incentives: OEM_INCENTIVES,
  });
  const rows = proformaRows(q.lines, taxConfig.percentage);
  const summary = quoteSummaryRows(q, true);
  const amount = (k: string) => summary.find((r) => r.key === k)?.amount ?? 0;
  const vs = vatSummary(q);
  const confirmVat = needsVatConfirm(q.lines);
  const bankDraft = bankDetailsUnconfirmed(letterhead);
  const conditions = fillTermsTokens(termsFor(letterhead, "proforma", vehicle?.make), letterhead);
  const conditionLines = conditions.split("\n").filter((x) => x.trim());
  // Any "[ … ]" left in the conditions (a placeholder, a [confirm] marker or an unset contact) prints highlighted.
  const termsUnconfirmed = /\[[^\]\n]*\]/.test(conditions);

  return (
    <>
      <PageHeader actions={<PrimaryButton icon={Printer} onClick={() => window.print()}>Print proforma</PrimaryButton>} />
      <Card className="mb-5">
        <Field label="Deal" htmlFor="pf-pick">
          <SelectInput id="pf-pick" value={deal.id} onChange={(e) => setParams((p) => { p.set("deal", e.target.value); return p; }, { replace: true })}
            options={list.map((d) => ({ value: d.id, label: `${d.id} — ${customerById(d.customerId)?.name ?? "Unknown"} · ${stockByNo(d.stockNo)?.model ?? d.stockNo}` }))} />
        </Field>
      </Card>
      <Notice tone={bankDraft ? "warning" : "info"} className="mb-5">
        {bankDraft ? "The bank details are not confirmed — the proforma prints with a DRAFT mark until every bank field in Settings › Letterhead & Terms is clean and confirmed. " : ""}
        Print only: no proforma number is issued (the deal reference is printed), nothing is stored or sent. The figures are the deal's, calculated as on the quote.
      </Notice>
      <PrintDocument
        title="PROFORMA INVOICE"
        make={vehicle?.make}
        reference={<>Proforma {proformaNumber(deal.id)} · deal {deal.id}</>}
        unconfirmed={bankDraft || confirmVat || termsUnconfirmed}
        watermark={bankDraft ? BANK_DRAFT_MARK : undefined}
      >
        <div className="text-[10px] leading-snug">
          <div className="flex justify-between gap-6 mt-1">
            <div className="flex-1 space-y-3">
              <div className="flex gap-2"><span className={`${NAVY} font-bold w-[20mm]`}>Invoice To:</span><Lines first={customer?.name} /></div>
              {/* The customer's VAT no. is not captured: printed as an empty line. */}
              <p className="ml-[22mm] font-bold">VAT NO: <span className="inline-block border-b border-[#333] w-[45mm] align-bottom">&nbsp;</span></p>
              <div className="flex gap-2"><span className={`${NAVY} font-bold w-[20mm]`}>Deliver To:</span><Lines first={customer?.name} rows={4} /></div>
            </div>
            <table className="w-[62mm] border-2 border-[#333] self-start text-[9.5px]">
              <tbody>
                {([
                  ["PROFORMA NO:", proformaNumber(deal.id)],
                  ["DATE:", fmtDate(today())],
                  ["ORDER NO:", ""],
                  ["VAT NO:", <LetterheadValue key="v" l={letterhead} path="vatNo" />],
                  ["REG NO.", <LetterheadValue key="r" l={letterhead} path="registrationNo" />],
                ] as [string, ReactNode][]).map(([label, value]) => (
                  <tr key={label}><td className={`border border-[#333] px-1 font-bold ${NAVY}`}>{label}</td><td className="border border-[#333] px-1">{value}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <table className="mt-4 border-2 border-[#333] text-[9.5px]">
            <thead>
              <tr className="italic font-bold">
                <th className="border-2 border-[#333] px-1.5 py-1 text-left w-[48%]">Description</th>
                <th className="border-2 border-[#333] px-1 py-1 w-[7%]">Qty</th>
                <th className="border-2 border-[#333] px-1 py-1 w-[15%]">Unit Price</th>
                <th className="border-2 border-[#333] px-1 py-1 w-[13%]">VAT</th>
                <th className="border-2 border-[#333] px-1 py-1">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td className="border-x-2 border-[#333] px-1.5 py-[2px]">{r.description}{r.code && <span className="text-[#888]"> · {r.code}</span>}{!r.vatable && <span className="text-[8px] text-[#888]"> (no VAT)</span>}</td>
                  <td className="border-x-2 border-[#333] px-1 text-center">{r.qty}</td>
                  <td className="border-x-2 border-[#333] px-1 text-right tabular-nums">{formatCurrency(r.unitPrice)}</td>
                  <td className="border-x-2 border-[#333] px-1 text-right tabular-nums">{formatCurrency(r.vat)}</td>
                  <td className="border-x-2 border-[#333] px-1 text-right tabular-nums">{formatCurrency(r.amount)}</td>
                </tr>
              ))}
              <tr className="h-[18px]">{[0, 1, 2, 3, 4].map((i) => <td key={i} className="border-x-2 border-b-2 border-[#333]" />)}</tr>
            </tbody>
          </table>

          <Keep className="flex justify-between gap-6 mt-3">
            <div className="flex-1 space-y-2">
              <p className="font-bold">VAT SUMMARY</p>
              <table className="border-2 border-[#333] text-[9px]">
                <tbody>
                  <tr><td className="border border-[#333] px-1">Standard rated ({taxConfig.percentage}%)</td><td className="border border-[#333] px-1 text-right tabular-nums">{formatCurrency(vs.standardRated)}</td><td className="border border-[#333] px-1 text-right tabular-nums">{taxConfig.label} {formatCurrency(vs.vat)}</td></tr>
                  <tr><td className="border border-[#333] px-1">No {taxConfig.label}</td><td className="border border-[#333] px-1 text-right tabular-nums">{formatCurrency(vs.noVat)}</td><td className="border border-[#333] px-1" /></tr>
                </tbody>
              </table>
              <Banking l={letterhead} />
            </div>
            <div className="w-[62mm]">
              <table className="border-2 border-[#333] text-[10px]">
                <tbody>
                  {([
                    ["SUB TOTAL", amount("subtotal")],
                    [taxConfig.label.toUpperCase(), amount("vat")],
                    ["TOTAL", amount("total")],
                    ...(summary.some((r) => r.key === "lessTradeIn") ? [["LESS TRADE-IN ALLOWANCE", amount("lessTradeIn")] as [string, number]] : []),
                    ["AMOUNT PAYABLE", amount("payable")],
                  ] as [string, number][]).map(([label, v]) => (
                    <tr key={label}><td className="border-2 border-[#333] px-1.5 py-1 font-bold">{label}</td><td className="border-2 border-[#333] px-1.5 text-right tabular-nums font-bold">{formatCurrency(v)}</td></tr>
                  ))}
                </tbody>
              </table>
              {confirmVat && <p className={`${HIGHLIGHT} mt-1.5 text-[8.5px] inline-block`}>{CONFIRM_VAT_NOTE}</p>}
            </div>
          </Keep>

          <Keep className="mt-3 text-[9px] italic space-y-0.5">
            {conditionLines.map((line, i) => (
              <p key={i} className={/fraud/i.test(line) ? "text-[#d40000] font-bold" : ""}><HighlightedText text={line} /></p>
            ))}
          </Keep>
        </div>
      </PrintDocument>
    </>
  );
}
