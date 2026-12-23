/// <reference types="node" />
// B09 Evolve invoice cross-check on the screens (doc 45).
// Run with Node's built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/invoiceCheck.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { invoiceCheckView, invoiceDateOf, invoiceRefusal, mismatchLabel, overrideErrors, shortHash, type EvolveInvoiceCheck } from "./invoiceCheck.ts";

const apiErr = (status: number, error: Record<string, unknown>) => ({ response: { status, data: { error: { code: status, ...error } } } });

test("the server's refusals are classified: mismatch (named field), can't verify, other", () => {
  assert.deepEqual(invoiceRefusal(apiErr(409, { field: "vin", message: "Evolve does not match this deal — VIN …" })),
    { kind: "mismatch", field: "vin", label: "VIN does not match Evolve", message: "Evolve does not match this deal — VIN …" });
  assert.equal(invoiceRefusal(apiErr(502, { reason: "EVOLVE_UNVERIFIABLE", message: "Evolve could not be read" })).kind, "unverifiable");
  assert.equal(invoiceRefusal(apiErr(409, { message: "already has invoice" })).kind, "other");
  assert.equal(invoiceRefusal(new Error("network")).message, "network");
  assert.equal(mismatchLabel("arAccount"), "AR account");
  assert.equal(mismatchLabel(undefined), "Evolve check");
});

test("the stored check: verified with a total warning; unverified with verify-now for managers; none", () => {
  const verified: EvolveInvoiceCheck = { verification: "verified", totalWarning: "Evolve's invoice total differs" };
  assert.deepEqual(invoiceCheckView(verified, { isManager: true, invoiced: true }),
    { state: "verified", badge: "Verified with Evolve", tone: "green", canVerify: false, warning: "Evolve's invoice total differs", reasons: [] });
  const unverified: EvolveInvoiceCheck = { verification: "unverified", lastCheck: { at: "x", byName: "Mo", result: "mismatch", reasons: [{ field: "invoiceNo", message: "Evolve invoiced it as IN-2" }] } };
  const v = invoiceCheckView(unverified, { isManager: true, invoiced: true });
  assert.equal(v.state, "unverified");
  assert.equal(v.canVerify, true);
  assert.deepEqual(v.reasons, [{ label: "Invoice number", message: "Evolve invoiced it as IN-2" }]);
  assert.equal(invoiceCheckView(unverified, { isManager: false, invoiced: true }).canVerify, false);
  assert.equal(invoiceCheckView(undefined, { isManager: true, invoiced: true }).badge, "Recorded before the Evolve check");
  assert.equal(invoiceCheckView(undefined, { isManager: true, invoiced: false }).state, "none");
});

test("override form checks", () => {
  assert.deepEqual(overrideErrors({ invoiceNo: "IN1", invoiceDate: "2026-12-21", reason: "Evolve down" }), {});
  assert.deepEqual(Object.keys(overrideErrors({ invoiceNo: " ", invoiceDate: "21/12/2026", reason: "" })).sort(), ["invoiceDate", "invoiceNo", "reason"]);
  assert.ok(overrideErrors({ invoiceNo: "IN1", invoiceDate: "2026-12-21", reason: "x".repeat(501) }).reason);
});

test("Download Invoice shows the deal's own invoice date first (the date bug), the browser-kept date only as a fallback", () => {
  assert.equal(invoiceDateOf({ id: "DL-1", invoiceDate: "2026-12-20" }, {}), "2026-12-20");
  assert.equal(invoiceDateOf({ id: "DL-1", invoiceDate: "2026-12-20" }, { "DL-1": "2026-01-01" }), "2026-12-20");
  assert.equal(invoiceDateOf({ id: "DL-1" }, { "DL-1": "2026-01-01" }), "2026-01-01");
  assert.equal(invoiceDateOf({ id: "DL-1" }, undefined), undefined);
  assert.equal(shortHash("abcdef0123456789"), "abcdef012345…");
  assert.equal(shortHash(undefined), "—");
});
