// Delivery & Acceptance Receipt (doc 25, Phase A4) — pure data and rules, no
// React, tested with Node (deliveryReceipt.test.ts). The print screen is
// modules/DeliveryReceipt.tsx; Settings › Checklists offers the append-only
// "Add ELT Delivery & Acceptance items" action (mergeEltItems).
//
// Rules (doc 25, A4):
// * Filled only from data TrueGear already has; anything not captured prints
//   as an empty line. Nothing is stored and nothing gates anything (C4 later).
// * YES / NO are printed as answered — never read as pass / fail.
// * Parts that depend on an open ELT question print highlighted "[confirm …]":
//   the authorised-representative wording for an individual buyer (25a
//   question 13) and what YES / NO mean on the Exterior items (question 14).

import type { CheckItem } from "./salesSettings";

// ── The ELT form's items (Delivery & Acceptance receipt) ──────────────────────
// Fixed ids so answers keep matching; appended to Settings › Checklists ›
// Delivery only when an admin chooses to. Optional (required: false) so adding
// them does not block the handover checklist — nothing gates anything yet.

export const DA_SECTIONS = ["In truck", "Interior", "Exterior"] as const;
export type DaSection = (typeof DA_SECTIONS)[number];

const da = (id: string, category: DaSection, label: string): CheckItem => ({ id, category, label, field: "Yes / No", required: false, active: true });

export const ELT_DA_ITEMS: CheckItem[] = [
  da("elt-da-truck-1", "In truck", "Key + spare key"),
  da("elt-da-truck-2", "In truck", "Jack + tools + service manual"),
  da("elt-da-truck-3", "In truck", "Spare wheel"),
  da("elt-da-truck-4", "In truck", "21 day temporary permit"),
  da("elt-da-truck-5", "In truck", "Vehicle comprehensive insured"),
  da("elt-da-int-1", "Interior", "Seats"),
  da("elt-da-int-2", "Interior", "Safety belts"),
  da("elt-da-int-3", "Interior", "Window winders"),
  da("elt-da-int-4", "Interior", "Interior light"),
  da("elt-da-int-5", "Interior", "Exterior lights"),
  da("elt-da-int-6", "Interior", "Fan & heater"),
  da("elt-da-int-7", "Interior", "Air conditioner (if applicable)"),
  da("elt-da-int-8", "Interior", "Lighter"),
  da("elt-da-int-9", "Interior", "Radio (if applicable)"),
  da("elt-da-ext-1", "Exterior", "Scratch marks"),
  da("elt-da-ext-2", "Exterior", "Dents"),
  da("elt-da-ext-3", "Exterior", "Chips on window"),
  da("elt-da-ext-4", "Exterior", "Door handles & locks"),
  da("elt-da-ext-5", "Exterior", "Petrol cap"),
  da("elt-da-ext-6", "Exterior", "Tyre pressure"),
];

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The checklist item that stands for an ELT item — ONE rule, used both by the
 * merge (is the ELT item already there?) and by the receipt (whose answer goes
 * on the ELT row?): the item with the ELT id first; otherwise an item with the
 * same name (any category, case and spacing ignored).
 */
export function findEltMatch<T extends { id: string; label: string }>(elt: { id: string; label: string }, items: readonly T[]): T | undefined {
  return items.find((i) => i.id === elt.id) ?? items.find((i) => norm(i.label) === norm(elt.label));
}

/**
 * Appends the ELT items that are missing from a saved Delivery checklist.
 * Append-only: saved items keep their ids, order and settings; an ELT item is
 * "already there" when findEltMatch finds it. Running it again adds nothing.
 */
export function mergeEltItems(saved: CheckItem[]): { next: CheckItem[]; added: CheckItem[] } {
  const added = ELT_DA_ITEMS.filter((i) => !findEltMatch(i, saved)).map((i) => ({ ...i }));
  return { next: added.length ? [...saved, ...added] : saved, added };
}

/**
 * What YES / NO mean on the Exterior items (25a question 14). null = not yet
 * answered: the receipt prints a [confirm] note and the handover screen shows
 * those answers in neutral colours (no green / red).
 */
export const EXTERIOR_YES_MEANS: null | "defect present" | "checked OK" = null;

/** True for a checklist item that stands for one of the ELT Exterior items (same rule as findEltMatch). */
export function isEltExteriorItem(item: { id: string; label: string }): boolean {
  return ELT_DA_ITEMS.some((e) => e.category === "Exterior" && (e.id === item.id || norm(e.label) === norm(item.label)));
}

// ── Open questions (printed highlighted until ELT answers) ────────────────────

/** The ELT form's sentence, used when the buyer is a company. */
export const COMPANY_REPRESENTATIVE_SENTENCE = "am lawfully an authorised representative with signing authority for and on behalf of above mentioned company.";
export const CONFIRM_INDIVIDUAL_WORDING = "[confirm: wording for a buyer who is a private person — 25a question 13]";
export const CONFIRM_EXTERIOR_MEANING = "[confirm: on the Exterior items, does YES mean \"defect present\" or \"checked OK\"? — 25a question 14]";

