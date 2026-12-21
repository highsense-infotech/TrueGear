// Company letterhead and document terms for the ELT print forms (doc 25,
// Phase A0). Pure data + rules — no React — so it is tested with Node's test
// runner (letterhead.test.ts). The screen is modules/Letterhead.tsx; screens
// read it through data/letterheadSettings.ts.
//
// Stored as two Vehicle Sales settings (server: prefix "settings." → Settings
// module rights; each value at most 500 000 characters):
//   settings.letterhead       — text: entity, numbers, addresses, bank, terms
//   settings.letterheadLogos  — logo images as data URLs (kept apart so the
//                               text setting stays small)
//
// Seed values are bracketed PLACEHOLDERS, not values from ELT's sample forms:
// ELT confirms the real details (doc 25a, question 1). A bracketed value
// "[ … ]" is accepted by validation and shown as "to be confirmed".

export const LETTERHEAD_KEY = "settings.letterhead";
export const LOGOS_KEY = "settings.letterheadLogos";

/** Printed documents that carry the letterhead and their own terms text. */
export const DOC_TYPES = [
  { key: "quote", label: "Quotation" },
  { key: "otp", label: "Offer to Purchase (conditions of sale)" },
  { key: "proforma", label: "Proforma invoice" },
  { key: "salesOrder", label: "Sales order (important notice)" },
  { key: "deliveryAcceptance", label: "Delivery & Acceptance Receipt" },
  { key: "maintenanceRequest", label: "Maintenance Contract Quotation Request" },
  { key: "juristicFinance", label: "Juristic Finance Application" },
  { key: "ubo", label: "Ownership Structure (UBO) Declaration" },
  { key: "vehicleMovement", label: "Vehicle Movement Authorisation" },
] as const;
export type DocType = (typeof DOC_TYPES)[number]["key"];

export interface DocTerms {
  /** Used when the vehicle's make has no text of its own. */
  general: string;
  /** Per make (e.g. FAW, Tata); an empty text falls back to `general`. */
  byMake: Record<string, string>;
}

export interface Phone { label: string; number: string }
export interface Address { line1: string; line2: string; suburb: string; city: string; postalCode: string }

export interface BankDetails {
  accountName: string;
  bankName: string;
  branchName: string;
  branchCode: string;
  accountType: string;
  accountNumber: string;
}

export interface Letterhead {
  entityName: string;
  tradingName: string;
  registrationNo: string;
  vatNo: string;
  fspNo: string;
  streetAddress: Address;
  postalAddress: Address;
  phones: Phone[];
  fax: string;
  email: string;
  website: string;
  bank: BankDetails;
  /** Who customers phone to confirm banking details before paying (proforma warning). */
  paymentVerification: { contactName: string; phone: string };
  /** Where the FAW Maintenance Contract Quotation Request is e-mailed (printed on the form; 25a question 15). */
  fawMaintenanceRequestEmail: string;
  /** Optional line at the foot of letterhead documents (e.g. the directors); empty = not printed (25a question 16). */
  directorsLine: string;
  /** Optional slogan printed down the side of the quotation's information page (e.g. "Your Transport Solution"); empty = not printed. */
  slogan: string;
  /** Makes that can have their own terms text. */
  makes: string[];
  terms: Record<DocType, DocTerms>;
  /** Set when ELT has confirmed these details (doc 25a, question 1). */
  confirmed: boolean;
  /**
   * Values still to be confirmed, by field path (e.g. "bank.accountNumber"),
   * kept apart from the values themselves so a value stays clean (format
   * checks apply) and a note can never be cut short. A note counts only while
   * the field still holds `value`: typing a different value, picking an option
   * or "Mark as checked" clears it. See activeNotes().
   */
  toConfirm: Record<string, ConfirmNote>;
}

export interface ConfirmOption {
  label: string;
  /** Where the option was printed. */
  sources: string;
  /** Field values applied when the option is picked (path → value). */
  set: Record<string, string>;
}

export interface ConfirmNote {
  /** single = found on one sample only; conflict = the samples disagree (field left empty). */
  kind: "single" | "conflict";
  sources: string;
  /** The field value the note was made for. */
  value: string;
  options?: ConfirmOption[];
}

