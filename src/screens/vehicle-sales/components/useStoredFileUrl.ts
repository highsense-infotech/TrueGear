// A fresh link for a stored Vehicle Sales file.
//   * Private store (documentId): the server authorises the request, audits
//     it and returns a short-lived link; it is cached here until shortly
//     before it expires, so redraws do not create new audit rows.
//   * Legacy operational photos (path): re-signed through /files/url.
// Links are never saved in records.

import { useEffect, useState } from "react";
import { getDocumentDownloadUrl, getSalesFileUrl } from "../../../api/vehicleSales.api";
import type { StoredFile } from "./files";

const cache = new Map<string, { url: string; until: number }>();

async function fetchUrl(file: StoredFile): Promise<string | null> {
  if (file.documentId) {
    const hit = cache.get(file.documentId);
    if (hit && hit.until > Date.now()) return hit.url;
    const r = await getDocumentDownloadUrl(file.documentId);
    if (!r.data?.url) return null;
    cache.set(file.documentId, { url: r.data.url, until: new Date(r.data.expiresAt).getTime() - 5_000 });
    return r.data.url;
  }
  if (!file.path) return null;
  return (await getSalesFileUrl(file.path)).data?.url ?? null;
}

export function useStoredFileUrl(file: StoredFile | null | undefined): string | null {
  const id = file?.documentId || file?.path || "";
  const [fetched, setFetched] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!id || !file) return;
    let live = true;
    fetchUrl(file)
      .then((url) => { if (live) setFetched({ id, url }); })
      .catch(() => { /* not allowed or not reachable: show without a preview */ });
    return () => { live = false; };
    // `file` is identified by `id`; its other fields do not change the link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!id) return null;
  return fetched?.id === id ? fetched.url : file?.documentId ? null : file?.url ?? null;
}
