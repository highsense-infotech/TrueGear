/// <reference types="node" />
// Legacy finance-requirement review helpers (B04). Run with Node's built-in
// test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/legacyReview.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  correctionBlock, decideBlock, emptyExternal, emptyProposal, evidenceOf, isLegacyDeal, legacyAllows, proposalBody, proposalErrors,
  reviewOf, showsReview, type LegacyRights, type ProposalForm,
} from "./legacyReview.ts";

const TODAY = "2026-12-21";
const none: LegacyRights = { isSuperAdmin: false, soView: false, soEdit: false, soApprove: false, paymentApprove: false, settingsApprove: false };
const exec = { ...none, soView: true, soEdit: true };
const mgr = { ...exec, soApprove: true, paymentApprove: true };
const sa = { ...none, isSuperAdmin: true };
const ext = (type: string) => ({ ...emptyExternal(), type, system: "Dealer DMS", reference: "OTP-1", documentDate: "2026-08-30", checkedBy: "Fay" });
const form = (o: Partial<ProposalForm>): ProposalForm => ({ ...emptyProposal(), reason: "Signed OTP in the file says cash.", ...o });

test("legacy deals and when the panel shows", () => {
  assert.equal(isLegacyDeal({}), true);
  assert.equal(isLegacyDeal({ financeRequired: null }), true);
  assert.equal(isLegacyDeal({ financeRequired: false }), false);
  assert.equal(showsReview({ financeRequired: false }), false);
  assert.equal(showsReview({ financeRequired: false, financeRequirementReview: { state: "approved", history: [] } }), true);
  assert.deepEqual(reviewOf({}).history, []);
});

test("rights mirror the server matrix", () => {
  assert.deepEqual(legacyAllows(exec), { view: true, backlog: false, snapshot: true, propose: true, proposeNotRequired: false, judgement: false, decide: false, correctionRequest: false, correctionDecide: false });
  assert.equal(legacyAllows(mgr).decide, true);
  const s = legacyAllows(sa);
  assert.equal(s.propose && s.proposeNotRequired && s.view, true);
  assert.equal(s.decide || s.correctionRequest || s.correctionDecide, false);
});

test('"not required": indicators alone refused; executive refused; a strong item passes', () => {
  const onlyIndicator = form({ classification: "not_required", indicators: [{ type: "enquiry_payment_method", note: "Cash" }] });
  assert.match(proposalErrors(onlyIndicator, mgr, TODAY).evidence ?? "", /not evidence/);
  assert.match(proposalErrors(form({ classification: "not_required", externals: [ext("otp_no_finance")] }), exec, TODAY).classification ?? "", /approve/);
  assert.deepEqual(proposalErrors(form({ classification: "not_required", externals: [ext("otp_no_finance")] }), mgr, TODAY), {});
  assert.match(proposalErrors(form({ classification: "not_required", externals: [ext("fleet_flag_only")] }), mgr, TODAY).evidence ?? "", /strong/);
});

test('"required": strong item, or manager judgement; conflicts → investigation', () => {
  assert.deepEqual(proposalErrors(form({ classification: "required", externals: [ext("bank_letter")] }), exec, TODAY), {});
  const judgement = form({ classification: "required", judgement: "Customer confirmed the bank financed the vehicle." });
  assert.deepEqual(proposalErrors(judgement, mgr, TODAY), {});
  assert.ok(proposalErrors(judgement, exec, TODAY).judgement);
  assert.match(proposalErrors(form({ classification: "required", externals: [ext("bank_letter"), ext("otp_no_finance")] }), mgr, TODAY).evidence ?? "", /conflicts/);
});

test("investigation needs owner, a due date not in the past, and questions; external refs are complete", () => {
  const e = proposalErrors(form({ classification: "investigation", dueDate: "2026-01-01" }), exec, TODAY);
  assert.ok(e.owner && e.dueDate && e.questions);
  assert.deepEqual(proposalErrors(form({ classification: "investigation", owner: "u-1", dueDate: TODAY, questions: "Was the bank involved?" }), exec, TODAY), {});
  const bad = proposalErrors(form({ classification: "required", externals: [{ ...emptyExternal(), type: "bank_letter" }] }), exec, TODAY);
  assert.ok(bad["ext.0.system"] && bad["ext.0.reference"] && bad["ext.0.documentDate"] && bad["ext.0.checkedBy"]);
});

test("request body: evidence as the server expects, investigation only for investigation", () => {
  const f = form({ classification: "required", externals: [ext("bank_letter")], snapshotIds: ["s1"], indicators: [{ type: "legacy_finance_status", note: "" }] });
  assert.deepEqual(evidenceOf(f).map((x) => x.kind), ["external", "evolve09", "indicator"]);
  assert.equal("investigation" in proposalBody(f), false);
  assert.deepEqual(proposalBody(form({ classification: "investigation", owner: "u", dueDate: TODAY, questions: "Open question here" })).investigation, { owner: "u", dueDate: TODAY, questions: "Open question here" });
});

test("corrections: required / not required only, evidence mandatory", () => {
  assert.ok(proposalErrors(form({ classification: "investigation" }), mgr, TODAY, { correction: true }).classification);
  assert.ok(proposalErrors(form({ classification: "required" }), mgr, TODAY, { correction: true }).evidence);
});

test("deciding: never the proposer, never Super Admin; corrections: not requester, proposer, or twice", () => {
  const proposed = { state: "proposed" as const, current: { id: "p", classification: "required" as const, reason: "r", proposedBy: "me", proposedByName: "Me", evidence: [] }, history: [], correction: null, followUp: null };
  assert.match(decideBlock(proposed, "me", mgr) ?? "", /another approver/);
  assert.match(decideBlock(proposed, "x", sa) ?? "", /Super Admin/);
  assert.equal(decideBlock(proposed, "other", mgr), null);
  const fc = { ...none, settingsApprove: true };
  const pending = { ...proposed, state: "approved" as const, current: { ...proposed.current, proposedBy: "orig" }, correction: { id: "c", state: "pending" as const, classification: "required" as const, requestedBy: "req", approvals: [{ by: "a1", byName: "A1" }] } };
  assert.match(correctionBlock(pending, "req", fc) ?? "", /requested/);
  assert.match(correctionBlock(pending, "orig", fc) ?? "", /proposed/);
  assert.match(correctionBlock(pending, "a1", fc) ?? "", /already approved/);
  assert.equal(correctionBlock(pending, "a2", fc), null);
  assert.match(correctionBlock(pending, "a2", sa) ?? "", /Super Admin/);
});
