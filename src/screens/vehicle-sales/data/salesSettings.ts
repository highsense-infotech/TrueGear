// Vehicle Sales settings shared by the screens that USE them (Phase 0): the
// seeds the Settings screens start from, and readers for Quotes (discount
// limits), Goods Receipt (New Vehicle Receipt checklist) and Handover
// (Delivery checklist). Kept out of the screen files so they only export
// components (react-refresh).
//
// The server applies the same discount rule on every quote save
// (WorkShopBackend/src/modules/vehicle-sales/rules.ts) — keep the seeds equal.

import { useAuth } from "../../../context/AuthContext";
import { usePersistentState } from "./store";

// ── Discount limits (settings.discountLimits) ────────────────────────────────
export interface Limit { role: string; maxPct: string; maxAmount: string; approver: string; requireReason: boolean }

export const SEED_LIMITS: Limit[] = [
  { role: "Sales Executive", maxPct: "2", maxAmount: "15000", approver: "Sales Manager", requireReason: true },
  { role: "Sales Manager", maxPct: "5", maxAmount: "45000", approver: "Dealer Principal", requireReason: true },
  { role: "F&I Manager", maxPct: "1", maxAmount: "5000", approver: "Sales Manager", requireReason: false },
  { role: "Dealer Principal", maxPct: "10", maxAmount: "100000", approver: "None (final)", requireReason: false },
];

/** Roles without their own row use this row (same as the server). */
export const FALLBACK_LIMIT_ROLE = "Sales Executive";

const n = (v: string | number | undefined) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function limitForRole(limits: Limit[], role: string): Limit | undefined {
  const r = role.trim().toLowerCase();
  return limits.find((l) => l.role.trim().toLowerCase() === r)
    ?? limits.find((l) => l.role.trim().toLowerCase() === FALLBACK_LIMIT_ROLE.toLowerCase());
}

/** Largest discount the role may give without approval: lower of % of price and the amount cap. */
export function permittedDiscount(limit: Limit | undefined, price: number): number {
  if (!limit) return 0;
  const byPct = price > 0 ? (price * n(limit.maxPct)) / 100 : 0;
  const cap = n(limit.maxAmount);
  return Math.min(byPct, cap > 0 ? cap : byPct);
}

/** Highest % any configured role may approve — nobody can grant more. */
export const absoluteMaxPct = (limits: Limit[]) => Math.max(0, ...limits.map((l) => n(l.maxPct)));

/** The saved limits and the logged-in user's own row. Super Admin has no limit. */
export function useDiscountLimits() {
  const { user } = useAuth();
  const [saved] = usePersistentState<Limit[]>("settings.discountLimits", SEED_LIMITS);
  const limits = saved.length ? saved : SEED_LIMITS;
  const isSuperAdmin = user?.role?.slug === "super-admin";
  const roleName = user?.role?.name ?? "";
  return { limits, roleName, isSuperAdmin, mine: isSuperAdmin ? undefined : limitForRole(limits, roleName) };
}

// ── Checklists (settings.checklists) ─────────────────────────────────────────
export type CheckField = "Pass / Conditional / Fail" | "Yes / No" | "Photo" | "Text" | "Signature";
export interface CheckItem { id: string; category: string; label: string; field: CheckField; required: boolean; active: boolean }
export type TemplateKey = "receipt" | "delivery";

// Fixed ids so saved answers keep matching the seed items.
const ci = (id: string, category: string, label: string, field: CheckField, required = true, active = true): CheckItem =>
  ({ id, category, label, field, required, active });

export const SEED_TEMPLATES: Record<TemplateKey, CheckItem[]> = {
  receipt: [
    ci("ci100", "Documents", "Supplier invoice / delivery note matches PO", "Yes / No"),
    ci("ci101", "Identification", "VIN matches documents", "Pass / Conditional / Fail"),
    ci("ci102", "Identification", "Engine number matches documents", "Pass / Conditional / Fail"),
    ci("ci103", "Exterior", "Paint and panels — transport damage", "Pass / Conditional / Fail"),
    ci("ci104", "Exterior", "Glass and mirrors", "Pass / Conditional / Fail"),
    ci("ci105", "Interior", "Trim and upholstery", "Pass / Conditional / Fail"),
    ci("ci106", "Accessories", "Keys × 2, manuals, spare wheel and tools", "Yes / No"),
    ci("ci107", "Evidence", "Arrival photos (4 sides)", "Photo"),
    ci("ci108", "Sign-off", "Receiving inspector signature", "Signature"),
    ci("ci109", "Exterior", "Underbody inspection", "Pass / Conditional / Fail", false, false),
  ],
  delivery: [
    ci("ci110", "Walkthrough", "Features & infotainment demonstrated", "Yes / No"),
    ci("ci111", "Documents", "Invoice, registration and warranty booklet handed over", "Yes / No"),
    ci("ci112", "Keys & manuals", "Keys × 2 and owner's manual", "Yes / No"),
    ci("ci113", "Accessories", "Fitted accessories match deal", "Pass / Conditional / Fail"),
    ci("ci114", "Evidence", "Handover photo with customer", "Photo", false),
    ci("ci115", "Sign-off", "Customer signature", "Signature"),
    ci("ci116", "Feedback", "Customer comments", "Text", false),
  ],
};

/**
 * The active items of a checklist template as configured in Settings ›
 * Checklists. An inactive template gives no items (the screen then only asks
 * for the mandatory signature).
 */
export function useChecklistTemplate(key: TemplateKey): { items: CheckItem[]; templateActive: boolean } {
  const [templates] = usePersistentState<Record<TemplateKey, CheckItem[]>>("settings.checklists", SEED_TEMPLATES);
  const [active] = usePersistentState<Record<TemplateKey, boolean>>("settings.checklistsActive", { receipt: true, delivery: true });
  const templateActive = active[key] !== false;
  return { items: templateActive ? (templates[key] ?? SEED_TEMPLATES[key]).filter((i) => i.active) : [], templateActive };
}

/** Group items by category, in first-seen order. */
export function byCategory(items: CheckItem[]): { category: string; items: CheckItem[] }[] {
  const out: { category: string; items: CheckItem[] }[] = [];
  for (const it of items) {
    const g = out.find((x) => x.category === it.category);
    if (g) g.items.push(it); else out.push({ category: it.category, items: [it] });
  }
  return out;
}
