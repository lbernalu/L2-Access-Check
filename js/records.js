// Reads the patient's records and sorts out what came back.
// Nothing here touches the page, so tests/records.test.mjs can check it without a browser.

// The five lists on the page. "type" is the FHIR resource. Every record in them points back to
// the same Patient, through a field named patient, subject or beneficiary.
// "rows" says what goes in each column. A blank cell is shown as "Not recorded".
export const LISTS = [
  {
    type: "Coverage",
    title: "Insurance",
    words: "insurance",
    columns: ["Plan", "Status", "Ends"],
    rows: (plans) => plans.map((p) => [nameOf(p), statusOf(p), showDate(p.period?.end)]),
    empty: "No insurance record came back. Bring your card to the visit.",
    askFound: "Is this your insurance?",
    askEmpty: "Do you have an insurance card to bring?",
    no: "No card to bring",
  },
  {
    type: "AllergyIntolerance",
    title: "Allergies",
    words: "allergies",
    columns: ["Allergy", "Reaction", "Recorded on"],
    rows: (allergies) => allergies.map((a) => [nameOf(a), reactionOf(a), showDate(a.recordedDate)]),
    empty: "No allergy records came back. That does not mean you have no allergies. It means this server has none on file.",
    askFound: "Is this list right?",
    askEmpty: "Do you have any allergies?",
    no: "None that I know of",
  },
  {
    type: "MedicationRequest",
    title: "Medicines",
    words: "medicine orders",
    columns: ["Medicine", "Ordered for", "Ordered on"],
    rows: (orders, problems) => orders.map((o) => [nameOf(o), reasonOf(o, problems), showDate(o.authoredOn)]),
    empty: "No medicine orders came back. That does not mean you take nothing. Bring a list of what you take.",
    askFound: "Is this what you take today?",
    askEmpty: "Do you take any medicines?",
    no: "None",
  },
  {
    type: "Condition",
    title: "Health problems",
    words: "health problems",
    columns: ["Problem", "Status", "Since"],
    rows: (problems) => problems.map((p) => [nameOf(p), statusOf(p), showDate(p.onsetDateTime ?? p.recordedDate)]),
    empty: "No health problems came back. That does not mean you have none.",
    askFound: "Is this list right?",
    askEmpty: "Do you have a health problem the clinic should know about?",
    no: "None that I know of",
  },
  {
    type: "Immunization",
    title: "Vaccines",
    words: "vaccines",
    columns: ["Vaccine", "Doses on file", "Latest"],
    rows: (shots) => vaccineRows(shots),
    empty: "No vaccine records came back. That does not mean you had none. Bring your vaccine card if you have one.",
    askFound: "Is this list right?",
    askEmpty: "Have you had vaccines the clinic should know about?",
    no: "None that I know of",
  },
];

// ---------------------------------------------------------------- 1. ask the server

// Only what a front desk checks. The full Patient record also holds Social Security,
// license and passport numbers. With _elements the server leaves those out.
const PATIENT_FIELDS = "name,birthDate,telecom,address,communication";

const WAIT = 20000; // stop waiting after 20 seconds

// GET Patient/<id>
export async function loadPatient(client) {
  if (!canRead(client.state.tokenResponse.scope, "Patient", "r")) return { state: "blocked" };
  try {
    const url = `Patient/${client.patient.id}?_elements=${PATIENT_FIELDS}`;
    const patient = await client.request({ url, signal: AbortSignal.timeout(WAIT) });
    return { state: "found", patient };
  } catch (error) {
    return { state: outcomeOf(error) };
  }
}

// GET <type>?patient=<id>, every page of it.
// Four outcomes, kept apart because they mean four different things:
//   found    records came back
//   none     the server answered and the list was empty
//   blocked  the app has no permission for this list
//   failed   the request broke, so nobody knows what is on file
export async function loadList(client, type) {
  if (!canRead(client.state.tokenResponse.scope, type, "s")) return { state: "blocked", items: [], leftOut: 0 };
  try {
    const url = `${type}?patient=${client.patient.id}`;
    const pages = await client.request({ url, signal: AbortSignal.timeout(WAIT) }, { pageLimit: 0 });
    const records = pages
      .flatMap((page) => page.entry ?? [])
      .map((entry) => entry.resource)
      .filter((record) => record?.resourceType === type);
    const items = records
      .filter((record) => isAbout(record, client.patient.id) && !isMistake(record))
      .sort((a, b) => dateOf(b).localeCompare(dateOf(a))); // newest first
    return { state: items.length ? "found" : "none", items, leftOut: records.length - items.length };
  } catch (error) {
    return { state: outcomeOf(error), items: [], leftOut: 0 };
  }
}

