// The front desk slip. The slip on the page, the printed slip and the QR code all come from buildSlip(),
// so they always say the same thing.
import { LISTS, detailsOf, findGaps, isPast, nameOf, showDate } from "./records.js";

// "answers" is what the patient typed or picked. "share" says which lists the patient put on the slip.
export function buildSlip({ record, answers, share, short = false }) {
  const { name, born } = detailsOf(record.person.patient);
  const sections = [{ type: "Patient", title: "Your details" }, ...LISTS];
  const onSlip = sections.filter(({ type }) => share[type] !== false);

  return {
    name: name || "Name not on file",
    born: born || "not on file",
    made: record.loadedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
    check: findGaps(record, share).map((gap) => `${gap.title}: ${gap.slip}`),
    says: onSlip.filter(({ type }) => answers[type]?.choice).map(({ type, title }) => {
      const { choice, note } = answers[type];
      return note ? `${title}: ${choice}. "${note}"` : `${title}: ${choice}`;
    }),
    unanswered: onSlip.filter(({ type }) => !answers[type]?.choice).map(({ title }) => title),
    onFile: LISTS.filter(({ type }) => share[type] !== false && record.lists[type].state === "found").map(
      ({ type, title }) => `${title}: ${summaryOf(type, record.lists[type].items, short)}`,
    ),
    leftOff: LISTS.filter(({ type }) => share[type] === false).map(({ title }) => title),
  };
}

function summaryOf(type, items, short) {
  if (type === "Immunization") {
    const given = items.filter((shot) => shot.status !== "not-done");
    return `${given.length} ${given.length === 1 ? "dose" : "doses"}, latest ${showDate(given[0]?.occurrenceDateTime) || "date not recorded"}`;
  }
  const current = items.filter((item) => !isPast(item));
  const past = items.length - current.length;
  const names = short && type !== "AllergyIntolerance" ? "names are on the printed slip" : current.map(nameOf).join("; ");
  return `${current.length} current${current.length ? `. ${names}` : ""}${past ? `. ${past} past, not listed` : ""}`;
}

// The same slip as plain text. This is exactly what a scanner reads from the QR code.
export function slipText(slip) {
  const block = (title, lines) => (lines.length ? ["", title, ...lines.map((line) => `- ${line}`)] : []);
  return [
    "PRACTICE DATA. NOT A REAL PATIENT.",
    `${slip.name}, born ${slip.born}`,
    `L2 Access Check, ${slip.made}`,
    ...block("PLEASE CHECK", slip.check),
    ...block("PATIENT SAYS (not verified)", slip.says),
    ...block("NOT CHECKED BY THE PATIENT YET", slip.unanswered.length ? [slip.unanswered.join(", ")] : []),
    ...block("ON FILE", slip.onFile),
    ...block("LEFT OFF BY THE PATIENT", slip.leftOff.length ? [slip.leftOff.join(", ")] : []),
  ].join("\n");
}

// A code gets harder to scan as it fills up. Past this size, long lists turn into counts.
// If it is still too big there is no code, and the page says to print the slip.
export const QR_LIMIT = 1100;
const sizeOf = (text) => new TextEncoder().encode(text).length;

export function codeText(parts) {
  return [false, true].map((short) => slipText(buildSlip({ ...parts, short }))).find((text) => sizeOf(text) <= QR_LIMIT) ?? null;
}
