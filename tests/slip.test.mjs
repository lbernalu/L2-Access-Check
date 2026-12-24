// Checks the front desk slip, the words in the QR code and the IPS file.
import test from "node:test";
import assert from "node:assert/strict";
import { LISTS, dropOldAnswers, questionFor } from "../js/records.js";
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
const orderIn = (ips) => ips.entry.find(({ resource }) => resource.resourceType === "MedicationRequest").resource;

// The links in a file that lead to nothing in it.
function brokenLinks(ips) {
  const here = ips.entry.map(({ fullUrl }) => fullUrl);
  return ips.entry.flatMap(({ fullUrl, resource }) => {
    const base = fullUrl.replace(/[^/]+\/[^/]+$/, "");
    const links = [...JSON.stringify(resource).matchAll(/"reference":"([^"]+)"/g)].map(([, link]) => link);
    return links.filter((link) => !here.includes(/^(https?|urn):/.test(link) ? link : base + link));
  });
}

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

test("after Try again, the old answer is not on the slip, in the code or in the file", () => {
  const { text } = questionFor("AllergyIntolerance", { state: "failed" });
  const typed = { AllergyIntolerance: { asked: text, choice: "Yes", note: "Peanuts" } };
  const everywhere = (parts) => {
    const slip = buildSlip(parts);
    return [slipText(slip), codeText(parts), JSON.stringify(buildIps({ ...parts, says: slip.says }))];
  };

  const before = record({ AllergyIntolerance: { state: "failed", items: [] } });
  dropOldAnswers(typed, before);
  for (const place of everywhere({ record: before, answers: typed, share: {} })) assert.match(place, /Peanuts/);

  const after = record({ AllergyIntolerance: { state: "found", items: [{ resourceType: "AllergyIntolerance", id: "a1", code: { text: "Penicillin" } }] } });
  dropOldAnswers(typed, after);
  for (const place of everywhere({ record: after, answers: typed, share: {} })) assert.doesNotMatch(place, /Peanuts/);
  assert.ok(buildSlip({ record: after, answers: typed, share: {} }).unanswered.includes("Allergies"));
});

test("the slip says the name was not loaded, not that it is not on file", () => {
  const text = slipText(buildSlip({ record: { ...record(), person: { state: "failed" } }, answers: {}, share: {} }));
  assert.match(text, /\nName not loaded, born \(not loaded\)\n/);
  assert.match(text, /- Your details: did not load, contents unknown/);
  assert.doesNotMatch(text, /not on file/i);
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

test("only past problems: the file says so, and does not say that nothing came back", () => {
  const over = { ...asthma, clinicalStatus: { coding: [{ code: "resolved" }] } };
  const ips = buildIps({ record: record({ Condition: { state: "found", items: [over] } }), says: [], share: {} });
  const current = sectionOf(ips, "11450-4");
  assert.match(current.text.div, /No current health problems are on file\. Past problems are listed below/);
  assert.doesNotMatch(current.text.div, /returned no records/);
  assert.equal(current.emptyReason.coding[0].code, "unavailable");
  assert.equal(sectionOf(ips, "11348-0").entry.length, 1);
  assert.deepEqual(brokenLinks(ips), []);
});

test("a medicine keeps its link only when the health problem is in the file", () => {
  const whole = buildIps({ record: record(), says: [], share: {} });
  assert.equal(orderIn(whole).reasonReference[0].reference, "Condition/c1");
  assert.deepEqual(brokenLinks(whole), []);

  const lists = { none: [], blocked: [], failed: [], found: [{ ...asthma, id: "another-problem" }] };
  for (const [state, items] of Object.entries(lists)) {
    const ips = buildIps({ record: record({ Condition: { state, items } }), says: [], share: {} });
    assert.deepEqual(brokenLinks(ips), [], state);
    assert.deepEqual(orderIn(ips).reasonReference, [{ display: "Asthma" }], "the name of the problem stays");
  }
});

test("a medicine linked to a problem that did not load is not called \"not recorded\"", () => {
  const unnamed = { ...inhaler, reasonReference: [{ reference: "Condition/c1" }] };
  const lists = { MedicationRequest: { state: "found", items: [unnamed] }, Condition: { state: "failed", items: [] } };
  const ips = buildIps({ record: record(lists), says: [], share: {} });
  assert.deepEqual(orderIn(ips).reasonReference, [{ display: "A health problem not shown here" }]);
  assert.match(sectionOf(ips, "10160-0").text.div, /Ordered for: A health problem not shown here/);

  const plain = { ...inhaler, reasonReference: undefined };
  const noReason = buildIps({ record: record({ MedicationRequest: { state: "found", items: [plain] } }), says: [], share: {} });
  assert.match(sectionOf(noReason, "10160-0").text.div, /Ordered for: not recorded/);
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
