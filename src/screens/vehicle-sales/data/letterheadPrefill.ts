// "Prefill from ELT sample formats" (doc 25, Phase A0 follow-up): company
// details and terms text taken from ELT's sample forms (docs/formats, read
// 18 Dec 2026), applied to Settings › Letterhead & Terms on request.
// The ONLY file holding sample-derived data; imported only by
// modules/Letterhead.tsx (lazy-loaded with that screen).
//
// Rules (decided 18 Dec 2026; notes model after the save/reload defect):
// * Only fields that still hold a "[ … ]" placeholder are filled; a value
//   someone typed (or cleared to empty) is never overwritten. Nothing is saved:
//   the screen fills the form and the user presses Save.
// * agreed  — the same value on two or more samples: filled as is.
// * single  — found on one sample only (bank details: Proforma; FSP no.: OTP):
//   the clean value is filled AND a confirmation note is added
//   (Letterhead.toConfirm), so it stays highlighted until someone checks it.
// * conflict — the samples disagree: the field is left empty and a note lists
//   the options; picking one applies it (incl. several fields at once for the
//   postal address).
// * clear — parts emptied because a conflict option sets them.
// Values stay clean (format checks apply) and notes are never cut short: the
// earlier "[value — from … sample, confirm]" values were cut by reading limits.
// Notes and "[… confirm …]" markers in terms keep "Confirmed by ELT" blocked
// (letterhead.ts placeholderFields).
// * No personal data: no customer or staff names, ID or client account numbers.
//   The proforma's fraud warning uses the payment-verification contact fields.
// * Terms are copied verbatim (the samples' spelling and numbering kept — the
//   OTP numbers clauses 7 and 8 twice); only wrapped print lines are rejoined.

import { FIELD_LABELS, getAt, isPlaceholder, setAt, type ConfirmOption, type DocType, type Letterhead } from "./letterhead.ts";

export type PrefillKind = "agreed" | "single" | "conflict" | "clear";

export interface FieldPrefill {
  path: string;
  label: string;
  kind: PrefillKind;
  /** The value filled in ("" for a conflict and for cleared parts). */
  value: string;
  /** Where the value was read. */
  sources: string;
  /** conflict: the competing values, where each was printed, and the fields each sets. */
  options?: ConfirmOption[];
}

const field = (path: string, kind: PrefillKind, value: string, sources: string, options?: ConfirmOption[]): FieldPrefill =>
  ({ path, label: FIELD_LABELS[path] ?? path, kind, value, sources, ...(options ? { options } : {}) });
const opts = (path: string, list: [string, string][]): ConfirmOption[] => list.map(([value, sources]) => ({ label: value, sources, set: { [path]: value } }));

const POSTAL_OPTIONS: ConfirmOption[] = [
  { label: "PO Box 82215, Southdale 2135", sources: "Proforma, UBO form",
    set: { "postalAddress.line1": "PO Box 82215", "postalAddress.suburb": "Southdale", "postalAddress.city": "", "postalAddress.postalCode": "2135" } },
  { label: "PO Box 90714, Bertsham 2013", sources: "Delivery & Acceptance receipt",
    set: { "postalAddress.line1": "PO Box 90714", "postalAddress.suburb": "Bertsham", "postalAddress.city": "", "postalAddress.postalCode": "2013" } },
];
const ALL_SAMPLES = "Quote, OTP, Proforma, UBO form, Delivery & Acceptance receipt";

