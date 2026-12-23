// B06 — arrival QC enforced, on the screens (doc 47; only when VITE_VS_QC_ENFORCED
// is on). Pure helpers mirroring WorkShopBackend rules/qc.ts; the server
// decides (statuses, holds, rights) — these shape the request and what is
// shown. No React / store imports, so Node's test runner loads them (qc.test.ts).

export type Rating = "Pass" | "Conditional" | "Fail";
export interface QcItem { id: string; category: string; label: string; field: string; required: boolean }

export const AWAITING_QC = "Awaiting QC";

/** The server QC endpoint accepts a vehicle awaiting QC or on hold (re-inspection) — the form opens directly. */
export const canInspect = (status: string) => status === AWAITING_QC || status === "On Hold";

/** B06a: a unit on sale (In Stock / Demo / Reserved) may be inspected on request ("Run QC inspection"); the server refuses after sale. */
export const canRunInspection = (status: string) => status === "In Stock" || status === "Demo" || status === "Reserved";

/** B06a: a hold with no server-recorded inspector (set before B06). */
export const OLDER_HOLD_LABEL = "older hold, no inspector recorded";

/** The request body for POST /stock/:stockNo/qc — answers only; photos and signature "confirmed, not stored". */
export function qcRequest(items: QcItem[], s: { ratings: Record<string, Rating>; notes: Record<string, string>; answers: Record<string, string>; confirmed: Set<string>; signed: boolean; notes2?: string }) {
  type Answer = { itemId: string; rating?: string; value?: string; note?: string };
  const answers = items.flatMap((it): Answer[] => {
    if (it.field === "Pass / Conditional / Fail" || it.field === "Yes / No") {
      const r = s.ratings[it.id];
      if (!r) return [];
      const rating = it.field === "Yes / No" ? (r === "Pass" ? "Yes" : "No") : r;
      return [{ itemId: it.id, rating, ...(r !== "Pass" && s.notes[it.id]?.trim() ? { note: s.notes[it.id].trim() } : {}) }];
    }
    if (it.field === "Text") return s.answers[it.id]?.trim() ? [{ itemId: it.id, value: s.answers[it.id].trim() }] : [];
    return [];
  });
  return {
    answers,
    photosConfirmed: items.filter((it) => it.field === "Photo" && s.confirmed.has(it.id)).map((it) => it.id),
    signatureConfirmed: s.signed,
    ...(s.notes2?.trim() ? { notes: s.notes2.trim() } : {}),
  };
}

/** What blocks "Complete QC" on screen (the server checks the same). */
export function qcMissing(items: QcItem[], s: { ratings: Record<string, Rating>; notes: Record<string, string>; answers: Record<string, string>; confirmed: Set<string>; signed: boolean }): string[] {
  const out: string[] = [];
  for (const it of items) {
    if (it.field === "Pass / Conditional / Fail" || it.field === "Yes / No") {
      const r = s.ratings[it.id];
      if (!r && it.required) out.push(it.label);
      else if (r && r !== "Pass" && !s.notes[it.id]?.trim()) out.push(`${it.label} — describe the issue`);
    } else if (it.field === "Text") { if (it.required && !s.answers[it.id]?.trim()) out.push(it.label); }
    else if (it.field === "Photo") { if (it.required && !s.confirmed.has(it.id)) out.push(`${it.label} — confirm the photos`); }
    else if (it.field === "Signature") { if (it.required && !s.signed) out.push("Inspector signature"); }
  }
  return out;
}

export interface ServerQc { server?: boolean; overall: Rating; byId?: string | null; by?: string; toStatus?: string }
export interface DamageReportItem { itemId: string; category: string; label: string; rating: Rating; note: string | null }
export interface DamageReport { result: Rating; holdsUnit: boolean; at: string; inspectorId: string | null; inspectorName: string; items: DamageReportItem[]; notes: string | null }
export interface HoldEntry { kind: "held" | "released" | "passed"; at: string; byName: string; fromStatus: string; toStatus: string; reason?: string; result?: string }

/** The inspector whose result holds the unit (the server refuses that user a release — DEC-7), or null. */
export const holdingInspector = (qc: ServerQc | undefined) => (qc?.server && qc.toStatus === "On Hold" ? qc.byId ?? null : null);

/** Release offered to a manager (Goods Receipt / Stock approve) on a held unit, never to its failing inspector. */
export const canReleaseHold = (status: string, qc: ServerQc | undefined, meId: string | undefined, canApprove: boolean) =>
  status === "On Hold" && canApprove && (!holdingInspector(qc) || holdingInspector(qc) !== meId);

/** B06a: an On Hold unit whose hold has no recorded inspector. */
export const isOlderHold = (status: string, qc: ServerQc | undefined) => status === "On Hold" && !holdingInspector(qc);

export const RELEASE_REASON_MAX = 1000;
export const releaseReasonError = (reason: string) =>
  !reason.trim() ? "Give the reason for releasing the hold." : reason.length > RELEASE_REASON_MAX ? `At most ${RELEASE_REASON_MAX} characters.` : "";

export const holdEntryTitle = (e: HoldEntry) =>
  e.kind === "held" ? `Held after QC ${e.result?.toLowerCase() ?? ""}`.trim()
    : e.kind === "passed" ? `Passed QC — ${e.toStatus}`
    : `Hold released by ${e.byName} — ${e.toStatus}${e.reason ? ` (${e.reason})` : ""}`;
