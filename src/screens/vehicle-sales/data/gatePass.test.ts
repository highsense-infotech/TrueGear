/// <reference types="node" />
// B05a deal-screen figures and B08 gate pass / handover helpers (doc 43). Run with
// Node's built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/gatePass.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_HANDOVER_STEPS, canAnswer, captureLabel, checklistView, countedPayments, itemsFrom, passState, readHandoverSteps, reasonsOf, type ServerChecklist,
} from "./gatePass.ts";
import { parseVatRate, pricingRows, resolveVatRate, type ServerFigures } from "./quoteTotals.ts";
import { isExpired, validUntilOf } from "./quoteRules.ts";

test("counted payments mirror the server: refunds negative; pending / bounced / cancelled / reversed excluded", () => {
  const r = countedPayments([{ id: "A", amount: 100 }, { id: "B", amount: -20 }, { id: "C", amount: 50, status: "Pending" }, { id: "D", amount: 5, status: "bounced" },
    { id: "E", amount: 7, status: "REVERSED" }, { id: "F", amount: 9, status: "Cancelled" }]);
  assert.equal(r.paid, 80);
  assert.deepEqual(r.excluded, ["C", "D", "E", "F"]);
});

test("handover steps: default seed has the BRD items; order a → d; observations then (e)", () => {
  const items = itemsFrom(DEFAULT_HANDOVER_STEPS);
  assert.deepEqual([...new Set(items.map((i) => i.step))], ["a", "b", "c", "d"]);
  assert.ok(items.some((i) => /dents/.test(i.label)) && items.some((i) => /cracks/.test(i.label)) && items.some((i) => /Driver training/.test(i.label)));
  assert.equal(canAnswer(undefined, items, "a-dents"), true);
  assert.equal(canAnswer(undefined, items, "b-features"), false);
  const stamp = { byId: "u", byName: "U", at: "T" };
  const aDone: ServerChecklist = { items, answers: Object.fromEntries(items.filter((i) => i.step === "a").map((i) => [i.id, { value: "Yes" as const, ...stamp }])) };
  assert.equal(canAnswer(aDone, items, "b-features"), true);
  assert.equal(canAnswer(aDone, items, "c-warranty"), false);
  const all: ServerChecklist = { items, answers: Object.fromEntries(items.map((i) => [i.id, { value: "Yes" as const, ...stamp }])) };
  assert.equal(checklistView(all).next, "observations");
  const obs = { ...all, observations: { text: "", ...stamp } };
  assert.equal(canAnswer(obs, items, "a-dents"), false); // answers final once acknowledged
  assert.equal(checklistView(obs).next, "e");
  const done: ServerChecklist = { ...obs, signature: { mode: "confirmed-not-stored", recipientName: "R", ...stamp }, photo: { mode: "confirmed-not-stored", ...stamp }, completedAt: "T" };
  assert.deepEqual(checklistView(done), { complete: true, completed: true, next: null, missing: [] });
  assert.equal(captureLabel("confirmed-not-stored"), "Confirmed — not stored (document store off)");
  assert.deepEqual(readHandoverSteps(undefined), DEFAULT_HANDOVER_STEPS);
});

test("pass state and refusal reasons", () => {
  assert.equal(passState(undefined), "Not issued");
  assert.equal(passState({ no: "GP-1" }), "Issued");
  assert.equal(passState({ no: "GP-1", voided: { reason: "x" } }), "Voided");
  assert.equal(passState({ no: "GP-1", redeemed: "T" }), "Redeemed");
  assert.deepEqual(reasonsOf("The gate pass cannot be issued: The deal is not invoiced yet. Not paid in full: 10 is still due and finance is not approved."),
    ["The deal is not invoiced yet.", "Not paid in full: 10 is still due and finance is not approved."]);
});

test("VAT setting (B05a): default 15, 0–30", () => {
  assert.equal(resolveVatRate(undefined), 15);
  assert.equal(resolveVatRate(14), 14);
  assert.equal(resolveVatRate(31), 15);
  assert.deepEqual(parseVatRate("15"), { pct: 15 });
  assert.ok("error" in parseVatRate("31"));
});

test("validUntil frozen at issue wins over the setting (B05a)", () => {
  assert.equal(validUntilOf({ date: "2026-12-01", validUntil: "2026-12-05" }, 30), "2026-12-05");
  assert.equal(isExpired({ date: "2026-12-01", validUntil: "2026-12-05" }, "2026-12-06", 30), true);
  assert.equal(isExpired({ date: "2026-12-01" }, "2026-12-06", 30), false); // older version: date + setting
});

test("deal screen rows use the server figures: on-road only when on the quote; the expected deposit is not deducted", () => {
  const totals = { subtotal: 110_000, vatBase: 110_000, vat: 16_500, total: 126_500, netTradeIn: 0, payable: 126_500, dealerDiscount: 0, promotionAmount: 0, vatPct: 15 };
  const f: ServerFigures = { source: "snapshot", noSnapshot: false, total: 126_500, netTradeIn: 0, payable: 126_500, paid: 26_500, balanceDue: 100_000, totals };
  const deal = { vehiclePrice: 100_000, dealerDiscount: 0, promotion: null, deposit: 50_000,
    lineSnapshot: { vatPct: 15, lines: [{ type: "accessory" as const, code: "A", name: "A", unitPrice: 10_000, qty: 1, vatable: true }] } };
  const rows = pricingRows(deal, f, "VAT");
  assert.deepEqual(rows.map((r) => r.key), ["vehicle", "accessories", "vat", "total", "paid"]); // no on-road, no deposit row
  assert.equal(rows.find((r) => r.key === "paid")!.amount, -26_500);
  const withRoad = { ...deal, lineSnapshot: { vatPct: 15, lines: [...deal.lineSnapshot.lines, { type: "other" as const, code: null, name: "Plates", unitPrice: 450, qty: 1, vatable: false }] } };
  assert.equal(pricingRows(withRoad, f, "VAT").find((r) => r.key === "onRoad")!.amount, 450);
  const legacy: ServerFigures = { ...f, source: "legacy-quote-total", noSnapshot: true, totals: null, total: 300_000, payable: 300_000, paid: 0, balanceDue: 300_000 };
  assert.deepEqual(pricingRows(deal, legacy, "VAT").map((r) => r.key), ["total"]);
});
