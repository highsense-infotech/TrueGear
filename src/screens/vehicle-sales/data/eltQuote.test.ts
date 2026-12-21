/// <reference types="node" />
// ELT quotation layout (doc 25, A1 content). Run with:
//   node --test src/screens/vehicle-sales/data/eltQuote.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { noteStyle, splitQuoteTerms, termsBlocks } from "./eltQuote.ts";
import { TERMS_PREFILLS } from "./letterheadPrefill.ts";

const quoteTerms = TERMS_PREFILLS.find((t) => t.doc === "quote")!.text();

test("the prefilled quote terms split as on the sample: 3 notes, 1 footnote, the information page", () => {
  const p = splitQuoteTerms(quoteTerms);
  assert.equal(p.notes.length, 3);
  assert.match(p.notes[0], /^For financial options/);
  assert.match(p.notes[1], /license fees/);
  assert.equal(p.footnotes.length, 1);
  assert.match(p.footnotes[0], /^\* The above quotation is valid/);
  assert.match(p.page2, /^With reference to most recent enquiry/);
  assert.match(p.page2, /Conclusion\nIn conclusion/);
});

test("page 2 blocks: lead-ins, bullets, the five headings, paragraphs", () => {
  const b = termsBlocks(splitQuoteTerms(quoteTerms).page2);
  assert.deepEqual(b.filter((x) => x.kind === "heading").map((x) => x.text), ["Terms of Payment", "Warranty", "Delivery", "Service and Parts Availability", "Conclusion"]);
  assert.deepEqual(b.filter((x) => x.kind === "lead").map((x) => x.text.slice(0, 20)), ["With reference to mo", "Important informatio"]);
  assert.equal(b.filter((x) => x.kind === "bullet").length, 6);
  assert.equal(b.find((x) => x.kind === "bullet")!.text, "New commercial vehicles");
  // a long line without a full stop stays a paragraph
  assert.equal(b.find((x) => x.text.startsWith("Our major spare parts"))!.kind, "para");
});

test("text without a blank line is all page 2; placeholders stay paragraphs; empty text gives nothing", () => {
  assert.deepEqual(splitQuoteTerms("[Quotation terms — ELT to supply]"), { notes: [], footnotes: [], page2: "[Quotation terms — ELT to supply]" });
  assert.equal(termsBlocks("[Quotation terms — ELT to supply]")[0].kind, "para");
  assert.deepEqual(splitQuoteTerms(""), { notes: [], footnotes: [], page2: "" });
  assert.deepEqual(termsBlocks(""), []);
});

test("note styles as on the sample: first plain, then bold; the licence-fee note red", () => {
  const p = splitQuoteTerms(quoteTerms);
  assert.deepEqual(p.notes.map(noteStyle), [{ bold: false, red: false }, { bold: true, red: true }, { bold: true, red: false }]);
});
