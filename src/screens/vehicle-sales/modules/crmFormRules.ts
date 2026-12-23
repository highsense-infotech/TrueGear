// CRM form rules shared by Add Enquiry, Lost Reasons Setup and the Lost Sales
// report (B03). Pure, so they run under Node's test runner; the screens pass
// CRM_RULES_ENABLED (featureFlags.ts) where a rule depends on it.

// ── Company contact person (Add Enquiry) ─────────────────────────────────────

/**
 * Is the contact person required for a company enquiry?
 * - flag on (server VS_CRM_RULES_ENABLED on): always — the server refuses a
 *   company enquiry without one.
 * - flag off: only for a new company (not picked from search), as before B03.
 */
export function contactPersonRequired(crmRules: boolean, foundInSearch: boolean): boolean {
  return crmRules || !foundInSearch;
}

/** Validation message for the contact person of a company enquiry, or undefined. */
export function contactPersonError(name: string, crmRules: boolean, foundInSearch: boolean): string | undefined {
  return !name.trim() && contactPersonRequired(crmRules, foundInSearch) ? "Contact person is required" : undefined;
}

/** The contact person sent with a company enquiry: only when one was entered (never an empty object). */
export function contactPersonPayload(isCompany: boolean, name: string): { contactPerson?: { name: string } } {
  const trimmed = name.trim();
  return isCompany && trimmed ? { contactPerson: { name: trimmed } } : {};
}

// ── Lost records that still count ────────────────────────────────────────────

interface LostRecord { enquiryId: string }
interface EnquiryStatusRef { id: string; status: string }

/**
 * Lost records for the lost-reason counts (Lost Sales report, Lost Reasons
 * Setup "Uses"). Since B03 a reopened enquiry keeps its lost record (history);
 * before B03 reopening deleted it. Leaving out records whose enquiry has been
 * reopened (no longer "Lost") keeps the counts as they were before B03.
 * A record whose enquiry is not loaded is kept, as before.
 */
export function lostStillCounted<T extends LostRecord>(lostDeals: readonly T[], enquiries: readonly EnquiryStatusRef[]): T[] {
  const status = new Map(enquiries.map((e) => [e.id, e.status]));
  return lostDeals.filter((d) => !status.has(d.enquiryId) || status.get(d.enquiryId) === "Lost");
}
