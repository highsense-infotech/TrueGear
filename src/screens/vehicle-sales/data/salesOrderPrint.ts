// Sales order print (doc 25, ELT format; only when VITE_VS_ELT_FORMS=true).
// The layout follows ELT's "Sales order.pdf" sample (an Evolve order print):
// letterhead, Customer / Deliver To / document box, vehicle details grid, a
// line table with amount excl. tax, tax code, tax rate, tax amount and amount
// incl. tax, the notice, and Nett Total / VAT / ZAR Total.
//
// Pure: the figures are the deal's own, computed by quoteMath exactly as the
// quote and the proforma (data/proforma.ts dealQuoteInput / proformaRows) —
// no new pricing logic. Print only: nothing is stored or sent to Evolve.

import { proformaRows } from "./proforma.ts";
import type { QuoteLine, QuoteResult } from "./quoteMath.ts";

/** "S" standard-rated, "Z" no VAT. Evolve's own tax codes are not known to TrueGear. */
export const taxCode = (vatable: boolean) => (vatable ? "S" : "Z");

export interface SalesOrderRow {
  no: number;
  /** Printed one per line, like the sample's vehicle description block. */
  description: string[];
  excl: number;
  taxCode: string;
  taxRate: number;
  tax: number;
  incl: number;
}

export interface VehicleInfo { make: string; model: string; stockNo: string; vin: string }

/** The line table: the deal's lines in the quote's print order; the vehicle line spelt out as on the sample. */
export function salesOrderRows(lines: QuoteLine[], vatPct: number, vehicle?: VehicleInfo): SalesOrderRow[] {
  const vehicleLine = lines.find((l) => l.group === "Vehicle");
  return proformaRows(lines, vatPct).map((r, i) => {
    const isVehicle = !!vehicle && vehicleLine?.label === r.description && vehicleLine.code === r.code && i === 0;
    return {
      no: i + 1,
      description: isVehicle ? [`Vehicle Series :${vehicle!.model}`, vehicle!.stockNo, vehicle!.make, vehicle!.vin].filter(Boolean) : [r.code ? `${r.description} (${r.code})` : r.description],
      excl: r.amount,
      taxCode: taxCode(r.vatable),
      taxRate: r.vatable ? vatPct : 0,
      tax: r.vat,
      incl: r.amount + r.vat,
    };
  });
}

/** Nett Total / VAT / ZAR Total — computeQuote's own figures; trade-in and balance only when the deal has a trade-in. */
export function salesOrderTotals(q: Pick<QuoteResult, "subtotal" | "vat" | "total" | "netTradeIn" | "payable">) {
  return { nett: q.subtotal, vat: q.vat, total: q.total, ...(q.netTradeIn ? { lessTradeIn: -q.netTradeIn, balance: q.payable } : {}) };
}

/** The "Authorised By / Date" line: "  /   / <year>". */
export const dateLine = (now: Date) => `/        / ${now.getFullYear()}`;
