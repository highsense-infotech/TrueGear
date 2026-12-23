import { test } from "node:test";
import assert from "node:assert/strict";
import { pushStateView, resolveStaleMinutes, serverFleetBody, serverPushBody, type EvolvePushMarker } from "./evolvePush.ts";

test("B14: the screens send only the id (and dryRun for the preview)", () => {
  assert.deepEqual(serverPushBody("DL-2026-0001"), { dealId: "DL-2026-0001" });
  assert.deepEqual(serverPushBody("DL-2026-0001", true), { dealId: "DL-2026-0001", dryRun: true });
  assert.deepEqual(serverFleetBody("FS-1"), { fleetSaleId: "FS-1" });
  assert.deepEqual(serverFleetBody("FS-1", true), { fleetSaleId: "FS-1", dryRun: true });
});

test("B14: push state view — none, in progress, stale, done, conflict, failed", () => {
  const at = "2026-12-22T10:00:00Z";
  const m = (o: Partial<EvolvePushMarker>): EvolvePushMarker => ({ id: "p", kind: "sales-order", state: "in_progress", at, ...o });
  assert.equal(pushStateView(null, at), null);
  assert.equal(pushStateView(m({}), "2026-12-22T10:05:00Z")!.label, "Sending to Evolve…");
  const stale = pushStateView(m({}), "2026-12-22T10:20:00Z")!;
  assert.equal(stale.stale, true);
  assert.equal(stale.tone, "warning");
  assert.equal(pushStateView(m({ state: "done", dealNumber: "EVD1" }), at)!.label, "In Evolve: EVD1");
  assert.equal(pushStateView(m({ state: "done", dealNumber: "EVD1", conflict: "already on DL-2" }), at)!.tone, "warning");
  const failed = pushStateView(m({ state: "failed", error: "EVOLVE_FAILED: refused" }), at)!;
  assert.equal(failed.tone, "danger");
  assert.match(failed.detail, /refused/);
  assert.equal(resolveStaleMinutes(undefined), 15);
  assert.equal(resolveStaleMinutes(30), 30);
});
