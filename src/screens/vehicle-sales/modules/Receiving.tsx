// Module 2 — Vehicle Goods Receipt. Received units, their receipts (photos,
// QC, damage claim, Evolve stock-in status) and the PO line counts are saved on
// the TrueGear server (Phase 2). Receiving goes through /api/vehicle-sales/stock/receive,
// which assigns the stock no.; later receipt edits sync through the store.

import { useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  PackageCheck, ScanLine, MapPin, Clock, Camera, CircleCheck, TriangleAlert,
  PlugZap, FileText, ShieldCheck, Wrench, Truck, Car, Plus,
} from "lucide-react";
import SignaturePad from "../../../components/common/SignaturePad";
import LiveCameraCapture from "../../../components/common/LiveCameraCapture";
import type { CapturedPhoto } from "../../../utils/stampImage";
import { useCurrency } from "../../../context/CurrencyContext";
import {
  PageHeader, Card, KpiGrid, KpiCard, DataTable, StatusBadge, SmallButton, PrimaryButton, SecondaryButton,
  Field, TextInput, SelectInput, FormGrid, ConfirmDialog, KeyValueGrid, Notice, PendingUatNotice,
  PhotoSlot, ProgressBar, Badge, Timeline, EmptyState, Tabs,
} from "../components/ui";
import { EvolveWriteActions } from "../components/evolve";
import { sendEvolveStock, type StockUnit as EvolveStockUnit } from "../../../api/vehicleSalesEvolve.api";
import { receiveVehicle, uploadReceiptPhoto, recordQc, releaseHold, moveAwaitingQcToStock, type ReceiptPhoto } from "../../../api/vehicleSales.api";
import { scanOdometer, scanVin } from "../../../api/vehicle.api";
import { evolveErrorMessage, unwrap } from "../components/evolveHooks";
import toast from "react-hot-toast";
import { currentUserName, previewToast } from "../components/helpers";
import { FileUploadButton, StoredFileList, StoredPhotoSlot, StoredSignature } from "../components/StoredFiles";
import { NOT_STORED, storeSignature, type StoredFile } from "../components/files";
import { usePrivateDocuments } from "../components/usePrivateDocuments";
import { useChecklistTemplate, byCategory, type CheckItem } from "../data/salesSettings";
import { screenPath } from "../registry";
import { BRANCHES, COLOURS, MODEL_CODES, fmtDate, poQty, poReceived, poSummary, type StockVehicle } from "../data/mock";
import { customerById, salesStore, today, useSalesData, usePersistentState } from "../data/store";
import { EVOLVE_STOCK_PULL_ENABLED, QC_ENFORCED_ENABLED, RECEIVING_RULES_ENABLED } from "../featureFlags";
import { EvolveStockPullView } from "./EvolveStock";
import { OLDER_HOLD_LABEL, RELEASE_REASON_MAX, canInspect, canReleaseHold, canRunInspection, holdEntryTitle, isOlderHold, qcMissing, qcRequest, releaseReasonError, type DamageReport as ServerDamageReport, type HoldEntry } from "../data/qc";
import { useSalesAccess } from "../access";
import { useAuth } from "../../../context/AuthContext";
import { fuelError, fuelLevelPayload } from "./receivingFuel";

// ── Shared receipt details ───────────────────────────────────────────────────
type Rating = "Pass" | "Conditional" | "Fail";
interface Defect {
  id: string; category: string; severity: "Minor" | "Major" | "Critical"; description: string;
  photos: number; // count; real photos are in photoFiles (older records: simulated count only)
  photoFiles?: StoredFile[];
  source?: "QC" | "Manual"; // QC = added automatically from a failed receipt QC item
}

interface ReceiptMeta {
  receivedOn: string;
  poId?: string;
  poLineId?: string;
  supplier?: string;
  supplierInvoice?: string;
  photos?: Record<string, ReceiptPhoto | string>; // slot → live-camera photo (a string = old simulated capture)
  scans?: Record<string, ScanResult | boolean>; // scan key → AI read (a boolean = old simulated scan)
  // Receipt QC. Results saved before Phase 0 have no items / files / by.
  qc?: {
    ratings: Record<string, Rating>; notes: Record<string, string>; overall: Rating; at: string;
    atIso?: string; by?: string; items?: CheckItem[]; answers?: Record<string, string>; files?: Record<string, StoredFile>;
    /** B06 (server-written): stamps of the server QC endpoint. */
    server?: boolean; byId?: string | null; toStatus?: string; photosConfirmed?: string[];
  };
  /** B06 (server-written): the damage report of a failing / conditional QC, and the hold history. */
  damageReport?: ServerDamageReport;
  holdHistory?: HoldEntry[];
  claimDocs?: StoredFile[]; // estimate, supplier correspondence (PDF / images)
  defects?: Defect[];
  // Supplier claim: estimate → supplier approval → payment → settled.
  // "Claim submitted" is the older name of "Estimate sent".
  claim?: ClaimStatus | "Claim submitted";
  claimType?: "Damage" | "Warranty";
  claimEstimate?: number;
  claimApproved?: number; // amount the supplier approved
  claimSupplierRef?: string;
  claimPaid?: number;
  claimPaidOn?: string;
  claimLog?: { status: string; at: string; note?: string }[];
  evolve?: "Manual in Evolve" | "Sent to Evolve";
  evolveStockNo?: string; // VehicleStockNo Evolve returned from 18
}

interface ScanResult { value: string; at: string; warning?: string }

type ClaimStatus = "Open" | "Estimate sent" | "Supplier approved" | "Rejected" | "Paid" | "Settled";
const claimStatusOf = (m?: ReceiptMeta): ClaimStatus => (m?.claim === "Claim submitted" ? "Estimate sent" : m?.claim ?? "Open");

const nowStamp = () => new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/i;

function useReceipts() {
  const [receipts, setReceipts] = usePersistentState<Record<string, ReceiptMeta>>("receiving.receipts", {});
  // `p` may be a function of the latest receipt, for updates that land after an await.
  const patch = (stockNo: string, p: Partial<ReceiptMeta> | ((m: ReceiptMeta) => Partial<ReceiptMeta>)) =>
    setReceipts((r) => {
      const cur = r[stockNo] ?? { receivedOn: today() };
      return { ...r, [stockNo]: { ...cur, ...(typeof p === "function" ? p(cur) : p) } };
    });
  return [receipts, patch] as const;
}

// Selected vehicle travels between the receiving steps as ?stock=.
function useSelectedVehicle(prefer?: (v: StockVehicle) => boolean) {
  const { stock } = useSalesData();
  const [params, setParams] = useSearchParams();
  const wanted = params.get("stock");
  const vehicle = stock.find((v) => v.stockNo === wanted) ?? (prefer && stock.find(prefer)) ?? stock[0];
  const select = (stockNo: string) => setParams({ stock: stockNo }, { replace: true });
  return { stock, vehicle, select };
}

function VehiclePicker({ stock, value, onChange }: { stock: StockVehicle[]; value: string; onChange: (stockNo: string) => void }) {
  return (
    <Card className="mb-5">
      <Field label="Vehicle" htmlFor="rcv-vehicle" hint="Vehicles you have received, newest first">
        <SelectInput id="rcv-vehicle" value={value} onChange={(e) => onChange(e.target.value)} options={stock.map((v) => ({ value: v.stockNo, label: `${v.stockNo} — ${v.make} ${v.model} · ${v.vin}` }))} />
      </Field>
    </Card>
  );
}

function NoVehicles() {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader />
      <EmptyState
        icon={Car}
        title="No vehicles received yet"
        message="Receive a vehicle first (against a purchase order or without one) and it will show up here."
        action={<SmallButton variant="primary" icon={PackageCheck} onClick={() => navigate(screenPath("goods-receipt", "receive-vehicle"))}>Receive vehicle</SmallButton>}
      />
    </>
  );
}

const withStock = (path: string, stockNo: string) => `${path}?stock=${encodeURIComponent(stockNo)}`;

// ── Receive Vehicle ──────────────────────────────────────────────────────────
type ReceiveMode = "po" | "nopo";

