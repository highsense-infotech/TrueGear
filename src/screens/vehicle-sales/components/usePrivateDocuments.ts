// Whether the private document store is switched on (Batch 1.3). Null while
// the server is being asked. Screens use it to decide whether a confidential
// capture (signature, licence image, customer photo, claim PDF) is stored or
// only recorded as "captured on screen — not stored".

import { useEffect, useState } from "react";
import { privateDocumentsEnabled } from "./files";

export function usePrivateDocuments(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void privateDocumentsEnabled().then((v) => { if (live) setEnabled(v); });
    return () => { live = false; };
  }, []);
  return enabled;
}
