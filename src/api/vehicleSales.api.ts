import api from "./axios";
import type { ApiResponse } from "./types";
import type { PurchaseOrder, StockVehicle } from "../screens/vehicle-sales/data/mock";
import type { FinanceDetailsInput } from "../screens/vehicle-sales/data/financeDetails";

// Vehicle Sales records saved on the TrueGear server. Backend: /api/vehicle-sales.
// Phase 2: purchase orders, goods receipt, stock (dedicated endpoints).
// Phase 3: every other module as JSON records / settings + server-issued numbers.

export interface VehicleSalesServerData {
  purchaseOrders: PurchaseOrder[];
  stock: StockVehicle[];
  receipts: Record<string, Record<string, unknown>>;
  onOrderManual: Record<string, boolean>;
  onOrderEvolve: Record<string, string>;
  approvalHistory: { id: string; action: "Approved" | "Rejected"; by: string; at: string; reason?: string }[];
  records: Record<string, unknown[]>; // customers, enquiries, quotes, deals …
  salesUsers?: { id: string; name: string; role: "Sales Executive" | "Sales Manager" | "F&I Manager"; email: string; evolveRep?: string }[];
  settings: Record<string, unknown>; // module settings / lists by key
}

export interface NewPurchaseOrder {
  supplier: string;
  supplierAccount?: string;
  branch?: string;
  expected?: string;
  requestedBy: string;
  notes?: string;
  status: "Draft" | "Approval";
  lines: { make?: string; series?: string; modelCode: string; model: string; modelYear?: number; colour: string; spec?: string; qty: number; unitCost: number }[];
}

export interface ReceiveVehicleInput {
  poNo?: string;
  lineKey?: string;
  supplier?: string;
  supplierInvoice?: string;
  /** Fuel level at arrival, whole % 0–100 (B02; required by a server with VS_RECEIVING_RULES_ENABLED, ignored otherwise). */
  fuelLevel?: number;
  vehicle: {
    vin: string;
    engineNo: string;
    make: string;
    model: string;
    modelCode: string;
    year: number;
    colour: string;
    branch: string;
    type: "New" | "Used" | "Demo";
    retail: number;
    cost: number;
    odometer: number;
    registration?: string;
  };
}

export interface ReceiveVehicleResult {
  vehicle: StockVehicle;
  receipt: Record<string, unknown>;
  purchaseOrder?: PurchaseOrder;
}

export type StockPatch = Partial<Pick<StockVehicle, "status" | "current" | "retail" | "odometer">> & {
  reservedFor?: string | null;
  registration?: string | null;
  /** The status this change started from; the server refuses it if the vehicle has moved on since. */
  fromStatus?: StockVehicle["status"];
};

const BASE = "/vehicle-sales";

export const getVehicleSalesData = async (): Promise<ApiResponse<VehicleSalesServerData>> => (await api.get(`${BASE}/data`)).data;

export const createPurchaseOrder = async (po: NewPurchaseOrder): Promise<ApiResponse<PurchaseOrder>> =>
  (await api.post(`${BASE}/purchase-orders`, po)).data;
export const submitPurchaseOrder = async (poNo: string): Promise<ApiResponse<PurchaseOrder>> =>
  (await api.post(`${BASE}/purchase-orders/${encodeURIComponent(poNo)}/submit`)).data;
/** Supplier delay: record a revised ETA (the original stays on the PO). */
export const revisePoEta = async (poNo: string, revisedEta: string, reason: string): Promise<ApiResponse<PurchaseOrder>> =>
  (await api.post(`${BASE}/purchase-orders/${encodeURIComponent(poNo)}/eta`, { revisedEta, reason })).data;

export const decidePurchaseOrder = async (poNo: string, action: "Approved" | "Rejected", reason?: string): Promise<ApiResponse<PurchaseOrder>> =>
  (await api.post(`${BASE}/purchase-orders/${encodeURIComponent(poNo)}/decision`, { action, reason })).data;
export const savePoUnit = async (unitKey: string, body: { manual?: boolean; evolveStockNo?: string | null }): Promise<ApiResponse<unknown>> =>
  (await api.put(`${BASE}/po-units/${encodeURIComponent(unitKey)}`, body)).data;

