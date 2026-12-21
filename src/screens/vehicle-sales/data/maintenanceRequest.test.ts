/// <reference types="node" />
// FAW Maintenance Contract Quotation Request (doc 25, Phase A5). Run with:
//   node --test src/screens/vehicle-sales/data/maintenanceRequest.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_FOOTER_NOTES, contractTypeFromPlan, footerNotes, isFawMake, requestFields } from "./maintenanceRequest.ts";
import { TERMS_PREFILLS, allPrefillStrings, planPrefill } from "./letterheadPrefill.ts";
import { displayValue, isPlaceholder, placeholderFields, placeholderLetterhead, readLetterhead, validateLetterhead } from "./letterhead.ts";

const today = new Date(2026, 11, 18);

test("FAW company buyer: company name, area, contact, email, reg no.; address, postal code, VAT no. empty", () => {
  const f = requestFields({
    customer: { name: "Test Haulage (Pty) Ltd", type: "Company", phone: "000 000 0000", email: "fleet@example.invalid", city: "Testville", regNumber: "2020/000000/07" },
    vehicleModel: "Test Truck 28.500FT", planName: "Maintenance contract 48 months", repName: "Test Rep", today,
  });
  assert.equal(f.companyName, "Test Haulage (Pty) Ltd");
  assert.equal(f.clientName, "", "the company's contact person is not captured");
  assert.deepEqual([f.address, f.postalCode, f.coVatNo], ["", "", ""]);
  assert.equal(f.area, "Testville");
  assert.equal(f.contactNumber, "000 000 0000");
  assert.equal(f.email, "fleet@example.invalid");
  assert.equal(f.coRegNo, "2020/000000/07");
  assert.equal(f.vehicleModel, "Test Truck 28.500FT");
  assert.equal(f.dealerContactPerson, "Test Rep");
  assert.equal(f.date, "18/12/2026");
  assert.equal(f.contractType, "maintenance");
});

test("individual buyer: client name is the buyer; company name and reg no. empty", () => {
  const f = requestFields({ customer: { name: "Test Person", type: "Individual", phone: "000 111 2222", email: "", city: "Town", regNumber: "should-not-print" }, today });
  assert.equal(f.companyName, "");
  assert.equal(f.clientName, "Test Person");
  assert.equal(f.coRegNo, "");
  assert.equal(f.area, "Town");
});

test("missing data: every field is an empty line, no contract type ticked", () => {
  const f = requestFields();
  for (const [k, v] of Object.entries(f)) if (typeof v === "string") assert.equal(v, "", k);
  assert.equal(f.contractType, null);
  assert.equal(f.gcmUtilisation, null, "no GCM box ticked");
  assert.deepEqual(f.operationProfile, [], "no profile box ticked");
});

test("contract type is ticked only when the plan name clearly says so", () => {
  assert.equal(contractTypeFromPlan("FAW Service Contract"), "service");
  assert.equal(contractTypeFromPlan("maintenance contract – 48m / 20 000 km"), "maintenance");
  assert.equal(contractTypeFromPlan("Maintenance plan 48m"), null, "a 'plan' is not clearly a contract");
  assert.equal(contractTypeFromPlan("Service and maintenance contract"), null, "names both kinds → not clear");
  assert.equal(contractTypeFromPlan("Service contract and maintenance contract"), null, "both → neither");
  assert.equal(contractTypeFromPlan(""), null);
  assert.equal(contractTypeFromPlan(undefined), null);
});

test("the request is offered only for FAW vehicles", () => {
  assert.ok(isFawMake("FAW"));
  assert.ok(isFawMake(" faw "));
  for (const m of ["Tata", "Toyota", "", undefined, null, "FAW Trucks"]) assert.ok(!isFawMake(m), String(m));
});

test("the 'Please e-mail … to' address comes only from the setting: placeholder, highlighted, never prefilled", () => {
  const seed = placeholderLetterhead();
  assert.ok(isPlaceholder(seed.fawMaintenanceRequestEmail));
  assert.ok(displayValue(seed, "fawMaintenanceRequestEmail").flagged);
  assert.ok(placeholderFields(seed).includes("FAW maintenance quotation request: send to"));
  const prefilled = planPrefill(seed).next;
  assert.equal(prefilled.fawMaintenanceRequestEmail, seed.fawMaintenanceRequestEmail, "the prefill never sets it");
  assert.ok(!allPrefillStrings().some((s) => s.includes("@")), "no e-mail address in the prefill data");
  const src = readFileSync(new URL("./maintenanceRequest.ts", import.meta.url), "utf8");
  assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(src), "no e-mail address in the form's code");
  const set = readLetterhead({ ...seed, fawMaintenanceRequestEmail: "requests@example.invalid" });
  assert.deepEqual([displayValue(set, "fawMaintenanceRequestEmail").text, displayValue(set, "fawMaintenanceRequestEmail").flagged], ["requests@example.invalid", false]);
  assert.ok(validateLetterhead({ ...seed, fawMaintenanceRequestEmail: "not an email" }).fawMaintenanceRequestEmail);
});

test("footer notes: FAW's wording while the setting is a placeholder; same text as the prefill", () => {
  assert.equal(footerNotes("[Maintenance Contract Quotation Request terms — ELT to supply]"), DEFAULT_FOOTER_NOTES);
  assert.equal(footerNotes("Own notes"), "Own notes");
  assert.equal(TERMS_PREFILLS.find((t) => t.doc === "maintenanceRequest")?.text(), DEFAULT_FOOTER_NOTES);
});