/** The declaration as printed on ELT's form — used while Letterhead & Terms has no text of its own. */
export const DEFAULT_DECLARATION =
  "By signing this acceptance form and taking delivery of the vehicle, I understand that all risks including the following will transfer to me and is solely my responsibility:\n* Insuring and keeping the vehicle insured correctly\n* All fines\n* Upkeep and maintenance of the vehicle";

// ── Mapping a handover to the receipt ─────────────────────────────────────────

export const NOT_STORED_MARK = "captured-not-stored"; // same value as components/files.ts NOT_STORED
const CUSTOMER_SIGNATURE_ID = "sig-customer";

export interface ReceiptItem { id: string; label: string; field: string }

export interface ReceiptInput {
  customer?: { name: string; type: "Individual" | "Company"; phone: string };
  vehicle?: { make: string; model: string; year: number; vin: string; engineNo: string };
  /** The handover checklist record (setting handover.checklist.<stockNo>). */
  checklist?: { answers?: Record<string, string>; files?: Record<string, unknown>; items?: ReceiptItem[]; completedAt?: string };
  /** The checklist's current items (the handover's own snapshot, checklist.items, wins when it exists). */
  items?: ReceiptItem[];
}

export type YesNo = "YES" | "NO" | "";

export interface ReceiptFields {
  /** company: the company sentence applies; individual: question 13; unknown: blank form. */
  buyer: "company" | "individual" | "unknown";
  companyName: string;
  responsiblePerson: string;
  contactNumber: string;
  make: string;
  model: string;
  year: string;
  vin: string;
  engineNo: string;
  /** Not captured at handover today — always empty. */
  mileageAtDelivery: string;
  /** Per ELT item id. */
  answers: Record<string, YesNo>;
  /** Not captured — always empty. */
  signedAt: string;
  day: string;
  month: string;
  /** Two digits after the printed "20". */
  yearSuffix: string;
  /** Not captured — always empty. */
  representativeName: string;
  /** The stored customer signature (shown through the authorised file link), if any. */
  customerSignatureFile: unknown | null;
  /** Signed on screen while the private document store was off — nothing stored. */
  customerSignedNotStored: boolean;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The receipt's fields from a handover; anything not captured is "" (prints as an empty line). */
export function receiptFields(input: ReceiptInput = {}): ReceiptFields {
  const c = input.customer;
  const v = input.vehicle;
  const cl = input.checklist ?? {};
  const answers = cl.answers ?? {};
  const files = cl.files ?? {};
  const items = cl.items?.length ? cl.items : input.items ?? [];
  const sigIds = [...items.filter((i) => i.field === "Signature").map((i) => i.id), CUSTOMER_SIGNATURE_ID];
  const sigFile = sigIds.map((id) => files[id]).find((f) => f !== undefined && f !== null) ?? null;
  const notStored = !sigFile && sigIds.some((id) => answers[id] === NOT_STORED_MARK);
  const signed = !!sigFile || notStored;
  // The signing date is known only when the customer signed during the handover checklist.
  const done = signed && cl.completedAt ? new Date(cl.completedAt) : null;
  const valid = done && !Number.isNaN(done.getTime());
  const yn = (a: string | undefined): YesNo => (a === "Yes" ? "YES" : a === "No" ? "NO" : "");
  return {
    buyer: !c ? "unknown" : c.type === "Company" ? "company" : "individual",
    // Company: the company's name; its responsible person is not captured. Individual: the buyer is the responsible person.
    companyName: c?.type === "Company" ? c.name : "",
    responsiblePerson: c && c.type !== "Company" ? c.name : "",
    contactNumber: c?.phone ?? "",
    make: v?.make ?? "",
    model: v?.model ?? "",
    year: v?.year ? String(v.year) : "",
    vin: v?.vin ?? "",
    engineNo: v?.engineNo ?? "",
    mileageAtDelivery: "",
    // Each ELT row reads the answer of the item that stands for it (findEltMatch), else its own id.
    answers: Object.fromEntries(ELT_DA_ITEMS.map((i) => [i.id, yn(answers[findEltMatch(i, items)?.id ?? i.id])])),
    signedAt: "",
    day: valid ? String(done!.getDate()) : "",
    month: valid ? MONTHS[done!.getMonth()] : "",
    yearSuffix: valid ? String(done!.getFullYear()).slice(2) : "",
    representativeName: "",
    customerSignatureFile: sigFile,
    customerSignedNotStored: notStored,
  };
}

/** The declaration to print: the settings text, or ELT's printed wording while the setting is still a placeholder. */
export function declarationText(settingText: string): string {
  const t = settingText.trim();
  return !t || /^\[.*\]$/s.test(t) ? DEFAULT_DECLARATION : settingText;
}