export function ReceiveVehicle() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<ReceiveMode>("po");
  const { formatCurrency } = useCurrency();
  const { deals } = useSalesData();
  // Trade-ins of completed (invoiced / delivered) sales become used stock: they
  // wait here until taken in. deal id → stock no. once received.
  const [takenIn, setTakenIn] = usePersistentState<Record<string, string>>("receiving.tradeInStock", {});
  const [prefill, setPrefill] = useState<{ dealId: string; form: NoPoForm } | null>(null);
  const waiting = deals.filter((d) => d.tradeIn && (d.status === "Invoiced" || d.status === "Delivered") && !takenIn[d.id]);

  const takeIn = (dealId: string) => {
    const d = deals.find((x) => x.id === dealId);
    if (!d?.tradeIn) return;
    const t = d.tradeIn;
    setPrefill({ dealId, form: {
      ...EMPTY_NOPO, type: "Used", make: t.make, model: t.model, year: t.year ? String(t.year) : "",
      registration: t.registration ?? "", cost: String(t.value || ""), source: `Trade-in on ${d.id} — ${customerById(d.customerId)?.name ?? "customer"}`,
    } });
    setMode("nopo");
  };

  return (
    <>
      <PageHeader actions={<SecondaryButton icon={FileText} onClick={() => navigate(screenPath("purchase-order", "purchase-orders"))}>Purchase orders</SecondaryButton>} />
      {QC_ENFORCED_ENABLED && <Notice tone="info" className="mb-5" title="Awaiting QC">Received vehicles are &quot;Awaiting QC&quot; until the arrival quality check passes — they cannot be reserved, sold or invoiced before.</Notice>}
      {waiting.length > 0 && (
        <Card title="Trade-ins waiting to come into stock" icon={Car} subtitle="From completed sales — take each one in as a used vehicle" className="mb-5">
          <ul className="divide-y divide-[#f0f0f0]">
            {waiting.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 flex-wrap">
                <div className="min-w-0">
                  <p className="text-[13px] text-[#333] font-medium">{d.tradeIn!.year || ""} {d.tradeIn!.make} {d.tradeIn!.model}{d.tradeIn!.registration ? ` · ${d.tradeIn!.registration}` : ""}</p>
                  <p className="text-[12px] text-[#999]">{d.id} · {customerById(d.customerId)?.name ?? "—"} · allowance {formatCurrency(d.tradeIn!.value)}</p>
                </div>
                <SmallButton variant="primary" icon={PackageCheck} onClick={() => takeIn(d.id)}>Take into stock</SmallButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Tabs<ReceiveMode> value={mode} onChange={setMode} tabs={[
        { key: "po", label: "Against purchase order", icon: FileText },
        { key: "nopo", label: "Without PO (used / trade-in / demo)", icon: Car },
      ]} />
      {mode === "po" ? <ReceiveAgainstPO onNoPo={() => setMode("nopo")} />
        : <ReceiveWithoutPO key={prefill?.dealId ?? "blank"} prefill={prefill?.form} tradeInDeal={prefill?.dealId}
            onReceived={(stockNo) => {
              if (prefill) {
                setTakenIn((m) => ({ ...m, [prefill.dealId]: stockNo }));
                setPrefill(null);
              }
            }} />}
    </>
  );
}

interface POReceiptForm { vin: string; engineNo: string; colour: string; modelCode: string; branch: string; odometer: string; fuel: string; retail: string; supplierInvoice: string }
const EMPTY_PO_RECEIPT: POReceiptForm = { vin: "", engineNo: "", colour: "", modelCode: "", branch: "", odometer: "", fuel: "", retail: "", supplierInvoice: "" };

// Fuel level at arrival (B02 / BRD §10): required only with RECEIVING_RULES_ENABLED,
// checked whenever entered, not sent when empty (receivingFuel.ts).

function ReceiveAgainstPO({ onNoPo }: { onNoPo: () => void }) {
  const navigate = useNavigate();
  const { formatCurrency } = useCurrency();
  const { purchaseOrders, stock } = useSalesData();
  const [receipts] = useReceipts();
  const openPOs = purchaseOrders.filter((p) => p.status === "Ordered" || p.status === "Partially Received");
  const [poId, setPoId] = useState("");
  const po = openPOs.find((p) => p.id === poId) ?? openPOs[0];
  const openLines = po ? po.lines.filter((l) => l.received < l.qty) : [];
  const [lineId, setLineId] = useState("");
  const line = openLines.find((l) => l.id === lineId) ?? openLines[0];
  const [form, setForm] = useState<POReceiptForm>(EMPTY_PO_RECEIPT);
  const [errors, setErrors] = useState<Partial<Record<keyof POReceiptForm, string>>>({});
  const [confirm, setConfirm] = useState(false);
  const [lastPoId, setLastPoId] = useState("");

  // The PO just completed drops out of openPOs; keep showing what was received on it.
  const shownPoId = po?.id ?? lastPoId;
  const added = stock.filter((v) => receipts[v.stockNo]?.poId === shownPoId);
  const lineRemaining = line ? line.qty - line.received : 0;
  const poRemaining = po ? poQty(po) - poReceived(po) : 0;
  const suggestedRetail = line ? Math.round((line.unitCost * 1.13) / 100) * 100 : 0;

  const set = (k: keyof POReceiptForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  if (openPOs.length === 0 && added.length === 0) {
    return (
      <EmptyState
        icon={Truck}
        title="No open purchase orders"
        message="Approved purchase orders (status “Ordered” or “Partially Received”) can be received here. You can also receive a vehicle without a PO."
        action={
          <div className="flex gap-2 flex-wrap justify-center">
            <SmallButton icon={Plus} onClick={() => navigate(screenPath("purchase-order", "new-purchase-order"))}>New purchase order</SmallButton>
            <SmallButton onClick={() => navigate(screenPath("purchase-order", "approve-purchase-order"))}>Approve purchase orders</SmallButton>
            <SmallButton variant="primary" onClick={onNoPo}>Receive without PO</SmallButton>
          </div>
        }
      />
    );
  }

  const validate = () => {
    if (!po || !line) return false;
    const e: Partial<Record<keyof POReceiptForm, string>> = {};
    const vin = form.vin.trim().toUpperCase();
    if (!VIN_RE.test(vin)) e.vin = "VIN must be 17 characters (no I, O or Q)";
    else if (stock.some((v) => v.vin === vin)) e.vin = "This VIN is already in stock";
    if (!form.engineNo.trim()) e.engineNo = "Engine number is required";
    if (!form.colour) e.colour = "Select the colour";
    else if (form.colour !== line.colour) e.colour = `Does not match the line colour (${line.colour})`;
    if (!form.modelCode.trim()) e.modelCode = "Model code is required";
    else if (form.modelCode.trim().toUpperCase() !== line.modelCode) e.modelCode = `Does not match the line model code (${line.modelCode})`;
    if (!(form.branch || po.branch)) e.branch = "Select the receiving branch";
    if (form.odometer && Number(form.odometer) < 0) e.odometer = "Odometer cannot be negative";
    const fuelBad = fuelError(form.fuel, RECEIVING_RULES_ENABLED);
    if (fuelBad) e.fuel = fuelBad;
    // Retail price is required. Blank uses cost + 13%, which only works when the PO line has a cost.
    if (form.retail ? Number(form.retail) <= 0 : suggestedRetail <= 0) e.retail = "Enter the retail price";
    if (lineRemaining <= 0) e.vin = "All units on this line have been received";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  // The server checks the VIN and the line, assigns the stock no. and updates the PO in one go.
  const receive = async () => {
    if (!po || !line) return;
    const model = MODEL_CODES.find((m) => m.code === line.modelCode);
    try {
      const r = unwrap(await receiveVehicle({
        poNo: po.id,
        lineKey: line.id,
        supplier: po.supplier,
        supplierInvoice: form.supplierInvoice.trim() || undefined,
        ...fuelLevelPayload(form.fuel),
        vehicle: {
          vin: form.vin.trim().toUpperCase(),
          engineNo: form.engineNo.trim().toUpperCase(),
          // The PO line carries the catalogue make / year; older lines fall back to the built-in list.
          make: line.make || model?.make || "Toyota",
          model: line.model,
          modelCode: line.modelCode,
          year: line.year ?? model?.year ?? new Date().getFullYear(),
          colour: form.colour,
          branch: form.branch || po.branch || "",
          type: "New",
          retail: Number(form.retail) || suggestedRetail,
          cost: line.unitCost,
          odometer: Number(form.odometer) || 0,
        },
      }));
      salesStore.applyServer({ vehicle: r.vehicle, purchaseOrder: r.purchaseOrder, receipt: { stockNo: r.vehicle.stockNo, data: r.receipt } });
      setLastPoId(po.id);
      setForm((f) => ({ ...EMPTY_PO_RECEIPT, branch: f.branch, supplierInvoice: f.supplierInvoice }));
      toast.success(`${r.vehicle.stockNo} received against ${po.id} line ${po.lines.indexOf(line) + 1}`);
    } catch (err) {
      toast.error(evolveErrorMessage(err));
    } finally {
      setConfirm(false);
    }
  };

  const lastVehicle = added[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
      <div className="lg:col-span-2 space-y-5">
        <Card title="1. Select purchase order and vehicle line">
          {openPOs.length === 0 ? (
            <Notice tone="success" title="All open purchase orders are fully received">Create or approve another purchase order to receive more units.</Notice>
          ) : (
            <FormGrid>
              <Field label="Open purchase order" required htmlFor="rv-po">
                <SelectInput id="rv-po" value={po?.id ?? ""} onChange={(e) => { setPoId(e.target.value); setLineId(""); setErrors({}); }} options={openPOs.map((p) => ({ value: p.id, label: `${p.id} — ${poSummary(p)}` }))} />
              </Field>
              <Field label="Vehicle line" required hint="Which vehicle on the PO has arrived" htmlFor="rv-line">
                <SelectInput id="rv-line" value={line?.id ?? ""} onChange={(e) => { setLineId(e.target.value); setErrors({}); }} options={openLines.map((l) => ({ value: l.id, label: `Line ${po!.lines.indexOf(l) + 1} — ${l.model} (${l.colour}) · ${l.qty - l.received} of ${l.qty} to receive` }))} />
              </Field>
            </FormGrid>
          )}
          {po && (
            <div className="mt-4">
              <KeyValueGrid cols={4} items={[
                { label: "Supplier", value: po.supplier },
                { label: "Receiving branch", value: po.branch || "—" },
                { label: "Expected", value: po.expected ? fmtDate(po.expected) : "—" },
                { label: "Units received", value: `${poReceived(po)} of ${poQty(po)}` },
              ]} />
              <div className="overflow-x-auto border border-[#f0f0f0] rounded-lg mt-4">
                <table className="w-full text-[12px]">
                  <thead className="bg-[#fafafa] text-[#999] text-left">
                    <tr>
                      <th className="px-3 py-2 font-medium">Line</th>
                      <th className="px-3 py-2 font-medium">Vehicle</th>
                      <th className="px-3 py-2 font-medium text-right">Ordered</th>
                      <th className="px-3 py-2 font-medium text-right">Received</th>
                      <th className="px-3 py-2 font-medium text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {po.lines.map((l, i) => (
                      <tr key={l.id} className={`border-t border-[#f0f0f0] ${l.id === line?.id ? "bg-[#fff6f4]" : ""}`}>
                        <td className="px-3 py-2 text-[#999]">{i + 1}</td>
                        <td className="px-3 py-2"><p className="text-[#333]">{l.model}</p><p className="text-[11px] text-[#999]">{l.modelCode} · {l.colour}</p></td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.qty}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.received}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.qty - l.received === 0 ? <Badge tone="green">Done</Badge> : l.qty - l.received}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3"><ProgressBar value={poReceived(po)} max={poQty(po)} tone={poRemaining === 0 ? "green" : "brand"} label="Units received on this PO" /></div>
            </div>
          )}
        </Card>

        {po && line && (
          <Card title="2. Match arrived vehicle" subtitle={`Expected: ${line.model} · ${line.modelCode} · ${line.colour}. VIN, engine number, colour and model code must match this line.`}>
            <FormGrid>
              <Field label="VIN" required error={errors.vin} htmlFor="rv-vin"><TextInput id="rv-vin" value={form.vin} onChange={(e) => set("vin", e.target.value)} error={!!errors.vin} placeholder="17-character VIN" className="font-mono uppercase" maxLength={17} /></Field>
              <Field label="Engine number" required error={errors.engineNo} htmlFor="rv-eng"><TextInput id="rv-eng" value={form.engineNo} onChange={(e) => set("engineNo", e.target.value)} error={!!errors.engineNo} className="font-mono uppercase" /></Field>
              <Field label="Colour" required error={errors.colour} htmlFor="rv-col"><SelectInput id="rv-col" value={form.colour} onChange={(e) => set("colour", e.target.value)} error={!!errors.colour} placeholder="Select colour" options={[...new Set([line.colour, ...COLOURS].filter(Boolean))]} /></Field>
              <Field label="Model code" required error={errors.modelCode} htmlFor="rv-mc"><TextInput id="rv-mc" value={form.modelCode} onChange={(e) => set("modelCode", e.target.value)} error={!!errors.modelCode} placeholder={line.modelCode} className="uppercase" /></Field>
              <Field label="Receiving branch" required error={errors.branch} htmlFor="rv-branch"><SelectInput id="rv-branch" value={form.branch || po.branch || ""} onChange={(e) => set("branch", e.target.value)} error={!!errors.branch} placeholder="Select branch" options={[...BRANCHES]} /></Field>
              <Field label="Odometer (km)" error={errors.odometer} htmlFor="rv-odo"><TextInput id="rv-odo" type="number" min={0} value={form.odometer} onChange={(e) => set("odometer", e.target.value)} error={!!errors.odometer} placeholder="0" className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
              <Field label="Fuel level (%)" required={RECEIVING_RULES_ENABLED} error={errors.fuel} htmlFor="rv-fuel"><TextInput id="rv-fuel" type="number" min={0} max={100} value={form.fuel} onChange={(e) => set("fuel", e.target.value)} error={!!errors.fuel} placeholder="0–100" className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
              <Field label="Retail price" required error={errors.retail} hint={suggestedRetail > 0 ? `Leave blank to use ${formatCurrency(suggestedRetail)} (cost + 13%)` : undefined} htmlFor="rv-retail"><TextInput id="rv-retail" type="number" min={0} value={form.retail} onChange={(e) => set("retail", e.target.value)} error={!!errors.retail} placeholder={String(suggestedRetail)} className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
              <Field label="Supplier invoice no." htmlFor="rv-inv"><TextInput id="rv-inv" value={form.supplierInvoice} onChange={(e) => set("supplierInvoice", e.target.value)} placeholder="Optional" /></Field>
            </FormGrid>
            <div className="flex justify-end mt-4">
              <PrimaryButton icon={PackageCheck} onClick={() => validate() && setConfirm(true)}>Receive unit</PrimaryButton>
            </div>
          </Card>
        )}
      </div>

      <Card title="Received on this PO" subtitle={shownPoId}>
        {added.length === 0 ? (
          <EmptyState icon={PackageCheck} title="No units received yet" message="Matched units appear here. Partial receipts keep the PO open." />
        ) : (
          <ul className="space-y-2">
            {added.map((v) => (
              <li key={v.stockNo} className="border border-[#f0f0f0] rounded-lg px-3 py-2">
                <p className="text-[12px] font-medium text-[#ff4f31]">{v.stockNo} <span className="font-normal text-[#666]">· {v.model}</span></p>
                <p className="font-mono text-[12px] text-[#333]">{v.vin}</p>
                <p className="text-[11px] text-[#999]">{v.engineNo} · {v.colour} · {v.branch} · {fmtDate(receipts[v.stockNo]?.receivedOn ?? today())}</p>
              </li>
            ))}
          </ul>
        )}
        {lastVehicle && (
          <div className="mt-4 space-y-2">
            {po && poRemaining > 0 && <Notice tone="info">Partial receipt — {poRemaining} unit(s) outstanding across {openLines.length} line(s), PO stays open.</Notice>}
            <SmallButton variant="primary" className="w-full" onClick={() => navigate(withStock(screenPath("goods-receipt", "arrival-photos"), lastVehicle.stockNo))}>Next: arrival photos for {lastVehicle.stockNo}</SmallButton>
          </div>
        )}
      </Card>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={receive} title="Receive vehicle" confirmLabel="Receive"
        message={po && line && <>Match VIN <span className="font-mono">{form.vin.toUpperCase()}</span> to <span className="font-semibold">{po.id}</span> line {po.lines.indexOf(line) + 1} ({line.model})? {poRemaining - 1 > 0 ? `${poRemaining - 1} unit(s) will remain open on this PO.` : "This completes the PO."}</>} />
    </div>
  );
}

interface NoPoForm {
  type: StockVehicle["type"]; make: string; model: string; modelCode: string; year: string; colour: string;
  vin: string; engineNo: string; registration: string; odometer: string; fuel: string; branch: string; cost: string; retail: string; source: string;
}
const EMPTY_NOPO: NoPoForm = { type: "Used", make: "", model: "", modelCode: "", year: "", colour: "", vin: "", engineNo: "", registration: "", odometer: "", fuel: "", branch: "", cost: "", retail: "", source: "" };

function ReceiveWithoutPO({ prefill, tradeInDeal, onReceived }: { prefill?: NoPoForm; tradeInDeal?: string; onReceived?: (stockNo: string) => void } = {}) {
  const navigate = useNavigate();
  const { stock } = useSalesData();
  const [form, setForm] = useState<NoPoForm>(prefill ?? EMPTY_NOPO);
  const [errors, setErrors] = useState<Partial<Record<keyof NoPoForm, string>>>({});
  const [saved, setSaved] = useState<string | null>(null);

  const set = (k: keyof NoPoForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const pickModel = (code: string) => {
    const m = MODEL_CODES.find((x) => x.code === code);
    setForm((f) => ({ ...f, modelCode: code, make: m?.make ?? f.make, model: m?.model ?? f.model, year: m ? String(m.year) : f.year }));
    setErrors((e) => ({ ...e, make: undefined, model: undefined, year: undefined }));
  };

  const save = async () => {
    const e: Partial<Record<keyof NoPoForm, string>> = {};
    const vin = form.vin.trim().toUpperCase();
    const year = Number(form.year);
    if (!form.make.trim()) e.make = "Make is required";
    if (!form.model.trim()) e.model = "Model is required";
    if (!year || year < 1990 || year > new Date().getFullYear() + 1) e.year = "Enter a valid year";
    if (!form.colour) e.colour = "Select the colour";
    if (!VIN_RE.test(vin)) e.vin = "VIN must be 17 characters (no I, O or Q)";
    else if (stock.some((v) => v.vin === vin)) e.vin = "This VIN is already in stock";
    if (!form.engineNo.trim()) e.engineNo = "Engine number is required";
    if (!form.branch) e.branch = "Select the branch";
    if (!(Number(form.cost) > 0)) e.cost = "Enter the cost / trade-in value";
    if (!(Number(form.retail) > 0)) e.retail = "Enter the retail price";
    if (form.type !== "New" && !form.odometer) e.odometer = "Odometer is required for used and demo vehicles";
    const fuelBad = fuelError(form.fuel, RECEIVING_RULES_ENABLED);
    if (fuelBad) e.fuel = fuelBad;
    setErrors(e);
    if (Object.keys(e).length) return;

    try {
      const r = unwrap(await receiveVehicle({
        supplier: form.source.trim() || undefined,
        ...fuelLevelPayload(form.fuel),
        vehicle: {
          vin,
          engineNo: form.engineNo.trim().toUpperCase(),
          make: form.make.trim(),
          model: form.model.trim(),
          modelCode: form.modelCode || "—",
          year,
          colour: form.colour,
          branch: form.branch,
          type: form.type,
          retail: Number(form.retail),
          cost: Number(form.cost),
          odometer: Number(form.odometer) || 0,
          registration: form.registration.trim().toUpperCase() || undefined,
        },
      }));
      salesStore.applyServer({ vehicle: r.vehicle, receipt: { stockNo: r.vehicle.stockNo, data: r.receipt } });
      setSaved(r.vehicle.stockNo);
      setForm(EMPTY_NOPO);
      onReceived?.(r.vehicle.stockNo);
      toast.success(`${r.vehicle.stockNo} added to stock`);
    } catch (err) {
      toast.error(evolveErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      {tradeInDeal && !saved && (
        <Notice tone="info" title={`Trade-in from ${tradeInDeal}`}>Make, model, year, registration and cost (the trade-in allowance) are filled in. Add the VIN, engine number, colour, odometer and retail price, then add it to stock.</Notice>
      )}
      {saved && (
        <Notice tone="success" title={`${saved} added to stock`}
          action={
            <div className="flex gap-2 flex-wrap">
              <SmallButton onClick={() => navigate(`${screenPath("stock", "vehicle-details")}?stock=${saved}`)}>View vehicle</SmallButton>
              <SmallButton variant="primary" onClick={() => navigate(withStock(screenPath("goods-receipt", "arrival-photos"), saved))}>Arrival photos</SmallButton>
            </div>
          }>
          Saved. Add another below or continue with the arrival steps.
        </Notice>
      )}
      <Card title="Vehicle" subtitle="For trade-ins, used purchases and demo units that do not come in on a purchase order.">
        <FormGrid cols={3}>
          <Field label="Vehicle type" required htmlFor="np-type"><SelectInput id="np-type" value={form.type} onChange={(e) => set("type", e.target.value)} options={["Used", "Demo", "New"]} /></Field>
          <Field label="Model code (optional)" htmlFor="np-mc"><SelectInput id="np-mc" value={form.modelCode} onChange={(e) => pickModel(e.target.value)} placeholder="Not in the model master" options={MODEL_CODES.map((m) => ({ value: m.code, label: `${m.code} — ${m.model}` }))} /></Field>
          <Field label="Source / supplier" htmlFor="np-src"><TextInput id="np-src" value={form.source} onChange={(e) => set("source", e.target.value)} placeholder="e.g. Trade-in, auction" /></Field>
          <Field label="Make" required error={errors.make} htmlFor="np-make"><TextInput id="np-make" value={form.make} onChange={(e) => set("make", e.target.value)} error={!!errors.make} /></Field>
          <Field label="Model" required error={errors.model} htmlFor="np-model"><TextInput id="np-model" value={form.model} onChange={(e) => set("model", e.target.value)} error={!!errors.model} /></Field>
          <Field label="Year" required error={errors.year} htmlFor="np-year"><TextInput id="np-year" type="number" value={form.year} onChange={(e) => set("year", e.target.value)} error={!!errors.year} className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
          <Field label="Colour" required error={errors.colour} htmlFor="np-col"><SelectInput id="np-col" value={form.colour} onChange={(e) => set("colour", e.target.value)} error={!!errors.colour} placeholder="Select colour" options={COLOURS} /></Field>
          <Field label="VIN" required error={errors.vin} htmlFor="np-vin"><TextInput id="np-vin" value={form.vin} onChange={(e) => set("vin", e.target.value)} error={!!errors.vin} placeholder="17-character VIN" className="font-mono uppercase" maxLength={17} /></Field>
          <Field label="Engine number" required error={errors.engineNo} htmlFor="np-eng"><TextInput id="np-eng" value={form.engineNo} onChange={(e) => set("engineNo", e.target.value)} error={!!errors.engineNo} className="font-mono uppercase" /></Field>
          <Field label="Registration" htmlFor="np-reg"><TextInput id="np-reg" value={form.registration} onChange={(e) => set("registration", e.target.value)} placeholder="If registered" className="uppercase" /></Field>
          <Field label="Odometer (km)" required={form.type !== "New"} error={errors.odometer} htmlFor="np-odo"><TextInput id="np-odo" type="number" min={0} value={form.odometer} onChange={(e) => set("odometer", e.target.value)} error={!!errors.odometer} className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
          <Field label="Fuel level (%)" required={RECEIVING_RULES_ENABLED} error={errors.fuel} htmlFor="np-fuel"><TextInput id="np-fuel" type="number" min={0} max={100} value={form.fuel} onChange={(e) => set("fuel", e.target.value)} error={!!errors.fuel} placeholder="0–100" className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
          <Field label="Branch" required error={errors.branch} htmlFor="np-branch"><SelectInput id="np-branch" value={form.branch} onChange={(e) => set("branch", e.target.value)} error={!!errors.branch} placeholder="Select branch" options={[...BRANCHES]} /></Field>
          <Field label="Cost / trade-in value" required error={errors.cost} htmlFor="np-cost"><TextInput id="np-cost" type="number" min={0} value={form.cost} onChange={(e) => set("cost", e.target.value)} error={!!errors.cost} className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
          <Field label="Retail price" required error={errors.retail} htmlFor="np-retail"><TextInput id="np-retail" type="number" min={0} value={form.retail} onChange={(e) => set("retail", e.target.value)} error={!!errors.retail} className="no-spinner" onWheel={(e) => e.currentTarget.blur()} /></Field>
        </FormGrid>
        <div className="flex justify-end gap-2 mt-4 flex-wrap">
          <SecondaryButton onClick={() => { setForm(EMPTY_NOPO); setErrors({}); }}>Clear</SecondaryButton>
          <PrimaryButton icon={PackageCheck} onClick={save}>Add to stock</PrimaryButton>
        </div>
      </Card>
    </div>
  );
}

// ── Arrival Photos & Scans ───────────────────────────────────────────────────
// Same capture as Gate Entry: live camera only, every frame geo/time-stamped.
// Capturing a scan photo runs its AI read on the raw frame straight away and
// fills the field (odometer) or checks it (VIN).
const VIEW_SLOTS: { slot: string; required?: boolean }[] = [
  { slot: "Front View", required: true }, { slot: "Rear View", required: true }, { slot: "Left View" },
  { slot: "Right View" }, { slot: "Dashboard View" }, { slot: "Engine View" },
];

type ScanKey = "odometer" | "vin";
// The photo slot each scan stores its frame in (kept as evidence).
const SCAN_SLOT: Record<ScanKey, string> = { odometer: "Odometer", vin: "VIN" };
const SCAN_HINT: Record<ScanKey, string> = {
  odometer: "capture the instrument cluster with the ignition on",
  vin: "capture the VIN plate / windscreen sticker",
};
const SCAN_SUBJECT: Record<ScanKey, string> = { odometer: "odometer", vin: "VIN" };

function scanReasonText(reason: string | null | undefined, subject: string): string {
  switch (reason) {
    case "NO_ODOMETER": return "No odometer reading found in that photo.";
    case "NO_VIN": return "No VIN found in that photo.";
    case "INVALID_VIN": return "That is not a valid 17-character VIN — retake it.";
    case "IMAGE_TOO_BLURRY": return "The photo is too blurry — retake it.";
    case "IMAGE_TOO_DARK": return "The photo is too dark — retake it.";
    case "NOT_READABLE": return `The ${subject} could not be read clearly — retake it.`;
    case "IMPLAUSIBLE_VALUE": return "That odometer value looks wrong — retake it or type it.";
    case "LOW_CONFIDENCE": return `Not confident enough reading the ${subject} — retake it or type it.`;
    case "IMAGE_TOO_LARGE": return "That photo is too large to scan.";
    case "UNSUPPORTED_FORMAT": return "That image format is not supported.";
    default: return `Could not scan the ${subject} — retake it or type it.`;
  }
}

const apiError = (e: unknown, fallback: string) => {
  const err = e as { response?: { status?: number; data?: { message?: string; error?: { message?: string } } } };
  if (err?.response?.status === 403) return "Your role needs Goods Receipt › Edit to capture arrival photos.";
  return err?.response?.data?.error?.message ?? err?.response?.data?.message ?? fallback;
};
const asPhoto = (v: ReceiptPhoto | string | undefined): ReceiptPhoto | null => (v && typeof v === "object" ? v : null);
const asScan = (v: ScanResult | boolean | undefined): ScanResult | null => (v && typeof v === "object" ? v : null);
const fmtStamp = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

// Runs the AI read for `key` on the raw (un-stamped) frame.
async function runAiScan(key: ScanKey, file: File): Promise<{ value?: string; error?: string }> {
  if (key === "odometer") {
    const d = (await scanOdometer(file)).data;
    return d?.odometer != null && !d.reason ? { value: String(d.odometer) } : { error: scanReasonText(d?.reason, "odometer") };
  }
  const d = (await scanVin(file)).data;
  return d?.vin && !d.reason ? { value: d.vin } : { error: scanReasonText(d?.reason, "VIN") };
}

export function ArrivalPhotos() {
  const navigate = useNavigate();
  const { stock, vehicle, select } = useSelectedVehicle();
  const [receipts, patchReceipt] = useReceipts();
  const [cameraSlot, setCameraSlot] = useState<string | null>(null);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [scanning, setScanning] = useState<Partial<Record<ScanKey, boolean>>>({});
  const [scanErrors, setScanErrors] = useState<Partial<Record<ScanKey, string>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A retake bumps the slot's id; an older upload/scan finishing later is dropped.
  const captureIds = useRef<Record<string, number>>({});

  if (!vehicle) return <NoVehicles />;
  const stockNo = vehicle.stockNo;
  const meta = receipts[stockNo];
  const photos = meta?.photos ?? {};
  const scans = meta?.scans ?? {};
  const viewsCaptured = VIEW_SLOTS.filter((v) => asPhoto(photos[v.slot])).length;
  const latest = Object.values(photos).map(asPhoto).filter((p): p is ReceiptPhoto => !!p)
    .sort((a, b) => (a.capturedAt ?? "").localeCompare(b.capturedAt ?? "")).pop();
  const vinScan = asScan(scans.vin);
  const vinMatches = vinScan ? vinScan.value === vehicle.vin.toUpperCase() : null;

  const setStock = (p: Partial<StockVehicle>) => salesStore.update("stock", (x) => x.stockNo === stockNo, p);
  const clearError = (k: string) => setErrors((e) => { const n = { ...e }; delete n[k]; return n; });
  const scanKeyForSlot = (slot: string) => (Object.keys(SCAN_SLOT) as ScanKey[]).find((k) => SCAN_SLOT[k] === slot);

  const handleCapture = async (slot: string, file: File, shot: CapturedPhoto, rawFile?: File) => {
    setCameraSlot(null);
    const id = (captureIds.current[slot] ?? 0) + 1;
    captureIds.current[slot] = id;
    const current = () => captureIds.current[slot] === id;
    const key = scanKeyForSlot(slot);
    clearError(key ?? slot);

    // AI read on the raw frame, in parallel with the photo upload.
    if (key) {
      setScanning((x) => ({ ...x, [key]: true }));
      setScanErrors((x) => ({ ...x, [key]: undefined }));
      void (async () => {
        let out: { value?: string; error?: string };
        try {
          out = await runAiScan(key, rawFile ?? file);
        } catch (e) {
          out = { error: apiError(e, `Could not scan the ${SCAN_SUBJECT[key]} — retake it or type it.`) };
        }
        if (!current()) return;
        setScanning((x) => ({ ...x, [key]: false }));
        if (!out.value) { setScanErrors((x) => ({ ...x, [key]: out.error })); return; }
        if (key === "odometer") setStock({ odometer: Number(out.value) });
        patchReceipt(stockNo, (m) => ({ scans: { ...(m.scans ?? {}), [key]: { value: out.value!, at: new Date().toISOString() } } }));
      })();
    }

    setUploading((x) => ({ ...x, [slot]: true }));
    try {
      const res = await uploadReceiptPhoto(stockNo, slot, file, shot);
      if (!current()) return;
      const photo = res.data?.photo;
      if (photo) patchReceipt(stockNo, (m) => ({ photos: { ...(m.photos ?? {}), [slot]: photo } }));
    } catch (e) {
      if (current()) toast.error(apiError(e, `${slot} photo could not be saved — retake it.`));
    } finally {
      if (current()) setUploading((x) => ({ ...x, [slot]: false }));
    }
  };

  const proceed = () => {
    const e: Record<string, string> = {};
    if (!(vehicle.odometer > 0)) e.odometer = "Scan or enter the odometer reading";
    for (const v of VIEW_SLOTS) if (v.required && !asPhoto(photos[v.slot])) e[v.slot] = `${v.slot} is required`;
    setErrors(e);
    if (Object.keys(e).length) { toast.error("Complete the required fields and photos"); return; }
    navigate(withStock(screenPath("goods-receipt", "arrival-quality-check"), stockNo));
  };

  // Scan button + thumbnail of the frame it read, beside a field.
  const scanControl = (key: ScanKey) => {
    const ph = asPhoto(photos[SCAN_SLOT[key]]);
    return (
      <div className="flex items-center gap-2 shrink-0">
        {ph?.url && <img src={ph.url} alt={`${SCAN_SLOT[key]} scan photo`} className="w-10 h-10 rounded object-cover border border-[#e5e7eb]" />}
        <SmallButton icon={scanning[key] ? undefined : ScanLine} disabled={!!scanning[key] || !!uploading[SCAN_SLOT[key]]} onClick={() => setCameraSlot(SCAN_SLOT[key])}>
          {scanning[key] ? "Scanning…" : ph ? "Rescan" : "AI scan"}
        </SmallButton>
      </div>
    );
  };
  const scanNote = (key: ScanKey) => scanErrors[key] && <p className="mt-1 text-[11px] text-red-600">{scanErrors[key]}</p>;

  const cameraKey = cameraSlot ? scanKeyForSlot(cameraSlot) : undefined;

  return (
    <>
      <PageHeader />
      <VehiclePicker stock={stock} value={stockNo} onChange={select} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          <Card title="Vehicle details" icon={ScanLine} subtitle="Capture a photo to AI-scan — or type the value">
            <FormGrid cols={1}>
              <Field label="Odometer Reading (KM)" required error={errors.odometer}>
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <TextInput inputMode="numeric" value={vehicle.odometer ? String(vehicle.odometer) : ""} error={!!errors.odometer} placeholder="e.g. 12"
                      onChange={(ev) => { clearError("odometer"); setStock({ odometer: Number(ev.target.value.replace(/\D/g, "").slice(0, 7)) || 0 }); }} />
                    {scanNote("odometer")}
                  </div>
                  {scanControl("odometer")}
                </div>
              </Field>
              <Field label="VIN">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <TextInput value={vehicle.vin} readOnly className="font-mono bg-[#fafafa]" />
                    {vinScan && !scanning.vin && (vinMatches
                      ? <p className="mt-1 text-[11px] text-green-700 flex items-center gap-1"><CircleCheck size={11} /> Scanned VIN matches the stock record</p>
                      : <p className="mt-1 text-[11px] text-red-600 flex items-center gap-1"><TriangleAlert size={11} /> Scanned VIN <span className="font-mono">{vinScan.value}</span> does not match the stock record</p>)}
                    {scanNote("vin")}
                  </div>
                  {scanControl("vin")}
                </div>
              </Field>
            </FormGrid>
          </Card>

          <Card title="Vehicle photos" subtitle={`${viewsCaptured} of ${VIEW_SLOTS.length} captured · tap a view to open the camera / retake`}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {VIEW_SLOTS.map(({ slot, required }) => {
                const ph = asPhoto(photos[slot]);
                return (
                  <div key={slot}>
                    <PhotoSlot label={required ? `${slot} *` : slot} captured={!!ph} imageUrl={ph?.url} busy={!!uploading[slot]}
                      meta={ph ? fmtStamp(ph.capturedAt) : undefined} onCapture={() => setCameraSlot(slot)} />
                    {errors[slot] && <p className="mt-1 text-[11px] text-red-600">{errors[slot]}</p>}
                  </div>
                );
              })}
            </div>
            <div className="mt-4"><ProgressBar value={viewsCaptured} max={VIEW_SLOTS.length} label="Photos captured" /></div>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Capture metadata" icon={MapPin}>
            <KeyValueGrid cols={2} items={[
              { label: "Vehicle", value: `${vehicle.make} ${vehicle.model}` },
              { label: "PO", value: meta?.poId ?? "No PO" },
              { label: "Branch", value: vehicle.branch },
              { label: "GPS", value: latest?.gpsLat != null && latest.gpsLng != null ? `${latest.gpsLat.toFixed(5)}, ${latest.gpsLng.toFixed(5)}` : "Not captured" },
              { label: "Last capture", value: latest ? <span className="flex items-center gap-1"><Clock size={12} /> {fmtStamp(latest.capturedAt)}</span> : "—" },
              ...(latest?.address ? [{ label: "Location", value: latest.address }] : []),
            ]} />
          </Card>
          <PrimaryButton className="w-full!" onClick={proceed}>Continue to quality check</PrimaryButton>
        </div>
      </div>

      <LiveCameraCapture
        isOpen={cameraSlot !== null}
        title={cameraKey ? `AI scan — ${SCAN_HINT[cameraKey]}` : `${cameraSlot ?? ""} photo`}
        onClose={() => setCameraSlot(null)}
        onCapture={(file, shot, raw) => { if (cameraSlot) void handleCapture(cameraSlot, file, shot, raw); }}
      />
    </>
  );
}

// ── Arrival Quality Check ────────────────────────────────────────────────────
// Items come from Settings › Checklists › New Vehicle Receipt (active items).
// "Yes / No" items count No as a fail. An inspector signature is always
// required — added if the template has no Signature item. Photos and the
// signature are stored on the server; the items are frozen into the result.
// A Fail result records the failed items in the damage report automatically
// and holds the unit out of sellable stock.

const INSPECTOR_SIGNATURE: CheckItem = { id: "sig-inspector", category: "Sign-off", label: "Receiving inspector signature", field: "Signature", required: true, active: true };

// Results saved before Phase 0 were keyed by these labels.
const LEGACY_QC_CATEGORIES: { name: string; items: string[] }[] = [
  { name: "Exterior", items: ["Paintwork & panels", "Glass & mirrors", "Lights & indicators", "Wheels & tyres"] },
  { name: "Interior", items: ["Seats & trim", "Dashboard & infotainment", "Keys (2 sets)"] },
  { name: "Mechanical", items: ["Fluid levels", "Battery health", "Engine start / idle"] },
  { name: "Documents", items: ["Supplier invoice", "Certificate of conformity", "Owner's manual & service book"] },
];
const legacyItems = (): CheckItem[] => LEGACY_QC_CATEGORIES.flatMap((c) =>
  c.items.map((label) => ({ id: label, category: c.name, label, field: "Pass / Conditional / Fail" as const, required: true, active: true })));

const isRated = (it: CheckItem) => it.field === "Pass / Conditional / Fail" || it.field === "Yes / No";

export function ArrivalQualityCheck() {
  const { stock, vehicle, select } = useSelectedVehicle();
  const [receipts] = useReceipts();
  if (!vehicle) return <NoVehicles />;
  return (
    <>
      <VehiclePicker stock={stock} value={vehicle.stockNo} onChange={select} />
      {/* B06a: only for a unit left "Awaiting QC" after the QC flag was switched off. */}
      {!QC_ENFORCED_ENABLED && (vehicle.status as string) === "Awaiting QC" && <AwaitingQcFallback key={`fb-${vehicle.stockNo}`} stockNo={vehicle.stockNo} />}
      {/* Keyed so the checklist re-initialises from the saved result per vehicle. */}
      <QualityChecklist key={vehicle.stockNo} vehicle={vehicle} meta={receipts[vehicle.stockNo]} />
    </>
  );
}

// B06a: QC enforcement is off but this unit is still "Awaiting QC" (received while it was on).
// The server allows only In Stock, with a reason, for a Stock / Goods Receipt editor.
function AwaitingQcFallback({ stockNo }: { stockNo: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const submit = async () => {
    if (!reason.trim()) { setErr("Give the reason."); return; }
    try {
      const res = await moveAwaitingQcToStock(stockNo, reason.trim());
      if (!res.success) throw new Error(res.error?.message || "Not moved");
      previewToast(`${stockNo} moved to In Stock`);
      setOpen(false);
      await salesStore.hydrate();
    } catch (e) {
      toast.error((e as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? (e as Error).message ?? "Not moved");
    }
  };
  return (
    <>
      <Notice tone="warning" className="mb-5" title="Awaiting QC — QC enforcement is off"
        action={<SmallButton variant="primary" onClick={() => { setReason(""); setErr(""); setOpen(true); }}>Move to In Stock</SmallButton>}>
        {stockNo} was received while arrival QC was enforced. With enforcement off it can only be moved to In Stock, with a reason (recorded in its history and the audit log).
      </Notice>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} onConfirm={() => void submit()} title={`Move ${stockNo} to In Stock`} confirmLabel="Move to In Stock"
        message="QC enforcement off: the vehicle becomes sellable without the server QC.">
        <Field label="Reason" required error={err} htmlFor="fb-reason">
          <TextInput id="fb-reason" value={reason} maxLength={500} onChange={(e) => { setReason(e.target.value); setErr(""); }} placeholder="e.g. inspected on paper; QC flag switched off" />
        </Field>
      </ConfirmDialog>
    </>
  );
}

function QualityChecklist({ vehicle, meta }: { vehicle: StockVehicle; meta?: ReceiptMeta }) {
  const navigate = useNavigate();
  const [, patchReceipt] = useReceipts();
  const { items: templateItems, templateActive } = useChecklistTemplate("receipt");
  // B06: with the server QC on, a vehicle awaiting QC or on hold can be (re-)inspected.
  // B06a: on a unit on sale, "Run QC inspection" opens a new inspection (the server refuses after sale).
  const [rerun, setRerun] = useState(false);
  const done = QC_ENFORCED_ENABLED && (canInspect(vehicle.status) || rerun) ? undefined : meta?.qc;
  const [submitting, setSubmitting] = useState(false);
  const liveItems = useMemo(
    () => (templateItems.some((i) => i.field === "Signature") ? templateItems : [...templateItems, INSPECTOR_SIGNATURE]),
    [templateItems],
  );
  const items = done ? done.items ?? legacyItems() : liveItems;
  const [ratings, setRatings] = useState<Record<string, Rating>>(done?.ratings ?? {});
  const [notes, setNotes] = useState<Record<string, string>>(done?.notes ?? {});
  const [answers, setAnswers] = useState<Record<string, string>>(done?.answers ?? {});
  const [files, setFiles] = useState<Record<string, StoredFile>>(done?.files ?? {});
  const [signature, setSignature] = useState<string | null>(null);
  const [savingSig, setSavingSig] = useState<string | null>(null);
  // Vehicle photos may use the legacy upload while the private document store
  // is off; the inspector's signature is confidential (private store only —
  // otherwise confirmed on screen and recorded as not stored).
  const ownerKey = vehicle.stockNo;
  const privateOn = usePrivateDocuments();

  const itemDone = (it: CheckItem) => isRated(it) ? !!ratings[it.id]
    : it.field === "Text" ? !!(answers[it.id] ?? "").trim() : !!files[it.id] || answers[it.id] === NOT_STORED;
  const required = items.filter((i) => i.required);
  const doneCount = required.filter(itemDone).length;
  const ratedItems = items.filter(isRated);
  const fails = ratedItems.filter((i) => ratings[i.id] === "Fail").length;
  const conds = ratedItems.filter((i) => ratings[i.id] === "Conditional").length;
  const overall: Rating = fails ? "Fail" : conds ? "Conditional" : "Pass";
  const ready = doneCount === required.length;

  const saveSignature = async (it: CheckItem) => {
    if (!signature) return;
    setSavingSig(it.id);
    const f = await storeSignature(signature, "receipt_signature", ownerKey, `${it.label} — ${vehicle.stockNo}`);
    setSavingSig(null);
    if (f) { setFiles((x) => ({ ...x, [it.id]: f })); setSignature(null); }
  };

  const completeOnServer = async () => {
    const confirmed = new Set(items.filter((i) => i.field === "Photo" && answers[i.id] === NOT_STORED).map((i) => i.id));
    const signed = items.filter((i) => i.field === "Signature").every((i) => answers[i.id] === NOT_STORED);
    const missing = qcMissing(items, { ratings, notes, answers, confirmed, signed });
    if (missing.length) { toast.error(`Still to do: ${missing.join(", ")}`); return; }
    setSubmitting(true);
    try {
      const res = await recordQc(vehicle.stockNo, qcRequest(items, { ratings, notes, answers, confirmed, signed }));
      if (!res.success || !res.data) throw new Error(res.error?.message || "QC not recorded");
      previewToast(`Arrival QC for ${vehicle.stockNo}: ${res.data.result} — ${res.data.status}`);
      await salesStore.hydrate();
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? (err as Error).message ?? "QC not recorded");
    } finally {
      setSubmitting(false);
    }
  };

  const complete = () => {
    if (QC_ENFORCED_ENABLED) { void completeOnServer(); return; }
    if (!ready || done) return;
    const failed = ratedItems.filter((i) => ratings[i.id] === "Fail");
    patchReceipt(vehicle.stockNo, (m) => {
      // Damage report from the failed items (once per item); severity starts
      // as Major and can be changed by removing / re-adding the defect.
      const existing = m.defects ?? [];
      const auto: Defect[] = failed
        .filter((i) => !existing.some((d) => d.id === `qc-${i.id}`))
        .map((i) => {
          const photo = files[`${i.id}:photo`];
          return {
            id: `qc-${i.id}`, category: i.category, severity: "Major" as const, source: "QC" as const,
            description: `${i.label}${notes[i.id] ? ` — ${notes[i.id]}` : ""}`,
            photos: photo ? 1 : 0, photoFiles: photo ? [photo] : [],
          };
        });
      return {
        qc: { ratings, notes, answers, files, items: liveItems, overall, at: nowStamp(), atIso: new Date().toISOString(), by: currentUserName() },
        ...(overall === "Fail" ? { defects: [...existing, ...auto], ...(m.claim ? {} : { claim: "Open" as const }) } : {}),
      };
    });
    // A failed unit stays on the lot but is held out of sellable stock.
    if (overall === "Fail") salesStore.update("stock", (v) => v.stockNo === vehicle.stockNo, { status: "On Hold" });
    previewToast(`Receipt QC for ${vehicle.stockNo} completed — ${overall}${overall === "Fail" ? ` · ${failed.length} defect(s) added to the damage report` : ""}`);
  };

  const markAllPass = () => {
    setRatings(Object.fromEntries(ratedItems.map((i) => [i.id, "Pass" as Rating])));
  };

  return (
    <>
      <PageHeader actions={<>
        {QC_ENFORCED_ENABLED && done && canRunInspection(vehicle.status) && <SmallButton variant="primary" icon={ShieldCheck} onClick={() => setRerun(true)}>Run QC inspection</SmallButton>}
        <SmallButton disabled={!!done} onClick={markAllPass}>Mark all pass / yes</SmallButton>
      </>} />
      {QC_ENFORCED_ENABLED && !done && canRunInspection(vehicle.status) && (
        <Notice tone="info" className="mb-5" title="QC on a vehicle on sale">A Fail{" "}(or a Conditional, per Settings) takes {vehicle.stockNo} off sale (On Hold) with a damage report{vehicle.status === "Reserved" ? "; the reservation and its deal are kept, and invoice and delivery are blocked until it is released" : ""}. A Pass leaves it {vehicle.status}. Not possible once the deal is invoiced, a gate pass is issued or the vehicle is sold.</Notice>
      )}
      {!templateActive && !done && <Notice tone="warning" className="mb-5">The New Vehicle Receipt checklist is switched off in Settings › Checklists — only the inspector signature is asked for.</Notice>}
      {QC_ENFORCED_ENABLED && !done && meta?.qc && (
        <Notice tone="danger" className="mb-5" title={`Last QC: ${meta.qc.overall} · ${meta.qc.by ?? "—"}`}
          action={<SmallButton onClick={() => navigate(withStock(screenPath("goods-receipt", "damage-report"), vehicle.stockNo))}>Damage report</SmallButton>}>
          {vehicle.stockNo} is {vehicle.status}. A passing re-inspection below releases it; a manager can also release it with a reason on the damage report.
        </Notice>
      )}
      {QC_ENFORCED_ENABLED && !done && <Notice tone="info" className="mb-5" title={vehicle.status === "On Hold" ? "Re-inspection" : "Server QC"}>The result is recorded by the server with your name and the time. Fail{" "}(and Conditional, per Settings) keeps the vehicle on hold with a damage report; Pass makes it sellable. Photos and the signature are confirmed here and not stored.</Notice>}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          {byCategory(items).map((cat) => (
            <Card key={cat.category} title={cat.category} subtitle="New Vehicle Receipt checklist">
              <ul className="divide-y divide-[#f0f0f0]">
                {cat.items.map((it) => (
                  <li key={it.id} className="py-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-[13px] text-[#333]">{it.label}{it.required && <span className="text-[#FE2B73]"> *</span>}</span>
                      {isRated(it) && (
                        <div className="flex gap-1" role="radiogroup" aria-label={it.label}>
                          {(it.field === "Yes / No" ? [["Yes", "Pass"], ["No", "Fail"]] as const : [["Pass", "Pass"], ["Conditional", "Conditional"], ["Fail", "Fail"]] as const).map(([text, r]) => {
                            const active = ratings[it.id] === r;
                            const cls = r === "Pass" ? "bg-green-600 border-green-600" : r === "Conditional" ? "bg-amber-500 border-amber-500" : "bg-red-600 border-red-600";
                            return (
                              <button key={text} type="button" role="radio" aria-checked={active} disabled={!!done} onClick={() => setRatings((x) => ({ ...x, [it.id]: r }))}
                                className={`px-2.5 py-1 text-[11px] rounded-md border cursor-pointer disabled:cursor-default ${active ? `${cls} text-white` : "bg-white border-[#e5e7eb] text-[#666] hover:bg-[#f5f5f5]"}`}>{text}</button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {isRated(it) && ratings[it.id] && ratings[it.id] !== "Pass" && (
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-2">
                        <TextInput aria-label={`${it.label} notes`} value={notes[it.id] ?? ""} disabled={!!done} onChange={(e) => setNotes((n) => ({ ...n, [it.id]: e.target.value }))} placeholder="Describe the issue" />
                        {QC_ENFORCED_ENABLED ? <span className="text-[11px] text-[#999] self-center">Photo: confirmed, not stored</span>
                          : <StoredPhotoSlot label="Photo" file={files[`${it.id}:photo`]} docType="receipt_photo" ownerKey={ownerKey} disabled={!!done} onStored={(f) => setFiles((x) => ({ ...x, [`${it.id}:photo`]: f }))} />}
                      </div>
                    )}
                    {it.field === "Text" && (
                      <TextInput className="mt-2" aria-label={it.label} value={answers[it.id] ?? ""} disabled={!!done} onChange={(e) => setAnswers((a) => ({ ...a, [it.id]: e.target.value }))} />
                    )}
                    {it.field === "Photo" && QC_ENFORCED_ENABLED && (
                      <div className="mt-2">
                        {answers[it.id] === NOT_STORED ? <p className="text-[12px] text-[#666]">Photos taken and checked — confirmed, not stored.</p>
                          : <SmallButton disabled={!!done} onClick={() => setAnswers((a) => ({ ...a, [it.id]: NOT_STORED }))}>Confirm photos taken (not stored)</SmallButton>}
                      </div>
                    )}
                    {it.field === "Photo" && !QC_ENFORCED_ENABLED && (
                      <div className="mt-2 w-40">
                        <StoredPhotoSlot label={it.label} file={files[it.id]} docType="receipt_photo" ownerKey={ownerKey} disabled={!!done} onStored={(f) => setFiles((x) => ({ ...x, [it.id]: f }))} />
                      </div>
                    )}
                    {it.field === "Signature" && (
                      <div className="mt-2 max-w-md">
                        {files[it.id] ? <StoredSignature file={files[it.id]} />
                          : answers[it.id] === NOT_STORED ? <p className="text-[12px] text-[#666]">Signed on screen — not stored (private document store is off).</p>
                          : done ? <p className="text-[12px] text-[#999]">Not signed (recorded before signatures were stored).</p> : (
                          <>
                            <SignaturePad onChange={setSignature} />
                            {privateOn === false || QC_ENFORCED_ENABLED ? (
                              <SmallButton className="mt-2" variant="primary" disabled={!signature} onClick={() => { setAnswers((a) => ({ ...a, [it.id]: NOT_STORED })); setSignature(null); }}>
                                Confirm signature (not stored)
                              </SmallButton>
                            ) : (
                              <SmallButton className="mt-2" variant="primary" disabled={!signature || savingSig === it.id || privateOn === null} onClick={() => void saveSignature(it)}>
                                {savingSig === it.id ? "Saving…" : "Save signature"}
                              </SmallButton>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <div className="space-y-5 lg:sticky lg:top-0">
          <Card title="Result">
            <KeyValueGrid cols={2} items={[
              { label: "Stock no.", value: vehicle.stockNo },
              { label: "VIN", value: <span className="font-mono text-[12px]">{vehicle.vin}</span> },
              { label: "PO", value: meta?.poId ?? "No PO" },
              { label: "Required done", value: `${doneCount} / ${required.length}` },
              { label: "Overall", value: ratedItems.some((i) => ratings[i.id]) ? <StatusBadge status={overall} /> : "—" },
              ...(done?.by ? [{ label: "Inspector", value: done.by }] : []),
            ]} />
            <div className="mt-3"><ProgressBar value={doneCount} max={Math.max(1, required.length)} label="Checklist progress" /></div>
            {fails > 0 && !done && <Notice tone="danger" className="mt-3">Failed items go to the damage report automatically and keep the vehicle out of Evolve stock-in until resolved.</Notice>}
          </Card>
          {done ? (
            <Notice tone={done.overall === "Fail" ? "danger" : "success"} title={`QC ${done.overall} · ${done.at}`}
              action={<SmallButton variant="primary" onClick={() => navigate(withStock(screenPath("goods-receipt", done.overall === "Fail" ? "damage-report" : "send-to-evolve-stock"), vehicle.stockNo))}>{done.overall === "Fail" ? "Damage report" : "Send to stock"}</SmallButton>}>
              Result saved for {vehicle.stockNo}.
            </Notice>
          ) : (
            <>
              <PrimaryButton className="w-full!" icon={ShieldCheck} disabled={!ready || submitting} onClick={complete}>{submitting ? "Recording…" : "Complete QC"}</PrimaryButton>
              {!ready && <p className="text-[11px] text-[#999] text-center">Complete every required item, including the signature.</p>}
            </>
          )}
        </div>
      </div>
    </>
  );
}

// ── Damage Report ────────────────────────────────────────────────────────────
export function DamageReport() {
  const [receipts, patchReceipt] = useReceipts();
  const { stock, vehicle, select } = useSelectedVehicle((v) => receipts[v.stockNo]?.qc?.overall === "Fail" || (QC_ENFORCED_ENABLED && v.status === "On Hold"));
  // B06: the manager release of a held unit (Goods Receipt / Stock approve; never the failing inspector).
  const { can } = useSalesAccess();
  const { user: me } = useAuth();
  const [releasing, setReleasing] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");
  const [releaseErr, setReleaseErr] = useState("");
  const [busyRelease, setBusyRelease] = useState(false);
  const [form, setForm] = useState({ category: "", severity: "Minor", description: "" });
  const [error, setError] = useState("");

  if (!vehicle) return <NoVehicles />;
  const meta = receipts[vehicle.stockNo];
  const defects = meta?.defects ?? [];
  const claimStatus = claimStatusOf(meta);
  const qcFailed = meta?.qc?.overall === "Fail";
  const setDefects = (next: Defect[]) => patchReceipt(vehicle.stockNo, { defects: next });
  const report = QC_ENFORCED_ENABLED ? meta?.damageReport : undefined;
  const mayRelease = QC_ENFORCED_ENABLED && canReleaseHold(vehicle.status, meta?.qc, me?.id, can("goods-receipt", "approve") || can("stock", "approve"));
  const submitRelease = async () => {
    const bad = releaseReasonError(releaseReason);
    if (bad) { setReleaseErr(bad); return; }
    setBusyRelease(true);
    try {
      const res = await releaseHold(vehicle.stockNo, releaseReason.trim());
      if (!res.success || !res.data) throw new Error(res.error?.message || "Not released");
      previewToast(`${vehicle.stockNo} released — ${res.data.status}`);
      setReleasing(false);
      setReleaseReason("");
      await salesStore.hydrate();
    } catch (err) {
      toast.error((err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ?? (err as Error).message ?? "Not released");
    } finally {
      setBusyRelease(false);
    }
  };

  const add = () => {
    if (!form.category || !form.description.trim()) { setError("Category and description are required"); return; }
    setDefects([...defects, { id: `d-${Date.now()}`, category: form.category, severity: form.severity as Defect["severity"], description: form.description.trim(), photos: 0, photoFiles: [], source: "Manual" }]);
    setForm({ category: "", severity: "Minor", description: "" });
    setError("");
  };

  const history = [
    ...(meta?.qc ? [{ id: "qc", icon: meta.qc.overall === "Fail" ? TriangleAlert : CircleCheck, tone: meta.qc.overall === "Fail" ? "red" as const : "green" as const, title: `Receipt QC ${meta.qc.overall.toLowerCase()}`, meta: meta.qc.at }] : []),
    ...(defects.length ? [{ id: "def", icon: FileText, tone: "blue" as const, title: `${defects.length} defect(s) recorded`, meta: "Damage report" }] : []),
    ...(QC_ENFORCED_ENABLED ? (meta?.holdHistory ?? []).map((e, i) => ({ id: `hold-${i}`, icon: e.kind === "held" ? TriangleAlert : CircleCheck, tone: e.kind === "held" ? "red" as const : "green" as const, title: holdEntryTitle(e), meta: fmtDate(e.at) })) : []),
    ...(meta?.claimLog ?? (claimStatus !== "Open" ? [{ status: claimStatus, at: "" }] : [])).map((l, i) => ({
      id: `claim-${i}`, icon: Wrench, tone: l.status === "Settled" || l.status === "Paid" ? "green" as const : l.status === "Rejected" ? "red" as const : "amber" as const,
      title: `${meta?.claimType ?? "Damage"} claim: ${l.status.toLowerCase()}${l.note ? ` — ${l.note}` : ""}`, meta: l.at || "Supplier claim",
    })),
  ];

  return (
    <>
      <PageHeader />
      <VehiclePicker stock={stock} value={vehicle.stockNo} onChange={select} />
      {QC_ENFORCED_ENABLED && vehicle.status === "On Hold" ? (
        <Notice tone="warning" className="mb-5" title="Vehicle on hold"
          action={mayRelease ? <SmallButton variant="primary" onClick={() => { setReleaseReason(""); setReleaseErr(""); setReleasing(true); }}>Release hold</SmallButton> : undefined}>
          It stays on hold until a passing re-inspection (Arrival Quality Check) or a manager releases it with a reason. Settling the supplier claim does not release it.
          {isOlderHold(vehicle.status, meta?.qc) && <span className="block mt-1 font-medium">This is an {OLDER_HOLD_LABEL} — any Goods Receipt or Stock approver can release it with a reason.</span>}
          {!mayRelease && meta?.qc?.byId === me?.id && " You recorded the failing result, so another manager must release it."}
        </Notice>
      ) : qcFailed
        ? <Notice tone="warning" className="mb-5" title="Vehicle held out of sellable stock">This unit failed receipt QC. It cannot be stocked in Evolve until the damage is repaired or the claim is settled.</Notice>
        : <Notice tone="info" className="mb-5">This vehicle has {meta?.qc ? `passed QC (${meta.qc.overall})` : "not been through receipt QC yet"}. You can still record damage found on arrival.</Notice>}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5">
          <Card title="Vehicle & purchase order">
            <KeyValueGrid cols={3} items={[
              { label: "VIN", value: <span className="font-mono text-[12px]">{vehicle.vin}</span> },
              { label: "Model", value: `${vehicle.make} ${vehicle.model}` },
              { label: "Colour", value: vehicle.colour },
              { label: "PO", value: meta?.poId ?? "No PO" },
              { label: "Supplier", value: meta?.supplier ?? "—" },
              { label: "QC date", value: meta?.qc?.at ?? "Not inspected" },
            ]} />
          </Card>
          {report && (
            <Card title="Damage report (server)" subtitle={`QC ${report.result} · ${report.inspectorName} · ${fmtDate(report.at)}${report.holdsUnit ? " · holds the vehicle" : ""}`}>
              <DataTable paginate={false} rows={report.items} rowKey={(d) => d.itemId} columns={[
                { key: "category", header: "Category", render: (d) => d.category },
                { key: "item", header: "Item", className: "whitespace-normal min-w-[200px]", render: (d) => d.label },
                { key: "rating", header: "Result", render: (d) => <Badge tone={d.rating === "Fail" ? "red" : "amber"}>{d.rating}</Badge> },
                { key: "note", header: "Note", className: "whitespace-normal min-w-[200px]", render: (d) => d.note ?? "—" },
              ]} />
              {report.notes && <p className="text-[12px] text-[#555] mt-3">{report.notes}</p>}
              <p className="text-[11px] text-[#999] mt-2">Written by the server from the QC result; it cannot be edited. Extra defects can still be added below; the supplier claim stays manual.</p>
            </Card>
          )}
          <Card title="Defects" subtitle={`${defects.length} recorded`}>
            {defects.length > 0 && (
              <DataTable paginate={false} rows={defects} rowKey={(d) => d.id} columns={[
                { key: "category", header: "Category", render: (d) => d.category },
                { key: "severity", header: "Severity", render: (d) => <Badge tone={d.severity === "Minor" ? "amber" : "red"}>{d.severity}</Badge> },
                { key: "description", header: "Description", className: "whitespace-normal min-w-[220px]", render: (d) => d.description },
                { key: "photos", header: "QC photos", render: (d) => <span className="flex items-center gap-1"><Camera size={12} />{d.photoFiles?.length ?? d.photos}</span> },
                { key: "source", header: "From", render: (d) => <Badge tone={d.source === "QC" ? "red" : "gray"}>{d.source === "QC" ? "Receipt QC" : "Manual"}</Badge> },
                { key: "x", header: "", align: "right", render: (d) => <SmallButton variant="ghost" onClick={() => setDefects(defects.filter((x) => x.id !== d.id))}>Remove</SmallButton> },
              ]} />
            )}
            <div className="mt-4 grid grid-cols-1 md:grid-cols-[160px_130px_1fr_auto] gap-2 items-end">
              <Field label="Category" required htmlFor="dm-cat"><SelectInput id="dm-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Select" options={["Paintwork", "Panel", "Glass", "Interior", "Mechanical", "Missing item"]} /></Field>
              <Field label="Severity" htmlFor="dm-sev"><SelectInput id="dm-sev" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} options={["Minor", "Major", "Critical"]} /></Field>
              <Field label="Description" required htmlFor="dm-desc"><TextInput id="dm-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What and where" /></Field>
              <SmallButton variant="primary" className="h-[42px]" onClick={add}>Add defect</SmallButton>
            </div>
            {error && <p className="text-[11px] text-[#FE2B73] mt-1" role="alert">{error}</p>}
          </Card>
          {defects.length > 0 && (
            <Card title="QC photos" subtitle="Tap a defect to add a photo (stored on the server)">
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
                {defects.map((d) => {
                  const last = d.photoFiles?.[d.photoFiles.length - 1];
                  return (
                    <StoredPhotoSlot key={d.id} label={`${d.category}${d.photoFiles?.length ? ` (${d.photoFiles.length})` : ""}`} file={last}
                      docType="defect_photo" ownerKey={vehicle.stockNo}
                      onStored={(f) => patchReceipt(vehicle.stockNo, (m) => ({
                        defects: (m.defects ?? []).map((x) => (x.id === d.id ? { ...x, photoFiles: [...(x.photoFiles ?? []), f], photos: (x.photoFiles?.length ?? 0) + 1 } : x)),
                      }))} />
                  );
                })}
              </div>
            </Card>
          )}
        </div>
        <div className="space-y-5">
          <SupplierClaimCard vehicle={vehicle} meta={meta} hasDefects={defects.length > 0} onChange={(p) => patchReceipt(vehicle.stockNo, p)} />
          <Card title="History">
            {history.length ? <Timeline items={history} /> : <p className="text-[13px] text-[#999]">No events yet.</p>}
          </Card>
        </div>
      </div>
      {QC_ENFORCED_ENABLED && (
        <ConfirmDialog open={releasing} onClose={() => { if (!busyRelease) setReleasing(false); }} onConfirm={() => void submitRelease()} danger
          title={`Release ${vehicle.stockNo} from hold`} confirmLabel={busyRelease ? "Releasing…" : "Release hold"}
          message="The vehicle becomes sellable again (or returns to its reservation). The reason, your name and the time are kept in its history and the audit log.">
          <Field label="Reason" required error={releaseErr} htmlFor="release-reason">
            <TextInput id="release-reason" value={releaseReason} maxLength={RELEASE_REASON_MAX} onChange={(e) => { setReleaseReason(e.target.value); setReleaseErr(""); }} placeholder="e.g. repaired and checked by the workshop" />
          </Field>
        </ConfirmDialog>
      )}
    </>
  );
}

// ── Send to Evolve Stock ─────────────────────────────────────────────────────
type QcLabel = "Passed" | "Conditional" | "Failed" | "Not inspected";
const qcLabel = (m?: ReceiptMeta): QcLabel => (!m?.qc ? "Not inspected" : m.qc.overall === "Pass" ? "Passed" : m.qc.overall === "Fail" ? "Failed" : "Conditional");

// B13 (VITE_VS_EVOLVE_STOCK_PULL): the stock comes from the Evolve pull — the push controls are replaced by the pull view.
export function SendToEvolveStock() {
  return EVOLVE_STOCK_PULL_ENABLED ? <EvolveStockPullView /> : <SendToEvolveStockPush />;
}

function SendToEvolveStockPush() {
  const navigate = useNavigate();
  const { formatCurrency } = useCurrency();
  const [receipts, patchReceipt] = useReceipts();
  const { stock, vehicle, select } = useSelectedVehicle();
  const [confirm, setConfirm] = useState(false);
  // Evolve codes 18 needs that TrueGear does not hold; FVP is the new-vehicle
  // purchase code seen on the Evolve samples — confirm per company.
  const [evolveCodes, setEvolveCodes] = useState({ category: "", purchaseTranCode: "FVP" });

  const meta = vehicle ? receipts[vehicle.stockNo] : undefined;
  const qc = qcLabel(meta);
  const claimSettled = meta?.claim === "Settled";
  const ready = qc === "Passed" || qc === "Conditional" || (qc === "Failed" && claimSettled);

  const checks = useMemo(() => [
    { label: "Receipt QC passed (or claim settled)", ok: ready },
    { label: "Supplier invoice captured", ok: !!meta?.supplierInvoice },
    { label: "Cost captured", ok: (vehicle?.cost ?? 0) > 0 },
    { label: "Model code captured (Evolve 28)", ok: !!vehicle && !!vehicle.modelCode && vehicle.modelCode !== "—" },
  ], [ready, meta, vehicle]);

  if (!vehicle) return <NoVehicles />;
  const category = evolveCodes.category || MODEL_CODES.find((m) => m.code === vehicle.modelCode)?.category || "";
  const buildStock = (): EvolveStockUnit | string => {
    if (!ready) return "Finish the receipt QC (or settle the claim) before stocking.";
    if (!meta?.supplierInvoice) return "Capture the supplier invoice number on Receive Vehicle first.";
    if (!category || !evolveCodes.purchaseTranCode) return "Enter the Evolve category and purchase transaction code.";
    return {
      vin: vehicle.vin,
      engineNo: vehicle.engineNo,
      category,
      franchiseCode: vehicle.make.toUpperCase(),
      year: vehicle.year,
      modelCode: vehicle.modelCode,
      purchaseTranCode: evolveCodes.purchaseTranCode,
      dateStocked: meta.receivedOn,
      colour: vehicle.colour,
      location: vehicle.branch,
      odometer: vehicle.odometer,
      vendorInvoice: meta.supplierInvoice,
      vendorInvoiceDate: meta.receivedOn,
      totalPurchaseInvoice: vehicle.cost,
      supplierName: meta.supplier ?? "",
      comments: `TrueGear ${vehicle.stockNo}${meta.poId ? ` · ${meta.poId}` : ""}`,
    };
  };
  const status = (v: StockVehicle) => receipts[v.stockNo]?.evolve ?? "Not sent";
  const pending = stock.filter((v) => status(v) === "Not sent");

  return (
    <>
      <PageHeader />
      <PendingUatNotice api="18 VehicleStockMaintenance" workaround="Staff add the vehicle to stock in Evolve by hand. TrueGear then picks it up via 06 GetAllStockedVehicles and confirms the VehStockNo." />
      <KpiGrid>
        <KpiCard label="QC done, awaiting stock-in" value={pending.filter((v) => ["Passed", "Conditional"].includes(qcLabel(receipts[v.stockNo]))).length} icon={PackageCheck} />
        <KpiCard label="Stocked in Evolve" value={stock.length - pending.length} icon={CircleCheck} />
        <KpiCard label="Blocked by QC" value={stock.filter((v) => qcLabel(receipts[v.stockNo]) === "Failed" && receipts[v.stockNo]?.claim !== "Settled").length} icon={TriangleAlert} />
        <KpiCard label="Cost awaiting stock-in" value={formatCurrency(pending.reduce((n, v) => n + v.cost, 0))} icon={FileText} />
      </KpiGrid>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-2" title="Received units">
          <DataTable paginate={false} rows={stock} rowKey={(v) => v.stockNo} onRowClick={(v) => select(v.stockNo)} columns={[
            { key: "stockNo", header: "Stock no.", render: (v) => <span className={v.stockNo === vehicle.stockNo ? "text-[#ff4f31] font-semibold" : ""}>{v.stockNo}</span> },
            { key: "vin", header: "VIN", render: (v) => <span className="font-mono text-[12px]">{v.vin}</span> },
            { key: "model", header: "Model", render: (v) => v.model },
            { key: "qc", header: "QC", render: (v) => <StatusBadge status={qcLabel(receipts[v.stockNo])} /> },
            { key: "cost", header: "Cost", align: "right", render: (v) => formatCurrency(v.cost) },
            { key: "evolve", header: "Evolve stock", render: (v) => <div><StatusBadge status={status(v)} />{receipts[v.stockNo]?.evolveStockNo && <p className="text-[11px] text-[#999] mt-0.5">{receipts[v.stockNo]?.evolveStockNo}</p>}</div> },
          ]} />
        </Card>
        <Card title="Stock-in payload" subtitle={`${vehicle.stockNo} · ${vehicle.vin}`}>
          <KeyValueGrid cols={2} items={[
            { label: "Engine no.", value: vehicle.engineNo },
            { label: "Category", value: category || vehicle.type },
            { label: "Model code", value: vehicle.modelCode },
            { label: "Colour", value: vehicle.colour },
            { label: "Supplier", value: meta?.supplier ?? "—" },
            { label: "Vendor invoice", value: meta?.supplierInvoice ?? "—" },
            { label: "Cost", value: formatCurrency(vehicle.cost) },
            { label: "QC", value: <StatusBadge status={qc} /> },
          ]} />
          <p className="text-[12px] font-semibold text-[#333] mt-4 mb-2 flex items-center gap-1.5"><PlugZap size={14} className="text-amber-600" /> Integration readiness</p>
          <ul className="space-y-1.5">
            {checks.map((c) => (
              <li key={c.label} className="flex items-center gap-2 text-[12px]">
                {c.ok ? <CircleCheck size={14} className="text-green-600" /> : <TriangleAlert size={14} className="text-amber-600" />}
                <span className={c.ok ? "text-[#555]" : "text-amber-700"}>{c.label}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            {meta?.evolve === "Sent to Evolve" ? (
              <Badge tone="green"><CircleCheck size={12} /> In Evolve stock{meta.evolveStockNo ? ` — ${meta.evolveStockNo}` : ""}</Badge>
            ) : meta?.evolve === "Manual in Evolve" ? (
              <Badge tone="green"><CircleCheck size={12} /> Entered manually — awaiting 06 confirmation</Badge>
            ) : ready ? (
              <div className="space-y-3">
                <FormGrid>
                  <Field label="Evolve category" htmlFor="ste-cat">
                    <TextInput id="ste-cat" value={evolveCodes.category} placeholder={category || "e.g. NEW"} onChange={(e) => setEvolveCodes((c) => ({ ...c, category: e.target.value.toUpperCase() }))} />
                  </Field>
                  <Field label="Purchase code" htmlFor="ste-ptc">
                    <TextInput id="ste-ptc" value={evolveCodes.purchaseTranCode} onChange={(e) => setEvolveCodes((c) => ({ ...c, purchaseTranCode: e.target.value.toUpperCase() }))} />
                  </Field>
                </FormGrid>
                <EvolveWriteActions label="Send to Evolve stock (18)" build={buildStock} send={sendEvolveStock}
                  onSent={(r) => { patchReceipt(vehicle.stockNo, { evolve: "Sent to Evolve", evolveStockNo: r.vehicleStockNo }); previewToast(`${vehicle.stockNo} stocked in Evolve as ${r.vehicleStockNo || "a new unit"}`); }} />
                <SmallButton className="w-full" onClick={() => setConfirm(true)}>Mark entered manually in Evolve</SmallButton>
              </div>
            ) : qc === "Not inspected" ? (
              <Notice tone="warning" action={<SmallButton onClick={() => navigate(withStock(screenPath("goods-receipt", "arrival-quality-check"), vehicle.stockNo))}>Run QC</SmallButton>}>Complete the receipt QC first.</Notice>
            ) : (
              <Notice tone="danger">QC failed — resolve the damage report before stocking.</Notice>
            )}
          </div>
        </Card>
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Mark as stocked in Evolve" confirmLabel="Mark entered"
        onConfirm={() => { patchReceipt(vehicle.stockNo, { evolve: "Manual in Evolve" }); setConfirm(false); previewToast(`${vehicle.stockNo} marked as entered manually in Evolve`); }}
        message={<>Confirm VIN <span className="font-mono">{vehicle.vin}</span> has been added to stock in Evolve by hand. TrueGear does not create the Evolve stock record.</>} />
    </>
  );
}

// Damage / warranty claim with the supplier. Each step is one click and is
// logged; the estimate is locked once sent. Settling does NOT release a held
// vehicle (RN-1 remediation) — no release rule has been approved yet.
function SupplierClaimCard({ vehicle, meta, hasDefects, onChange }: {
  vehicle: StockVehicle; meta?: ReceiptMeta; hasDefects: boolean; onChange: (p: Partial<ReceiptMeta>) => void;
}) {
  const { formatCurrency } = useCurrency();
  const privateOn = usePrivateDocuments();
  const status = claimStatusOf(meta);
  const [approved, setApproved] = useState(meta?.claimEstimate ? String(meta.claimEstimate) : "");
  const [ref, setRef] = useState("");
  const [rejectNote, setRejectNote] = useState("");
  const [paid, setPaid] = useState("");
  const [paidOn, setPaidOn] = useState(today());
  const [err, setErr] = useState("");
  const step = (next: ClaimStatus, extra: Partial<ReceiptMeta> = {}, note?: string) => {
    onChange({ ...extra, claim: next, claimLog: [...(meta?.claimLog ?? []), { status: next, at: nowStamp(), ...(note ? { note } : {}) }] });
    setErr("");
    previewToast(`${meta?.claimType ?? "Damage"} claim: ${next.toLowerCase()}`);
  };
  const money = (v?: number) => (v ? formatCurrency(v) : "—");
  const locked = status !== "Open" && status !== "Rejected";

  return (
    <Card title="Supplier claim" icon={Wrench}>
      <KeyValueGrid cols={2} items={[
        { label: "Claim reference", value: `CLM-${vehicle.stockNo}` },
        { label: "Supplier", value: meta?.supplier ?? "—" },
        { label: "Status", value: <StatusBadge status={status} /> },
        { label: "Supplier ref.", value: meta?.claimSupplierRef || "—" },
        { label: "Estimate", value: money(meta?.claimEstimate) },
        { label: "Approved", value: money(meta?.claimApproved) },
        { label: "Paid", value: meta?.claimPaid ? `${formatCurrency(meta.claimPaid)}${meta.claimPaidOn ? ` · ${fmtDate(meta.claimPaidOn)}` : ""}` : "—" },
      ]} />
      <FormGrid>
        <Field label="Claim type" htmlFor="dm-type">
          <SelectInput id="dm-type" value={meta?.claimType ?? "Damage"} disabled={locked} onChange={(e) => onChange({ claimType: e.target.value as "Damage" | "Warranty" })} options={["Damage", "Warranty"]} />
        </Field>
        <Field label="Estimated repair cost" htmlFor="dm-est">
          <TextInput id="dm-est" type="number" min={0} value={meta?.claimEstimate ?? ""} disabled={locked} onChange={(e) => onChange({ claimEstimate: Number(e.target.value) || undefined })} className="no-spinner" onWheel={(e) => e.currentTarget.blur()} />
        </Field>
      </FormGrid>

      <div className="mt-3 flex flex-col gap-2">
        {(status === "Open" || status === "Rejected") && (
          <SmallButton variant="primary" disabled={!hasDefects || !meta?.claimEstimate}
            onClick={() => step("Estimate sent", {}, status === "Rejected" ? "resent" : undefined)}>
            {status === "Rejected" ? "Resend estimate to supplier" : "Send estimate to supplier"}
          </SmallButton>
        )}
        {(status === "Open" || status === "Rejected") && (!hasDefects || !meta?.claimEstimate) && <p className="text-[11px] text-[#999]">Record at least one defect and the estimated cost first.</p>}

        {status === "Estimate sent" && (
          <div className="space-y-2">
            <FormGrid>
              <Field label="Approved amount" required htmlFor="dm-appr"><TextInput id="dm-appr" type="number" min={0} value={approved} onChange={(e) => setApproved(e.target.value)} className="no-spinner" /></Field>
              <Field label="Supplier reference" htmlFor="dm-ref"><TextInput id="dm-ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Their claim no." /></Field>
            </FormGrid>
            <SmallButton variant="primary" onClick={() => (Number(approved) > 0
              ? step("Supplier approved", { claimApproved: Number(approved), claimSupplierRef: ref.trim() || undefined }, formatCurrency(Number(approved)))
              : setErr("Enter the amount the supplier approved"))}>Supplier approved</SmallButton>
            <div className="flex gap-2">
              <TextInput value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Reason, if the supplier rejected it" />
              <SmallButton variant="danger" onClick={() => (rejectNote.trim() ? step("Rejected", {}, rejectNote.trim()) : setErr("Enter why the supplier rejected the claim"))}>Rejected</SmallButton>
            </div>
          </div>
        )}

        {status === "Supplier approved" && (
          <div className="space-y-2">
            <FormGrid>
              <Field label="Amount paid" required htmlFor="dm-paid"><TextInput id="dm-paid" type="number" min={0} value={paid || String(meta?.claimApproved ?? "")} onChange={(e) => setPaid(e.target.value)} className="no-spinner" /></Field>
              <Field label="Paid on" required htmlFor="dm-paid-on"><TextInput id="dm-paid-on" type="date" max={today()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
            </FormGrid>
            <SmallButton variant="primary" onClick={() => {
              const amount = Number(paid || meta?.claimApproved || 0);
              if (!(amount > 0) || !paidOn) return setErr("Enter the amount and date the supplier paid");
              step("Paid", { claimPaid: amount, claimPaidOn: paidOn }, formatCurrency(amount));
            }}>Supplier paid</SmallButton>
          </div>
        )}

        {status === "Paid" && (
          <SmallButton variant="primary" onClick={() => step("Settled")}>Mark claim settled</SmallButton>
        )}
        {status === "Settled" && (
          <>
            <Badge tone="green"><CircleCheck size={12} /> Claim settled</Badge>
            {vehicle.status === "On Hold" && <p className="text-[11px] text-[#999]">The vehicle stays on hold: settling a claim does not release it, and the release rule is still to be agreed.</p>}
          </>
        )}
        {err && <p className="text-[11px] text-[#FE2B73]" role="alert">{err}</p>}
      </div>
      <div className="mt-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <p className="text-[12px] font-medium text-[#333]">Claim documents</p>
          {privateOn && (
            <FileUploadButton docType="claim_document" ownerKey={vehicle.stockNo} label="Attach PDF / image"
              onStored={(f) => onChange({ claimDocs: [...(meta?.claimDocs ?? []), f] })} />
          )}
        </div>
        {privateOn === false && <p className="text-[11px] text-[#999] mb-2">Claim documents can be attached once the private document store is switched on.</p>}
        <StoredFileList files={meta?.claimDocs ?? []} empty="No estimate or supplier documents attached yet." />
      </div>
      <Notice tone="info" className="mt-3">The estimate and photos go to the supplier by email; TrueGear tracks each step of the claim and keeps the documents.</Notice>
    </Card>
  );
}
