/// <reference types="node" />
// PO edit / short-close and correction helpers (doc 35, B02b). Run with:
//   node --test src/screens/vehicle-sales/data/b02b.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  anyReceived, canShortClose, editBody, editErrors, editableFields, lineRemaining, poOpenUnits, shortCloseBody, shortCloseErrors, type DraftForm, type PoLike,
} from "./poActions.ts";
import {
  canRequestWon, correctionOf, decideBlock, emptyIdentity, emptyWon, identityBody, identityErrors, identityLocked, wonBody, wonErrors,
} from "./corrections.ts";

const TODAY = "2026-12-21";
const po = (status: string, lines: PoLike["lines"]): PoLike => ({ id: "PO-1", status, lines });
const form: DraftForm = { supplier: "FAW", branch: "Midrand", expected: "2099-01-01", notes: "n", lines: [{ modelCode: "JH6", model: "FAW JH6", colour: "White", qty: "2", unitCost: "400000", spec: "" }] };

test("remaining and open units subtract closed units", () => {
  assert.equal(lineRemaining({ id: "L1", qty: 3, received: 1, closedQty: 1 }), 1);
  assert.equal(poOpenUnits(po("Partially Received", [{ id: "L1", qty: 3, received: 1, closedQty: 1 }, { id: "L2", qty: 2, received: 0 }])), 3);
  assert.equal(anyReceived(po("Ordered", [{ id: "L1", qty: 2, received: 0 }])), false);
});

test("edit form: Draft = everything; after submit notes, plus branch until the first receipt", () => {
  assert.deepEqual(editableFields(po("Draft", [])), { header: true, lines: true, notes: true, branch: true });
  assert.deepEqual(editableFields(po("Ordered", [{ id: "L1", qty: 2, received: 0 }])), { header: false, lines: false, notes: true, branch: true });
  assert.equal(editableFields(po("Ordered", [{ id: "L1", qty: 2, received: 1 }])).branch, false);
  assert.equal(editableFields(po("Partially Received", [{ id: "L1", qty: 2, received: 1 }])).branch, false);
  assert.deepEqual(editableFields(po("Rejected", [])), { header: false, lines: false, notes: false, branch: false });
});

test("edit body sends only what may change; Draft lines are checked", () => {
  const ordered = po("Ordered", [{ id: "L1", qty: 2, received: 0 }]);
  assert.deepEqual(Object.keys(editBody(ordered, form)).sort(), ["branch", "notes"]);
  assert.deepEqual(Object.keys(editBody(po("Draft", []), form)).sort(), ["branch", "expected", "lines", "notes", "supplier"]);
  const bad = editErrors(po("Draft", []), { ...form, supplier: "", expected: "2020-01-01", lines: [{ ...form.lines[0], qty: "0", modelCode: "" }] }, TODAY);
  assert.ok(bad.supplier && bad.expected && bad["line.0.qty"] && bad["line.0.modelCode"]);
  assert.deepEqual(editErrors(ordered, { ...form, supplier: "" }, TODAY), {}); // header not editable after submit → not checked
});

test("short-close: only ordered POs with units expected; at most the remaining units; reason required", () => {
  const p = po("Partially Received", [{ id: "L1", qty: 3, received: 1 }, { id: "L2", qty: 1, received: 1 }]);
  assert.equal(canShortClose(p), true);
  assert.equal(canShortClose(po("Draft", [{ id: "L1", qty: 1, received: 0 }])), false);
  assert.equal(canShortClose(po("Ordered", [{ id: "L1", qty: 1, received: 0, closedQty: 1 }])), false);
  assert.equal(shortCloseErrors(p, { L1: "3" }, "Supplier cannot deliver.")["line.L1"], "At most 2");
  assert.ok(shortCloseErrors(p, {}, "Supplier cannot deliver.").lines);
  assert.ok(shortCloseErrors(p, { L1: "1" }, "short").reason);
  assert.deepEqual(shortCloseErrors(p, { L1: "2" }, "Supplier cannot deliver."), {});
  assert.deepEqual(shortCloseBody(p, { L1: "2", L2: "" }, " Supplier cannot deliver. "), { reason: "Supplier cannot deliver.", lines: [{ lineId: "L1", closeQty: 2 }] });
});

test("identity correction: VIN format, a real change, reason and evidence; locked once Evolve holds it", () => {
  const cur = { vin: "ABCDEFGHJKLM00001", engineNo: "E1" };
  assert.ok(identityErrors({ ...emptyIdentity(), value: "SHORT", reason: "Typed wrongly.", evidence: "Photo" }, cur).value);
  assert.ok(identityErrors({ ...emptyIdentity(), value: "abcdefghjklm00001", reason: "Typed wrongly.", evidence: "Photo" }, cur).value);
  assert.deepEqual(identityErrors({ ...emptyIdentity(), value: "ABCDEFGHJKLM00002", reason: "Typed wrongly at receipt.", evidence: "Photo of plate" }, cur), {});
  assert.deepEqual(identityErrors({ field: "engineNo", value: "e2", reason: "Typed wrongly at receipt.", evidence: "Photo of plate" }, cur), {});
  assert.equal(identityBody({ field: "engineNo", value: " e2 ", reason: " r ", evidence: " p " }).value, "E2");
  assert.equal(identityLocked({ status: "Sold" }, {}), true);
  assert.equal(identityLocked({ status: "Reserved" }, { invoiced: true }), true);
  assert.equal(identityLocked({ status: "In Stock" }, {}), false);
});

test("Won correction: target and reason; Lost needs the lost record; only Won without an invoice", () => {
  assert.ok(wonErrors({ ...emptyWon(), targetStatus: "Won", reason: "Marked won by mistake." }).targetStatus);
  assert.deepEqual(wonErrors({ ...emptyWon(), targetStatus: "Negotiation", reason: "Marked won by mistake." }), {});
  const lost = wonErrors({ ...emptyWon(), targetStatus: "Lost", reason: "Marked won by mistake." });
  assert.ok(lost.lostReason && lost.competitor && lost.note);
  assert.deepEqual(wonBody({ targetStatus: "Lost", reason: " r ", lostReason: "Price too high", competitor: "Ford", note: " Bought elsewhere. " }).lost, { reason: "Price too high", competitor: "Ford", note: "Bought elsewhere." });
  assert.equal(canRequestWon({ status: "Won" }, false), true);
  assert.equal(canRequestWon({ status: "Won" }, true), false);
  assert.equal(canRequestWon({ status: "Quoted" }, false), false);
});

test("deciding: right holder, never the requester", () => {
  const s = correctionOf({ pending: { id: "r", requestedBy: "me", requestedByName: "Me" }, history: [] });
  assert.match(decideBlock(s, "me", true) ?? "", /another approver/);
  assert.match(decideBlock(s, "other", false) ?? "", /approve right/);
  assert.equal(decideBlock(s, "other", true), null);
  assert.match(decideBlock(correctionOf(undefined), "x", true) ?? "", /Nothing/);
});
