// B01 — quote state machine and deal from the accepted quote (doc 41; only
// when VITE_VS_QUOTE_DEAL_RULES is on). Pure helpers the Quotation and Sale
// Details screens use to show what the server will allow: they mirror
// WorkShopBackend rules/quoteDeal.ts. The server decides — these only keep the
// screens from offering what it would refuse. No React, no store imports, so
// Node's test runner loads them directly (quoteRules.test.ts).

import { readFinanceList, type FinanceListItem } from "./financeDetails.ts";
import type { LineSnapshot } from "./quoteTotals.ts";

export type QuoteStatusName = "Draft" | "Awaiting approval" | "Sent" | "Viewed" | "Accepted" | "Changes requested" | "Rejected" | "Superseded";

export interface QuotePromotion { code: string; name: string; amount: number }

/** The fields of a quote version these helpers read (a structural subset of store.ts Quote). */
export interface QuoteLike {
  id: string;
  version: number;
  status: string;
  date: string;
  enquiryId: string;
  customerId: string;
  stockNo: string;
  vehiclePrice: number;
  discount: number;
  accessories: string[];
  fi: string[];
  maintenance: string;
  tradeIn: unknown;
  deposit: number;
  promotion?: QuotePromotion | null;
  approvalRequestedBy?: string | null;
  approvalRequestedRole?: string | null;
  issuedBy?: { id?: string | null; role?: string | null; superAdmin?: boolean } | null;
  approvalDecision?: { decision?: string; decidedBy?: string | null; decidedByName?: string; requestedBy?: string | null; effectiveDiscount?: number } | null;
  /** B05: frozen priced lines (absent on versions issued before B05). */
  lineSnapshot?: LineSnapshot | null;
  /** B05a (server-written): the last day it can be accepted, frozen when the version was issued. */
  validUntil?: string;
}

export interface DealLike { quoteId: string; quoteVersion: number; status: string; id: string }

export interface LimitRow { role: string; maxPct: string | number; maxAmount: string | number }

/** Client-requested status changes (same table as the server). Superseded is set by the server. */
export const QUOTE_TRANSITIONS: Record<QuoteStatusName, readonly QuoteStatusName[]> = {
  Draft: ["Sent", "Awaiting approval"],
  "Awaiting approval": ["Sent", "Rejected"],
  Sent: ["Viewed", "Accepted", "Changes requested"],
  Viewed: ["Accepted", "Changes requested"],
  "Changes requested": ["Sent"],
  Accepted: [],
  Rejected: [],
  Superseded: [],
};

/**
 * B01a: days a quote can be accepted — the setting settings.quoteValidityDays,
 * a whole number from 1 to 90, default 14 (REPLACE WHEN ELT ANSWERS). Same
 * rule on the server (rules/quoteDeal.ts).
 */
export const QUOTE_VALIDITY_KEY = "settings.quoteValidityDays";
export const DEFAULT_QUOTE_VALIDITY_DAYS = 14;
export const QUOTE_VALIDITY_RANGE = { min: 1, max: 90 } as const;
/** @deprecated B01 name of the default. */
export const QUOTE_VALID_DAYS = DEFAULT_QUOTE_VALIDITY_DAYS;
const validDays = (v: unknown) => Number.isInteger(v) && (v as number) >= QUOTE_VALIDITY_RANGE.min && (v as number) <= QUOTE_VALIDITY_RANGE.max;
export const resolveValidityDays = (saved: unknown) => (validDays(saved) ? (saved as number) : DEFAULT_QUOTE_VALIDITY_DAYS);
/** The Settings field: a whole number from 1 to 90, or why not. */
export function parseValidityDays(text: string): { days: number } | { error: string } {
  const n = Number(text.trim());
  return text.trim() && validDays(n) ? { days: n } : { error: `A whole number of days from ${QUOTE_VALIDITY_RANGE.min} to ${QUOTE_VALIDITY_RANGE.max}` };
}
export const FALLBACK_LIMIT_ROLE = "Sales Executive";

// ── Versions ──────────────────────────────────────────────────────────────────

export const quoteKey = (q: Pick<QuoteLike, "id" | "version">) => `${q.id}-v${q.version}`;

/** Highest version number stored for this quote id. */
export const latestVersion = (all: Pick<QuoteLike, "id" | "version">[], id: string) =>
  Math.max(0, ...all.filter((x) => x.id === id).map((x) => x.version));

export const isLatest = (q: Pick<QuoteLike, "id" | "version">, all: Pick<QuoteLike, "id" | "version">[]) => q.version >= latestVersion(all, q.id);

/** A deal that is not Cancelled, made from any version of this quote id. */
export const liveDealFor = (quoteId: string, deals: DealLike[]) => deals.find((d) => d.quoteId === quoteId && d.status !== "Cancelled");

