// Test helper (not used by the app): checks that texts contain none of the
// personal data printed on ELT's sample forms — customer, client-company and
// staff names, ID numbers and client account / registration numbers.
// The values are stored only as SHA-256 hashes (first 16 hex), so this file
// does not itself carry the personal data it checks for.
// Used by letterheadPrefill.test.ts and juristicForms.test.ts.

import { createHash } from "node:crypto";

const NAME_HASHES = new Set([
  "96d9632f363564cc", "6627835f988e2c5e", "a00c793aac14306a", "374fc583456a05bf", "1d3074e712a03808", "0e89515b408ad1a2",
  "b78469618fb15871", "0a2e6329719595cc", "4697c20f8a70fcad", "53d6a37a8cb8fa99", "d979885447a413ab", "2738514403d06022",
  "a024f642d3115a27", "908aa043e7c01be3", "c1d61f4225ffb99c", "f425da0b0674db48", "c9938eba75683d53", "e3d676f0119be433",
  "1ba9e717d8de859b", "de035ba56c845fe5", "835ef72ec26025b7", "1cfcffbd0d0536e2", "77a685e52a2940b9", "ae9ea3c22f00baeb",
]);
const NUMBER_HASHES = new Set([
  "7e046cb375277a67", "af53aaf87656940f", "9e4efb801ff3fbb0", "ed45f5aca71bef48", "dfaf2c888ec84bd6", "a059894019bf9f72",
  "1bf485ed17c1176c", "b4fa0b207f57978e", "ec04b60aad403a4c", "685b3431c1ef6c0d", "5c01c809d0acd6f1", "c463a2231817b0b0",
  "ec4fa1b83e24703f", "9cfa9dc75554bc94", "3b2bd43a6a38edab", "ef2b578c9050e958", "242dea9f17a3f9b6", "32672eb267c7936d",
]);
const h = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** The first problem found in `texts` (a name, an ID-like or listed number), or null when clean. */
export function findPersonalData(texts: string[]): string | null {
  for (const s of texts) {
    for (const word of s.toLowerCase().split(/[^a-z]+/).filter(Boolean)) {
      if (NAME_HASHES.has(h(word))) return `personal name near: ${s.slice(0, 40)}`;
    }
    for (const run of s.match(/\d[\d\s/-]*\d/g) ?? []) {
      const digits = run.replace(/\D/g, "");
      if (NUMBER_HASHES.has(h(digits))) return `personal / client number near: ${s.slice(0, 40)}`;
      if (digits.length === 13) return `13-digit (ID-number-like) value near: ${s.slice(0, 40)}`;
    }
  }
  return null;
}
