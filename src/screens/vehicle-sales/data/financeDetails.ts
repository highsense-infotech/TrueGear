// Doc 25 Phase B3 — finance outcome details (recording only). Pure helpers for
// the bank decision form, the details card and the two settings lists.
//
// The server (WorkShopBackend financeDetails.ts) validates the shape strictly
// and stores the figures exactly as the bank printed them. Amount checks here
// are WARNINGS only: the WesBank sample's "Amount due" is not total − deposit,
// so a strict rule would refuse a real approval. Expiry is shown as a badge;
// blocking on expiry is Phase C3. No letter upload (documents / KYC off).

/** Vehicle Sales settings holding the editable lists (Settings write = admin). */
export const FINANCE_CONDITIONS_KEY = "settings.financeConditions";
export const FINANCE_DECLINE_REASONS_KEY = "settings.financeDeclineReasons";

/** Approval validity when no expiry date is typed (per-bank defaults wait for 25a question 12). */
export const DEFAULT_VALIDITY_DAYS = 7;
/** The badge turns amber this many days before the expiry date (display only). */
export const EXPIRY_WARNING_DAYS = 3;

export interface FinanceListItem { id: string; label: string; active: boolean }

// From the two WesBank sample letters (approval conditions / decline reasons).
// Wording only — no names, e-mail addresses or account details from the samples.
export const DEFAULT_FINANCE_CONDITIONS: FinanceListItem[] = [
  { id: "insurance-bank-interest", label: "Comprehensive insurance with the bank's interest noted", active: true },
  { id: "fica-kyc", label: "FICA / KYC documents in order", active: true },
  { id: "serial-numbers-on-invoice", label: "Assets identifiable by serial numbers on the tax invoice", active: true },
  { id: "proof-of-unencumbrance", label: "Proof of unencumbrance for used assets or non-approved suppliers", active: true },
  { id: "invoice-to-finance-house", label: "Tax invoice made out to the finance house, with no alterations", active: true },
  { id: "client-vat-no-on-invoice", label: "Client's VAT number on the tax invoice", active: true },
  { id: "new-or-used-confirmed", label: "New or used confirmed on the tax invoice", active: true },
  { id: "full-description-engine-chassis", label: "Full description with engine and chassis numbers on the tax invoice", active: true },
  { id: "delivery-receipt-operating-address", label: "Delivery receipt shows the client's physical operating address", active: true },
];
export const DEFAULT_DECLINE_REASONS: FinanceListItem[] = [
  { id: "affordability", label: "Affordability not established", active: true },
  { id: "turnover", label: "Turnover does not support the amount requested", active: true },
];

// Server limits (financeDetails.ts) — the form stays inside them.
export const LIMITS = { financeHouse: 120, conditionId: 60, conditionLabel: 300, conditions: 30, reason: 200, reasons: 20, declineNote: 1000 } as const;

export const AMOUNT_KEYS = ["cost", "extras", "dealerVaps", "subtotal", "vat", "total", "depositOrTradeIn", "amountFinanced"] as const;
export type AmountKey = (typeof AMOUNT_KEYS)[number];
export const AMOUNT_LABELS: Record<AmountKey, string> = {
  cost: "Cost", extras: "Extras", dealerVaps: "Dealer VAPs", subtotal: "Subtotal", vat: "VAT",
  total: "Total", depositOrTradeIn: "Deposit / trade-in", amountFinanced: "Amount due / financed",
};
export type FinanceAmounts = Partial<Record<AmountKey, number | null>>;

export interface FinanceCondition { id: string; label: string; done: boolean; by?: string | null; byName?: string | null; at?: string | null }

/** As stored by the server on financeOutcome.details (and the outcome's history entry). */
export interface FinanceOutcomeDetails {
  financeHouse: string | null;
  decisionDate: string;
  expiryDate: string | null;
  expiryDefaulted: boolean;
  amounts: FinanceAmounts | null;
  conditions: FinanceCondition[];
  declineReasons: string[];
  declineNote: string | null;
}

/** What the decision dialog sends (the server fills defaults and who / when). */
export interface FinanceDetailsInput {
  financeHouse?: string;
  decisionDate?: string;
  expiryDate?: string;
  amounts?: FinanceAmounts;
  conditions?: { id: string; label: string; done: boolean }[];
  declineReasons?: string[];
  declineNote?: string;
}

