/// <reference types="node" />
// Sales order print (doc 25, ELT format). Run with:
//   node --test src/screens/vehicle-sales/data/salesOrderPrint.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeQuoteWith, type QuoteCatalogue } from "./quoteMath.ts";
import { dealQuoteInput } from "./proforma.ts";
import { salesOrderRows, salesOrderTotals, taxCode } from "./salesOrderPrint.ts";

type V = { model: string; colour: string; current: number };
// Fictional catalogue and deal — no ELT or customer data.
const CAT: QuoteCatalogue<V> = {
  vehicle: { model: "JH6 15.220FL 4X2 C/C", colour: "White", current: 500_000 },
  accessories: [{ code: "ACC1", name: "Dropside body", price: 65_000 }],
  fi: [{ code: "FI1", name: "Credit life cover", price: 3_000 }],
  plans: [{ code: "MP1", name: "Maintenance plan 48m", price: 20_000 }],
  onRoad: [{ name: "Licence & registration", price: 2_350 }],
  incentives: [{ code: "INC1", name: "Spring cash back", amount: 5_000 }],
};
const DEAL = { stockNo: "VS-TEST-1", vehiclePrice: 500_000, discount: 15_000, accessories: ["ACC1"], fi: ["FI1"], maintenance: "MP1", tradeIn: { value: 80_000, settlement: 30_000 } };
const VEH = { make: "FAW", model: "JH6 15.220FL 4X2 C/C", stockNo: "VS-TEST-1", vin: "TESTVIN0000000001" };

const q = computeQuoteWith(dealQuoteInput(DEAL, { onRoad: true, promotion: "INC1" }, CAT.incentives), 15, CAT);

test("rows: the vehicle spelt out as on the sample; excl + tax = incl per row; codes and rates", () => {
  const rows = salesOrderRows(q.lines, 15, VEH);
  assert.deepEqual(rows[0].description, ["Vehicle Series :JH6 15.220FL 4X2 C/C", "VS-TEST-1", "FAW", "TESTVIN0000000001"]);
  assert.deepEqual(rows.map((r) => r.no), rows.map((_, i) => i + 1));
  for (const r of rows) assert.ok(Math.abs(r.excl + r.tax - r.incl) < 1e-9);
  const vap = rows.find((r) => r.description[0].startsWith("Credit life cover"))!;
  assert.deepEqual([vap.taxCode, vap.taxRate, vap.tax], ["Z", 0, 0]);
  assert.deepEqual([rows[0].taxCode, rows[0].taxRate, rows[0].tax], ["S", 15, 75_000]);
  assert.equal(taxCode(true), "S");
});

test("totals: Nett / VAT / ZAR total are the deal's own figures, and the rows add up to them", () => {
  const rows = salesOrderRows(q.lines, 15, VEH);
  const t = salesOrderTotals(q);
  assert.equal(t.nett, q.subtotal);
  assert.equal(t.vat, q.vat);
  assert.equal(t.total, q.total);
  assert.ok(Math.abs(rows.reduce((n, r) => n + r.excl, 0) - t.nett) < 1e-6);
  assert.ok(Math.abs(rows.reduce((n, r) => n + r.tax, 0) - t.vat) < 1e-6);
  assert.ok(Math.abs(rows.reduce((n, r) => n + r.incl, 0) - t.total) < 1e-6);
  assert.deepEqual([t.lessTradeIn, t.balance], [-50_000, q.total - 50_000]);
  assert.equal("lessTradeIn" in salesOrderTotals({ ...q, netTradeIn: 0 }), false);
});

test("the sample's single-line case: one 0 % line, VAT 0, total = nett", () => {
  const one = computeQuoteWith({ stockNo: "X", price: 0, accessories: [], fi: ["FI1"], maintenance: "", onRoad: false, tradeIn: 0, settlement: 0, discount: 0, promotion: "" }, 15, { ...CAT, vehicle: undefined });
  const rows = salesOrderRows(one.lines, 15);
  assert.equal(rows.length, 1);
  assert.deepEqual(salesOrderTotals(one), { nett: 3_000, vat: 0, total: 3_000 });
});
