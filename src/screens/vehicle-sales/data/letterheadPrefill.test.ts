/// <reference types="node" />
// "Prefill from ELT sample formats" (doc 25). Run with Node's built-in test runner:
//   node --test src/screens/vehicle-sales/data/letterheadPrefill.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { findPersonalData } from "./personalDataCheck.ts";
import { FIELD_PREFILLS, TERMS_PREFILLS, allPrefillStrings, planPrefill } from "./letterheadPrefill.ts";
import { CONFIRM_MARKER_RE, activeNotes, applyConfirmOption, displayValue, fillTermsTokens, markChecked, placeholderFields, placeholderLetterhead, pruneNotes, readLetterhead, validateLetterhead } from "./letterhead.ts";

const seed = placeholderLetterhead();

test("from the placeholder seed: every prefill field and terms text is filled", () => {
  const plan = planPrefill(seed);
  // Every field whose seed value differs (the seed's postal suburb is already empty).
  const differs = FIELD_PREFILLS.filter((f) => f.path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], seed) !== f.value);
  assert.deepEqual(plan.fields.map((f) => f.path), differs.map((f) => f.path));
  assert.ok(differs.length >= FIELD_PREFILLS.length - 1);
  assert.deepEqual(plan.terms.map((t) => t.doc), TERMS_PREFILLS.map((t) => t.doc));
  assert.deepEqual(plan.kept, []);
  assert.equal(plan.next.registrationNo, "2013/088895/07");
  assert.equal(plan.next.vatNo, "4300267491");
  assert.equal(plan.next.phones[0].number, "011 683 3364");
  assert.equal(plan.next.postalAddress.city, ""); // set by the postal address option
  assert.equal(plan.next.entityName, ""); // conflict: left empty, options in the note
  assert.equal(plan.next.bank.accountNumber, "061378844"); // single-source: clean value + note
  assert.deepEqual(validateLetterhead(plan.next), {}, "the filled form must pass the format checks");
});

test("a typed value is never overwritten; a cleared field stays cleared", () => {
  const typed = readLetterhead({ ...seed, vatNo: "4111111111", fax: "", bank: { ...seed.bank, accountNumber: "123456789" }, terms: { ...seed.terms, otp: { general: "Our own text", byMake: {} } } });
  const plan = planPrefill(typed);
  assert.equal(plan.next.vatNo, "4111111111");
  assert.equal(plan.next.fax, "");
  assert.equal(plan.next.bank.accountNumber, "123456789");
  assert.equal(plan.next.terms.otp.general, "Our own text");
  const keptLabels = plan.kept.map((k) => k.label);
  for (const l of ["VAT no.", "Fax", "Account no."]) assert.ok(keptLabels.includes(l), `${l} should be listed as kept`);
  assert.ok(!plan.fields.some((f) => ["vatNo", "fax", "bank.accountNumber"].includes(f.path)));
  assert.ok(!plan.terms.some((t) => t.doc === "otp"));
});

test("a removed phone row is not re-created", () => {
  const plan = planPrefill({ ...seed, phones: [] });
  assert.deepEqual(plan.next.phones, []);
  assert.ok(plan.kept.some((k) => k.label === "Phone 1 (Tel)"));
});

test("running it twice changes nothing", () => {
  const once = planPrefill(seed).next;
  const twice = planPrefill(once);
  assert.deepEqual(twice.fields, []);
  assert.deepEqual(twice.terms, []);
  assert.deepEqual(twice.next, once);
});

test("single-source and conflicting values carry a note, stay highlighted, and keep Confirmed by ELT blocked", () => {
  const next = planPrefill(seed).next;
  const notes = activeNotes(next);
  for (const f of FIELD_PREFILLS) {
    const flagged = f.kind === "single" || f.kind === "conflict";
    assert.equal(!!notes[f.path], flagged, `${f.path}: note ${flagged ? "expected" : "not expected"}`);
    if (flagged) assert.equal(displayValue(next, f.path).flagged, true, `${f.path} must print highlighted`);
  }
  for (const path of ["bank.accountName", "bank.bankName", "bank.accountType", "bank.accountNumber"]) {
    assert.equal(notes[path]?.kind, "single", `${path} is on the Proforma only`);
    assert.equal(notes[path]?.sources, "Proforma");
  }
  assert.equal(notes.fspNo?.sources, "OTP");
  for (const f of FIELD_PREFILLS.filter((x) => x.kind === "conflict")) {
    assert.ok((f.options?.length ?? 0) >= 2);
    const shown = displayValue(next, f.path).text;
    for (const o of f.options!) assert.ok(shown.includes(o.label), `${f.label} prints option ${o.label}`);
  }
  assert.match(displayValue(next, "streetAddress.postalCode").text, /^\[confirm: 2091 \/ 2190\]$/);
  const pending = placeholderFields(next);
  for (const l of ["Company name", "FSP no.", "Fax", "Street address postal code", "Postal address", "Bank account name", "Bank", "Account type", "Account no.", "Branch code", "Payment verification contact", "Quotation terms"]) {
    assert.ok(pending.includes(l), `${l} must keep Confirmed by ELT blocked`);
  }
  assert.ok(validateLetterhead({ ...next, confirmed: true }).confirmed);
});

