// Juristic Finance Application and Ownership Structure (UBO) Declaration
// (doc 25, Phase A6) — pure data and rules, no React, tested with Node
// (juristicForms.test.ts). Print screens: modules/JuristicForms.tsx.
//
// Print only, for wet signature. Pre-filled only with what TrueGear already
// holds for the customer (name, reg. no., phone, e-mail); everything else —
// shareholders, directors, UBOs, ID numbers, addresses, income, banking … —
// prints blank (capturing it is Phase B1 / B2). Nothing is stored or uploaded;
// KYC stays off. The printout never shows personal data beyond what the
// customer record already holds.

import type { Letterhead } from "./letterhead";

/** Company / CC / trust customers get these forms; individual buyers use the existing Finance Application. */
export const isJuristicCustomer = (c: { type?: string } | undefined | null) => c?.type === "Company";

export const ENTITY_TYPES = ["CC", "PTY (LTD)", "TRUST", "IND.", "OTHER"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

const ENTITY_ALIASES: Record<string, EntityType> = {
  cc: "CC", "close corporation": "CC",
  "pty (ltd)": "PTY (LTD)", "pty ltd": "PTY (LTD)", "(pty) ltd": "PTY (LTD)", "private company": "PTY (LTD)",
  trust: "TRUST",
  other: "OTHER",
};

/**
 * The legal-entity box to tick: only when the customer record states its
 * entity type explicitly (an `entityType` field — captured from Phase B1).
 * "Company", or a name ending "(Pty) Ltd", is not an explicit type: no box.
 */
export function entityTypeBox(customer: { entityType?: unknown; type?: string } | undefined | null): EntityType | null {
  const v = typeof customer?.entityType === "string" ? customer.entityType.trim().toLowerCase().replace(/\s+/g, " ") : "";
  return ENTITY_ALIASES[v] ?? null;
}

export interface JuristicCustomer { name: string; type: string; phone: string; email: string; regNumber?: string; entityType?: unknown }

export interface JuristicFields {
  applicantName: string;
  regNo: string;
  entityType: EntityType | null;
  /** Not captured on the sales customer — always empty. */
  vatNo: string;
  /** Not captured on the sales customer (city only) — always empty. */
  physicalAddress: string;
  tel: string;
  email: string;
}

/** The application's pre-filled fields; anything not captured is "" (prints blank). */
export function juristicFields(c?: JuristicCustomer | null): JuristicFields {
  const ok = !!c && isJuristicCustomer(c);
  return {
    applicantName: ok ? c!.name : "",
    regNo: ok ? c!.regNumber ?? "" : "",
    entityType: ok ? entityTypeBox(c) : null,
    vatNo: "",
    physicalAddress: "",
    tel: ok ? c!.phone : "",
    email: ok ? c!.email : "",
  };
}

// ── Ownership Structure (UBO) Declaration ─────────────────────────────────────

/** Rows printed in each table — the same as ELT's sample form. */
export const RELATED_PARTY_ROWS = 4;
export const UBO_ROWS = 4;

/** The declaration's wording as printed on ELT's form. */
export const UBO_WORDING = {
  title: "OWNERSHIP STRUCTURE DECLARATION",
  intro: "Ownership Structure Declaration passed by all of the Directors/Members/Trustees/Partners of",
  nameHint: "[Complete Full Registered Name of Business]",
  regLabel: "Registration Number:",
  regHint: "[Complete the Company Registration Number] (\"the Corporation\")",
  disclosed: "WHEREIN IT IS DISCLOSED",
  structure: "That the shareholding / Voting Rights / Membership Interest is correctly reflected in the below stated ownership structure:",
  relatedHeaders: ["Name of Related Party", "Identification / Registration Number", "Shareholding / Membership Percentage", "Voting Rights Percentage", "Contact Number"],
  uboHeading: "As per the above declaration, The Ultimate Beneficial Owner/s of the Corporation (\"UBO's\") are as follows:",
  /** Partly illegible on the scanned sample: printed with a [confirm] marker (25a question 16). */
  uboNote: "** The UBO is the primary NATURAL person/s the \"STAND BEHIND\" the entity and its activities. They are the person/s who have the ultimate ownership and control over an entity",
  uboHeaders: ["Name and Surname", "Identification Number", "Address"],
  signature: { name: "Name:", id: "Identity Number:", place: "Place of Signature:", date: "Date:", signature: "Signature: (Duly Authorised)" },
} as const;
export const CONFIRM_UBO_NOTE = "[confirm: wording — partly illegible on the scanned sample; 25a question 16]";

export interface UboFields { businessName: string; registrationNumber: string }

/** The declaration's pre-filled fields: only the registered name and registration number. */
export function uboFields(c?: JuristicCustomer | null): UboFields {
  const ok = !!c && isJuristicCustomer(c);
  return { businessName: ok ? c!.name : "", registrationNumber: ok ? c!.regNumber ?? "" : "" };
}

/** The optional directors line under the letterhead documents: null when not set (nothing printed). */
export function directorsLineText(l: Pick<Letterhead, "directorsLine">): string | null {
  const t = (l.directorsLine ?? "").trim();
  return t ? t : null;
}
