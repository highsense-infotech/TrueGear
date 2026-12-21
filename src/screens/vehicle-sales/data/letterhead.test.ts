/// <reference types="node" />
// Letterhead settings (doc 25, Phase A0). Run with Node's built-in test runner:
//   node --test src/screens/vehicle-sales/data/letterhead.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DOC_TYPES, LOGO_MAX_BYTES, MAX_LOGOS, addressLines, checkLogoFile, isPlaceholder, logosFor, placeholderFields,
  placeholderLetterhead, readLetterhead, readLogos, termsFor, validateLetterhead, type Letterhead, type Logo,
} from "./letterhead.ts";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

test("seed is placeholders only: every filled value is bracketed, not confirmed", () => {
  const l = placeholderLetterhead();
  const strings: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") strings.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    // "makes" (FAW, Tata) and phone "label"s are labels, not company data.
    else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => { if (k !== "makes" && k !== "label") walk(x); });
  };
  walk(l);
  for (const s of strings.filter((x) => x.trim())) assert.ok(isPlaceholder(s), `not a placeholder: ${s}`);
  assert.equal(l.confirmed, false);
  assert.deepEqual(l.makes, ["FAW", "Tata"]);
});

test("seed passes validation (placeholders are accepted)", () => {
  assert.deepEqual(validateLetterhead(placeholderLetterhead()), {});
});

test("every document type has terms with a general text", () => {
  const l = placeholderLetterhead();
  for (const d of DOC_TYPES) assert.ok(l.terms[d.key].general.length > 0, d.key);
});

test("readLetterhead: nothing stored → seed; wrong types fall back field by field", () => {
  assert.deepEqual(readLetterhead(undefined), placeholderLetterhead());
  assert.deepEqual(readLetterhead("junk"), placeholderLetterhead());
  const l = readLetterhead({ entityName: 42, vatNo: "4123456789", bank: { branchCode: 123 }, phones: "x", confirmed: "yes" });
  assert.equal(l.entityName, "[Registered company name]");
  assert.equal(l.vatNo, "4123456789");
  assert.equal(l.bank.branchCode, "[Branch code]");
  assert.deepEqual(l.phones, placeholderLetterhead().phones);
  assert.equal(l.confirmed, false);
});

test("readLetterhead keeps per-make terms and de-duplicates makes", () => {
  const l = readLetterhead({ makes: ["FAW", " faw ", "Tata", "", 7], terms: { otp: { general: "G", byMake: { FAW: "F", Bad: 3 } } } });
  assert.deepEqual(l.makes, ["FAW", "Tata"]);
  assert.equal(l.terms.otp.general, "G");
  assert.deepEqual(l.terms.otp.byMake, { FAW: "F" });
  assert.ok(l.terms.quote.general.startsWith("["), "missing doc types get the seed text");
});

test("validation: South African formats", () => {
  const l: Letterhead = {
    ...placeholderLetterhead(),
    registrationNo: "2013-1234", vatNo: "123", email: "not-an-email", fax: "abc",
    phones: [{ label: "Tel", number: "" }, { label: "Cell", number: "x1" }],
    bank: { ...placeholderLetterhead().bank, branchCode: "12345", accountNumber: "12-34" },
    paymentVerification: { contactName: "A", phone: "nope" },
  };
  const e = validateLetterhead(l);
  for (const k of ["registrationNo", "vatNo", "email", "fax", "phones.0.number", "phones.1.number", "bank.branchCode", "bank.accountNumber", "paymentVerification.phone"]) {
    assert.ok(e[k], `expected an error on ${k}`);
  }
  const ok = validateLetterhead({
    ...l, registrationNo: "2001/123456/07", vatNo: "4 123 456 789", email: "sales@example.co.za", fax: "011 000 0000",
    phones: [{ label: "Tel", number: "+27 11 000 0000" }], bank: { ...l.bank, branchCode: "000000", accountNumber: "0123 4567 89" },
    paymentVerification: { contactName: "A", phone: "(011) 000-0000" },
  });
  assert.deepEqual(ok, {});
});

test("validation: name required; cannot mark confirmed while placeholders remain", () => {
  assert.ok(validateLetterhead({ ...placeholderLetterhead(), entityName: "  " }).entityName);
  const e = validateLetterhead({ ...placeholderLetterhead(), confirmed: true });
  assert.match(e.confirmed ?? "", /placeholder/);
  assert.ok(placeholderFields(placeholderLetterhead()).includes("VAT no."));
});

