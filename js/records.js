// Reads the patient's records and sorts out what came back.
// Nothing in this file touches the page, so I can test it without a browser (tests/records.test.mjs).

// The five lists on the page. "type" is the name of the FHIR resource.
// Every record in these lists points back to the same Patient. The field that does it is called
// patient, subject or beneficiary. It depends on the resource.
export const LISTS = [
  {
    type: "Coverage",
    title: "Insurance",
    words: "insurance",
    columns: ["Plan", "Status", "Ends"],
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
    empty: "No vaccine records came back. That does not mean you had none. Bring your vaccine card if you have one.",
    askFound: "Is this list right?",
    askEmpty: "Have you had vaccines the clinic should know about?",
    no: "None that I know of",
  },
];

// ---------------------------------------------------------------- 1. ask the server

// I only ask for what a front desk checks. The full Patient record also has Social Security,
// license and passport numbers. With _elements the server leaves those out.
const PATIENT_FIELDS = "name,birthDate,telecom,address,communication";

// Stop waiting for an answer after 20 seconds (20000 milliseconds).
// Without this, the page could wait forever.
const WAIT = 20000;

// "client" comes from FHIR.oauth2.ready(). It knows the server, the patient's ID and the access token.
// "state" says what happened. It uses the same words as loadList() below.

// Asks for the patient's own details: GET Patient/<id>
export async function loadPatient(client) {
  if (!canRead(client, "Patient", "r")) return { state: "blocked" };
  try {
    const url = "Patient/" + client.patient.id + "?_elements=" + PATIENT_FIELDS;
    const patient = await client.request({ url: url, signal: AbortSignal.timeout(WAIT) });
    return { state: "found", patient: patient };
  } catch (error) {
    return { state: outcomeOf(error) };
  }
}

// Asks for one list of this patient's records: GET <type>?patient=<id>
// I keep four outcomes apart, because they mean four different things:
//   found    records came back
//   none     the server answered and the list was empty
//   blocked  my app has no permission for this list
//   failed   the request broke, so nobody knows what is on file
export async function loadList(client, type) {
  if (!canRead(client, type, "s")) return { state: "blocked", items: [], leftOut: 0 };
  try {
    const url = type + "?patient=" + client.patient.id;
    const pages = await client.request({ url: url, signal: AbortSignal.timeout(WAIT) }, { pageLimit: 0 });
    const records = recordsIn(pages, type);

    // Keep the records about this patient. Leave out the ones the chart marks as a mistake.
    const items = [];
    for (const record of records) {
      if (isAbout(record, client.patient.id) && !isMistake(record)) items.push(record);
    }
    return { state: items.length > 0 ? "found" : "none", items: items, leftOut: records.length - items.length };
  } catch (error) {
    return { state: outcomeOf(error), items: [], leftOut: 0 };
  }
}

// Asks for the patient and the five lists at the same time, and waits until all six are back.
export async function loadRecord(client) {
  const requests = [loadPatient(client)];
  for (const list of LISTS) requests.push(loadList(client, list.type));
  const answers = await Promise.all(requests);

  const lists = {};
  for (let i = 0; i < LISTS.length; i++) lists[LISTS[i].type] = answers[i + 1]; // answers[0] is the patient
  return { client: client, person: answers[0], lists: lists, loadedAt: new Date() };
}

// The server can send a long list in pages. pageLimit: 0 (above) tells the library to get all of them.
// This puts the records from every page in one list, with the newest first.
function recordsIn(pages, type) {
  const records = [];
  for (const page of pages) {
    for (const entry of page.entry || []) {
      const record = entry.resource;
      if (record && record.resourceType === type) records.push(record);
    }
  }
  return records.sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
}

// Did the server give my app this permission? "r" is read one record, "s" is search a list.
// A server can give less than I asked for. It can write a permission in a new way or an old way:
//   patient/Condition.rs   or   patient/Condition.read
export function canRead(client, type, letter) {
  const granted = client.state.tokenResponse.scope || "";
  for (const scope of granted.split(" ")) {
    const [who, what] = scope.split("?")[0].split("/"); // "patient" and "Condition.rs"
    if (who !== "patient" || !what) continue;
    const [resource, actions = ""] = what.split("."); // "Condition" and "rs"
    if (resource !== type && resource !== "*") continue;
    if (actions === "read" || actions === "*") return true;
    if (actions !== "write" && actions.includes(letter)) return true;
  }
  return false;
}

