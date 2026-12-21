/// <reference types="node" />
// Quote lines and totals (doc 25, Phase A1-layout): pins every printed line
// and total of a fixed quote so the print layout change provably leaves the
// figures unchanged. Run with Node's built-in test runner:
//   node --test src/screens/vehicle-sales/data/quoteMath.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeQuoteWith, groupedQuoteLines, quoteSummaryRows, type QuoteCatalogue, type QuoteInput } from "./quoteMath.ts";

type V = { model: string; colour: string; current: number };

// Fictional catalogue — no ELT or customer data.
const CATALOGUE: QuoteCatalogue<V> = {
  vehicle: { model: "Test Truck 8.140", colour: "White", current: 400_000 },
  accessories: [
    { code: "ACC1", name: "Dropside body", price: 65_000 },
    { code: "ACC2", name: "Tow bar", price: 5_000 },
    { code: "ACC3", name: "Not chosen", price: 9_999 },
  ],
  fi: [{ code: "FI1", name: "Credit life cover", price: 3_000 }, { code: "FI2", name: "Not chosen", price: 1 }],
  plans: [{ code: "MP1", name: "Maintenance plan 48m", price: 20_000 }],
  onRoad: [{ name: "Licence & registration", price: 2_350 }, { name: "Number plates", price: 450 }, { name: "Delivery & fuel", price: 1_950 }],
  incentives: [{ code: "INC1", name: "Spring cash back", amount: 5_000 }],
};

const INPUT: QuoteInput = {
  stockNo: "VS-TEST-1", accessories: ["ACC2", "ACC1"], fi: ["FI1"], maintenance: "MP1", onRoad: true,
  tradeIn: 80_000, settlement: 30_000, discount: 10_000, promotion: "INC1",
};

const q = computeQuoteWith(INPUT, 15, CATALOGUE);

test("every printed line: label, code, amount, VAT flag and group, in print order", () => {
  const printed = groupedQuoteLines(q.lines).flatMap((g) => g.items.map((l) => [g.group, l.label, l.code ?? "—", l.amount, l.vatable]));
  assert.deepEqual(printed, [
    ["Vehicle", "Test Truck 8.140 (White)", "VS-TEST-1", 400_000, true],
    ["Accessories", "Dropside body", "ACC1", 65_000, true], // catalogue order, not the order picked
    ["Accessories", "Tow bar", "ACC2", 5_000, true],
    ["F&I insurance", "Credit life cover", "FI1", 3_000, false],
    ["Maintenance plan", "Maintenance plan 48m", "MP1", 20_000, true],
    ["On-road costs", "Licence & registration", "—", 2_350, false],
    ["On-road costs", "Number plates", "—", 450, false],
    ["On-road costs", "Delivery & fuel", "—", 1_950, false],
    ["Discount", "Dealer discount", "—", -10_000, true],
    ["Promotion", "Spring cash back", "INC1", -5_000, true],
  ]);
});

test("totals of the fixed quote", () => {
  assert.equal(q.price, 400_000);
  assert.equal(q.subtotal, 482_750); // all lines, incl. VAT-free F&I and on-road
  assert.equal(q.vatBase, 475_000); // vehicle + accessories + plan − discount − promotion
  assert.equal(q.vat, 71_250); // 15% of 475 000
  assert.equal(q.total, 554_000);
  assert.equal(q.netTradeIn, 50_000);
  assert.equal(q.payable, 504_000);
  assert.equal(q.discountPct, 2.5);
  assert.equal(q.promo?.code, "INC1");
});

test("printed totals block with trade-in shown (A1-fix order)", () => {
  assert.deepEqual(quoteSummaryRows(q, true), [
    { key: "beforeDiscount", amount: 497_750 },
    { key: "discounts", amount: -15_000 },
    { key: "subtotal", amount: 482_750 },
    { key: "vat", amount: 71_250 },
    { key: "total", amount: 554_000 },
    { key: "lessTradeIn", amount: -50_000 },
    { key: "payable", amount: 504_000 },
  ]);
});

test("printed totals block with trade-in hidden: no trade-in row, payable = total", () => {
  assert.deepEqual(quoteSummaryRows(q, false), [
    { key: "beforeDiscount", amount: 497_750 },
    { key: "discounts", amount: -15_000 },
    { key: "subtotal", amount: 482_750 },
    { key: "vat", amount: 71_250 },
    { key: "total", amount: 554_000 },
    { key: "payable", amount: 554_000 },
  ]);
});

// Defect D-1 (doc 25): read top to bottom, each subtotal row must equal the
// rows above it since the previous subtotal. Before A1-fix the block printed
// the net subtotal and then the discount again (482 750 − 15 000 + 71 250 ≠ 554 000).
function assertAddsUp(rows: { key: string; amount: number }[]) {
  const at = (k: string) => rows.find((r) => r.key === k)?.amount ?? 0;
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.005, `${what}: ${a} ≠ ${b}`);
  near(at("beforeDiscount") + at("discounts"), at("subtotal"), "before discount + discounts = subtotal");
  near(at("subtotal") + at("vat"), at("total"), "subtotal + VAT = total");
  near(at("total") + at("lessTradeIn"), at("payable"), "total − trade-in = payable");
  assert.deepEqual(rows.map((r) => r.key).filter((k) => k !== "lessTradeIn"), ["beforeDiscount", "discounts", "subtotal", "vat", "total", "payable"]);
}

