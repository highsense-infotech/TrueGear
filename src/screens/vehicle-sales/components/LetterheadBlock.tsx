// The company letterhead as printed at the top of the ELT documents (doc 25,
// Phase A). Everything comes from Settings › Letterhead & Terms; nothing is
// hard-coded. Used by the settings preview and by the shared print layout.
//
// Each field is printed through displayValue(): a "[ … ]" placeholder or a
// value still to be confirmed (letterhead.toConfirm) is highlighted — on
// screen and in print — and an open conflict prints its options.

import { displayValue, logosFor, type Letterhead, type Logo } from "../data/letterhead";

const HIGHLIGHT = "bg-amber-100 text-amber-800 px-0.5 rounded";

/** One field, highlighted when it still needs confirming. Renders nothing for an empty, unflagged field. */
export function LetterheadValue({ l, path, prefix }: { l: Letterhead; path: string; prefix?: string }) {
  const { text, flagged, note } = displayValue(l, path);
  if (!text.trim()) return null;
  const title = note ? (note.kind === "single" ? `From the ${note.sources} sample — to be confirmed` : "The samples disagree — to be confirmed") : undefined;
  return <>{prefix}{flagged ? <span className={HIGHLIGHT} title={title}>{text}</span> : text}</>;
}

/** A text (e.g. terms) with every "[ … ]" segment highlighted — placeholders and [confirm …] markers. */
export function HighlightedText({ text }: { text: string }) {
  return <>{text.split(/(\[[^\]\n]*\])/).map((part, i) => (/^\[[^\]\n]*\]$/.test(part) ? <span key={i} className={HIGHLIGHT}>{part}</span> : part))}</>;
}

/** A field's printed text ("" when nothing is printed) — to decide separators. */
const shown = (l: Letterhead, path: string) => displayValue(l, path).text.trim();

/** An address on one line; each part is checked (and highlighted) on its own. */
export function AddressLine({ l, base }: { l: Letterhead; base: "streetAddress" | "postalAddress" }) {
  const parts = ["line1", "line2", "suburb", "city"].map((k) => `${base}.${k}`).filter((p) => shown(l, p));
  const code = `${base}.postalCode`;
  if (!parts.length && !shown(l, code)) return null;
  return (
    <p>
      {parts.map((p, i) => <span key={p}>{i > 0 && ", "}<LetterheadValue l={l} path={p} /></span>)}
      {shown(l, code) && <>{parts.length > 0 && " "}<LetterheadValue l={l} path={code} /></>}
    </p>
  );
}

export function LetterheadBlock({ letterhead: l, logos, make }: { letterhead: Letterhead; logos: Logo[]; make?: string }) {
  const { company, brands } = logosFor(logos, make);
  const phones = l.phones.map((p, i) => ({ p, path: `phones.${i}.number` })).filter(({ path }) => shown(l, path));
  return (
    <header className="flex items-start justify-between gap-6 border-b-2 border-[#1f2a5a] pb-4 text-[#333]">
      <div className="flex items-center gap-3 shrink-0">
        {company && <img src={company.dataUrl} alt={company.name} className="h-14 w-auto max-w-[180px] object-contain" />}
        {brands.map((b) => <img key={b.id} src={b.dataUrl} alt={b.name} className="h-12 w-auto max-w-[140px] object-contain" />)}
      </div>
      <div className="text-right text-[11px] leading-snug min-w-0 flex-1">
        <p className="text-[14px] font-semibold"><LetterheadValue l={l} path="entityName" />{shown(l, "tradingName") && <> t/a <LetterheadValue l={l} path="tradingName" /></>}</p>
        <AddressLine l={l} base="streetAddress" />
        <AddressLine l={l} base="postalAddress" />
        <p>
          {phones.map(({ p, path }, i) => <span key={path}>{i > 0 && " · "}<LetterheadValue l={l} path={path} prefix={p.label ? `${p.label}: ` : ""} /></span>)}
          {shown(l, "fax") && <>{phones.length > 0 && " · "}<LetterheadValue l={l} path="fax" prefix="Fax: " /></>}
        </p>
        {(shown(l, "email") || shown(l, "website")) && <p><LetterheadValue l={l} path="email" />{shown(l, "email") && shown(l, "website") && " · "}<LetterheadValue l={l} path="website" /></p>}
        <p>
          Reg. no.: <LetterheadValue l={l} path="registrationNo" /> · VAT no.: <LetterheadValue l={l} path="vatNo" />
          {shown(l, "fspNo") && <> · FSP no.: <LetterheadValue l={l} path="fspNo" /></>}
        </p>
      </div>
    </header>
  );
}
