/// <reference types="node" />
// B10a: undoing a payment confirmation on the screens (doc 45).
// Run with Node's built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/paymentUndo.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { canUndoConfirmation, countedPayments, isConfirmed, lastUndo, passAwaitingRedeem, unconfirmReasonError, type ConfirmationEntry } from "./gatePass.ts";

const confirmed = { id: "R1", amount: 100, evolve: "Manual in Evolve", recordedById: "u-rec", confirmedById: "u-fin", confirmedAt: "2026-12-20T10:00:00Z" };

test("undo is offered to a Payment approver who did not record a confirmed payment", () => {
  assert.equal(canUndoConfirmation(confirmed, "u-mgr", true), true);
  assert.equal(canUndoConfirmation(confirmed, "u-fin", true), true); // the confirmer may undo their own confirmation
  assert.equal(canUndoConfirmation(confirmed, "u-rec", true), false); // the recorder never
  assert.equal(canUndoConfirmation(confirmed, "u-mgr", false), false); // no Payment approve
  assert.equal(canUndoConfirmation({ ...confirmed, confirmedAt: undefined }, "u-mgr", true), false); // nothing to undo
  assert.equal(canUndoConfirmation({ ...confirmed, recordedById: null }, "u-any", true), true); // before B10: no recorder stamp
});

test("an undone payment does not count; confirmed again by a valid confirmer it does", () => {
  const undoneEntry: ConfirmationEntry = { action: "unconfirmed", byId: "u-mgr", byName: "Mo", at: "2026-12-21T10:00:00Z", reason: "Wrong receipt" };
  const undone = { id: "R1", amount: 100, evolve: "Pending manual entry", recordedById: "u-rec", confirmationHistory: [undoneEntry] };
  assert.equal(isConfirmed(undone), false);
  assert.equal(countedPayments([undone], { requireConfirmation: true }).paid, 0);
  assert.deepEqual(lastUndo(undone), undoneEntry);
  const again = { ...undone, evolve: "Manual in Evolve", confirmedById: "u-fin", confirmedAt: "2026-12-22T10:00:00Z",
    confirmationHistory: [undoneEntry, { action: "confirmed" as const, byId: "u-fin", byName: "Fred", at: "2026-12-22T10:00:00Z" }] };
  assert.equal(countedPayments([again], { requireConfirmation: true }).paid, 100);
  assert.equal(lastUndo(again), null);
  assert.equal(lastUndo({}), null);
});

test("the reason is mandatory and at most 500 characters (as the server)", () => {
  assert.match(unconfirmReasonError(""), /Give the reason/);
  assert.match(unconfirmReasonError("   "), /Give the reason/);
  assert.match(unconfirmReasonError("x".repeat(501)), /500/);
  assert.equal(unconfirmReasonError("Receipt belongs to another deal"), "");
});

test("B09a: undo after a gate pass is issued is warned about until the pass is redeemed or voided", () => {
  assert.equal(passAwaitingRedeem({ gatePass: { no: "GP-1" } }), "GP-1");
  assert.equal(passAwaitingRedeem({ gatePass: { no: "GP-1", redeemed: "t" } }), null);
  assert.equal(passAwaitingRedeem({ gatePass: { no: "GP-1", voided: {} } }), null);
  assert.equal(passAwaitingRedeem({}), null);
  assert.equal(passAwaitingRedeem(undefined), null);
});