// Turns a broken request into an outcome.
function outcomeOf(error) {
  // 401 means the server doesn't accept the token anymore. Trying again can't help, so the whole page says so.
  if (error.status === 401) throw new Error("expired");
  console.error(error);
  if (error.status === 403) return "blocked";
  return "failed";
}

// Is this record about the patient who signed in? My app never shows a record that belongs to someone else.
function isAbout(record, patientId) {
  const owner = record.patient || record.subject || record.beneficiary;
  if (!owner || !owner.reference) return false;
  const afterPatient = owner.reference.split("Patient/")[1] || ""; // "Patient/123" becomes "123"
  return afterPatient.split("/")[0] === patientId;
}

// Does the chart itself say that this entry is wrong?
function isMistake(record) {
  const checked = codeOf(record.verificationStatus);
  if (record.status === "entered-in-error") return true;
  return checked === "entered-in-error" || checked === "refuted";
}

// ---------------------------------------------------------------- 2. read one record

// FHIR keeps a coded value like this: { text: "Peanut", coding: [{ code: "256349002", display: "Peanut" }] }
// Any part of it can be missing. codeOf() gets the code and textOf() gets the words.
function codeOf(concept) {
  return concept?.coding?.[0]?.code;
}

function textOf(concept) {
  if (concept?.text) return concept.text;
  const withWords = concept?.coding?.find((coding) => coding.display);
  return withWords ? withWords.display : "";
}

// Allergies and health problems keep their status in "clinicalStatus". The other lists keep it in "status".
function statusCode(record) {
  return codeOf(record.clinicalStatus) || record.status || "";
}

