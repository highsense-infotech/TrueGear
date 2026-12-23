// B14c (doc 58) — Settings › Fleet OEM Accounts (only when VITE_VS_EVOLVE_SO_SERVER=true).
// The list behind the fleet sale's OEM account (doc 57 item 1): name and Evolve account,
// switched off instead of deleted (stamped fleet lines keep their own copy, and the list's
// history stays readable). Saved whole through the existing settings endpoint; the server
// checks the shape (rules/fleetOem.ts) and audits it as a rule setting (MVP-FIX2). The
// checks here only mirror the server's, for a quicker message; the server's answer is shown
// as it comes. Pure functions (node --test).

import { FLEET_OEM_KEY, type FleetOemAccount } from "./evolvePush.ts";

export { FLEET_OEM_KEY };
export const OEM_NAME_MAX = 80;
export const OEM_ACCOUNT_MAX = 30;
const ID_RE = /^[A-Za-z0-9._-]{1,40}$/;
const ACCOUNT_RE = /^[A-Za-z0-9._/-]{1,30}$/;
export const OEM_LIST_MAX = 100;

export const FLEET_OEM_SCREEN_SLUG = "fleet-oem-accounts";

/** The Settings screen entry — listed only while the flag is on (hidden otherwise). */
export function fleetOemScreens(enabled: boolean) {
  return enabled
    ? [{ slug: FLEET_OEM_SCREEN_SLUG, label: "Fleet OEM Accounts", summary: "The OEM accounts a fleet sale is sent to Evolve under.", evolveApi: "None", status: "ready" as const, note: "No Evolve API. Saved as a Vehicle Sales setting and checked by the server; picked when a fleet sale is created. Switch an account off instead of deleting it — fleet sales keep the account they were stamped with." }]
    : [];
}

const isEntry = (e: unknown): e is FleetOemAccount =>
  !!e && typeof e === "object" && typeof (e as FleetOemAccount).id === "string" && typeof (e as FleetOemAccount).name === "string"
  && typeof (e as FleetOemAccount).evolveAccount === "string" && typeof (e as FleetOemAccount).active === "boolean";

/** Every stored entry (active and switched off), for the editor. */
export const readFleetOems = (saved: unknown): FleetOemAccount[] => (Array.isArray(saved) ? saved.filter(isEntry) : []);

export interface OemDraft { name: string; evolveAccount: string }

/** A short id from the name (letters, digits, - only), unique in the list. Never changes once given. */
export function oemIdFor(name: string, list: FleetOemAccount[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "oem";
  const taken = new Set(list.map((e) => e.id));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** The first problem with a draft, or null (mirrors the server's checks). */
export function oemDraftError(list: FleetOemAccount[], d: OemDraft, editingId?: string): string | null {
  const name = d.name.trim();
  const account = d.evolveAccount.trim();
  if (!name) return "Enter the OEM name.";
  if (name.length > OEM_NAME_MAX) return `The name can be ${OEM_NAME_MAX} characters at most.`;
  if (!account) return "Enter the Evolve account.";
  if (!ACCOUNT_RE.test(account)) return `The Evolve account: letters, digits and . _ / - only, ${OEM_ACCOUNT_MAX} characters at most, no spaces.`;
  if (list.some((e) => e.id !== editingId && e.evolveAccount.toUpperCase() === account.toUpperCase())) return `Evolve account "${account}" is already in the list.`;
  return null;
}

export type ListResult = { next: FleetOemAccount[] } | { error: string };

export function addFleetOem(list: FleetOemAccount[], d: OemDraft): ListResult {
  if (list.length >= OEM_LIST_MAX) return { error: `The list holds ${OEM_LIST_MAX} accounts at most.` };
  const bad = oemDraftError(list, d);
  if (bad) return { error: bad };
  const id = oemIdFor(d.name, list);
  if (!ID_RE.test(id)) return { error: "Choose another name." };
  return { next: [...list, { id, name: d.name.trim(), evolveAccount: d.evolveAccount.trim(), active: true }] };
}

/** Name and Evolve account change; the id stays (fleet lines already stamped keep their own copy). */
export function editFleetOem(list: FleetOemAccount[], id: string, d: OemDraft): ListResult {
  if (!list.some((e) => e.id === id)) return { error: "That account is no longer in the list — reload." };
  const bad = oemDraftError(list, d, id);
  if (bad) return { error: bad };
  return { next: list.map((e) => (e.id === id ? { ...e, name: d.name.trim(), evolveAccount: d.evolveAccount.trim() } : e)) };
}

/** Switch off (or on again). There is no delete. */
export const setFleetOemActive = (list: FleetOemAccount[], id: string, active: boolean): FleetOemAccount[] =>
  list.map((e) => (e.id === id ? { ...e, active } : e));

/** The server's message from a settings save — an answer with success false, or a thrown request error — shown as it comes. */
export function settingSaveError(res: unknown): string | null {
  const r = res as { success?: boolean; error?: { message?: string } | null; response?: { data?: { error?: { message?: string } } }; message?: string } | null | undefined;
  if (r && r.success === true) return null;
  return r?.error?.message ?? r?.response?.data?.error?.message ?? (typeof r?.message === "string" && r.message ? r.message : "The OEM accounts were not saved.");
}

/**
 * WRITES-GATE (doc 62): who may open (and so edit) Settings › Fleet OEM Accounts — exactly the
 * server's check on PUT /settings/settings.fleetOemAccounts: a Vehicle Sales Settings WRITE right
 * (create, edit or approve; documents.service mayWrite / WRITE_ACTIONS). The server's other half,
 * view on any Vehicle Sales module (records.routes `member`), is the outer Vehicle Sales route.
 */
export const FLEET_OEM_WRITE_ACTIONS = ["create", "edit", "approve"] as const;
export const fleetOemScreenAllowed = (canSettings: (action: (typeof FLEET_OEM_WRITE_ACTIONS)[number]) => boolean): boolean =>
  FLEET_OEM_WRITE_ACTIONS.some((a) => canSettings(a));

/** B14c item 2 (flag on): the fleet sale form's OEM account message, or "" when fine. */
export function fleetOemPickError(enabled: boolean, activeCount: number, picked: string): string {
  if (!enabled) return "";
  if (!activeCount) return "Add the OEM accounts in Settings first.";
  return picked ? "" : "Choose the OEM account.";
}
