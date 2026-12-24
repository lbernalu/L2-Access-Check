// The front desk slip. The slip on the page, the printed slip and the QR code all come from buildSlip(),
// so they never disagree. When the slip is too long for a code, the code gets a shorter version.
import { LISTS, findGaps, isPast, nameOf, showDate, whoIs } from "./records.js";

// "answers" is what the patient picked and typed. In "share", a list the patient left off is false.
// "short" makes a smaller slip, for when the QR code would get too full.
export function buildSlip({ record, answers, share, short = false }) {
  const who = whoIs(record.person);
  const slip = {
    name: who.name,
    born: who.born,
    made: record.loadedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
    check: [], // what to ask about first
    says: [], // what the patient answered
    unanswered: [], // parts with no answer yet
    onFile: [], // one short line for each list with records
    leftOff: [], // lists the patient left off
  };

  for (const gap of findGaps(record, share)) slip.check.push(`${gap.title}: ${gap.slip}`);

  addAnswer(slip, "Your details", answers.Patient);
  for (const list of LISTS) {
    if (share[list.type] === false) {
      slip.leftOff.push(list.title);
      continue; // nothing else about this list goes on the slip
    }
    addAnswer(slip, list.title, answers[list.type]);
    const { state, items } = record.lists[list.type];
    if (state === "found") slip.onFile.push(`${list.title}: ${summaryOf(list.type, items, short)}`);
  }
  return slip;
}

function addAnswer(slip, title, answer) {
  if (!answer || !answer.choice) slip.unanswered.push(title);
  else if (answer.note) slip.says.push(`${title}: ${answer.choice}. "${answer.note}"`);
  else slip.says.push(`${title}: ${answer.choice}`);
}

// One line about a list, like "2 current. Aspirin; Albuterol inhaler. 1 past, not listed".
function summaryOf(type, items, short) {
  if (type === "Immunization") {
    const given = items.filter((shot) => shot.status !== "not-done");
    const latest = given.length > 0 ? showDate(given[0].occurrenceDateTime) : ""; // the newest is first
    return `${given.length} ${given.length === 1 ? "dose" : "doses"}, latest ${latest || "date not recorded"}`;
  }
  const current = items.filter((item) => !isPast(item));
  const past = items.length - current.length;
  let text = `${current.length} current`;
  if (current.length > 0) {
    // Even on the short slip, allergies keep their names.
    if (short && type !== "AllergyIntolerance") text += ". names are on the printed slip";
    else text += ". " + current.map(nameOf).join("; ");
  }
  if (past > 0) text += `. ${past} past, not listed`;
  return text;
}

// The same slip as plain text. This is exactly what a scanner reads from the QR code.
export function slipText(slip) {
  const lines = ["PRACTICE DATA. NOT A REAL PATIENT.", `${slip.name}, born ${slip.born}`, `L2 Access Check, ${slip.made}`];
  addGroup(lines, "PLEASE CHECK", slip.check);
  addGroup(lines, "PATIENT SAYS (not verified)", slip.says);
  addGroup(lines, "NOT CHECKED BY THE PATIENT YET", oneLine(slip.unanswered));
  addGroup(lines, "ON FILE", slip.onFile);
  addGroup(lines, "LEFT OFF BY THE PATIENT", oneLine(slip.leftOff));
  return lines.join("\n");
}

function addGroup(lines, title, items) {
  if (items.length === 0) return;
  lines.push("", title);
  for (const item of items) lines.push("- " + item);
}

// ["Allergies", "Vaccines"] becomes ["Allergies, Vaccines"]. An empty list stays empty.
export function oneLine(titles) {
  if (titles.length === 0) return [];
  return [titles.join(", ")];
}

// A QR code gets harder to scan when it holds more text. Past this size I use the short slip.
// If that is still too big there is no code, and the page says to print the slip.
export const QR_LIMIT = 1100;

export function codeText({ record, answers, share }) {
  const full = slipText(buildSlip({ record, answers, share }));
  if (sizeOf(full) <= QR_LIMIT) return full;
  const short = slipText(buildSlip({ record, answers, share, short: true }));
  if (sizeOf(short) <= QR_LIMIT) return short;
  return null;
}

// Letters like é take more than one byte, so I count bytes and not letters.
function sizeOf(text) {
  return new TextEncoder().encode(text).length;
}
