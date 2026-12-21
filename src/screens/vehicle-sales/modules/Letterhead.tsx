// Settings › Letterhead & Terms (doc 25, Phase A0; only when VITE_VS_ELT_FORMS
// is on). Company details, bank details, logos and the terms text per printed
// document — with room for per-make (FAW / Tata) terms. Saved as the Vehicle
// Sales settings settings.letterhead and settings.letterheadLogos
// (data/letterhead.ts); the print documents read them, nothing is hard-coded.

import { useState, type ChangeEvent } from "react";
import toast from "react-hot-toast";
import { Save, Plus, Trash2, Building2, Phone as PhoneIcon, Landmark, Image as ImageIcon, FileText, RotateCcw, Wand2 } from "lucide-react";
import {
  PageHeader, Card, Field, TextInput, SelectInput, TextArea, FormGrid, Notice, Tabs, SmallButton, PrimaryButton, SecondaryButton,
  Badge, Toggle, EmptyState, ConfirmDialog,
} from "../components/ui";
import { previewToast } from "../components/helpers";
import { LetterheadBlock } from "../components/LetterheadBlock";
import { useLetterhead } from "../data/letterheadSettings";
import { NOT_PREFILLED, planPrefill, type PrefillPlan } from "../data/letterheadPrefill";
import { useSalesAccess } from "../access";
import { ACTIONS } from "../../../constants/permissions";
import {
  DOC_TYPES, MAX_LOGOS, LOGO_MAX_BYTES, checkLogoFile, placeholderFields, placeholderLetterhead, validateLetterhead, termsFor,
  activeNotes, applyConfirmOption, markChecked, pruneNotes,
  type Address, type DocType, type Letterhead, type Logo, type LogoUse,
} from "../data/letterhead";

type Tab = "company" | "contact" | "bank" | "logos" | "terms";
const GENERAL = "__general";

