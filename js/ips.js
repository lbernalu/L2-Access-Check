// Builds an International Patient Summary (IPS), HL7's standard document for a short health summary.
// https://hl7.org/fhir/uv/ips/STU2.0.1/
import { LISTS, NOT_SHOWN, isPast } from "./records.js";

// The IPS sections this app can fill, with their LOINC codes. IPS always requires the first three.
// IPS has no insurance section, so insurance stays on the slip only.
const SECTIONS = [
  { type: "MedicationRequest", title: "Medicines", code: "10160-0", display: "History of Medication use Narrative", required: true },
  { type: "AllergyIntolerance", title: "Allergies", code: "48765-2", display: "Allergies and adverse reactions Document", required: true },
  { type: "Condition", title: "Health problems", code: "11450-4", display: "Problem list - Reported", required: true, keep: (r) => !isPast(r) },
  { type: "Condition", title: "Past health problems", code: "11348-0", display: "History of Past illness note", keep: isPast },
  { type: "Immunization", title: "Vaccines", code: "11369-6", display: "History of Immunization note" },
];

// An empty list is never written as "none known". Only a clinician or the patient can say that.
const WHY_EMPTY = {
  none: ["unavailable", "Unavailable", "The server returned no records for this list. This is not a statement that there are none."],
  blocked: ["unavailable", "Unavailable", "The app was not allowed to read this list."],
  failed: ["unavailable", "Unavailable", "This list did not load."],
  past: ["unavailable", "Unavailable", "No current health problems are on file. Past problems are listed below. This is not a statement that there are none."],
  off: ["withheld", "Information Withheld", "The patient left this list off."],
};

export function buildIps({ record, says, share, id = () => crypto.randomUUID() }) {
  const base = record.client.state.serverUrl.replace(/\/$/, "");
  const urlOf = (resource) => `${base}/${resource.resourceType}/${resource.id}`;
  const now = record.loadedAt.toISOString();
  // Links to the health problems that will be in this file, in both ways a server can write them.
  const problems = share.Condition === false ? [] : record.lists.Condition.items;
  const inFile = new Set(problems.flatMap((problem) => [`Condition/${problem.id}`, urlOf(problem)]));
  const entries = [];
  const sections = [];

  for (const { type, title, code, display, required, keep = () => true } of SECTIONS) {
    const list = record.lists[type];
    const state = share[type] === false ? "off" : list.state;
    const items = state === "found" ? list.items.filter(keep) : [];
    if (!items.length && !required) continue;

    const section = { title, code: { coding: [{ system: "http://loinc.org", code, display }] } };
    if (items.length) {
      section.text = narrative(rowsAsText(type, items, record.lists.Condition.items, share));
      section.entry = items.map((item) => ({ reference: urlOf(item) }));
      entries.push(...items.map((item) => ({ fullUrl: urlOf(item), resource: copy(item, share, inFile) })));
    } else {
      const [reason, name, words] = WHY_EMPTY[state === "found" ? "past" : state];
      section.text = narrative([words]);
      section.emptyReason = { coding: [{ system: "http://terminology.hl7.org/CodeSystem/list-empty-reason", code: reason, display: name }], text: words };
    }
    sections.push(section);
  }

  // The patient's own words go in their own section, so nobody mistakes them for the chart.
  if (says.length) {
    sections.push({
      title: "What the patient says",
      code: { coding: [{ system: "http://loinc.org", code: "81338-6", display: "Patient Goals, preferences, and priorities for care experience" }] },
      text: narrative(["Typed by the patient in L2 Access Check. Not verified by a clinic.", ...says]),
    });
  }

  const patient = copy(record.person.patient, share, inFile);
  const app = { resourceType: "Device", id: id(), deviceName: [{ name: "L2 Access Check", type: "user-friendly-name" }] };
  const document = {
    resourceType: "Composition",
    id: id(),
    status: "final",
    type: { coding: [{ system: "http://loinc.org", code: "60591-5", display: "Patient summary Document" }] },
    subject: { reference: urlOf(patient) },
    date: now,
    author: [{ reference: `urn:uuid:${app.id}`, display: "L2 Access Check" }],
    title: "Patient summary (practice data)",
    section: sections,
  };

  return {
    resourceType: "Bundle",
    meta: {
      profile: ["http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips"],
      security: [{ system: "http://terminology.hl7.org/CodeSystem/v3-ActReason", code: "HTEST", display: "test health data" }],
    },
    identifier: { system: "urn:ietf:rfc:3986", value: `urn:uuid:${id()}` },
    type: "document",
    timestamp: now,
    entry: [
      { fullUrl: `urn:uuid:${document.id}`, resource: document },
      { fullUrl: urlOf(patient), resource: patient },
      ...entries,
      { fullUrl: `urn:uuid:${app.id}`, resource: app },
    ],
  };
}

// The record as the server sent it, minus links to things that are not in the file (visits, staff, places).
// A medicine links to the health problem it was ordered for. The link stays only when that problem is in the file.
// If the list was blocked or did not load, the words stay, without the link.
// If the patient left health problems off, the words go too.
function copy(resource, share, inFile) {
  const { meta, text, encounter, requester, recorder, asserter, performer, location, reasonReference, reasonCode, ...rest } = resource;
  if (share.Condition === false) return rest;
  if (reasonCode) rest.reasonCode = reasonCode;
  if (reasonReference) {
    rest.reasonReference = reasonReference.map((link) => (inFile.has(link.reference) ? link : { display: link.display ?? NOT_SHOWN }));
  }
  return rest;
}

// The same columns as the page, one line of plain words per record.
function rowsAsText(type, items, problems, share) {
  const { columns, rows } = LISTS.find((list) => list.type === type);
  const leaveOut = share.Condition === false ? "Ordered for" : "";
  return rows(items, problems).map((cells) =>
    cells.map((cell, i) => columns[i] !== leaveOut && `${columns[i]}: ${cell || "not recorded"}`).filter(Boolean).join(". "));
}

const safe = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

function narrative(lines) {
  const list = lines.map((line) => `<li>${safe(line)}</li>`).join("");
  return { status: "generated", div: `<div xmlns="http://www.w3.org/1999/xhtml"><ul>${list}</ul></div>` };
}