export interface VersionState {
  /** Content may change (Draft, latest version). */
  editable: boolean;
  /** Accepted: final and locked. */
  locked: boolean;
  /** Superseded, Rejected or an older revision: view only. */
  readOnly: boolean;
  /** Only a Draft may be deleted. */
  canDelete: boolean;
  /** A short label for the screen, or "". */
  label: string;
}

export function versionState(q: Pick<QuoteLike, "id" | "version" | "status">, all: Pick<QuoteLike, "id" | "version">[]): VersionState {
  const latest = isLatest(q, all);
  const locked = q.status === "Accepted";
  const readOnly = q.status === "Superseded" || q.status === "Rejected" || !latest;
  return {
    editable: q.status === "Draft" && latest,
    locked,
    readOnly,
    canDelete: q.status === "Draft",
    label: locked ? "Locked" : readOnly ? "Read only" : "",
  };
}

/** Can the screen ask the server for this status change? */
export function canMove(q: Pick<QuoteLike, "id" | "version" | "status">, to: QuoteStatusName, all: Pick<QuoteLike, "id" | "version">[]): boolean {
  if (!isLatest(q, all)) return false;
  return (QUOTE_TRANSITIONS[q.status as QuoteStatusName] ?? []).includes(to);
}

// ── Validity ──────────────────────────────────────────────────────────────────

