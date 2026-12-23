/// <reference types="node" />
// B01 quote state machine / deal-from-quote helpers (doc 41). Run with Node's
// built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/data/quoteRules.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_QUOTE_APPLICATIONS, acceptedForDeal, activeApplications, canMove, canPrintQuote, dealBlock, dealValuesFrom, effectiveDiscount,
  fleetLineProblem, isExpired, parseValidityDays, promotionSnapshot, quoteClearance, readApplications, resolveValidityDays, supersededLocally,
  validUntil, versionState, type QuoteLike,
} from "./quoteRules.ts";

const LIMITS = [
  { role: "Sales Executive", maxPct: "2", maxAmount: "15000" },
  { role: "Sales Manager", maxPct: "5", maxAmount: "45000" },
];
const q = (over: Partial<QuoteLike> = {}): QuoteLike => ({
  id: "QT-1", version: 1, status: "Sent", date: "2026-12-15", enquiryId: "E1", customerId: "C1", stockNo: "VS1",
  vehiclePrice: 500_000, discount: 5_000, accessories: ["ACC1"], fi: [], maintenance: "", tradeIn: null, deposit: 10_000, ...over,
});

test("version state: Accepted locked, superseded / older read only, only Draft deletable", () => {
  const all = [q(), q({ version: 2, status: "Accepted" })];
  assert.deepEqual(versionState(all[1], all), { editable: false, locked: true, readOnly: false, canDelete: false, label: "Locked" });
  assert.equal(versionState(all[0], all).readOnly, true);
  assert.equal(versionState(all[0], all).label, "Read only");
  assert.equal(versionState(q({ status: "Draft" }), [q({ status: "Draft" })]).canDelete, true);
  assert.equal(versionState(q({ status: "Draft" }), [q({ status: "Draft" })]).editable, true);
  assert.equal(versionState(q({ status: "Superseded" }), [q({ status: "Superseded" })]).readOnly, true);
});

test("transitions: only the allowed ones, only on the latest version", () => {
  const all = [q()];
  assert.equal(canMove(q(), "Accepted", all), true);
  assert.equal(canMove(q({ status: "Accepted" }), "Sent", all), false);
  assert.equal(canMove(q({ status: "Changes requested" }), "Sent", all), true);
  assert.equal(canMove(q(), "Accepted", [q(), q({ version: 2 })]), false);
});

test("validity: 14 days from the quote date by default; the setting (1–90 days) is used when saved (B01a)", () => {
  assert.equal(validUntil("2026-12-15"), "2026-12-29");
  assert.equal(isExpired(q(), "2026-12-29"), false);
  assert.equal(isExpired(q(), "2026-12-30"), true);
  assert.equal(validUntil("2026-12-15", 7), "2026-12-22");
  assert.equal(isExpired(q(), "2026-12-23", 7), true);
  assert.equal(isExpired(q(), "2026-12-23", 30), false);
  assert.equal(resolveValidityDays(undefined), 14);
  assert.equal(resolveValidityDays(45), 45);
  assert.equal(resolveValidityDays(0), 14);
  assert.deepEqual(parseValidityDays("30"), { days: 30 });
  assert.ok("error" in parseValidityDays("0"));
  assert.ok("error" in parseValidityDays("91"));
  assert.ok("error" in parseValidityDays("7.5"));
  assert.ok("error" in parseValidityDays(""));
});

test("fleet line (B01a): approve right needed; discount within the creator's limit", () => {
  const mgr = LIMITS[1]; // 5 % / 45 000
  assert.equal(fleetLineProblem(500_000, 25_000, mgr, true), null);
  assert.match(fleetLineProblem(500_000, 25_001, mgr, true) ?? "", /cannot be approved for fleet deals yet/);
  assert.match(fleetLineProblem(500_000, 0, mgr, false) ?? "", /Sales Order approve/);
  assert.equal(fleetLineProblem(500_000, 400_000, undefined, true), null); // Super Admin: no limit row
});

test("promotion is its own field and counts in the discount", () => {
  const incentives = [{ code: "INC-1", name: "Cash back", amount: 15_000 }];
  assert.deepEqual(promotionSnapshot("INC-1", incentives), { code: "INC-1", name: "Cash back", amount: 15_000 });
  assert.equal(promotionSnapshot("", incentives), null);
  assert.equal(effectiveDiscount(q({ promotion: { code: "INC-1", name: "x", amount: 15_000 } })), 20_000);
});

