// Checks the front desk slip, the words in the QR code and the IPS file.
import test from "node:test";
import assert from "node:assert/strict";
import { LISTS, dropOldAnswers, questionFor } from "../js/records.js";
import { QR_LIMIT, buildSlip, codeText, slipText } from "../js/slip.js";
import { buildIps } from "../js/ips.js";

// ---------------------------------------------------------------- made-up data

const asthma = {
  resourceType: "Condition",
  id: "c1",
  clinicalStatus: { coding: [{ code: "active" }] },
  code: { text: "Asthma" },
};
const inhaler = {
  resourceType: "MedicationRequest",
  id: "m1",
  status: "active",
  medicationCodeableConcept: { text: "Albuterol inhaler" },
  reasonReference: [{ reference: "Condition/c1", display: "Asthma" }],
  encounter: { reference: "Encounter/e1" },
};

// One health problem and one medicine. "more" changes the lists.
function recordWith(more) {
  const lists = {};
  for (const list of LISTS) lists[list.type] = { state: "none", items: [] };
  lists.Condition = { state: "found", items: [asthma] };
  lists.MedicationRequest = { state: "found", items: [inhaler] };
  return {
    client: { state: { serverUrl: "https://example.org/fhir" } },
    person: { state: "found", patient: { resourceType: "Patient", id: "p1", name: [{ text: "Test Person" }], birthDate: "1990-01-02" } },
    lists: { ...lists, ...more },
    loadedAt: new Date("2026-01-05T15:00:00Z"),
  };
}

const answers = { AllergyIntolerance: { choice: "Yes", note: "Peanuts" } };

// ---------------------------------------------------------------- the slip

test("the slip keeps the chart and the patient's words apart", () => {
  const text = slipText(buildSlip({ record: recordWith({}), answers: answers, share: {} }));
  assert.match(text, /^PRACTICE DATA\. NOT A REAL PATIENT\.\nTest Person, born Jan 2, 1990/);
  assert.match(text, /PATIENT SAYS \(not verified\)\n- Allergies: Yes\. "Peanuts"/);
  assert.match(text, /ON FILE\n- Medicines: 1 current\. Albuterol inhaler/);
  assert.match(text, /NOT CHECKED BY THE PATIENT YET\n- Your details, Insurance, Medicines, Health problems, Vaccines/);
});

test("a list the patient leaves off is named, and nothing in it is shown", () => {
  const text = slipText(buildSlip({ record: recordWith({}), answers: answers, share: { Condition: false } }));
  assert.match(text, /LEFT OFF BY THE PATIENT\n- Health problems/);
  assert.doesNotMatch(text, /Asthma/);
});

test("the slip says the name was not loaded, not that it is not on file", () => {
  const record = recordWith({});
  record.person = { state: "failed" };
  const text = slipText(buildSlip({ record: record, answers: {}, share: {} }));
  assert.match(text, /\nName not loaded, born \(not loaded\)\n/);
  assert.match(text, /- Your details: did not load, contents unknown/);
  assert.doesNotMatch(text, /not on file/i);
});

test("after Try again, the old answer is not on the slip, in the code or in the file", () => {
  const typed = {
    AllergyIntolerance: { asked: questionFor("AllergyIntolerance", { state: "failed" }).text, choice: "Yes", note: "Peanuts" },
  };

  // The list did not load, so the answer is everywhere.
  const before = recordWith({ AllergyIntolerance: { state: "failed", items: [] } });
  dropOldAnswers(typed, before);
  const first = buildSlip({ record: before, answers: typed, share: {} });
  assert.match(slipText(first), /Peanuts/);
  assert.match(codeText({ record: before, answers: typed, share: {} }), /Peanuts/);
  assert.match(JSON.stringify(buildIps({ record: before, says: first.says, share: {} })), /Peanuts/);

  // Then it loads. The question is a different one now, so the answer goes.
  const penicillin = { resourceType: "AllergyIntolerance", id: "a1", code: { text: "Penicillin" } };
  const after = recordWith({ AllergyIntolerance: { state: "found", items: [penicillin] } });
  dropOldAnswers(typed, after);
  const second = buildSlip({ record: after, answers: typed, share: {} });
  assert.doesNotMatch(slipText(second), /Peanuts/);
  assert.doesNotMatch(codeText({ record: after, answers: typed, share: {} }), /Peanuts/);
  assert.doesNotMatch(JSON.stringify(buildIps({ record: after, says: second.says, share: {} })), /Peanuts/);
  assert.ok(second.unanswered.includes("Allergies"));
});

test("a long slip gets shorter, and then there is no code at all", () => {
  const problems = [];
  const allergies = [];
  for (let i = 0; i < 40; i++) {
    problems.push({ ...asthma, id: "c" + i, code: { text: "A health problem with a long name, number " + i } });
    allergies.push({ ...asthma, id: "a" + i, code: { text: "An allergy with a long name, number " + i }, resourceType: "AllergyIntolerance" });
  }
  const text = codeText({ record: recordWith({ Condition: { state: "found", items: problems } }), answers: answers, share: {} });
  assert.match(text, /Health problems: 40 current\. names are on the printed slip/);
  assert.ok(text.length <= QR_LIMIT);

  // Allergies always keep their names. So with 40 of them, the text is too long.
  const record = recordWith({ AllergyIntolerance: { state: "found", items: allergies } });
  assert.equal(codeText({ record: record, answers: answers, share: {} }), null);
});

