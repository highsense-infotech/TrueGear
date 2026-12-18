// Cancel Sale screen wording (Payment › Cancel Sale).
//
// Since RN-1 F-2 an approved cancellation no longer returns a reserved
// vehicle to stock: the server releases a unit only when it was sold by the
// cancelled deal's own invoice. A reservation (a customer name on the stock
// unit) or a QC hold stays in place, and an authorised Sales Order user
// resolves it by hand (Sales Order › Reserve Vehicle). The screen therefore
// never says "back in stock" on its own: it states the stock status it has
// actually loaded from the server, or tells the user to check it.
//
// Pure functions with no imports, so they are tested directly with Node's
// test runner (cancelSaleMessages.test.ts).

/** What the server recorded about the vehicle when the cancellation was approved. */
export interface StockResolution {
  stockNo: string;
  outcome: string;
  manualResolution: boolean;
}

/** The stock unit as currently loaded from the server. */
export interface LoadedUnit {
  status: string;
  reservedFor?: string | null;
}

const MANUAL_RELEASE = "An authorised Sales Order user may need to release it manually (Sales Order › Reserve Vehicle).";
const REFUND_NOTE = "Finance must still process any refund in Evolve — nothing has been refunded.";

/** Manager decision hint shown above Approve / Reject. */
export const APPROVE_HINT =
  "Approve to cancel the sale. The vehicle is not automatically returned to stock: if it is reserved or on hold, the reservation or hold stays in place and an authorised Sales Order user may need to resolve it manually.";

/** Toast after an approval — the stock status has not been reloaded yet, so it claims nothing about availability. */
export function approvedToast(dealId: string, stockNo: string, resolution?: StockResolution | null): string {
  if (!stockNo) return `Deal ${dealId} cancelled.`;
  if (resolution?.manualResolution) {
    return `Deal ${dealId} cancelled. ${stockNo} is still reserved or on hold — ${MANUAL_RELEASE.charAt(0).toLowerCase()}${MANUAL_RELEASE.slice(1)}`;
  }
  return `Deal ${dealId} cancelled. Check the stock status of ${stockNo} before offering it to another customer.`;
}

/**
 * The "Cancelled" notice: built from the stock status loaded from the server
 * (and the server's recorded outcome when present). Only an In Stock / Demo
 * status is reported as such; anything else, or an unknown status, is a warning.
 */
export function approvedNotice(stockNo: string, unit: LoadedUnit | undefined, resolution?: StockResolution | null): { tone: "success" | "warning"; text: string } {
  if (!stockNo) return { tone: "success", text: `The sale is cancelled. ${REFUND_NOTE}` };
  if (!unit) {
    return { tone: "warning", text: `The sale is cancelled. The stock status of ${stockNo} could not be checked here — check it before offering the vehicle to another customer. ${REFUND_NOTE}` };
  }
  if (unit.status === "In Stock" || unit.status === "Demo") {
    return { tone: "success", text: `The sale is cancelled. ${stockNo} is currently ${unit.status}. ${REFUND_NOTE}` };
  }
  if (unit.status === "On Hold") {
    return { tone: "warning", text: `The sale is cancelled, but ${stockNo} is on QC hold and stays out of sellable stock until the hold is resolved.${unit.reservedFor ? ` It is still marked for “${unit.reservedFor}”. ${MANUAL_RELEASE}` : ""} ${REFUND_NOTE}` };
  }
  if (unit.status === "Reserved") {
    return { tone: "warning", text: `The sale is cancelled, but ${stockNo} is still reserved${unit.reservedFor ? ` for “${unit.reservedFor}”` : ""}. The reservation is not released automatically. ${MANUAL_RELEASE} ${REFUND_NOTE}` };
  }
  const manual = resolution?.manualResolution ? ` ${MANUAL_RELEASE}` : "";
  return { tone: "warning", text: `The sale is cancelled, but ${stockNo} is currently ${unit.status} — check it before offering the vehicle to another customer.${manual} ${REFUND_NOTE}` };
}