test("clearance: issuer limit, legacy fallback, approval decision, self-decision", () => {
  assert.equal(quoteClearance(q({ discount: 10_000, issuedBy: { role: "Sales Executive" } }), LIMITS).cleared, true);
  assert.equal(quoteClearance(q({ discount: 20_000, issuedBy: { role: "Sales Manager" } }), LIMITS).cleared, true);
  const legacy = quoteClearance(q({ discount: 20_000 }), LIMITS);
  assert.equal(legacy.cleared, false);
  assert.equal(!legacy.cleared && legacy.legacy, true);
  const promo = quoteClearance(q({ discount: 10_000, promotion: { code: "P", name: "P", amount: 10_000 }, issuedBy: { role: "Sales Executive" } }), LIMITS);
  assert.equal(promo.cleared, false);
  const approved = { decision: "Approved", decidedBy: "m", requestedBy: "e", effectiveDiscount: 20_000 };
  assert.equal(quoteClearance(q({ discount: 20_000, approvalDecision: approved }), LIMITS).cleared, true);
  assert.equal(quoteClearance(q({ discount: 20_000, approvalDecision: { ...approved, decidedBy: "e" } }), LIMITS).cleared, false);
  assert.equal(quoteClearance(q({ discount: 20_000, approvalDecision: { ...approved, effectiveDiscount: 1 } }), LIMITS).cleared, false);
});

test("print only an issued, cleared, latest version", () => {
  const ok = q({ issuedBy: { role: "Sales Executive" } });
  assert.equal(canPrintQuote(ok, [ok], LIMITS), true);
  for (const status of ["Draft", "Awaiting approval", "Rejected", "Superseded"]) assert.equal(canPrintQuote({ ...ok, status }, [ok], LIMITS), false, status);
  assert.equal(canPrintQuote(q({ discount: 20_000 }), [q()], LIMITS), false); // over the limit, no approval
  assert.equal(canPrintQuote(ok, [ok, q({ version: 2 })], LIMITS), false); // not the latest
  assert.equal(canPrintQuote({ ...ok, status: "Accepted" }, [ok], LIMITS), true);
});

test("deal values come from the quote (discount includes the promotion)", () => {
  const snap = { vatPct: 15, lines: [{ type: "accessory" as const, code: "ACC1", name: "A", unitPrice: 1, qty: 1, vatable: true }] };
  const v = dealValuesFrom(q({ promotion: { code: "P", name: "P", amount: 2_000 }, lineSnapshot: snap }));
  assert.deepEqual(v, { vehiclePrice: 500_000, discount: 7_000, promotion: { code: "P", name: "P", amount: 2_000 }, accessories: ["ACC1"], fi: [], maintenance: "", tradeIn: null, deposit: 10_000,
    dealerDiscount: 5_000, lineSnapshot: snap }); // B05: the dealer part separately, so the promotion is counted once
  assert.equal(dealValuesFrom(q()).lineSnapshot, null); // issued before B05
});

test("deal block: not accepted, not latest, live deal, legacy promotion, not cleared", () => {
  const acc = q({ status: "Accepted", issuedBy: { role: "Sales Executive" } });
  assert.deepEqual(dealBlock(acc, [acc], [], LIMITS), { ok: true });
  assert.equal(dealBlock(q(), [q()], [], LIMITS).ok, false);
  assert.equal(dealBlock(acc, [acc, q({ version: 2 })], [], LIMITS).ok, false);
  assert.equal(dealBlock(acc, [acc], [{ id: "DL-1", quoteId: "QT-1", quoteVersion: 1, status: "Awaiting invoice" }], LIMITS).ok, false);
  assert.equal(dealBlock(acc, [acc], [{ id: "DL-1", quoteId: "QT-1", quoteVersion: 1, status: "Cancelled" }], LIMITS).ok, true);
  assert.equal(dealBlock(acc, [acc], [], LIMITS, "INC-HLX-SPR").ok, false);
  assert.equal(dealBlock({ ...acc, discount: 20_000, issuedBy: null }, [acc], [], LIMITS).ok, false);
});

test("accepted versions for a deal: latest only, none with a live deal", () => {
  const a1 = q({ status: "Accepted" });
  const b1 = q({ id: "QT-2", status: "Accepted" });
  const b2 = q({ id: "QT-2", version: 2, status: "Sent" });
  const c1 = q({ id: "QT-3", status: "Accepted" });
  const out = acceptedForDeal([a1, b1, b2, c1], [{ id: "DL-9", quoteId: "QT-3", quoteVersion: 1, status: "Invoiced" }]);
  assert.deepEqual(out.map((x) => x.id), ["QT-1"]);
});

test("local supersede mirrors the server: earlier live versions only", () => {
  const all = [q({ status: "Accepted" }), q({ version: 2, status: "Rejected" }), q({ id: "QT-9" })];
  assert.deepEqual(supersededLocally(all, "QT-1", 3).map((x) => [x.version, x.status]), [[1, "Superseded"]]);
});

test("application list: empty until an admin saves one (B01a); only active labels offered", () => {
  assert.deepEqual(DEFAULT_QUOTE_APPLICATIONS, []);
  assert.deepEqual(activeApplications(readApplications(undefined)), []); // → the field is hidden
  assert.deepEqual(readApplications(undefined), DEFAULT_QUOTE_APPLICATIONS);
  assert.deepEqual(activeApplications(readApplications([{ id: "a", label: "A", active: true }, { id: "b", label: "B", active: false }])), ["A"]);
  assert.deepEqual(readApplications([]), []);
});
