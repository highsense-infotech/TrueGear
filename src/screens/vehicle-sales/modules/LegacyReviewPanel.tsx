// Legacy finance-requirement review panel (doc 34, B04): on Sale Details and on the
// Legacy Finance Review screen. Only when VITE_VS_LEGACY_REVIEW is on (pairs with
// the server's VS_LEGACY_REVIEW_ENABLED).
//
// Deals created before the finance-requirement rule (RN-1 F-1) have no stored
// "finance required" and stay blocked at invoice and gate-out until a second
// person approves a classification proposed with evidence. The server reads
// Evolve 09 as evidence, checks every rule and keeps the history; this screen
// never classifies a deal or pre-fills a classification.

import { useState } from "react";
import toast from "react-hot-toast";
import { CloudDownload, History, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  Card, Field, FormGrid, KeyValueGrid, Notice, PrimaryButton, RadioCards, SecondaryButton, SelectInput, SmallButton, TextArea, TextInput, Timeline,
} from "../components/ui";
import { SALES_USERS } from "../data/mock";
import { salesStore, type Deal } from "../data/store";
import {
  ACTION_LABEL, CLASSIFICATION_LABEL, EVIDENCE_OPTIONS, INDICATOR_OPTIONS, STATE_LABEL, correctionBlock, decideBlock, emptyExternal,
  emptyProposal, errorOf, isExcluded, isLegacyDeal, legacyAllows, proposalBody, proposalErrors, reviewOf, snapshotsOf,
  type Classification, type LegacyRights, type ProposalForm,
} from "../data/legacyReview";
import {
  correctLegacyClassification, decideLegacyClassification, proposeLegacyClassification, takeLegacyEvolveSnapshot,
} from "../../../api/vehicleSales.api";
import { useLegacyRights } from "./useLegacyRights";

const today = () => new Date().toISOString().slice(0, 10);
const when = (iso: unknown) => (typeof iso === "string" ? iso.slice(0, 16).replace("T", " ") : "");

// ── Review panel (also on Sale Details) ──────────────────────────────────────

