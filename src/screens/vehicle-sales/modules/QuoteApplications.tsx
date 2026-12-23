// Settings › Quote Applications (B01 / B01a, doc 27 C-10; only when VITE_VS_QUOTE_DEAL_RULES=true).
// - The vehicle applications a quote may name: an optional field on New Quote,
//   shown only once this list has an active entry. The list starts EMPTY
//   (B01a) — nothing is offered until an admin adds ELT's applications.
// - The quote validity in days (B01a): a whole number from 1 to 90, default 14
//   until saved — replace when ELT answers. The server uses it for "Expired".
// Both are Vehicle Sales settings (Settings write on the server, shape-checked
// there while the flag is on). Quotes already saved keep what they name.

import { useState } from "react";
import { Truck, CalendarClock, Save, Percent } from "lucide-react";
import { PageHeader, Notice, Card, Field, TextInput, PrimaryButton } from "../components/ui";
import { previewToast } from "../components/helpers";
import { usePersistentState } from "../data/store";
import type { FinanceListItem } from "../data/financeDetails";
import {
  APPLICATION_LABEL_MAX, DEFAULT_QUOTE_APPLICATIONS, DEFAULT_QUOTE_VALIDITY_DAYS, QUOTE_APPLICATIONS_KEY, QUOTE_VALIDITY_KEY,
  parseValidityDays, readApplications, resolveValidityDays,
} from "../data/quoteRules";
import { ListEditor } from "../components/ListEditor";
import { DEFAULT_VAT_RATE_PCT, VAT_RATE_KEY, parseVatRate, resolveVatRate } from "../data/quoteTotals";

export function QuoteApplications() {
  const [stored, save] = usePersistentState<unknown>(QUOTE_APPLICATIONS_KEY, null);
  const items = readApplications(stored);
  const [storedDays, saveDays] = usePersistentState<unknown>(QUOTE_VALIDITY_KEY, null);
  const days = resolveValidityDays(storedDays);
  const [draftDays, setDraftDays] = useState(String(days));
  const [daysError, setDaysError] = useState("");
  // B05a: the VAT rate new quotes are priced at (the server refuses another rate).
  const [storedVat, saveVat] = usePersistentState<unknown>(VAT_RATE_KEY, null);
  const vat = resolveVatRate(storedVat);
  const [draftVat, setDraftVat] = useState(String(vat));
  const [vatError, setVatError] = useState("");
  const saveVatRate = () => {
    const r = parseVatRate(draftVat);
    if ("error" in r) return setVatError(r.error);
    saveVat(r.pct);
    previewToast(`VAT rate set to ${r.pct}%`);
  };

  const saveValidity = () => {
    const r = parseValidityDays(draftDays);
    if ("error" in r) return setDaysError(r.error);
    saveDays(r.days);
    previewToast(`Quote validity set to ${r.days} days`);
  };

  return (
    <>
      <PageHeader />
      <Notice tone="warning" className="mb-5" title="Replace when ELT answers">
        The application list starts empty: the Application field appears on New Quote only once an entry is added and switched on. The quote validity
        stays at {DEFAULT_QUOTE_VALIDITY_DAYS} days until a value is saved here. Changes save as you make them; quotes already saved keep the application they name.
      </Notice>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <ListEditor title="Applications" icon={Truck} items={items} defaults={DEFAULT_QUOTE_APPLICATIONS} maxLabel={APPLICATION_LABEL_MAX}
          onSave={(l: FinanceListItem[]) => save(l)} inputId="qa-label" placeholder="e.g. Tipper" removeNote="Quotes already saved keep it." />
        <Card title="Quote validity" icon={CalendarClock} subtitle={`Currently ${days} days from the quote date${storedDays == null ? " (default)" : ""}`}>
          <div className="flex items-end gap-2">
            <Field label="Days a quote can be accepted" error={daysError} htmlFor="qa-days" className="flex-1" hint="A whole number from 1 to 90">
              <TextInput id="qa-days" type="number" min={1} max={90} value={draftDays} error={!!daysError} className="no-spinner"
                onChange={(e) => { setDraftDays(e.target.value); setDaysError(""); }} onWheel={(e) => e.currentTarget.blur()} />
            </Field>
            <PrimaryButton icon={Save} onClick={saveValidity}>Save</PrimaryButton>
          </div>
          <p className="mt-3 text-[12px] text-[#999]">Frozen on each version when it is issued (its "valid until"); changing it here never moves an issued version.</p>
        </Card>
        <Card title="VAT rate" icon={Percent} subtitle={`Currently ${vat}%${storedVat == null ? ` (default — South Africa's standard rate)` : ""}`}>
          <div className="flex items-end gap-2">
            <Field label="VAT rate for new quotes (%)" error={vatError} htmlFor="qa-vat" className="flex-1" hint="A number from 0 to 30">
              <TextInput id="qa-vat" type="number" min={0} max={30} step="0.01" value={draftVat} error={!!vatError} className="no-spinner"
                onChange={(e) => { setDraftVat(e.target.value); setVatError(""); }} onWheel={(e) => e.currentTarget.blur()} />
            </Field>
            <PrimaryButton icon={Save} onClick={saveVatRate}>Save</PrimaryButton>
          </div>
          <p className="mt-3 text-[12px] text-[#999]">New quotes and fleet lines are priced at this rate (default {DEFAULT_VAT_RATE_PCT}%); the server refuses another one. Quotes already issued keep the rate they were priced at.</p>
        </Card>
      </div>
    </>
  );
}
