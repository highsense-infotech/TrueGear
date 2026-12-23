// Purchase-order edit and short-close (doc 35, B02b). Pure helpers for the PO
// screen; they mirror the server rules (WorkShopBackend rules/receiving.ts) to
// catch mistakes before sending — the server decides. Used only when
// VITE_VS_RECEIVING_RULES (edit) and VITE_VS_PO_SHORT_CLOSE (short-close) are on.

export interface PoLineLike { id: string; qty: number; received: number; closedQty?: number }
export interface PoLike { id: string; status: string; lines: PoLineLike[] }

/** Units still expected on a line: ordered − received − closed. */
export const lineRemaining = (l: PoLineLike) => Math.max(0, l.qty - l.received - (l.closedQty ?? 0));
/** Units still expected on the whole PO (closed units are not on order any more). */
export const poOpenUnits = (p: PoLike) => p.lines.reduce((n, l) => n + lineRemaining(l), 0);
export const anyReceived = (p: PoLike) => p.lines.some((l) => l.received > 0);

/** What the edit form offers: everything on a Draft; after submit the notes, and the branch until the first receipt. */
export function editableFields(p: PoLike): { header: boolean; lines: boolean; notes: boolean; branch: boolean } {
  if (p.status === "Draft") return { header: true, lines: true, notes: true, branch: true };
  const open = ["Approval", "Ordered", "Partially Received"].includes(p.status);
  return { header: false, lines: false, notes: open, branch: (p.status === "Approval" || p.status === "Ordered") && !anyReceived(p) };
}

export interface DraftLineForm { modelCode: string; model: string; colour: string; qty: string; unitCost: string; spec: string; make?: string; series?: string; year?: number }
export interface DraftForm { supplier: string; branch: string; expected: string; notes: string; lines: DraftLineForm[] }

/** Checks before PUT /purchase-orders/:poNo. Empty object = fine. */
export function editErrors(p: PoLike, f: DraftForm, today: string): Record<string, string> {
  const e: Record<string, string> = {};
  const can = editableFields(p);
  if (can.header) {
    if (!f.supplier.trim()) e.supplier = "Enter the supplier";
    if (f.expected && f.expected < today) e.expected = "The expected date cannot be in the past";
  }
  if (can.lines) {
    if (!f.lines.length) e.lines = "Keep at least one vehicle line";
    f.lines.forEach((l, i) => {
      if (!l.modelCode.trim()) e[`line.${i}.modelCode`] = "Model code";
      if (!l.model.trim()) e[`line.${i}.model`] = "Model";
      const q = Number(l.qty);
      if (!Number.isInteger(q) || q < 1) e[`line.${i}.qty`] = "At least 1";
      if (l.unitCost !== "" && !(Number(l.unitCost) >= 0)) e[`line.${i}.unitCost`] = "Not a valid cost";
    });
  }
  return e;
}

/** The request body: only what may change in the PO's status (the server refuses the rest). */
export function editBody(p: PoLike, f: DraftForm) {
  const can = editableFields(p);
  return {
    ...(can.header ? { supplier: f.supplier.trim(), expected: f.expected || undefined } : {}),
    ...(can.branch ? { branch: f.branch } : {}),
    ...(can.notes ? { notes: f.notes } : {}),
    ...(can.lines ? {
      lines: f.lines.map((l) => ({
        modelCode: l.modelCode.trim(), model: l.model.trim(), colour: l.colour.trim(), qty: Number(l.qty), unitCost: Number(l.unitCost) || 0,
        ...(l.spec.trim() ? { spec: l.spec.trim() } : {}), ...(l.make ? { make: l.make } : {}), ...(l.series ? { series: l.series } : {}), ...(l.year ? { modelYear: l.year } : {}),
      })),
    } : {}),
  };
}

/** Only Ordered / Partially Received POs with units still expected can be short-closed. */
export const canShortClose = (p: PoLike) => ["Ordered", "Partially Received"].includes(p.status) && poOpenUnits(p) > 0;

/** Checks before POST …/short-close; `close` maps line id → units typed (blank = 0). */
export function shortCloseErrors(p: PoLike, close: Record<string, string>, reason: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (!canShortClose(p)) e.form = "Only an ordered purchase order with units still expected can be short-closed";
  let any = false;
  for (const l of p.lines) {
    const raw = (close[l.id] ?? "").trim();
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) e[`line.${l.id}`] = "Whole units";
    else if (n > lineRemaining(l)) e[`line.${l.id}`] = `At most ${lineRemaining(l)}`;
    else if (n > 0) any = true;
  }
  if (!any && !Object.keys(e).some((k) => k.startsWith("line."))) e.lines = "Enter the units to close on at least one line";
  if (reason.trim().length < 10) e.reason = "Give the reason (at least 10 characters)";
  return e;
}

export const shortCloseBody = (p: PoLike, close: Record<string, string>, reason: string) => ({
  reason: reason.trim(),
  lines: p.lines.filter((l) => Number((close[l.id] ?? "").trim()) > 0).map((l) => ({ lineId: l.id, closeQty: Number(close[l.id]) })),
});
