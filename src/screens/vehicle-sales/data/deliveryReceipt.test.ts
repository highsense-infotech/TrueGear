/// <reference types="node" />
// Delivery & Acceptance Receipt (doc 25, Phase A4). Run with:
//   node --test src/screens/vehicle-sales/data/deliveryReceipt.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIRM_EXTERIOR_MEANING, CONFIRM_INDIVIDUAL_WORDING, DA_SECTIONS, DEFAULT_DECLARATION, ELT_DA_ITEMS, NOT_STORED_MARK,
  EXTERIOR_YES_MEANS, declarationText, findEltMatch, isEltExteriorItem, mergeEltItems, receiptFields,
} from "./deliveryReceipt.ts";
import { TERMS_PREFILLS } from "./letterheadPrefill.ts";
import { CONFIRM_MARKER_RE } from "./letterhead.ts";

const vehicle = { make: "FAW", model: "Test Truck 8.140", year: 2026, vin: "TESTVIN0000000001", engineNo: "E-123" };
const sigFile = { documentId: "doc-1", label: "Customer signature" };

test("the ELT form: 20 items in 3 sections (In truck 5, Interior 9, Exterior 6), Yes / No, optional, unique ids", () => {
  const count = (s: string) => ELT_DA_ITEMS.filter((i) => i.category === s).length;
  assert.deepEqual(DA_SECTIONS.map(count), [5, 9, 6]);
  assert.equal(new Set(ELT_DA_ITEMS.map((i) => i.id)).size, 20);
  for (const i of ELT_DA_ITEMS) {
    assert.equal(i.field, "Yes / No");
    assert.equal(i.required, false, `${i.label}: adding the items must not block the handover checklist`);
    assert.equal(i.active, true);
  }
});

test("company buyer: company name and contact filled; responsible person, mileage, place left empty", () => {
  const f = receiptFields({
    customer: { name: "Test Haulage (Pty) Ltd", type: "Company", phone: "000 000 0000" },
    vehicle,
    checklist: {
      answers: { "elt-da-truck-1": "Yes", "elt-da-ext-2": "No", "ci110": "Yes" },
      files: { "sig-customer": sigFile },
      completedAt: "2026-12-18T09:30:00.000Z",
    },
  });
  assert.equal(f.buyer, "company");
  assert.equal(f.companyName, "Test Haulage (Pty) Ltd");
  assert.equal(f.responsiblePerson, "");
  assert.equal(f.contactNumber, "000 000 0000");
  assert.deepEqual([f.make, f.model, f.year, f.vin, f.engineNo], ["FAW", "Test Truck 8.140", "2026", "TESTVIN0000000001", "E-123"]);
  assert.equal(f.mileageAtDelivery, "");
  assert.equal(f.answers["elt-da-truck-1"], "YES");
  assert.equal(f.answers["elt-da-ext-2"], "NO"); // printed as answered, not read as pass / fail
  assert.equal(f.answers["elt-da-int-1"], "");
  assert.equal(Object.keys(f.answers).length, 20, "only the ELT items are printed");
  assert.equal(f.customerSignatureFile, sigFile);
  assert.equal(f.customerSignedNotStored, false);
  assert.deepEqual([f.signedAt, f.day, f.month, f.yearSuffix], ["", "18", "December", "26"]);
  assert.equal(f.representativeName, "");
});

test("individual buyer: the buyer is the responsible person; company name empty", () => {
  const f = receiptFields({ customer: { name: "Test Person", type: "Individual", phone: "000 111 2222" }, vehicle });
  assert.equal(f.buyer, "individual");
  assert.equal(f.companyName, "");
  assert.equal(f.responsiblePerson, "Test Person");
  assert.equal(f.contactNumber, "000 111 2222");
});

test("missing data: every field is an empty line; no signature, no date", () => {
  const f = receiptFields();
  assert.equal(f.buyer, "unknown");
  for (const k of ["companyName", "responsiblePerson", "contactNumber", "make", "model", "year", "vin", "engineNo", "mileageAtDelivery", "signedAt", "day", "month", "yearSuffix", "representativeName"] as const) {
    assert.equal(f[k], "", k);
  }
  assert.ok(Object.values(f.answers).every((a) => a === ""));
  assert.equal(f.customerSignatureFile, null);
  assert.equal(f.customerSignedNotStored, false);
});

test("signature: a template Signature item or the added customer signature; 'not stored' is recognised; no date without a signature", () => {
  const viaTemplate = receiptFields({ checklist: { files: { ci115: sigFile }, items: [{ id: "ci115", label: "Customer signature", field: "Signature" }] } });
  assert.equal(viaTemplate.customerSignatureFile, sigFile);
  const notStored = receiptFields({ checklist: { answers: { "sig-customer": NOT_STORED_MARK }, completedAt: "2026-12-18T09:30:00.000Z" } });
  assert.equal(notStored.customerSignatureFile, null);
  assert.equal(notStored.customerSignedNotStored, true);
  assert.equal(notStored.day, "18");
  const unsigned = receiptFields({ checklist: { completedAt: "2026-12-18T09:30:00.000Z" } });
  assert.deepEqual([unsigned.day, unsigned.month, unsigned.yearSuffix], ["", "", ""]);
});