// Did the server grant this? "r" is read, "s" is search. The granted scopes can be fewer than the app asked for.
// Servers write them in one of two styles: patient/Condition.rs or the older patient/Condition.read
export function canRead(granted, type, letter) {
  return (granted ?? "").split(/\s+/).some((scope) => {
    const [, resource, actions] = /^patient\/(\*|\w+)\.(\*|\w+)/.exec(scope) ?? [];
    if (resource !== "*" && resource !== type) return false;
    if (actions === "write") return false;
    return actions === "*" || actions === "read" || actions.includes(letter);
  });
}

// 401 means the server no longer accepts the token. Trying again cannot help, so the whole page says so.
function outcomeOf(error) {
  if (error.status === 401) throw new Error("expired");
  console.error(error);
  return error.status === 403 ? "blocked" : "failed";
}

// Never show a record that belongs to someone else.
function isAbout(record, patientId) {
  const owner = record.patient ?? record.subject ?? record.beneficiary;
  return /Patient\/([^/]+)/.exec(owner?.reference ?? "")?.[1] === patientId;
}

// The chart itself says this entry is wrong.
function isMistake(record) {
  const checked = codeOf(record.verificationStatus);
  return record.status === "entered-in-error" || checked === "entered-in-error" || checked === "refuted";
}

// ---------------------------------------------------------------- 2. read one record

const PAST = ["stopped", "completed", "cancelled", "inactive", "remission", "resolved"];

const codeOf = (concept) => concept?.coding?.[0]?.code;
const textOf = (concept) => concept?.text || concept?.coding?.find((c) => c.display)?.display || "";
const statusCode = (record) => codeOf(record.clinicalStatus) ?? record.status ?? "";

export const isPast = (record) => record.resourceType !== "Immunization" && PAST.includes(statusCode(record));

const dateOf = (record) =>
  record.occurrenceDateTime ?? record.authoredOn ?? record.onsetDateTime ?? record.recordedDate ?? "";

