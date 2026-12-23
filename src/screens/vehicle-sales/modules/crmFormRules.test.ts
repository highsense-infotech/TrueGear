/// <reference types="node" />
// CRM form rules (B03): company contact person with the CRM flag on and off,
// and the lost-reason counts that leave out reopened enquiries. Run with:
//   node --test src/screens/vehicle-sales/modules/crmFormRules.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { contactPersonError, contactPersonPayload, contactPersonRequired, lostStillCounted } from "./crmFormRules.ts";

test("flag off: contact person required only for a company not picked from search (pre-B03)", () => {
  assert.equal(contactPersonRequired(false, false), true);
  assert.equal(contactPersonRequired(false, true), false);
  assert.equal(contactPersonError("", false, false), "Contact person is required");
  assert.equal(contactPersonError("  ", false, true), undefined);
  assert.equal(contactPersonError("Thandi", false, false), undefined);
});

test("flag on: contact person required for every company enquiry", () => {
  assert.equal(contactPersonRequired(true, false), true);
  assert.equal(contactPersonRequired(true, true), true);
  assert.equal(contactPersonError("", true, true), "Contact person is required");
  assert.equal(contactPersonError("Thandi", true, true), undefined);
});

test("contact person is sent only for a company with a name; never an empty object", () => {
  assert.deepEqual(contactPersonPayload(true, "  Thandi Mokoena "), { contactPerson: { name: "Thandi Mokoena" } });
  assert.deepEqual(contactPersonPayload(true, "   "), {});
  assert.deepEqual(contactPersonPayload(false, "Thandi"), {});
});

test("lost-reason counts leave out reopened enquiries (same numbers as before B03)", () => {
  const lost = [
    { enquiryId: "E1", reason: "Price too high" }, // still Lost
    { enquiryId: "E2", reason: "Price too high" }, // reopened → Contacted
    { enquiryId: "E3", reason: "Finance declined" }, // enquiry not loaded → kept, as before
  ];
  const enquiries = [{ id: "E1", status: "Lost" }, { id: "E2", status: "Contacted" }];
  const counted = lostStillCounted(lost, enquiries);
  assert.deepEqual(counted.map((d) => d.enquiryId), ["E1", "E3"]);
  assert.equal(counted.filter((d) => d.reason === "Price too high").length, 1);
  assert.equal(lostStillCounted(lost, [{ id: "E2", status: "Lost" }]).length, 3); // lost again → counted
});
