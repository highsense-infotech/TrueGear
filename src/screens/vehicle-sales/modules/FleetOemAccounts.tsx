// Settings › Fleet OEM Accounts (B14c, doc 58; only when VITE_VS_EVOLVE_SO_SERVER=true).
// The OEM accounts a fleet sale is sent to Evolve under (doc 57 item 1). Add, edit,
// switch off / on again — no delete: fleet lines keep the account they were stamped
// with, and a switched-off account stays readable here. Saved whole through the
// existing settings endpoint (Settings write on the server, shape-checked there and
// audited as a rule setting); the server's message is shown as it comes.

import { useState } from "react";
import { Building2, Plus, Save, X, Pencil } from "lucide-react";
import { cn } from "../../../components/utils/cn";
import { PageHeader, Notice, Card, Field, TextInput, PrimaryButton, SmallButton, Badge, EmptyState } from "../components/ui";
import { previewToast } from "../components/helpers";
import { salesStore, usePersistentState } from "../data/store";
import { saveSetting } from "../../../api/vehicleSales.api";
import type { FleetOemAccount } from "../data/evolvePush";
import {
  FLEET_OEM_KEY, OEM_ACCOUNT_MAX, OEM_NAME_MAX, addFleetOem, editFleetOem, readFleetOems, setFleetOemActive, settingSaveError, type OemDraft,
} from "../data/fleetOemSettings";

const BLANK: OemDraft = { name: "", evolveAccount: "" };