export interface DetailsForm {
  financeHouse: string;
  decisionDate: string;
  /** Empty = the default (decision date + 7 days, set by the server). */
  expiryDate: string;
  amounts: Record<AmountKey, string>;
  /** Condition id → { included on this approval, already met }. */
  conditions: Record<string, { included: boolean; done: boolean }>;
  declineReasons: string[];
  declineNote: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export function addDays(iso: string, n: number): string {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export const defaultExpiry = (decisionDate: string) => (realDate(decisionDate) ? addDays(decisionDate, DEFAULT_VALIDITY_DAYS) : "");

/** A fresh form: today's decision date, every active condition included, nothing ticked. */
export function emptyDetailsForm(today: string, conditions: FinanceListItem[]): DetailsForm {
  return {
    financeHouse: "",
    decisionDate: today,
    expiryDate: "",
    amounts: Object.fromEntries(AMOUNT_KEYS.map((k) => [k, ""])) as Record<AmountKey, string>,
    conditions: Object.fromEntries(conditions.filter((c) => c.active).map((c) => [c.id, { included: true, done: false }])),
    declineReasons: [],
    declineNote: "",
  };
}

/** "R 468 357.05", "468357,05" → 468357.05; "" → null; anything else → NaN. */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/^\s*R\s*/i, "").replace(/\s/g, "");
  if (!s) return null;
  const n = /^\d+,\d{1,2}$/.test(s) ? s.replace(",", ".") : s;
  return /^\d+(\.\d{1,2})?$/.test(n) ? Number(n) : Number.NaN;
}

export type DecisionKind = "Approved" | "Declined" | "Approved on changed terms";

/**
 * Form → the `details` the server accepts, or the field errors (malformed
 * values only — figures that don't add up are warnings, see amountWarnings).
 * `null` value = there are errors; nothing is sent.
 */
export function parseDetailsForm(form: DetailsForm, decision: DecisionKind, conditionList: FinanceListItem[]):
  { value: FinanceDetailsInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const declined = decision === "Declined";
  const out: FinanceDetailsInput = {};

  const house = form.financeHouse.trim();
  if (house.length > LIMITS.financeHouse) errors.financeHouse = `At most ${LIMITS.financeHouse} characters`;
  else if (house) out.financeHouse = house;

  if (form.decisionDate && !realDate(form.decisionDate)) errors.decisionDate = "Enter a valid date";
  else if (form.decisionDate) out.decisionDate = form.decisionDate;

  if (!declined && form.expiryDate) {
    if (!realDate(form.expiryDate)) errors.expiryDate = "Enter a valid date";
    else if (form.decisionDate && form.expiryDate < form.decisionDate) errors.expiryDate = "The expiry date cannot be before the decision date";
    else out.expiryDate = form.expiryDate;
  }

  const amounts: FinanceAmounts = {};
  for (const k of AMOUNT_KEYS) {
    const v = parseAmount(form.amounts[k] ?? "");
    if (v === null) continue;
    if (Number.isNaN(v)) errors[`amounts.${k}`] = "Enter an amount, e.g. 468357.05";
    else if (v > 1_000_000_000) errors[`amounts.${k}`] = "Amount too large";
    else amounts[k] = v;
  }
  if (Object.keys(amounts).length) out.amounts = amounts;

  if (!declined) {
    const picked = conditionList
      .filter((c) => form.conditions[c.id]?.included)
      .map((c) => ({ id: c.id.slice(0, LIMITS.conditionId), label: c.label.slice(0, LIMITS.conditionLabel), done: !!form.conditions[c.id]?.done }));
    if (picked.length > LIMITS.conditions) errors.conditions = `At most ${LIMITS.conditions} conditions`;
    else if (picked.length) out.conditions = picked;
  } else {
    const reasons = form.declineReasons.map((r) => r.trim()).filter(Boolean);
    if (reasons.length > LIMITS.reasons) errors.declineReasons = `At most ${LIMITS.reasons} reasons`;
    else if (reasons.length) out.declineReasons = reasons.map((r) => r.slice(0, LIMITS.reason));
    const note = form.declineNote.trim();
    if (note.length > LIMITS.declineNote) errors.declineNote = `At most ${LIMITS.declineNote} characters`;
    else if (note) out.declineNote = note;
  }

  // Sent even when only the dates are set, so every approval recorded with the
  // flag on has a decision date and an expiry (the badge). Flag off: never called.
  return { value: Object.keys(errors).length ? null : out, errors };
}

