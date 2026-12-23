// B13a (doc 60): opens Evolve Stock Check (Goods Receipt, else Stock) for a user who can open it; null otherwise.
import { useNavigate } from "react-router-dom";
import { useSalesAccess } from "../access";
import { screenPath } from "../registry";
/** B13a: the Readiness card's link to Evolve Stock Check (shown when a stock check blocks the push). */
export function useEvolveStockCheckLink(): (() => void) | null {
  const navigate = useNavigate();
  const { canScreen } = useSalesAccess();
  return canScreen("goods-receipt", "evolve-stock-check") ? () => navigate(screenPath("goods-receipt", "evolve-stock-check"))
    : canScreen("stock", "evolve-stock-check") ? () => navigate(screenPath("stock", "evolve-stock-check")) : null;
}
