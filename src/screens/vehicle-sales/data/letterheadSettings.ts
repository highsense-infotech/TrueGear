// The saved letterhead and logos (data/letterhead.ts) for screens and print
// documents. Reads the Vehicle Sales settings loaded with the module; until
// something is saved, the bracketed placeholder seed is returned.

import { useMemo } from "react";
import { usePersistentState } from "./store";
import { LETTERHEAD_KEY, LOGOS_KEY, readLetterhead, readLogos, type Letterhead, type Logo } from "./letterhead";

export function useLetterhead() {
  const [storedLetterhead, saveLetterhead] = usePersistentState<unknown>(LETTERHEAD_KEY, null);
  const [storedLogos, saveLogos] = usePersistentState<unknown>(LOGOS_KEY, []);
  const letterhead = useMemo(() => readLetterhead(storedLetterhead), [storedLetterhead]);
  const logos = useMemo(() => readLogos(storedLogos), [storedLogos]);
  return {
    letterhead,
    logos,
    /** True once anything was saved (otherwise the placeholders are showing). */
    saved: storedLetterhead !== null && storedLetterhead !== undefined,
    saveLetterhead: (l: Letterhead) => saveLetterhead(l),
    saveLogos: (l: Logo[]) => saveLogos(l),
  };
}
