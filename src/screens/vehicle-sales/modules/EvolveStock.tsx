// B13 (doc 59) — Evolve stock pull-first (only when VITE_VS_EVOLVE_STOCK_PULL=true).
// - EvolveStockPullView: Goods Receipt › Send to Evolve Stock becomes the pull view —
//   the old stock push (18) controls are hidden; each received unit shows "In Evolve
//   stock" (Evolve's date and stock no.) once a pull has matched its VIN.
// - EvolveStockCheck: Goods Receipt / Stock › Evolve Stock Check — the last pull and
//   the exceptions (a)–(e) from the server.
// "Pull Evolve stock now" for Goods Receipt approvers. Nothing is written to Evolve.

import { useState } from "react";
import { CircleCheck, RefreshCw, TriangleAlert, PackageSearch } from "lucide-react";
import toast from "react-hot-toast";
import { PageHeader, Card, KpiGrid, KpiCard, DataTable, Notice, PrimaryButton, EmptyState, StatusBadge, SmallButton, ConfirmDialog, Field, TextArea } from "../components/ui";
import { previewToast } from "../components/helpers";
import { evolveErrorMessage, unwrap, useEvolve } from "../components/evolveHooks";
import { acceptEvolveStockNumber, getEvolveStockStatus, pullEvolveStock } from "../../../api/vehicleSales.api";
import { salesStore, useSalesData } from "../data/store";
import { useSalesAccess } from "../access";
import { ACTIONS } from "../../../constants/permissions";
import { ACCEPT_REASON_MAX, EXCEPTION_GROUPS, acceptReasonError, canAcceptItem, evolveStockBadge, pullSummary, serverRefusal, type EvolveStockStatus, type ExceptionItem } from "../data/evolveStock";
import { InEvolveStockBadge } from "../components/EvolveStockBadge";
import type { StockVehicle } from "../data/mock";

/** The server's pull status and exceptions, reloaded after a pull (the shared loader, useEvolve). */
function useEvolveStockStatus() {
  const q = useEvolve(getEvolveStockStatus, "evolve-stock-status");
  return { status: q.data, loadError: q.error ?? "", load: async () => q.reload() };
}

/** "Pull Evolve stock now" (Goods Receipt approve) and the last pull's time and counts. */
function PullCard({ status, onPulled }: { status: EvolveStockStatus | null; onPulled: () => Promise<void> }) {
  const { can } = useSalesAccess();
  const canPull = can("goods-receipt", ACTIONS.APPROVE);
  const [busy, setBusy] = useState(false);
  const pull = async () => {
    setBusy(true);
    try {
      const r = unwrap(await pullEvolveStock());
      previewToast(pullSummary(r.run));
    } catch (err) {
      toast.error(evolveErrorMessage(err));
    } finally {
      setBusy(false);
      await salesStore.hydrate();
      await onPulled();
    }
  };
  return (
    <Card title="Evolve stock pull" icon={RefreshCw}>
      <p className="text-[13px] text-[#333]">{pullSummary(status?.lastRun)}</p>
      {status?.running && <p className="text-[12px] text-amber-700 mt-1">A pull is running (started {status.running.at.slice(11, 16)}).</p>}
      <p className="text-[12px] text-[#999] mt-1">TrueGear reads Evolve's stocked vehicles and matches them by VIN. Nothing is written to Evolve.</p>
      {canPull
        ? <PrimaryButton className="mt-3" icon={RefreshCw} disabled={busy} onClick={() => void pull()}>{busy ? "Pulling…" : "Pull Evolve stock now"}</PrimaryButton>
        : <p className="text-[12px] text-[#999] mt-3">A Goods Receipt approver can pull now.</p>}
    </Card>
  );
}

/** Goods Receipt › Send to Evolve Stock with the pull on: no push, the pull's result per unit. */
export function EvolveStockPullView() {
  const { stock, extra } = useSalesData();
  const receipts = (extra["receiving.receipts"] ?? {}) as Record<string, unknown>;
  const { status, loadError, load } = useEvolveStockStatus();
  const inEvolve = stock.filter((v) => evolveStockBadge(receipts[v.stockNo])).length;
  return (
    <>
      <PageHeader />
      <Notice tone="info" className="mb-5" title="Stock now comes from the Evolve pull">
        Finance captures the goods receipt in Evolve as usual; TrueGear then picks the vehicle up from Evolve's stock list by VIN and records its Evolve stock number.
        The old "Send to Evolve stock (18)" push is switched off.
      </Notice>
      {loadError && <Notice tone="danger" className="mb-5">{loadError}</Notice>}
      <KpiGrid>
        <KpiCard label="In Evolve stock" value={inEvolve} icon={CircleCheck} />
        <KpiCard label="Not seen in Evolve yet" value={stock.length - inEvolve} icon={PackageSearch} />
        <KpiCard label="Exceptions" value={status ? Object.values(status.counts).reduce((n, c) => n + c, 0) : "—"} icon={TriangleAlert} />
      </KpiGrid>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-2" title="Received units">
          <DataTable paginate={false} rows={stock} rowKey={(v: StockVehicle) => v.stockNo} columns={[
            { key: "stockNo", header: "Stock no.", render: (v: StockVehicle) => v.stockNo },
            { key: "vin", header: "VIN", render: (v: StockVehicle) => <span className="font-mono text-[12px]">{v.vin}</span> },
            { key: "model", header: "Model", render: (v: StockVehicle) => v.model },
            { key: "status", header: "Status", render: (v: StockVehicle) => <StatusBadge status={v.status} /> },
            { key: "evolve", header: "Evolve stock", render: (v: StockVehicle) => <InEvolveStockBadge receipt={receipts[v.stockNo]} /> },
          ]} />
        </Card>
        <PullCard status={status} onPulled={load} />
      </div>
    </>
  );
}

