/// <reference types="node" />
// Maintenance contract details on the deal (doc 25, Phase B4). Run with:
//   node --test src/screens/vehicle-sales/data/maintenanceContract.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIMIT_KEYS, NUMBER_LIMITS, PROFILES, TEXT_LIMITS, contractFormOf, measureLabel, parseContractForm, totalUsage, type MaintenanceContract } from "./maintenanceContract.ts";
import { requestFields } from "./maintenanceRequest.ts";

const full: MaintenanceContract = {
  contractType: "maintenance", periodMonths: 48, measure: "km", usagePerMonth: 20000, serviceInterval: 40000, costPerUnit: 0.8,
  limits: { clutchOverhaul: 2, brakeLining: 3, brakeOverhaul: 2, injector: 4, breakdownServicing: true },
  bodyType: "Side tipper", application: "Long haul", extras: "None", siteworkConditions: "> 95% tar road", shiftsPerDay: "1 shift of 9 hours",
  ancillaryEquipment: "PTO", operation: "Long and short distance routes", typeOfGoods: "Bulk goods", leadDistanceKm: 400,
  gcmUtilisation: 75, operationProfile: ["On Road", "Extreme"],
};

test("record → form → record keeps every value", () => {
  const { value, errors } = parseContractForm(contractFormOf(full));
  assert.deepEqual(errors, {});
  assert.deepEqual(value, full);
});

test("an empty form gives an empty record: blank text, null numbers, nothing ticked", () => {
  const { value, errors } = parseContractForm(contractFormOf(undefined));
  assert.deepEqual(errors, {});
  assert.equal(value.contractType, "");
  assert.equal(value.periodMonths, null);
  assert.equal(value.bodyType, "");
  assert.equal(value.gcmUtilisation, null);
  assert.deepEqual(value.operationProfile, []);
  assert.deepEqual(value.limits, { clutchOverhaul: null, brakeLining: null, brakeOverhaul: null, injector: null, breakdownServicing: null });
});

test("bad input is reported per field", () => {
  const form = { ...contractFormOf(full), periodMonths: "0", usagePerMonth: "abc", costPerUnit: "-1", "limits.injector": "2.5", operation: "x".repeat(1001) };
  const { errors } = parseContractForm(form);
  assert.deepEqual(Object.keys(errors).sort(), ["costPerUnit", "limits.injector", "operation", "periodMonths", "usagePerMonth"]);
  assert.deepEqual(parseContractForm({ ...contractFormOf(full), costPerUnit: "0,80" }).value.costPerUnit, 0.8, "a decimal comma is accepted");
});

test("only known options are kept (GCM, profile order and duplicates)", () => {
  const { value } = parseContractForm({ ...contractFormOf(full), gcmUtilisation: "60", operationProfile: ["Extreme", "Offroad", "On Road", "Extreme"] });
  assert.equal(value.gcmUtilisation, null);
  assert.deepEqual(value.operationProfile, ["On Road", "Extreme"]);
});

test("the limits equal the server's (rules.ts MC_TEXT_LIMITS / MC_NUMBER_LIMITS)", () => {
  const rules = readFileSync(new URL("../../../../../WorkShopBackend/src/modules/vehicle-sales/rules/maintenanceContract.ts", import.meta.url), "utf8");
  for (const [k, max] of Object.entries(TEXT_LIMITS)) assert.match(rules, new RegExp(`${k}: ${max}[,\\s]`), `text ${k}`);
  for (const [k, r] of Object.entries(NUMBER_LIMITS)) {
    const max = String(r.max).replace(/\B(?=(\d{3})+(?!\d))/g, "_");
    assert.match(rules, new RegExp(`${k}: \\{ ${r.min === 1 ? "min: 1, " : ""}max: ${max}`), `number ${k}`);
  }
  assert.match(rules, new RegExp(`MC_LIMIT_KEYS = \\[${LIMIT_KEYS.map((k) => `'${k}'`).join(", ")}\\]`));
  assert.match(rules, new RegExp(`MC_PROFILES = \\[${PROFILES.map((p) => `'${p}'`).join(", ")}\\]`));
});

test("derived values", () => {
  assert.equal(totalUsage(full), 960000);
  assert.equal(totalUsage({ ...full, periodMonths: null }), null);
  assert.equal(measureLabel("km"), "Kilometers");
  assert.equal(measureLabel("hours"), "Hours");
  assert.equal(measureLabel(""), "");
});

test("the FAW request fills the captured details; a captured contract type wins over the plan name", () => {
  const f = requestFields({ contract: full, planName: "FAW Service Contract" });
  assert.equal(f.contractType, "maintenance", "captured on the deal");
  assert.deepEqual([f.contractPeriod, f.serviceMeasure, f.usagePerMonth, f.leadDistance], ["48", "Kilometers", `${(20000).toLocaleString("en-ZA")} km`, "400 km"]);
  assert.deepEqual([f.bodyType, f.application, f.extras, f.siteworkConditions], ["Side tipper", "Long haul", "None", "> 95% tar road"]);
  assert.deepEqual([f.shiftsPerDay, f.ancillaryEquipment, f.operation, f.typeOfGoods], ["1 shift of 9 hours", "PTO", "Long and short distance routes", "Bulk goods"]);
  assert.equal(f.gcmUtilisation, 75);
  assert.deepEqual(f.operationProfile, ["On Road", "Extreme"]);
  assert.equal(requestFields({ contract: { ...full, contractType: "" }, planName: "FAW Service Contract" }).contractType, "service", "not captured → the plan rule");
  const empty = requestFields({});
  assert.deepEqual([empty.contractPeriod, empty.serviceMeasure, empty.usagePerMonth, empty.bodyType, empty.leadDistance], ["", "", "", "", ""]);
  assert.equal(empty.gcmUtilisation, null);
  assert.deepEqual(empty.operationProfile, []);
});

test("cleared details (null) give an empty form and an empty FAW request", () => {
  assert.deepEqual(parseContractForm(contractFormOf(null)).value, parseContractForm(contractFormOf(undefined)).value);
  assert.equal(totalUsage(null), null);
  const f = requestFields({ contract: null });
  assert.deepEqual([f.contractPeriod, f.bodyType, f.usagePerMonth], ["", "", ""]);
  assert.equal(f.contractType, null);
});
