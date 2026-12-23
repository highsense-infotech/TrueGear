// B08 — gate pass and handover on the screens (doc 43; only when
// VITE_VS_GATE_PASS_RULES is on). Pure helpers mirroring WorkShopBackend
// rules/gatePass.ts and rules/quoteTotals.ts countedPayments; the server
// decides — these show what it will allow. No React / store imports, so
// Node's test runner loads them (gatePass.test.ts).

import type { FinanceListItem } from "./financeDetails.ts";

// ── Counted payments (E-2 default; same rule as the server) ──────────────────

/** Not counted when a payment carries one of these statuses (none exists in TrueGear today). REPLACE WHEN ELT ANSWERS (E-2). */
export const UNCOUNTED_PAYMENT_STATUSES = ["pending", "bounced", "cancelled", "reversed"] as const;

/** B08a: settings.paymentsRequireFinanceConfirmation (default true; replace when ELT answers, E-2). */
export const PAYMENTS_CONFIRM_KEY = "settings.paymentsRequireFinanceConfirmation";
export const resolveRequireConfirmation = (saved: unknown) => saved !== false;

export interface PaymentLike {
  id?: string; amount: number; status?: string; evolve?: string;
  recordedById?: string | null; confirmedById?: string | null; confirmedAt?: string;
}

/** Same as the server: entered in Evolve and confirmed by someone other than the recorder (no recorder stamp: anyone). */
export const isConfirmed = (p: PaymentLike) =>
  p.evolve === "Manual in Evolve" && !!p.confirmedById && !!p.confirmedAt && (!p.recordedById || p.recordedById !== p.confirmedById);

// ── B10a: undoing a confirmation (same flags as confirm) ─────────────────────

/** One entry of a payment's server-owned, append-only confirmation history. */
export interface ConfirmationEntry {
  action: "confirmed" | "unconfirmed";
  byId: string | null;
  byName: string;
  at: string;
  evolveReceiptRef?: string;
  reason?: string;
  undid?: { byId: string | null; byName: string | null; at: string | null; evolveReceiptRef: string | null };
}

/** Same as the server's checkUnconfirm (the server decides): confirmed, Payment approve, not the recorder. */
export const canUndoConfirmation = (p: PaymentLike, meId: string | undefined, canApprove: boolean) =>
  !!p.confirmedAt && canApprove && (!p.recordedById || p.recordedById !== meId);

/** The last undo when it is the latest history entry (the payment is waiting to be confirmed again), else null. */
export function lastUndo(p: { confirmationHistory?: ConfirmationEntry[] }): ConfirmationEntry | null {
  const h = Array.isArray(p.confirmationHistory) ? p.confirmationHistory : [];
  const last = h[h.length - 1];
  return last && last.action === "unconfirmed" ? last : null;
}

export const UNCONFIRM_REASON_MAX = 500;

/** B09a (Q-6): a gate pass issued and not yet redeemed or voided — an undo is allowed but warned about. */
export function passAwaitingRedeem(handover: { gatePass?: { no?: string; redeemed?: string; voided?: unknown } } | undefined): string | null {
  const p = handover?.gatePass;
  return p?.no && !p.redeemed && !p.voided ? p.no : null;
}
/** The reason check the server applies (mandatory, at most 500 characters); "" when fine. */
export const unconfirmReasonError = (reason: string) =>
  !reason.trim() ? "Give the reason for undoing the confirmation." : reason.length > UNCONFIRM_REASON_MAX ? `At most ${UNCONFIRM_REASON_MAX} characters.` : "";

/**
 * Every recorded payment counts; refunds / reversals are negative amounts;
 * pending / bounced / cancelled / reversed statuses do not count. B08a: with
 * `requireConfirmation`, only confirmed payments count (refunds too).
 */
export function countedPayments(payments: PaymentLike[] | undefined, opts: { requireConfirmation?: boolean } = {}): { paid: number; excluded: string[] } {
  let paid = 0;
  const excluded: string[] = [];
  for (const p of payments ?? []) {
    const s = (p.status ?? "").trim().toLowerCase();
    if (s && (UNCOUNTED_PAYMENT_STATUSES as readonly string[]).includes(s)) { excluded.push(p.id ?? ""); continue; }
    if (opts.requireConfirmation && !isConfirmed(p)) { excluded.push(p.id ?? ""); continue; }
    paid += Number.isFinite(Number(p.amount)) ? Number(p.amount) : 0;
  }
  return { paid, excluded };
}

// ── Handover steps (BRD §11 a–e) ─────────────────────────────────────────────