const itemColumns = [
  { key: "stockNo", header: "TrueGear stock no.", render: (i: ExceptionItem) => i.stockNo ?? (i.trueGearStockNos?.join(", ") || "—") },
  { key: "vin", header: "VIN", render: (i: ExceptionItem) => <span className="font-mono text-[12px]">{i.vin}</span> },
  { key: "evolve", header: "Evolve stock no.", render: (i: ExceptionItem) => [i.evolveStockNo, ...(i.otherEvolveStockNos ?? [])].filter(Boolean).join(" / ") || "—" },
  { key: "dates", header: "Dates", render: (i: ExceptionItem) => (
    <span className="text-[12px] text-[#555]">
      {i.receivedOn ? `Received ${i.receivedOn}` : ""}{i.inStockAt ? `${i.receivedOn ? " · " : ""}In Evolve ${i.inStockAt}` : ""}{i.lastSeenAt ? ` · Last seen ${i.lastSeenAt.slice(0, 10)}` : ""}
    </span>
  ) },
  { key: "action", header: "Suggested action", render: (i: ExceptionItem) => <span className="text-[12px]">{i.action}</span> },
];

/**
 * B13a: "Accept Evolve's number" on a stock-number conflict (Goods Receipt approve). The server reads
 * Evolve for the VIN first; its refusal is shown word for word.
 */
function AcceptDialog({ item, onClose, onDone }: { item: ExceptionItem | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const [touched, setTouched] = useState(false);
  const reasonError = acceptReasonError(reason);
  const close = () => { setReason(""); setRefusal(""); setTouched(false); onClose(); };
  const confirm = async () => {
    setTouched(true);
    if (!item?.stockNo || reasonError) return;
    setBusy(true);
    setRefusal("");
    try {
      unwrap(await acceptEvolveStockNumber(item.stockNo, reason.trim()));
      previewToast(`Evolve stock number ${item.otherEvolveStockNos?.[0] ?? ""} accepted for ${item.stockNo}`);
      close();
    } catch (err) {
      setRefusal(serverRefusal(err)); // word for word
    } finally {
      setBusy(false);
      await salesStore.hydrate();
      await onDone();
    }
  };
  return (
    <ConfirmDialog open={!!item} onClose={close} onConfirm={() => void confirm()} title="Accept Evolve's stock number"
      confirmLabel={busy ? "Checking Evolve…" : "Accept Evolve's number"} confirmDisabled={busy}
      message="TrueGear first reads Evolve for this vehicle; the number is changed only if Evolve still reports it. The old number stays in the vehicle's history.">
      {item && (
        <div className="space-y-3 mt-2">
          <p className="text-[13px]">TrueGear's number: <span className="font-mono font-semibold">{item.evolveStockNo}</span></p>
          <p className="text-[13px]">Evolve reports: <span className="font-mono font-semibold">{item.otherEvolveStockNos?.[0]}</span></p>
          <Field label="Reason" required htmlFor="ev-accept-reason" error={touched ? reasonError || undefined : undefined}>
            <TextArea id="ev-accept-reason" value={reason} maxLength={ACCEPT_REASON_MAX} rows={3} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Confirmed with the Evolve stock controller" />
          </Field>
          {refusal && <Notice tone="danger" title="Not accepted">{refusal}</Notice>}
        </div>
      )}
    </ConfirmDialog>
  );
}

/** Goods Receipt / Stock › Evolve Stock Check: the exceptions (a)–(e) from the last pull. */
export function EvolveStockCheck() {
  const { status, loadError, load } = useEvolveStockStatus();
  const { can } = useSalesAccess();
  const isApprover = can("goods-receipt", ACTIONS.APPROVE);
  const [accepting, setAccepting] = useState<ExceptionItem | null>(null);
  return (
    <>
      <PageHeader />
      {loadError && <Notice tone="danger" className="mb-5">{loadError}</Notice>}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start mb-5">
        <div className="lg:col-span-2">
          <Notice tone="info" title="What is listed">
            From the last successful Evolve stock pull{status?.lastSuccessfulPull ? ` (${status.lastSuccessfulPull.at.slice(0, 16).replace("T", " ")})` : ""}. A received unit is listed under (a) after {status?.graceDays ?? 2} working day(s) without appearing in Evolve stock.
            Nothing here changes a record: correct the unit in TrueGear or in Evolve, and the next pull shows the result.
          </Notice>
        </div>
        <PullCard status={status} onPulled={load} />
      </div>
      {status && !status.lastSuccessfulPull ? (
        <EmptyState icon={PackageSearch} title="No successful pull yet" message="Pull Evolve stock first; exceptions are listed from the last successful pull." />
      ) : (
        <div className="space-y-5">
          {EXCEPTION_GROUPS.map((g) => {
            const items = status?.groups[g.key] ?? [];
            const columns = g.key === "stockNoConflict" && isApprover
              ? [...itemColumns, { key: "accept", header: "", render: (i: ExceptionItem) => (canAcceptItem(g.key, i, isApprover)
                ? <SmallButton onClick={() => setAccepting(i)}>Accept Evolve's number</SmallButton> : null) }]
              : itemColumns;
            return (
              <Card key={g.key} title={`(${g.letter}) ${g.title}`} subtitle={`${items.length} · ${g.help}`}>
                {items.length ? <DataTable paginate={false} rows={items} rowKey={(i: ExceptionItem) => `${i.stockNo ?? ""}:${i.vin}`} columns={columns} />
                  : <p className="text-[12px] text-[#999]">None.</p>}
              </Card>
            );
          })}
        </div>
      )}
      <AcceptDialog item={accepting} onClose={() => setAccepting(null)} onDone={load} />
    </>
  );
}
