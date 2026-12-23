// Vehicle Sales feature flags read at build time. Every flag is OFF unless
// set to exactly "true" in the frontend environment (.env / build settings).
// Every production build sets each VITE_VS_* flag explicitly.
//
// Pairs with a server flag are switched in one maintenance window with users
// out: the FE build is staged, both flags are switched, then smoke-tested
// (docs/brd-analysis/51-switch-on-runbook.md). Where one side must lead (or stay
// on alone during the switch), each comment below names the harmless side.
//
// VITE_VS_ELT_FORMS — ELT print forms and their letterhead settings (doc 25,
//   Phase A). Off: the Letterhead & Terms screen is not in the registry (no
//   navigation, route or Home tile) and the existing print screens are unchanged.

export const ELT_FORMS_ENABLED = import.meta.env.VITE_VS_ELT_FORMS === "true";

// VITE_VS_RECEIVING_RULES — receiving rules (doc 31, B02). Pairs with the server
//   flag VS_RECEIVING_RULES_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: this frontend flag (the server alone refuses a
//   receipt without fuel level; this flag alone only makes fuel required in the
//   form and its PO / VIN actions answer "Not found"). Off: the fuel level at arrival is
//   optional on both receive forms (checked only when entered).
export const RECEIVING_RULES_ENABLED = import.meta.env.VITE_VS_RECEIVING_RULES === "true";

// VITE_VS_CRM_RULES — CRM rules (doc 32, B03). Pairs with the server flag
//   VS_CRM_RULES_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   Neither side is harmless alone (the server alone refuses some enquiry saves;
//   this flag alone drops the seed assignment rules unchecked). Off:
//   Add Enquiry asks for the company contact person only for a new company
//   (not one picked from search), as before B03.
export const CRM_RULES_ENABLED = import.meta.env.VITE_VS_CRM_RULES === "true";

// VITE_VS_LEGACY_REVIEW — legacy-deal finance-requirement review (doc 34, B04;
//   doc 22 Option C). Pairs with the server flag VS_LEGACY_REVIEW_ENABLED:
//   switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: the server (alone it has no screen; this flag alone
//   shows a panel whose actions answer "Not found"). Off:
//   the Legacy Finance Review screen is not in the registry (no navigation,
//   route or Home tile) and Sale Details shows no review panel.
export const LEGACY_REVIEW_ENABLED = import.meta.env.VITE_VS_LEGACY_REVIEW === "true";

// VITE_VS_PO_SHORT_CLOSE — purchase-order short-close (doc 35, B02b). Pairs with
//   the server flag VS_PO_SHORT_CLOSE_ENABLED, which needs migration 0083 and
//   VS_RECEIVING_RULES_ENABLED. Shown only when VITE_VS_RECEIVING_RULES is also
//   on. switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: the server (alone it has no button). Off: the
//   purchase-order screen has no short-close action.
export const PO_SHORT_CLOSE_ENABLED = import.meta.env.VITE_VS_PO_SHORT_CLOSE === "true";

// VITE_VS_QUOTE_DEAL_RULES — quote state machine and deal from the accepted
//   quote (doc 41, B01). Pairs with the server flag VS_QUOTE_DEAL_RULES_ENABLED:
//   switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: the server. With the server flag alone the old
//   screens' quotes and some deals are refused (nothing wrong is stored); with
//   this flag alone line snapshots are stored that the server never checked
//   (a deal is then refused from them until a new revision). Off: the
//   Quotation and Sale Details screens are unchanged and Settings has no Quote
//   Applications screen.
export const QUOTE_DEAL_RULES_ENABLED = import.meta.env.VITE_VS_QUOTE_DEAL_RULES === "true";

// VITE_VS_GATE_PASS_RULES — server gate pass, handover checklist on the server,
//   Ready to Hand Over from the server (doc 43, B08). Pairs with the server flag
//   VS_GATE_PASS_RULES_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   Only with the quote / deal pair on (the server answers 503 without it).
//   If one side must lead: the server (alone, the old Gate Pass screen's issue is
//   ignored; this flag alone gets "Not found" from the new routes). Off: Handover is
//   unchanged and Settings has no Handover Steps screen.
export const GATE_PASS_RULES_ENABLED = import.meta.env.VITE_VS_GATE_PASS_RULES === "true";

// VITE_VS_DEAL_VERSION_CHECK — deal-save version check, payments and
//   cancellation hardening (doc 44, B10). Pairs with the server flag
//   VS_DEAL_VERSION_CHECK_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: THIS frontend flag (on first, off last). With the
//   server flag alone every deal save from an old screen is refused (it sends no
//   version); with this flag alone the server drops the sent version (MVP-FIX1
//   F-7), so saves go through unchecked. Users reload open screens afterwards.
//   Off: deal saves, Payments and Cancel Sale are unchanged.
export const DEAL_VERSION_CHECK_ENABLED = import.meta.env.VITE_VS_DEAL_VERSION_CHECK === "true";

