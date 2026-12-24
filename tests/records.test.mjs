// Checks how the app reads records, using small made-up ones. No browser and no network.
import test from "node:test";
import assert from "node:assert/strict";
import { LISTS, canRead, detailsOf, dropOldAnswers, findGaps, isPast, loadList, loadPatient, nameOf, questionFor, showDate, whoIs } from "../js/records.js";

console.error = () => {}; // some tests break a request on purpose

const ALL = "launch/patient patient/Patient.r patient/Condition.rs patient/AllergyIntolerance.rs";
const allergy = (more) => ({ resourceType: "AllergyIntolerance", id: "a1", code: { text: "Peanut" }, patient: { reference: "Patient/p1" }, ...more });
const page = (...records) => ({ resourceType: "Bundle", entry: records.map((resource) => ({ resource })) });

// Stands in for the fhirclient library.
const client = (answer, scope = ALL) => ({
  asked: [],
  patient: { id: "p1" },
  state: { tokenResponse: { scope } },
  async request({ url }) {
    this.asked.push(url);
    if (answer instanceof Error) throw answer;
    return answer;
  },
});
const httpError = (status) => Object.assign(new Error("request failed"), { status });

// ---------------------------------------------------------------- asking the server

test("found: every page is read, and the request names the patient", async () => {
  const fake = client([page(allergy()), page(allergy({ id: "a2" }))]);
  const list = await loadList(fake, "AllergyIntolerance");
  assert.equal(list.state, "found");
  assert.equal(list.items.length, 2);
  assert.deepEqual(fake.asked, ["AllergyIntolerance?patient=p1"]);
});

test("none: the server answered with an empty list", async () => {
  assert.equal((await loadList(client([page()]), "AllergyIntolerance")).state, "none");
});

test("blocked: without the scope the app does not even ask", async () => {
  const fake = client([page(allergy())], "launch/patient patient/Patient.r");
  assert.equal((await loadList(fake, "AllergyIntolerance")).state, "blocked");
  assert.equal(fake.asked.length, 0);
});

test("a refused request (403) and a broken one (500) are never an empty list", async () => {
  assert.equal((await loadList(client(httpError(403)), "AllergyIntolerance")).state, "blocked");
  assert.equal((await loadList(client(httpError(500)), "AllergyIntolerance")).state, "failed");
  assert.equal((await loadList(client(new Error("no connection")), "AllergyIntolerance")).state, "failed");
});

test("the patient's own details have the same separate outcomes", async () => {
  const noScope = client({ resourceType: "Patient" }, "launch/patient patient/Condition.rs");
  assert.equal((await loadPatient(noScope)).state, "blocked");
  assert.equal(noScope.asked.length, 0);
  assert.equal((await loadPatient(client(httpError(403)))).state, "blocked");
  assert.equal((await loadPatient(client(httpError(500)))).state, "failed");
  assert.equal((await loadPatient(client({ resourceType: "Patient" }))).state, "found");
});

test("401 means the sign-in is over", async () => {
  await assert.rejects(loadList(client(httpError(401)), "AllergyIntolerance"), { message: "expired" });
});

test("entries marked as mistakes and other people's entries are left out and counted", async () => {
  const list = await loadList(client([page(
    allergy(),
    allergy({ verificationStatus: { coding: [{ code: "entered-in-error" }] } }),
    allergy({ patient: { reference: "Patient/someone-else" } }),
  )]), "AllergyIntolerance");
  assert.equal(list.items.length, 1);
  assert.equal(list.leftOut, 2);
});

test("scopes are understood in both styles", () => {
  assert.ok(canRead("patient/Condition.rs", "Condition", "s"));
  assert.ok(canRead("patient/*.read", "Condition", "s"));
  assert.ok(!canRead("patient/Condition.r", "Condition", "s"));
  assert.ok(!canRead("patient/Condition.write", "Condition", "r"));
  assert.ok(!canRead("patient/Coverage.rs", "Condition", "r"));
  assert.ok(!canRead(undefined, "Condition", "r"));
});

// ---------------------------------------------------------------- the gaps

const person = { state: "found", patient: { name: [{ text: "Test Person" }], birthDate: "1990-01-02", telecom: [{ system: "phone", value: "555-0100" }], address: [{ text: "1 Main Street" }], communication: [{ language: { text: "English" } }] } };
const listsWith = (more) => ({ ...Object.fromEntries(LISTS.map(({ type }) => [type, { state: "none", items: [] }])), ...more });
const gapFor = (type, lists, share) => findGaps({ person, lists: listsWith(lists) }, share).find((gap) => gap.type === type);
const found = (...items) => ({ state: "found", items });
const pen = { resourceType: "MedicationRequest", status: "active", medicationCodeableConcept: { text: "Epinephrine 0.3 MG/0.3 ML Auto-Injector" } };

