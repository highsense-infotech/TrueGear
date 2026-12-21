/// <reference types="node" />
// Juristic Finance Application and UBO Declaration (doc 25, Phase A6). Run with:
//   node --test src/screens/vehicle-sales/data/juristicForms.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ENTITY_TYPES, RELATED_PARTY_ROWS, UBO_ROWS, UBO_WORDING, directorsLineText, entityTypeBox, isJuristicCustomer, juristicFields, uboFields,
} from "./juristicForms.ts";
import { placeholderFields, placeholderLetterhead, readLetterhead, validateLetterhead } from "./letterhead.ts";
import { planPrefill } from "./letterheadPrefill.ts";
import { findPersonalData } from "./personalDataCheck.ts";

const company = { name: "Test Haulage (Pty) Ltd", type: "Company", phone: "000 000 0000", email: "fleet@example.invalid", regNumber: "2020/000000/07" };
const person = { name: "Test Person", type: "Individual", phone: "000 111 2222", email: "p@example.invalid", regNumber: "x" };

test("company customer: name, reg no., tel and e-mail filled; VAT no. and physical address blank", () => {
  const f = juristicFields(company);
  assert.deepEqual(f, {
    applicantName: "Test Haulage (Pty) Ltd", regNo: "2020/000000/07", entityType: null, vatNo: "", physicalAddress: "",
    tel: "000 000 0000", email: "fleet@example.invalid",
  });
  assert.deepEqual(uboFields(company), { businessName: "Test Haulage (Pty) Ltd", registrationNumber: "2020/000000/07" });
});

test("missing data: everything blank", () => {
  assert.deepEqual(juristicFields(null), { applicantName: "", regNo: "", entityType: null, vatNo: "", physicalAddress: "", tel: "", email: "" });
  assert.deepEqual(juristicFields({ ...company, regNumber: undefined, phone: "", email: "" }).regNo, "");
  assert.deepEqual(uboFields(undefined), { businessName: "", registrationNumber: "" });
});

test("individual buyer: the forms are not offered and nothing of theirs is pre-filled", () => {
  assert.equal(isJuristicCustomer(person), false);
  assert.equal(isJuristicCustomer(undefined), false);
  assert.equal(isJuristicCustomer(company), true);
  assert.deepEqual(juristicFields(person), juristicFields(null));
  assert.deepEqual(uboFields(person), uboFields(null));
});

test("entity-type boxes stay empty unless the record states the type", () => {
  assert.equal(entityTypeBox(company), null, "'Company' is not an explicit entity type");
  assert.equal(entityTypeBox({ entityType: "" }), null);
  assert.equal(entityTypeBox({ entityType: "Company" }), null);
  assert.equal(entityTypeBox({ entityType: 3 }), null);
  assert.equal(entityTypeBox({ entityType: "CC" }), "CC");
  assert.equal(entityTypeBox({ entityType: " pty  ltd " }), "PTY (LTD)");
  assert.equal(entityTypeBox({ entityType: "Trust" }), "TRUST");
  assert.equal(juristicFields({ ...company, entityType: "cc" }).entityType, "CC");
  assert.deepEqual([...ENTITY_TYPES], ["CC", "PTY (LTD)", "TRUST", "IND.", "OTHER"]);
});

test("UBO tables print the same number of empty rows as the sample", () => {
  assert.equal(RELATED_PARTY_ROWS, 4);
  assert.equal(UBO_ROWS, 4);
  assert.equal(UBO_WORDING.relatedHeaders.length, 5);
  assert.deepEqual([...UBO_WORDING.uboHeaders], ["Name and Surname", "Identification Number", "Address"]);
});

test("directors line: empty by default, printed only when set, never prefilled, never blocks confirmation", () => {
  const seed = placeholderLetterhead();
  assert.equal(seed.directorsLine, "");
  assert.equal(directorsLineText(seed), null);
  assert.equal(directorsLineText({ directorsLine: "   " }), null);
  assert.equal(directorsLineText({ directorsLine: " Directors: A. Test, B. Test " }), "Directors: A. Test, B. Test");
  assert.equal(planPrefill(seed).next.directorsLine, "", "the prefill never sets it");
  assert.ok(!placeholderFields(seed).includes("Directors line (letterhead footer)"));
  assert.equal(readLetterhead({ ...seed, directorsLine: "Directors: X" }).directorsLine, "Directors: X");
  assert.ok(validateLetterhead({ ...seed, directorsLine: "x".repeat(201) }).directorsLine);
});

test("no personal names or ID numbers in the A6 code or wording", () => {
  const files = ["./juristicForms.ts", "../modules/JuristicForms.tsx"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8"));
  const wording = Object.values(UBO_WORDING).flatMap((v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v : Object.values(v)));
  assert.equal(findPersonalData([...files, ...wording]), null);
});
