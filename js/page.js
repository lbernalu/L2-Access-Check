// Draws the record page: the box at the top, the six parts, the front desk slip and the buttons.
import { LISTS, detailsOf, dropOldAnswers, findGaps, isPast, loadList, loadPatient, questionFor, rowsFor, whoIs } from "./records.js";
import { buildSlip, codeText, oneLine } from "./slip.js";
import { buildIps } from "./ips.js";
import { drawCode } from "./code.js";
import { signInDetails } from "./signin.js";
import { el } from "./el.js";

let record; // what came back from the server
let answers = {}; // what the patient picked and typed, one answer for each part
let share = {}; // a list the patient left off the slip is false here

function $(selector) {
  return document.querySelector(selector);
}

// ---------------------------------------------------------------- when the sign-in did not work

export function showProblem(error) {
  const notSignedIn = error.message.toLowerCase().includes("state"); // the library finds no "state" value in this tab
  let title = "The sign-in did not finish";
  let text = `Nothing was loaded. The sandbox or the browser said: ${error.message}`;
  if (error.message === "no-patient") {
    title = "No patient was chosen";
    text = "The sandbox signed you in but did not say which patient this is. The app does not guess, so nothing was loaded.";
  } else if (error.message === "expired") {
    title = "Your sign-in has ended";
    text = "The server no longer accepts it. Access lasts one hour. Connect again to read the record.";
  } else if (notSignedIn) {
    title = "You are not signed in";
    text = "This page opens after you connect. Start from the first page.";
  }

  for (const part of ["#loading", "#record", "#bar", ".skip", ".top nav"]) $(part).hidden = true;
  $("#signout").hidden = notSignedIn;
  $("#problem").hidden = false;
  $("#problem").replaceChildren(
    el("h1", {}, title),
    el("p", {}, text),
    el("a", { class: "button go", href: "index.html" }, "Go to the start"),
  );
}

// ---------------------------------------------------------------- the record

// app.js calls this once, when the records are here.
export function showRecord(newRecord) {
  record = newRecord;
  const saved = JSON.parse(sessionStorage.getItem(savedName())); // there after a reload, null the first time
  if (saved) {
    answers = saved.answers;
    share = saved.share;
  }
  drawShareBoxes();
  drawPage();
  $("#loading").hidden = true;
  $("#record").hidden = false;
  $("#bar").hidden = false;
  $("#who").focus(); // tells a screen reader that the record is here
}

// Draws everything. It runs when the records are here, and again after every "Try again".
function drawPage() {
  dropOldAnswers(answers, record);
  const who = whoIs(record.person);
  const when = record.loadedAt.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" });
  $("#who").textContent = `${who.name}, born ${who.born}`;
  $("#when").textContent = `Practice data. Read from the SMART Health IT sandbox on ${when}`;

  const canSave = record.person.state === "found";
  $("#save").disabled = !canSave;
  $("#saved").textContent = canSave ? "" : "The IPS file needs your name and birth date, and the app did not get them.";

  drawGaps();
  $("#form").replaceChildren(detailsSection());
  for (let i = 0; i < LISTS.length; i++) $("#form").append(listSection(LISTS[i], i + 2)); // part 1 is "Your details"
  changed();
  $("#signin-body").replaceChildren(...signInDetails(record));
}

// The box named "Ask about these first".
function drawGaps() {
  $("#gaps").replaceChildren();
  for (const gap of findGaps(record)) {
    $("#gaps").append(el("li", {}, el("strong", {}, gap.title), el("span", {}, gap.text)));
  }
  if ($("#gaps").children.length === 0) {
    $("#gaps").append(el("li", {}, el("span", {}, "None of these lists came back empty. Still check that each one is right.")));
  }
}

// Runs after every answer. The answers stay in this tab and are gone when it closes.
function changed() {
  sessionStorage.setItem(savedName(), JSON.stringify({ answers: answers, share: share }));
  drawSlip();
}

function savedName() {
  return "l2-access-check:" + record.client.patient.id;
}

// Asks the server for one part again.
async function tryAgain(type) {
  try {
    if (type === "Patient") record.person = await loadPatient(record.client);
    else record.lists[type] = await loadList(record.client, type);
  } catch (error) {
    showProblem(error);
    return;
  }
  drawPage();
  $("#list-" + type + " h2").focus();
}

