// Fuel level at arrival (B02 / BRD §10), in whole percent, for both receive
// forms (against a PO and without a PO). Pure, so it runs under Node's test
// runner; the screens pass RECEIVING_RULES_ENABLED (featureFlags.ts) as `required`.
//
// - required (flag on, server VS_RECEIVING_RULES_ENABLED on): must be entered.
// - not required (flag off): optional; when entered it must still be valid.
// Either way an empty field sends no fuelLevel (never NaN or 0).

/** Validation message for the fuel field, or undefined when it is fine. */
export function fuelError(value: string, required: boolean): string | undefined {
  if (value.trim() === "") return required ? "Enter the fuel level (0–100%)" : undefined;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? undefined : "Fuel level is a whole number from 0 to 100 (%)";
}

/** The part of the receive request that carries the fuel level: empty when nothing was entered. */
export function fuelLevelPayload(value: string): { fuelLevel?: number } {
  return value.trim() === "" ? {} : { fuelLevel: Number(value) };
}