export function LegacyReviewPanel({ deal, onChanged }: { deal: Deal; onChanged?: () => void }) {
  const { rights, me } = useLegacyRights();
  const allows = legacyAllows(rights);
  const review = reviewOf(deal);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"" | "propose" | "correct">("");
  const [rejectNote, setRejectNote] = useState("");
  const snapshots = snapshotsOf(review);
  const legacy = isLegacyDeal(deal);
  const excluded = isExcluded(deal);
  const canPropose = legacy && !excluded && allows.propose && review.state !== "proposed" && review.state !== "approved";

  const run = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      toast.success(what);
      setMode("");
      setRejectNote("");
      await salesStore.hydrate();
      onChanged?.();
    } catch (err) {
      toast.error(errorOf(err, `${what} failed`));
    } finally {
      setBusy(false);
    }
  };

  const decideBlocked = decideBlock(review, me, rights);
  const correctionBlocked = correctionBlock(review, me, rights, deal.status);
  const valueLabel = deal.financeRequired === true ? "Finance required" : deal.financeRequired === false ? "Finance not required" : "Not recorded — blocked";

  return (
    <Card title="Finance requirement review (legacy deal)" icon={ShieldCheck}
      actions={allows.snapshot && legacy && !excluded && deal.evolveDealNo
        ? <SmallButton icon={CloudDownload} disabled={busy} onClick={() => run("Evolve 09 read recorded", () => takeLegacyEvolveSnapshot(deal.id))}>Read Evolve 09</SmallButton>
        : undefined}>
      <KeyValueGrid cols={3} items={[
        { label: "Finance required", value: valueLabel },
        { label: "Review", value: STATE_LABEL[review.state ?? "unreviewed"] },
        { label: "Source", value: deal.financeRequirementSource ?? "—" },
        { label: "Deal status", value: deal.status },
        { label: "Finance status (legacy — not evidence)", value: deal.financeStatus ?? "Not started" },
        { label: "Evolve deal", value: deal.evolveDealNo ?? "—" },
      ]} />
      {excluded && legacy && <Notice tone="info" className="mt-4">{deal.status} deals are not reviewed — shown for information only.</Notice>}
      {review.followUp?.open && <Notice tone="warning" className="mt-4" title="Finance follow-up">{review.followUp.reason}</Notice>}

      {snapshots.length > 0 && (
        <div className="mt-4 text-[12px] text-[#555]">
          <p className="font-medium text-[#333] mb-1">Evolve 09 reads (server-read, supporting evidence until Evolve confirms the codes)</p>
          {snapshots.map((s) => <p key={s.id}>{when(s.at)} · deal {s.dealNo} · type “{s.dealType || "—"}” · finance house “{s.financeHouse || "—"}” · by {s.by}</p>)}
        </div>
      )}

      {review.state === "proposed" && review.current && (
        <div className="mt-4 border border-amber-200 bg-amber-50 rounded-lg p-4">
          <p className="text-[13px] font-medium">Proposed: {CLASSIFICATION_LABEL[review.current.classification]} — by {review.current.proposedByName}</p>
          <p className="text-[12px] text-[#555] mt-1">{review.current.reason}</p>
          <p className="text-[12px] text-[#555] mt-1">{review.current.evidence.length} evidence item(s): {review.current.evidence.map((e) => String(e.type ?? e.kind)).join(", ") || "none"}</p>
          {decideBlocked
            ? <p className="text-[12px] text-[#777] mt-2">{decideBlocked}</p>
            : (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <PrimaryButton disabled={busy} onClick={() => run("Proposal approved", () => decideLegacyClassification(deal.id, { proposalId: review.current!.id, decision: "Approved" }))}>Approve</PrimaryButton>
                <TextInput aria-label="Reason for rejecting" placeholder="Reason for rejecting" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} className="max-w-xs" />
                <SecondaryButton disabled={busy || rejectNote.trim().length < 3} onClick={() => run("Proposal rejected", () => decideLegacyClassification(deal.id, { proposalId: review.current!.id, decision: "Rejected", note: rejectNote.trim() }))}>Reject</SecondaryButton>
              </div>
            )}
        </div>
      )}

      {review.correction?.state === "pending" && (
        <div className="mt-4 border border-violet-200 bg-violet-50 rounded-lg p-4">
          <p className="text-[13px] font-medium">Correction requested: to {CLASSIFICATION_LABEL[review.correction.classification]} — {review.correction.approvals.length} of 2 approvals</p>
          <p className="text-[12px] text-[#555] mt-1">{String(review.correction.reason ?? "")}</p>
          {correctionBlocked
            ? <p className="text-[12px] text-[#777] mt-2">{correctionBlocked}</p>
            : (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <PrimaryButton disabled={busy} onClick={() => run("Correction approved", () => correctLegacyClassification(deal.id, { action: "approve", correctionId: review.correction!.id }))}>Approve correction</PrimaryButton>
                <TextInput aria-label="Reason for rejecting the correction" placeholder="Reason for rejecting" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} className="max-w-xs" />
                <SecondaryButton disabled={busy || rejectNote.trim().length < 3} onClick={() => run("Correction rejected", () => correctLegacyClassification(deal.id, { action: "reject", correctionId: review.correction!.id, note: rejectNote.trim() }))}>Reject</SecondaryButton>
              </div>
            )}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        {canPropose && mode !== "propose" && <SecondaryButton icon={Plus} onClick={() => setMode("propose")}>Propose a classification</SecondaryButton>}
        {review.state === "approved" && allows.correctionRequest && review.correction?.state !== "pending" && deal.status !== "Cancelled" && mode !== "correct" && (
          <SecondaryButton onClick={() => setMode("correct")}>Request a correction</SecondaryButton>
        )}
      </div>
      {mode && (
        <ProposalEditor
          correction={mode === "correct"} rights={rights} snapshots={snapshots} busy={busy} onCancel={() => setMode("")}
          onSubmit={(f) => mode === "correct"
            ? run("Correction requested", () => correctLegacyClassification(deal.id, { action: "request", classification: f.classification, reason: f.reason.trim(), evidence: proposalBody(f).evidence }))
            : run("Proposal recorded", () => proposeLegacyClassification(deal.id, proposalBody(f)))}
        />
      )}

      {review.history.length > 0 && (
        <div className="mt-5">
          <p className="text-[13px] font-medium text-[#333] mb-2">History (kept by the server; cannot be edited)</p>
          <Timeline items={[...review.history].reverse().map((h) => ({
            id: h.id, icon: History, title: ACTION_LABEL[h.action] ?? h.action,
            meta: `${when(h.at)} · ${h.actorName}`,
            body: [h.classification ? CLASSIFICATION_LABEL[h.classification as Classification] : "", typeof h.reason === "string" ? h.reason : "", typeof h.note === "string" ? h.note : ""].filter(Boolean).join(" — ") || undefined,
          }))} />
        </div>
      )}
    </Card>
  );
}

