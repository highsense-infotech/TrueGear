// B14 (doc 55) — Evolve sales order built by the server: the request bodies the
// screens send (the id only) and the push-state view. Pure helpers, tested with
// node --test. Used only while VITE_VS_EVOLVE_SO_SERVER is on.

export type PushState = "in_progress" | "done" | "failed";
export interface EvolvePushMarker {
  id: string;
  kind: "sales-order" | "fleet";
  state: PushState;
  at: string;
  dealNumber?: string;
  error?: string;
  conflict?: string;
  resolution?: { at: string; outcome: "found" | "failed"; reason: string };
}

/** Same default and range as the server (settings.evolvePushStaleMinutes). */
export const PUSH_STALE_KEY = "settings.evolvePushStaleMinutes";
export const DEFAULT_PUSH_STALE_MINUTES = 15;
export const resolveStaleMinutes = (saved: unknown): number =>
  typeof saved === "number" && Number.isInteger(saved) && saved >= 5 && saved <= 240 ? saved : DEFAULT_PUSH_STALE_MINUTES;

/** The body for the sales-order push: the deal id only (the server builds everything else). */
export const serverPushBody = (dealId: string, dryRun = false) => (dryRun ? { dealId, dryRun: true } : { dealId });
/** The body for the fleet push: the fleet sale id only. */
export const serverFleetBody = (fleetSaleId: string, dryRun = false) => (dryRun ? { fleetSaleId, dryRun: true } : { fleetSaleId });

/** B14b: the fleet OEM account list (settings.fleetOemAccounts), active entries only, as the server reads it. */
export const FLEET_OEM_KEY = "settings.fleetOemAccounts";
export interface FleetOemAccount { id: string; name: string; evolveAccount: string; active: boolean }
export const activeFleetOems = (saved: unknown): FleetOemAccount[] =>
  (Array.isArray(saved) ? saved : []).filter((e): e is FleetOemAccount =>
    !!e && typeof e === "object" && typeof e.id === "string" && typeof e.name === "string" && typeof e.evolveAccount === "string" && e.active === true);

/** B14b: what linking a TrueGear customer to an Evolve customer changes for the workshop (shown before confirming). */
export const LINK_SIDE_EFFECTS = [
  "The TrueGear customer becomes an Evolve customer: workshop users can then edit it only while Evolve edit sync is switched on (otherwise their edit is refused).",
  "The next Evolve lookup of this customer (Add Enquiry, appointments, customer sync) replaces the TrueGear name, contact numbers, addresses and ID / registration details with Evolve's copy.",
];
/**
 * B14b: the Evolve search already keeps a found Evolve customer as a TrueGear customer — then the link is a
 * re-point of the Vehicle Sales customer to it. Only an Evolve customer can be picked (a TrueGear-only match
 * has no Evolve number and would not help).
 */
export const linkAction = (picked: { custSequenceId?: string; truegearCustomerId?: string }): "repoint" | "link" | null =>
  !picked.custSequenceId ? null : picked.truegearCustomerId ? "repoint" : "link";

export type Tone = "info" | "success" | "warning" | "danger";
export interface PushStateView { label: string; tone: Tone; detail: string; stale: boolean }

/** How the push state reads on Send Sale to Evolve. `null` = never sent from TrueGear. */
export function pushStateView(m: EvolvePushMarker | null | undefined, nowIso: string, staleMinutes = DEFAULT_PUSH_STALE_MINUTES): PushStateView | null {
  if (!m || typeof m !== "object" || !m.state) return null;
  if (m.state === "done") {
    return m.conflict
      ? { label: "Sent — number not recorded", tone: "warning", detail: `Evolve returned ${m.dealNumber ?? "a deal number"} but it is already on another deal: ${m.conflict}`, stale: false }
      : { label: `In Evolve: ${m.dealNumber ?? "—"}`, tone: "success", detail: m.resolution ? `Resolved by a manager: ${m.resolution.reason}` : "Created in Evolve by TrueGear.", stale: false };
  }
  if (m.state === "failed") return { label: "Not sent — failed", tone: "danger", detail: m.error ?? (m.resolution ? `Resolved by a manager: ${m.resolution.reason}` : "Evolve did not create the sales order."), stale: false };
  const stale = Date.parse(nowIso) - Date.parse(m.at) >= staleMinutes * 60_000;
  return stale
    ? { label: "In progress — no answer", tone: "warning", detail: "Evolve has not answered. Do not send again; a manager can resolve it (TrueGear checks Evolve for the order).", stale: true }
    : { label: "Sending to Evolve…", tone: "info", detail: "Waiting for Evolve. Do not send again.", stale: false };
}