const CENT = 0.005;
const near = (a: number, b: number) => Math.abs(a - b) < CENT;
const num = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Highlighted, non-blocking warnings: the bank's figures that don't add up, or
 * a total that differs from the deal's. Recording is never refused for these.
 */
export function amountWarnings(a: FinanceAmounts | null | undefined, dealTotal: number | null, fmt: (n: number) => string = (n) => n.toFixed(2)): string[] {
  if (!a) return [];
  const w: string[] = [];
  const parts = [a.cost, a.extras, a.dealerVaps].filter(num);
  if (num(a.subtotal) && num(a.cost) && !near(a.subtotal, parts.reduce((s, n) => s + n, 0))) {
    w.push(`Subtotal ${fmt(a.subtotal)} is not cost + extras + dealer VAPs (${fmt(parts.reduce((s, n) => s + n, 0))}).`);
  }
  if (num(a.total) && num(a.subtotal) && num(a.vat) && !near(a.total, a.subtotal + a.vat)) {
    w.push(`Total ${fmt(a.total)} is not subtotal + VAT (${fmt(a.subtotal + a.vat)}).`);
  }
  if (num(a.amountFinanced) && num(a.total) && num(a.depositOrTradeIn) && !near(a.amountFinanced, a.total - a.depositOrTradeIn)) {
    w.push(`Amount due / financed ${fmt(a.amountFinanced)} is not total − deposit / trade-in (${fmt(a.total - a.depositOrTradeIn)}).`);
  }
  if (num(a.total) && num(dealTotal) && dealTotal > 0 && !near(a.total, dealTotal)) {
    w.push(`The bank's total ${fmt(a.total)} differs from the deal's total ${fmt(dealTotal)}.`);
  }
  return w;
}

export type ExpiryTone = "green" | "amber" | "red" | "gray";
/** Badge for an approval's expiry date (display only — blocking is Phase C3). */
export function expiryStatus(expiryDate: string | null | undefined, today: string): { tone: ExpiryTone; label: string; days: number | null } {
  if (!expiryDate || !realDate(expiryDate) || !realDate(today)) return { tone: "gray", label: "No expiry date", days: null };
  const days = Math.round((Date.parse(`${expiryDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return { tone: "red", label: `Expired ${-days} day${days === -1 ? "" : "s"} ago`, days };
  if (days === 0) return { tone: "amber", label: "Expires today", days };
  if (days <= EXPIRY_WARNING_DAYS) return { tone: "amber", label: `Expires in ${days} day${days === 1 ? "" : "s"}`, days };
  return { tone: "green", label: `Valid · expires in ${days} days`, days };
}

// ── settings lists ───────────────────────────────────────────────────────────

/** A stored list read defensively: bad entries dropped, ids unique, labels trimmed. */
export function readFinanceList(value: unknown, fallback: FinanceListItem[]): FinanceListItem[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  const out: FinanceListItem[] = [];
  for (const v of value) {
    if (!v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.trim() : "";
    const label = typeof r.label === "string" ? r.label.trim() : "";
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label, active: r.active !== false });
  }
  return out;
}

export const slugOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";

/** Adds an item (unique id from its label), or says why not. */
export function addListItem(list: FinanceListItem[], label: string, maxLabel: number): { next: FinanceListItem[] } | { error: string } {
  const l = label.trim().replace(/\s+/g, " ");
  if (!l) return { error: "Enter the wording" };
  if (l.length > maxLabel) return { error: `At most ${maxLabel} characters` };
  if (list.some((i) => i.label.toLowerCase() === l.toLowerCase())) return { error: "Already on the list" };
  const base = slugOf(l);
  let id = base;
  for (let n = 2; list.some((i) => i.id === id); n++) id = `${base}-${n}`;
  return { next: [...list, { id, label: l, active: true }] };
}

/** Default items missing from a list (by id), so an admin can restore them without losing their own. */
export const missingDefaults = (list: FinanceListItem[], defaults: FinanceListItem[]) => defaults.filter((d) => !list.some((i) => i.id === d.id));