/** Every single-value field: path → label (used for notes, limits and the "still to confirm" list). */
export const FIELD_LABELS: Record<string, string> = {
  entityName: "Company name", tradingName: "Trading name", registrationNo: "Registration no.", vatNo: "VAT no.", fspNo: "FSP no.",
  "streetAddress.line1": "Street address", "streetAddress.line2": "Street address line 2", "streetAddress.suburb": "Street address suburb",
  "streetAddress.city": "Street address city", "streetAddress.postalCode": "Street address postal code",
  "postalAddress.line1": "Postal address", "postalAddress.line2": "Postal address line 2", "postalAddress.suburb": "Postal address suburb",
  "postalAddress.city": "Postal address city", "postalAddress.postalCode": "Postal address postal code",
  fax: "Fax", email: "Email", website: "Website",
  "bank.accountName": "Bank account name", "bank.bankName": "Bank", "bank.branchName": "Branch", "bank.branchCode": "Branch code",
  "bank.accountType": "Account type", "bank.accountNumber": "Account no.",
  "paymentVerification.contactName": "Payment verification contact", "paymentVerification.phone": "Payment verification phone",
  fawMaintenanceRequestEmail: "FAW maintenance quotation request: send to",
  directorsLine: "Directors line (letterhead footer)",
  slogan: "Slogan (quotation information page)",
};

/** Longest value accepted on Save, per field path (reading never cuts a value). */
export const FIELD_LIMITS: Record<string, number> = {
  entityName: 150, tradingName: 150, registrationNo: 40, vatNo: 40, fspNo: 40,
  "streetAddress.line1": 120, "streetAddress.line2": 120, "streetAddress.suburb": 80, "streetAddress.city": 80, "streetAddress.postalCode": 20,
  "postalAddress.line1": 120, "postalAddress.line2": 120, "postalAddress.suburb": 80, "postalAddress.city": 80, "postalAddress.postalCode": 20,
  fax: 40, email: 120, website: 120,
  "bank.accountName": 150, "bank.bankName": 80, "bank.branchName": 80, "bank.branchCode": 20, "bank.accountType": 60, "bank.accountNumber": 40,
  "paymentVerification.contactName": 120, "paymentVerification.phone": 40,
  fawMaintenanceRequestEmail: 120,
  directorsLine: 200,
  slogan: 60,
};
export const MAX_PHONES = 6;
export const PHONE_LABEL_LIMIT = 30;
export const PHONE_NUMBER_LIMIT = 40;
export const TERMS_LIMIT = 20_000;
export const MAKE_LIMIT = 40;

export type LogoUse = "company" | "brand";

export interface Logo {
  id: string;
  name: string;
  /** company = the dealer group's own logo; brand = an OEM / make logo. */
  use: LogoUse;
  /** For brand logos: the makes it is shown for (empty = every make). */
  makes: string[];
  dataUrl: string;
}

export const MAX_LOGOS = 5;
/** Per image file. 5 × 60 KB as data URLs stays under the 500 000-character setting limit. */
export const LOGO_MAX_BYTES = 60_000;
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

const emptyTerms = (): Record<DocType, DocTerms> =>
  Object.fromEntries(DOC_TYPES.map((d) => [d.key, { general: "", byMake: {} }])) as unknown as Record<DocType, DocTerms>;

/** Placeholder seed — every value is a bracketed label for ELT to replace. */
export function placeholderLetterhead(): Letterhead {
  const terms = emptyTerms();
  for (const d of DOC_TYPES) terms[d.key].general = `[${d.label} terms — ELT to supply]`;
  return {
    entityName: "[Registered company name]",
    tradingName: "[Trading name]",
    registrationNo: "[Company registration no.]",
    vatNo: "[VAT no.]",
    fspNo: "[FSP no.]",
    streetAddress: { line1: "[Street address]", line2: "", suburb: "[Suburb]", city: "[City]", postalCode: "[Code]" },
    postalAddress: { line1: "[PO Box]", line2: "", suburb: "", city: "[City]", postalCode: "[Code]" },
    phones: [{ label: "Tel", number: "[Phone no.]" }],
    fax: "[Fax no.]",
    email: "[Email address]",
    website: "",
    bank: {
      accountName: "[Account name]",
      bankName: "[Bank]",
      branchName: "[Branch]",
      branchCode: "[Branch code]",
      accountType: "[Account type]",
      accountNumber: "[Account no.]",
    },
    paymentVerification: { contactName: "[Finance contact name]", phone: "[Phone no.]" },
    fawMaintenanceRequestEmail: "[FAW maintenance quotation request e-mail]",
    directorsLine: "",
    slogan: "",
    makes: ["FAW", "Tata"],
    terms,
    confirmed: false,
    toConfirm: {},
  };
}

