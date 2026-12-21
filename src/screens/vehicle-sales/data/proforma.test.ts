/// <reference types="node" />
// Proforma invoice (doc 25, Phase A3) and the footer-warning rule. Run with:
//   node --test src/screens/vehicle-sales/data/proforma.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeQuoteWith, groupedQuoteLines, inputOf, quoteSummaryRows, type QuoteCatalogue } from "./quoteMath.ts";
import { bankDetailsUnconfirmed, dealQuoteInput, needsVatConfirm, proformaNumber, proformaRows, vatSummary, BANK_PATHS } from "./proforma.ts";
import {
  CONTENT_UNCONFIRMED_WARNING, LETTERHEAD_UNCONFIRMED_WARNING, markChecked, placeholderLetterhead, printWarning, readLetterhead, type Letterhead,
} from "./letterhead.ts";
import { planPrefill } from "./letterheadPrefill.ts";
import { findPersonalData } from "./personalDataCheck.ts";

type V = { model: string; colour: string; current: number };
// Fictional catalogue — the same as quoteMath.test.ts.
const CAT: QuoteCatalogue<V> = {
  vehicle: { model: "Test Truck 8.140", colour: "White", current: 400_000 },
  accessories: [{ code: "ACC1", name: "Dropside body", price: 65_000 }, { code: "ACC2", name: "Tow bar", price: 5_000 }],
  fi: [{ code: "FI1", name: "Credit life cover", price: 3_000 }],
  plans: [{ code: "MP1", name: "Maintenance plan 48m", price: 20_000 }],
  onRoad: [{ name: "Licence & registration", price: 2_350 }, { name: "Number plates", price: 450 }, { name: "Delivery & fuel", price: 1_950 }],
  incentives: [{ code: "INC1", name: "Spring cash back", amount: 5_000 }],
};
const quote = { stockNo: "VS-TEST-1", vehiclePrice: 400_000, accessories: ["ACC2", "ACC1"], fi: ["FI1"], maintenance: "MP1", tradeIn: { value: 80_000, settlement: 30_000 }, discount: 10_000 };
const meta = { onRoad: true, promotion: "INC1" };
// Sale Details › Create deal stores discount + promotion together.
const deal = { ...quote, discount: quote.discount + 5_000 };

test("deal → the same lines and totals as the accepted quote (promotion split back out)", () => {
  const fromQuote = computeQuoteWith(inputOf(quote, meta), 15, CAT);
  const fromDeal = computeQuoteWith(dealQuoteInput(deal, meta, CAT.incentives), 15, CAT);
  assert.deepEqual(fromDeal, fromQuote);
  assert.deepEqual(quoteSummaryRows(fromDeal, true), quoteSummaryRows(fromQuote, true));
  assert.equal(fromDeal.total, 554_000);
  assert.equal(fromDeal.payable, 504_000);
});

test("variants: no promotion, on-road off, fleet deal without quote meta", () => {
  const noPromo = { onRoad: false, promotion: "" };
  assert.deepEqual(computeQuoteWith(dealQuoteInput(quote, noPromo, CAT.incentives), 15, CAT), computeQuoteWith(inputOf(quote, noPromo), 15, CAT));
  assert.deepEqual(computeQuoteWith(dealQuoteInput(quote, undefined, CAT.incentives), 15, CAT), computeQuoteWith(inputOf(quote, undefined), 15, CAT));
});

test("proforma rows: the quote's lines in the quote's order; amounts and VAT add up to the totals", () => {
  const q = computeQuoteWith(dealQuoteInput(deal, meta, CAT.incentives), 15, CAT);
  const rows = proformaRows(q.lines, 15);
  assert.deepEqual(rows.map((r) => r.description), groupedQuoteLines(q.lines).flatMap((g) => g.items.map((l) => l.label)));
  assert.ok(rows.every((r) => r.qty === 1 && r.unitPrice === r.amount));
  assert.equal(rows.reduce((n, r) => n + r.amount, 0), q.subtotal);
  assert.equal(rows.reduce((n, r) => n + r.vat, 0), q.vat);
  assert.ok(rows.filter((r) => !r.vatable).every((r) => r.vat === 0));
  const vs = vatSummary(q);
  assert.equal(vs.standardRated + vs.noVat, q.subtotal);
  assert.equal(vs.vat, q.vat);
});

