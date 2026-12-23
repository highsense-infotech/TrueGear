// B05 — line snapshot and server totals on the screens (doc 42; only when
// VITE_VS_QUOTE_DEAL_RULES is on). Pure helpers, no React / store imports, so
// Node's test runner loads them (quoteTotals.test.ts).
//
// The snapshot freezes what the quote priced: each line's type, code, name,
// unit price, quantity and VAT treatment, plus the VAT rate used. A frozen
// quote is re-priced by feeding its snapshot to the same computeQuoteWith
// (quoteMath.ts) as a catalogue, so a re-print equals what was accepted and the
// server (rules/quoteTotals.ts, a line-for-line port) gets the same figures.

import type { CatalogueItem, QuoteCatalogue, QuoteInput, QuoteLine } from "./quoteMath.ts";

export type LineType = "accessory" | "fi" | "maintenance" | "other";
export interface SnapshotLine { type: LineType; code: string | null; name: string; unitPrice: number; qty: number; vatable: boolean }
export interface LineSnapshot { vatPct: number; lines: SnapshotLine[] }

/** Server-written totals (quote.totals / deal.totals). */
export interface ServerTotals {
  subtotal: number; vatBase: number; vat: number; total: number; netTradeIn: number; payable: number;
  dealerDiscount: number; promotionAmount: number; vatPct: number;
}

/** Server-written deal balance (deal.balance). */
export interface ServerBalance { paid: number; balanceDue: number }

const GROUP_TYPE: Partial<Record<QuoteLine["group"], LineType>> = {
  Accessories: "accessory",
  "F&I insurance": "fi",
  "Maintenance plan": "maintenance",
  "On-road costs": "other",
};

/** The snapshot of a quote being saved: its priced lines (vehicle, discount and promotion are quote fields). */
export function buildLineSnapshot(lines: QuoteLine[], vatPct: number): LineSnapshot {
  const out: SnapshotLine[] = [];
  for (const l of lines) {
    const type = GROUP_TYPE[l.group];
    if (!type) continue;
    out.push({ type, code: l.code ?? null, name: l.label, unitPrice: l.amount, qty: 1, vatable: l.vatable });
  }
  return { vatPct, lines: out };
}

/** The fields of a saved quote / deal the snapshot pricing reads. */
export interface Priced {
  stockNo: string;
  vehiclePrice: number;
  /** Quote: the dealer discount. */
  discount: number;
  promotion?: { code: string; name: string; amount: number } | null;
  tradeIn: { value: number; settlement: number } | null;
  lineSnapshot?: LineSnapshot | null;
}

const items = (snap: LineSnapshot, type: LineType): CatalogueItem[] =>
  snap.lines.filter((l) => l.type === type).map((l) => ({ code: l.code ?? "", name: l.name, price: l.unitPrice * l.qty }));

/** The snapshot as a computeQuoteWith catalogue (the vehicle is only used for its label). */
export function snapshotCatalogue<V>(q: Priced & { lineSnapshot: LineSnapshot }, vehicle: V | undefined): QuoteCatalogue<V> {
  const snap = q.lineSnapshot;
  return {
    vehicle,
    accessories: items(snap, "accessory"),
    fi: items(snap, "fi"),
    plans: items(snap, "maintenance"),
    onRoad: snap.lines.filter((l) => l.type === "other").map((l) => ({ name: l.name, price: l.unitPrice * l.qty })),
    incentives: q.promotion ? [q.promotion] : [],
  };
}

/** computeQuoteWith input for a quote priced from its snapshot (`dealerDiscount` overrides, e.g. an approver's counter-offer). */
export function snapshotInput(q: Priced & { lineSnapshot: LineSnapshot }, dealerDiscount = q.discount): QuoteInput {
  const snap = q.lineSnapshot;
  const codes = (t: LineType) => snap.lines.filter((l) => l.type === t).map((l) => l.code ?? "");
  return {
    stockNo: q.stockNo,
    price: q.vehiclePrice,
    accessories: codes("accessory"),
    fi: codes("fi"),
    maintenance: codes("maintenance")[0] ?? "",
    onRoad: true, // the snapshot holds exactly the on-road lines the quote had
    tradeIn: q.tradeIn?.value ?? 0,
    settlement: q.tradeIn?.settlement ?? 0,
    discount: dealerDiscount,
    promotion: q.promotion?.code ?? "",
  };
}

