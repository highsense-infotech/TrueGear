// Maintenance contract details on the deal (doc 25, Phase B4) — pure data and
// rules, no React, tested with Node (maintenanceContract.test.ts). Edited on
// Sales Order › Maintenance Contract (modules/MaintenanceContract.tsx); printed
// on FAW's Maintenance Contract Quotation Request (A5).
//
// Stored as deal.maintenanceContract in the deal's JSON record (no migration).
// The server checks the same shape and that only Sales Order users change it
// (WorkShopBackend …/vehicle-sales/rules.ts checkMaintenanceContract) — keep
// the limits below equal to MC_TEXT_LIMITS / MC_NUMBER_LIMITS there.

export type ContractTypeValue = "" | "service" | "maintenance";
export type Measure = "" | "km" | "hours";
export type Gcm = 25 | 50 | 75 | 100;
export const GCM_OPTIONS: Gcm[] = [25, 50, 75, 100];
export const PROFILES = ["On Road", "Off Road", "Extreme", "Mountainous"] as const;
export type Profile = (typeof PROFILES)[number];

export interface ContractLimits {
  clutchOverhaul?: number | null;
  brakeLining?: number | null;
  brakeOverhaul?: number | null;
  injector?: number | null;
  breakdownServicing?: boolean | null;
}

export interface MaintenanceContract {
  // Contract
  contractType?: ContractTypeValue;
  periodMonths?: number | null;
  measure?: Measure;
  /** Kilometres (or hours) per month, by `measure`. */
  usagePerMonth?: number | null;
  serviceInterval?: number | null;
  /** Rand per kilometre (or per hour), excl. VAT. */
  costPerUnit?: number | null;
  limits?: ContractLimits;
  // Operating details (FAW Quotation Request Form)
  bodyType?: string;
  application?: string;
  extras?: string;
  siteworkConditions?: string;
  shiftsPerDay?: string;
  ancillaryEquipment?: string;
  operation?: string;
  typeOfGoods?: string;
  leadDistanceKm?: number | null;
  gcmUtilisation?: Gcm | null;
  operationProfile?: Profile[];
}

export const TEXT_LIMITS = {
  bodyType: 120, application: 200, extras: 200, siteworkConditions: 200, shiftsPerDay: 120,
  ancillaryEquipment: 200, operation: 1000, typeOfGoods: 300,
} as const;
export type TextKey = keyof typeof TEXT_LIMITS;
export const NUMBER_LIMITS = {
  periodMonths: { min: 1, max: 120, integer: true },
  usagePerMonth: { min: 0, max: 1_000_000, integer: false },
  serviceInterval: { min: 0, max: 1_000_000, integer: false },
  costPerUnit: { min: 0, max: 100_000, integer: false },
  leadDistanceKm: { min: 0, max: 100_000, integer: false },
} as const;
export type NumberKey = keyof typeof NUMBER_LIMITS;
export const LIMIT_KEYS = ["clutchOverhaul", "brakeLining", "brakeOverhaul", "injector"] as const;
export const LIMIT_LABELS: Record<(typeof LIMIT_KEYS)[number], string> = {
  clutchOverhaul: "Clutch overhaul", brakeLining: "Brake lining replacement(s)", brakeOverhaul: "Brake overhaul(s) complete", injector: "Injector refurb / replace tips",
};

/** The form's text inputs → the stored record: trimmed, empty numbers as null. Returns errors by field (empty = valid). */
export function parseContractForm(form: Record<string, string | boolean | string[]>): { value: MaintenanceContract; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const value: MaintenanceContract = {};
  const text = (k: string) => (typeof form[k] === "string" ? (form[k] as string).trim() : "");
  const num = (k: string, r: { min: number; max: number; integer: boolean }, label = k): number | null => {
    const raw = text(k).replace(",", ".");
    if (!raw) return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < r.min || n > r.max || (r.integer && !Number.isInteger(n))) {
      errors[label] = `${r.integer ? "A whole number" : "A number"} from ${r.min} to ${r.max.toLocaleString("en-ZA")}`;
      return null;
    }
    return n;
  };
  const ct = text("contractType");
  value.contractType = ct === "service" || ct === "maintenance" ? ct : "";
  const ms = text("measure");
  value.measure = ms === "km" || ms === "hours" ? ms : "";
  for (const [k, r] of Object.entries(NUMBER_LIMITS)) value[k as NumberKey] = num(k, r);
  for (const [k, max] of Object.entries(TEXT_LIMITS)) {
    const v = text(k);
    if (v.length > max) errors[k] = `At most ${max} characters`;
    value[k as TextKey] = v;
  }
  const limits: ContractLimits = {};
  for (const k of LIMIT_KEYS) limits[k] = num(`limits.${k}`, { min: 0, max: 99, integer: true }, `limits.${k}`);
  const bd = text("limits.breakdownServicing");
  limits.breakdownServicing = bd === "yes" ? true : bd === "no" ? false : null;
  value.limits = limits;
  const gcm = Number(text("gcmUtilisation"));
  value.gcmUtilisation = (GCM_OPTIONS as number[]).includes(gcm) ? (gcm as Gcm) : null;
  const prof = Array.isArray(form.operationProfile) ? form.operationProfile : [];
  value.operationProfile = PROFILES.filter((p) => prof.includes(p));
  return { value, errors };
}

/** A stored record → the form's text inputs. */
export function contractFormOf(mc: MaintenanceContract | null | undefined): Record<string, string | string[]> {
  const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));
  const form: Record<string, string | string[]> = {
    contractType: mc?.contractType ?? "", measure: mc?.measure ?? "", gcmUtilisation: s(mc?.gcmUtilisation),
    operationProfile: [...(mc?.operationProfile ?? [])],
    "limits.breakdownServicing": mc?.limits?.breakdownServicing === true ? "yes" : mc?.limits?.breakdownServicing === false ? "no" : "",
  };
  for (const k of Object.keys(NUMBER_LIMITS)) form[k] = s(mc?.[k as NumberKey]);
  for (const k of Object.keys(TEXT_LIMITS)) form[k] = mc?.[k as TextKey] ?? "";
  for (const k of LIMIT_KEYS) form[`limits.${k}`] = s(mc?.limits?.[k]);
  return form;
}

/** Total contract usage (period × usage per month), or null when either is missing. */
export const totalUsage = (mc: MaintenanceContract | null | undefined) =>
  mc?.periodMonths && mc.usagePerMonth !== undefined && mc.usagePerMonth !== null ? mc.periodMonths * mc.usagePerMonth : null;

/** "Kilometers" / "Hours" as FAW prints the service measure. */
export const measureLabel = (m: Measure | undefined) => (m === "km" ? "Kilometers" : m === "hours" ? "Hours" : "");