// VITE_VS_INVOICE_CHECK — Evolve invoice cross-check (doc 45, B09): the
//   check result and mismatch reasons, the "unverified" manager override and
//   "verify now", Evolve totals / GP and the total-difference warning on Sale
//   Status & Invoice; Evolve documents fetched for their deal. Pairs with the
//   server flag VS_INVOICE_CHECK_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: the server (alone it works, without the override and
//   "Verify now" buttons). Document scoping is NOT this flag: it is the
//   server-only VS_DOCUMENT_SCOPING_ENABLED (B09a), and Download Invoice always
//   sends the deal. Off: Sale Status & Invoice and Download Invoice are unchanged.
export const INVOICE_CHECK_ENABLED = import.meta.env.VITE_VS_INVOICE_CHECK === "true";

// VITE_VS_OTP_REQUIRED — offer-to-purchase record (doc 46, B11a): the OTP
//   panel on Sale Details (issue, frozen on-screen view, mark signed — not
//   stored —, cancel for managers) and "OTP required" on Finance Application
//   and Send Sale to Evolve. No printed OTP (14-011 waits for ELT). Pairs with
//   the server flag VS_OTP_REQUIRED_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: this frontend flag (alone, its OTP panel gets "Not
//   found"; the server flag alone refuses finance submit and the Evolve push
//   with no way to issue an OTP on screen). Off: the screens are unchanged.
//   (B09a document scoping, VS_DOCUMENT_SCOPING_ENABLED, needs no frontend flag:
//   Download Invoice always sends the deal and shows the server's "not found".)
export const OTP_REQUIRED_ENABLED = import.meta.env.VITE_VS_OTP_REQUIRED === "true";

// VITE_VS_QC_ENFORCED — arrival QC enforced on the server (doc 47, B06):
//   received units shown as "Awaiting QC"; Arrival Quality Check records the
//   result through the server (photos and signature "confirmed, not stored");
//   the damage report the server wrote; the manager release of a hold (with a
//   reason, never offered to the failing inspector). Pairs with the server flag
//   VS_QC_ENFORCED_ENABLED: switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: this frontend flag (alone, QC and release get "Not
//   found"; the server flag alone makes new receipts Awaiting QC with no screen
//   to inspect them). Off: the receiving screens are unchanged.
export const QC_ENFORCED_ENABLED = import.meta.env.VITE_VS_QC_ENFORCED === "true";

// VITE_VS_EVOLVE_SO_SERVER — the Evolve sales order built by the server (doc 55,
//   B14): Send Sale to Evolve sends only the deal id (the fleet panel only the
//   fleet sale id), shows the server's dry-run payload and gate result, the push
//   state (in progress / done / failed, with the Evolve deal number) and, on a
//   stale push, the manager's resolve action. The manual deal number stays while
//   Evolve writes are off. The server's real push also needs the offer-to-purchase
//   switch (VS_OTP_REQUIRED_ENABLED; B14a): switch on after the OTP stage (doc 51
//   stage 8). Pairs with the server flag VS_EVOLVE_SO_SERVER_ENABLED:
//   switch both in one maintenance window with users out (FE build staged,
//   both flags switched, then smoke-tested; docs/brd-analysis/51-switch-on-runbook.md).
//   If one side must lead: the server (alone, the old screen's full payload is
//   refused — only the deal id is read; this flag alone sends an id the old route
//   rejects). Off: Send Sale to Evolve is unchanged.
export const EVOLVE_SO_SERVER_ENABLED = import.meta.env.VITE_VS_EVOLVE_SO_SERVER === "true";

// VITE_VS_EVOLVE_STOCK_PULL — Evolve stock pull-first (doc 59, B13; DEC-2): Send to
//   Evolve Stock becomes the pull view (last pull, "Pull Evolve stock now" for Goods
//   Receipt approvers, "In Evolve stock" per unit); the old stock push (18) controls are
//   hidden; Goods Receipt and Stock get the Evolve Stock Check screen (exceptions); the
//   Stock screens show the "In Evolve stock" badge. Pairs with the server flag
//   VS_EVOLVE_STOCK_PULL_ENABLED: switch both in one maintenance window with users out
//   (FE build staged, both flags switched, then smoke-tested;
//   docs/brd-analysis/51-switch-on-runbook.md), before VITE_VS_EVOLVE_SO_SERVER.
//   If one side must lead: the server (alone, the old stock push is refused and the
//   screen still offers it; this flag alone calls a pull route that answers "Not found").
//   Off: the receiving and stock screens are unchanged.
export const EVOLVE_STOCK_PULL_ENABLED = import.meta.env.VITE_VS_EVOLVE_STOCK_PULL === "true";