// ---------------------------------------------------------------- the six parts

// Part 1: name, birth date, phone, address and language.
function detailsSection() {
  const { state, patient } = record.person;
  const found = state === "found";
  const part = el("section", { class: "part", id: "list-Patient" });
  part.append(heading(1, "Your details", found ? "1 record came back" : STATUS[state], !found));

  if (found) {
    const details = detailsOf(patient);
    const list = el("dl", {});
    list.append(el("div", {}, el("dt", {}, "Name"), cell("dd", details.name)));
    list.append(el("div", {}, el("dt", {}, "Birth date"), cell("dd", details.born)));
    list.append(el("div", {}, el("dt", {}, "Phone"), cell("dd", details.phone)));
    list.append(el("div", {}, el("dt", {}, "Address"), cell("dd", details.address)));
    list.append(el("div", {}, el("dt", {}, "Language"), cell("dd", details.language)));
    part.append(list);
  } else {
    part.append(el("p", { class: "missing" }, whyMissing(state, "details")));
  }
  if (state === "failed") part.append(tryAgainButton("Patient"));
  part.append(el("p", { class: "small" }, `Need an interpreter? This app does not look that up. Pick ${found ? "Needs a change" : "Yes"} and write it down.`));
  part.append(question("Patient", record.person));
  return part;
}

// Parts 2 to 6: one list each.
function listSection(list, number) {
  const { state, items, leftOut } = record.lists[list.type];
  const current = items.filter((item) => !isPast(item));
  const past = items.filter((item) => isPast(item));

  let status = STATUS[state];
  if (state === "found") status = items.length === 1 ? "1 record came back" : `${items.length} records came back`;
  if (past.length > 0) status += `, ${past.length} past`;

  const part = el("section", { class: "part", id: "list-" + list.type });
  part.append(heading(number, list.title, status, state !== "found"));
  if (state === "none") part.append(el("p", { class: "missing" }, list.empty));
  if (state === "blocked" || state === "failed") part.append(el("p", { class: "missing" }, whyMissing(state, list.words)));
  if (state === "failed") part.append(tryAgainButton(list.type));
  if (current.length > 0) part.append(table(list, current));
  if (state === "found" && current.length === 0) part.append(el("p", {}, "Nothing current is on file."));
  if (past.length > 0) part.append(el("details", {}, el("summary", {}, `Show ${past.length} past`), table(list, past)));
  if (leftOut > 0) part.append(el("p", { class: "small" }, `${leftOut} left out, because the chart marks them as mistakes or they are not about you.`));
  part.append(question(list.type, record.lists[list.type]));
  return part;
}

// What the page says when there is nothing to show. "Not allowed" and "did not load" are never the same as empty.
const STATUS = { none: "No records came back", blocked: "Not allowed to read", failed: "Did not load" };

function whyMissing(state, words) {
  if (state === "blocked") return `The app does not have permission to read your ${words}, so it did not get them. There may be something on file.`;
  return `Your ${words} did not load. There may be something on file.`;
}

function heading(number, title, status, isGap) {
  return el("header", {},
    el("h2", { tabindex: "-1" }, el("span", { class: "number", "aria-hidden": "true" }, String(number)), title),
    el("p", { class: isGap ? "status gap" : "status" }, status),
  );
}

function tryAgainButton(type) {
  const button = el("button", { type: "button" }, "Try again");
  button.addEventListener("click", () => tryAgain(type));
  return button;
}

function table(list, items) {
  const head = el("tr", {});
  for (const name of list.columns) head.append(el("th", { scope: "col" }, name));

  const body = el("tbody", {});
  for (const values of rowsFor(list.type, items, record.lists.Condition.items)) {
    const row = el("tr", {});
    for (const value of values) row.append(cell("td", value));
    body.append(row);
  }
  return el("table", {}, el("caption", { class: "hidden" }, list.title), el("thead", {}, head), body);
}

// One value on the page. An empty one says "Not recorded".
function cell(tag, value) {
  if (value) return el(tag, {}, value);
  return el(tag, { class: "blank" }, "Not recorded");
}

