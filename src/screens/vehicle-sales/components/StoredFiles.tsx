// Components for stored files: real photo capture, PDF / image upload, and
// display of stored files and signatures. Each upload returns a StoredFile
// that the screen saves inside its own record. Where a file goes (private
// store / legacy vehicle-photo upload / not stored) is decided in files.ts.

import { useRef, useState } from "react";
import { FileText, Paperclip, Loader2, ExternalLink } from "lucide-react";
import toast from "react-hot-toast";
import { PhotoSlot, SmallButton } from "./ui";
import { getDocumentDownloadUrl } from "../../../api/vehicleSales.api";
import { DOCUMENT_ACCEPT, IMAGE_ACCEPT, isPdf, storeFile, type DocType, type StoredFile } from "./files";
import { useStoredFileUrl } from "./useStoredFileUrl";

/**
 * A photo slot that captures a real picture (camera on phones / tablets, file
 * picker on desktop) and stores it on the server.
 */
export function StoredPhotoSlot({ label, file, docType, ownerKey, onStored, disabled, meta }: {
  label: string;
  file?: StoredFile | null;
  docType: DocType;
  /** The owning record: stock no., test drive no., deal no. … */
  ownerKey: string;
  onStored: (file: StoredFile) => void;
  disabled?: boolean;
  meta?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = useStoredFileUrl(file);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const saved = await storeFile(f, docType, ownerKey, { label, capturedAt: new Date().toISOString() });
    setBusy(false);
    if (saved) onStored(saved);
  };
  return (
    <>
      <PhotoSlot label={label} captured={!!file} imageUrl={url} busy={busy}
        meta={file ? meta ?? new Date(file.capturedAt ?? file.uploadedAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : undefined}
        onCapture={() => { if (!disabled) input.current?.click(); }} />
      <input ref={input} type="file" accept={IMAGE_ACCEPT} capture="environment" className="hidden" aria-label={`${label} photo`}
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}

/** Uploads PDF / JPG / PNG / WEBP documents. */
export function FileUploadButton({ docType, ownerKey, label = "Attach document", onStored, disabled }: {
  docType: DocType;
  ownerKey: string;
  label?: string;
  onStored: (file: StoredFile) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const saved = await storeFile(f, docType, ownerKey, { label: f.name });
    setBusy(false);
    if (saved) { onStored(saved); toast.success(`${f.name} attached`); }
  };
  return (
    <>
      <SmallButton icon={busy ? Loader2 : Paperclip} disabled={disabled || busy} onClick={() => input.current?.click()}>{busy ? "Uploading…" : label}</SmallButton>
      <input ref={input} type="file" accept={DOCUMENT_ACCEPT} className="hidden" aria-label={label}
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
    </>
  );
}

// Private documents get their (audited, short-lived) link only when opened,
// so listing documents does not issue links for every row.
function PrivateFileLink({ file }: { file: StoredFile }) {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (!file.documentId) return;
    setBusy(true);
    try {
      const r = await getDocumentDownloadUrl(file.documentId);
      if (!r.data?.url) throw new Error(r.error?.message || "Not available");
      window.open(r.data.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? "The document could not be opened");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => void open()} disabled={busy}
      className="inline-flex items-center gap-1.5 text-[12px] text-[#ff4f31] hover:underline min-w-0 cursor-pointer disabled:cursor-wait">
      {isPdf(file) ? <FileText size={13} className="shrink-0" /> : <ExternalLink size={13} className="shrink-0" />}
      <span className="truncate">{file.label || file.name}</span>
    </button>
  );
}

function LegacyFileLink({ file }: { file: StoredFile }) {
  const url = useStoredFileUrl(file);
  return (
    <a href={url ?? undefined} target="_blank" rel="noreferrer" aria-disabled={!url}
      className="inline-flex items-center gap-1.5 text-[12px] text-[#ff4f31] hover:underline min-w-0">
      {isPdf(file) ? <FileText size={13} className="shrink-0" /> : <ExternalLink size={13} className="shrink-0" />}
      <span className="truncate">{file.label || file.name}</span>
    </a>
  );
}

const StoredFileLink = ({ file }: { file: StoredFile }) => (file.documentId ? <PrivateFileLink file={file} /> : <LegacyFileLink file={file} />);

/** List of stored documents with who / when. */
export function StoredFileList({ files, empty = "No documents attached." }: { files: StoredFile[]; empty?: string }) {
  if (!files.length) return <p className="text-[12px] text-[#999]">{empty}</p>;
  return (
    <ul className="space-y-1.5">
      {files.map((f) => (
        <li key={f.documentId ?? f.path} className="flex items-center justify-between gap-2">
          <StoredFileLink file={f} />
          <span className="text-[11px] text-[#999] shrink-0">{f.uploadedBy} · {new Date(f.uploadedAt).toLocaleDateString("en-GB")}</span>
        </li>
      ))}
    </ul>
  );
}

/** A stored signature image. */
export function StoredSignature({ file, caption }: { file: StoredFile; caption?: string }) {
  const url = useStoredFileUrl(file);
  return (
    <figure>
      {url ? <img src={url} alt={file.label ?? "Signature"} className="h-24 w-full object-contain border border-[#e5e7eb] rounded-lg bg-white" />
        : <div className="h-24 border border-dashed border-[#e5e7eb] rounded-lg" />}
      <figcaption className="text-[11px] text-[#999] mt-1">{caption ?? `Signed ${new Date(file.capturedAt ?? file.uploadedAt).toLocaleString("en-GB")} · stored by ${file.uploadedBy}`}</figcaption>
    </figure>
  );
}
