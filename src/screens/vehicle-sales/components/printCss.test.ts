/// <reference types="node" />
// Shared print CSS rules (doc 25, Phase A1-layout). Run with:
//   node --test src/screens/vehicle-sales/components/printCss.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DOC_BODY_CLASS, DOC_CLASS, KEEP_CLASS, PAGE_BREAK_CLASS, PAGE_MARGIN, PRINT_DOCUMENT_CSS as css, PRINT_HOST_CLASS, SHEET_CLASS, WATERMARK_CLASS } from "./printCss.ts";

const printBlock = css.slice(css.indexOf("@media print"));

test("A4 page size and the shared margins are set once, in @page", () => {
  assert.equal((css.match(/@page/g) ?? []).length, 1);
  assert.match(printBlock, /@page\s*{[^}]*size:\s*A4;/);
  assert.ok(printBlock.includes(`margin: ${PAGE_MARGIN};`));
  // The on-screen sheet uses the same margins as padding.
  assert.ok(css.includes(`.${SHEET_CLASS} { position: relative; width: 210mm; max-width: 100%; padding: ${PAGE_MARGIN};`));
});

test("page X of Y in the bottom-right margin box", () => {
  assert.match(printBlock, /@bottom-right\s*{\s*content:\s*"Page " counter\(page\) " of " counter\(pages\)/);
});

test("header and footer repeat on every page", () => {
  assert.ok(css.includes(`.${DOC_CLASS} > thead { display: table-header-group; }`));
  assert.ok(css.includes(`.${DOC_CLASS} > tfoot { display: table-footer-group; }`));
  assert.ok(css.includes(`.${DOC_BODY_CLASS} table thead { display: table-header-group; }`));
});

test("table rows and keep-blocks never split; page breaks start a new page", () => {
  assert.ok(css.includes(`.${DOC_BODY_CLASS} table tr, .${KEEP_CLASS} { break-inside: avoid; page-break-inside: avoid; }`));
  assert.ok(css.includes(`.${PAGE_BREAK_CLASS} { break-before: page; page-break-before: always; }`));
  // The outer document row must NOT be kept together, or long documents could not break at all.
  assert.ok(!css.includes(`.${DOC_CLASS} tr {`));
});

test("only the print host prints, in normal flow, with highlight colours kept", () => {
  assert.ok(css.includes(`.${PRINT_HOST_CLASS} { display: none; }`));
  assert.ok(printBlock.includes(`body > *:not(.${PRINT_HOST_CLASS}) { display: none !important; }`));
  assert.ok(printBlock.includes(`.${PRINT_HOST_CLASS} { display: block !important; }`));
  assert.ok(printBlock.includes("print-color-adjust: exact"));
  // The document itself is never absolutely positioned (that would clip multi-page documents);
  // the only absolute rule is the on-screen watermark, which is fixed in print.
  const absolute = css.split("\n").filter((l) => /position:\s*absolute/.test(l));
  assert.deepEqual(absolute.map((l) => l.trim().split(" ")[0]), [`.${WATERMARK_CLASS}`]);
});

test("watermark: diagonal, not clickable, fixed in print so it repeats on every page", () => {
  assert.match(css, new RegExp(`\\.${WATERMARK_CLASS} > span \\{ transform: rotate\\(-35deg\\)`));
  assert.ok(css.includes("pointer-events: none"));
  assert.ok(printBlock.includes(`.${PRINT_HOST_CLASS} .${WATERMARK_CLASS} { position: fixed; }`));
});
