// B14b (doc 57): the fleet OEM picker list and the "link existing Evolve customer" choice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLEET_OEM_KEY, LINK_SIDE_EFFECTS, activeFleetOems, linkAction } from "./evolvePush.ts";

test("B14b: the OEM picker offers active, well-formed entries only", () => {
  assert.equal(FLEET_OEM_KEY, "settings.fleetOemAccounts");
  const saved = [
    { id: "faw", name: "FAW", evolveAccount: "OEM-FAW", active: true },
    { id: "old", name: "Old OEM", evolveAccount: "OEM-OLD", active: false },
    { id: "bad", name: "Bad" },
    null,
    "x",
  ];
  assert.deepEqual(activeFleetOems(saved).map((o) => o.id), ["faw"]);
  assert.deepEqual(activeFleetOems(null), []);
  assert.deepEqual(activeFleetOems({ id: "faw" }), []);
});

test("B14b: a found Evolve customer already kept in TrueGear is a re-point; an Evolve-only one is a link; no Evolve number → nothing", () => {
  assert.equal(linkAction({ custSequenceId: "SEQ-1", truegearCustomerId: "8b0c1d9e-0000-4000-8000-000000000001" }), "repoint");
  assert.equal(linkAction({ custSequenceId: "SEQ-1" }), "link");
  assert.equal(linkAction({ truegearCustomerId: "8b0c1d9e-0000-4000-8000-000000000001" }), null);
  assert.equal(linkAction({}), null);
});

test("B14b: the warning lists both workshop side effects", () => {
  assert.equal(LINK_SIDE_EFFECTS.length, 2);
  assert.match(LINK_SIDE_EFFECTS[0], /edit sync/);
  assert.match(LINK_SIDE_EFFECTS[1], /replaces the TrueGear name/);
});
