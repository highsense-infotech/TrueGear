// Proforma invoice (doc 25, Phase A3) — pure data and rules, no React, tested
// with Node (proforma.test.ts). The print screen is modules/Proforma.tsx.
//
// The figures are the deal's own, computed by quoteMath exactly as the quote
// is (same lines, same order, same VAT rule) — no new pricing logic. Print
// only: no proforma number is issued or saved (the deal reference is printed),
// nothing is stored, e-mailed or sent to Evolve, and nothing is gated.

import { activeNotes, displayValue, isPlaceholder, type Letterhead } from "./letterhead.ts";
import { groupedQuoteLines, type QuoteInput, type QuoteLine, type QuoteResult } from "./quoteMath.ts";

/** A deal's fields the figures depend on (a structural subset of store.ts Deal). */
export interface DealFields {
  stockNo: string;
  vehiclePrice: number;
  /** Dealer discount + promotion, stored together when the deal is created from the quote. */
  discount: number;
  accessories: string[];
  fi: string[];
  maintenance: string;
  tradeIn: { value: number; settlement: number } | null;
}

/**
 * A deal → computeQuote's input, so the proforma shows the same lines as the
 * accepted quote. Sale Details › Create deal stores the dealer discount and the
 * promotion together; the promotion (from the quote's meta) is split back out
 * so it prints as its own line, as on the quote. A deal without quote meta
 * (e.g. a fleet deal) uses the quote defaults: on-road costs on, no promotion.
 */
export function dealQuoteInput(deal: DealFields, meta: { onRoad?: boolean; promotion?: string } | undefined, incentives: { code: string; amount: number }[]): QuoteInput {
  const promo = incentives.find((p) => p.code === meta?.promotion);
  return {
    stockNo: deal.stockNo,
    price: deal.vehiclePrice,
    accessories: deal.accessories,
    fi: deal.fi,
    maintenance: deal.maintenance,
    onRoad: meta?.onRoad ?? true,
    tradeIn: deal.tradeIn?.value ?? 0,
    settlement: deal.tradeIn?.settlement ?? 0,
    discount: Math.max(0, deal.discount - (promo?.amount ?? 0)),
    promotion: promo ? promo.code : "",
  };
}

export interface ProformaRow { description: string; code?: string; qty: number; unitPrice: number; vat: number; amount: number; vatable: boolean }

/** The line table: the quote's lines in the quote's print order, qty 1, VAT per line at the VAT rate (0 where not VAT-able). */
export function proformaRows(lines: QuoteLine[], vatPct: number): ProformaRow[] {
  return groupedQuoteLines(lines).flatMap(({ items }) => items.map((l) => ({
    description: l.label, code: l.code, qty: 1, unitPrice: l.amount, amount: l.amount, vatable: l.vatable,
    vat: l.vatable ? l.amount * (vatPct / 100) : 0,
  })));
}

/** The VAT summary box: standard-rated amount and its VAT, and the amount carrying no VAT. */
export function vatSummary(q: Pick<QuoteResult, "subtotal" | "vatBase" | "vat">) {
  return { standardRated: q.vatBase, vat: q.vat, noVat: q.subtotal - q.vatBase };
}

/**
 * True when the figures depend on open ELT questions: on-road fees (25a
 * question 2) or VAT-free F&I / VAP lines (question 3) — a highlighted
 * [confirm] note is printed next to the totals.
 */
export const needsVatConfirm = (lines: QuoteLine[]) => lines.some((l) => l.group === "On-road costs" || (l.group === "F&I insurance" && !l.vatable));
export const CONFIRM_VAT_NOTE = "[confirm: VAT treatment / on-road fees — 25a questions 2 and 3]";

/** Proforma reference — the deal's own number; no proforma number is issued or saved (25a question 17). */
export const proformaNumber = (dealId: string) => `PF-${dealId}`;

export const BANK_PATHS = ["bank.bankName", "bank.branchName", "bank.branchCode", "bank.accountName", "bank.accountType", "bank.accountNumber"] as const;

/**
 * Bank-details safety: true while any bank field is empty, a placeholder, or
 * still carries a confirmation note — the proforma then prints a diagonal
 * "DRAFT — bank details not confirmed" mark across the page. The mark goes
 * only when all six fields are filled, clean and confirmed (decided 18 Dec 2026).
 */
export function bankDetailsUnconfirmed(l: Letterhead): boolean {
  const notes = activeNotes(l);
  return BANK_PATHS.some((p) => {
    const text = displayValue(l, p).text;
    return !text.trim() || isPlaceholder(text) || !!notes[p];
  });
}
export const BANK_DRAFT_MARK = "DRAFT — bank details not confirmed";
