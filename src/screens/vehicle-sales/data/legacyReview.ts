// Legacy finance-requirement review (B04, doc 22; only when VITE_VS_LEGACY_REVIEW
// is on). Pure helpers shared by the review queue and the review panel on the
// deal: who may do what, form checks, labels. They mirror the server rules
// (WorkShopBackend rules/legacyReview.ts); the server decides — these only
// catch mistakes before sending. Nothing here classifies a deal or pre-fills
// a classification.

export type Classification = "required" | "not_required" | "investigation";
export type ReviewState = "proposed" | "approved" | "rejected" | "investigation";

export interface ReviewEntry {
  id: string;
  action: string;
  at: string;
  actorId: string | null;
  actorName: string;
  [k: string]: unknown;
}

export interface LegacyReviewRecord {
  state: ReviewState | null;
  current: ({ id: string; classification: Classification; reason: string; proposedBy: string | null; proposedByName: string; evidence: Record<string, unknown>[] } & Record<string, unknown>) | null;
  history: ReviewEntry[];
  correction: ({ id: string; state: "pending" | "applied" | "rejected"; classification: Classification; requestedBy: string | null; approvals: { by: string; byName: string }[] } & Record<string, unknown>) | null;
  followUp: ({ open: boolean; reason: string } & Record<string, unknown>) | null;
}

interface DealLike { financeRequired?: unknown; status?: string; financeRequirementReview?: unknown }

/** Legacy = stored financeRequired missing, null or invalid (doc 22 §1.1). */
export const isLegacyDeal = (d: DealLike) => typeof d.financeRequired !== "boolean";
/** Cancelled / Delivered deals are not reviewed (listed for information only). */
export const isExcluded = (d: DealLike) => d.status === "Cancelled" || d.status === "Delivered";
/** Show the review panel: a legacy deal, or one with a review history (approved / corrected). */
export const showsReview = (d: DealLike) => isLegacyDeal(d) || !!d.financeRequirementReview;

export function reviewOf(d: DealLike): LegacyReviewRecord {
  const r = d.financeRequirementReview as Partial<LegacyReviewRecord> | undefined;
  return { state: r?.state ?? null, current: r?.current ?? null, history: Array.isArray(r?.history) ? r!.history : [], correction: r?.correction ?? null, followUp: r?.followUp ?? null };
}

// ── Rights (doc 22 §3.1 defaults — the server enforces the same matrix) ─────

export interface LegacyRights {
  isSuperAdmin: boolean;
  soView: boolean; soEdit: boolean; soApprove: boolean; paymentApprove: boolean; settingsApprove: boolean;
}

export function legacyAllows(r: LegacyRights) {
  const sa = r.isSuperAdmin;
  return {
    view: sa || r.soView || r.soEdit || r.soApprove,
    backlog: sa || r.soApprove || r.paymentApprove,
    snapshot: sa || r.soEdit || r.soApprove,
    propose: sa || r.soEdit || r.soApprove,
    proposeNotRequired: sa || r.soApprove,
    /** Documented judgement counts only from a manager (Sales Order › approve). */
    judgement: sa || r.soApprove,
    decide: !sa && r.paymentApprove,
    correctionRequest: !sa && r.soApprove,
    correctionDecide: !sa && r.settingsApprove,
  };
}

// ── Evidence (doc 22 §2) ─────────────────────────────────────────────────────

export interface EvidenceOption { value: string; label: string; supports: "required" | "not_required" | null; strong: boolean }

/** Strong / moderate document types for an external reference. */
export const EVIDENCE_OPTIONS: EvidenceOption[] = [
  { value: "otp_no_finance", label: "Signed offer to purchase — cash / fleet lease, no finance", supports: "not_required", strong: true },
  { value: "full_payment_confirmed", label: "Full payment without finance, confirmed by Finance", supports: "not_required", strong: true },
  { value: "fleet_contract_no_finance", label: "Fleet sale: Evolve fleet deal / fleet contract, no finance", supports: "not_required", strong: true },
  { value: "bank_letter", label: "Bank approval / decline letter", supports: "required", strong: true },
  { value: "finance_contract", label: "Finance contract", supports: "required", strong: true },
  { value: "finance_application_signed", label: "Finance application signed by the customer", supports: "required", strong: true },
  { value: "otp_finance", label: "Signed offer to purchase — bank finance", supports: "required", strong: true },
  { value: "fleet_flag_only", label: "Fleet flag on the deal (moderate — not enough alone)", supports: "not_required", strong: false },
];

