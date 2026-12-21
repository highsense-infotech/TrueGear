// ELT quotation layout (doc 25, A1 content; only when VITE_VS_ELT_FORMS=true).
// Splits the quotation terms from Settings › Letterhead & Terms into the parts
// ELT's sample (Quote_#10468645) prints: the notes under the financial block
// on page 1, the "* …" footnote at the foot of page 1, and the information
// page (page 2). Pure: nothing here is hard-coded wording.
//
// Terms text layout: the lines before the first blank line are page 1 (lines
// starting with "*" are footnotes); everything after it is page 2. Text
// without a blank line is all page 2.

export interface QuoteTermsParts { notes: string[]; footnotes: string[]; page2: string }

export function splitQuoteTerms(text: string): QuoteTermsParts {
  const t = text.replace(/\r\n/g, "\n").trim();
  const at = t.search(/\n\s*\n/);
  if (at < 0) return { notes: [], footnotes: [], page2: t };
  const first = t.slice(0, at).split("\n").map((l) => l.trim()).filter(Boolean);
  return {
    notes: first.filter((l) => !l.startsWith("*")),
    footnotes: first.filter((l) => l.startsWith("*")),
    page2: t.slice(at).trim(),
  };
}

/** How a page-1 note prints: the first plainly, the rest bold; a licence-fee note in red (as on the sample). */
export function noteStyle(note: string, index: number): { bold: boolean; red: boolean } {
  return { bold: index > 0, red: /licen[cs]e fee/i.test(note) };
}

export type TermsBlock = { kind: "heading" | "lead" | "bullet" | "para"; text: string };

/**
 * Page 2 as blocks: "•" / "- " lines are bullets; lines ending in ":" or " -"
 * are bold lead-ins; short lines (≤ 40 characters) without closing
 * punctuation are headings ("Terms of Payment", "Warranty", …); the rest are
 * paragraphs.
 */
export function termsBlocks(text: string): TermsBlock[] {
  return text.replace(/\r\n/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean).map((l): TermsBlock => {
    if (/^[••]\s*/.test(l) || /^-\s+/.test(l)) return { kind: "bullet", text: l.replace(/^([••]|-)\s*/, "") };
    if (/(:|\s-)$/.test(l)) return { kind: "lead", text: l };
    if (l.length <= 40 && !/[.!?,;\]]$/.test(l) && !l.startsWith("[")) return { kind: "heading", text: l };
    return { kind: "para", text: l };
  });
}
