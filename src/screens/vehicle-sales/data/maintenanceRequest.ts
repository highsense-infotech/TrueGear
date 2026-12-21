import { measureLabel, type MaintenanceContract, type Profile, type Gcm } from "./maintenanceContract.ts";

// FAW Maintenance Contract Quotation Request (doc 25, Phase A5) — pure data
// and rules, no React, tested with Node (maintenanceRequest.test.ts). The
// print screen is modules/MaintenanceRequest.tsx.
//
// FAW's own form (page 1 of "Maintenance contract request and quote.pdf"):
// filled only from data TrueGear already has; everything else prints as an
// empty line or an empty tick box. From Phase B4 the operating details come
// from deal.maintenanceContract (data/maintenanceContract.ts). Print only —
// nothing is e-mailed, uploaded, stored or sent to FAW, and nothing is gated.
// The "Please e-mail … to" address comes only from Settings › Letterhead &
// Terms (fawMaintenanceRequestEmail); it is never hard-coded here.

/** The request is FAW's form: offered only for FAW vehicles (no Tata version). */
export const isFawMake = (make: string | undefined | null) => (make ?? "").trim().toLowerCase() === "faw";

export type ContractType = "service" | "maintenance" | null;

/**
 * Ticks a contract type only when the deal's maintenance plan name clearly
 * says so ("… service contract …" or "… maintenance contract …"). Anything
 * else — a name mentioning both service and maintenance, "maintenance plan",
 * or no plan — ticks neither box. Plan names are never parsed for period or kilometres.
 */
export function contractTypeFromPlan(planName: string | undefined | null): ContractType {
  const n = (planName ?? "").toLowerCase();
  // A name that mentions both kinds (e.g. "service and maintenance contract") is not clear.
  if (/\bservice\b/.test(n) && /\bmaintenance\b/.test(n)) return null;
  if (/\bservice contract\b/.test(n)) return "service";
  if (/\bmaintenance contract\b/.test(n)) return "maintenance";
  return null;
}

/** FAW's footer notes as printed on the form — used while Letterhead & Terms has no text of its own. */
export const DEFAULT_FOOTER_NOTES = "All fields above are compulsory to be completed.\nAll fields are to be signed before submission.";

/** The footer notes to print: the settings text, or FAW's printed notes while the setting is still a placeholder. */
export function footerNotes(settingText: string): string {
  const t = settingText.trim();
  return !t || /^\[.*\]$/s.test(t) ? DEFAULT_FOOTER_NOTES : settingText;
}

export interface RequestInput {
  customer?: { name: string; type: "Individual" | "Company"; phone: string; email: string; city: string; regNumber?: string };
  /** The deal's stock unit model, e.g. "28.500FT". */
  vehicleModel?: string;
  /** Name of the deal's maintenance plan (Evolve catalogue), if any. */
  planName?: string;
  /** The deal's sales representative — the dealer's contact person. */
  repName?: string;
  /** The day the form is printed. */
  today?: Date;
  /** The deal's maintenance contract details (Phase B4), if captured (null = cleared). */
  contract?: MaintenanceContract | null;
}

export interface RequestFields {
  companyName: string;
  /** Not captured on the sales customer — always empty. */
  address: string;
  area: string;
  /** Not captured — always empty. */
  postalCode: string;
  clientName: string;
  contactNumber: string;
  email: string;
  coRegNo: string;
  /** Not captured — always empty. */
  coVatNo: string;
  dealerContactPerson: string;
  date: string;
  vehicleModel: string;
  contractType: ContractType;
  // Phase B4 — from deal.maintenanceContract; "" / empty when not captured.
  bodyType: string;
  application: string;
  extras: string;
  siteworkConditions: string;
  contractPeriod: string;
  serviceMeasure: string;
  usagePerMonth: string;
  shiftsPerDay: string;
  ancillaryEquipment: string;
  operation: string;
  typeOfGoods: string;
  leadDistance: string;
  gcmUtilisation: Gcm | null;
  operationProfile: Profile[];
}

const n = (v: number | null | undefined) => (v === undefined || v === null ? "" : v.toLocaleString("en-ZA"));

const pad = (n: number) => String(n).padStart(2, "0");

/** The form's fields from a deal; anything not captured is "" (prints as an empty line). */
export function requestFields(input: RequestInput = {}): RequestFields {
  const c = input.customer;
  const mc = input.contract;
  const company = c?.type === "Company";
  const d = input.today;
  return {
    // Same rule as the Delivery & Acceptance receipt: a company prints as the company; an individual as the client.
    companyName: company ? c!.name : "",
    address: "",
    area: c?.city ?? "",
    postalCode: "",
    clientName: c && !company ? c.name : "",
    contactNumber: c?.phone ?? "",
    email: c?.email ?? "",
    coRegNo: company ? c!.regNumber ?? "" : "",
    coVatNo: "",
    dealerContactPerson: input.repName ?? "",
    date: d && !Number.isNaN(d.getTime()) ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : "",
    vehicleModel: input.vehicleModel ?? "",
    // A contract type captured on the deal (B4) wins; otherwise only a plan name that clearly says so.
    contractType: mc?.contractType ? mc.contractType : contractTypeFromPlan(input.planName),
    bodyType: mc?.bodyType ?? "",
    application: mc?.application ?? "",
    extras: mc?.extras ?? "",
    siteworkConditions: mc?.siteworkConditions ?? "",
    contractPeriod: n(mc?.periodMonths),
    serviceMeasure: measureLabel(mc?.measure),
    usagePerMonth: mc?.usagePerMonth === undefined || mc?.usagePerMonth === null ? "" : `${n(mc.usagePerMonth)}${mc.measure === "hours" ? " hours" : mc.measure === "km" ? " km" : ""}`,
    shiftsPerDay: mc?.shiftsPerDay ?? "",
    ancillaryEquipment: mc?.ancillaryEquipment ?? "",
    operation: mc?.operation ?? "",
    typeOfGoods: mc?.typeOfGoods ?? "",
    leadDistance: mc?.leadDistanceKm === undefined || mc?.leadDistanceKm === null ? "" : `${n(mc.leadDistanceKm)} km`,
    gcmUtilisation: mc?.gcmUtilisation ?? null,
    operationProfile: [...(mc?.operationProfile ?? [])],
  };
}
