/// <reference types="node" />
// Cancel Sale wording after RN-1 F-2. Run with Node's built-in test runner
// (Node 22.18+ runs TypeScript directly; no test dependency is added):
//   node --test src/screens/vehicle-sales/modules/cancelSaleMessages.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { APPROVE_HINT, approvedNotice, approvedToast } from "./cancelSaleMessages.ts";

// Positive claims of an automatic return; "not automatically returned to stock" is allowed.
const BACK_IN_STOCK = /back in stock|(?<!not automatically )returned to stock|return the vehicle to stock/i;
const MANUAL = /authorised Sales Order user may need to release it manually \(Sales Order › Reserve Vehicle\)/i;

test("manager hint: no claim that approval returns the vehicle to stock; mentions manual resolution", () => {
  assert.doesNotMatch(APPROVE_HINT, BACK_IN_STOCK);
  assert.match(APPROVE_HINT, /not automatically returned to stock/);
  assert.match(APPROVE_HINT, /authorised Sales Order user may need to resolve it manually/);
});

test("toast after approval never says the vehicle is back in stock", () => {
  for (const resolution of [undefined, null, { stockNo: "VS-1", outcome: "x", manualResolution: false }, { stockNo: "VS-1", outcome: "x", manualResolution: true }]) {
    assert.doesNotMatch(approvedToast("DL-1", "VS-1", resolution), BACK_IN_STOCK);
  }
});

test("toast: manual resolution recorded by the server → says the vehicle is still reserved or on hold", () => {
  const text = approvedToast("DL-1", "VS-1", { stockNo: "VS-1", outcome: "left Reserved", manualResolution: true });
  assert.match(text, /^Deal DL-1 cancelled\. VS-1 is still reserved or on hold/);
  assert.match(text, /an authorised Sales Order user may need to release it manually/);
});

test("toast: otherwise asks the user to check the stock status before offering the vehicle to another customer", () => {
  assert.equal(approvedToast("DL-1", "VS-1"), "Deal DL-1 cancelled. Check the stock status of VS-1 before offering it to another customer.");
  assert.equal(approvedToast("DL-1", "VS-1", { stockNo: "VS-1", outcome: "sale reversed", manualResolution: false }),
    "Deal DL-1 cancelled. Check the stock status of VS-1 before offering it to another customer.");
  assert.equal(approvedToast("DL-1", ""), "Deal DL-1 cancelled.");
});

test("notice: vehicle still Reserved (e.g. for another customer) → warning, names the reservation, manual release, no availability claim", () => {
  const n = approvedNotice("VS-1", { status: "Reserved", reservedFor: "John Smith" }, { stockNo: "VS-1", outcome: "left Reserved", manualResolution: true });
  assert.equal(n.tone, "warning");
  assert.match(n.text, /VS-1 is still reserved for “John Smith”/);
  assert.match(n.text, /not released automatically/);
  assert.match(n.text, MANUAL);
  assert.doesNotMatch(n.text, BACK_IN_STOCK);
  assert.doesNotMatch(n.text, /available/i);
});

test("notice: Reserved without a name → still a warning with manual release", () => {
  const n = approvedNotice("VS-1", { status: "Reserved", reservedFor: null });
  assert.equal(n.tone, "warning");
  assert.match(n.text, /VS-1 is still reserved\./);
  assert.match(n.text, MANUAL);
});

test("notice: vehicle On Hold → warning, stays out of sellable stock; manual note only when a name is on it", () => {
  const named = approvedNotice("VS-2", { status: "On Hold", reservedFor: "Acme Haulage" });
  assert.equal(named.tone, "warning");
  assert.match(named.text, /on QC hold and stays out of sellable stock/);
  assert.match(named.text, /still marked for “Acme Haulage”/);
  assert.match(named.text, MANUAL);
  const plain = approvedNotice("VS-2", { status: "On Hold", reservedFor: undefined });
  assert.equal(plain.tone, "warning");
  assert.doesNotMatch(plain.text, MANUAL);
  assert.doesNotMatch(plain.text, BACK_IN_STOCK);
});

test("notice: only a loaded In Stock / Demo status is reported as such (success)", () => {
  for (const status of ["In Stock", "Demo"]) {
    const n = approvedNotice("VS-3", { status }, { stockNo: "VS-3", outcome: "sale reversed", manualResolution: false });
    assert.equal(n.tone, "success");
    assert.match(n.text, new RegExp(`VS-3 is currently ${status}\\.`));
    assert.doesNotMatch(n.text, BACK_IN_STOCK);
  }
});

test("notice: Sold / In Transit / other → warning to check before offering to another customer", () => {
  for (const status of ["Sold", "In Transit"]) {
    const n = approvedNotice("VS-4", { status });
    assert.equal(n.tone, "warning");
    assert.match(n.text, new RegExp(`VS-4 is currently ${status} — check it before offering the vehicle to another customer`));
  }
  assert.match(approvedNotice("VS-4", { status: "Sold" }, { stockNo: "VS-4", outcome: "x", manualResolution: true }).text, MANUAL);
});

test("notice: stock status not loaded → warning, no assumption about availability", () => {
  const n = approvedNotice("VS-5", undefined);
  assert.equal(n.tone, "warning");
  assert.match(n.text, /could not be checked here — check it before offering the vehicle to another customer/);
  assert.doesNotMatch(n.text, BACK_IN_STOCK);
});

test("every notice keeps the refund reminder", () => {
  for (const n of [approvedNotice("VS-1", { status: "Reserved" }), approvedNotice("VS-1", { status: "In Stock" }), approvedNotice("VS-1", undefined), approvedNotice("", undefined)]) {
    assert.match(n.text, /Finance must still process any refund in Evolve — nothing has been refunded\./);
  }
});
