/// <reference types="node" />
// Finance outcome details (doc 25, Phase B3). Run with:
//   node --test src/screens/vehicle-sales/data/financeDetails.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DECLINE_REASONS, DEFAULT_FINANCE_CONDITIONS, DEFAULT_VALIDITY_DAYS, LIMITS, addListItem, amountWarnings, defaultExpiry,
  emptyDetailsForm, expiryStatus, missingDefaults, parseAmount, parseDetailsForm, readFinanceList,
} from "./financeDetails.ts";

const TODAY = "2026-12-18";

test("default lists: the WesBank wording, no names / e-mails, ids unique and within the server limits", () => {
  assert.equal(DEFAULT_FINANCE_CONDITIONS.length, 9);
  assert.deepEqual(DEFAULT_DECLINE_REASONS.map((r) => r.label), ["Affordability not established", "Turnover does not support the amount requested"]);
  for (const list of [DEFAULT_FINANCE_CONDITIONS, DEFAULT_DECLINE_REASONS]) {
    assert.equal(new Set(list.map((i) => i.id)).size, list.length);
    for (const i of list) {
      assert.ok(i.id.length <= LIMITS.conditionId && i.label.length <= LIMITS.reason, i.id);
      assert.doesNotMatch(i.label, /@|\b(mr|mrs|ms)\b/i);
    }
  }
});

test("expiry default: decision date + 7 days, across month and year ends", () => {
  assert.equal(DEFAULT_VALIDITY_DAYS, 7);
  assert.equal(defaultExpiry("2026-12-28"), "2027-01-04");
  assert.equal(defaultExpiry("2028-02-25"), "2028-03-03");
  assert.equal(defaultExpiry(""), "");
});

test("expiry badge: valid / expires in N days / today / expired / none", () => {
  assert.deepEqual(expiryStatus("2026-12-25", TODAY), { tone: "green", label: "Valid · expires in 7 days", days: 7 });
  assert.deepEqual(expiryStatus("2026-12-21", TODAY), { tone: "amber", label: "Expires in 3 days", days: 3 });
  assert.equal(expiryStatus("2026-12-19", TODAY).label, "Expires in 1 day");
  assert.deepEqual(expiryStatus(TODAY, TODAY), { tone: "amber", label: "Expires today", days: 0 });
  assert.deepEqual(expiryStatus("2026-12-17", TODAY), { tone: "red", label: "Expired 1 day ago", days: -1 });
  assert.equal(expiryStatus("2026-12-01", TODAY).label, "Expired 17 days ago");
  assert.equal(expiryStatus(null, TODAY).tone, "gray");
  assert.equal(expiryStatus("2026-02-30", TODAY).tone, "gray");
});

test("amounts: bank formats parse; junk is an error", () => {
  assert.equal(parseAmount("R 468 357.05"), 468357.05);
  assert.equal(parseAmount("468357,05"), 468357.05);
  assert.equal(parseAmount("  "), null);
  assert.ok(Number.isNaN(parseAmount("12.345")));
  assert.ok(Number.isNaN(parseAmount("-5")));
  assert.ok(Number.isNaN(parseAmount("1e5")));
});

test("warnings: the WesBank sample's amount due ≠ total − deposit is a warning, never an error", () => {
  const amounts = { cost: 450000, extras: 0, dealerVaps: 0, subtotal: 450000, vat: 67500, total: 513680, depositOrTradeIn: 50000, amountFinanced: 468357.05 };
  const w = amountWarnings(amounts, 513680);
  assert.equal(w.length, 2); // total ≠ subtotal + VAT, financed ≠ total − deposit
  assert.match(w[0], /not subtotal \+ VAT/);
  assert.match(w[1], /468357\.05 is not total − deposit \/ trade-in \(463680\.00\)/);
  // …and the same figures still parse into a payload (recording is never refused)
  const form = emptyDetailsForm(TODAY, DEFAULT_FINANCE_CONDITIONS);
  for (const [k, v] of Object.entries(amounts)) form.amounts[k as keyof typeof form.amounts] = String(v);
  const r = parseDetailsForm(form, "Approved", DEFAULT_FINANCE_CONDITIONS);
  assert.deepEqual(r.errors, {});
  assert.deepEqual(r.value!.amounts, amounts);
});

