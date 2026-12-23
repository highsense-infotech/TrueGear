// B13 (doc 59) — Evolve stock pull-first (only when VITE_VS_EVOLVE_STOCK_PULL=true).
// The server reads Evolve's stocked vehicles, matches them to receipts by exact VIN and
// stamps the server-owned receipt.evolveStock; these helpers read that stamp, label the
// exceptions (a)–(e) and the last pull. Pure functions (node --test).

export interface EvolveStockStamp {
  stockNo: string;
  inStockAt: string | null;
  location?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  pullId: string;
  conflict?: { reportedStockNo: string; firstReportedAt: string; lastReportedAt: string; pullId: string };
  /** B13a: numbers a manager replaced by Evolve's (oldest first). */
  history?: { stockNo: string; replacedAt: string; byId: string; reason: string }[];
}

export const stampOf = (receipt: unknown): EvolveStockStamp | null => {
  const e = receipt && typeof receipt === "object" ? (receipt as { evolveStock?: unknown }).evolveStock : null;
  return e && typeof e === "object" && typeof (e as EvolveStockStamp).stockNo === "string" && (e as EvolveStockStamp).stockNo ? (e as EvolveStockStamp) : null;
};

/** The "In Evolve stock" badge: Evolve's stocked date (else the first time TrueGear saw it) and stock no. */
export function evolveStockBadge(receipt: unknown): { label: string; date: string; stockNo: string; conflict: string | null } | null {
  const s = stampOf(receipt);
  if (!s) return null;
  return { label: "In Evolve stock", date: (s.inStockAt ?? s.firstSeenAt).slice(0, 10), stockNo: s.stockNo, conflict: s.conflict?.reportedStockNo ?? null };
}

export type ExceptionGroupKey = "notInEvolve" | "evolveOnly" | "stockNoConflict" | "duplicateVin" | "noLongerInEvolve";
export const EXCEPTION_GROUPS: { key: ExceptionGroupKey; letter: string; title: string; help: string }[] = [
  { key: "notInEvolve", letter: "a", title: "Received, not yet in Evolve stock", help: "Received in TrueGear longer ago than the grace period and not seen in Evolve stock." },
  { key: "evolveOnly", letter: "b", title: "In Evolve stock, no TrueGear receipt", help: "Evolve lists the vehicle; TrueGear has no unit with that VIN." },
  { key: "stockNoConflict", letter: "c", title: "Stock-number conflict", help: "Evolve reports another stock number for a VIN TrueGear already matched; TrueGear keeps the first one." },
  { key: "duplicateVin", letter: "d", title: "Duplicate VIN", help: "The same VIN twice in Evolve's list, or on two TrueGear units. Not matched until corrected." },
  { key: "noLongerInEvolve", letter: "e", title: "No longer in Evolve stock", help: "Matched before, missing from the last pull, and not sold in TrueGear." },
];

export interface PullRun {
  pullId: string; at: string; byId: string | null; trigger: "manual" | "schedule"; status: "ok" | "failed";
  counts: { seen: number; matched: number; new: number; exceptions: number; withoutVin: number };
  durationMs: number; error: string | null;
}
export interface ExceptionItem {
  stockNo: string | null; vin: string; trueGearStockNos?: string[]; evolveStockNo: string | null; otherEvolveStockNos?: string[];
  receivedOn?: string | null; inStockAt?: string | null; lastSeenAt?: string | null; status?: string; action: string;
}
export interface EvolveStockStatus {
  lastRun: PullRun | null; recentRuns: PullRun[]; lastSuccessfulPull: { pullId: string; at: string } | null; running: { at: string } | null;
  graceDays: number; counts: Record<ExceptionGroupKey, number>; groups: Record<ExceptionGroupKey, ExceptionItem[]>;
}

const when = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

/** One line for the last pull. */
export function pullSummary(run: PullRun | null | undefined): string {
  if (!run) return "No stock pull has run yet.";
  if (run.status === "failed") return `Last pull ${when(run.at)} failed — nothing was changed${run.error ? ` (${run.error})` : ""}.`;
  const c = run.counts;
  return `Last pull ${when(run.at)}${run.trigger === "schedule" ? " (scheduled)" : ""}: ${c.seen} in Evolve stock, ${c.matched} matched (${c.new} new), ${c.exceptions} exception(s).`;
}

// ─── B13a (doc 60) ───────────────────────────────────────────────────────────

/** The receipt's stock-number history, newest first: "EVO-1 until 2026-12-20". */
export function stockNoHistory(receipt: unknown): { stockNo: string; until: string; reason: string }[] {
  const h = stampOf(receipt)?.history;
  return (Array.isArray(h) ? h : []).map((x) => ({ stockNo: x.stockNo, until: String(x.replacedAt).slice(0, 10), reason: x.reason })).reverse();
}

export const ACCEPT_REASON_MIN = 5;
export const ACCEPT_REASON_MAX = 500;
export const acceptReasonError = (reason: string): string =>
  reason.trim().length < ACCEPT_REASON_MIN ? `Give the reason (at least ${ACCEPT_REASON_MIN} characters).` : reason.length > ACCEPT_REASON_MAX ? `The reason can be ${ACCEPT_REASON_MAX} characters at most.` : "";

/** Group (c) offers "Accept Evolve's number" to Goods Receipt approvers, for an item with both numbers. */
export const canAcceptItem = (group: ExceptionGroupKey, item: ExceptionItem, isApprover: boolean): boolean =>
  isApprover && group === "stockNoConflict" && !!item.stockNo && !!item.evolveStockNo && !!item.otherEvolveStockNos?.[0];

/** The server's refusal of the accept action, word for word (axios error or an answer with success false). */
export function serverRefusal(err: unknown): string {
  const e = err as { response?: { data?: { error?: { message?: string } } }; error?: { message?: string }; message?: string } | null | undefined;
  return e?.response?.data?.error?.message || e?.error?.message || e?.message || "Evolve's stock number was not accepted.";
}

/** A B14 gate blocker raised by the Evolve stock checks (the Readiness card then links to Evolve Stock Check). */
export const isEvolveStockBlocker = (text: string): boolean => /Evolve stock|different stock number/i.test(text);

/** The Evolve Stock Check screen entry, per module — listed only with the flag on. */
export function evolveStockScreens(enabled: boolean) {
  return enabled
    ? [{ slug: "evolve-stock-check", label: "Evolve Stock Check", summary: "Units in TrueGear and Evolve stock that do not match, from the last Evolve stock pull.", evolveApi: "06 GetAllStockedVehicles (read)", status: "ready" as const, note: "Read only: TrueGear reads Evolve's stocked vehicles, matches them by VIN and lists what does not match. Goods Receipt approvers can pull now." }]
    : [];
}
