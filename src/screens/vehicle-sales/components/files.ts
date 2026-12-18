// Non-component helpers for stored Vehicle Sales files. Components are in
// StoredFiles.tsx (react-refresh: component files export components only).
//
// Batch 1.3 — where a file goes:
//   * private document store ON  → every file goes there (authorised per
//     record on the server; downloads through short-lived audited links);
//   * private document store OFF → only vehicle photos (receipt QC and damage
//     photos) use the legacy operational upload; confidential files
//     (signatures, licence images, handover photos, claim documents) are NOT
//     stored at all — the screen records that they were captured on screen,
//     as before Phase 0. They are never put in the public bucket.

import toast from "react-hot-toast";
import {
  getDocumentsStatus, uploadDocument, uploadSalesFile,
  type DocOwnerType, type FileOwnerType, type StoredFile,
} from "../../../api/vehicleSales.api";

export type { StoredFile, FileOwnerType };

export const DOCUMENT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

/** Server document categories (WorkShopBackend …/documentCategories.ts). */
export type DocType =
  | "receipt_photo" | "receipt_signature" | "defect_photo" | "claim_document"
  | "test_drive_licence" | "test_drive_signature" | "handover_photo" | "handover_signature"
  | "quote_attachment" | "deal_document";

/** Vehicle photos that may still use the legacy upload while the private store is off. */
const LEGACY_ALLOWED: Partial<Record<DocType, FileOwnerType>> = { receipt_photo: "receipt", defect_photo: "defect" };

/** Owner record type in the private store for a category. */
const OWNER_OF: Record<DocType, DocOwnerType> = {
  receipt_photo: "receipt", receipt_signature: "receipt", defect_photo: "receipt", claim_document: "receipt",
  test_drive_licence: "test-drive", test_drive_signature: "test-drive",
  handover_photo: "handover", handover_signature: "handover",
  quote_attachment: "quote", deal_document: "deal",
};

let statusLoad: Promise<boolean> | null = null;
/** Whether the private document store is on (asked once per page load). */
export function privateDocumentsEnabled(): Promise<boolean> {
  statusLoad ??= getDocumentsStatus().then((r) => !!r.data?.enabled).catch(() => {
    statusLoad = null;
    return false;
  });
  return statusLoad;
}

export type StorageRoute = "private" | "legacy" | "none";

/** Where a file of this category can be stored right now. */
export async function storageRoute(docType: DocType): Promise<StorageRoute> {
  if (await privateDocumentsEnabled()) return "private";
  return LEGACY_ALLOWED[docType] ? "legacy" : "none";
}

const message = (err: unknown) =>
  (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message
  ?? ((err as { response?: unknown })?.response ? "The server refused the file." : "The TrueGear server could not be reached.");

/**
 * Stores one file for the record `ownerKey`. Returns what to keep in the
 * owning record, or null after showing why it was not stored.
 */
export async function storeFile(file: File, docType: DocType, ownerKey: string, meta: { label?: string; capturedAt?: string } = {}): Promise<StoredFile | null> {
  try {
    const route = await storageRoute(docType);
    if (route === "none") {
      toast.error(`${meta.label ?? "This file"} is not stored: the private document store is not switched on yet.`);
      return null;
    }
    if (route === "private") {
      const res = await uploadDocument(file, { type: OWNER_OF[docType], key: ownerKey }, docType, meta);
      if (!res.success || !res.data) throw new Error(res.error?.message || "Upload failed");
      const d = res.data;
      return {
        path: "", documentId: d.id, docType, name: d.label ?? docType, contentType: d.contentType, size: d.sizeBytes,
        label: meta.label ?? d.label ?? undefined, uploadedAt: d.uploadedAt, uploadedBy: d.uploadedByName, capturedAt: d.capturedAt ?? meta.capturedAt,
      };
    }
    const res = await uploadSalesFile(file, { type: LEGACY_ALLOWED[docType]!, key: ownerKey }, meta);
    if (!res.success || !res.data) throw new Error(res.error?.message || "Upload failed");
    return { ...res.data, docType };
  } catch (err) {
    toast.error(`${meta.label ?? file.name} was not saved: ${message(err)}`);
    return null;
  }
}

/** A SignaturePad PNG data URL as an uploadable file. */
export function dataUrlToFile(dataUrl: string, name: string): File {
  const [head, b64] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "image/png";
  const bytes = Uint8Array.from(atob(b64 ?? ""), (c) => c.charCodeAt(0));
  return new File([bytes], name, { type: mime });
}

/** Stores a signature drawn on the SignaturePad. */
export function storeSignature(dataUrl: string, docType: DocType, ownerKey: string, label: string): Promise<StoredFile | null> {
  return storeFile(dataUrlToFile(dataUrl, "signature.png"), docType, ownerKey, { label, capturedAt: new Date().toISOString() });
}

export const isPdf = (f: Pick<StoredFile, "contentType" | "name">) => f.contentType === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");

/** Answer value recorded when a confidential capture could not be stored (private store off). */
export const NOT_STORED = "captured-not-stored";