// ---------------------------------------------------------------- the IPS file

// Finds a section by its LOINC code.
function sectionOf(ips, code) {
  return ips.entry[0].resource.section.find((section) => section.code.coding[0].code === code);
}

function medicineIn(ips) {
  return ips.entry.find((entry) => entry.resource.resourceType === "MedicationRequest").resource;
}

// Every link in the file has to lead to something in the file. This finds the ones that don't.
function brokenLinks(ips) {
  const addresses = ips.entry.map((entry) => entry.fullUrl);
  const links = [...JSON.stringify(ips).matchAll(/"reference":"([^"]+)"/g)].map((match) => match[1]);
  return links.filter((link) => !addresses.includes(link) && !addresses.includes("https://example.org/fhir/" + link));
}

test("the IPS file has the three sections that IPS always needs", () => {
  const ips = buildIps({ record: recordWith({}), says: ["Allergies: Yes"], share: {} });
  assert.equal(ips.type, "document");
  assert.equal(ips.entry[0].resource.resourceType, "Composition");
  assert.ok(sectionOf(ips, "10160-0"), "medicines");
  assert.ok(sectionOf(ips, "48765-2"), "allergies");
  assert.ok(sectionOf(ips, "11450-4"), "health problems");
  assert.match(sectionOf(ips, "81338-6").text.div, /Not verified by a clinic/);
  assert.deepEqual(brokenLinks(ips), []);
});

test("an empty list in the file says unavailable, never none known", () => {
  const ips = buildIps({ record: recordWith({}), says: [], share: {} });
  assert.equal(sectionOf(ips, "48765-2").emptyReason.coding[0].code, "unavailable");
  assert.doesNotMatch(JSON.stringify(ips), /nilknown/); // HL7's code for "none known"
});

test("with only past problems, the file doesn't say that nothing came back", () => {
  const over = { ...asthma, clinicalStatus: { coding: [{ code: "resolved" }] } };
  const ips = buildIps({ record: recordWith({ Condition: { state: "found", items: [over] } }), says: [], share: {} });
  const current = sectionOf(ips, "11450-4");
  assert.match(current.text.div, /No current health problems are on file\. Past problems are listed below/);
  assert.doesNotMatch(current.text.div, /returned no records/);
  assert.equal(current.emptyReason.coding[0].code, "unavailable");
  assert.equal(sectionOf(ips, "11348-0").entry.length, 1);
});

test("a medicine keeps its link only when the health problem is in the file", () => {
  const whole = buildIps({ record: recordWith({}), says: [], share: {} });
  assert.equal(medicineIn(whole).reasonReference[0].reference, "Condition/c1");

  const others = [
    { state: "none", items: [] },
    { state: "blocked", items: [] },
    { state: "failed", items: [] },
    { state: "found", items: [{ ...asthma, id: "another-problem" }] },
  ];
  for (const problems of others) {
    const ips = buildIps({ record: recordWith({ Condition: problems }), says: [], share: {} });
    assert.deepEqual(brokenLinks(ips), []);
    assert.deepEqual(medicineIn(ips).reasonReference, [{ display: "Asthma" }]); // the words stay
  }
});

test('a medicine for a problem that did not load is not called "not recorded"', () => {
  const noWords = { ...inhaler, reasonReference: [{ reference: "Condition/c1" }] };
  const record = recordWith({ MedicationRequest: { state: "found", items: [noWords] }, Condition: { state: "failed", items: [] } });
  const ips = buildIps({ record: record, says: [], share: {} });
  assert.deepEqual(medicineIn(ips).reasonReference, [{ display: "A health problem not shown here" }]);
  assert.match(sectionOf(ips, "10160-0").text.div, /Ordered for: A health problem not shown here/);

  const noReason = { ...inhaler, reasonReference: undefined };
  const plain = buildIps({ record: recordWith({ MedicationRequest: { state: "found", items: [noReason] } }), says: [], share: {} });
  assert.match(sectionOf(plain, "10160-0").text.div, /Ordered for: not recorded/);
});

test("leaving health problems off also takes the reason off a medicine", () => {
  const ips = buildIps({ record: recordWith({}), says: [], share: { Condition: false } });
  assert.equal(sectionOf(ips, "11450-4").emptyReason.coding[0].code, "withheld");
  assert.doesNotMatch(JSON.stringify(ips), /Asthma/);
});

test("what the patient types can't become code in the file", () => {
  const ips = buildIps({ record: recordWith({}), says: ["<script>alert(1)</script>"], share: {} });
  assert.match(sectionOf(ips, "81338-6").text.div, /&lt;script&gt;/);
  assert.doesNotMatch(sectionOf(ips, "81338-6").text.div, /<script>/);
});
