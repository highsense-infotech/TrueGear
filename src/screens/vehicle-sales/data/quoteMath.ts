// Quote totals — pure functions (doc 25, Phase A1-layout). Moved unchanged out
// of modules/Quotes.tsx (computeQuote) so the printed lines and totals can be
// pinned by a unit test (quoteMath.test.ts) before and after the print layout
// changes. The catalogue (Evolve 07 lists, on-road costs, incentives) and the
// stock unit are passed in instead of read from module globals; Quotes.tsx
// keeps a thin computeQuote() wrapper that supplies them, so every caller is
// unchanged.
//
// Prices are VAT-exclusive. VAT applies to the vehicle, accessories and
// maintenance plan (net of discount / promotion), as on job cards; insurance
// and on-road fees are shown VAT-free. Trade-in is deducted after VAT.

export interface QuoteInput {
  stockNo: string;
  price?: number; // price captured on a saved quote; defaults to the stock unit's current price
  accessories: string[];
  fi: string[];
  maintenance: string;
  onRoad: boolean;
  tradeIn: number;
  settlement: number;
  discount: number;
  promotion: string;
}

export interface QuoteLine {
  label: string;
  code?: string;
  amount: number;
  vatable: boolean;
  group: "Vehicle" | "Accessories" | "F&I insurance" | "Maintenance plan" | "On-road costs" | "Discount" | "Promotion";
}

export interface CatalogueItem { code: string; name: string; price: number }

export interface QuoteCatalogue<V> {
  /** The quote's stock unit (undefined when it is not in stock). */
  vehicle: V | undefined;
  accessories: CatalogueItem[];
  fi: CatalogueItem[];
  plans: CatalogueItem[];
  onRoad: { name: string; price: number }[];
  incentives: { code: string; name: string; amount: number }[];
}

/** A saved quote version's fields the totals depend on (a structural subset of store.ts Quote). */
export interface QuoteFields {
  stockNo: string;
  vehiclePrice: number;
  accessories: string[];
  fi: string[];
  maintenance: string;
  tradeIn: { value: number; settlement: number } | null;
  discount: number;
}

/** The quote's on-road choice and promotion, kept beside it in the setting quotes.meta. */
export interface QuoteMetaFields { onRoad?: boolean; promotion?: string }

/** A saved quote → computeQuote's input. Moved unchanged from modules/Quotes.tsx (doc 25, A3). */
export function inputOf(q: QuoteFields, meta?: QuoteMetaFields): QuoteInput {
  return {
    stockNo: q.stockNo,
    price: q.vehiclePrice,
    accessories: q.accessories,
    fi: q.fi,
    maintenance: q.maintenance,
    onRoad: meta?.onRoad ?? true,
    tradeIn: q.tradeIn?.value ?? 0,
    settlement: q.tradeIn?.settlement ?? 0,
    discount: q.discount,
    promotion: meta?.promotion ?? "",
  };
}

export function computeQuoteWith<V extends { model: string; colour: string; current: number }>(input: QuoteInput, vatPct: number, c: QuoteCatalogue<V>) {
  const vehicle = c.vehicle;
  const price = input.price ?? vehicle?.current ?? 0;
  const lines: QuoteLine[] = [];
  if (vehicle || input.price) lines.push({ label: vehicle ? `${vehicle.model} (${vehicle.colour})` : input.stockNo, code: input.stockNo, amount: price, vatable: true, group: "Vehicle" });
  c.accessories.filter((a) => input.accessories.includes(a.code)).forEach((a) => lines.push({ label: a.name, code: a.code, amount: a.price, vatable: true, group: "Accessories" }));
  c.fi.filter((f) => input.fi.includes(f.code)).forEach((f) => lines.push({ label: f.name, code: f.code, amount: f.price, vatable: false, group: "F&I insurance" }));
  const plan = c.plans.find((m) => m.code === input.maintenance);
  if (plan) lines.push({ label: plan.name, code: plan.code, amount: plan.price, vatable: true, group: "Maintenance plan" });
  if (input.onRoad) c.onRoad.forEach((o) => lines.push({ label: o.name, amount: o.price, vatable: false, group: "On-road costs" }));
  if (input.discount > 0) lines.push({ label: "Dealer discount", amount: -input.discount, vatable: true, group: "Discount" });
  const promo = c.incentives.find((p) => p.code === input.promotion);
  if (promo) lines.push({ label: promo.name, code: promo.code, amount: -promo.amount, vatable: true, group: "Promotion" });

  const subtotal = lines.reduce((n, l) => n + l.amount, 0);
  const vatBase = lines.filter((l) => l.vatable).reduce((n, l) => n + l.amount, 0);
  const vat = Math.max(0, vatBase) * (vatPct / 100);
  const total = subtotal + vat;
  const netTradeIn = Math.max(0, input.tradeIn - input.settlement);
  const discountPct = price ? (input.discount / price) * 100 : 0;
  return { vehicle, price, lines, subtotal, vatBase, vat, total, netTradeIn, payable: total - netTradeIn, discountPct, promo };
}

export type QuoteResult = ReturnType<typeof computeQuoteWith>;

/** Line groups in the order the quote table prints them. */
export const QUOTE_GROUP_ORDER: QuoteLine["group"][] = ["Vehicle", "Accessories", "F&I insurance", "Maintenance plan", "On-road costs", "Discount", "Promotion"];