export const FIELD_PREFILLS: FieldPrefill[] = [
  field("entityName", "conflict", "", "Quote, OTP, Proforma, UBO form", opts("entityName", [
    ["ELT Parts and Service (PTY) LTD", "Quote, OTP"], ["ELT Parts & Service (Pty) Ltd", "Proforma, UBO form"], ["ELT Group (PTY) LTD", "Quote page 2"],
  ])),
  field("tradingName", "agreed", "ELT Group", "Quote, OTP, Proforma"),
  field("registrationNo", "agreed", "2013/088895/07", "Quote, OTP"),
  field("vatNo", "agreed", "4300267491", "Quote, OTP"),
  field("fspNo", "single", "24337", "OTP"),
  field("streetAddress.line1", "agreed", "101 Turffontein Road", ALL_SAMPLES),
  field("streetAddress.suburb", "agreed", "Glenesk", ALL_SAMPLES),
  field("streetAddress.city", "agreed", "Johannesburg", ALL_SAMPLES),
  field("streetAddress.postalCode", "conflict", "", "Quote, Proforma, UBO form, Delivery & Acceptance receipt", opts("streetAddress.postalCode", [
    ["2091", "Quote, Proforma, UBO form"], ["2190", "Delivery & Acceptance receipt"],
  ])),
  field("postalAddress.line1", "conflict", "", "Proforma, UBO form, Delivery & Acceptance receipt", POSTAL_OPTIONS),
  // The postal options set these parts, so their placeholders are emptied.
  field("postalAddress.suburb", "clear", "", "set by the postal address option"),
  field("postalAddress.city", "clear", "", "set by the postal address option"),
  field("postalAddress.postalCode", "clear", "", "set by the postal address option"),
  { path: "phones.0.number", label: "Phone 1 (Tel)", kind: "agreed", value: "011 683 3364", sources: ALL_SAMPLES },
  field("fax", "conflict", "", ALL_SAMPLES, opts("fax", [
    ["011 434 0854", "Quote, Proforma, UBO form"], ["011 434 4388", "OTP"], ["011 683 3523", "Delivery & Acceptance receipt"],
  ])),
  // Bank details appear on the Proforma only. A wrong account misdirects customer payments: keep them flagged until checked.
  field("bank.accountName", "single", "ELT PARTS & SERVICE (PTY) LTD t/a ELT GROUP", "Proforma"),
  field("bank.bankName", "single", "Standard Bank", "Proforma"),
  field("bank.accountType", "single", "Business Current Account", "Proforma"),
  field("bank.accountNumber", "single", "061378844", "Proforma"),
];

/** Left as placeholders: nothing on the samples, or personal data. */
export const NOT_PREFILLED: { label: string; reason: string }[] = [
  { label: "Email, website", reason: "not on any sample" },
  { label: "Bank branch and branch code", reason: "not on any sample (25a question 9)" },
  { label: "Payment verification contact and phone", reason: "the sample names a staff member — ELT to choose (25a question 9)" },
  { label: "UBO declaration and vehicle movement terms", reason: "no printed terms text on those samples" },
];

export const TERMS_PREFILLS: { doc: DocType; label: string; sources: string; text: () => string }[] = [
  { doc: "quote", label: "Quotation terms", sources: "Quote pages 1–2 (two sentences marked [confirm])", text: () => QUOTE_TERMS },
  { doc: "otp", label: "Offer to Purchase conditions (FAW and Tata clauses as printed)", sources: "OTP page 2", text: () => OTP_CONDITIONS },
  { doc: "proforma", label: "Proforma conditions (contact from the payment-verification fields)", sources: "Proforma", text: () => PROFORMA_CONDITIONS },
  { doc: "deliveryAcceptance", label: "Delivery & Acceptance declaration", sources: "Delivery & Acceptance receipt", text: () => DELIVERY_ACCEPTANCE_DECLARATION },
  { doc: "maintenanceRequest", label: "Maintenance contract request notes", sources: "FAW Quotation Request Form", text: () => MAINTENANCE_REQUEST_NOTES },
  { doc: "juristicFinance", label: "Juristic finance application consent (section 9)", sources: "Juristic Finance Application page 2", text: () => JURISTIC_FINANCE_CONSENT },
];

// ── Applying ─────────────────────────────────────────────────────────────────

export interface PrefillPlan {
  /** What will be filled, in order. */
  fields: FieldPrefill[];
  terms: { doc: DocType; label: string; sources: string }[];
  /** Left alone because someone typed a value (or the field is gone). */
  kept: { label: string; reason: string }[];
  /** The letterhead after filling — the form is set to this; nothing is saved. */
  next: Letterhead;
}