/** Context the reviewer may note — editable, never evidence (doc 22 §2.1). */
export const INDICATOR_OPTIONS = [
  { value: "enquiry_payment_method", label: "Enquiry payment method — editable, not evidence" },
  { value: "legacy_finance_status", label: "Legacy finance status — browser-written, not evidence" },
  { value: "finance_application_form", label: "Finance application form — editable, not evidence" },
  { value: "timeline_note", label: "Timeline note — editable, not evidence" },
  { value: "typed_payment", label: "Payment typed into TrueGear — not evidence" },
];

export interface ExternalRef { type: string; system: string; reference: string; documentDate: string; checkedBy: string }
export interface ProposalForm {
  classification: Classification | "";
  reason: string;
  externals: ExternalRef[];
  snapshotIds: string[];
  judgement: string;
  indicators: { type: string; note: string }[];
  owner: string;
  dueDate: string;
  questions: string;
}

export const emptyProposal = (): ProposalForm => ({ classification: "", reason: "", externals: [], snapshotIds: [], judgement: "", indicators: [], owner: "", dueDate: "", questions: "" });
export const emptyExternal = (): ExternalRef => ({ type: "", system: "", reference: "", documentDate: "", checkedBy: "" });

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Evidence items as the server expects them (documents are not offered while the store is off). */
export function evidenceOf(f: ProposalForm): Record<string, unknown>[] {
  return [
    ...f.externals.map((e) => ({ kind: "external", type: e.type, system: e.system.trim(), reference: e.reference.trim(), documentDate: e.documentDate, checkedBy: e.checkedBy.trim() })),
    ...f.snapshotIds.map((snapshotId) => ({ kind: "evolve09", snapshotId })),
    ...(f.judgement.trim() ? [{ kind: "judgement", note: f.judgement.trim() }] : []),
    ...f.indicators.filter((i) => i.type).map((i) => ({ kind: "indicator", type: i.type, ...(i.note.trim() ? { note: i.note.trim() } : {}) })),
  ];
}

const strongFor = (f: ProposalForm, dir: "required" | "not_required") =>
  f.externals.some((e) => EVIDENCE_OPTIONS.find((o) => o.value === e.type && o.supports === dir && o.strong));

/** Form checks before a proposal (or correction request) is sent. Empty object = fine. */
export function proposalErrors(f: ProposalForm, rights: LegacyRights, today: string, opts: { correction?: boolean } = {}): Record<string, string> {
  const can = legacyAllows(rights);
  const e: Record<string, string> = {};
  if (!f.classification) e.classification = "Choose a classification";
  else if (opts.correction && f.classification === "investigation") e.classification = "A correction sets required or not required";
  else if (f.classification === "not_required" && !can.proposeNotRequired) e.classification = "Only Sales Order › approve may propose \"finance not required\"";
  if (f.reason.trim().length < 10) e.reason = "Give the reason (at least 10 characters)";
  f.externals.forEach((x, i) => {
    if (!x.type) e[`ext.${i}.type`] = "Choose the document type";
    if (x.system.trim().length < 2) e[`ext.${i}.system`] = "Name the system or filing location";
    if (!x.reference.trim()) e[`ext.${i}.reference`] = "Enter the document number";
    if (!DAY.test(x.documentDate)) e[`ext.${i}.documentDate`] = "Enter the document date";
    if (x.checkedBy.trim().length < 2) e[`ext.${i}.checkedBy`] = "Who checked it?";
  });
  if (f.judgement.trim() && !can.judgement) e.judgement = "A documented judgement counts only from a manager";
  else if (f.judgement.trim() && f.judgement.trim().length < 20) e.judgement = "Describe the judgement (at least 20 characters)";
  if (f.classification === "not_required" && !strongFor(f, "not_required")) {
    e.evidence = "\"Not required\" needs a strong item: signed OTP, Finance-confirmed full payment, or fleet contract with no finance. Indicators are not evidence.";
  }
  if (f.classification === "required" && !strongFor(f, "required") && !(f.judgement.trim() && can.judgement)) {
    e.evidence = "\"Required\" needs a strong item (bank letter, finance contract, signed application) or a manager's documented judgement.";
  }
  if (f.classification && f.classification !== "investigation" && strongFor(f, "required") && strongFor(f, "not_required")) {
    e.evidence = "The evidence conflicts — classify as investigation.";
  }
  if (opts.correction && evidenceOf(f).length === 0) e.evidence = "A correction needs evidence";
  if (f.classification === "investigation") {
    if (!f.owner) e.owner = "Choose the investigation owner";
    if (!DAY.test(f.dueDate)) e.dueDate = "Enter the due date";
    else if (f.dueDate < today) e.dueDate = "The due date cannot be in the past";
    if (f.questions.trim().length < 10) e.questions = "List the open questions (at least 10 characters)";
  }
  return e;
}