test("warnings: consistent figures → none; deal total differs → one; partial figures → nothing to compare", () => {
  const ok = { cost: 100, extras: 10, dealerVaps: 5, subtotal: 115, vat: 17.25, total: 132.25, depositOrTradeIn: 32.25, amountFinanced: 100 };
  assert.deepEqual(amountWarnings(ok, 132.25), []);
  assert.deepEqual(amountWarnings(ok, null), []);
  assert.match(amountWarnings(ok, 140)[0], /differs from the deal's total/);
  assert.deepEqual(amountWarnings({ total: 5 }, null), []);
  assert.deepEqual(amountWarnings(null, 100), []);
});

test("form → payload: approval keeps included conditions with ticks; empty expiry is left to the server default", () => {
  const form = emptyDetailsForm(TODAY, DEFAULT_FINANCE_CONDITIONS);
  form.financeHouse = " WesBank ";
  form.conditions["fica-kyc"].done = true;
  form.conditions["proof-of-unencumbrance"].included = false;
  const { value, errors } = parseDetailsForm(form, "Approved", DEFAULT_FINANCE_CONDITIONS);
  assert.deepEqual(errors, {});
  assert.equal(value!.financeHouse, "WesBank");
  assert.equal(value!.decisionDate, TODAY);
  assert.equal(value!.expiryDate, undefined);
  assert.equal(value!.conditions!.length, 8);
  assert.equal(value!.conditions!.find((c) => c.id === "fica-kyc")!.done, true);
  assert.equal(value!.declineReasons, undefined);
});

test("form → payload: decline sends reasons + note only; no expiry or conditions", () => {
  const form = emptyDetailsForm(TODAY, DEFAULT_FINANCE_CONDITIONS);
  form.expiryDate = "2026-12-30";
  form.declineReasons = ["Affordability not established", " "];
  form.declineNote = "Resubmit with statements";
  const { value } = parseDetailsForm(form, "Declined", DEFAULT_FINANCE_CONDITIONS);
  assert.deepEqual(value, { decisionDate: TODAY, declineReasons: ["Affordability not established"], declineNote: "Resubmit with statements" });
});

test("form errors: bad amount, bad date, expiry before decision → nothing sent", () => {
  const form = emptyDetailsForm(TODAY, []);
  form.amounts.total = "abc";
  form.expiryDate = "2026-12-01";
  let r = parseDetailsForm(form, "Approved", []);
  assert.equal(r.value, null);
  assert.deepEqual(Object.keys(r.errors).sort(), ["amounts.total", "expiryDate"]);
  form.amounts.total = "";
  form.expiryDate = "";
  form.decisionDate = "2026-02-30";
  r = parseDetailsForm(form, "Approved", []);
  assert.deepEqual(Object.keys(r.errors), ["decisionDate"]);
});

test("settings lists: stored value read defensively; add refuses blanks / duplicates; defaults restorable", () => {
  assert.deepEqual(readFinanceList(undefined, DEFAULT_DECLINE_REASONS), DEFAULT_DECLINE_REASONS);
  assert.deepEqual(readFinanceList([{ id: "a", label: " A " }, { id: "a", label: "dup" }, { id: "", label: "x" }, null, { id: "b", label: "B", active: false }], []),
    [{ id: "a", label: "A", active: true }, { id: "b", label: "B", active: false }]);
  const r = addListItem(DEFAULT_DECLINE_REASONS, "  Insufficient   bank statements ", 200);
  assert.ok("next" in r);
  assert.deepEqual(r.next.at(-1), { id: "insufficient-bank-statements", label: "Insufficient bank statements", active: true });
  assert.deepEqual(addListItem(DEFAULT_DECLINE_REASONS, "affordability NOT established", 200), { error: "Already on the list" });
  assert.deepEqual(addListItem([], " ", 200), { error: "Enter the wording" });
  const clash = addListItem([{ id: "turnover", label: "Other wording", active: true }], "Turnover", 200);
  assert.ok("next" in clash && clash.next[1].id === "turnover-2");
  assert.deepEqual(missingDefaults(DEFAULT_DECLINE_REASONS.slice(1), DEFAULT_DECLINE_REASONS).map((d) => d.id), ["affordability"]);
});