/** True when the field already holds exactly what the prefill would put there (incl. its note). */
function alreadyPrefilled(l: Letterhead, f: FieldPrefill, now: string): boolean {
  if (now !== f.value) return false;
  if (f.kind === "agreed" || f.kind === "clear") return true;
  const n = l.toConfirm[f.path];
  return !!n && n.kind === f.kind && n.value === f.value;
}

/**
 * What the prefill would do to `current`. A field is filled only while it holds
 * a "[ … ]" placeholder; a terms text only while it is still a placeholder.
 * So a second run changes nothing.
 */
export function planPrefill(current: Letterhead): PrefillPlan {
  let next = current;
  const fields: FieldPrefill[] = [];
  const kept: PrefillPlan["kept"] = [];
  for (const f of FIELD_PREFILLS) {
    const now = getAt(next, f.path);
    if (typeof now !== "string") { kept.push({ label: f.label, reason: "field not present (e.g. phone row removed)" }); continue; }
    if (alreadyPrefilled(next, f, now)) continue;
    if (!isPlaceholder(now)) { kept.push({ label: f.label, reason: now.trim() ? "has a typed value" : "was cleared on purpose" }); continue; }
    next = setAt(next, f.path, f.value);
    if (f.kind === "single" || f.kind === "conflict") {
      next = { ...next, toConfirm: { ...next.toConfirm, [f.path]: { kind: f.kind, sources: f.sources, value: f.value, ...(f.options ? { options: f.options } : {}) } } };
    }
    fields.push(f);
  }
  const terms: PrefillPlan["terms"] = [];
  for (const t of TERMS_PREFILLS) {
    const now = next.terms[t.doc].general;
    const text = t.text();
    if (now === text) continue;
    if (!isPlaceholder(now)) { kept.push({ label: t.label, reason: now.trim() ? "has typed text" : "was cleared on purpose" }); continue; }
    next = { ...next, terms: { ...next.terms, [t.doc]: { ...next.terms[t.doc], general: text } } };
    terms.push({ doc: t.doc, label: t.label, sources: t.sources });
  }
  return { fields, terms, kept, next };
}

/** Every text this file would put into the letterhead (used by the tests). */
export function allPrefillStrings(): string[] {
  return [
    ...FIELD_PREFILLS.flatMap((f) => [f.value, ...(f.options ?? []).flatMap((o) => [o.label, ...Object.values(o.set)])]),
    ...TERMS_PREFILLS.map((t) => t.text()),
  ];
}

// ── Sample terms (GENERATED from docs/formats; verbatim) ─────────────────────

const QUOTE_TERMS = "For financial options, please feel free to contact our F&I.\nPrice quoted does not include license fees. [confirm — TrueGear quotes still add on-road fees; open question 2]\nQuotation only valid for 15 days. [confirm — TrueGear quotes are valid for 14 days]\n* The above quotation is valid for 15 days, and subject to a signed Offer to Purchase. [confirm — TrueGear quotes are valid for 14 days]\n\nWith reference to most recent enquiry, we take great pleasure in submitting our quotation -\nImportant information about the ELT Group dealer structure:\n• New commercial vehicles\n• New and used parts – 24 hour standby\n• Fully fledged workshop facility in Turffontein\n• Full maintenance and service contracts available on request\n• We also offer professional driver training\n• 24/7 Breakdown Roadside Assist\nTerms of Payment\nOur terms are strictly C.O.D or on confirmation of finance from accredited financial institutions.\nAll deposits are payable before delivery. In case of financed deals, a valid signed release note should be supplied prior to delivery\nWarranty\nThe warranty as quoted is only valid if the vehicle is maintained by an authorized OEM dealership or with an alternate written agreement with the Manufacturer.\nPlease ask your sales consultant for available accessories on the model quoted, for example, Bull Bars, Aero Kits, Hydraulic systems etc. Supplier’s warranties may vary. Please request the warranty documents from your sales consultant.\nWarranty coverage is indicated in the comments section.\nThis warranty commences form the original date of delivery.\nFor all applications where service intervals are based on engine operating hours, an hour meter must be fitted.\nPlease request a comprehensive copy of the warranty terms and conditions from your consultant.\nDelivery\nAll vehicles are available ex stock subject to prior sale. Exact delivery schedule will be confirmed closer to the conclusion of the deal.\nAll vehicles are assembled in different factory locations in South Africa, and are driven by road to the dealer locations. The vehicles are also driven by road for bodybuilding purposes and therefor delivery mileage will apply accordingly.\nPlease contact your sales consultant for more information.\nService and Parts Availability\nOur major spare parts holding is based in Turffontein, Johannesburg\nAll fast moving parts are stocked at our warehouse.\nThe central spare parts warehouse of the OEM is situated in Johannesburg. Any urgent parts can be procured urgently from the central warehouse on a daily basis. Our assurance to our customers is that parts will be quickly and reliably dispatched to you with the utmost speed and accuracy.\nWe also have a state of the art workshop situated in Turffontein to cater to the after sales requirements of our customers.\nThe workshop has 15 bays and is Cummins, Merseta and OEM approved.\nWe also offer a 24Hr 7 days a week breakdown assistance for our customers.\nConclusion\nIn conclusion we would like to thank you for considering ELT to be your purchase dealer of choice. If you have any further queries please feel free to contact your sales consultant.";