export const receiveVehicle = async (input: ReceiveVehicleInput): Promise<ApiResponse<ReceiveVehicleResult>> =>
  (await api.post(`${BASE}/stock/receive`, input)).data;
export const patchStockVehicle = async (stockNo: string, patch: StockPatch): Promise<ApiResponse<StockVehicle>> =>
  (await api.patch(`${BASE}/stock/${encodeURIComponent(stockNo)}`, patch)).data;
export const saveReceipt = async (stockNo: string, data: Record<string, unknown>): Promise<ApiResponse<unknown>> =>
  (await api.put(`${BASE}/receipts/${encodeURIComponent(stockNo)}`, { data })).data;

/** Add Enquiry › + Add New: creates the customer in the TrueGear customer master
 *  (linked to the company) and starts the Evolve push, like Create Appointment.
 *  An existing TrueGear customer with the same phone / email is reused. */
export const createSalesCustomer = async (body: {
  type: "Individual" | "Company";
  firstName?: string; lastName?: string; companyName?: string; regNo?: string;
  phone?: string; email?: string; companyId?: string;
}): Promise<ApiResponse<{ truegearCustomerId: string; reused: boolean; custSequenceId?: string; crmReferenceNo?: string }>> =>
  (await api.post(`${BASE}/customers`, body)).data;

/** An arrival photo stored on the server; `url` is a short-lived signed link. */
export interface ReceiptPhoto {
  path: string;
  url: string | null;
  capturedAt: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  address: string | null;
  uploadedAt: string;
}

/** Saves one live-camera (geo-stamped) photo into a receipt slot, replacing any earlier one. */
export const uploadReceiptPhoto = async (
  stockNo: string,
  slot: string,
  file: File,
  meta: { capturedAt: string; gpsLat: number | null; gpsLng: number | null; gpsAccuracyM: number | null; addressText: string | null },
): Promise<ApiResponse<{ stockNo: string; slot: string; photo: ReceiptPhoto }>> => {
  const form = new FormData();
  form.append("capturedAt", meta.capturedAt);
  if (meta.gpsLat != null) form.append("gpsLat", String(meta.gpsLat));
  if (meta.gpsLng != null) form.append("gpsLng", String(meta.gpsLng));
  if (meta.gpsAccuracyM != null) form.append("gpsAccuracyM", String(meta.gpsAccuracyM));
  if (meta.addressText) form.append("addressText", meta.addressText);
  form.append("image", file);
  return (await api.post(`${BASE}/receipts/${encodeURIComponent(stockNo)}/photos/${encodeURIComponent(slot)}`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  })).data;
};

// Phase 3 — generic records and settings.
export const saveRecord = async (collection: string, key: string, data: object): Promise<ApiResponse<unknown>> =>
  (await api.put(`${BASE}/records/${collection}/${encodeURIComponent(key)}`, { data })).data;
export const deleteRecord = async (collection: string, key: string): Promise<ApiResponse<unknown>> =>
  (await api.delete(`${BASE}/records/${collection}/${encodeURIComponent(key)}`)).data;
export const saveSetting = async (key: string, value: unknown): Promise<ApiResponse<unknown>> =>
  (await api.put(`${BASE}/settings/${encodeURIComponent(key)}`, { value })).data;
export const allocateNumbers = async (prefix: string, count = 1): Promise<ApiResponse<{ numbers: string[] }>> =>
  (await api.post(`${BASE}/numbers/${prefix}`, { count })).data;

// Phase 0 — the server reads the deal from Evolve (09) and records Evolve's
// invoice; TrueGear never creates invoice numbers.
export const recordEvolveInvoice = async (dealId: string, override?: { invoiceNo: string; invoiceDate: string; reason: string }): Promise<ApiResponse<{ dealId: string; invoiceNo: string; invoiceDate: string; evolveDealNo: string; verification?: "verified" | "unverified" }>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/evolve-invoice`, ...(override ? [{ override }] : []))).data;
/** B09 (VITE_VS_INVOICE_CHECK): re-run the Evolve comparison for an invoice recorded as "unverified" (managers). */
export const verifyEvolveInvoice = async (dealId: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/evolve-invoice/verify`, {})).data;

