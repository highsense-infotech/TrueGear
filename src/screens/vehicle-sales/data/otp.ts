// B11a — offer to purchase (OTP) on the screens (doc 46; only when
// VITE_VS_OTP_REQUIRED is on). Pure helpers mirroring WorkShopBackend
// rules/otp.ts; the server decides — these only shape what it stored and
// say why a step will be refused. No React / store imports, so Node's test
// runner loads them (otp.test.ts). No printed OTP (14-011 waits for ELT).

/** The OTP the server froze at issue (server-owned on the deal; never sent back by the client). */
export interface DealOtp {
  no: string;
  status: "Issued" | "Customer signed" | "Cancelled";
  dealId: string;
  issuedAt: string;
  issuedByName: string;
  customer: { id: string | null; name: string | null; type: string | null; arAccount: string | null };
  vehicle: { stockNo: string | null; vin: string | null; make: string | null; model: string | null; year: number | null; colour: string | null };
  figures: { source: string | null; noSnapshot: boolean; label: string | null; total: number | null; netTradeIn: number | null; payable: number | null };
  snapshot: { vehiclePrice: number; dealerDiscount: number; promotionAmount: number | null; vatPct: number; lines: { type?: string; name?: string; code?: string; unitPrice?: number; qty?: number; vatable?: boolean }[]; tradeInValue: number; settlement: number } | null;
  totals: { total?: number; vat?: number; subtotal?: number } | null;
  deposit: number | null;
  tradeIn: Record<string, unknown> | null;
  financeRequired: boolean | null;
  fleet: boolean;
  signed?: { confirmedAt: string; confirmedByName: string; stored: false; note: string };
  cancelled?: { at: string; byName: string; reason: string; automatic: boolean };
}

type WithOtp = { otp?: DealOtp | null; otpHistory?: DealOtp[]; status?: string; financeStatus?: string };

export const liveOtp = (d: WithOtp | undefined): DealOtp | null => (d?.otp && d.otp.status !== "Cancelled" ? d.otp : null);

/** The same reasons the server gives (rules/otp.ts), shown before the step is tried. */
export const OTP_FINANCE_REASON = "Issue the offer to purchase (OTP) before marking finance submitted to the bank.";
export const otpPushReason = (dealId: string) => `OTP required: issue the offer to purchase for ${dealId} before sending the sale to Evolve.`;

/** "OTP required" notice text for a step, or null when the step is not blocked by the OTP rule. */
export function otpGate(deal: WithOtp & { id: string }, step: "finance" | "push", signedRequired = false): string | null {
  const live = liveOtp(deal);
  if (!live) return step === "finance" ? OTP_FINANCE_REASON : otpPushReason(deal.id);
  // B06 Part 1: with settings.otpSignedRequired (default true) the OTP must be marked customer-signed.
  if (signedRequired && live.status !== "Customer signed") {
    return step === "finance"
      ? `Offer to purchase ${live.no} is issued but not yet marked signed by the customer — mark it signed before finance is submitted to the bank.`
      : `OTP required: mark the offer to purchase signed by the customer for ${deal.id} before sending the sale to Evolve.`;
  }
  return null;
}

/** B06 Part 1: settings.otpSignedRequired — true unless saved as false (REPLACE WHEN ELT ANSWERS). */
export const OTP_SIGNED_REQUIRED_KEY = "settings.otpSignedRequired";
export const resolveOtpSignedRequired = (saved: unknown) => saved !== false;

/** B06 Part 1: closing the Finance follow-up (Payment approve; a note; the server decides). */
export const FOLLOW_UP_NOTE_MAX = 1000;
export const followUpNoteError = (note: string) =>
  !note.trim() ? "Give the resolution note." : note.length > FOLLOW_UP_NOTE_MAX ? `At most ${FOLLOW_UP_NOTE_MAX} characters.` : "";

/** What the OTP panel offers (the server re-checks rights and state). */
export function otpActions(deal: WithOtp, rights: { salesOrder: boolean; manager: boolean }) {
  const live = liveOtp(deal);
  const closed = deal.status === "Cancelled" || deal.status === "Cancellation requested";
  return {
    canIssue: rights.salesOrder && !live && !closed,
    canMarkSigned: rights.salesOrder && !!live && live.status === "Issued",
    canCancel: rights.manager && !!live,
  };
}

export const OTP_REASON_MAX = 500;
export const otpCancelReasonError = (reason: string) =>
  !reason.trim() ? "Give the reason for cancelling the offer to purchase." : reason.length > OTP_REASON_MAX ? `At most ${OTP_REASON_MAX} characters.` : "";

/** The frozen figure line for the on-screen view ("no snapshot" when the server used its legacy figure). */
export const otpFigureLabel = (o: DealOtp) => (o.figures.noSnapshot ? "Server legacy figure (no snapshot)" : "From the deal's line snapshot");