const OTP_CONDITIONS = "Conditions of Offer - New Vehicles\nDefinitions\n1. \"I\", \"me\" and \"my\" refer to the Purchaser; and \"you\" and \"the Company\" refers to this Company which is the Seller, and \"us\" or \"we\" refers to the Company and Me.\n2. \"Offer\" means this offer to purchase that I have made to the Company on the terms and conditions contained in this document. Once the Company has accepted this offer, I acknowledge that it will become a binding contract between us.\nGeneral Conditions of Offer\n3. I acknowledge and agree that until a duly authorised manager on behalf of the Company accepts the offer in writing, Company will not be obliged to make available or deliver the vehicle to me.\n4. If the Company accepts this offer, I acknowledge and agree that:\n4.1. I will be liable for, and agree to pay in cash against delivery of the vehicle, the balance of\n4.2.the purchase price which includes, amongst others, those additional items which are calculated on the vehicle price, as contained in this offer; Risk in the vehicle shall pass to me on delivery;\n4.3. Although the vehicle has been delivered to me, the Company will continue to own the vehicle until I have paid to the Company all the moneys that I owe.\nDelivery\n5. I accept and agree that delivery of the vehicle (plus any additional items and services I order) will be made:\n5.1. On the date and at the time as agreed with the Company, at the Company's premises, or\n5.2. On any other date and time and / or premises as the Company may reasonably advise me.\n6. I also accept and acknowledge that the Company will attempt to deliver the vehicle to me on the agreed date and at the agreed time, but the Company cannot promise delivery on that specific day, time or place since there are various factors beyond the Company's control which might affect the delivery of the vehicle.\n7. FAW Vehicles are assembled in Koega Plant in P.E and driven by road to the dealer locations.\nThe vehicles are also driven by road for bodybuilding purposes and therefore delivery mileage will apply accordingly.\n8. Tata Vehicle are driven by road from Rosslyn Plant in Pretoria or from Durban to the dealer locations.\nThe vehicles are driven by road for bodybuilding purposes and therefore delivery mileage will apply accordingly\nVehicle Specifications\n7. I acknowledge further that the manufacturer's sales and promotional material containing additional information regarding the vehicle, other than the specifications that the owner's manual (if available) contains, may no longer be available.\nManufacturer's Warranty, Service & Maintenance Plans - If Applicable or After-market Extended Warranty\n8. I confirm that the sale of the goods is subject to the manufacturer's warranty, service and / or maintenance plans and / or aftermarket extended warranty which is applicable.\n9. I acknowledge that the Company has advised me that the vehicle can only be used according to the exact manufacturer's specifications.\n10.I acknowledge that the Company has advised me that I must service the vehicle within the specified intervals as well as comply with all the terms of the manufacturer's warranty, service and / or maintenance plans, or else they could be annulled.\n11.I will read the manufacturer's warranty and user's manual and / or aftermarket warranty, and make myself fully aware of what must and must not be done with and to the goods, being the vehicle, the tyres and the extras, in order for the goods to function correctly and safely; and\n12. I will make myself familiar with what my obligations are in respect of the warranty, the warranty periods, the service requirements, and the terms and conditions which fall outside of the manufacturer's warranty.\nDeposit\n13. If I have paid a deposit, the Company will hold this deposit until they accept the offer. When they accept the offer, the deposit will be deducted from the balance of the purchase price. If I am in breach of this contract or if I am entitled to cancel it, I agree that the Company may deduct a reasonable charge for cancellation.\nSpecial Conditions of Sale\n14. Notwithstanding the insertion of the vehicle price on this offer, I undertake to pay the list price (i.e. the manufacturer's recommended retail price) that may apply at the date of the delivery of the vehicle to the Company by the manufacturer.\n15. I agree that the vehicle is new, notwithstanding –\n15.1. that it may have been driven under its own power with or without the distance travelled having been recorded on the odometer –\n15.1.1. from the plant where it was assembled to the place of delivery;\nor 15.1.2. for demonstration purposes; or\n15.1.3. for pre-delivery testing;\n15.2. that it may have incurred minor wear and tear in the course of 15.1.\n16. If the vehicle is not in stock, and I decide to proceed with the contract, Company will give me an estimate of when delivery can take place and I will agree to take delivery of the vehicle whether or not delivery takes place on, before or after the Company estimated delivery date. I will accept delivery of the vehicle when the Company has stock, as long as it:\n16.1. is of a make and model as set out in this offer; and\n16.2. differs only in certain minor respects because of changes in design on the part of the manufacturer.\nSpecial Conditions Relating To Trade-In - If Applicable\n17. I warrant that:\n17.1. the traded-in vehicle is my sole property;\n17.2. no other person has any right in or to it;\n17.3. it is not subject to any right of retention or other legal impediment.\n18. I hereby authorise the Company to settle any amount owing to the financial institution, or any third party, for my traded-in vehicle.\n19. I warrant that the date of first registration and / or the year of manufacture of the traded-in vehicle, together with all other information that I supply in respect of the vehicle, is correct and I agree and accept that you based your valuation on this warranty.\n20. I agree that the Company may either cancel the contract or reduce the value of the vehicle traded-in, if in the Company's opinion the vehicle traded-in is not in the same condition as it was when the Company valued it, or if the year of manufacture and / or the date of first registration or any other information that I supplied in respect of the vehicle is incorrect. I will be held responsible for the adjusted value.\nSupply Chain Responsibility\n21. The Company has advised me it will conduct a comprehensive pre-delivery inspection of the vehicle to reasonably confirm that the vehicle is in good order and condition and that there are no reasonably detectable mechanical and safety defects to the vehicle, before they deliver it to me.\n22. I accept that in the supply chain:\n22.1. The Company is only the seller of the goods and that it is not the manufacturer of the goods (the vehicle and tyres and extras); and\n22.2. Given the Company's role in the marketing and sale of the goods, as well as its pre-delivery inspection of the goods, the Company could not reasonably foresee any manufacturing defect, nor could it reasonably be discovered by the Company and the Company is therefore not responsible for any risk and / or losses which occur because of a manufacturing defect.\n23. If any risk which occurs due to a manufacturing defect causes damages or harm or loss, then I acknowledge that although I am entitled to approach the Company and the producer, importer or manufacturer for redress, the Company cannot reasonably be responsible for such damages or harm or loss. The Company has however undertaken to assist me in this regard as much as is reasonably possible.\nHazardous Nature of Motor Vehicle\n24. I am aware that a motor vehicle, and its various parts, are goods that could be dangerous and hazardous, and that if used contrary to specifications and / or instructions, or if used incorrectly, or inappropriately, or in a manner or for a purpose for which these good were not designed, or if I, or any other party, abuse or misuse the items, then these goods could cause damage, and harm or death.\nFit For Purpose\n25. I have read all of the material made available to me by the Company setting out the specifications and capabilities of the vehicle and I confirm that this vehicle is fit for the purpose for which I am purchasing it.\nReturn\n26. If I wish to return the vehicle to the Company for any reason whatsoever and I wanting to cancel the sale, then I understand that returning it and canceling the sale, the value of this vehicle will have depreciated. If I choose to do this, I understand that:\n26.1. I will immediately pay to the Company the full difference between the price I paid for the vehicle and the market price.\n26.2. I will also be liable for all costs that the Company will reasonably incur to restock the vehicle.\nMiscellaneous Conditions\n27.I hereby agree and consent to the jurisdiction of the Magistrate's Court for any action arising out of this offer, notwithstanding that the claim or the value of the matter in dispute might be more than the jurisdiction of the Magistrate's Court.\n28.No variation of these terms and conditions will be of any force or effect unless in writing and signed by both the Company and me.\n29.I have read the terms and conditions contained in this offer and I understand and accept them in every respect.\n30.If any of the terms and conditions in this agreement are found to be invalid then that will not annul the remainder";