// RN-1 — bank decisions and delivery are recorded only by these endpoints
// (the generic record save refuses them).
export type FinanceOutcome = "Approved" | "Declined" | "Approved on changed terms";
export const recordFinanceOutcome = async (
  dealId: string,
  // details: doc 25 B3, optional (sent only when VITE_VS_ELT_FORMS=true).
  body: { outcome: FinanceOutcome; reason?: string; changedTerms?: string; bankReference?: string; details?: FinanceDetailsInput },
): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/finance/outcome`, body)).data;
/** Doc 25 B3: tick / untick one bank condition of the current outcome (who and when are recorded by the server). */
export const tickFinanceCondition = async (
  dealId: string,
  body: { outcomeId: string; conditionId: string; done: boolean },
): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/finance/conditions`, body)).data;
/**
 * The customer's answer to changed bank terms, with how it was given (evidence).
 * `outcomeId` and `changedTerms` are the bank outcome and terms shown on the
 * screen; the server refuses the answer if they are no longer the current ones.
 */
export const recordFinanceCustomerResponse = async (
  dealId: string,
  body: { decision: "Accepted" | "Rejected"; evidence: string; outcomeId: string; changedTerms: string },
): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/finance/customer-response`, body)).data;
/** Body building return check: all items pass → job Completed; any fail → Rework (server-recorded). */
export const recordBodyReturnCheck = async (jobId: string, body: { items: Record<string, "pass" | "fail">; notes?: string }): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/body-jobs/${encodeURIComponent(jobId)}/return-check`, body)).data;
/** Gate-out: redeems the gate pass and marks the deal Delivered (server checks the conditions). */
export const redeemGatePass = async (dealId: string, gateOfficer: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/gate-pass/redeem`, { gateOfficer })).data;

/** B08 (VITE_VS_GATE_PASS_RULES): the server issues the gate pass when every condition holds (refusal lists the reasons). */
export const issueGatePass = async (dealId: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/gate-pass/issue`, {})).data;
/** B08: a manager (Sales Order approve) voids an issued, unredeemed pass with a reason. */
export const voidGatePass = async (dealId: string, reason: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/gate-pass/void`, { reason })).data;
/** B08: one handover step, in BRD order (who / when stamped by the server). */
export type HandoverStepBody =
  | { action: "answer"; itemId: string; value: "Yes" | "No" }
  | { action: "observations"; text: string; acknowledged: true }
  | { action: "signature"; recipientName: string; documentId?: string }
  | { action: "photo"; documentId?: string }
  | { action: "complete" };
export const recordHandoverStep = async (dealId: string, body: HandoverStepBody): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/handover/checklist`, body)).data;
/** B08a / B10: a Payment approver (never the recorder) confirms a payment as entered in Evolve, with the optional Evolve receipt reference. */
export const confirmPayment = async (dealId: string, paymentId: string, evolveReceiptRef?: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/payments/${encodeURIComponent(paymentId)}/confirm`, evolveReceiptRef ? { evolveReceiptRef } : {})).data;
/** B10a (same flags as confirm): undo a confirmation with a reason — Payment approve, not the recorder. */
export const unconfirmPayment = async (dealId: string, paymentId: string, reason: string): Promise<ApiResponse<{ warning?: string | null; financeFollowUp?: unknown }>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/payments/${encodeURIComponent(paymentId)}/unconfirm`, { reason })).data;
/** B11a (VITE_VS_OTP_REQUIRED): offer to purchase — issue (content from the server only), signed (confirmed, not stored), cancel (managers). */
export const issueOtp = async (dealId: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/otp`, {})).data;
export const confirmOtpSigned = async (dealId: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/otp/signed`, {})).data;
export const cancelOtp = async (dealId: string, reason: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/otp/cancel`, { reason })).data;
/** B06 Part 1 (same flags as undo): close the Finance follow-up with a resolution note — Payment approve. */
export const closeFinanceFollowUp = async (dealId: string, note: string): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/finance-follow-up/close`, { note })).data;
/** B06 (VITE_VS_QC_ENFORCED): arrival QC on the server; photos and signature are confirmations only (no files). */
export const recordQc = async (stockNo: string, body: object): Promise<ApiResponse<{ result: "Pass" | "Conditional" | "Fail"; status: string }>> =>
  (await api.post(`${BASE}/stock/${encodeURIComponent(stockNo)}/qc`, body)).data;
