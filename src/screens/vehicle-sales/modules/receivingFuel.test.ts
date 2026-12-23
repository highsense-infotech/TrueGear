/// <reference types="node" />
// Fuel level at arrival (B02) with the receiving flag on and off. Run with Node's
// built-in test runner (Node 22.18+ runs TypeScript directly):
//   node --test src/screens/vehicle-sales/modules/receivingFuel.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fuelError, fuelLevelPayload } from "./receivingFuel.ts";

test("flag off: empty fuel is allowed and nothing is sent", () => {
  assert.equal(fuelError("", false), undefined);
  assert.equal(fuelError("   ", false), undefined);
  assert.deepEqual(fuelLevelPayload(""), {});
  assert.deepEqual(fuelLevelPayload("  "), {});
});

test("flag off: an entered fuel level must still be a whole number from 0 to 100", () => {
  for (const ok of ["0", "50", "100"]) assert.equal(fuelError(ok, false), undefined, ok);
  for (const bad of ["-1", "101", "12.5", "abc"]) assert.match(fuelError(bad, false) ?? "", /whole number from 0 to 100/, bad);
});

test("flag on: fuel is required and checked the same way", () => {
  assert.match(fuelError("", true) ?? "", /Enter the fuel level/);
  assert.equal(fuelError("75", true), undefined);
  assert.match(fuelError("150", true) ?? "", /whole number from 0 to 100/);
});

test("an entered value is sent as a number (0 included); never NaN", () => {
  assert.deepEqual(fuelLevelPayload("0"), { fuelLevel: 0 });
  assert.deepEqual(fuelLevelPayload("75"), { fuelLevel: 75 });
  assert.ok(!Number.isNaN(fuelLevelPayload("").fuelLevel ?? 0));
});
