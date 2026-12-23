// WRITES-GATE (doc 62): Settings › Fleet OEM Accounts opens (and so is editable) exactly when
// the server accepts the save: a Vehicle Sales Settings create, edit or approve right
// (documents.service mayWrite / WRITE_ACTIONS). View on some Vehicle Sales module — the server's
// `member` check — is the outer Vehicle Sales route. Flag off: the screen is not listed at all.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLEET_OEM_WRITE_ACTIONS, fleetOemScreenAllowed, fleetOemScreens } from "./fleetOemSettings.ts";

const role = (...granted: string[]) => (action: string) => granted.includes(action);

test("WRITES-GATE: the Fleet OEM screen follows the server's settings write right exactly", () => {
  assert.deepEqual([...FLEET_OEM_WRITE_ACTIONS], ["create", "edit", "approve"]);
  assert.equal(fleetOemScreenAllowed(role("edit")), true);
  assert.equal(fleetOemScreenAllowed(role("create")), true);   // before: refused (edit only) — the server accepts it
  assert.equal(fleetOemScreenAllowed(role("approve")), true);  // before: refused — the server accepts it
  assert.equal(fleetOemScreenAllowed(role("view")), false);    // view alone: the server refuses the save
  assert.equal(fleetOemScreenAllowed(role()), false);
});

test("WRITES-GATE: flag off → the screen is not listed (unchanged)", () => {
  assert.deepEqual(fleetOemScreens(false), []);
  assert.equal(fleetOemScreens(true).length, 1);
});
