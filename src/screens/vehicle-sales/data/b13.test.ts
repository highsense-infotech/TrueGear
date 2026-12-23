// B13 (doc 59): the "In Evolve stock" badge, the exceptions groups, the last pull's line and
// the screens listed only with VITE_VS_EVOLVE_STOCK_PULL on. Synthetic values only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXCEPTION_GROUPS, evolveStockBadge, evolveStockScreens, pullSummary, stampOf, type PullRun } from "./evolveStock.ts";

const stamp = { stockNo: "EVO-1", inStockAt: "2026-12-03", location: null, firstSeenAt: "2026-12-05T08:00:00.000Z", lastSeenAt: "2026-12-06T08:00:00.000Z", pullId: "p" };

test("B13: the badge shows Evolve's date and stock no.; falls back to the first-seen date; flags a conflict; none without a stamp", () => {
  assert.deepEqual(evolveStockBadge({ evolveStock: stamp }), { label: "In Evolve stock", date: "2026-12-03", stockNo: "EVO-1", conflict: null });
  assert.equal(evolveStockBadge({ evolveStock: { ...stamp, inStockAt: null } })!.date, "2026-12-05");
  assert.equal(evolveStockBadge({ evolveStock: { ...stamp, conflict: { reportedStockNo: "EVO-2", firstReportedAt: "x", lastReportedAt: "x", pullId: "q" } } })!.conflict, "EVO-2");
  assert.equal(evolveStockBadge({ evolveStockNo: "OLD-BROWSER" }), null); // the old browser value is never shown as "In Evolve stock"
  assert.equal(evolveStockBadge(undefined), null);
  assert.equal(stampOf({ evolveStock: { stockNo: "" } }), null);
});

test("B13: the exceptions screen lists the five groups (a)–(e) in order", () => {
  assert.deepEqual(EXCEPTION_GROUPS.map((g) => `${g.letter}:${g.key}`), ["a:notInEvolve", "b:evolveOnly", "c:stockNoConflict", "d:duplicateVin", "e:noLongerInEvolve"]);
});

test("B13: the last pull's line (time and counts), a failed pull, and none yet", () => {
  const run: PullRun = { pullId: "p", at: "2026-12-22T09:15:00.000Z", byId: "u", trigger: "manual", status: "ok", counts: { seen: 40, matched: 35, new: 3, exceptions: 6, withoutVin: 0 }, durationMs: 900, error: null };
  assert.equal(pullSummary(run), "Last pull 2026-12-22 09:15: 40 in Evolve stock, 35 matched (3 new), 6 exception(s).");
  assert.match(pullSummary({ ...run, trigger: "schedule" }), /\(scheduled\)/);
  assert.match(pullSummary({ ...run, status: "failed", error: "ETIMEDOUT: connect" }), /failed — nothing was changed \(ETIMEDOUT/);
  assert.equal(pullSummary(null), "No stock pull has run yet.");
});

test("B13: the Evolve Stock Check screen is listed only with the flag on (flag off: unchanged)", () => {
  assert.deepEqual(evolveStockScreens(false), []);
  assert.equal(evolveStockScreens(true)[0].slug, "evolve-stock-check");
});
