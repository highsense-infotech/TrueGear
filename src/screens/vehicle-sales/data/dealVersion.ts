// B10 — the deal version check on the screens (doc 44; only when
// VITE_VS_DEAL_VERSION_CHECK is on). Pure helpers, no React / store imports,
// so Node's test runner loads them (dealVersion.test.ts).
//
// Every deal carries the `version` it was read at; the store sends it with
// each save and takes the new one from the save's answer, so its own
// back-to-back saves never collide. When the server answers 409 on the field
// "version" (someone — or a server step — changed the deal meanwhile), the
// store reloads the deal and keeps the copy that was refused: the screen
// shows the user's unsaved values next to the current ones so they can be
// re-applied. Nothing is overwritten or dropped silently.

type Rec = Record<string, unknown>;

/** The server's version-conflict answer: 409 on the field "version". */
export function isVersionConflict(err: unknown): boolean {
  const r = (err as { response?: { status?: number; data?: { error?: { code?: number; field?: string } } } })?.response;
  return (r?.status === 409 || r?.data?.error?.code === 409) && r?.data?.error?.field === "version";
}

/** Fields the server writes or returns for display — never something the user typed. */
const NOT_USER_FIELDS = new Set([
  "version", "figures", "gate", "totals", "balance", "financeOutcome", "financeHistory", "financeRequired", "financeRequirementSource", "financeRequirementReview",
  "deliveredAt", "deliveredBy", "deliveredByName", "invoiceNo", "invoiceDate", "status", "cancellationHandoff", "lineSnapshot", "dealerDiscount", "fleetCreatedBy",
]);

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export interface ConflictField { field: string; yours: string; current: string }

const show = (v: unknown): string => {
  if (v === undefined || v === null || v === "") return "—";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
};

/**
 * What the refused copy had that the reloaded deal does not: changed fields,
 * and — for payments — the payments in the refused copy that are not on the
 * deal now (P-1 never drops a stored payment, so only unsaved ones show).
 */
export function conflictDiff(rejected: Rec, current: Rec | undefined): ConflictField[] {
  const out: ConflictField[] = [];
  const cur = current ?? {};
  for (const k of Object.keys(rejected)) {
    if (NOT_USER_FIELDS.has(k)) continue;
    if (k === "payments") {
      const have = new Set((Array.isArray(cur.payments) ? cur.payments : []).map((p) => String((p as Rec).id)));
      const missing = (Array.isArray(rejected.payments) ? rejected.payments : []).filter((p) => !have.has(String((p as Rec).id)));
      if (missing.length) out.push({ field: "payments", yours: missing.map((p) => `${String((p as Rec).id)} (${show((p as Rec).amount)})`).join(", "), current: "not recorded" });
      continue;
    }
    if (!same(rejected[k], cur[k])) out.push({ field: k, yours: show(rejected[k]), current: show(cur[k]) });
  }
  return out;
}
