/// <reference types="node" />
// B04a (doc 35): the review panel mirrors the server's correction bars. Run with:
//   node --test src/screens/vehicle-sales/data/b04a.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { correctionBlock, type LegacyReviewRecord, type LegacyRights } from "./legacyReview.ts";

const fc: LegacyRights = { isSuperAdmin: false, soView: true, soEdit: false, soApprove: false, paymentApprove: true, settingsApprove: true };
const review: LegacyReviewRecord = {
  state: "approved", history: [], followUp: null,
  current: { id: "p", classification: "not_required", reason: "r", proposedBy: "proposer", proposedByName: "P", evidence: [], decision: { by: "approver" } },
  correction: { id: "c", state: "pending", classification: "required", requestedBy: "requester", approvals: [] },
};

test("the original approver may not decide the correction", () => {
  assert.match(correctionBlock(review, "approver", fc) ?? "", /approved the classification/);
  assert.equal(correctionBlock(review, "someone-else", fc), null);
});

test("no correction step on a Cancelled deal", () => {
  assert.match(correctionBlock(review, "someone-else", fc, "Cancelled") ?? "", /Cancelled/);
  assert.equal(correctionBlock(review, "someone-else", fc, "Delivered"), null);
});