/** B06a: with QC enforcement OFF, the one way out of "Awaiting QC" — to In Stock with a reason (Stock / Goods Receipt edit). */
export const moveAwaitingQcToStock = async (stockNo: string, reason: string): Promise<ApiResponse<StockVehicle>> =>
  (await api.patch(`${BASE}/stock/${encodeURIComponent(stockNo)}`, { status: "In Stock", fromStatus: "Awaiting QC", reason })).data;
/** B06 (VITE_VS_QC_ENFORCED): manager release of a held unit, with a reason (Goods Receipt / Stock approve; never the failing inspector). */
export const releaseHold = async (stockNo: string, reason: string): Promise<ApiResponse<{ status: string }>> =>
  (await api.post(`${BASE}/stock/${encodeURIComponent(stockNo)}/release-hold`, { reason })).data;
/** B05a (VITE_VS_QUOTE_DEAL_RULES): a fleet sale — every deal in one request; nothing is saved if a line is refused. */
export const createFleetSale = async (deals: object[], oemAccountId?: string): Promise<ApiResponse<{ keys: string[] }>> =>
  (await api.post(`${BASE}/deals/fleet-sale`, oemAccountId ? { deals, oemAccountId } : { deals })).data;

// B14b (VITE_VS_EVOLVE_SO_SERVER): fleet OEM account (manager), Evolve customer link, TrueGear link change.
export const setFleetOemAccount = async (fleetSaleId: string, oemAccountId: string): Promise<ApiResponse<{ fleetSaleId: string }>> =>
  (await api.post(`${BASE}/fleet-sales/${encodeURIComponent(fleetSaleId)}/oem-account`, { oemAccountId })).data;
export const linkEvolveCustomer = async (customerKey: string, custSequenceId: string): Promise<ApiResponse<{ custSequenceId: string }>> =>
  (await api.post(`${BASE}/customers/${encodeURIComponent(customerKey)}/evolve-link`, { custSequenceId })).data;
export const changeTrueGearLink = async (customerKey: string, truegearCustomerId: string, reason: string): Promise<ApiResponse<{ truegearCustomerId: string }>> =>
  (await api.post(`${BASE}/customers/${encodeURIComponent(customerKey)}/truegear-link`, { truegearCustomerId, reason })).data;

// B13 (VITE_VS_EVOLVE_STOCK_PULL): pull Evolve's stocked vehicles now (Goods Receipt approve) and the exceptions.
export const pullEvolveStock = async (): Promise<ApiResponse<{ run: import("../screens/vehicle-sales/data/evolveStock").PullRun }>> =>
  (await api.post(`${BASE}/evolve-stock/pull`, {})).data;
export const getEvolveStockStatus = async (): Promise<ApiResponse<import("../screens/vehicle-sales/data/evolveStock").EvolveStockStatus>> =>
  (await api.get(`${BASE}/evolve-stock/exceptions`)).data;
// B13a: a Goods Receipt approver accepts Evolve's new stock number in a conflict (the server reads Evolve first).
export const acceptEvolveStockNumber = async (stockNo: string, reason: string): Promise<ApiResponse<{ stockNo: string }>> =>
  (await api.post(`${BASE}/evolve-stock/${encodeURIComponent(stockNo)}/accept-evolve-number`, { reason })).data;

/** A photo, signature or PDF stored on the server (kept inside the owning record). */
export interface StoredFile {
  path: string;
  name: string;
  contentType: string;
  size: number;
  label?: string;
  uploadedAt: string;
  uploadedBy: string;
  capturedAt?: string;
  /** Short-lived link at upload time; screens re-fetch it with getSalesFileUrl. */
  url?: string | null;
  /** Batch 1.3: set when the file is in the private document store (path is then empty). */
  documentId?: string;
  docType?: string;
}