// One question with its choices. "Yes" and "Needs a change" also open a box for a short note.
// The answer is saved in this tab and shown on the slip. It is never sent to the server.
function question(type, cameBack) {
  const { text, options } = questionFor(type, cameBack);
  const answer = answers[type] || { choice: "", note: "" };

  const note = el("input", { type: "text", maxlength: "120", value: answer.note, autocomplete: "off" });
  note.addEventListener("input", () => {
    answers[type].note = note.value.trim();
    changed();
  });
  const noteBox = el("label", { class: "note" }, "What should the clinic know?", note);
  noteBox.hidden = !wantsNote(answer.choice);

  const choices = el("div", { class: "choices" });
  for (const choice of options) {
    const button = el("input", { type: "radio", name: "answer-" + type, value: choice });
    button.checked = choice === answer.choice;
    button.addEventListener("change", () => {
      answers[type] = { asked: text, choice: choice, note: wantsNote(choice) ? note.value.trim() : "" };
      noteBox.hidden = !wantsNote(choice);
      changed();
    });
    choices.append(el("label", {}, button, el("span", {}, choice)));
  }
  return el("fieldset", { class: "ask" }, el("legend", {}, text), choices, noteBox);
}

function wantsNote(choice) {
  return choice === "Yes" || choice === "Needs a change";
}

// ---------------------------------------------------------------- the front desk slip

// Draws the words on the slip, the QR code and the text a scanner reads.
function drawSlip() {
  const slip = buildSlip({ record, answers, share });
  const text = codeText({ record, answers, share }); // null when the slip is too long for a code

  const total = LISTS.length + 1 - slip.leftOff.length;
  const progress = `${total - slip.unanswered.length} of ${total} checked`;
  $("#progress").textContent = progress;
  $("#bar-progress").textContent = progress;

  $("#slip-text").replaceChildren(el("p", { class: "name" }, slip.name), el("p", {}, `Born ${slip.born}`));
  addGroup("Please check", slip.check);
  addGroup("Patient says (not verified)", slip.says);
  addGroup("Not checked by the patient yet", oneLine(slip.unanswered));
  addGroup("On file", slip.onFile);
  addGroup("Left off by the patient", oneLine(slip.leftOff));
  $("#slip-text").append(el("p", { class: "small" }, `L2 Access Check, ${slip.made}. Practice data. Not a real patient.`));

  if (text) $("#code").replaceChildren(drawCode(text));
  else $("#code").replaceChildren(el("p", {}, "This slip is too long for a code. Print it instead."));
  $("#scanner-text").textContent = text || "";
}

function addGroup(title, lines) {
  if (lines.length === 0) return;
  const list = el("ul", {});
  for (const line of lines) list.append(el("li", {}, line));
  $("#slip-text").append(el("h3", {}, title), list);
}

// One box for each list. The patient can take a list off the slip.
function drawShareBoxes() {
  for (const list of LISTS) {
    const box = el("input", { type: "checkbox" });
    box.checked = share[list.type] !== false;
    box.addEventListener("change", () => {
      share[list.type] = box.checked;
      changed();
    });
    $("#share").append(el("label", {}, box, el("span", {}, list.title)));
  }
}

// ---------------------------------------------------------------- the buttons

$("#print").addEventListener("click", () => window.print());

// Saves the record as an IPS file. ips.js makes the content.
$("#save").addEventListener("click", () => {
  const says = buildSlip({ record, answers, share }).says;
  const text = JSON.stringify(buildIps({ record, says, share }), null, 2);
  const address = URL.createObjectURL(new Blob([text], { type: "application/fhir+json" }));
  el("a", { download: "visit-summary-ips.json", href: address }).click();
  setTimeout(() => URL.revokeObjectURL(address), 60000); // free the memory after a minute
  $("#saved").textContent = "Your browser is saving visit-summary-ips.json.";
});

// Signing out removes the token and the patient's answers from this tab.
// replace() also takes this page out of the tab's history, so Back can't bring the record up again.
$("#signout").addEventListener("click", () => {
  sessionStorage.clear();
  location.replace("index.html");
});
