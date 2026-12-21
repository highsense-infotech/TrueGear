// The editable bank condition and decline-reason lists (doc 25, Phase B3),
// saved as Vehicle Sales settings (prefix "settings." → Settings write on the
// server). Until an admin saves a list, the defaults from the WesBank samples
// are used (data/financeDetails.ts).

import { useMemo } from "react";
import { usePersistentState } from "./store";
import {
  DEFAULT_DECLINE_REASONS, DEFAULT_FINANCE_CONDITIONS, FINANCE_CONDITIONS_KEY, FINANCE_DECLINE_REASONS_KEY,
  readFinanceList, type FinanceListItem,
} from "./financeDetails";

export function useFinanceLists() {
  const [storedConditions, saveConditions] = usePersistentState<unknown>(FINANCE_CONDITIONS_KEY, null);
  const [storedReasons, saveReasons] = usePersistentState<unknown>(FINANCE_DECLINE_REASONS_KEY, null);
  const conditions = useMemo(() => readFinanceList(storedConditions, DEFAULT_FINANCE_CONDITIONS), [storedConditions]);
  const declineReasons = useMemo(() => readFinanceList(storedReasons, DEFAULT_DECLINE_REASONS), [storedReasons]);
  return {
    conditions,
    declineReasons,
    saveConditions: (l: FinanceListItem[]) => saveConditions(l),
    saveDeclineReasons: (l: FinanceListItem[]) => saveReasons(l),
  };
}