// Batch 1.3 — private document store. Every action is authorised on the
// server through the owning record; downloads use short-lived links that are
// issued (and audited) only after that check.
export type DocOwnerType = "receipt" | "test-drive" | "quote" | "deal" | "handover" | "customer";

export interface DocumentView {
  id: string; ownerType: DocOwnerType; ownerKey: string; docType: string; label: string | null; contentType: string;
  sizeBytes: number; sensitivity: string; version: number; isCurrent: boolean; supersedesId: string | null;
  capturedAt: string | null; uploadedBy: string | null; uploadedByName: string; uploadedAt: string;
}

export const getDocumentsStatus = async (): Promise<ApiResponse<{ enabled: boolean; kycEnabled: boolean }>> =>
  (await api.get(`${BASE}/documents/status`)).data;

export const uploadDocument = async (
  file: File, owner: { type: DocOwnerType; key: string }, docType: string,
  meta: { label?: string; capturedAt?: string; replacesId?: string } = {},
): Promise<ApiResponse<DocumentView>> => {
  const form = new FormData();
  form.append("ownerType", owner.type);
  form.append("ownerKey", owner.key);
  form.append("docType", docType);
  if (meta.label) form.append("label", meta.label);
  if (meta.capturedAt) form.append("capturedAt", meta.capturedAt);
  if (meta.replacesId) form.append("replacesId", meta.replacesId);
  form.append("file", file);
  return (await api.post(`${BASE}/documents`, form, { headers: { "Content-Type": "multipart/form-data" } })).data;
};

export const listDocuments = async (owner: { type: DocOwnerType; key: string }): Promise<ApiResponse<DocumentView[]>> =>
  (await api.get(`${BASE}/documents`, { params: { ownerType: owner.type, ownerKey: owner.key } })).data;

export const getDocumentDownloadUrl = async (id: string): Promise<ApiResponse<{ url: string; expiresAt: string; fileName: string }>> =>
  (await api.post(`${BASE}/documents/${encodeURIComponent(id)}/download`)).data;

export const deleteDocument = async (id: string, reason: string): Promise<ApiResponse<{ id: string }>> =>
  (await api.delete(`${BASE}/documents/${encodeURIComponent(id)}`, { data: { reason } })).data;

export type FileOwnerType = "receipt" | "defect" | "claim" | "test-drive" | "handover" | "quote" | "deal" | "customer";

/** Uploads one PDF / JPG / PNG / WEBP file (images are compressed on the server). */
export const uploadSalesFile = async (
  file: File, owner: { type: FileOwnerType; key: string }, meta: { label?: string; capturedAt?: string } = {},
): Promise<ApiResponse<StoredFile>> => {
  const form = new FormData();
  form.append("ownerType", owner.type);
  form.append("ownerKey", owner.key);
  if (meta.label) form.append("label", meta.label);
  if (meta.capturedAt) form.append("capturedAt", meta.capturedAt);
  form.append("file", file);
  return (await api.post(`${BASE}/files`, form, { headers: { "Content-Type": "multipart/form-data" } })).data;
};

// Batch 1.2 — sale cancellation on the server: one transaction per step, an
// approval record and an audit trail; the requester cannot approve it.
export const requestSaleCancellation = async (dealId: string, body: { mode: "refund" | "forfeit"; reason: string; notes: string }): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/cancellation`, body)).data;
export const decideSaleCancellation = async (dealId: string, body: { decision: "Approved" | "Rejected"; note?: string; refundAmount?: number }): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/deals/${encodeURIComponent(dealId)}/cancellation/decision`, body)).data;

export const getSalesFileUrl = async (path: string): Promise<ApiResponse<{ path: string; url: string | null }>> =>
  (await api.get(`${BASE}/files/url`, { params: { path } })).data;