test("merge into the saved Delivery checklist: append-only, ids kept, no duplicates, idempotent", () => {
  const saved = [
    { id: "ci110", category: "Walkthrough", label: "Features demonstrated", field: "Yes / No" as const, required: true, active: true },
    { id: "custom-1", category: "Mine", label: "  SEATS ", field: "Yes / No" as const, required: true, active: false }, // same label, other id
    { ...ELT_DA_ITEMS[0], required: true }, // already added earlier, admin made it required
  ];
  const first = mergeEltItems(saved);
  assert.deepEqual(first.next.slice(0, 3), saved, "saved items unchanged and first");
  assert.equal(first.next[2].required, true, "an admin's change to an added item is kept");
  assert.equal(first.added.length, 18, "20 minus the one with the same id and the one with the same label");
  assert.ok(!first.added.some((i) => i.id === "elt-da-int-1" || i.id === ELT_DA_ITEMS[0].id));
  assert.equal(new Set(first.next.map((i) => i.id)).size, first.next.length, "no duplicate ids");
  const second = mergeEltItems(first.next);
  assert.deepEqual(second.added, []);
  assert.equal(second.next, first.next, "running it twice changes nothing");
});

test("open questions print as highlighted [confirm …] text", () => {
  for (const t of [CONFIRM_INDIVIDUAL_WORDING, CONFIRM_EXTERIOR_MEANING]) {
    assert.match(t, /^\[confirm: .*\]$/);
    assert.ok(CONFIRM_MARKER_RE.test(t));
  }
  assert.match(CONFIRM_INDIVIDUAL_WORDING, /question 13/);
  assert.match(CONFIRM_EXTERIOR_MEANING, /question 14/);
});

test("declaration: the settings text, or ELT's wording while the setting is a placeholder; same wording as the prefill", () => {
  assert.equal(declarationText("[Delivery & Acceptance Receipt terms — ELT to supply]"), DEFAULT_DECLARATION);
  assert.equal(declarationText("  "), DEFAULT_DECLARATION);
  assert.equal(declarationText("Our own declaration"), "Our own declaration");
  assert.equal(TERMS_PREFILLS.find((t) => t.doc === "deliveryAcceptance")?.text(), DEFAULT_DECLARATION);
});

test("a hand-made item with an ELT item's name: answered at handover, printed on the ELT row", () => {
  const snapshot = [
    { id: "custom-spare", label: "  spare WHEEL ", field: "Yes / No" },
    { id: "sig-customer", label: "Customer signature", field: "Signature" },
  ];
  const f = receiptFields({ checklist: { answers: { "custom-spare": "No" }, items: snapshot } });
  assert.equal(f.answers["elt-da-truck-3"], "NO", "row 3 (Spare wheel) prints the custom item's answer");
  // Without the handover's own snapshot, the current checklist items are used.
  const live = receiptFields({ checklist: { answers: { "custom-spare": "Yes" } }, items: snapshot });
  assert.equal(live.answers["elt-da-truck-3"], "YES");
});

test("when two items match an ELT row, the ELT id wins", () => {
  const snapshot = [
    { id: "custom-spare", label: "Spare wheel", field: "Yes / No" },
    { id: "elt-da-truck-3", label: "Spare wheel", field: "Yes / No" },
  ];
  const f = receiptFields({ checklist: { answers: { "custom-spare": "No", "elt-da-truck-3": "Yes" }, items: snapshot } });
  assert.equal(f.answers["elt-da-truck-3"], "YES");
  assert.equal(findEltMatch(ELT_DA_ITEMS[2], snapshot)?.id, "elt-da-truck-3");
});

test("merge and receipt use the same matcher", () => {
  const saved = [{ id: "custom-spare", category: "Mine", label: "Spare wheel", field: "Yes / No" as const, required: false, active: true }];
  assert.ok(!mergeEltItems(saved).added.some((i) => i.label === "Spare wheel"), "merge: already there");
  assert.equal(findEltMatch(ELT_DA_ITEMS[2], saved)?.id, "custom-spare", "receipt: same item");
});

test("Exterior items (by ELT id or same name) are recognised; question 14 is still open", () => {
  assert.equal(EXTERIOR_YES_MEANS, null);
  assert.ok(isEltExteriorItem({ id: "elt-da-ext-2", label: "Dents" }));
  assert.ok(isEltExteriorItem({ id: "custom-dents", label: " DENTS" }));
  assert.ok(!isEltExteriorItem({ id: "elt-da-truck-3", label: "Spare wheel" }));
  assert.ok(!isEltExteriorItem({ id: "ci113", label: "Fitted accessories match deal" }));
});
