/// <reference types="node" />
// B11a offer to purchase on the screens (doc 46).
// Run with Node's built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/otp.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { followUpNoteError, liveOtp, otpActions, otpCancelReasonError, otpFigureLabel, otpGate, resolveOtpSignedRequired, type DealOtp } from "./otp.ts";

const otp = (over: Partial<DealOtp> = {}) => ({
  no: "OTP-2026-0001", status: "Issued", dealId: "DL-1", issuedAt: "t", issuedByName: "Eve",
  customer: { id: "C1", name: "Acme", type: "Company", arAccount: "AR1" }, vehicle: { stockNo: "S1", vin: "V1", make: null, model: null, year: null, colour: null },
  figures: { source: "snapshot", noSnapshot: false, label: null, total: 1, netTradeIn: 0, payable: 1 }, snapshot: null, totals: null,
  deposit: 0, tradeIn: null, financeRequired: true, fleet: false, ...over,
}) as DealOtp;

test("live OTP and the gate notices (same text as the server)", () => {
  assert.equal(liveOtp({ otp: otp() })?.no, "OTP-2026-0001");
  assert.equal(liveOtp({ otp: otp({ status: "Cancelled" }) }), null);
  assert.equal(otpGate({ id: "DL-1", otp: otp() }, "finance"), null);
  assert.match(otpGate({ id: "DL-1" }, "finance")!, /before marking finance submitted to the bank/);
  assert.equal(otpGate({ id: "DL-1" }, "push"), "OTP required: issue the offer to purchase for DL-1 before sending the sale to Evolve.");
});

test("panel actions follow rights and state", () => {
  const rights = { salesOrder: true, manager: false };
  assert.deepEqual(otpActions({ status: "Awaiting finance" }, rights), { canIssue: true, canMarkSigned: false, canCancel: false });
  assert.deepEqual(otpActions({ status: "Awaiting finance", otp: otp() }, rights), { canIssue: false, canMarkSigned: true, canCancel: false });
  assert.deepEqual(otpActions({ status: "Awaiting finance", otp: otp({ status: "Customer signed" }) }, { salesOrder: true, manager: true }), { canIssue: false, canMarkSigned: false, canCancel: true });
  assert.equal(otpActions({ status: "Cancelled" }, rights).canIssue, false);
  assert.equal(otpActions({ status: "Awaiting finance" }, { salesOrder: false, manager: true }).canIssue, false);
});

test("cancel reason and figure label", () => {
  assert.match(otpCancelReasonError(" "), /Give the reason/);
  assert.match(otpCancelReasonError("x".repeat(501)), /500/);
  assert.equal(otpCancelReasonError("Wrong unit"), "");
  assert.match(otpFigureLabel(otp({ figures: { source: "legacy-quote-total", noSnapshot: true, label: "no snapshot", total: 1, netTradeIn: 0, payable: 1 } })), /no snapshot/);
});

test("B06 Part 1: a customer-signed OTP is required by default; the notice names what is missing", () => {
  assert.equal(resolveOtpSignedRequired(undefined), true);
  assert.equal(resolveOtpSignedRequired(false), false);
  assert.match(otpGate({ id: "DL-1", otp: otp() }, "finance", true)!, /issued but not yet marked signed/);
  assert.match(otpGate({ id: "DL-1", otp: otp() }, "push", true)!, /mark the offer to purchase signed by the customer for DL-1/);
  assert.equal(otpGate({ id: "DL-1", otp: otp({ status: "Customer signed" }) }, "push", true), null);
  assert.equal(otpGate({ id: "DL-1", otp: otp() }, "finance", false), null);
  assert.match(followUpNoteError(" "), /resolution note/);
  assert.equal(followUpNoteError("Paid again"), "");
});
