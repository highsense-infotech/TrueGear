/// <reference types="node" />
// B06 arrival QC on the screens (doc 47).
// Run with Node's built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/qc.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { OLDER_HOLD_LABEL, canInspect, canReleaseHold, canRunInspection, holdEntryTitle, holdingInspector, isOlderHold, qcMissing, qcRequest, releaseReasonError, type QcItem } from "./qc.ts";

const items: QcItem[] = [
  { id: "a", category: "C", label: "Docs", field: "Yes / No", required: true },
  { id: "b", category: "C", label: "Paint", field: "Pass / Conditional / Fail", required: true },
  { id: "p", category: "C", label: "Photos", field: "Photo", required: true },
  { id: "t", category: "C", label: "Comment", field: "Text", required: false },
  { id: "s", category: "C", label: "Signature", field: "Signature", required: true },
];

test("the request carries answers only; photos and signature are confirmations (no files)", () => {
  const body = qcRequest(items, { ratings: { a: "Fail", b: "Conditional" }, notes: { a: "Wrong invoice", b: "Chip" }, answers: { t: " ok " }, confirmed: new Set(["p"]), signed: true });
  assert.deepEqual(body, {
    answers: [{ itemId: "a", rating: "No", note: "Wrong invoice" }, { itemId: "b", rating: "Conditional", note: "Chip" }, { itemId: "t", value: "ok" }],
    photosConfirmed: ["p"], signatureConfirmed: true,
  });
  assert.equal(JSON.stringify(body).includes("base64"), false);
});

test("what still blocks Complete QC", () => {
  const empty = { ratings: {}, notes: {}, answers: {}, confirmed: new Set<string>(), signed: false };
  assert.deepEqual(qcMissing(items, empty), ["Docs", "Paint", "Photos — confirm the photos", "Inspector signature"]);
  assert.deepEqual(qcMissing(items, { ...empty, ratings: { a: "Pass", b: "Fail" }, confirmed: new Set(["p"]), signed: true }), ["Paint — describe the issue"]);
});

test("inspect and release rules (the server decides)", () => {
  assert.equal(canInspect("Awaiting QC"), true);
  assert.equal(canInspect("On Hold"), true);
  assert.equal(canInspect("In Stock"), false);
  const qc = { server: true, overall: "Fail" as const, byId: "ins", toStatus: "On Hold" };
  assert.equal(holdingInspector(qc), "ins");
  assert.equal(canReleaseHold("On Hold", qc, "mgr", true), true);
  assert.equal(canReleaseHold("On Hold", qc, "ins", true), false); // DEC-7
  assert.equal(canReleaseHold("On Hold", qc, "mgr", false), false);
  assert.equal(canReleaseHold("In Stock", qc, "mgr", true), false);
  assert.equal(canReleaseHold("On Hold", { overall: "Fail" }, "ins", true), true); // a pre-B06 screen hold has no server inspector
  assert.match(releaseReasonError(" "), /Give the reason/);
  assert.equal(releaseReasonError("Repaired"), "");
  assert.match(holdEntryTitle({ kind: "released", at: "t", byName: "Max", fromStatus: "On Hold", toStatus: "In Stock", reason: "Repaired" }), /Hold released by Max — In Stock \(Repaired\)/);
});

test("B06a: run QC on units on sale; the older-hold label", () => {
  for (const st of ["In Stock", "Demo", "Reserved"]) assert.equal(canRunInspection(st), true);
  for (const st of ["Sold", "Awaiting QC", "On Hold", "In Transit"]) assert.equal(canRunInspection(st), false);
  assert.equal(isOlderHold("On Hold", { overall: "Fail" }), true); // screen-written, no inspector
  assert.equal(isOlderHold("On Hold", undefined), true);
  assert.equal(isOlderHold("On Hold", { server: true, overall: "Fail", byId: "ins", toStatus: "On Hold" }), false);
  assert.equal(isOlderHold("In Stock", undefined), false);
  assert.equal(OLDER_HOLD_LABEL, "older hold, no inspector recorded");
});
