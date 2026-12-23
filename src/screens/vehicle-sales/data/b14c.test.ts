// B14c (doc 58): Settings › Fleet OEM Accounts (list, add, edit, switch off; the server's
// refusal shown as it comes; hidden with the flag off) and the required OEM account on
// the fleet sale form.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FLEET_OEM_KEY, FLEET_OEM_SCREEN_SLUG, addFleetOem, editFleetOem, fleetOemPickError, fleetOemScreens, oemIdFor, readFleetOems, setFleetOemActive,
  settingSaveError,
} from "./fleetOemSettings.ts";
import { activeFleetOems } from "./evolvePush.ts";

const FAW = { id: "faw-trucks", name: "FAW Trucks", evolveAccount: "OEM-FAW", active: true };

test("B14c: the list shows every stored entry (active and switched off); malformed entries are left out", () => {
  assert.equal(FLEET_OEM_KEY, "settings.fleetOemAccounts");
  const stored = [FAW, { ...FAW, id: "old", evolveAccount: "OEM-OLD", active: false }, { id: "bad" }, null];
  assert.deepEqual(readFleetOems(stored).map((e) => e.id), ["faw-trucks", "old"]);
  assert.deepEqual(readFleetOems(null), []);
});

test("B14c: add gives a stable id from the name and checks the draft like the server does", () => {
  const r = addFleetOem([], { name: " FAW Trucks ", evolveAccount: " OEM-FAW " });
  assert.ok("next" in r);
  assert.deepEqual(r.next, [FAW]);
  const again = addFleetOem(r.next, { name: "FAW Trucks", evolveAccount: "OEM-FAW2" });
  assert.ok("next" in again);
  assert.equal(again.next[1].id, "faw-trucks-2");
  assert.equal(oemIdFor("!!!", []), "oem");
  for (const [d, re] of [
    [{ name: "", evolveAccount: "A" }, /OEM name/],
    [{ name: "X", evolveAccount: "" }, /Evolve account/],
    [{ name: "X", evolveAccount: "OEM FAW" }, /no spaces/],
    [{ name: "x".repeat(81), evolveAccount: "A" }, /80 characters/],
    [{ name: "Other", evolveAccount: "oem-faw" }, /already in the list/],
  ] as const) {
    const bad = addFleetOem([FAW], d);
    assert.ok("error" in bad);
    assert.match(bad.error, re);
  }
});

test("B14c: edit changes name and Evolve account, never the id; switch off / on, no delete", () => {
  const edited = editFleetOem([FAW], "faw-trucks", { name: "FAW SA", evolveAccount: "OEM-FAW-SA" });
  assert.ok("next" in edited);
  assert.deepEqual(edited.next, [{ id: "faw-trucks", name: "FAW SA", evolveAccount: "OEM-FAW-SA", active: true }]);
  const same = editFleetOem([FAW], "faw-trucks", { name: "FAW", evolveAccount: "OEM-FAW" }); // its own account is not a duplicate
  assert.ok("next" in same);
  const gone = editFleetOem([FAW], "nope", { name: "X", evolveAccount: "Y" });
  assert.ok("error" in gone);
  const off = setFleetOemActive([FAW], "faw-trucks", false);
  assert.equal(off.length, 1);
  assert.equal(off[0].active, false);
  assert.deepEqual(activeFleetOems(off), []); // the fleet sale picker no longer offers it
  assert.equal(setFleetOemActive(off, "faw-trucks", true)[0].active, true);
});

test("B14c: the server's strict-shape refusal is shown as it comes", () => {
  const msg = "Fleet OEM account 1: needs exactly id (letters, digits, . _ -), name (80 characters at most), evolveAccount (the Evolve account, 30 characters at most, no spaces) and active (true / false).";
  assert.equal(settingSaveError({ success: false, error: { code: 400, message: msg }, data: null }), msg);
  assert.equal(settingSaveError({ response: { data: { error: { message: msg } } }, message: "Request failed with status code 400" }), msg); // thrown request error
  assert.equal(settingSaveError({ success: true, error: null, data: {} }), null);
  assert.equal(settingSaveError(undefined), "The OEM accounts were not saved.");
});

test("B14c: the Settings screen is listed only with the flag on", () => {
  assert.deepEqual(fleetOemScreens(false), []);
  const on = fleetOemScreens(true);
  assert.equal(on.length, 1);
  assert.equal(on[0].slug, FLEET_OEM_SCREEN_SLUG);
});

test("B14c item 2: the fleet sale form requires the OEM account (flag on) and points to Settings when the list is empty", () => {
  assert.equal(fleetOemPickError(false, 0, ""), ""); // flag off: unchanged
  assert.equal(fleetOemPickError(true, 0, ""), "Add the OEM accounts in Settings first.");
  assert.equal(fleetOemPickError(true, 2, ""), "Choose the OEM account.");
  assert.equal(fleetOemPickError(true, 2, "faw-trucks"), "");
});
