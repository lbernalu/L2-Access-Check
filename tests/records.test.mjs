// Checks how the app reads records. It uses small made-up records, no browser and no network.
import test from "node:test";
import assert from "node:assert/strict";
import { LISTS, canRead, detailsOf, dropOldAnswers, findGaps, isPast, loadList, loadPatient, loadRecord, nameOf, questionFor, rowsFor, showDate, whoIs } from "../js/records.js";

console.error = () => {}; // some tests break a request on purpose, and the app logs that

// ---------------------------------------------------------------- made-up data

const ALL_SCOPES = "launch/patient patient/Patient.r patient/Condition.rs patient/AllergyIntolerance.rs";

// "more" adds fields to the allergy, or changes them.
function allergy(more) {
  return { resourceType: "AllergyIntolerance", id: "a1", code: { text: "Peanut" }, patient: { reference: "Patient/p1" }, ...more };
}

// One page of results, the way a FHIR server sends it.
function page(...records) {
  return { resourceType: "Bundle", entry: records.map((record) => ({ resource: record })) };
}

// Takes the place of the fhirclient library. It gives back "answer" and remembers what the app asked for.
function fakeClient(answer, scope = ALL_SCOPES) {
  const client = { asked: [], patient: { id: "p1" }, state: { tokenResponse: { scope: scope } } };
  client.request = async (options) => {
    client.asked.push(options.url);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return client;
}

// An error with a number, like 403 or 500.
function httpError(status) {
  const error = new Error("request failed");
  error.status = status;
  return error;
}

const person = {
  state: "found",
  patient: {
    name: [{ text: "Test Person" }],
    birthDate: "1990-01-02",
    telecom: [{ system: "phone", value: "555-0100" }],
    address: [{ text: "1 Main Street" }],
    communication: [{ language: { text: "English" } }],
  },
};

// A record where every list is empty, except the ones in "more".
function recordWith(more) {
  const lists = {};
  for (const list of LISTS) lists[list.type] = { state: "none", items: [] };
  return { person: person, lists: { ...lists, ...more } };
}

function found(...items) {
  return { state: "found", items: items };
}

function gapFor(type, record, share) {
  return findGaps(record, share).find((gap) => gap.type === type);
}

const pen = { resourceType: "MedicationRequest", status: "active", medicationCodeableConcept: { text: "Epinephrine 0.3 MG/0.3 ML Auto-Injector" } };

// ---------------------------------------------------------------- asking the server

test("found: the app reads every page, and asks for this patient only", async () => {
  const client = fakeClient([page(allergy()), page(allergy({ id: "a2" }))]);
  const list = await loadList(client, "AllergyIntolerance");
  assert.equal(list.state, "found");
  assert.equal(list.items.length, 2);
  assert.deepEqual(client.asked, ["AllergyIntolerance?patient=p1"]);
});

test("the app sends six requests, all for the same patient", async () => {
  const client = fakeClient([page()], "patient/*.rs");
  const record = await loadRecord(client);
  assert.deepEqual(client.asked, [
    "Patient/p1?_elements=name,birthDate,telecom,address,communication",
    "Coverage?patient=p1",
    "AllergyIntolerance?patient=p1",
    "MedicationRequest?patient=p1",
    "Condition?patient=p1",
    "Immunization?patient=p1",
  ]);
  assert.equal(record.person.state, "found");
  for (const list of LISTS) assert.equal(record.lists[list.type].state, "none");
});

test("none: the server answered with an empty list", async () => {
  const list = await loadList(fakeClient([page()]), "AllergyIntolerance");
  assert.equal(list.state, "none");
});

test("blocked: without the scope, the app doesn't even ask", async () => {
  const client = fakeClient([page(allergy())], "launch/patient patient/Patient.r");
  const list = await loadList(client, "AllergyIntolerance");
  assert.equal(list.state, "blocked");
  assert.equal(client.asked.length, 0);
});

test("a refused request or a broken one is never an empty list", async () => {
  const refused = await loadList(fakeClient(httpError(403)), "AllergyIntolerance");
  const broken = await loadList(fakeClient(httpError(500)), "AllergyIntolerance");
  const offline = await loadList(fakeClient(new Error("no connection")), "AllergyIntolerance");
  assert.equal(refused.state, "blocked");
  assert.equal(broken.state, "failed");
  assert.equal(offline.state, "failed");
});

test("the patient's own details keep the outcomes apart too", async () => {
  const noScope = fakeClient({ resourceType: "Patient" }, "launch/patient patient/Condition.rs");
  assert.equal((await loadPatient(noScope)).state, "blocked");
  assert.equal(noScope.asked.length, 0);
  assert.equal((await loadPatient(fakeClient(httpError(403)))).state, "blocked");
  assert.equal((await loadPatient(fakeClient(httpError(500)))).state, "failed");
  assert.equal((await loadPatient(fakeClient({ resourceType: "Patient" }))).state, "found");
});

test("401 means the sign-in is over", async () => {
  await assert.rejects(loadList(fakeClient(httpError(401)), "AllergyIntolerance"), { message: "expired" });
});

test("mistakes and other people's records are left out and counted", async () => {
  const mistake = allergy({ verificationStatus: { coding: [{ code: "entered-in-error" }] } });
  const someoneElse = allergy({ patient: { reference: "Patient/someone-else" } });
  const list = await loadList(fakeClient([page(allergy(), mistake, someoneElse)]), "AllergyIntolerance");
  assert.equal(list.items.length, 1);
  assert.equal(list.leftOut, 2);
});

test("the newest record comes first", async () => {
  const old = allergy({ id: "old", recordedDate: "2001-01-01" });
  const recent = allergy({ id: "recent", recordedDate: "2024-01-01" });
  const list = await loadList(fakeClient([page(old, recent)]), "AllergyIntolerance");
  assert.equal(list.items[0].id, "recent");
});

test("the app understands scopes in the new style and the old style", () => {
  assert.ok(canRead(fakeClient(null, "patient/Condition.rs"), "Condition", "s"));
  assert.ok(canRead(fakeClient(null, "patient/Condition.s?category=health-concern"), "Condition", "s"));
  assert.ok(canRead(fakeClient(null, "patient/*.read"), "Condition", "s"));
  assert.ok(!canRead(fakeClient(null, "patient/Condition.r"), "Condition", "s"));
  assert.ok(!canRead(fakeClient(null, "patient/Condition.write"), "Condition", "r"));
  assert.ok(!canRead(fakeClient(null, "patient/Coverage.rs"), "Condition", "r"));
  assert.ok(!canRead(fakeClient(null, ""), "Condition", "r"));
});

// ---------------------------------------------------------------- finding the gaps

test('an empty allergy list never turns into "no known allergies"', () => {
  for (const state of ["none", "blocked", "failed"]) {
    const gap = gapFor("AllergyIntolerance", recordWith({ AllergyIntolerance: { state: state, items: [] } }));
    assert.doesNotMatch(gap.text, /no known/i);
    assert.doesNotMatch(gap.slip, /no known/i);
  }
  assert.match(gapFor("AllergyIntolerance", recordWith({})).text, /does not mean you have no allergies/);
});

test("empty, not allowed and did not load say three different things", () => {
  const none = gapFor("Condition", recordWith({ Condition: { state: "none", items: [] } })).text;
  const blocked = gapFor("Condition", recordWith({ Condition: { state: "blocked", items: [] } })).text;
  const failed = gapFor("Condition", recordWith({ Condition: { state: "failed", items: [] } })).text;
  assert.notEqual(none, blocked);
  assert.notEqual(none, failed);
  assert.notEqual(blocked, failed);
});

test("details that did not come back are never called missing from the chart", () => {
  const failed = gapFor("Patient", { ...recordWith({}), person: { state: "failed" } });
  const blocked = gapFor("Patient", { ...recordWith({}), person: { state: "blocked" } });
  assert.match(failed.text, /did not load.*Try again/);
  assert.match(blocked.text, /not allowed/);
  assert.doesNotMatch(blocked.text, /Try again/);
  assert.doesNotMatch(failed.text + failed.slip + blocked.text + blocked.slip, /not on file/i);

  assert.deepEqual(whoIs({ state: "failed" }), { name: "Name not loaded", born: "(not loaded)" });
  assert.deepEqual(whoIs({ state: "blocked" }), { name: "Name not loaded", born: "(not loaded)" });
  assert.deepEqual(whoIs({ state: "found", patient: {} }), { name: "Name not on file", born: "(not on file)" });
});

test("a missing phone number is named", () => {
  const noPhone = { state: "found", patient: { ...person.patient, telecom: [] } };
  assert.equal(gapFor("Patient", { ...recordWith({}), person: noPhone }).slip, "not on file: phone");
  assert.equal(gapFor("Patient", recordWith({})), undefined); // nothing is missing here
});

test('"no known allergies" from a clinician is a record, not a gap', () => {
  const written = allergy({ code: { coding: [{ code: "716186003", display: "No known allergy" }] } });
  assert.equal(gapFor("AllergyIntolerance", recordWith({ AllergyIntolerance: found(written) })), undefined);
});

test("an epinephrine auto-injector with no current allergy is pointed out", () => {
  const current = gapFor("AllergyIntolerance", recordWith({ MedicationRequest: found(pen) }));
  const stopped = gapFor("AllergyIntolerance", recordWith({ MedicationRequest: found({ ...pen, status: "stopped" }) }));
  assert.match(current.text, /do not fit together/);
  assert.doesNotMatch(stopped.text, /auto-injector/);
});

test("the slip gives no hint about a list the patient left off", () => {
  const record = recordWith({ MedicationRequest: found(pen) });
  assert.doesNotMatch(gapFor("AllergyIntolerance", record, { MedicationRequest: false }).slip, /medicines/);
  assert.equal(gapFor("AllergyIntolerance", record, { AllergyIntolerance: false }), undefined);
});

test("allergies come first, and the ones without a reaction are counted", () => {
  const hives = allergy({ reaction: [{ manifestation: [{ text: "Hives" }] }] });
  const gaps = findGaps(recordWith({ AllergyIntolerance: found(allergy(), hives) }));
  assert.equal(gaps[0].slip, "reaction not recorded for 1 of 2 on file");
});

// ---------------------------------------------------------------- asking the patient

test("the question changes when there is nothing to look at", () => {
  for (const type of ["Patient", ...LISTS.map((list) => list.type)]) {
    const withRecords = questionFor(type, { state: "found" }).text;
    for (const state of ["none", "blocked", "failed"]) {
      assert.notEqual(questionFor(type, { state: state }).text, withRecords);
    }
  }
});

test("when a list loads after all, only the answers to old questions go", () => {
  const record = recordWith({ AllergyIntolerance: { state: "failed", items: [] }, Condition: { state: "failed", items: [] } });
  record.person = { state: "failed" };
  const answers = {
    Patient: { asked: questionFor("Patient", record.person).text, choice: "Yes" },
    Coverage: { asked: questionFor("Coverage", record.lists.Coverage).text, choice: "Yes" },
    AllergyIntolerance: { asked: questionFor("AllergyIntolerance", record.lists.AllergyIntolerance).text, choice: "Yes" },
    Condition: { asked: questionFor("Condition", record.lists.Condition).text, choice: "Not sure" },
  };

  dropOldAnswers(answers, record);
  assert.equal(Object.keys(answers).length, 4); // nothing changed yet, so every answer stays

  record.person = person;
  record.lists.AllergyIntolerance = found(allergy());
  record.lists.Condition = found({ resourceType: "Condition" });
  dropOldAnswers(answers, record);
  assert.deepEqual(Object.keys(answers), ["Coverage"]); // "Not sure" is a choice in both questions, and it still goes
});

// ---------------------------------------------------------------- reading one record

test("dates show the way they are written, so a time zone can't change the day", () => {
  assert.equal(showDate("1977-11-01T03:39:04+00:00"), "Nov 1, 1977");
  assert.equal(showDate("2020-06"), "Jun 2020");
  assert.equal(showDate("2020"), "2020");
  assert.equal(showDate(undefined), "");
});

test('names lose the code system tag, and a "do not take" order keeps its warning', () => {
  assert.equal(nameOf({ code: { text: "Viral sinusitis (disorder)" } }), "Viral sinusitis");
  assert.equal(nameOf({ doNotPerform: true, medicationCodeableConcept: { text: "Aspirin" } }), "Do not take: Aspirin");
  assert.equal(nameOf({}), "Name not recorded");
});

test("past and current are told apart", () => {
  assert.ok(isPast({ status: "stopped" }));
  assert.ok(isPast({ clinicalStatus: { coding: [{ code: "resolved" }] } }));
  assert.ok(!isPast({ status: "active" }));
  assert.ok(!isPast({ resourceType: "Immunization", status: "completed" }));
});

test("a shot that was not given is never counted as a dose", () => {
  const flu = { resourceType: "Immunization", status: "completed", vaccineCode: { text: "Flu" }, occurrenceDateTime: "2024-10-01" };
  const older = { ...flu, occurrenceDateTime: "2023-10-01" };
  const notGiven = { ...flu, status: "not-done", occurrenceDateTime: "2022-10-01" };
  assert.deepEqual(rowsFor("Immunization", [flu, older, notGiven], []), [
    ["Flu", "2", "Oct 1, 2024"],
    ["Flu", "Not given", "Oct 1, 2022"],
  ]);
});

test("missing patient details stay empty", () => {
  assert.deepEqual(detailsOf({}), { name: "", born: "", phone: "", address: "", language: "" });
});