export function LetterheadSettings() {
  const saved = useLetterhead();
  const [draft, setDraft] = useState<Letterhead>(saved.letterhead);
  const [logos, setLogos] = useState<Logo[]>(saved.logos);
  const [tab, setTab] = useState<Tab>("company");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [logoError, setLogoError] = useState("");
  const [doc, setDoc] = useState<DocType>("quote");
  const [termsMake, setTermsMake] = useState(GENERAL);
  const [newMake, setNewMake] = useState("");
  const [resetting, setResetting] = useState(false);
  const [prefill, setPrefill] = useState<PrefillPlan | null>(null);
  // Admin-only: Settings › Approve (Super Admin passes every check).
  const canPrefill = useSalesAccess().can("settings", ACTIONS.APPROVE);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.letterhead) || JSON.stringify(logos) !== JSON.stringify(saved.logos);
  const pending = placeholderFields(draft);
  const set = (patch: Partial<Letterhead>) => setDraft((d) => ({ ...d, ...patch }));
  const err = (k: string) => errors[k];
  const notes = activeNotes(draft);
  // Under a field that still needs confirming: where the value came from and how to resolve it.
  const hint = (path: string) => {
    const n = notes[path];
    if (!n) return null;
    return (
      <div className="mt-1.5 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-800">
        {n.kind === "single" ? (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span>From the {n.sources} sample only — check it, then mark it as checked (or type the correct value).</span>
            <SmallButton onClick={() => setDraft((d) => markChecked(d, path))}>Mark as checked</SmallButton>
          </div>
        ) : (
          <>
            <p className="mb-1">The samples disagree — pick one, or type the correct value:</p>
            <div className="flex gap-1.5 flex-wrap">
              {(n.options ?? []).map((o) => (
                <SmallButton key={o.label} onClick={() => setDraft((d) => applyConfirmOption(d, path, o))}>{o.label} <span className="text-[#999] ml-1">({o.sources})</span></SmallButton>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  const save = () => {
    const toSave = pruneNotes(draft); // notes whose value was changed no longer count
    const e = validateLetterhead(toSave);
    setErrors(e);
    if (Object.keys(e).length) {
      toast.error("Fix the highlighted fields first");
      return;
    }
    saved.saveLetterhead(toSave);
    setDraft(toSave);
    saved.saveLogos(logos);
    previewToast("Letterhead and terms saved");
  };

  const addressFields = (key: "streetAddress" | "postalAddress", title: string) => {
    const a = draft[key];
    const up = (patch: Partial<Address>) => set({ [key]: { ...a, ...patch } } as Partial<Letterhead>);
    return (
      <Card title={title}>
        <FormGrid>
          <Field label="Line 1" error={err(`${key}.line1`)} htmlFor={`${key}-1`}><TextInput id={`${key}-1`} value={a.line1} onChange={(e) => up({ line1: e.target.value })} />{hint(`${key}.line1`)}</Field>
          <Field label="Line 2" error={err(`${key}.line2`)} htmlFor={`${key}-2`}><TextInput id={`${key}-2`} value={a.line2} onChange={(e) => up({ line2: e.target.value })} />{hint(`${key}.line2`)}</Field>
          <Field label="Suburb" error={err(`${key}.suburb`)} htmlFor={`${key}-s`}><TextInput id={`${key}-s`} value={a.suburb} onChange={(e) => up({ suburb: e.target.value })} />{hint(`${key}.suburb`)}</Field>
          <Field label="City" error={err(`${key}.city`)} htmlFor={`${key}-c`}><TextInput id={`${key}-c`} value={a.city} onChange={(e) => up({ city: e.target.value })} />{hint(`${key}.city`)}</Field>
          <Field label="Postal code" error={err(`${key}.postalCode`)} htmlFor={`${key}-p`}><TextInput id={`${key}-p`} value={a.postalCode} onChange={(e) => up({ postalCode: e.target.value })} />{hint(`${key}.postalCode`)}</Field>
        </FormGrid>
      </Card>
    );
  };

  const onLogoFile = (use: LogoUse) => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = checkLogoFile(file, logos.length);
    if (problem) { setLogoError(problem); return; }
    setLogoError("");
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      setLogos((l) => [...l, { id: `logo-${Date.now().toString(36)}`, name: file.name.replace(/\.[^.]+$/, "").slice(0, 80), use, makes: [], dataUrl }]);
    };
    reader.onerror = () => setLogoError("The image could not be read");
    reader.readAsDataURL(file);
  };
  const updateLogo = (id: string, patch: Partial<Logo>) => setLogos((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const termsValue = termsMake === GENERAL ? draft.terms[doc].general : draft.terms[doc].byMake[termsMake] ?? "";
  const setTerms = (value: string) => {
    const t = draft.terms[doc];
    const next = termsMake === GENERAL ? { ...t, general: value } : { ...t, byMake: { ...t.byMake, [termsMake]: value } };
    set({ terms: { ...draft.terms, [doc]: next } });
  };
  const addMake = () => {
    const m = newMake.trim().slice(0, 40);
    if (!m || draft.makes.some((x) => x.toLowerCase() === m.toLowerCase())) return;
    set({ makes: [...draft.makes, m] });
    setNewMake("");
  };
  const removeMake = (m: string) => {
    set({ makes: draft.makes.filter((x) => x !== m) });
    if (termsMake === m) setTermsMake(GENERAL);
  };

  return (
    <>
      <PageHeader actions={<>
        {canPrefill && <SecondaryButton icon={Wand2} onClick={() => setPrefill(planPrefill(draft))}>Prefill from ELT sample formats</SecondaryButton>}
        <SecondaryButton icon={RotateCcw} onClick={() => setResetting(true)}>Reset to placeholders</SecondaryButton>
        <PrimaryButton icon={Save} onClick={save} disabled={!dirty}>Save</PrimaryButton>
      </>} />
      {!draft.confirmed && (
        <Notice tone="warning" className="mb-5" title="Placeholder values — not yet confirmed by ELT">
          The details below start as bracketed placeholders. Replace them with the details ELT confirms (doc 25a, question 1), then tick "Confirmed by ELT". Placeholders print highlighted.
        </Notice>
      )}
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { key: "company", label: "Company", icon: Building2 },
        { key: "contact", label: "Addresses & contact", icon: PhoneIcon },
        { key: "bank", label: "Bank & payments", icon: Landmark },
        { key: "logos", label: "Logos", icon: ImageIcon },
        { key: "terms", label: "Terms by document", icon: FileText },
      ]} />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <div className="xl:col-span-2 space-y-5">
          {tab === "company" && (
            <Card title="Company">
              <FormGrid>
                <Field label="Registered company name" required error={err("entityName")} htmlFor="lh-entity"><TextInput id="lh-entity" placeholder={notes.entityName ? "Pick an option below" : undefined} value={draft.entityName} onChange={(e) => set({ entityName: e.target.value })} error={!!err("entityName")} />{hint("entityName")}</Field>
                <Field label="Trading name (t/a)" error={err("tradingName")} htmlFor="lh-trading"><TextInput id="lh-trading" value={draft.tradingName} onChange={(e) => set({ tradingName: e.target.value })} />{hint("tradingName")}</Field>
                <Field label="Company registration no." error={err("registrationNo")} hint="YYYY/NNNNNN/NN" htmlFor="lh-reg"><TextInput id="lh-reg" value={draft.registrationNo} onChange={(e) => set({ registrationNo: e.target.value })} error={!!err("registrationNo")} />{hint("registrationNo")}</Field>
                <Field label="VAT no." error={err("vatNo")} hint="10 digits, starts with 4" htmlFor="lh-vat"><TextInput id="lh-vat" value={draft.vatNo} onChange={(e) => set({ vatNo: e.target.value })} error={!!err("vatNo")} />{hint("vatNo")}</Field>
                <Field label="FSP no." hint="Printed on the Offer to Purchase" error={err("fspNo")} htmlFor="lh-fsp"><TextInput id="lh-fsp" value={draft.fspNo} onChange={(e) => set({ fspNo: e.target.value })} />{hint("fspNo")}</Field>
              </FormGrid>
              <Field label="Directors line (letterhead footer)" className="mt-4" error={err("directorsLine")} hint="Optional. Printed at the foot of letterhead documents only when filled (doc 25a, question 16)." htmlFor="lh-directors">
                <TextInput id="lh-directors" value={draft.directorsLine} onChange={(e) => set({ directorsLine: e.target.value })} error={!!err("directorsLine")} />
              </Field>
              <Field label="Slogan (quotation information page)" className="mt-4" error={err("slogan")} hint="Optional. Printed down the side of page 2 of the quotation, e.g. “Your Transport Solution” as on ELT's sample." htmlFor="lh-slogan">
                <TextInput id="lh-slogan" value={draft.slogan} onChange={(e) => set({ slogan: e.target.value })} error={!!err("slogan")} />
              </Field>
              <div className="mt-4 flex items-center gap-2 text-[13px] text-[#444]">
                <Toggle label="Confirmed by ELT" checked={draft.confirmed} onChange={(v) => set({ confirmed: v })} /> Confirmed by ELT
              </div>
              {err("confirmed") && <p className="text-[11px] text-[#FE2B73] mt-1" role="alert">{err("confirmed")}</p>}
            </Card>
          )}

          {tab === "contact" && (
            <>
              {addressFields("streetAddress", "Street address")}
              {addressFields("postalAddress", "Postal address")}
              <Card title="Phone, fax and email" actions={<SmallButton icon={Plus} disabled={draft.phones.length >= 6} onClick={() => set({ phones: [...draft.phones, { label: "", number: "" }] })}>Add phone</SmallButton>}>
                <div className="space-y-3">
                  {draft.phones.map((p, i) => (
                    <div key={i} className="grid grid-cols-[minmax(0,140px)_1fr_auto] gap-2 items-start">
                      <TextInput aria-label={`Phone ${i + 1} label`} placeholder="Label, e.g. Tel" value={p.label} onChange={(e) => set({ phones: draft.phones.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                      <div>
                        <TextInput aria-label={`Phone ${i + 1} number`} value={p.number} error={!!err(`phones.${i}.number`)} onChange={(e) => set({ phones: draft.phones.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)) })} />
                        {err(`phones.${i}.number`) && <p className="text-[11px] text-[#FE2B73] mt-1" role="alert">{err(`phones.${i}.number`)}</p>}
                      </div>
                      <SmallButton variant="ghost" icon={Trash2} aria-label={`Remove phone ${i + 1}`} onClick={() => set({ phones: draft.phones.filter((_, j) => j !== i) })} />
                    </div>
                  ))}
                  <FormGrid cols={3}>
                    <Field label="Fax" error={err("fax")} htmlFor="lh-fax"><TextInput id="lh-fax" placeholder={notes.fax ? "Pick an option below" : undefined} value={draft.fax} onChange={(e) => set({ fax: e.target.value })} error={!!err("fax")} />{hint("fax")}</Field>
                    <Field label="Email" error={err("email")} htmlFor="lh-email"><TextInput id="lh-email" value={draft.email} onChange={(e) => set({ email: e.target.value })} error={!!err("email")} />{hint("email")}</Field>
                    <Field label="Website" error={err("website")} htmlFor="lh-web"><TextInput id="lh-web" value={draft.website} onChange={(e) => set({ website: e.target.value })} />{hint("website")}</Field>
                  </FormGrid>
                </div>
              </Card>
            </>
          )}

          {tab === "bank" && (
            <>
              <Card title="Bank details" subtitle="Printed on the proforma invoice.">
                <FormGrid>
                  <Field label="Account name" error={err("bank.accountName")} htmlFor="lh-accname"><TextInput id="lh-accname" value={draft.bank.accountName} onChange={(e) => set({ bank: { ...draft.bank, accountName: e.target.value } })} />{hint("bank.accountName")}</Field>
                  <Field label="Bank" error={err("bank.bankName")} htmlFor="lh-bank"><TextInput id="lh-bank" value={draft.bank.bankName} onChange={(e) => set({ bank: { ...draft.bank, bankName: e.target.value } })} />{hint("bank.bankName")}</Field>
                  <Field label="Branch" error={err("bank.branchName")} htmlFor="lh-branch"><TextInput id="lh-branch" value={draft.bank.branchName} onChange={(e) => set({ bank: { ...draft.bank, branchName: e.target.value } })} />{hint("bank.branchName")}</Field>
                  <Field label="Branch code" error={err("bank.branchCode")} hint="6 digits" htmlFor="lh-bcode"><TextInput id="lh-bcode" value={draft.bank.branchCode} onChange={(e) => set({ bank: { ...draft.bank, branchCode: e.target.value } })} error={!!err("bank.branchCode")} />{hint("bank.branchCode")}</Field>
                  <Field label="Account type" error={err("bank.accountType")} htmlFor="lh-acctype"><TextInput id="lh-acctype" value={draft.bank.accountType} onChange={(e) => set({ bank: { ...draft.bank, accountType: e.target.value } })} />{hint("bank.accountType")}</Field>
                  <Field label="Account no." error={err("bank.accountNumber")} htmlFor="lh-accno"><TextInput id="lh-accno" value={draft.bank.accountNumber} onChange={(e) => set({ bank: { ...draft.bank, accountNumber: e.target.value } })} error={!!err("bank.accountNumber")} />{hint("bank.accountNumber")}</Field>
                </FormGrid>
              </Card>
              <Card title="FAW maintenance quotation request" subtitle="Printed on FAW's Maintenance Contract Quotation Request form: 'Please e-mail … to'. Ask ELT for the current address (doc 25a, question 15).">
                <FormGrid>
                  <Field label="Send to (e-mail)" error={err("fawMaintenanceRequestEmail")} htmlFor="lh-fawmail"><TextInput id="lh-fawmail" type="email" value={draft.fawMaintenanceRequestEmail} onChange={(e) => set({ fawMaintenanceRequestEmail: e.target.value })} error={!!err("fawMaintenanceRequestEmail")} />{hint("fawMaintenanceRequestEmail")}</Field>
                </FormGrid>
              </Card>
              <Card title="Payment verification contact" subtitle="Named in the proforma's account-fraud warning: customers phone this person to confirm the banking details before paying (doc 25a, question 9).">
                <FormGrid>
                  <Field label="Contact name" error={err("paymentVerification.contactName")} htmlFor="lh-pvname"><TextInput id="lh-pvname" value={draft.paymentVerification.contactName} onChange={(e) => set({ paymentVerification: { ...draft.paymentVerification, contactName: e.target.value } })} />{hint("paymentVerification.contactName")}</Field>
                  <Field label="Phone" error={err("paymentVerification.phone")} htmlFor="lh-pvphone"><TextInput id="lh-pvphone" value={draft.paymentVerification.phone} onChange={(e) => set({ paymentVerification: { ...draft.paymentVerification, phone: e.target.value } })} error={!!err("paymentVerification.phone")} />{hint("paymentVerification.phone")}</Field>
                </FormGrid>
              </Card>
            </>
          )}

          {tab === "logos" && (
            <Card title="Logos" subtitle={`Up to ${MAX_LOGOS} images (PNG, JPEG or WebP, at most ${LOGO_MAX_BYTES / 1000} KB each). The first company logo prints on every document; brand logos print for the makes you tick (none ticked = every make).`}
              actions={<>
                <label className="inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg border border-[#e5e7eb] cursor-pointer hover:bg-[#fafafa]">
                  <Plus size={12} /> Company logo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onLogoFile("company")} />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg border border-[#e5e7eb] cursor-pointer hover:bg-[#fafafa]">
                  <Plus size={12} /> Brand logo<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onLogoFile("brand")} />
                </label>
              </>}>
              {logoError && <Notice tone="danger" className="mb-3">{logoError}</Notice>}
              {logos.length === 0 ? <EmptyState icon={ImageIcon} title="No logos yet" message="Add the company logo and the brand (make) logos ELT supplies." /> : (
                <ul className="divide-y divide-[#f0f0f0] border border-[#e5e7eb] rounded-lg">
                  {logos.map((l) => (
                    <li key={l.id} className="flex items-center gap-4 px-3 py-3 flex-wrap">
                      <img src={l.dataUrl} alt={l.name} className="h-12 w-28 object-contain bg-[#fafafa] rounded" />
                      <div className="flex-1 min-w-[180px] space-y-2">
                        <TextInput aria-label="Logo name" value={l.name} onChange={(e) => updateLogo(l.id, { name: e.target.value })} />
                        {l.use === "brand" && (
                          <div className="flex items-center gap-3 flex-wrap text-[12px] text-[#555]">
                            {draft.makes.map((m) => (
                              <label key={m} className="flex items-center gap-1.5 cursor-pointer">
                                <input type="checkbox" className="accent-[#ff4f31]" checked={l.makes.includes(m)} onChange={(e) => updateLogo(l.id, { makes: e.target.checked ? [...l.makes, m] : l.makes.filter((x) => x !== m) })} /> {m}
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                      <Badge tone={l.use === "company" ? "brand" : "blue"}>{l.use === "company" ? "Company" : "Brand"}</Badge>
                      <SmallButton variant="ghost" icon={Trash2} aria-label={`Remove ${l.name}`} onClick={() => setLogos((x) => x.filter((y) => y.id !== l.id))} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {tab === "terms" && (
            <>
              <Card title="Terms text" subtitle="One text per document. A make's own text, when filled, replaces the general text for vehicles of that make.">
                <FormGrid>
                  <Field label="Document" htmlFor="lh-doc"><SelectInput id="lh-doc" value={doc} onChange={(e) => setDoc(e.target.value as DocType)} options={DOC_TYPES.map((d) => ({ value: d.key, label: d.label }))} /></Field>
                  <Field label="Applies to" htmlFor="lh-tmake">
                    <SelectInput id="lh-tmake" value={termsMake} onChange={(e) => setTermsMake(e.target.value)}
                      options={[{ value: GENERAL, label: "General (all makes)" }, ...draft.makes.map((m) => ({ value: m, label: `${m} only${(draft.terms[doc].byMake[m] ?? "").trim() ? "" : " — not set, uses general"}` }))]} />
                  </Field>
                </FormGrid>
                <Field label="Text" className="mt-4" hint="Plain text. A blank line starts a new paragraph." htmlFor="lh-terms">
                  <TextArea id="lh-terms" className="min-h-[260px] font-mono text-[12px]" value={termsValue} onChange={(e) => setTerms(e.target.value)} maxLength={20_000} />
                </Field>
              </Card>
              <Card title="Makes with their own terms">
                <div className="flex items-center gap-2 flex-wrap mb-3">
                  {draft.makes.map((m) => (
                    <span key={m} className="inline-flex items-center gap-1 bg-[#f3f3f3] rounded-full pl-3 pr-1 py-0.5 text-[12px] text-[#333]">
                      {m}<SmallButton variant="ghost" icon={Trash2} aria-label={`Remove make ${m}`} onClick={() => removeMake(m)} />
                    </span>
                  ))}
                </div>
                <div className="flex gap-2 max-w-sm">
                  <TextInput aria-label="New make" placeholder="e.g. FAW" value={newMake} onChange={(e) => setNewMake(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addMake(); }} />
                  <SmallButton icon={Plus} onClick={addMake}>Add</SmallButton>
                </div>
                <p className="text-[11px] text-[#999] mt-2">Removing a make keeps its saved text; adding the make again brings it back.</p>
              </Card>
            </>
          )}
        </div>

        <div className="space-y-5 xl:sticky xl:top-0">
          <Card title="Preview" subtitle={tab === "terms" && termsMake !== GENERAL ? `As printed for a ${termsMake} vehicle` : "As printed on the documents"}>
            <div className="border border-[#e5e7eb] rounded-lg p-3 bg-white overflow-hidden">
              <LetterheadBlock letterhead={draft} logos={logos} make={tab === "terms" && termsMake !== GENERAL ? termsMake : undefined} />
              {tab === "terms" && (
                <p className="mt-3 text-[10px] text-[#555] whitespace-pre-line line-clamp-[12]">{termsFor(draft, doc, termsMake === GENERAL ? undefined : termsMake)}</p>
              )}
            </div>
          </Card>
          <Card title="Status">
            <ul className="text-[12px] text-[#555] space-y-1.5">
              <li className="flex justify-between gap-2"><span>Confirmed by ELT</span>{draft.confirmed ? <Badge tone="green">Yes</Badge> : <Badge tone="amber">No</Badge>}</li>
              <li className="flex justify-between gap-2"><span>Placeholder values left</span><span className="font-medium text-[#333]">{pending.length}</span></li>
              <li className="flex justify-between gap-2"><span>Logos</span><span className="font-medium text-[#333]">{logos.length} / {MAX_LOGOS}</span></li>
              <li className="flex justify-between gap-2"><span>Unsaved changes</span><span className="font-medium text-[#333]">{dirty ? "Yes" : "No"}</span></li>
            </ul>
            {pending.length > 0 && <p className="text-[11px] text-[#999] mt-2">Still placeholders: {pending.join(", ")}.</p>}
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={!!prefill}
        onClose={() => setPrefill(null)}
        onConfirm={() => {
          if (prefill && (prefill.fields.length || prefill.terms.length)) {
            setDraft(prefill.next);
            setErrors({});
            previewToast("Form filled from the sample formats — check it, then press Save");
          }
          setPrefill(null);
        }}
        confirmDisabled={!!prefill && !prefill.fields.length && !prefill.terms.length}
        title="Prefill from ELT sample formats"
        confirmLabel="Fill the form"
        message="Only fields that still hold a placeholder are filled; typed values are kept. Nothing is saved until you press Save."
      >
        {prefill && (
          <div className="max-h-[55vh] overflow-y-auto space-y-4 text-[12px] text-[#444] pr-1">
            {!prefill.fields.length && !prefill.terms.length && <Notice tone="info">Nothing to fill — every field already has a value or the sample value.</Notice>}
            {(["agreed", "single", "conflict", "clear"] as const).map((kind) => {
              const rows = prefill.fields.filter((f) => f.kind === kind);
              if (!rows.length) return null;
              const heading = { agreed: "Same on two or more samples — filled", single: "On one sample only — filled, highlighted until someone marks it as checked", conflict: "Samples disagree — left empty with the options to pick from", clear: "Emptied — set when a postal address option is picked" }[kind];
              return (
                <div key={kind}>
                  <p className="font-semibold text-[#333] mb-1">{heading}</p>
                  <ul className="space-y-1.5">
                    {rows.map((f) => (
                      <li key={f.path} className="border border-[#f0f0f0] rounded-md px-2.5 py-1.5">
                        <span className="font-medium text-[#333]">{f.label}</span>
                        {f.options ? (
                          <ul className="list-disc ml-4 mt-0.5">{f.options.map((o) => <li key={o.label}>{o.label} <span className="text-[#999]">({o.sources})</span></li>)}</ul>
                        ) : kind !== "clear" && <span className="block break-words">{f.value} <span className="text-[#999]">({f.sources})</span></span>}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {prefill.terms.length > 0 && (
              <div>
                <p className="font-semibold text-[#333] mb-1">Terms text — copied verbatim</p>
                <ul className="list-disc ml-4 space-y-0.5">{prefill.terms.map((t) => <li key={t.doc}>{t.label} <span className="text-[#999]">({t.sources})</span></li>)}</ul>
              </div>
            )}
            {prefill.kept.length > 0 && (
              <div>
                <p className="font-semibold text-[#333] mb-1">Kept as they are</p>
                <ul className="list-disc ml-4 space-y-0.5">{prefill.kept.map((k) => <li key={k.label}>{k.label} — {k.reason}</li>)}</ul>
              </div>
            )}
            <div>
              <p className="font-semibold text-[#333] mb-1">Not filled</p>
              <ul className="list-disc ml-4 space-y-0.5">{NOT_PREFILLED.map((n) => <li key={n.label}>{n.label} — {n.reason}</li>)}</ul>
            </div>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={resetting}
        onClose={() => setResetting(false)}
        onConfirm={() => { setDraft(placeholderLetterhead()); setLogos([]); setErrors({}); setResetting(false); previewToast("Placeholders restored — press Save to keep them"); }}
        danger
        title="Reset to placeholders"
        confirmLabel="Reset"
        message="Replace every field, all terms texts and the logos with the placeholder seed? Nothing changes on the server until you press Save."
      />
    </>
  );
}
