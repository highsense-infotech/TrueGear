// B09 — Evolve invoice cross-check on the screens (doc 45; only when
// VITE_VS_INVOICE_CHECK is on). Pure helpers mirroring WorkShopBackend
// rules/invoiceCheck.ts and invoice.service.ts; the server decides — these
// only shape what it stored and what it refused. No React / store imports, so
// Node's test runner loads them (invoiceCheck.test.ts).

/** The server-owned record of the Evolve check, stored on the deal at invoice (never sent back by the client). */
export interface EvolveInvoiceCheck {
  verification: "verified" | "unverified";
  checkedAt?: string;
  checkedByName?: string;
  evolveDealNo?: string;
  invoiceNo?: string;
  invoiceDate?: string | null;
  readAt?: string;
  responseSha256?: string;
  totals?: { invoiceTotal: number; vat: number; finTotalDue: number; custTotalDue: number; taxedPortion: number; nonTaxedPortion: number; vatSource: string };
  /** Absent for users who cannot read Evolve 09 today (gpHidden is then true). */
  gp?: { vehicle: number; vehiclePct: number; fi: number; deal: number; total: number; totalPct: number } | null;
  gpHidden?: boolean;
  snapshotTotal?: number | null;
  difference?: number | null;
  tolerance?: number;
  totalWarning?: string | null;
  evolveError?: string;
  override?: { byId: string | null; byName: string; at: string; reason: string; invoiceNo: string; invoiceDate: string };
  verifiedAfterOverride?: { byName: string; at: string; reason: string } | null;
  lastCheck?: { at: string; byName: string; result: string; reasons: { field: string; message: string }[] };
}

export const MISMATCH_LABELS: Record<string, string> = {
  stockNo: "Stock number",
  vin: "VIN",
  arAccount: "AR account",
  customer: "Customer",
  evolveDealNo: "Evolve deal number",
  invoiceNo: "Invoice number",
};

export const mismatchLabel = (field: string | undefined) => (field && MISMATCH_LABELS[field]) || "Evolve check";

type ApiErr = { response?: { status?: number; data?: { error?: { code?: number; message?: string; field?: string; reason?: string } } } };

/** The refusal shown on the screen after "Check Evolve for invoice". */
export interface InvoiceRefusal { kind: "mismatch" | "unverifiable" | "other"; field?: string; label: string; message: string }

/** Classifies the server's answer to POST …/evolve-invoice. */
export function invoiceRefusal(err: unknown): InvoiceRefusal {
  const e = (err as ApiErr)?.response?.data?.error;
  const status = (err as ApiErr)?.response?.status ?? e?.code;
  const message = e?.message ?? (err as Error)?.message ?? "Could not record the Evolve invoice";
  if (e?.reason === "EVOLVE_UNVERIFIABLE") return { kind: "unverifiable", label: "Can't verify with Evolve", message };
  if (status === 409 && e?.field && e.field in MISMATCH_LABELS) return { kind: "mismatch", field: e.field, label: `${mismatchLabel(e.field)} does not match Evolve`, message };
  return { kind: "other", field: e?.field, label: "Not recorded", message };
}

/** What the Sale Status & Invoice card shows for a deal's stored check. */
export interface InvoiceCheckView {
  state: "none" | "verified" | "unverified";
  badge: string;
  tone: "green" | "amber" | "gray";
  canVerify: boolean;
  warning: string | null;
  reasons: { label: string; message: string }[];
}

export function invoiceCheckView(inv: EvolveInvoiceCheck | undefined, opts: { isManager: boolean; invoiced: boolean }): InvoiceCheckView {
  if (!inv) return { state: "none", badge: opts.invoiced ? "Recorded before the Evolve check" : "Not checked yet", tone: "gray", canVerify: false, warning: null, reasons: [] };
  const reasons = (inv.lastCheck?.reasons ?? []).map((r) => ({ label: mismatchLabel(r.field), message: r.message }));
  if (inv.verification === "unverified") {
    return { state: "unverified", badge: "Unverified — Evolve could not be read", tone: "amber", canVerify: opts.isManager && opts.invoiced, warning: null, reasons };
  }
  return { state: "verified", badge: "Verified with Evolve", tone: "green", canVerify: false, warning: inv.totalWarning ?? null, reasons: [] };
}

/** Override form checks (the server applies the same): invoice no., ISO date, reason ≤ 500. */
export const OVERRIDE_REASON_MAX = 500;
export function overrideErrors(f: { invoiceNo: string; invoiceDate: string; reason: string }): Record<string, string> {
  const out: Record<string, string> = {};
  if (!f.invoiceNo.trim() || f.invoiceNo.trim().length > 20) out.invoiceNo = "Enter Evolve's invoice number (20 characters at most).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.invoiceDate) || Number.isNaN(Date.parse(f.invoiceDate))) out.invoiceDate = "Enter the invoice date.";
  if (!f.reason.trim()) out.reason = "Give the reason for recording without Evolve verification.";
  else if (f.reason.length > OVERRIDE_REASON_MAX) out.reason = `At most ${OVERRIDE_REASON_MAX} characters.`;
  return out;
}

/** Short form of a SHA-256 for display. */
export const shortHash = (h: string | undefined) => (h ? `${h.slice(0, 12)}…` : "—");

/**
 * Download Invoice (B09 item 6, a display fix): the invoice date is the deal's
 * own invoiceDate (Evolve's, recorded by the server); the browser-kept
 * "sale.invoiceDates" entry is only a fallback for invoices recorded before
 * Phase 0 — as Sale Status & Invoice already shows it.
 */
export const invoiceDateOf = (deal: { id: string; invoiceDate?: string }, legacy: Record<string, string> | undefined) =>
  deal.invoiceDate ?? legacy?.[deal.id];