// "on-hold" becomes "On hold".
export function statusOf(record) {
  const words = statusCode(record).replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const PAST = ["stopped", "completed", "cancelled", "inactive", "remission", "resolved"];

export function isPast(record) {
  if (record.resourceType === "Immunization") return false; // "completed" only means the shot was given
  return PAST.includes(statusCode(record));
}

// Each resource keeps its date in a different field.
function dateOf(record) {
  return record.occurrenceDateTime || record.authoredOn || record.onsetDateTime || record.recordedDate || "";
}

// Looks for a name in every place a record can keep one.
export function nameOf(record) {
  let name = textOf(record.code || record.medicationCodeableConcept || record.vaccineCode);
  if (!name && record.medicationReference) name = record.medicationReference.display;
  for (const payor of record.payor || []) {
    if (!name) name = payor.display;
  }
  if (!name) name = textOf(record.type);
  if (!name) name = "Name not recorded";

  // Some names end with a tag from the code system, like "Viral sinusitis (disorder)". I take the tag off.
  for (const tag of [" (disorder)", " (finding)", " (situation)", " (procedure)"]) {
    if (name.endsWith(tag)) name = name.replace(tag, "");
  }
  if (record.doNotPerform) return "Do not take: " + name;
  return name;
}

// What happens when the patient meets the allergen, like "Hives, Wheezing".
function reactionOf(allergy) {
  const words = [];
  for (const reaction of allergy.reaction || []) {
    for (const sign of reaction.manifestation || []) {
      if (textOf(sign)) words.push(textOf(sign));
    }
  }
  return words.join(", ");
}

// A medicine can link to a health problem that did not load or was left out. That is not the same as "not recorded".
export const NOT_SHOWN = "A health problem not shown here";

// Follows the link from a medicine order to the health problem it was ordered for.
function reasonOf(order, problems) {
  const reasons = [];
  for (const link of order.reasonReference || []) {
    const id = (link.reference || "").split("/").pop(); // "Condition/456" becomes "456"
    const problem = problems.find((p) => p.id === id);
    if (problem) reasons.push(nameOf(problem));
    else reasons.push(link.display || NOT_SHOWN);
  }
  for (const reason of order.reasonCode || []) {
    if (textOf(reason)) reasons.push(textOf(reason));
  }
  return reasons.join(", ");
}

// The rows of a table, one value for each column in LISTS. An empty value shows as "Not recorded".
export function rowsFor(type, items, problems) {
  if (type === "Immunization") return vaccineRows(items);
  const rows = [];
  for (const item of items) {
    if (type === "Coverage") rows.push([nameOf(item), statusOf(item), showDate(item.period?.end)]);
    if (type === "AllergyIntolerance") rows.push([nameOf(item), reactionOf(item), showDate(item.recordedDate)]);
    if (type === "MedicationRequest") rows.push([nameOf(item), reasonOf(item, problems), showDate(item.authoredOn)]);
    if (type === "Condition") rows.push([nameOf(item), statusOf(item), showDate(item.onsetDateTime || item.recordedDate)]);
  }
  return rows;
}

// Seven flu shots become one line, with the number of doses and the latest date.
// A shot marked "not done" gets its own line, so it never counts as a dose.
function vaccineRows(shots) {
  const lines = [];
  for (const shot of shots) {
    const name = nameOf(shot);
    const given = shot.status !== "not-done";
    const line = lines.find((l) => l.name === name && l.given === given);
    if (line) line.doses += 1;
    else lines.push({ name: name, given: given, doses: 1, latest: showDate(shot.occurrenceDateTime) }); // the newest is first
  }
  return lines.map((line) => [line.name, line.given ? String(line.doses) : "Not given", line.latest]);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "1977-11-01T03:39:04+00:00" becomes "Nov 1, 1977". I read the date the way it is written, so a time zone can't change the day.
export function showDate(value) {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  const name = MONTHS[Number(month) - 1];
  if (!name) return year; // some dates only have a year
  if (!day) return name + " " + year; // or a month and a year
  return name + " " + Number(day) + ", " + year;
}

// The patient's name, birth date and contact details. Anything that is missing stays empty.
export function detailsOf(patient) {
  const { name = [], address = [], telecom = [], communication = [], birthDate } = patient || {};
  const official = name.find((n) => n.use === "official") || name[0] || {};
  const home = address[0] || {};
  const phone = telecom.find((t) => t.system === "phone" && t.value);
  const languages = communication.map((c) => textOf(c.language));
  return {
    name: official.text || join([official.prefix, official.given, official.family], " "),
    born: showDate(birthDate),
    phone: phone ? phone.value : "",
    address: home.text || join([home.line, home.city, home.state, home.postalCode], ", "),
    language: join(languages, ", "),
  };
}

// Puts the parts together and skips the ones that are missing. Some parts are lists, like first and middle name.
function join(parts, between) {
  return parts.flat().filter(Boolean).join(between);
}

// For the top of the page and the slip. "Not on file" is only true when the details came back.
export function whoIs(person) {
  const details = detailsOf(person.patient);
  const missing = person.state === "found" ? "not on file" : "not loaded";
  return {
    name: details.name || "Name " + missing,
    born: details.born || "(" + missing + ")",
  };
}

// ---------------------------------------------------------------- 3. find the gaps

// Finds what is missing and turns it into something to ask about at the visit. It gives no medical advice.
// "text" is for the patient. "slip" is the short version for the front desk.
// "share" says which lists the patient left off the slip, so the slip never hints at them.
export function findGaps(record, share = {}) {
  const gaps = [];
  const allergies = LISTS.filter((list) => list.type === "AllergyIntolerance");
  const others = LISTS.filter((list) => list.type !== "AllergyIntolerance");
  for (const list of allergies.concat(others)) { // allergies go first
    if (share[list.type] === false) continue;
    const gap = gapInList(list, record.lists, share);
    if (gap) gaps.push({ type: list.type, title: list.title, text: gap.text, slip: gap.slip });
  }
  const gap = gapInDetails(record.person);
  if (gap) gaps.push({ type: "Patient", title: "Your details", text: gap.text, slip: gap.slip });
  return gaps;
}

function gapInList(list, lists, share) {
  const state = lists[list.type].state;
  if (state === "blocked") {
    return {
      text: `The app was not allowed to read your ${list.words}, so it cannot tell you what is on file. Ask the clinic.`,
      slip: "app was not allowed to read this list",
    };
  }
  if (state === "failed") {
    return {
      text: `Your ${list.words} did not load. That is a broken request, not an empty list. Press Try again below.`,
      slip: "list did not load, contents unknown",
    };
  }
  if (list.type === "AllergyIntolerance") return gapInAllergies(list, lists, share);
  if (state === "none") return { text: list.empty, slip: "no records came back" };
  return null;
}

// This compares two lists. An epinephrine auto-injector is for emergency allergic reactions.
// If one is on file and no current allergy is, the two lists don't fit together.
function gapInAllergies(list, lists, share) {
  const current = lists.AllergyIntolerance.items.filter((a) => !isPast(a) && !saysNoneKnown(a));
  const hasPen = lists.MedicationRequest.items.some((order) => !isPast(order) && isEpinephrinePen(order));
  if (hasPen && current.length === 0 && share.MedicationRequest !== false) {
    return {
      text: "Your record shows no current allergy, but your medicines include an epinephrine auto-injector. That medicine is for emergency treatment of allergic reactions, so the two lists do not fit together. Tell the clinic what you are allergic to.",
      slip: "none on file, but the medicines include an epinephrine auto-injector",
    };
  }
  if (lists.AllergyIntolerance.state === "none") return { text: list.empty, slip: "no records came back" };

  const noReaction = current.filter((a) => !reactionOf(a)).length;
  if (noReaction === 0) return null;
  return {
    text: `The reaction is not recorded for ${noReaction} of your ${current.length} allergies on file. Tell the clinic what happens to you.`,
    slip: `reaction not recorded for ${noReaction} of ${current.length} on file`,
  };
}

// A clinician can write "no known allergies" in the chart. That is a record, and very different from an empty list.
const NONE_KNOWN = ["716186003", "409137002", "no-known-allergies"];

function saysNoneKnown(allergy) {
  const codings = allergy.code?.coding || [];
  return codings.some((coding) => NONE_KNOWN.includes(coding.code));
}

function isEpinephrinePen(order) {
  const name = nameOf(order).toLowerCase();
  return name.includes("epinephrine") && (name.includes("auto-injector") || name.includes("autoinjector"));
}

function gapInDetails(person) {
  if (person.state === "blocked") {
    return {
      text: "The app was not allowed to read your name and contact details. The front desk will have to ask you.",
      slip: "app was not allowed to read them",
    };
  }
  if (person.state === "failed") {
    return {
      text: "Your name and contact details did not load. That is a broken request, not a blank record. Press Try again below.",
      slip: "did not load, contents unknown",
    };
  }
  const details = detailsOf(person.patient);
  const missing = [];
  if (!details.name) missing.push("name");
  if (!details.born) missing.push("birth date");
  if (!details.phone) missing.push("phone");
  if (!details.address) missing.push("address");
  if (!details.language) missing.push("language");
  if (missing.length === 0) return null;
  return { text: `Not on file: ${missing.join(", ")}. Tell the front desk.`, slip: `not on file: ${missing.join(", ")}` };
}

// ---------------------------------------------------------------- 4. ask the patient

const IS_IT_RIGHT = ["Looks right", "Needs a change", "Not sure"];

// The question depends on what came back. With records on the page, I ask if they are right.
// With nothing to look at, I ask what the patient knows.
export function questionFor(type, cameBack) {
  const found = cameBack.state === "found";
  if (type === "Patient") {
    if (found) return { text: "Are your details right?", options: IS_IT_RIGHT };
    return { text: "Is there something the front desk should know, like a new phone number or address?", options: ["Yes", "Nothing to add", "Not sure"] };
  }
  const list = LISTS.find((l) => l.type === type);
  if (found) return { text: list.askFound, options: IS_IT_RIGHT };
  return { text: list.askEmpty, options: ["Yes", list.no, "Not sure"] };
}

// An answer belongs to the question it was given to. After "Try again" the question can change, so the old answer goes.
// If it stayed, the slip would show an answer to a question that is not on the page anymore.
export function dropOldAnswers(answers, record) {
  for (const type of Object.keys(answers)) {
    const cameBack = type === "Patient" ? record.person : record.lists[type];
    if (answers[type].asked !== questionFor(type, cameBack).text) delete answers[type];
  }
}
