// VIN / engine-number correction and Won correction (doc 35, B02b). Pure
// helpers mirroring the server rules — the server decides. Used only when
// VITE_VS_RECEIVING_RULES (identity) and VITE_VS_CRM_RULES (Won) are on.

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/i;

export interface PendingRequest { id: string; requestedBy: string | null; requestedByName: string; [k: string]: unknown }
export interface CorrectionState { pending: PendingRequest | null; history: Record<string, unknown>[] }

export function correctionOf(v: unknown): CorrectionState {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { pending: null, history: [] };
  const o = v as Partial<CorrectionState>;
  return { pending: o.pending ?? null, history: Array.isArray(o.history) ? o.history : [] };
}

/** Who may decide: the right holder, never the requester (Super Admin included). */
export function decideBlock(state: CorrectionState, me: string, hasRight: boolean): string | null {
  if (!state.pending) return "Nothing is waiting for a decision.";
  if (!hasRight) return "Deciding needs the approve right.";
  if (state.pending.requestedBy && state.pending.requestedBy === me) return "You requested this — another approver must decide it.";
  return null;
}

// ── VIN / engine number ──────────────────────────────────────────────────────

export interface IdentityForm { field: "vin" | "engineNo"; value: string; reason: string; evidence: string }
export const emptyIdentity = (): IdentityForm => ({ field: "vin", value: "", reason: "", evidence: "" });

/** Evolve holds the identity once the unit is Sold, invoiced or has a gate pass (the server checks again). */
export const identityLocked = (unit: { status: string }, ctx: { invoiced?: boolean; gatePass?: boolean }) =>
  unit.status === "Sold" || !!ctx.invoiced || !!ctx.gatePass;

export function identityErrors(f: IdentityForm, current: { vin: string; engineNo: string }): Record<string, string> {
  const e: Record<string, string> = {};
  const v = f.value.trim().toUpperCase();
  if (!v) e.value = "Enter the corrected value";
  else if (f.field === "vin" && !VIN_RE.test(v)) e.value = "VIN must be 17 characters (no I, O or Q)";
  else if (v === (f.field === "vin" ? current.vin : current.engineNo).toUpperCase()) e.value = "That is already the vehicle's value";
  if (f.reason.trim().length < 10) e.reason = "Give the reason (at least 10 characters)";
  if (f.evidence.trim().length < 5) e.evidence = "Describe the evidence (e.g. photo of the VIN plate)";
  return e;
}

export const identityBody = (f: IdentityForm) => ({ field: f.field, value: f.value.trim().toUpperCase(), reason: f.reason.trim(), evidence: f.evidence.trim() });

// ── Won correction ───────────────────────────────────────────────────────────

export const WON_TARGETS = ["New", "Contacted", "Qualified", "Test Drive", "Quoted", "Negotiation", "Lost"] as const;
export interface WonForm { targetStatus: string; reason: string; lostReason: string; competitor: string; note: string }
export const emptyWon = (): WonForm => ({ targetStatus: "", reason: "", lostReason: "", competitor: "", note: "" });

/** A correction is offered only on a Won enquiry without an invoiced deal (the server checks again). */
export const canRequestWon = (enquiry: { status: string }, invoiced: boolean) => enquiry.status === "Won" && !invoiced;

export function wonErrors(f: WonForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (!(WON_TARGETS as readonly string[]).includes(f.targetStatus)) e.targetStatus = "Choose the stage it should be in";
  if (f.reason.trim().length < 10) e.reason = "Give the reason (at least 10 characters)";
  if (f.targetStatus === "Lost") {
    if (!f.lostReason) e.lostReason = "Choose the lost reason";
    if (!f.competitor.trim()) e.competitor = "Choose the competitor (or Other / Unknown)";
    if (f.note.trim().length < 10) e.note = "Add a note (at least 10 characters)";
  }
  return e;
}

export const wonBody = (f: WonForm) => ({
  targetStatus: f.targetStatus,
  reason: f.reason.trim(),
  ...(f.targetStatus === "Lost" ? { lost: { reason: f.lostReason, competitor: f.competitor.trim(), note: f.note.trim() } } : {}),
});