test("an empty allergy list is never turned into \"no known allergies\"", () => {
  for (const state of ["none", "blocked", "failed"]) {
    const { text, slip } = gapFor("AllergyIntolerance", { AllergyIntolerance: { state, items: [] } });
    assert.doesNotMatch(text + slip, /no known/i);
  }
  assert.match(gapFor("AllergyIntolerance", {}).text, /does not mean you have no allergies/);
});

test("the three empty outcomes read differently", () => {
  const texts = ["none", "blocked", "failed"].map((state) => gapFor("Condition", { Condition: { state, items: [] } }).text);
  assert.equal(new Set(texts).size, 3);
});

test("details that did not come back are never called missing from the chart", () => {
  const gap = (state) => findGaps({ person: { state }, lists: listsWith() }).find(({ type }) => type === "Patient");
  assert.match(gap("failed").text, /did not load.*Try again/);
  assert.match(gap("blocked").text, /not allowed/);
  assert.doesNotMatch(gap("blocked").text, /Try again/);
  for (const state of ["failed", "blocked"]) {
    assert.doesNotMatch(gap(state).text + gap(state).slip, /not on file/i);
    assert.deepEqual(whoIs({ state }), { name: "Name not loaded", born: "(not loaded)" });
  }
  assert.deepEqual(whoIs({ state: "found", patient: {} }), { name: "Name not on file", born: "(not on file)" });
});

test("a \"no known allergies\" entry that a clinician wrote is a record, not a gap", () => {
  const wrote = allergy({ code: { coding: [{ code: "716186003", display: "No known allergy" }] } });
  assert.equal(gapFor("AllergyIntolerance", { AllergyIntolerance: found(wrote) }), undefined);
});

test("an epinephrine auto-injector with no current allergy is pointed out", () => {
  assert.match(gapFor("AllergyIntolerance", { MedicationRequest: found(pen) }).text, /do not fit together/);
  assert.doesNotMatch(gapFor("AllergyIntolerance", { MedicationRequest: found({ ...pen, status: "stopped" }) }).text, /auto-injector/);
});

test("the slip does not hint at a list the patient left off", () => {
  assert.doesNotMatch(gapFor("AllergyIntolerance", { MedicationRequest: found(pen) }, { MedicationRequest: false }).slip, /medicines/);
  assert.equal(gapFor("AllergyIntolerance", {}, { AllergyIntolerance: false }), undefined);
});

test("allergies without a reaction are counted, and allergies come first", () => {
  const gaps = findGaps({ person, lists: listsWith({ AllergyIntolerance: found(allergy(), allergy({ reaction: [{ manifestation: [{ text: "Hives" }] }] })) }) });
  assert.equal(gaps[0].slip, "reaction not recorded for 1 of 2 on file");
});

// ---------------------------------------------------------------- asking the patient

const PARTS = ["Patient", ...LISTS.map(({ type }) => type)];

test("the page asks something else when there is nothing to look at", () => {
  for (const type of PARTS) {
    const withRecords = questionFor(type, { state: "found" }).text;
    for (const state of ["none", "blocked", "failed"]) assert.notEqual(questionFor(type, { state }).text, withRecords, type);
  }
});

test("when a list loads after all, only the answers to the old questions go", () => {
  const record = { person: { state: "failed" }, lists: listsWith({ AllergyIntolerance: { state: "failed", items: [] }, Condition: { state: "failed", items: [] } }) };
  const answer = (type, choice) => [type, { asked: questionFor(type, type === "Patient" ? record.person : record.lists[type]).text, choice, note: "" }];
  const answers = Object.fromEntries([answer("Patient", "Yes"), answer("Coverage", "Yes"), answer("AllergyIntolerance", "Yes"), answer("Condition", "Not sure")]);

  dropOldAnswers(answers, record);
  assert.equal(Object.keys(answers).length, 4, "nothing has changed yet, so every answer stays");

  record.person = person;
  record.lists.AllergyIntolerance = found(allergy());
  record.lists.Condition = found({ resourceType: "Condition" }); // "Not sure" is a choice in both questions. It still goes.
  dropOldAnswers(answers, record);
  assert.deepEqual(Object.keys(answers), ["Coverage"]);
});

// ---------------------------------------------------------------- reading one record

test("dates are shown as written, so a time zone cannot move the day", () => {
  assert.equal(showDate("1977-11-01T03:39:04+00:00"), "Nov 1, 1977");
  assert.equal(showDate("2020-06"), "Jun 2020");
  assert.equal(showDate("2020"), "2020");
  assert.equal(showDate(undefined), "");
});

test("names lose the code system tag and keep a \"do not take\" order", () => {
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

test("missing patient details stay blank", () => {
  assert.deepEqual(detailsOf({}), { name: "", born: "", phone: "", address: "", language: "" });
});