test("termsFor: make text when set (case-insensitive), general otherwise", () => {
  const l = readLetterhead({ terms: { otp: { general: "General", byMake: { FAW: "FAW text", Tata: "  " } } } });
  assert.equal(termsFor(l, "otp", "faw"), "FAW text");
  assert.equal(termsFor(l, "otp", "Tata"), "General"); // blank make text falls back
  assert.equal(termsFor(l, "otp", "Isuzu"), "General");
  assert.equal(termsFor(l, "otp"), "General");
});

test("readLogos: only PNG / JPEG / WebP data URLs, at most MAX_LOGOS", () => {
  const good = { id: "a", name: "ELT", use: "company", makes: [], dataUrl: PNG };
  const stored = [good, { ...good, id: "svg", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" }, { ...good, id: "", dataUrl: PNG }, { ...good, id: "x", dataUrl: "javascript:alert(1)" }];
  assert.deepEqual(readLogos(stored).map((l) => l.id), ["a"]);
  assert.equal(readLogos(Array.from({ length: 9 }, (_, i) => ({ ...good, id: `l${i}` }))).length, MAX_LOGOS);
  assert.deepEqual(readLogos("junk"), []);
});

test("checkLogoFile: type, size and count", () => {
  assert.equal(checkLogoFile({ type: "image/png", size: 1000 }, 0), undefined);
  assert.match(checkLogoFile({ type: "image/svg+xml", size: 10 }, 0) ?? "", /PNG/);
  assert.match(checkLogoFile({ type: "image/png", size: LOGO_MAX_BYTES + 1 }, 0) ?? "", /KB/);
  assert.match(checkLogoFile({ type: "image/png", size: 10 }, MAX_LOGOS) ?? "", /At most/);
});

test("logosFor: first company logo; brand logos for the make or for all makes", () => {
  const logos: Logo[] = [
    { id: "1", name: "Group", use: "company", makes: [], dataUrl: PNG },
    { id: "2", name: "FAW", use: "brand", makes: ["FAW"], dataUrl: PNG },
    { id: "3", name: "Tata", use: "brand", makes: ["Tata"], dataUrl: PNG },
    { id: "4", name: "All", use: "brand", makes: [], dataUrl: PNG },
  ];
  const r = logosFor(logos, "faw");
  assert.equal(r.company?.id, "1");
  assert.deepEqual(r.brands.map((l) => l.id), ["2", "4"]);
  assert.deepEqual(logosFor(logos).brands.map((l) => l.id), ["4"]);
});

test("addressLines skips empty parts", () => {
  assert.deepEqual(addressLines({ line1: "1 Main Rd", line2: "", suburb: " ", city: "Town", postalCode: "0001" }), ["1 Main Rd", "Town 0001"]);
});

test("reading never cuts a saved value; overlong values are reported on Save instead", () => {
  const long = "x".repeat(500);
  const stored = { ...placeholderLetterhead(), fax: long, bank: { ...placeholderLetterhead().bank, accountName: long }, streetAddress: { ...placeholderLetterhead().streetAddress, postalCode: long } };
  const l = readLetterhead(JSON.parse(JSON.stringify(stored)));
  assert.equal(l.fax, long);
  assert.equal(l.bank.accountName, long);
  assert.equal(l.streetAddress.postalCode, long);
  const e = validateLetterhead(l);
  assert.match(e.fax ?? "", /At most 40 characters|valid phone/);
  assert.match(e["bank.accountName"] ?? "", /At most 150 characters \(now 500\)/);
  assert.match(e["streetAddress.postalCode"] ?? "", /At most 20 characters/);
});

test("readLetterhead keeps only well-formed confirmation notes for known fields", () => {
  const l = readLetterhead({
    toConfirm: {
      "bank.accountNumber": { kind: "single", sources: "Proforma", value: "1" },
      fax: { kind: "conflict", sources: "x", value: "", options: [{ label: "A", sources: "s", set: { fax: "A", "not.a.field": "z" } }, { label: "", sources: "", set: {} }] },
      "not.a.field": { kind: "single", sources: "", value: "" },
      vatNo: { kind: "other", value: "" },
    },
  });
  assert.deepEqual(Object.keys(l.toConfirm).sort(), ["bank.accountNumber", "fax"]);
  assert.deepEqual(l.toConfirm.fax.options, [{ label: "A", sources: "s", set: { fax: "A" } }]);
});