export function FleetOemAccounts() {
  const [stored] = usePersistentState<unknown>(FLEET_OEM_KEY, null);
  const list = readFleetOems(stored);
  const [draft, setDraft] = useState<OemDraft>(BLANK);
  const [draftError, setDraftError] = useState("");
  const [editing, setEditing] = useState<{ id: string; d: OemDraft } | null>(null);
  const [editError, setEditError] = useState("");
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  /** Saves the whole list; the server's refusal is shown as it comes, then the server copy is reloaded. */
  const save = async (next: FleetOemAccount[], done: string): Promise<boolean> => {
    setBusy(true);
    setServerError("");
    try {
      let res: unknown;
      try { res = await saveSetting(FLEET_OEM_KEY, next); } catch (err) { res = err; }
      const refused = settingSaveError(res);
      if (refused) { setServerError(refused); return false; }
      previewToast(done);
      return true;
    } finally {
      await salesStore.hydrate();
      setBusy(false);
    }
  };

  const add = async () => {
    const r = addFleetOem(list, draft);
    if ("error" in r) return setDraftError(r.error);
    if (await save(r.next, `OEM account ${draft.name.trim()} added`)) setDraft(BLANK);
  };
  const saveEdit = async () => {
    if (!editing) return;
    const r = editFleetOem(list, editing.id, editing.d);
    if ("error" in r) return setEditError(r.error);
    if (await save(r.next, "OEM account saved")) setEditing(null);
  };
  const toggle = (e: FleetOemAccount) => void save(setFleetOemActive(list, e.id, !e.active), e.active ? `${e.name} switched off` : `${e.name} switched on`);

  return (
    <>
      <PageHeader />
      <Notice tone="info" className="mb-5">
        Picked when a fleet sale is created on Sales Order › Fleet Sale, and sent to Evolve as the fleet deal's OEM account. A fleet sale keeps the account it was
        created with: changing or switching off an account here does not change fleet sales already saved. Switch an account off instead of deleting it.
      </Notice>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <Card className="lg:col-span-2" title="OEM accounts" icon={Building2} subtitle={`${list.filter((e) => e.active).length} active · ${list.length} in all`}>
          {serverError && <Notice tone="danger" className="mb-3" title="Not saved">{serverError}</Notice>}
          {list.length === 0 ? <EmptyState icon={Building2} title="No OEM accounts" message="Add the first account — fleet sales need one." /> : (
            <div className="overflow-x-auto border border-[#e5e7eb] rounded-lg">
              <table className="w-full text-[13px] min-w-max">
                <thead className="bg-[#fafafa] text-[#666]"><tr>
                  <th className="text-left px-4 py-2.5 font-medium">Name</th>
                  <th className="text-left px-4 py-2.5 font-medium">Evolve account</th>
                  <th className="text-left px-4 py-2.5 font-medium">Status</th>
                  <th className="text-right px-4 py-2.5 font-medium">Actions</th>
                </tr></thead>
                <tbody>
                  {list.map((e) => editing?.id === e.id ? (
                    <tr key={e.id} className="border-t border-[#f0f0f0] align-top">
                      <td className="px-4 py-2"><TextInput aria-label="OEM name" value={editing.d.name} maxLength={OEM_NAME_MAX} onChange={(ev) => { setEditing({ id: e.id, d: { ...editing.d, name: ev.target.value } }); setEditError(""); }} /></td>
                      <td className="px-4 py-2"><TextInput aria-label="Evolve account" value={editing.d.evolveAccount} maxLength={OEM_ACCOUNT_MAX} onChange={(ev) => { setEditing({ id: e.id, d: { ...editing.d, evolveAccount: ev.target.value } }); setEditError(""); }} />
                        {editError && <p className="text-[11px] text-[#FE2B73] mt-0.5">{editError}</p>}</td>
                      <td className="px-4 py-2">{e.active ? <Badge tone="green">Active</Badge> : <Badge>Switched off</Badge>}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <SmallButton icon={Save} variant="primary" disabled={busy} onClick={() => void saveEdit()}>Save</SmallButton>{" "}
                        <SmallButton icon={X} variant="ghost" disabled={busy} onClick={() => { setEditing(null); setEditError(""); }}>Cancel</SmallButton>
                      </td>
                    </tr>
                  ) : (
                    <tr key={e.id} className={cn("border-t border-[#f0f0f0]", !e.active && "bg-[#fafafa]")}>
                      <td className={cn("px-4 py-2.5", e.active ? "text-[#333] font-medium" : "text-[#999]")}>{e.name}</td>
                      <td className={cn("px-4 py-2.5 font-mono", e.active ? "text-[#333]" : "text-[#999]")}>{e.evolveAccount}</td>
                      <td className="px-4 py-2.5">{e.active ? <Badge tone="green">Active</Badge> : <Badge>Switched off</Badge>}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <SmallButton icon={Pencil} variant="ghost" disabled={busy} aria-label={`Edit ${e.name}`} onClick={() => { setEditing({ id: e.id, d: { name: e.name, evolveAccount: e.evolveAccount } }); setEditError(""); }}>Edit</SmallButton>{" "}
                        <SmallButton disabled={busy} onClick={() => toggle(e)}>{e.active ? "Switch off" : "Switch on"}</SmallButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Add OEM account" icon={Plus}>
          <div className="space-y-3">
            <Field label="Name" required htmlFor="oem-name" error={draftError && !draft.name.trim() ? draftError : undefined}>
              <TextInput id="oem-name" value={draft.name} maxLength={OEM_NAME_MAX} placeholder="e.g. FAW Trucks" onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setDraftError(""); }} />
            </Field>
            <Field label="Evolve account" required htmlFor="oem-account" hint="As set up in Evolve, no spaces">
              <TextInput id="oem-account" value={draft.evolveAccount} maxLength={OEM_ACCOUNT_MAX} placeholder="e.g. OEM-FAW" onChange={(e) => { setDraft({ ...draft, evolveAccount: e.target.value }); setDraftError(""); }} />
            </Field>
            {draftError && draft.name.trim() && <p className="text-[12px] text-[#FE2B73]">{draftError}</p>}
            <PrimaryButton icon={Plus} disabled={busy} onClick={() => void add()}>Add</PrimaryButton>
          </div>
        </Card>
      </div>
    </>
  );
}