test("the printed totals add up from top to bottom, for every kind of quote", () => {
  const variants: QuoteInput[] = [
    INPUT,
    { ...INPUT, discount: 0, promotion: "" }, // no discount at all
    { ...INPUT, onRoad: false, fi: [] }, // everything VAT-able
    { ...INPUT, tradeIn: 0, settlement: 0 }, // no trade-in
    { ...INPUT, tradeIn: 10_000, settlement: 30_000 }, // settlement above trade-in
    { ...INPUT, price: 123_456.78, discount: 1_234.56 }, // cents
    { ...INPUT, accessories: [], maintenance: "", fi: [], onRoad: false, promotion: "", discount: 1_000, price: 0 }, // negative VAT base
  ];
  for (const input of variants) {
    const r = computeQuoteWith(input, 15, CATALOGUE);
    assertAddsUp(quoteSummaryRows(r, true));
    assertAddsUp(quoteSummaryRows(r, false));
  }
});

test("edge cases: saved price wins, settlement above trade-in, no on-road, negative VAT base", () => {
  const saved = computeQuoteWith({ ...INPUT, price: 390_000 }, 15, CATALOGUE);
  assert.equal(saved.lines[0].amount, 390_000);

  const underwater = computeQuoteWith({ ...INPUT, tradeIn: 20_000, settlement: 30_000 }, 15, CATALOGUE);
  assert.equal(underwater.netTradeIn, 0);
  assert.equal(underwater.payable, underwater.total);
  assert.equal(quoteSummaryRows(underwater, true).some((r) => r.key === "lessTradeIn"), false);

  const noOnRoad = computeQuoteWith({ ...INPUT, onRoad: false }, 15, CATALOGUE);
  assert.equal(noOnRoad.subtotal, 482_750 - 4_750);

  const noVehicle = computeQuoteWith({ ...INPUT, accessories: [], maintenance: "", fi: [], onRoad: false, promotion: "", discount: 1_000 }, 15, { ...CATALOGUE, vehicle: undefined });
  assert.deepEqual(noVehicle.lines.map((l) => l.group), ["Discount"]);
  assert.equal(noVehicle.vat, 0); // VAT base −1 000 is clamped to 0
  assert.equal(noVehicle.total, -1_000);
});

// ── ELT quote layout (doc 25, A1 content) ────────────────────────────────────
import { eltQuoteFinancialRows } from "./quoteMath.ts";

test("ELT financial block: the sample's rows and figures (retail 335 000 + one accessory 65 000)", () => {
  const sample = computeQuoteWith({ stockNo: "VS-TEST-1", price: 335_000, accessories: ["ACC1"], fi: [], maintenance: "", onRoad: false, tradeIn: 0, settlement: 0, discount: 0, promotion: "" }, 15, CATALOGUE);
  const rows = eltQuoteFinancialRows(sample, true);
  assert.deepEqual(rows.map((r) => [r.key, r.amount, r.count ?? null, r.confirm ?? null]), [
    ["retail", 335_000, null, null],
    ["vehicleSubtotal", 335_000, null, null],
    ["accessories", 65_000, 1, null],
    ["vatableSubtotal", 400_000, null, null],
    ["vat", 60_000, null, null],
    ["inclVatSubtotal", 460_000, null, null],
    ["vaps", 0, 0, null],
    ["vapSubtotal", 460_000, null, null],
    ["total", 460_000, null, null],
  ]);
});

test("ELT financial block: every extra appears, flagged, and the running sub totals end at the quote's total", () => {
  const rows = eltQuoteFinancialRows(q, true);
  assert.deepEqual(rows.map((r) => r.key), ["retail", "discount", "promotion", "vehicleSubtotal", "accessories", "plan", "vatableSubtotal", "vat", "inclVatSubtotal", "vaps", "vapSubtotal", "onRoad", "total", "lessTradeIn", "payable"]);
  let running = 0;
  for (const r of rows) {
    if (r.key === "total") { assert.ok(Math.abs(running - q.total) < 1e-6, "lines add up to the total"); assert.equal(r.amount, q.total); continue; }
    if (r.key === "lessTradeIn" || r.key === "payable") continue;
    if (r.kind === "line") running += r.amount;
    else assert.ok(Math.abs(r.amount - running) < 1e-6, `${r.key} is the running sum`);
  }
  assert.equal(rows.find((r) => r.key === "vatableSubtotal")!.amount, q.vatBase);
  assert.equal(rows.find((r) => r.key === "payable")!.amount, q.payable);
  assert.deepEqual(rows.filter((r) => r.confirm).map((r) => [r.key, r.confirm]),
    [["discount", "Q-4"], ["promotion", "Q-4"], ["vaps", "Q-3"], ["onRoad", "Q-2"], ["lessTradeIn", "Q-4"], ["payable", "Q-4"]]);
  assert.equal(eltQuoteFinancialRows(q, false).some((r) => r.key === "lessTradeIn"), false);
});