// ── Proposal / correction form ───────────────────────────────────────────────

function ProposalEditor({ correction, rights, snapshots, busy, onCancel, onSubmit }: {
  correction: boolean; rights: LegacyRights; snapshots: { id: string; at: string; dealType?: string; financeHouse?: string }[];
  busy: boolean; onCancel: () => void; onSubmit: (f: ProposalForm) => void;
}) {
  const allows = legacyAllows(rights);
  const [f, setF] = useState<ProposalForm>(emptyProposal);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof ProposalForm>(k: K, v: ProposalForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const setExt = (i: number, k: string, v: string) => setF((x) => ({ ...x, externals: x.externals.map((e, j) => (j === i ? { ...e, [k]: v } : e)) }));
  const options: { value: Classification; label: string; description?: string }[] = [
    { value: "required", label: "Finance required", description: "Strong item or a manager's documented judgement" },
    ...(allows.proposeNotRequired ? [{ value: "not_required" as const, label: "Finance not required", description: "At least one strong item — indicators are not evidence" }] : []),
    ...(correction ? [] : [{ value: "investigation" as const, label: "Insufficient / conflicting — investigate", description: "Owner, due date and open questions" }]),
  ];
  const submit = () => {
    const e = proposalErrors(f, rights, today(), { correction });
    setErrors(e);
    if (Object.keys(e).length) { toast.error("Fix the highlighted fields first"); return; }
    onSubmit(f);
  };

  return (
    <div className="mt-4 border border-[#e5e7eb] rounded-lg p-4 space-y-4">
      <p className="text-[13px] font-medium">{correction ? "Request a correction (two approvers needed)" : "Propose a classification (another approver decides)"}</p>
      <Field label="Classification" required error={errors.classification}>
        <RadioCards name="lfr-class" value={f.classification as Classification} onChange={(v) => set("classification", v)} options={options} />
      </Field>
      <Field label="Reason" required error={errors.reason} htmlFor="lfr-reason">
        <TextArea id="lfr-reason" rows={2} value={f.reason} onChange={(e) => set("reason", e.target.value)} />
      </Field>

      <div>
        <p className="text-[13px] font-medium text-[#333]">Evidence — external references</p>
        <p className="text-[12px] text-[#777]">The document stays in the dealership's file / DMS; record where it is and who checked it. No files or personal data are copied here.</p>
        {errors.evidence && <p className="text-[12px] text-red-600 mt-1">{errors.evidence}</p>}
        {f.externals.map((x, i) => (
          <div key={i} className="mt-3 border border-[#f0f0f0] rounded-md p-3">
            <FormGrid cols={3}>
              <Field label="Document type" required error={errors[`ext.${i}.type`]}><SelectInput value={x.type} onChange={(e) => setExt(i, "type", e.target.value)} placeholder="Choose" options={EVIDENCE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} /></Field>
              <Field label="System / location" required error={errors[`ext.${i}.system`]}><TextInput value={x.system} onChange={(e) => setExt(i, "system", e.target.value)} /></Field>
              <Field label="Document number" required error={errors[`ext.${i}.reference`]}><TextInput value={x.reference} onChange={(e) => setExt(i, "reference", e.target.value)} /></Field>
              <Field label="Document date" required error={errors[`ext.${i}.documentDate`]}><TextInput type="date" value={x.documentDate} onChange={(e) => setExt(i, "documentDate", e.target.value)} /></Field>
              <Field label="Checked by" required error={errors[`ext.${i}.checkedBy`]}><TextInput value={x.checkedBy} onChange={(e) => setExt(i, "checkedBy", e.target.value)} /></Field>
            </FormGrid>
            <SmallButton icon={Trash2} onClick={() => set("externals", f.externals.filter((_, j) => j !== i))}>Remove</SmallButton>
          </div>
        ))}
        <SmallButton icon={Plus} onClick={() => set("externals", [...f.externals, emptyExternal()])}>Add reference</SmallButton>
      </div>

      {snapshots.length > 0 && (
        <Field label="Cite an Evolve 09 read (supporting only until Evolve confirms the codes)">
          <div className="space-y-1">
            {snapshots.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-[12px]">
                <input type="checkbox" checked={f.snapshotIds.includes(s.id)} onChange={(e) => set("snapshotIds", e.target.checked ? [...f.snapshotIds, s.id] : f.snapshotIds.filter((x) => x !== s.id))} />
                {when(s.at)} · type “{s.dealType || "—"}” · finance house “{s.financeHouse || "—"}”
              </label>
            ))}
          </div>
        </Field>
      )}

      {allows.judgement && (f.classification === "required" || f.classification === "") && (
        <Field label="Manager's documented judgement (counts for “required” only)" error={errors.judgement} htmlFor="lfr-judgement">
          <TextArea id="lfr-judgement" rows={2} value={f.judgement} onChange={(e) => set("judgement", e.target.value)} />
        </Field>
      )}

      <div>
        <p className="text-[13px] font-medium text-[#333]">Context — not evidence</p>
        <p className="text-[12px] text-[#777]">Editable values that do not count as evidence. Noting them helps the approver; they never support a classification.</p>
        {f.indicators.map((x, i) => (
          <FormGrid key={i} cols={2}>
            <Field label="Indicator (not evidence)"><SelectInput value={x.type} onChange={(e) => set("indicators", f.indicators.map((y, j) => (j === i ? { ...y, type: e.target.value } : y)))} placeholder="Choose" options={INDICATOR_OPTIONS} /></Field>
            <Field label="Note"><TextInput value={x.note} onChange={(e) => set("indicators", f.indicators.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)))} /></Field>
          </FormGrid>
        ))}
        <SmallButton icon={Plus} onClick={() => set("indicators", [...f.indicators, { type: "", note: "" }])}>Add context</SmallButton>
      </div>

      {f.classification === "investigation" && (
        <FormGrid cols={3}>
          <Field label="Investigation owner" required error={errors.owner}><SelectInput value={f.owner} onChange={(e) => set("owner", e.target.value)} placeholder="Choose" options={SALES_USERS.map((u) => ({ value: u.id, label: u.name }))} /></Field>
          <Field label="Due date" required error={errors.dueDate}><TextInput type="date" min={today()} value={f.dueDate} onChange={(e) => set("dueDate", e.target.value)} /></Field>
          <Field label="Open questions" required error={errors.questions}><TextInput value={f.questions} onChange={(e) => set("questions", e.target.value)} /></Field>
        </FormGrid>
      )}

      <div className="flex gap-2">
        <PrimaryButton disabled={busy} onClick={submit}>{correction ? "Request correction" : "Submit proposal"}</PrimaryButton>
        <SecondaryButton disabled={busy} onClick={onCancel}>Cancel</SecondaryButton>
      </div>
    </div>
  );
}
