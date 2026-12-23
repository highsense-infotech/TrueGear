/// <reference types="node" />
// B10 deal version check and B08a confirmed payments on the screens (doc 44).
// Run with Node's built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/dealVersion.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictDiff, isVersionConflict } from "./dealVersion.ts";
import { countedPayments, isConfirmed, resolveRequireConfirmation } from "./gatePass.ts";

test("a version conflict is the server's 409 on the field 'version' (other 409s are not)", () => {
  assert.equal(isVersionConflict({ response: { status: 409, data: { error: { code: 409, field: "version", message: "changed" } } } }), true);
  assert.equal(isVersionConflict({ response: { status: 409, data: { error: { code: 409, field: "payments" } } } }), false);
  assert.equal(isVersionConflict({ response: { status: 400, data: { error: { field: "version" } } } }), false);
  assert.equal(isVersionConflict(new Error("network")), false);
});

test("the refused copy's unsaved values are listed against the reloaded deal", () => {
  const rejected = { id: "DL-1", arAccount: "AR-NEW", repId: "u1", version: "1", figures: { x: 1 }, status: "Invoiced",
    payments: [{ id: "R1", amount: 10 }, { id: "R2", amount: 25 }] };
  const current = { id: "DL-1", arAccount: "AR-OLD", repId: "u1", version: "2", status: "Invoiced", payments: [{ id: "R1", amount: 10 }] };
  assert.deepEqual(conflictDiff(rejected, current), [
    { field: "arAccount", yours: "AR-NEW", current: "AR-OLD" },
    { field: "payments", yours: "R2 (25)", current: "not recorded" },
  ]);
  assert.deepEqual(conflictDiff(current, current), []);
  assert.deepEqual(conflictDiff({ evolveDealNo: "EV-1" }, undefined), [{ field: "evolveDealNo", yours: "EV-1", current: "—" }]);
});

test("confirmed payments (B08a): entered in Evolve, confirmed by someone other than the recorder", () => {
  const base = { amount: 100, evolve: "Manual in Evolve", recordedById: "rec", confirmedById: "fin", confirmedAt: "T" };
  assert.equal(isConfirmed(base), true);
  assert.equal(isConfirmed({ ...base, confirmedById: "rec" }), false);
  assert.equal(isConfirmed({ ...base, evolve: "Pending manual entry" }), false);
  assert.equal(isConfirmed({ ...base, recordedById: null }), true);
  const list = [{ id: "A", ...base }, { id: "B", amount: 50, evolve: "Pending manual entry" }, { id: "C", ...base, amount: -20 }];
  assert.deepEqual(countedPayments(list, { requireConfirmation: true }), { paid: 80, excluded: ["B"] });
  assert.equal(countedPayments(list).paid, 130);
  assert.equal(resolveRequireConfirmation(undefined), true);
  assert.equal(resolveRequireConfirmation(false), false);
});
