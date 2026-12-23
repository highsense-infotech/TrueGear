/// <reference types="node" />
// B05 line snapshot and server totals on the screens (doc 42). Run with Node's
// built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/quoteTotals.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeQuoteWith, inputOf, type QuoteCatalogue } from "./quoteMath.ts";
import { buildLineSnapshot, differenceWarning, hasSnapshot, snapshotCatalogue, snapshotInput, type LineSnapshot, type SnapshotLine } from "./quoteTotals.ts";
import { PARITY_FIXTURES } from "./quoteTotals.parityFixtures.ts";

type V = { model: string; colour: string; current: number };
const fmt = (n: number) => n.toFixed(2);

// The quoteMath.test fixture (fictional).
const CATALOGUE: QuoteCatalogue<V> = {
  vehicle: { model: "Test Truck 8.140", colour: "White", current: 400_000 },
  accessories: [{ code: "ACC1", name: "Dropside body", price: 65_000 }, { code: "ACC2", name: "Tow bar", price: 5_000 }, { code: "ACC3", name: "Not chosen", price: 9_999 }],
  fi: [{ code: "FI1", name: "Credit life cover", price: 3_000 }],
  plans: [{ code: "MP1", name: "Maintenance plan 48m", price: 20_000 }],
  onRoad: [{ name: "Licence & registration", price: 2_350 }, { name: "Number plates", price: 450 }, { name: "Delivery & fuel", price: 1_950 }],
  incentives: [{ code: "INC1", name: "Spring cash back", amount: 5_000 }],
};
const INPUT = { stockNo: "VS-TEST-1", accessories: ["ACC2", "ACC1"], fi: ["FI1"], maintenance: "MP1", onRoad: true, tradeIn: 80_000, settlement: 30_000, discount: 10_000, promotion: "INC1" };

test("the shared parity fixtures: snapshot pricing on this side gives the table's figures exactly", () => {
  for (const f of PARITY_FIXTURES) {
    const priced = {
      stockNo: "VS-FX", vehiclePrice: f.vehiclePrice, discount: f.dealerDiscount, promotion: f.promotion ? { ...f.promotion } : null,
      tradeIn: { value: f.tradeIn, settlement: f.settlement }, lineSnapshot: { vatPct: f.vatPct, lines: f.lines as unknown as SnapshotLine[] },
    };
    const r = computeQuoteWith(snapshotInput(priced), f.vatPct, snapshotCatalogue<V>(priced, undefined));
    assert.deepEqual([r.subtotal, r.vatBase, r.vat, r.total, r.netTradeIn, r.payable],
      [f.expected.subtotal, f.expected.vatBase, f.expected.vat, f.expected.total, f.expected.netTradeIn, f.expected.payable], f.name);
    assert.equal(Math.round(r.total), f.expected.stored, f.name);
  }
});

test("snapshot round trip: a quote priced from the live catalogue = the same quote priced from its snapshot", () => {
  const live = computeQuoteWith(INPUT, 15, CATALOGUE);
  const snap = buildLineSnapshot(live.lines, 15);
  assert.deepEqual(snap.lines.map((l) => [l.type, l.code, l.unitPrice, l.qty, l.vatable]), [
    ["accessory", "ACC1", 65_000, 1, true], ["accessory", "ACC2", 5_000, 1, true], ["fi", "FI1", 3_000, 1, false], ["maintenance", "MP1", 20_000, 1, true],
    ["other", null, 2_350, 1, false], ["other", null, 450, 1, false], ["other", null, 1_950, 1, false],
  ]);
  const saved = { stockNo: "VS-TEST-1", vehiclePrice: live.price, discount: 10_000, promotion: { code: "INC1", name: "Spring cash back", amount: 5_000 }, tradeIn: { value: 80_000, settlement: 30_000 }, lineSnapshot: snap };
  const again = computeQuoteWith(snapshotInput(saved), snap.vatPct, snapshotCatalogue(saved, CATALOGUE.vehicle));
  assert.deepEqual(again.lines, live.lines);
  assert.equal(again.total, live.total);
  assert.equal(again.payable, live.payable);
});

test("re-print equals accepted: a later catalogue price change does not alter a snapshot-priced quote", () => {
  const live = computeQuoteWith(INPUT, 15, CATALOGUE);
  const saved = { stockNo: "VS-TEST-1", vehiclePrice: live.price, discount: 10_000, promotion: { code: "INC1", name: "Spring cash back", amount: 5_000 }, tradeIn: { value: 80_000, settlement: 30_000 }, lineSnapshot: buildLineSnapshot(live.lines, 15) };
  const pricier: QuoteCatalogue<V> = { ...CATALOGUE, accessories: CATALOGUE.accessories.map((a) => ({ ...a, price: a.price * 2 })) };
  const legacy = computeQuoteWith(inputOf({ ...saved, accessories: ["ACC2", "ACC1"], fi: ["FI1"], maintenance: "MP1" }, { onRoad: true, promotion: "INC1" }), 15, pricier);
  const reprint = computeQuoteWith(snapshotInput(saved), 15, snapshotCatalogue(saved, CATALOGUE.vehicle));
  assert.equal(reprint.total, live.total); // what was accepted
  assert.notEqual(legacy.total, live.total); // what a quote without a snapshot would show today
});

test("the counter-offer re-total uses the snapshot with the approved dealer discount", () => {
  const live = computeQuoteWith(INPUT, 15, CATALOGUE);
  const saved = { stockNo: "VS-TEST-1", vehiclePrice: live.price, discount: 10_000, promotion: { code: "INC1", name: "S", amount: 5_000 }, tradeIn: null, lineSnapshot: buildLineSnapshot(live.lines, 15) };
  const counter = computeQuoteWith(snapshotInput(saved, 4_000), 15, snapshotCatalogue<V>(saved, undefined));
  assert.ok(Math.abs((counter.total - live.total) - 6_000 * 1.15) < 1e-6); // 6 000 less discount, plus its VAT
});

test("hasSnapshot and the difference warning (never replaces either figure)", () => {
  assert.equal(hasSnapshot({ lineSnapshot: null }), false);
  assert.equal(hasSnapshot({ lineSnapshot: { vatPct: 15, lines: [] } as LineSnapshot }), true);
  assert.equal(differenceWarning("Total", 100, 100.4, fmt), null);
  assert.match(differenceWarning("Total", 100, 101, fmt) ?? "", /this screen calculates 100.00, the server 101.00/);
  assert.equal(differenceWarning("Total", Number.NaN, 1, fmt), null);
});

test("balance: server (payable − payments) = Handover's browser amount due − paid on a matching fixture", () => {
  const f = PARITY_FIXTURES[0];
  // Handover.tsx amountDue, copied (deal discount includes the promotion; on-road always added; trade-in not clamped).
  const vehicleNet = f.vehiclePrice - (f.dealerDiscount + (f.promotion?.amount ?? 0));
  const sum = (t: string) => f.lines.filter((l) => l.type === t).reduce((n, l) => n + l.unitPrice, 0);
  const amountDue = vehicleNet + sum("accessory") + sum("fi") + sum("maintenance") + sum("other")
    + (vehicleNet + sum("accessory") + sum("maintenance")) * (f.vatPct / 100) - (f.tradeIn - f.settlement);
  const paid = 104_000;
  assert.ok(Math.abs((f.expected.payable - paid) - (amountDue - paid)) < 1e-6);
});
