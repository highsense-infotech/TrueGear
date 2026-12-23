// B13 (doc 59): the "In Evolve stock" badge — Evolve's stocked date and stock no. from the
// server-owned receipt.evolveStock (only shown when VITE_VS_EVOLVE_STOCK_PULL=true).
import { CircleCheck } from "lucide-react";
import { Badge } from "./ui";
import { evolveStockBadge, stockNoHistory } from "../data/evolveStock";

/** The "In Evolve stock" badge for a receipt (null-safe). */
export function InEvolveStockBadge({ receipt }: { receipt: unknown }) {
  const b = evolveStockBadge(receipt);
  if (!b) return <span className="text-[12px] text-[#999]">Not seen in Evolve stock</span>;
  return (
    <span className="inline-flex flex-col gap-0.5">
      <Badge tone="green"><CircleCheck size={12} /> {b.label} · {b.date}</Badge>
      <span className="text-[11px] text-[#777] font-mono">{b.stockNo}{b.conflict ? <span className="text-amber-700"> · Evolve now says {b.conflict}</span> : null}</span>
      {/* B13a: the stock-number history (numbers a manager replaced by Evolve's). */}
      {stockNoHistory(receipt).map((h) => (
        <span key={`${h.stockNo}:${h.until}`} className="text-[11px] text-[#999]" title={h.reason}>Earlier: <span className="font-mono">{h.stockNo}</span> until {h.until}</span>
      ))}
    </span>
  );
}

