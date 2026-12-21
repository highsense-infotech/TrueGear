// Shared A4 print layout for the ELT sales documents (doc 25, Phase A1-layout;
// used only when VITE_VS_ELT_FORMS is on). Letterhead and logos come only from
// useLetterhead() (Settings › Letterhead & Terms); placeholders print
// highlighted. Page size, margins and break rules: components/printCss.ts.
//
// <PrintDocument title="QUOTATION" make="FAW" aside={…} reference="Q-… v2">
//   …sections… (wrap blocks that must stay together in <Keep>; start the next
//   document of a pack on a new page with <PageBreak />)
// </PrintDocument>

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLetterhead } from "../data/letterheadSettings";
import { LetterheadBlock } from "./LetterheadBlock";
import { directorsLineText } from "../data/juristicForms";
import { DOC_BODY_CLASS, DOC_CLASS, KEEP_CLASS, PAGE_BREAK_CLASS, PRINT_DOCUMENT_CSS, PRINT_HOST_CLASS, SHEET_CLASS, WATERMARK_CLASS } from "./printCss";
import { printWarning } from "../data/letterhead";

interface PrintDocumentProps {
  /** Document title printed under the letterhead on every page, e.g. "QUOTATION". */
  title: string;
  /** Vehicle make — selects the brand logos (Settings › Letterhead & Terms). */
  make?: string;
  /** Right-hand side of the title bar: numbers, dates, QR. Repeats on every page. */
  aside?: ReactNode;
  /** Reference printed in the footer of every page, e.g. the document number. */
  reference?: ReactNode;
  /**
   * A third party's own form (e.g. FAW's quotation request) has its own header:
   * it replaces the letterhead and title bar. Page size, margins, break rules
   * and the footer stay the shared ones.
   */
  header?: ReactNode;
  /**
   * The `header` is our own letterhead (from settings) in a document's own
   * arrangement (e.g. the ELT quotation): the directors line and the
   * "letterhead not confirmed" warning still apply.
   */
  headerIsLetterhead?: boolean;
  /** The body renders highlighted [confirm] / placeholder content (drives the footer warning). */
  unconfirmed?: boolean;
  /** A diagonal mark across every page, e.g. "DRAFT — bank details not confirmed". */
  watermark?: string;
  children: ReactNode;
}

/** The host element on <body> that holds the printed copy (see printCss.ts). */
function usePrintHost(): HTMLElement {
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.className = PRINT_HOST_CLASS;
    return el;
  });
  useEffect(() => {
    document.body.appendChild(host);
    return () => host.remove();
  }, [host]);
  return host;
}

export function PrintDocument({ title, make, aside, reference, header, headerIsLetterhead = false, unconfirmed = false, watermark, children }: PrintDocumentProps) {
  const { letterhead, logos } = useLetterhead();
  const host = usePrintHost();
  const directorsLine = directorsLineText(letterhead);
  const ownLetterhead = !header || headerIsLetterhead;
  const warning = printWarning({ rendersLetterhead: ownLetterhead, letterheadConfirmed: letterhead.confirmed, unconfirmedContent: unconfirmed });
  const mark = watermark ? <div className={WATERMARK_CLASS} aria-hidden><span>{watermark}</span></div> : null;

  const doc = (
    <table className={DOC_CLASS}>
      <thead>
        <tr><td>
          {header ?? (
            <>
              <LetterheadBlock letterhead={letterhead} logos={logos} make={make} />
              <div className="flex items-start justify-between gap-4 py-3 mb-2 border-b border-[#e5e7eb]">
                <p className="text-[20px] font-semibold tracking-wide text-[#222]">{title}</p>
                {aside && <div className="text-right text-[11px] text-[#555] leading-snug">{aside}</div>}
              </div>
            </>
          )}
        </td></tr>
      </thead>
      <tfoot>
        <tr><td>
          {/* Letterhead documents only (not a third party's own form), and only when the setting is filled. */}
          {ownLetterhead && directorsLine && <p className="text-center text-[9px] text-[#555] mt-3">{directorsLine}</p>}
          <div className="flex justify-between gap-4 pt-2 mt-3 border-t border-[#e5e7eb] text-[9px] text-[#888]">
            <span>{reference}</span>
            {warning && <span className="bg-amber-100 text-amber-800 px-1 rounded">{warning}</span>}
          </div>
        </td></tr>
      </tfoot>
      <tbody>
        <tr><td className={`${DOC_BODY_CLASS} text-[#333]`}>{children}</td></tr>
      </tbody>
    </table>
  );

  return (
    <>
      <style>{PRINT_DOCUMENT_CSS}</style>
      <article aria-label={title} className={`${SHEET_CLASS} border border-[#e5e7eb] rounded-xl shadow-[2px_3px_20px_0px_rgba(0,0,0,0.04)]`}>{doc}{mark}</article>
      {createPortal(<>{doc}{mark}</>, host)}
    </>
  );
}

/** A block that must not be split across two printed pages. */
export function Keep({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`${KEEP_CLASS}${className ? ` ${className}` : ""}`}>{children}</div>;
}

/** Starts what follows on a new printed page (shown as a dashed line on screen). */
export function PageBreak() {
  return <div className={PAGE_BREAK_CLASS} aria-hidden />;
}
