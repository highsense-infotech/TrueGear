// Shared print CSS for the ELT sales documents (doc 25, Phase A1-layout).
// The ONLY place that sets the paper size, margins and page-break rules —
// documents add no print CSS of their own. Used by components/PrintDocument.tsx.
//
// How printing works:
// * PrintDocument renders the document on screen as an A4 sheet AND a second
//   copy in a host element appended to <body> (PRINT_HOST_CLASS). When
//   printing, everything in <body> except that host is hidden, so the
//   document prints in normal page flow — it is not clipped by the app's
//   scroll containers and can run over several pages.
// * The document is one outer table: its <thead> (letterhead + title) and
//   <tfoot> (reference line) repeat on every printed page.
// * Rows of tables inside the document, and blocks marked KEEP_CLASS, are
//   never split across pages; inner table headers repeat too.
// * "Page X of Y" uses @page margin boxes (Chrome / Edge 131+). Browsers
//   without them print no page number; nothing else changes.

export const PAGE_SIZE = "A4";
/** top, right, bottom, left — the bottom leaves room for "Page X of Y". */
export const PAGE_MARGIN = "12mm 12mm 16mm 12mm";
/** The on-screen sheet mimics the printed page: A4 width, the same margins as padding. */
export const SHEET_WIDTH = "210mm";

export const PRINT_HOST_CLASS = "vs-print-host";
export const DOC_CLASS = "vs-doc";
export const DOC_BODY_CLASS = "vs-doc-body";
export const SHEET_CLASS = "vs-sheet";
/** Add to any block that must not be split over two pages (totals, signatures). */
export const KEEP_CLASS = "vs-keep";
/** Add to an element to start it on a new page (multi-document packs). */
export const PAGE_BREAK_CLASS = "vs-page-break";
/** A diagonal mark across the page (e.g. "DRAFT — bank details not confirmed"); fixed in print, so it repeats on every page. */
export const WATERMARK_CLASS = "vs-watermark";

export const PRINT_DOCUMENT_CSS = `
.${PRINT_HOST_CLASS} { display: none; }
.${SHEET_CLASS} { position: relative; width: ${SHEET_WIDTH}; max-width: 100%; padding: ${PAGE_MARGIN}; margin: 0 auto; background: #fff; box-sizing: border-box; }
.${WATERMARK_CLASS} { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 5; }
.${WATERMARK_CLASS} > span { transform: rotate(-35deg); font-size: 44px; font-weight: 700; letter-spacing: 2px; white-space: nowrap; color: rgba(200, 30, 30, 0.22); border: 5px solid rgba(200, 30, 30, 0.22); padding: 6px 22px; }
.${DOC_CLASS} { width: 100%; border-collapse: collapse; }
.${DOC_CLASS} > thead { display: table-header-group; }
.${DOC_CLASS} > tfoot { display: table-footer-group; }
.${DOC_CLASS} > thead > tr > td, .${DOC_CLASS} > tfoot > tr > td, .${DOC_CLASS} > tbody > tr > td { padding: 0; vertical-align: top; }
.${DOC_BODY_CLASS} table { width: 100%; border-collapse: collapse; }
.${DOC_BODY_CLASS} table thead { display: table-header-group; }
.${DOC_BODY_CLASS} table tr, .${KEEP_CLASS} { break-inside: avoid; page-break-inside: avoid; }
.${PAGE_BREAK_CLASS} { break-before: page; page-break-before: always; }
.${SHEET_CLASS} .${PAGE_BREAK_CLASS} { border-top: 1px dashed #cbd5e1; margin-top: 8mm; padding-top: 8mm; }

@media print {
  @page {
    size: ${PAGE_SIZE};
    margin: ${PAGE_MARGIN};
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #666; }
  }
  html, body { background: #fff !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }
  body > *:not(.${PRINT_HOST_CLASS}) { display: none !important; }
  .${PRINT_HOST_CLASS} { display: block !important; }
  .${PRINT_HOST_CLASS} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .${PRINT_HOST_CLASS} .${PAGE_BREAK_CLASS} { border-top: 0; margin-top: 0; padding-top: 0; }
  .${PRINT_HOST_CLASS} .${WATERMARK_CLASS} { position: fixed; }
}
`;
