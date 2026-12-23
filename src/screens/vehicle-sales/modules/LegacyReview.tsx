// Sales Order › Legacy Finance Review (doc 34, B04; doc 22 Option C). Only when
// VITE_VS_LEGACY_REVIEW is on (pairs with the server's VS_LEGACY_REVIEW_ENABLED).
//
// The review queue (priority order, conflict badges) and the backlog counts;
// the selected deal opens the review panel (LegacyReviewPanel.tsx). The server
// checks every rule; this screen never classifies a deal or pre-fills one.

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileCheck2, History, ShieldCheck, XCircle } from "lucide-react";
import { Badge, Card, DataTable, EmptyState, KpiCard, KpiGrid, Notice, PageHeader, StatusBadge } from "../components/ui";
import { useSalesData } from "../data/store";
import { STATE_LABEL, errorOf, legacyAllows, statusOf } from "../data/legacyReview";
import { getLegacyBacklog, getLegacyQueue, type LegacyBacklog, type LegacyQueue, type LegacyQueueItem } from "../../../api/vehicleSales.api";
import { LegacyReviewPanel } from "./LegacyReviewPanel";
import { useLegacyRights } from "./useLegacyRights";

// ── Queue screen ─────────────────────────────────────────────────────────────

export function LegacyReview() {
  const data = useSalesData();
  const [params, setParams] = useSearchParams();
  const { rights } = useLegacyRights();
  const allows = legacyAllows(rights);
  const [queue, setQueue] = useState<LegacyQueue | null>(null);
  const [backlog, setBacklog] = useState<LegacyBacklog | null>(null);
  const [problem, setProblem] = useState("");

  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  useEffect(() => {
    let alive = true;
    getLegacyQueue()
      .then(async (q) => {
        const b = allows.backlog ? (await getLegacyBacklog()).data : null;
        if (!alive) return;
        setQueue(q.data);
        setBacklog(b);
        setProblem("");
      })
      .catch((err) => {
        if (!alive) return;
        setProblem(statusOf(err) === 404
          ? "The server has the legacy review switched off (VS_LEGACY_REVIEW_ENABLED). Switch it on together with this screen."
          : errorOf(err, "The review queue could not be loaded."));
      });
    return () => { alive = false; };
  }, [tick, allows.backlog]);

  const selectedId = params.get("deal") ?? "";
  const selected = data.deals.find((d) => d.id === selectedId);
  const columns = useMemo(() => [
    { key: "priority", header: "Priority", sortValue: (r: LegacyQueueItem) => r.priority, render: (r: LegacyQueueItem) => <span title={r.priorityLabel}>{r.priority} · {r.priorityLabel}</span> },
    { key: "deal", header: "Deal", sortValue: (r: LegacyQueueItem) => r.dealId, render: (r: LegacyQueueItem) => <span className="font-mono">{r.dealId}</span> },
    { key: "status", header: "Status", render: (r: LegacyQueueItem) => <StatusBadge status={r.status} /> },
    { key: "finance", header: "Finance (legacy, not evidence)", render: (r: LegacyQueueItem) => r.financeStatus },
    { key: "review", header: "Review", render: (r: LegacyQueueItem) => <Badge tone={r.reviewState === "proposed" ? "amber" : r.reviewState === "investigation" ? "violet" : "gray"}>{STATE_LABEL[r.reviewState] ?? r.reviewState}</Badge> },
    { key: "conflicts", header: "Conflicts", render: (r: LegacyQueueItem) => <div className="flex flex-wrap gap-1">{r.conflicts.map((c) => <Badge key={c.code} tone="red"><span title={c.label}>{c.code}</span></Badge>)}</div> },
    { key: "age", header: "Age (days)", align: "right" as const, sortValue: (r: LegacyQueueItem) => r.ageDays, render: (r: LegacyQueueItem) => r.ageDays },
  ], []);

  return (
    <>
      <PageHeader />
      <Notice tone="warning" title="Deals created before the finance-requirement rule" className="mb-5">
        These deals stay blocked at invoice and at the gate until a second person approves a classification proposed with evidence.
        Nothing is classified automatically; the enquiry payment method and the legacy finance status are shown for context only — they are not evidence.
      </Notice>
      {problem && <Notice tone="danger" className="mb-5">{problem}</Notice>}
      {backlog && (
        <KpiGrid>
          <KpiCard label="Open legacy deals" value={backlog.total} icon={History} />
          <KpiCard label="Not reviewed" value={backlog.byState.unreviewed ?? 0} icon={XCircle} />
          <KpiCard label="Waiting for a decision" value={backlog.byState.proposed ?? 0} icon={ShieldCheck} />
          <KpiCard label="Overdue investigations" value={backlog.overdueInvestigations} icon={FileCheck2} />
        </KpiGrid>
      )}
      <Card title="Review queue" subtitle="Highest priority first: invoiced but not delivered, then open cancellations, then awaiting invoice / finance" className="mt-5">
        <DataTable
          columns={columns}
          rows={queue?.deals ?? []}
          rowKey={(r) => r.dealId}
          onRowClick={(r) => setParams((p) => { p.set("deal", r.dealId); return p; }, { replace: true })}
          empty={<EmptyState title={queue ? "No legacy deals to review" : "Loading…"} message="Every open deal has a recorded finance requirement." />}
        />
      </Card>
      {selectedId && (selected
        ? <div className="mt-5"><LegacyReviewPanel deal={selected} onChanged={load} /></div>
        : <Notice tone="info" className="mt-5">Deal {selectedId} is not in your list.</Notice>)}
      {!!queue?.closed.length && (
        <Card title="Cancelled / delivered legacy deals" subtitle="For information only — not reviewed" className="mt-5">
          <ul className="text-[13px] text-[#555] space-y-1">
            {queue.closed.map((c) => <li key={c.dealId}><span className="font-mono">{c.dealId}</span> · {c.status}{c.conflicts.length ? ` · ${c.conflicts.map((x) => x.code).join(", ")}` : ""}</li>)}
          </ul>
        </Card>
      )}
    </>
  );
}