export type HandoverStep = "a" | "b" | "c" | "d";
export const HANDOVER_STEPS: HandoverStep[] = ["a", "b", "c", "d"];
export const HANDOVER_STEP_LABELS: Record<HandoverStep, string> = {
  a: "(a) Condition", b: "(b) Features", c: "(c) Warranty and service", d: "(d) Driver training",
};
export const HANDOVER_STEPS_KEY = "settings.handoverSteps";
export const GATE_OFFICERS_KEY = "settings.gateOfficers";
export type HandoverStepsConfig = Record<HandoverStep, FinanceListItem[]>;
/** Same default as the server — REPLACE WHEN ELT ANSWERS (ELT-11-2…5 are content). */
export const DEFAULT_HANDOVER_STEPS: HandoverStepsConfig = {
  a: [
    { id: "a-dents", label: "Body checked with the customer — no dents or scratches", active: true },
    { id: "a-cracks", label: "Glass, lamps and mirrors — no cracks", active: true },
    { id: "a-interior", label: "Interior and trim checked", active: true },
  ],
  b: [
    { id: "b-features", label: "Features and controls demonstrated", active: true },
    { id: "b-accessories", label: "Fitted accessories match the deal", active: true },
  ],
  c: [
    { id: "c-warranty", label: "Warranty explained; booklet handed over", active: true },
    { id: "c-service", label: "Service intervals and plan explained", active: true },
    { id: "c-documents", label: "Keys × 2, manual and documents handed over", active: true },
  ],
  d: [
    { id: "d-training", label: "Driver training given (controls, safety, daily checks)", active: true },
  ],
};
export const readHandoverSteps = (saved: unknown): HandoverStepsConfig =>
  saved && typeof saved === "object" && HANDOVER_STEPS.every((s) => Array.isArray((saved as Record<string, unknown>)[s])) ? (saved as HandoverStepsConfig) : DEFAULT_HANDOVER_STEPS;

export interface Stamp { byId: string | null; byName: string; at: string }
export type CaptureMode = "stored" | "confirmed-not-stored";
/** The server-written handover checklist (handover.checklist). */
export interface ServerChecklist {
  items: { id: string; step: HandoverStep; label: string }[];
  answers: Record<string, Stamp & { value: "Yes" | "No" }>;
  observations?: Stamp & { text: string };
  signature?: Stamp & { mode: CaptureMode; documentId?: string; recipientName: string };
  photo?: Stamp & { mode: CaptureMode; documentId?: string };
  completedAt?: string;
  completedByName?: string;
}

/** The items a not-yet-started checklist will freeze (the active items of each step, a → d). */
export const itemsFrom = (cfg: HandoverStepsConfig) =>
  HANDOVER_STEPS.flatMap((step) => cfg[step].filter((i) => i.active).map((i) => ({ id: i.id, step, label: i.label })));

const answered = (c: ServerChecklist, step: HandoverStep) => c.items.filter((i) => i.step === step).every((i) => !!c.answers[i.id]);

export interface ChecklistView { complete: boolean; completed: boolean; next: HandoverStep | "observations" | "e" | null; missing: string[] }

/** Same as the server's checklistState. */
export function checklistView(c: ServerChecklist | undefined): ChecklistView {
  if (!c) return { complete: false, completed: false, next: "a", missing: ["not started"] };
  const missing: string[] = [];
  let next: ChecklistView["next"] = null;
  for (const s of HANDOVER_STEPS) if (!answered(c, s)) { missing.push(`${HANDOVER_STEP_LABELS[s]} not answered`); next ??= s; }
  if (!c.observations) { missing.push("observations not acknowledged"); next ??= "observations"; }
  if (!c.signature) { missing.push("(e) recipient signature missing"); next ??= "e"; }
  if (!c.photo) { missing.push("(e) recipient photo missing"); next ??= "e"; }
  return { complete: missing.length === 0, completed: missing.length === 0 && !!c.completedAt, next, missing };
}

/** Can this item be answered now (its earlier steps done, observations not yet acknowledged, not completed)? */
export function canAnswer(c: ServerChecklist | undefined, items: { id: string; step: HandoverStep }[], itemId: string): boolean {
  const item = items.find((i) => i.id === itemId);
  if (!item) return false;
  if (!c) return item.step === "a";
  if (c.completedAt || c.observations) return false;
  return HANDOVER_STEPS.slice(0, HANDOVER_STEPS.indexOf(item.step)).every((s) => answered(c, s));
}

export const captureLabel = (mode: CaptureMode | undefined) => (mode === "stored" ? "Stored" : mode === "confirmed-not-stored" ? "Confirmed — not stored (document store off)" : "Missing");

// ── Gate pass ────────────────────────────────────────────────────────────────

export interface PassLike { no?: string; redeemed?: string; voided?: { reason?: string; byName?: string; at?: string } | null }

export function passState(pass: PassLike | undefined): "Not issued" | "Issued" | "Redeemed" | "Voided" {
  if (!pass?.no) return "Not issued";
  if (pass.redeemed) return "Redeemed";
  if (pass.voided) return "Voided";
  return "Issued";
}

/** The server's refusal text for an issue, split into its reasons for the screen. */
export const reasonsOf = (message: string) =>
  message.replace(/^The gate pass cannot be (issued|redeemed):\s*/, "").split(/(?<=\.)\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean);