// ── B04: legacy-deal finance-requirement review (only when VITE_VS_LEGACY_REVIEW=true) ──
export interface LegacyQueueItem {
  dealId: string; status: string; financeStatus: string; invoiced: boolean; evolveDealNo: string | null; stockNo: string | null;
  unitStatus: string | null; gatePass: "none" | "issued" | "redeemed"; fleet: boolean; enquiryId: string | null;
  enquiryPaymentMethod: { value: string | null; note: string };
  reviewState: string; classification: string | null; proposalId: string | null; proposedBy: string | null; investigationDue: string | null;
  priority: number; priorityLabel: string; conflicts: { code: string; label: string }[]; createdAt: string; ageDays: number; readOnly: boolean;
}
export interface LegacyQueue {
  deals: LegacyQueueItem[]; closed: LegacyQueueItem[];
  rules: { evolveSnapshotStrong: boolean; externalRefsStrongForNotRequired: boolean; documentsOn: boolean };
}
export interface LegacyBacklog {
  total: number; byState: Record<string, number>; byPriority: Record<string, number>; overdueInvestigations: number;
  deals: { dealId: string; status: string; reviewState: string; priority: number; priorityLabel: string; ageDays: number; investigationDue: string | null; overdue: boolean; conflicts: string[] }[];
}
const legacy = (dealId: string, step: string) => `${BASE}/deals/${encodeURIComponent(dealId)}/legacy-review/${step}`;
export const getLegacyQueue = async (): Promise<ApiResponse<LegacyQueue>> => (await api.get(`${BASE}/legacy-review/deals`)).data;
export const getLegacyBacklog = async (): Promise<ApiResponse<LegacyBacklog>> => (await api.get(`${BASE}/legacy-review/backlog`)).data;
export const takeLegacyEvolveSnapshot = async (dealId: string): Promise<ApiResponse<unknown>> => (await api.post(legacy(dealId, "evolve-snapshot"), {})).data;
export const proposeLegacyClassification = async (dealId: string, body: Record<string, unknown>): Promise<ApiResponse<unknown>> => (await api.post(legacy(dealId, "proposal"), body)).data;
export const decideLegacyClassification = async (dealId: string, body: { proposalId: string; decision: "Approved" | "Rejected"; note?: string }): Promise<ApiResponse<unknown>> =>
  (await api.post(legacy(dealId, "decision"), body)).data;
export const correctLegacyClassification = async (dealId: string, body: Record<string, unknown>): Promise<ApiResponse<unknown>> => (await api.post(legacy(dealId, "correction"), body)).data;

// ── B02b (doc 35) ──
/** B02b: edit a PO — Draft: header and lines; after submit: notes, and the branch until the first receipt. */
export const updatePurchaseOrder = async (poNo: string, body: Record<string, unknown>): Promise<ApiResponse<PurchaseOrder>> =>
  (await api.put(`${BASE}/purchase-orders/${encodeURIComponent(poNo)}`, body)).data;
/** B02b: short-close the units a supplier will not deliver (PO › approve). */
export const shortClosePurchaseOrder = async (poNo: string, body: { reason: string; lines: { lineId: string; closeQty: number }[] }): Promise<ApiResponse<PurchaseOrder>> =>
  (await api.post(`${BASE}/purchase-orders/${encodeURIComponent(poNo)}/short-close`, body)).data;
export const requestStockIdentityCorrection = async (stockNo: string, body: { field: "vin" | "engineNo"; value: string; reason: string; evidence: string }): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/stock/${encodeURIComponent(stockNo)}/identity-correction`, body)).data;
export const decideStockIdentityCorrection = async (stockNo: string, body: { requestId: string; decision: "Approved" | "Rejected"; note?: string }): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/stock/${encodeURIComponent(stockNo)}/identity-correction/decision`, body)).data;
export const requestWonCorrection = async (key: string, body: Record<string, unknown>): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/enquiries/${encodeURIComponent(key)}/won-correction`, body)).data;
export const decideWonCorrection = async (key: string, body: { requestId: string; decision: "Approved" | "Rejected"; note?: string }): Promise<ApiResponse<unknown>> =>
  (await api.post(`${BASE}/enquiries/${encodeURIComponent(key)}/won-correction/decision`, body)).data;