// "on-hold" becomes "On hold".
export function statusOf(record) {
  const words = statusCode(record).replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function nameOf(record) {
  const name =
    textOf(record.code ?? record.medicationCodeableConcept ?? record.vaccineCode) ||
    record.medicationReference?.display ||
    record.payor?.find((payor) => payor.display)?.display ||
    textOf(record.type) ||
    "Name not recorded";
  // Problem names can end with a code system tag, as in "Viral sinusitis (disorder)". It is not part of the name.
  const clean = name.replace(/ \((disorder|finding|situation|procedure)\)$/, "");
  return record.doNotPerform ? `Do not take: ${clean}` : clean;
}

// What happens when the patient meets the allergen.
function reactionOf(allergy) {
  return (allergy.reaction ?? []).flatMap((r) => r.manifestation ?? []).map(textOf).filter(Boolean).join(", ");
}

// Follows the link from a medicine order to the health problem it was ordered for.
function reasonOf(order, problems = []) {
  const linked = (order.reasonReference ?? []).map((link) => {
    const problem = problems.find((p) => p.id === link.reference?.split("/").pop());
    return problem ? nameOf(problem) : link.display ?? NOT_SHOWN; // the link is there, the problem is not
  });
  return [...linked, ...(order.reasonCode ?? []).map(textOf)].filter(Boolean).join(", ");
}

// Seven flu shots become one line with the number of doses and the latest date.
// A shot marked "not done" gets its own line, so it is never counted as a dose.
function vaccineRows(shots) {
  const lines = new Map();
  for (const shot of shots) {
    const given = shot.status !== "not-done";
    const key = `${nameOf(shot)} ${given}`;
    const line = lines.get(key) ?? [nameOf(shot), given ? 0 : "Not given", showDate(shot.occurrenceDateTime)];
    if (given) line[1] += 1;
    lines.set(key, line);
  }
  return [...lines.values()].map(([name, doses, latest]) => [name, String(doses), latest]);
}

// "1977-11-01T03:39:04+00:00" becomes "Nov 1, 1977". It reads the date as written, so a time zone cannot move the day.
export function showDate(value) {
  const [, year, month, day] = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(value ?? "") ?? [];
  if (!year) return "";
  const name = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[month - 1];
  if (!name) return year;
  return day ? `${name} ${Number(day)}, ${year}` : `${name} ${year}`;
}

export function detailsOf(patient = {}) {
  const name = patient.name?.find((n) => n.use === "official") ?? patient.name?.[0] ?? {};
  const home = patient.address?.[0];
  const join = (parts, by) => parts.flat().filter(Boolean).join(by);
  return {
    name: name.text || join([name.prefix, name.given, name.family], " "),
    born: showDate(patient.birthDate),
    phone: patient.telecom?.find((t) => t.system === "phone" && t.value)?.value ?? "",
    address: home ? home.text || join([home.line, home.city, home.state, home.postalCode], ", ") : "",
    language: join((patient.communication ?? []).map((c) => textOf(c.language)), ", "),
  };
}

// A medicine can link to a health problem that did not load or was left out. That is not the same as "not recorded".
export const NOT_SHOWN = "A health problem not shown here";

// For the top of the page and the slip. "Not on file" is only true when the details came back.
export function whoIs({ state, patient }) {
  const { name, born } = detailsOf(patient);
  const missing = state === "found" ? "not on file" : "not loaded";
  return { name: name || `Name ${missing}`, born: born || `(${missing})` };
}

// ---------------------------------------------------------------- 3. find the gaps

// A clinician can write "no known allergies" in the chart. That is a record, and very different from an empty list.
const NONE_KNOWN = ["716186003", "409137002", "no-known-allergies"];
const saysNoneKnown = (allergy) => (allergy.code?.coding ?? []).some((c) => NONE_KNOWN.includes(c.code));

const isEpinephrinePen = (order) => /epinephrine/i.test(nameOf(order)) && /auto-?injector/i.test(nameOf(order));

// Turns gaps in the record into questions for the visit. It points at the record. It gives no medical advice.
// "text" is for the patient. "slip" is the short version for the front desk.
// "share" holds the lists the patient left off the slip, so the slip never hints at them.
export function findGaps({ person, lists }, share = {}) {
  const gaps = [];
  const left = (type) => share[type] === false;
  const add = (type, title, text, slip) => gaps.push({ type, title, text, slip });

  const allergies = lists.AllergyIntolerance.items.filter((a) => !isPast(a) && !saysNoneKnown(a));
  const pen = !left("MedicationRequest") && lists.MedicationRequest.items.some((o) => !isPast(o) && isEpinephrinePen(o));

  for (const { type, title, words, empty } of [...LISTS].sort(allergyFirst)) {
    const { state } = lists[type];
    if (left(type)) continue;
    if (state === "blocked") {
      add(type, title, `The app was not allowed to read your ${words}, so it cannot tell you what is on file. Ask the clinic.`, "app was not allowed to read this list");
    } else if (state === "failed") {
      add(type, title, `Your ${words} did not load. That is a broken request, not an empty list. Press Try again below.`, "list did not load, contents unknown");
    } else if (type === "AllergyIntolerance" && pen && !allergies.length) {
      add(type, title, `Your record shows no current allergy, but your medicines include an epinephrine auto-injector. That medicine is for emergency treatment of allergic reactions, so the two lists do not fit together. Tell the clinic what you are allergic to.`, "none on file, but the medicines include an epinephrine auto-injector");
    } else if (state === "none") {
      add(type, title, empty, "no records came back");
    } else if (type === "AllergyIntolerance") {
      const silent = allergies.filter((allergy) => !reactionOf(allergy)).length;
      if (silent) add(type, title, `The reaction is not recorded for ${silent} of your ${allergies.length} allergies on file. Tell the clinic what happens to you.`, `reaction not recorded for ${silent} of ${allergies.length} on file`);
    }
  }

  if (person.state === "blocked") {
    add("Patient", "Your details", "The app was not allowed to read your name and contact details. The front desk will have to ask you.", "app was not allowed to read them");
  } else if (person.state === "failed") {
    add("Patient", "Your details", "Your name and contact details did not load. That is a broken request, not a blank record. Press Try again below.", "did not load, contents unknown");
  } else {
    const details = detailsOf(person.patient);
    const missing = ["name", "born", "phone", "address", "language"].filter((field) => !details[field]);
    const words = missing.map((field) => (field === "born" ? "birth date" : field)).join(", ");
    if (words) add("Patient", "Your details", `Not on file: ${words}. Tell the front desk.`, `not on file: ${words}`);
  }
  return gaps;
}

const allergyFirst = (a, b) => (b.type === "AllergyIntolerance") - (a.type === "AllergyIntolerance");

// ---------------------------------------------------------------- 4. ask the patient

const IS_IT_RIGHT = ["Looks right", "Needs a change", "Not sure"];

// The question depends on what came back. With records on the page it asks if they are right.
// With nothing to look at, it asks what the patient knows.
export function questionFor(type, { state }) {
  const found = state === "found";
  if (type === "Patient") {
    return found
      ? { text: "Are your details right?", options: IS_IT_RIGHT }
      : { text: "Is there something the front desk should know, like a new phone number or address?", options: ["Yes", "Nothing to add", "Not sure"] };
  }
  const { askFound, askEmpty, no } = LISTS.find((list) => list.type === type);
  return found ? { text: askFound, options: IS_IT_RIGHT } : { text: askEmpty, options: ["Yes", no, "Not sure"] };
}

// An answer belongs to the question it was given to. When a list loads after all, the question changes,
// so the old answer goes. Otherwise it would stay on the slip while the page asks something else.
export function dropOldAnswers(answers, { person, lists }) {
  for (const [type, { asked }] of Object.entries(answers)) {
    const now = questionFor(type, type === "Patient" ? person : lists[type]);
    if (asked !== now.text) delete answers[type];
  }
}