/** The printed line table: groups in print order, empty groups left out. */
export function groupedQuoteLines(lines: QuoteLine[]): { group: QuoteLine["group"]; items: QuoteLine[] }[] {
  return QUOTE_GROUP_ORDER.map((group) => ({ group, items: lines.filter((l) => l.group === group) })).filter((g) => g.items.length > 0);
}

export type SummaryKey = "beforeDiscount" | "discounts" | "subtotal" | "vat" | "total" | "lessTradeIn" | "payable";

/**
 * The totals block under the line table, in an order that adds up from top to
 * bottom (A1-fix, doc 25 defect D-1): subtotal before discount, discount &
 * promotions (sum of the negative lines), subtotal (excl. VAT) — which is
 * computeQuote's subtotal, already net of the discount —, VAT, total incl.
 * VAT, the trade-in allowance (only when shown and non-zero) and the amount
 * payable. Display only: every amount is one computeQuote already returns.
 */
export function quoteSummaryRows(q: Pick<QuoteResult, "lines" | "subtotal" | "vat" | "total" | "netTradeIn" | "payable">, showTradeIn: boolean): { key: SummaryKey; amount: number }[] {
  const discounts = q.lines.filter((l) => l.amount < 0).reduce((n, l) => n + l.amount, 0);
  return [
    { key: "beforeDiscount", amount: q.subtotal - discounts },
    { key: "discounts", amount: discounts },
    { key: "subtotal", amount: q.subtotal },
    { key: "vat", amount: q.vat },
    { key: "total", amount: q.total },
    ...(showTradeIn && q.netTradeIn ? [{ key: "lessTradeIn" as const, amount: -q.netTradeIn }] : []),
    { key: "payable", amount: showTradeIn ? q.payable : q.total },
  ];
}

// ── ELT quote layout (doc 25, A1 content) ───────────────────────────────────
// The "Financial Details" block of ELT's quotation (Quote_#10468645): retail
// price, sub total, accessories × n, sub total, VAT, sub total, value added
// products, sub total, total. Display only — every row is a sum of
// computeQuote's lines, and the running sub totals end at computeQuote's
// total (pinned by quoteMath.test.ts). Rows ELT's sample does not have
// (discount, promotion, maintenance plan, on-road costs, trade-in) appear only
// when the quote has them; `confirm` names the open ELT question (doc 25a).

export type EltFinancialKey =
  | "retail" | "discount" | "promotion" | "vehicleSubtotal" | "accessories" | "plan" | "vatableSubtotal" | "vat" | "inclVatSubtotal"
  | "vaps" | "vapSubtotal" | "onRoad" | "total" | "lessTradeIn" | "payable";

export interface EltFinancialRow {
  key: EltFinancialKey;
  amount: number;
  kind: "line" | "subtotal" | "total";
  /** Number of items (accessories / value added products). */
  count?: number;
  /** The promotion's name, for its label. */
  name?: string;
  /** The open ELT question this row depends on; printed highlighted until answered. */
  confirm?: "Q-2" | "Q-3" | "Q-4";
}

export function eltQuoteFinancialRows(q: Pick<QuoteResult, "lines" | "vat" | "total" | "netTradeIn" | "payable">, showTradeIn: boolean): EltFinancialRow[] {
  const of = (g: QuoteLine["group"]) => q.lines.filter((l) => l.group === g);
  const sum = (ls: QuoteLine[]) => ls.reduce((n, l) => n + l.amount, 0);
  const rows: EltFinancialRow[] = [];
  let running = 0;
  const line = (r: EltFinancialRow) => { running += r.amount; rows.push(r); };
  const subtotal = (key: EltFinancialKey) => rows.push({ key, amount: running, kind: "subtotal" });

  line({ key: "retail", amount: sum(of("Vehicle")), kind: "line" });
  if (of("Discount").length) line({ key: "discount", amount: sum(of("Discount")), kind: "line", confirm: "Q-4" });
  for (const p of of("Promotion")) line({ key: "promotion", amount: p.amount, kind: "line", name: p.label, confirm: "Q-4" });
  subtotal("vehicleSubtotal");
  line({ key: "accessories", amount: sum(of("Accessories")), kind: "line", count: of("Accessories").length });
  if (of("Maintenance plan").length) line({ key: "plan", amount: sum(of("Maintenance plan")), kind: "line" });
  subtotal("vatableSubtotal");
  line({ key: "vat", amount: q.vat, kind: "line" });
  subtotal("inclVatSubtotal");
  const vaps = of("F&I insurance");
  line({ key: "vaps", amount: sum(vaps), kind: "line", count: vaps.length, ...(vaps.length ? { confirm: "Q-3" as const } : {}) });
  subtotal("vapSubtotal");
  if (of("On-road costs").length) line({ key: "onRoad", amount: sum(of("On-road costs")), kind: "line", confirm: "Q-2" });
  rows.push({ key: "total", amount: q.total, kind: "total" });
  if (showTradeIn && q.netTradeIn) {
    rows.push({ key: "lessTradeIn", amount: -q.netTradeIn, kind: "line", confirm: "Q-4" });
    rows.push({ key: "payable", amount: q.payable, kind: "total", confirm: "Q-4" });
  }
  return rows;
}