export function validUntil(date: string, days: number = DEFAULT_QUOTE_VALIDITY_DAYS): string {
  const t = Date.parse(`${(date ?? "").slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t + days * 86_400_000).toISOString().slice(0, 10) : "";
}

/** B05a: the frozen validUntil when the version has one; older versions: date + the setting (as before). */
export const validUntilOf = (q: Pick<QuoteLike, "date" | "validUntil">, days: number = DEFAULT_QUOTE_VALIDITY_DAYS) => q.validUntil || validUntil(q.date, days);

export const isExpired = (q: Pick<QuoteLike, "date" | "validUntil">, today: string, days: number = DEFAULT_QUOTE_VALIDITY_DAYS) => {
  const until = validUntilOf(q, days);
  return !!until && today > until;
};

// ── Promotion and limit (06-006, 06-013) ─────────────────────────────────────

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** The promotion picked on New Quote, as stored on the quote (own field). */
export function promotionSnapshot(code: string, incentives: { code: string; name: string; amount: number }[]): QuotePromotion | null {
  const p = incentives.find((x) => x.code === code);
  return p ? { code: p.code, name: p.name, amount: p.amount } : null;
}

export const promotionAmount = (q: Pick<QuoteLike, "promotion">) => n(q.promotion?.amount);

/** Dealer discount + promotion: what counts against the discount limit. */
export const effectiveDiscount = (q: Pick<QuoteLike, "discount" | "promotion">) => n(q.discount) + promotionAmount(q);

export function limitFor(limits: LimitRow[], role: string): LimitRow | undefined {
  const r = role.trim().toLowerCase();
  return limits.find((l) => String(l.role).trim().toLowerCase() === r)
    ?? limits.find((l) => String(l.role).trim().toLowerCase() === FALLBACK_LIMIT_ROLE.toLowerCase());
}

export function permitted(limit: LimitRow, price: number): number {
  const byPct = price > 0 ? (price * n(limit.maxPct)) / 100 : 0;
  const cap = n(limit.maxAmount);
  return Math.min(byPct, cap > 0 ? cap : byPct);
}

export type Clearance = { cleared: true; basis: string } | { cleared: false; message: string; legacy: boolean };

/**
 * Same rule as the server (quoteClearance): within the issuer's limit (a
 * version issued before B01 has no issuer stamp → the requester's role, else
 * the Sales Executive row), or an Approved decision on this exact version for
 * this discount, by someone other than the requester. The server also accepts
 * an Approved approval record, which the screen cannot see — so "not cleared"
 * here can still be cleared there; "cleared" here always is.
 */
export function quoteClearance(q: QuoteLike, limits: LimitRow[]): Clearance {
  const eff = effectiveDiscount(q);
  const price = n(q.vehiclePrice);
  if (q.issuedBy?.superAdmin) return { cleared: true, basis: "issued by a Super Admin" };
  const role = q.issuedBy?.role || q.approvalRequestedRole || FALLBACK_LIMIT_ROLE;
  const limit = limitFor(limits, role);
  if (!limit || eff <= permitted(limit, price) + 0.005) return { cleared: true, basis: `within the ${limit?.role ?? role} limit` };
  const d = q.approvalDecision;
  if (d?.decision === "Approved" && Math.abs(n(d.effectiveDiscount) - eff) < 0.005 && d.decidedBy && d.decidedBy !== (d.requestedBy || q.approvalRequestedBy)) {
    return { cleared: true, basis: `approved by ${d.decidedByName || "an approver"}` };
  }
  const legacy = !q.issuedBy && !q.approvalDecision;
  return {
    cleared: false,
    legacy,
    message: legacy
      ? `${q.id} v${q.version} was issued before the quote rules with a discount (with promotion) above the ${limit.role} limit and no recorded approval. Save a new revision and get the discount approved before a deal can be created.`
      : `${q.id} v${q.version}: the discount with promotion is above the ${limit.role} limit and has no recorded approval. Save a new revision and get it approved.`,
  };
}

/** Print / share only an issued, cleared, live version (B01 item 4). */
export function canPrintQuote(q: QuoteLike, all: Pick<QuoteLike, "id" | "version">[], limits: LimitRow[]): boolean {
  if (["Draft", "Awaiting approval", "Rejected", "Superseded"].includes(q.status)) return false;
  if (!isLatest(q, all)) return false;
  return quoteClearance(q, limits).cleared;
}

// ── Deal from the accepted quote ─────────────────────────────────────────────

/** The values the server copies onto the new deal (rules/quoteDeal.ts copiedValues). */
export function dealValuesFrom(q: QuoteLike) {
  return {
    vehiclePrice: n(q.vehiclePrice),
    discount: effectiveDiscount(q),
    promotion: q.promotion ?? null,
    accessories: q.accessories ?? [],
    fi: q.fi ?? [],
    maintenance: q.maintenance ?? "",
    tradeIn: q.tradeIn ?? null,
    deposit: n(q.deposit),
    // B05: the dealer discount alone (the promotion is counted once) and the frozen snapshot.
    dealerDiscount: n(q.discount),
    lineSnapshot: q.lineSnapshot ?? null,
  };
}

/**
 * B01a: a fleet line the server would refuse — the creator needs Sales Order
 * approve, and the discount must be within their own limit (no fleet approval
 * route yet). A Super Admin (no limit row) has no limit. Null = allowed.
 */
export function fleetLineProblem(price: number, discount: number, limit: LimitRow | undefined, canApprove: boolean): string | null {
  if (!canApprove) return "Only a role with the Sales Order approve right can create a fleet deal";
  if (limit && discount > permitted(limit, price) + 0.005) return `A discount above your ${limit.role} limit (${Math.round(permitted(limit, price))}) cannot be approved for fleet deals yet`;
  return null;
}

export type DealBlock = { ok: true } | { ok: false; message: string };

/**
 * Can Sale Details create a deal from this version? Latest, Accepted, cleared,
 * no live deal for the quote, and no pre-B01 promotion the server cannot price.
 */
export function dealBlock(q: QuoteLike, all: QuoteLike[], deals: DealLike[], limits: LimitRow[], metaPromotion?: string): DealBlock {
  if (q.status !== "Accepted") return { ok: false, message: `${q.id} v${q.version} is ${q.status}, not Accepted.` };
  if (!isLatest(q, all)) return { ok: false, message: `${q.id} v${q.version} is not the latest revision.` };
  const live = liveDealFor(q.id, deals);
  if (live) return { ok: false, message: `${q.id} already has deal ${live.id}.` };
  if (metaPromotion && !q.promotion) {
    return { ok: false, message: `${q.id} v${q.version} has a promotion recorded before the quote rules (${metaPromotion}). Save a new revision of the quote.` };
  }
  const c = quoteClearance(q, limits);
  return c.cleared ? { ok: true } : { ok: false, message: c.message };
}

/** Accepted versions Sale Details lists: the latest of each quote, without a live deal. */
export const acceptedForDeal = <Q extends QuoteLike>(all: Q[], deals: DealLike[]) =>
  all.filter((q) => q.status === "Accepted" && isLatest(q, all) && !liveDealFor(q.id, deals));

/**
 * Local copies of the earlier live versions as the server stores them after a
 * new revision is saved (it supersedes them in the same save). The screen
 * shows these without sending them back.
 */
export function supersededLocally<Q extends QuoteLike>(all: Q[], id: string, newVersion: number): Q[] {
  return all
    .filter((x) => x.id === id && x.version < newVersion && x.status !== "Superseded" && x.status !== "Rejected")
    .map((x) => ({ ...x, status: "Superseded" }));
}

// ── Application (doc 27 C-10) ────────────────────────────────────────────────

export const QUOTE_APPLICATIONS_KEY = "settings.quoteApplications";
/** B01a: the list starts EMPTY; the Application field is hidden until an admin adds an entry. Same as the server. */
export const DEFAULT_QUOTE_APPLICATIONS: FinanceListItem[] = [];
export const APPLICATION_LABEL_MAX = 80;

export const readApplications = (value: unknown) => (Array.isArray(value) ? readFinanceList(value, []) : DEFAULT_QUOTE_APPLICATIONS);
export const activeApplications = (list: FinanceListItem[]) => list.filter((a) => a.active).map((a) => a.label);
