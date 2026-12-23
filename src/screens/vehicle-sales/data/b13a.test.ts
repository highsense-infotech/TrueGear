// B13a (doc 60): "Accept Evolve's number" (Goods Receipt approvers only, reason required,
// the server's refusal word for word), the stock-number history, and the Readiness card's
// stock-check link. Synthetic values only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptReasonError, canAcceptItem, evolveStockScreens, isEvolveStockBlocker, serverRefusal, stockNoHistory, type ExceptionItem } from "./evolveStock.ts";

const conflictItem: ExceptionItem = { stockNo: "VS-1", vin: "ZZVIN000000000001", evolveStockNo: "EVO-1", otherEvolveStockNos: ["EVO-2"], action: "…" };

test("B13a: the accept action is offered only to Goods Receipt approvers, only in group (c), only with both numbers", () => {
  assert.equal(canAcceptItem("stockNoConflict", conflictItem, true), true);
  assert.equal(canAcceptItem("stockNoConflict", conflictItem, false), false);
  assert.equal(canAcceptItem("noLongerInEvolve", conflictItem, true), false);
  assert.equal(canAcceptItem("stockNoConflict", { ...conflictItem, otherEvolveStockNos: [] }, true), false);
  assert.equal(canAcceptItem("stockNoConflict", { ...conflictItem, stockNo: null }, true), false);
});

test("B13a: the confirmation needs a reason (5 to 500 characters)", () => {
  assert.match(acceptReasonError(""), /at least 5/);
  assert.match(acceptReasonError("  ab  "), /at least 5/);
  assert.equal(acceptReasonError("Checked in Evolve"), "");
  assert.match(acceptReasonError("x".repeat(501)), /500 characters/);
});

test("B13a: the server's refusal is shown word for word", () => {
  const msg = "The sales order for VS-1 (DL-1) was already sent to Evolve (or is being sent) with stock number EVO-1: correct it in Evolve by hand. TrueGear's number is not changed here.";
  assert.equal(serverRefusal({ response: { data: { error: { message: msg } } }, message: "Request failed with status code 409" }), msg);
  assert.equal(serverRefusal({ success: false, error: { message: msg } }), msg);
  assert.equal(serverRefusal(undefined), "Evolve's stock number was not accepted.");
});

test("B13a: the receipt's stock-number history, newest first", () => {
  const receipt = { evolveStock: { stockNo: "EVO-3", inStockAt: null, firstSeenAt: "t", lastSeenAt: "t", pullId: "p", history: [
    { stockNo: "EVO-1", replacedAt: "2026-12-10T09:00:00.000Z", byId: "u", reason: "First fix" },
    { stockNo: "EVO-2", replacedAt: "2026-12-20T09:00:00.000Z", byId: "u", reason: "Second fix" },
  ] } };
  assert.deepEqual(stockNoHistory(receipt), [
    { stockNo: "EVO-2", until: "2026-12-20", reason: "Second fix" },
    { stockNo: "EVO-1", until: "2026-12-10", reason: "First fix" },
  ]);
  assert.deepEqual(stockNoHistory({ evolveStock: { stockNo: "EVO-1", firstSeenAt: "t", lastSeenAt: "t", pullId: "p", inStockAt: null } }), []);
  assert.deepEqual(stockNoHistory(undefined), []);
});

test("B13a: the Readiness card links to Evolve Stock Check for the stock-check refusals only; flag off: no screen", () => {
  assert.equal(isEvolveStockBlocker("Evolve reports a different stock number for this vehicle — a manager must resolve it under Evolve stock exceptions before sending."), true);
  assert.equal(isEvolveStockBlocker("Not seen in Evolve stock yet (run the stock pull): DL-2."), true);
  assert.equal(isEvolveStockBlocker("This vehicle hasn't been seen in Evolve stock yet — run the stock pull."), true);
  assert.equal(isEvolveStockBlocker("The sales rep has no Evolve salesperson number (Role & User Management)."), false);
  assert.deepEqual(evolveStockScreens(false), []);
});
