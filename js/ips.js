// Makes an International Patient Summary (IPS). That is HL7's standard document for a short health summary.
// https://hl7.org/fhir/uv/ips/STU2.0.1/
//
// The file is a FHIR Bundle. The first entry is a Composition, which works like a table of contents.
// Each section in it points to the records, and the records come after it in the same file.
import { LISTS, NOT_SHOWN, isPast, rowsFor } from "./records.js";

// The sections my app can fill, with their LOINC codes. IPS always needs the first three.
// IPS has no insurance section, so insurance is on the slip only.
const SECTIONS = [
  { type: "MedicationRequest", which: "all", required: true, title: "Medicines", code: "10160-0", display: "History of Medication use Narrative" },
  { type: "AllergyIntolerance", which: "all", required: true, title: "Allergies", code: "48765-2", display: "Allergies and adverse reactions Document" },
  { type: "Condition", which: "current", required: true, title: "Health problems", code: "11450-4", display: "Problem list - Reported" },
  { type: "Condition", which: "past", required: false, title: "Past health problems", code: "11348-0", display: "History of Past illness note" },
  { type: "Immunization", which: "all", required: false, title: "Vaccines", code: "11369-6", display: "History of Immunization note" },
];

export function buildIps({ record, says, share }) {
  const made = record.loadedAt.toISOString();
  const server = record.client.state.serverUrl;
  const patient = copyOf(record.person.patient, record, share);
  const app = { resourceType: "Device", id: crypto.randomUUID(), deviceName: [{ name: "L2 Access Check", type: "user-friendly-name" }] };

  const contents = {
    resourceType: "Composition",
    id: crypto.randomUUID(),
    status: "final",
    type: loinc("60591-5", "Patient summary Document"),
    subject: { reference: addressOf(patient, server) },
    date: made,
    author: [{ reference: "urn:uuid:" + app.id, display: "L2 Access Check" }],
    title: "Patient summary (practice data)",
    section: [],
  };
  const entries = [
    { fullUrl: "urn:uuid:" + contents.id, resource: contents },
    { fullUrl: addressOf(patient, server), resource: patient },
  ];

  for (const wanted of SECTIONS) {
    const items = itemsFor(wanted, record, share);
    if (items.length === 0 && !wanted.required) continue;

    const section = { title: wanted.title, code: loinc(wanted.code, wanted.display) };
    if (items.length > 0) {
      section.text = asHtml(asSentences(wanted.type, items, record, share));
      section.entry = items.map((item) => ({ reference: addressOf(item, server) }));
    } else {
      addWhyEmpty(section, record.lists[wanted.type].state, share[wanted.type] === false);
    }
    contents.section.push(section);
    for (const item of items) entries.push({ fullUrl: addressOf(item, server), resource: copyOf(item, record, share) });
  }

  // The patient's own words get their own section, so nobody thinks they came from the chart.
  if (says.length > 0) {
    contents.section.push({
      title: "What the patient says",
      code: loinc("81338-6", "Patient Goals, preferences, and priorities for care experience"),
      text: asHtml(["Typed by the patient in L2 Access Check. Not verified by a clinic."].concat(says)),
    });
  }
  entries.push({ fullUrl: "urn:uuid:" + app.id, resource: app });

  return {
    resourceType: "Bundle",
    meta: {
      profile: ["http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips"],
      security: [{ system: "http://terminology.hl7.org/CodeSystem/v3-ActReason", code: "HTEST", display: "test health data" }],
    },
    identifier: { system: "urn:ietf:rfc:3986", value: "urn:uuid:" + crypto.randomUUID() },
    type: "document",
    timestamp: made,
    entry: entries,
  };
}

function loinc(code, display) {
  return { coding: [{ system: "http://loinc.org", code: code, display: display }] };
}

// Where a record lives on the server, like https://server/fhir/Condition/456
function addressOf(resource, server) {
  return `${server.replace(/\/$/, "")}/${resource.resourceType}/${resource.id}`;
}

// The records that go in one section. A list the patient left off gives nothing.
function itemsFor(wanted, record, share) {
  if (share[wanted.type] === false) return [];
  const items = record.lists[wanted.type].items;
  if (wanted.which === "current") return items.filter((item) => !isPast(item));
  if (wanted.which === "past") return items.filter((item) => isPast(item));
  return items;
}

// An empty section has to say why it is empty. My app never writes "none known".
// Only a clinician or the patient can say that.
function addWhyEmpty(section, state, leftOff) {
  let code = "unavailable";
  let display = "Unavailable";
  let words = "The server returned no records for this list. This is not a statement that there are none.";
  if (state === "blocked") words = "The app was not allowed to read this list.";
  if (state === "failed") words = "This list did not load.";
  if (state === "found") words = "No current health problems are on file. Past problems are listed below. This is not a statement that there are none.";
  if (leftOff) {
    code = "withheld";
    display = "Information Withheld";
    words = "The patient left this list off.";
  }
  section.text = asHtml([words]);
  section.emptyReason = { coding: [{ system: "http://terminology.hl7.org/CodeSystem/list-empty-reason", code: code, display: display }], text: words };
}

// These fields point to things that are not in the file, like visits, staff and places. So they stay out.
const NOT_IN_FILE = ["meta", "text", "encounter", "requester", "recorder", "asserter", "performer", "location"];

// A record the way the server sent it, without the links that would lead nowhere.
function copyOf(resource, record, share) {
  const copy = { ...resource };
  for (const field of NOT_IN_FILE) delete copy[field];

  // A medicine can say which health problem it is for. If the patient left health problems off, that goes too.
  if (share.Condition === false) {
    delete copy.reasonCode;
    delete copy.reasonReference;
  }
  // The link stays only when that health problem is in the file. If it isn't, I keep the words without the link.
  if (copy.reasonReference) {
    copy.reasonReference = copy.reasonReference.map((link) => {
      if (isInFile(link, record)) return link;
      return { display: link.display || NOT_SHOWN };
    });
  }
  return copy;
}

// A server can write a link in a short way (Condition/456) or as the full address.
function isInFile(link, record) {
  const server = record.client.state.serverUrl;
  return record.lists.Condition.items.some((problem) => {
    return link.reference === "Condition/" + problem.id || link.reference === addressOf(problem, server);
  });
}

// The same columns as the page, with one sentence for each record: "Medicine: Aspirin. Ordered for: not recorded. ..."
function asSentences(type, items, record, share) {
  const columns = LISTS.find((list) => list.type === type).columns;
  const sentences = [];
  for (const values of rowsFor(type, items, record.lists.Condition.items)) {
    const parts = [];
    for (let i = 0; i < columns.length; i++) {
      if (columns[i] === "Ordered for" && share.Condition === false) continue; // it would name a problem the patient left off
      parts.push(`${columns[i]}: ${values[i] || "not recorded"}`);
    }
    sentences.push(parts.join(". "));
  }
  return sentences;
}

// IPS wants every section in words too, as a small piece of HTML.
// Changing & < and > keeps the patient's words from turning into code.
function asHtml(lines) {
  let list = "";
  for (const line of lines) {
    list += "<li>" + line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") + "</li>";
  }
  return { status: "generated", div: `<div xmlns="http://www.w3.org/1999/xhtml"><ul>${list}</ul></div>` };
}