// ── Reading stored values ────────────────────────────────────────────────────
// Settings come from the server as JSON saved by any earlier version of this
// screen, so every field is read defensively: wrong types fall back to the
// seed. A stored value is NEVER cut short when read — lengths are checked on
// Save instead (validateLetterhead), with a visible error.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);

function readAddress(v: unknown, seed: Address): Address {
  const o = isObj(v) ? v : {};
  return {
    line1: text(o.line1, seed.line1), line2: text(o.line2, seed.line2), suburb: text(o.suburb, seed.suburb),
    city: text(o.city, seed.city), postalCode: text(o.postalCode, seed.postalCode),
  };
}

function readMakes(v: unknown, seed: string[]): string[] {
  if (!Array.isArray(v)) return seed;
  const out: string[] = [];
  for (const m of v) {
    const name = typeof m === "string" ? m.trim() : "";
    if (name && !out.some((x) => x.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

function readToConfirm(v: unknown): Record<string, ConfirmNote> {
  if (!isObj(v)) return {};
  const out: Record<string, ConfirmNote> = {};
  for (const [path, n] of Object.entries(v)) {
    if (!(path in FIELD_LABELS) || !isObj(n) || (n.kind !== "single" && n.kind !== "conflict") || typeof n.value !== "string") continue;
    const options = Array.isArray(n.options)
      ? n.options.filter(isObj).map((o) => ({
        label: text(o.label, ""),
        sources: text(o.sources, ""),
        set: isObj(o.set) ? Object.fromEntries(Object.entries(o.set).filter(([k, x]) => k in FIELD_LABELS && typeof x === "string")) as Record<string, string> : {},
      })).filter((o) => o.label && Object.keys(o.set).length)
      : undefined;
    out[path] = { kind: n.kind, sources: text(n.sources, ""), value: n.value, ...(options?.length ? { options } : {}) };
  }
  return out;
}

/** The stored letterhead merged over the placeholder seed. Never throws and never cuts a value. */
export function readLetterhead(stored: unknown): Letterhead {
  const seed = placeholderLetterhead();
  if (!isObj(stored)) return seed;
  const s = stored;
  const bank = isObj(s.bank) ? s.bank : {};
  const pv = isObj(s.paymentVerification) ? s.paymentVerification : {};
  const phones = Array.isArray(s.phones)
    ? s.phones.filter(isObj).map((p) => ({ label: text(p.label, ""), number: text(p.number, "") }))
    : seed.phones;
  const storedTerms = isObj(s.terms) ? s.terms : {};
  const terms = emptyTerms();
  for (const d of DOC_TYPES) {
    const t = isObj(storedTerms[d.key]) ? (storedTerms[d.key] as Record<string, unknown>) : {};
    terms[d.key] = {
      general: text(t.general, seed.terms[d.key].general),
      byMake: isObj(t.byMake) ? Object.fromEntries(Object.entries(t.byMake).filter(([, v]) => typeof v === "string")) as Record<string, string> : {},
    };
  }
  return {
    entityName: text(s.entityName, seed.entityName),
    tradingName: text(s.tradingName, seed.tradingName),
    registrationNo: text(s.registrationNo, seed.registrationNo),
    vatNo: text(s.vatNo, seed.vatNo),
    fspNo: text(s.fspNo, seed.fspNo),
    streetAddress: readAddress(s.streetAddress, seed.streetAddress),
    postalAddress: readAddress(s.postalAddress, seed.postalAddress),
    phones,
    fax: text(s.fax, seed.fax),
    email: text(s.email, seed.email),
    website: text(s.website, seed.website),
    bank: {
      accountName: text(bank.accountName, seed.bank.accountName),
      bankName: text(bank.bankName, seed.bank.bankName),
      branchName: text(bank.branchName, seed.bank.branchName),
      branchCode: text(bank.branchCode, seed.bank.branchCode),
      accountType: text(bank.accountType, seed.bank.accountType),
      accountNumber: text(bank.accountNumber, seed.bank.accountNumber),
    },
    paymentVerification: { contactName: text(pv.contactName, seed.paymentVerification.contactName), phone: text(pv.phone, seed.paymentVerification.phone) },
    fawMaintenanceRequestEmail: text(s.fawMaintenanceRequestEmail, seed.fawMaintenanceRequestEmail),
    directorsLine: text(s.directorsLine, seed.directorsLine),
    slogan: text(s.slogan, seed.slogan),
    makes: readMakes(s.makes, seed.makes),
    terms,
    confirmed: s.confirmed === true,
    toConfirm: readToConfirm(s.toConfirm),
  };
}

const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** Stored logos; anything that is not a PNG / JPEG / WebP data URL is dropped. */
export function readLogos(stored: unknown): Logo[] {
  if (!Array.isArray(stored)) return [];
  return stored
    .filter(isObj)
    .filter((l) => typeof l.dataUrl === "string" && DATA_URL_RE.test(l.dataUrl) && typeof l.id === "string" && l.id)
    .slice(0, MAX_LOGOS)
    .map((l) => ({
      id: l.id as string,
      name: text(l.name, "Logo"),
      use: l.use === "brand" ? "brand" : "company",
      makes: readMakes(l.makes, []),
      dataUrl: l.dataUrl as string,
    }));
}

// ── Validation ───────────────────────────────────────────────────────────────

/** "[ … ]" marks a value ELT has not confirmed yet; it passes format checks. */
export const isPlaceholder = (v: string) => /^\[.*\]$/.test(v.trim());

/** South African formats. Empty and placeholder values are allowed. */
export const FORMATS = {
  registrationNo: { re: /^\d{4}\/\d{6}\/\d{2}$/, message: "Use the CIPC format YYYY/NNNNNN/NN" },
  vatNo: { re: /^4\d{9}$/, message: "A VAT number is 10 digits starting with 4" },
  branchCode: { re: /^\d{6}$/, message: "A branch code is 6 digits" },
  accountNumber: { re: /^\d{6,16}$/, message: "Digits only (6–16)" },
  email: { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: "Enter a valid email address" },
  phone: { re: /^\+?[\d\s()-]{7,20}$/, message: "Enter a valid phone number" },
} as const;

const check = (value: string, f: { re: RegExp; message: string }) => {
  const v = value.trim();
  return !v || isPlaceholder(v) || f.re.test(v) ? undefined : f.message;
};

// ── Field access and confirmation notes ──────────────────────────────────────

/** A field value by path ("bank.accountNumber", "phones.0.number"); undefined when absent. */
export const getAt = (o: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);

/** A copy with the field at `path` set (objects and arrays copied along the path). */
export function setAt<T>(o: T, path: string, value: string): T {
  const [head, ...rest] = path.split(".");
  if (Array.isArray(o)) {
    const i = Number(head);
    return o.map((x, j) => (j === i ? (rest.length ? setAt(x, rest.join("."), value) : value) : x)) as T;
  }
  const rec = o as Record<string, unknown>;
  return { ...rec, [head]: rest.length ? setAt(rec[head], rest.join("."), value) : value } as T;
}

/** The notes that still count: the field still holds the value the note was made for. */
export function activeNotes(l: Letterhead): Record<string, ConfirmNote> {
  return Object.fromEntries(Object.entries(l.toConfirm).filter(([path, n]) => getAt(l, path) === n.value));
}

/** The letterhead without notes that no longer count (stored on Save). */
export const pruneNotes = (l: Letterhead): Letterhead => ({ ...l, toConfirm: activeNotes(l) });

/** "Mark as checked": the value stays, its note is removed. */
export function markChecked(l: Letterhead, path: string): Letterhead {
  const rest = { ...l.toConfirm };
  delete rest[path];
  return { ...l, toConfirm: rest };
}

/** Picks one of a conflict's options: its values are applied and the note removed. */
export function applyConfirmOption(l: Letterhead, path: string, option: ConfirmOption): Letterhead {
  let next = l;
  for (const [p, v] of Object.entries(option.set)) next = setAt(next, p, v);
  return markChecked(next, path);
}

/**
 * What a document prints for a field, and whether it is highlighted: a "[ … ]"
 * placeholder, or a value with an active note. An open conflict (empty value)
 * prints its options, e.g. "[confirm: 2091 / 2190]".
 */
export function displayValue(l: Letterhead, path: string): { text: string; flagged: boolean; note?: ConfirmNote } {
  const raw = getAt(l, path);
  const value = typeof raw === "string" ? raw : "";
  const note = activeNotes(l)[path];
  if (note?.kind === "conflict" && !value.trim()) {
    return { text: `[confirm: ${(note.options ?? []).map((o) => o.label).join(" / ")}]`, flagged: true, note };
  }
  return { text: value, flagged: isPlaceholder(value) || !!note, note };
}

// ── Validation ───────────────────────────────────────────────────────────────

export type LetterheadErrors = Partial<Record<string, string>>;

/** Errors by field path (e.g. "bank.branchCode", "phones.0.number"); empty = valid. */
export function validateLetterhead(l: Letterhead): LetterheadErrors {
  const e: LetterheadErrors = {};
  const notes = activeNotes(l);
  // An open conflict on the name (samples disagree) is allowed to be saved empty.
  if (!l.entityName.trim() && notes.entityName?.kind !== "conflict") e.entityName = "The registered company name is required";
  const reg = check(l.registrationNo, FORMATS.registrationNo); if (reg) e.registrationNo = reg;
  const vat = check(l.vatNo.replace(/\s/g, ""), FORMATS.vatNo); if (vat) e.vatNo = vat;
  const email = check(l.email, FORMATS.email); if (email) e.email = email;
  const fawEmail = check(l.fawMaintenanceRequestEmail, FORMATS.email); if (fawEmail) e.fawMaintenanceRequestEmail = fawEmail;
  const fax = check(l.fax, FORMATS.phone); if (fax) e.fax = fax;
  if (l.phones.length > MAX_PHONES) e.phones = `At most ${MAX_PHONES} phone numbers`;
  l.phones.forEach((p, i) => {
    if (!p.number.trim()) e[`phones.${i}.number`] = "Enter the number or remove the row";
    else { const bad = check(p.number, FORMATS.phone); if (bad) e[`phones.${i}.number`] = bad; }
    if (p.number.length > PHONE_NUMBER_LIMIT) e[`phones.${i}.number`] = `At most ${PHONE_NUMBER_LIMIT} characters`;
    if (p.label.length > PHONE_LABEL_LIMIT) e[`phones.${i}.label`] = `At most ${PHONE_LABEL_LIMIT} characters`;
  });
  const bc = check(l.bank.branchCode, FORMATS.branchCode); if (bc) e["bank.branchCode"] = bc;
  const acc = check(l.bank.accountNumber.replace(/\s/g, ""), FORMATS.accountNumber); if (acc) e["bank.accountNumber"] = acc;
  const pvPhone = check(l.paymentVerification.phone, FORMATS.phone); if (pvPhone) e["paymentVerification.phone"] = pvPhone;
  // Lengths are checked here, on Save — reading never cuts a value.
  for (const [path, max] of Object.entries(FIELD_LIMITS)) {
    const v = getAt(l, path);
    if (typeof v === "string" && v.length > max) e[path] = `At most ${max} characters (now ${v.length})`;
  }
  for (const d of DOC_TYPES) {
    const t = l.terms[d.key];
    if (t.general.length > TERMS_LIMIT) e[`terms.${d.key}`] = `${d.label} terms: at most ${TERMS_LIMIT} characters`;
    for (const [make, x] of Object.entries(t.byMake)) if (x.length > TERMS_LIMIT) e[`terms.${d.key}.${make}`] = `${d.label} terms (${make}): at most ${TERMS_LIMIT} characters`;
  }
  if (l.makes.some((m) => m.length > MAKE_LIMIT)) e.makes = `A make name has at most ${MAKE_LIMIT} characters`;
  if (l.confirmed) {
    const pending = placeholderFields(l);
    if (pending.length) e.confirmed = `Replace the placeholder values first (${pending.slice(0, 4).join(", ")}${pending.length > 4 ? ", …" : ""})`;
  }
  return e;
}

/** "[… confirm …]" inside a longer text (e.g. a terms sentence) still to be checked. */
export const CONFIRM_MARKER_RE = /\[[^\]\n]*confirm[^\]\n]*\]/i;

/**
 * Labels of what still needs ELT's confirmation: fields holding a "[ … ]"
 * placeholder or carrying an active confirmation note (a prefilled sample
 * value), and terms texts containing a "[… confirm …]" marker. "Confirmed by
 * ELT" stays blocked while any is left.
 */
export function placeholderFields(l: Letterhead): string[] {
  const notes = activeNotes(l);
  const pending = Object.entries(FIELD_LABELS)
    .filter(([path]) => { const v = getAt(l, path); return (typeof v === "string" && isPlaceholder(v)) || !!notes[path]; })
    .map(([, label]) => label);
  l.phones.forEach((p, i) => { if (isPlaceholder(p.number)) pending.push(`Phone ${i + 1}`); });
  for (const d of DOC_TYPES) {
    const t = l.terms[d.key];
    if (CONFIRM_MARKER_RE.test(t.general)) pending.push(`${d.label} terms`);
    for (const [make, text] of Object.entries(t.byMake)) if (CONFIRM_MARKER_RE.test(text)) pending.push(`${d.label} terms (${make})`);
  }
  return pending;
}

export const LETTERHEAD_UNCONFIRMED_WARNING = "Letterhead not yet confirmed by ELT — placeholder details";
export const CONTENT_UNCONFIRMED_WARNING = "Not final — highlighted details still to be confirmed";

/**
 * The footer warning of a printed document, or null. Shown only when the
 * document actually renders something unconfirmed: the ELT letterhead while it
 * is not confirmed, or highlighted [confirm] / placeholder content. A third
 * party's own form (no ELT letterhead) with nothing unconfirmed shows none.
 */
export function printWarning(o: { rendersLetterhead: boolean; letterheadConfirmed: boolean; unconfirmedContent: boolean }): string | null {
  if (o.rendersLetterhead && !o.letterheadConfirmed) return LETTERHEAD_UNCONFIRMED_WARNING;
  return o.unconfirmedContent ? CONTENT_UNCONFIRMED_WARNING : null;
}

/** Terms text with its {{…}} fields filled from the letterhead (e.g. the payment-verification contact). */
export function fillTermsTokens(text: string, l: Letterhead): string {
  const tokens: Record<string, string> = {
    "paymentVerification.contactName": l.paymentVerification.contactName,
    "paymentVerification.phone": l.paymentVerification.phone,
  };
  return text.replace(/\{\{([a-zA-Z.]+)\}\}/g, (all, key: string) => tokens[key] ?? all);
}

/** Checks a logo file before it is read; returns the problem, or undefined. */
export function checkLogoFile(file: { type: string; size: number }, current: number): string | undefined {
  if (current >= MAX_LOGOS) return `At most ${MAX_LOGOS} logos — remove one first`;
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return "Use a PNG, JPEG or WebP image";
  if (file.size > LOGO_MAX_BYTES) return `The image is ${Math.ceil(file.size / 1000)} KB — at most ${LOGO_MAX_BYTES / 1000} KB`;
  return undefined;
}

// ── Use on documents ─────────────────────────────────────────────────────────

/** Terms text for a document: the make's own text when it has one, else the general text. */
export function termsFor(l: Letterhead, doc: DocType, make?: string): string {
  const t = l.terms[doc];
  if (make) {
    const own = Object.entries(t.byMake).find(([m]) => m.toLowerCase() === make.trim().toLowerCase())?.[1];
    if (own && own.trim()) return own;
  }
  return t.general;
}

/** The company logo (first one) and the brand logos that apply to a make. */
export function logosFor(logos: Logo[], make?: string): { company?: Logo; brands: Logo[] } {
  const m = make?.trim().toLowerCase();
  return {
    company: logos.find((l) => l.use === "company"),
    brands: logos.filter((l) => l.use === "brand" && (l.makes.length === 0 || (!!m && l.makes.some((x) => x.toLowerCase() === m)))),
  };
}

/** One printable line per address, skipping empty parts. */
export const addressLines = (a: Address): string[] =>
  [a.line1, a.line2, a.suburb, [a.city, a.postalCode].filter((x) => x.trim()).join(" ")].map((x) => x.trim()).filter(Boolean);
