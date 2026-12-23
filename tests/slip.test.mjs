// Checks the front desk slip, the words in the QR code and the IPS file.
import test from "node:test";
import assert from "node:assert/strict";
import { LISTS } from "../js/records.js";
import { QR_LIMIT, buildSlip, codeText, slipText } from "../js/slip.js";
import { buildIps } from "../js/ips.js";

const asthma = { resourceType: "Condition", id: "c1", clinicalStatus: { coding: [{ code: "active" }] }, code: { text: "Asthma" } };
const inhaler = { resourceType: "MedicationRequest", id: "m1", status: "active", medicationCodeableConcept: { text: "Albuterol inhaler" }, reasonReference: [{ reference: "Condition/c1", display: "Asthma" }], encounter: { reference: "Encounter/e1" } };

const record = (lists = {}) => ({
  client: { state: { serverUrl: "https://example.org/fhir" } },
  person: { state: "found", patient: { resourceType: "Patient", id: "p1", name: [{ text: "Test Person" }], birthDate: "1990-01-02" } },
  lists: { ...Object.fromEntries(LISTS.map(({ type }) => [type, { state: "none", items: [] }])), Condition: { state: "found", items: [asthma] }, MedicationRequest: { state: "found", items: [inhaler] }, ...lists },
  loadedAt: new Date("2026-01-05T15:00:00Z"),
});
const answers = { AllergyIntolerance: { choice: "Yes", note: "Peanuts" } };
const sectionOf = (ips, code) => ips.entry[0].resource.section.find((section) => section.code.coding[0].code === code);

test("the slip keeps the chart and the patient's words apart", () => {
  const text = slipText(buildSlip({ record: record(), answers, share: {} }));
  assert.match(text, /^PRACTICE DATA\. NOT A REAL PATIENT\.\nTest Person, born Jan 2, 1990/);
  assert.match(text, /PATIENT SAYS \(not verified\)\n- Allergies: Yes\. "Peanuts"/);
  assert.match(text, /ON FILE\n- Medicines: 1 current\. Albuterol inhaler/);
  assert.match(text, /NOT CHECKED BY THE PATIENT YET\n- Your details, Insurance, Medicines, Health problems, Vaccines/);
});

test("a list the patient leaves off is named as left off, and nothing in it is shown", () => {
  const text = slipText(buildSlip({ record: record(), answers, share: { Condition: false } }));
  assert.doesNotMatch(text, /Asthma/);
  assert.match(text, /LEFT OFF BY THE PATIENT\n- Health problems/);
});

test("a long slip falls back to counts, and then to no code at all", () => {
  const many = { state: "found", items: Array.from({ length: 40 }, (_, i) => ({ ...asthma, id: `c${i}`, code: { text: `A health problem with a long name, number ${i}` } })) };
  const text = codeText({ record: record({ Condition: many }), answers, share: {} });
  assert.match(text, /Health problems: 40 current\. names are on the printed slip/i);
  assert.ok(new TextEncoder().encode(text).length <= QR_LIMIT);
  const manyAllergies = { state: "found", items: many.items.map((item) => ({ ...item, resourceType: "AllergyIntolerance" })) };
  assert.equal(codeText({ record: record({ AllergyIntolerance: manyAllergies }), answers, share: {} }), null);
});

test("the IPS file is a document with the three sections IPS always needs", () => {
  const ips = buildIps({ record: record(), says: ["Allergies: Yes"], share: {} });
  assert.equal(ips.type, "document");
  assert.equal(ips.entry[0].resource.resourceType, "Composition");
  for (const code of ["10160-0", "48765-2", "11450-4"]) assert.ok(sectionOf(ips, code), code);
  assert.match(sectionOf(ips, "81338-6").text.div, /Not verified by a clinic/);
  assert.ok(!JSON.stringify(ips).includes("Encounter/e1"), "no links to records that are not in the file");
});

test("an empty list in the file says unavailable, never none known", () => {
  const ips = buildIps({ record: record(), says: [], share: {} });
  assert.equal(sectionOf(ips, "48765-2").emptyReason.coding[0].code, "unavailable");
  assert.ok(!JSON.stringify(ips).includes("nilknown"));
});

test("leaving health problems off also removes the reason for a medicine", () => {
  const ips = buildIps({ record: record(), says: [], share: { Condition: false } });
  assert.equal(sectionOf(ips, "11450-4").emptyReason.coding[0].code, "withheld");
  assert.ok(!JSON.stringify(ips).includes("Asthma"));
});

test("text from the patient cannot become code inside the file", () => {
  const ips = buildIps({ record: record(), says: ["<script>alert(1)</script>"], share: {} });
  assert.match(sectionOf(ips, "81338-6").text.div, /&lt;script&gt;/);
});