export const hasSnapshot = <T extends { lineSnapshot?: LineSnapshot | null }>(q: T): q is T & { lineSnapshot: LineSnapshot } =>
  !!q.lineSnapshot && Array.isArray(q.lineSnapshot.lines);

/** A browser figure against the server's: a warning when they differ by half a unit or more, else null. Never replaces either. */
export function differenceWarning(what: string, browser: number, server: number, format: (n: number) => string): string | null {
  if (!Number.isFinite(browser) || !Number.isFinite(server)) return null;
  return Math.abs(browser - server) >= 0.5
    ? `${what}: this screen calculates ${format(browser)}, the server ${format(server)}. The server figure is the one stored.`
    : null;
}

/** The label for records priced before B05 (no snapshot). */
export const NO_SNAPSHOT_NOTE = "No line snapshot (created before the quote rules): figures use the current catalogue prices, as before.";

// ── B05a: the server VAT rate ────────────────────────────────────────────────

/** settings.vatRatePct — the rate new quotes are priced at (default 15, 0–30). Same rule as the server. */
export const VAT_RATE_KEY = "settings.vatRatePct";
export const DEFAULT_VAT_RATE_PCT = 15;
const validRate = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 30;
export const resolveVatRate = (saved: unknown) => (validRate(saved) ? (saved as number) : DEFAULT_VAT_RATE_PCT);
export function parseVatRate(text: string): { pct: number } | { error: string } {
  const n = Number(text.trim());
  return text.trim() && validRate(n) ? { pct: n } : { error: "A number from 0 to 30 (%)" };
}

// ── B05a: the deal screens on the server's figures ───────────────────────────

/** The server's figures returned with each deal (deal.figures, read-only). */
export interface ServerFigures {
  source: "snapshot" | "legacy-fleet" | "legacy-quote-total";
  noSnapshot: boolean;
  total: number; netTradeIn: number; payable: number; paid: number; balanceDue: number;
  totals: ServerTotals | null;
}

export const NO_SNAPSHOT_FIGURE_NOTE: Record<ServerFigures["source"], string> = {
  snapshot: "",
  "legacy-fleet": "No snapshot — fleet line priced by the server from the vehicle price and discount, VAT at the server rate.",
  "legacy-quote-total": "No snapshot — the server uses the total stored on the quote version this deal came from.",
};

export interface PricingRow { key: string; label: string; amount: number; negative?: boolean; muted?: boolean }

/**
 * The Sale Details pricing rows from the server's figures (flag on), replacing
 * the older deal-screen formula: lines only as frozen on the quote (on-road
 * costs only when the quote had them), VAT at the snapshot's rate, and only
 * RECORDED payments reduce the balance (the expected deposit is not deducted).
 */
export function pricingRows(deal: { vehiclePrice: number; lineSnapshot?: LineSnapshot | null; dealerDiscount?: number; promotion?: { amount: number } | null }, f: ServerFigures, vatLabel: string): PricingRow[] {
  const rows: PricingRow[] = [];
  if (!f.noSnapshot && f.totals && deal.lineSnapshot) {
    const sum = (t: LineType) => deal.lineSnapshot!.lines.filter((l) => l.type === t).reduce((n, l) => n + l.unitPrice * l.qty, 0);
    const vehicleNet = deal.vehiclePrice - (deal.dealerDiscount ?? 0) - (deal.promotion?.amount ?? 0);
    rows.push({ key: "vehicle", label: "Vehicle (after discount)", amount: vehicleNet });
    if (sum("accessory")) rows.push({ key: "accessories", label: "Accessories", amount: sum("accessory") });
    if (sum("fi")) rows.push({ key: "fi", label: "F&I insurance", amount: sum("fi") });
    if (sum("maintenance")) rows.push({ key: "plan", label: "Maintenance plan", amount: sum("maintenance") });
    if (deal.lineSnapshot.lines.some((l) => l.type === "other")) rows.push({ key: "onRoad", label: "On-road costs (on the quote)", amount: sum("other") });
    rows.push({ key: "vat", label: `${vatLabel} (${f.totals.vatPct}%)`, amount: f.totals.vat, muted: true });
  }
  rows.push({ key: "total", label: "Deal total", amount: f.total });
  if (f.netTradeIn) rows.push({ key: "tradeIn", label: "Less trade-in", amount: -f.netTradeIn, negative: true });
  if (f.paid) rows.push({ key: "paid", label: "Less payments recorded", amount: -f.paid, negative: true });
  return rows;
}