test("[confirm] note only when on-road or VAT-free F&I / VAP lines exist", () => {
  const lines = (input: Partial<typeof quote> & { onRoad?: boolean }) =>
    computeQuoteWith(dealQuoteInput({ ...quote, ...input }, { onRoad: input.onRoad ?? false, promotion: "" }, CAT.incentives), 15, CAT).lines;
  assert.equal(needsVatConfirm(lines({ fi: [], onRoad: false })), false);
  assert.equal(needsVatConfirm(lines({ fi: [], onRoad: true })), true, "on-road fees");
  assert.equal(needsVatConfirm(lines({ fi: ["FI1"], onRoad: false })), true, "VAT-free F&I");
});

test("DRAFT mark while any bank field is empty, a placeholder or has a confirm note; gone only when all six are clean", () => {
  const seed = placeholderLetterhead();
  assert.equal(bankDetailsUnconfirmed(seed), true, "placeholders");
  const prefilled = planPrefill(seed).next;
  assert.equal(bankDetailsUnconfirmed(prefilled), true, "prefilled from one sample: notes");
  const clean: Letterhead = readLetterhead({
    ...seed, toConfirm: {},
    bank: { accountName: "Test Motors (Pty) Ltd", bankName: "Test Bank", branchName: "Test Branch", branchCode: "000000", accountType: "Current", accountNumber: "0000000000" },
  });
  assert.equal(bankDetailsUnconfirmed(clean), false);
  for (const p of BANK_PATHS) {
    assert.equal(bankDetailsUnconfirmed(readLetterhead({ ...clean, toConfirm: { [p]: { kind: "single", sources: "Proforma", value: (p.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], clean) as string) } } })), true, `${p} with a note`);
  }
  // An empty bank field also keeps the mark (decided 18 Dec 2026), one field at a time.
  for (const p of BANK_PATHS) {
    const key = p.split(".")[1];
    assert.equal(bankDetailsUnconfirmed(readLetterhead({ ...clean, bank: { ...clean.bank, [key]: "" } })), true, `${p} empty`);
    assert.equal(bankDetailsUnconfirmed(readLetterhead({ ...clean, bank: { ...clean.bank, [key]: "   " } })), true, `${p} blank spaces`);
  }
  // Checking every prefilled bank value (and filling the two the samples lack) clears the mark.
  let checked = prefilled;
  for (const p of BANK_PATHS) checked = markChecked(checked, p);
  checked = { ...checked, bank: { ...checked.bank, branchName: "Test Branch", branchCode: "000000" } };
  assert.equal(bankDetailsUnconfirmed(checked), false);
});

test("footer warning only when unconfirmed content is rendered", () => {
  // Proforma (ELT letterhead): unconfirmed letterhead → the letterhead warning.
  assert.equal(printWarning({ rendersLetterhead: true, letterheadConfirmed: false, unconfirmedContent: true }), LETTERHEAD_UNCONFIRMED_WARNING);
  // Confirmed letterhead, but a DRAFT / [confirm] note on the page → the content warning.
  assert.equal(printWarning({ rendersLetterhead: true, letterheadConfirmed: true, unconfirmedContent: true }), CONTENT_UNCONFIRMED_WARNING);
  assert.equal(printWarning({ rendersLetterhead: true, letterheadConfirmed: true, unconfirmedContent: false }), null);
  // Juristic application (no ELT letterhead): no warning once its consent text is confirmed …
  assert.equal(printWarning({ rendersLetterhead: false, letterheadConfirmed: false, unconfirmedContent: false }), null);
  // … and the content warning while it is still a placeholder.
  assert.equal(printWarning({ rendersLetterhead: false, letterheadConfirmed: false, unconfirmedContent: true }), CONTENT_UNCONFIRMED_WARNING);
});

test("proforma reference and no personal data in the A3 code", () => {
  assert.equal(proformaNumber("DL-2026-0001"), "PF-DL-2026-0001");
  const files = ["./proforma.ts", "../modules/Proforma.tsx"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8"));
  assert.equal(findPersonalData(files), null);
});