/** The request body for POST …/proposal. */
export function proposalBody(f: ProposalForm) {
  return {
    classification: f.classification as Classification,
    reason: f.reason.trim(),
    evidence: evidenceOf(f),
    ...(f.classification === "investigation" ? { investigation: { owner: f.owner, dueDate: f.dueDate, questions: f.questions.trim() } } : {}),
  };
}

// ── Decisions and corrections ────────────────────────────────────────────────

/** Can `me` decide the open proposal? Never the proposer (DEC-7), never Super Admin (L-3). */
export function decideBlock(review: LegacyReviewRecord, me: string, rights: LegacyRights): string | null {
  if (review.state !== "proposed" || !review.current) return "There is no open proposal.";
  if (rights.isSuperAdmin) return "Super Admin may view and propose, not approve (ELT L-3).";
  if (!rights.paymentApprove) return "Deciding needs Payment › approve.";
  if (review.current.proposedBy && review.current.proposedBy === me) return "You proposed this — another approver must decide it.";
  return null;
}

/** Can `me` approve / reject the pending correction? Not the requester or the original proposer; not twice. */
export function correctionBlock(review: LegacyReviewRecord, me: string, rights: LegacyRights, dealStatus?: string): string | null {
  const c = review.correction;
  if (!c || c.state !== "pending") return "There is no correction waiting.";
  if (dealStatus === "Cancelled") return "The deal is Cancelled — its classification can no longer be corrected."; // B04a
  if (rights.isSuperAdmin) return "Super Admin may not approve corrections (ELT L-3).";
  if (!rights.settingsApprove) return "Approving a correction needs Settings › approve.";
  if (c.requestedBy && c.requestedBy === me) return "You requested this correction — two other approvers must approve it.";
  if (review.current?.proposedBy && review.current.proposedBy === me) return "You proposed the classification being corrected.";
  const approvedBy = (review.current?.decision as { by?: string } | undefined)?.by;
  if (approvedBy && approvedBy === me) return "You approved the classification being corrected."; // B04a
  if ((c.approvals ?? []).some((a) => a.by === me)) return "You have already approved — a second, different approver is needed.";
  return null;
}

export const CLASSIFICATION_LABEL: Record<Classification, string> = { required: "Finance required", not_required: "Finance not required", investigation: "Investigation" };
export const STATE_LABEL: Record<string, string> = { unreviewed: "Not reviewed", proposed: "Proposed", approved: "Approved", rejected: "Rejected", investigation: "Under investigation" };
export const ACTION_LABEL: Record<string, string> = {
  evolve_snapshot: "Evolve 09 read", proposed: "Proposed", approved: "Approved", rejected: "Rejected", investigation_opened: "Investigation opened",
  correction_requested: "Correction requested", correction_endorsed: "Correction approved (1st)", correction_rejected: "Correction rejected", corrected: "Corrected",
};

/** Snapshots taken on the deal (server-read, never typed). */
export interface SnapshotView { id: string; at: string; by: string; dealNo?: string; dealType?: string; financeHouse?: string; invoiceNo?: string | null }
export function snapshotsOf(review: LegacyReviewRecord): SnapshotView[] {
  return review.history.filter((h) => h.action === "evolve_snapshot").map((h) => ({ ...(h.snapshot as Omit<SnapshotView, "id" | "at" | "by">), id: h.id, at: h.at, by: h.actorName }));
}

/** The server's refusal message from an API error, or `fallback`. */
export const errorOf = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? fallback;
export const statusOf = (err: unknown) => (err as { response?: { status?: number } })?.response?.status;