test("picking an option, typing a value or 'Mark as checked' clears the note", () => {
  const next = planPrefill(seed).next;
  const postal = next.toConfirm["postalAddress.line1"].options![0];
  const picked = applyConfirmOption(next, "postalAddress.line1", postal);
  assert.equal(picked.postalAddress.line1, "PO Box 82215");
  assert.equal(picked.postalAddress.suburb, "Southdale");
  assert.equal(picked.postalAddress.postalCode, "2135");
  assert.ok(!activeNotes(picked)["postalAddress.line1"]);
  const typed = { ...next, fax: "011 000 0000" };
  assert.ok(!activeNotes(typed).fax, "a typed value ends the note");
  assert.ok(!pruneNotes(typed).toConfirm.fax, "and Save drops it");
  const checked = markChecked(next, "bank.accountNumber");
  assert.equal(checked.bank.accountNumber, "061378844");
  assert.ok(!placeholderFields(checked).includes("Account no."));
});

test("values are clean, so format checks apply to them", () => {
  const next = planPrefill(seed).next;
  assert.deepEqual(validateLetterhead(next), {});
  const wrongNumber = { ...next, bank: { ...next.bank, accountNumber: "06137x844" } };
  assert.ok(validateLetterhead(wrongNumber)["bank.accountNumber"]);
});

test("branch code and the payment-verification contact stay placeholders", () => {
  const next = planPrefill(seed).next;
  assert.equal(next.bank.branchCode, seed.bank.branchCode);
  assert.equal(next.bank.branchName, seed.bank.branchName);
  assert.deepEqual(next.paymentVerification, seed.paymentVerification);
});

test("terms: verbatim samples, OTP numbering as printed, quote contradictions marked", () => {
  const next = planPrefill(seed).next;
  const otp = next.terms.otp.general;
  const clauses = otp.split("\n").map((l) => l.match(/^(\d+)\.(?!\d)/)?.[1]).filter(Boolean);
  assert.deepEqual(clauses, ["1", "2", "3", "4", "5", "6", "7", "8", "7", "8", ...Array.from({ length: 22 }, (_, i) => String(i + 9))]);
  assert.match(otp, /FAW Vehicles are assembled in Koega Plant/);
  assert.match(otp, /Tata Vehicle are driven by road from Rosslyn Plant/);
  assert.deepEqual(next.terms.otp.byMake, {}, "FAW and Tata clauses stay in the general text");
  const quote = next.terms.quote.general;
  assert.match(quote, /Price quoted does not include license fees\. \[confirm[^\]]*\]/);
  assert.match(quote, /Quotation only valid for 15 days\. \[confirm[^\]]*\]/);
  assert.ok(CONFIRM_MARKER_RE.test(quote));
  assert.match(quote, /This warranty commences form the original date of delivery\./, "sample spelling kept");
  assert.match(next.terms.deliveryAcceptance.general, /^By signing this acceptance form/);
});

test("proforma fraud warning uses the payment-verification fields, not a name", () => {
  const text = planPrefill(seed).next.terms.proforma.general;
  assert.match(text, /contact \{\{paymentVerification\.contactName\}\} on \{\{paymentVerification\.phone\}\} to confirm banking details/);
  const filled = fillTermsTokens(text, { ...seed, paymentVerification: { contactName: "Accounts Desk", phone: "011 000 0000" } });
  assert.match(filled, /contact Accounts Desk on 011 000 0000 to confirm/);
  assert.ok(!/\{\{/.test(filled));
});

test("the prefill data contains no customer or staff names, ID numbers or client account numbers", () => {
  const strings = allPrefillStrings();
  assert.ok(strings.length > 20);
  assert.equal(findPersonalData(strings), null);
});

// ── Save → reload round trip (defect found in review, 18 Dec 2026) ──────────
// The settings value goes to the server as JSON and comes back through
// readLetterhead(). Nothing may be cut short on the way, and everything still
// to confirm must still be flagged after the reload.
const roundTrip = <T,>(v: T) => JSON.parse(JSON.stringify(v)) as unknown;
const at = (o: unknown, path: string) => path.split(".").reduce<unknown>((x, k) => (x as Record<string, unknown>)?.[k], o);

test("round trip: prefilled values come back unchanged, with the same items still to confirm", () => {
  const next = planPrefill(seed).next;
  const reloaded = readLetterhead(roundTrip(next));
  for (const f of FIELD_PREFILLS) assert.equal(at(reloaded, f.path), at(next, f.path), `${f.path} changed on reload`);
  assert.deepEqual(placeholderFields(reloaded), placeholderFields(next));
  assert.equal(placeholderFields(reloaded).length, placeholderFields(next).length);
  assert.deepEqual(reloaded, next);
  for (const f of FIELD_PREFILLS) {
    assert.equal(displayValue(reloaded, f.path).flagged, displayValue(next, f.path).flagged, `${f.path}: flag lost on reload`);
    if (f.kind === "single" || f.kind === "conflict") assert.ok(displayValue(reloaded, f.path).flagged, `${f.path} must still be flagged after reload`);
  }
  assert.ok(validateLetterhead({ ...reloaded, confirmed: true }).confirmed, "Confirmed by ELT stays blocked after reload");
});

test("round trip: every terms text survives unchanged (incl. the OTP conditions)", () => {
  const next = planPrefill(seed).next;
  const reloaded = readLetterhead(roundTrip(next));
  for (const t of TERMS_PREFILLS) assert.equal(reloaded.terms[t.doc].general, t.text(), `${t.doc} terms changed on reload`);
  assert.ok(reloaded.terms.otp.general.length > 5_000);
});