const PROFORMA_CONDITIONS = "* Standard Conditions of Trade apply.\n* Goods remain property of ELT Parts & Services (Pty) Ltd until fully paid for.\n* The Signee is an acknowledged representative and accepts receipt hereof.\n*Due to the ever-increasing account fraud, we would like your company’s Financial Director to contact {{paymentVerification.contactName}} on {{paymentVerification.phone}} to confirm banking details before any payments are made.";

const DELIVERY_ACCEPTANCE_DECLARATION = "By signing this acceptance form and taking delivery of the vehicle, I understand that all risks including the following will transfer to me and is solely my responsibility:\n* Insuring and keeping the vehicle insured correctly\n* All fines\n* Upkeep and maintenance of the vehicle";

const MAINTENANCE_REQUEST_NOTES = "All fields above are compulsory to be completed.\nAll fields are to be signed before submission.";

const JURISTIC_FINANCE_CONSENT = "Customer (\"I/We/My/Our”) confirms and agrees on its behalf and on behalf of its directors, shareholders, members, partners and associates that The Finance House/Credit Provider is entitled, at any time, to communicate with any person to obtain and provide any information relating to My/Our payment behaviour, creditworthiness or defaults and herewith consents to The Finance House/Credit Provider sharing such information with third parties including its associates, credit bureau and funders for any purpose as contemplated in the Protection of Personal Information Act 4 of 2013 (“POPIA”):\n1. I/We agrees that The Finance House/Credit Provider may:\n1.1 make enquiries to confirm and verify any information I/We provided in its application;\n1.2 seek/supply information to/from any credit bureau when assessing My/Our application and at any time thereafter.\n2. I/We acknowledges and expressly consents that The Finance House/Credit Provider may:\n2.1 verify information I/We provided to The Finance House/Credit Provider and generally make whatever enquiries The Finance House/Credit Provider may deem necessary from any source whatsoever;\n2.2 process My/Our personal Information to conclude the required Agreement/s for Service rendering purposes;\n2.3 process and disclose My/Our personal information for purposes of the prevention, detection and reporting of fraud and criminal activities, the identification of the proceed of unlawful activities and the combating of money laundering activities;\n2.4 process and report on My/Our personal information to comply with an obligation imposed by applicable laws on The Finance House/Credit Provider; or\n2.5 provide My/Our personal information to it's subsidiaries and associated entities for purposes of marketing and referring potential business opportunities within our associated group of companies.\nAccess to Information and Financial Declaration I.R.O. The National Credit Act and Consumer Protection Act\nPlease note that by clicking ACCEPT, you are granting permission for The Finance House/Credit Provider to contact My/Our Auditors/Accounting Officers/Bankers authorising them to confirm that the information pertaining to My/Our application is true and correct in terms of the produced last year-end financial statements (if applicable), and where necessary obtain My/Our latest signed financial statements should I/We not attach same to this application.\nI/We understand that I will be liable for a monthly service fee in the event that my application for finance is approved and taken up.\nI/We hereby declare that the information provided by me is true and correct.";
