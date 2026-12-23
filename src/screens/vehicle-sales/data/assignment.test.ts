/// <reference types="node" />
// Auto-assignment with the CRM rules on (doc 36, B02c). Run with:
//   node --test src/screens/vehicle-sales/data/assignment.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { UNASSIGNED_OWNER, assignOwner, ownerMatches, rulesNamingInactive, type AssignRule } from "./assignment.ts";

const rule = (o: Partial<AssignRule>): AssignRule => ({ id: "r", name: "Rule", source: "Any", branch: "Any", franchise: "Any", assignTo: [], manager: "", roundRobin: false, enabled: true, ...o });
const active = new Set(["e1", "e2", "m1"]);
const ctx = (o: Partial<Parameters<typeof assignOwner>[1]> = {}) => ({ source: "Walk-in", branch: "Midrand", franchise: "FAW", me: "m1", activeIds: active, openCount: () => 0, ...o });

test("rules naming inactive users are listed with the user keys", () => {
  const rules = [rule({ id: "r1", name: "Walk-ins", assignTo: ["e1", "u1"], manager: "u6" }), rule({ id: "r2", assignTo: ["e2"], manager: "m1" })];
  assert.deepEqual(rulesNamingInactive(rules, active), [{ id: "r1", name: "Walk-ins", users: ["u1", "u6"] }]);
});

test("a matching rule with active users assigns; round robin picks the fewest open", () => {
  const open: Record<string, number> = { e1: 3, e2: 1 };
  const r = assignOwner([rule({ name: "Walk-ins", source: "Walk-in", assignTo: ["e1", "e2"], roundRobin: true })], ctx({ openCount: (id) => open[id] ?? 0 }));
  assert.deepEqual(r, { ownerId: "e2", via: "rule “Walk-ins”" });
});

test("rules naming an inactive user are skipped → creator fallback", () => {
  const r = assignOwner([rule({ assignTo: ["u1"] }), rule({ id: "r2", assignTo: ["e1"], manager: "u7" })], ctx());
  assert.deepEqual(r, { ownerId: "m1", via: "you (no rule matched)" });
});

test("no rule: the creator if active sales user, else unassigned", () => {
  assert.equal(assignOwner([], ctx()).ownerId, "m1");
  assert.equal(assignOwner([], ctx({ me: "admin" })).ownerId, "");
  assert.equal(assignOwner([], ctx({ me: "" })).ownerId, "");
  assert.equal(assignOwner([rule({ enabled: false, assignTo: ["e1"] })], ctx({ me: "admin" })).ownerId, "");
});

test("Unassigned filter for Reassign Enquiries", () => {
  assert.equal(ownerMatches("", UNASSIGNED_OWNER), true);
  assert.equal(ownerMatches("e1", UNASSIGNED_OWNER), false);
  assert.equal(ownerMatches("e1", "All owners"), true);
  assert.equal(ownerMatches("e1", "e1"), true);
});
