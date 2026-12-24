// Draws the page. Text from the server always goes in as text, never as HTML, so a record cannot run code here.
import { LISTS, detailsOf, dropOldAnswers, findGaps, isPast, loadList, loadPatient, questionFor, whoIs } from "./records.js";
import { buildSlip, codeText } from "./slip.js";
import { buildIps } from "./ips.js";
import { drawCode } from "./code.js";
import { signInDetails } from "./signin.js";

const $ = (selector) => document.querySelector(selector);

// el("p", { class: "note" }, "Hello") makes <p class="note">Hello</p>
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, "");
    else if (value !== false) node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((child) => child));
  return node;
}

// ---------------------------------------------------------------- when the sign-in did not work

export function showProblem(error) {
  const notSignedIn = /state/i.test(error.message);
  const [title, text] = {
    "no-patient": ["No patient was chosen", "The sandbox signed you in but did not say which patient this is. The app does not guess, so nothing was loaded."],
    expired: ["Your sign-in has ended", "The server no longer accepts it. Access lasts one hour. Connect again to read the record."],
  }[error.message] ?? (notSignedIn
    ? ["You are not signed in", "This page opens after you connect. Start from the first page."]
    : ["The sign-in did not finish", `Nothing was loaded. The sandbox or the browser said: ${error.message}`]);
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

export function showRecord(record) {
  const saved = `l2-access-check:${record.client.patient.id}`;
  const state = JSON.parse(sessionStorage.getItem(saved)) ?? { answers: {}, share: {} };
  const changed = () => {
    sessionStorage.setItem(saved, JSON.stringify(state)); // this tab only, gone when it closes
    drawSlip(record, state, changed);
  };
  const again = async (type) => {
    try {
      if (type === "Patient") record.person = await loadPatient(record.client);
      else record.lists[type] = await loadList(record.client, type);
    } catch (error) {
      return showProblem(error);
    }
    draw();
    $(`#list-${type} h2`).focus();
  };

  // Runs when the record is here, and once more after every "Try again".
  const draw = () => {
    dropOldAnswers(state.answers, record);
    const { name, born } = whoIs(record.person);
    $("#who").textContent = `${name}, born ${born}`;
    $("#when").textContent = `Practice data. Read from the SMART Health IT sandbox on ${record.loadedAt.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })}`;
    $("#saved").textContent = record.person.state === "found" ? "" : "The IPS file needs your name and birth date, and the app did not get them.";

    const gaps = findGaps(record);
    $("#gaps").replaceChildren(
      ...(gaps.length
        ? gaps.map((gap) => el("li", {}, el("strong", {}, gap.title), el("span", {}, gap.text)))
        : [el("li", {}, el("span", {}, "None of these lists came back empty. Still check that each one is right."))]),
    );

    $("#form").replaceChildren(
      detailsSection(record.person, state, changed, again),
      ...LISTS.map((list, i) => listSection(list, i + 2, record, state, changed, again)),
    );
    changed();
    $("#signin-body").replaceChildren(...signInDetails(record));
  };

  draw();
  $("#loading").hidden = true;
  $("#record").hidden = false;
  $("#bar").hidden = false;
  $("#who").focus(); // tells a screen reader that the record is here
}

// What the page says when there is nothing to show. "Not allowed" and "did not load" are never the same as empty.
const STATUS = { none: "No records came back", blocked: "Not allowed to read", failed: "Did not load" };
const whyMissing = (outcome, words) => ({
  blocked: `The app does not have permission to read your ${words}, so it did not get them. There may be something on file.`,
  failed: `Your ${words} did not load. There may be something on file.`,
})[outcome];
const tryAgain = (outcome, onclick) => outcome === "failed" && el("button", { type: "button", onclick }, "Try again");

function detailsSection(person, state, changed, again) {
  const found = person.state === "found";
  const d = detailsOf(person.patient);
  const rows = [["Name", d.name], ["Birth date", d.born], ["Phone", d.phone], ["Address", d.address], ["Language", d.language]];
  return el("section", { class: "part", id: "list-Patient" },
    heading(1, "Your details", found ? "1 record came back" : STATUS[person.state], !found),
    found
      ? el("dl", {}, rows.map(([label, value]) => el("div", {}, el("dt", {}, label), el("dd", value ? {} : { class: "blank" }, value || "Not recorded"))))
      : el("p", { class: "missing" }, whyMissing(person.state, "details")),
    tryAgain(person.state, () => again("Patient")),
    el("p", { class: "small" }, `Need an interpreter? This app does not look that up. Pick ${found ? "Needs a change" : "Yes"} and write it down.`),
    question("Patient", person, state, changed),
  );
}

function listSection(list, number, record, state, changed, again) {
  const { type, title, words, empty } = list;
  const { state: outcome, items, leftOut } = record.lists[type];
  const now = items.filter((item) => !isPast(item));
  const past = items.filter(isPast);
  const count = `${items.length} ${items.length === 1 ? "record" : "records"} came back`;

  const status = outcome === "found" ? (past.length ? `${count}, ${past.length} past` : count) : STATUS[outcome];
  const message = outcome === "none" ? empty : whyMissing(outcome, words);

  return el("section", { class: "part", id: `list-${type}` },
    heading(number, title, status, outcome !== "found"),
    message && el("p", { class: "missing" }, message),
    tryAgain(outcome, () => again(type)),
    now.length > 0 && table(list, now, record),
    outcome === "found" && !now.length && el("p", {}, "Nothing current is on file."),
    past.length > 0 && el("details", {}, el("summary", {}, `Show ${past.length} past`), table(list, past, record)),
    leftOut > 0 && el("p", { class: "small" }, `${leftOut} left out, because the chart marks them as mistakes or they are not about you.`),
    question(type, record.lists[type], state, changed),
  );
}

const heading = (number, title, status, missing) =>
  el("header", {},
    el("h2", { tabindex: "-1" }, el("span", { class: "number", "aria-hidden": "true" }, String(number)), title),
    el("p", { class: missing ? "status gap" : "status" }, status));

function table({ title, columns, rows }, items, record) {
  return el("table", {},
    el("caption", { class: "hidden" }, title),
    el("thead", {}, el("tr", {}, columns.map((name) => el("th", { scope: "col" }, name)))),
    el("tbody", {}, rows(items, record.lists.Condition.items).map((cells) =>
      el("tr", {}, cells.map((cell) => el("td", cell ? {} : { class: "blank" }, cell || "Not recorded"))))),
  );
}

// The patient's answer. It is saved in this tab and shown on the slip. It is never sent to the server.
function question(type, cameBack, state, changed) {
  const { text, options } = questionFor(type, cameBack);
  const answer = state.answers[type];
  const wantsNote = (choice) => choice === "Needs a change" || choice === "Yes";

  const note = el("input", { type: "text", maxlength: "120", value: answer?.note ?? "", autocomplete: "off",
    oninput: () => { state.answers[type].note = note.value.trim(); changed(); } });
  const noteLabel = el("label", { class: "note", hidden: !wantsNote(answer?.choice) }, "What should the clinic know?", note);

  return el("fieldset", { class: "ask" },
    el("legend", {}, text),
    el("div", { class: "choices" }, options.map((choice) =>
      el("label", {},
        el("input", { type: "radio", name: `answer-${type}`, value: choice, checked: choice === answer?.choice,
          onchange: () => {
            state.answers[type] = { asked: text, choice, note: wantsNote(choice) ? note.value.trim() : "" };
            noteLabel.hidden = !wantsNote(choice);
            changed();
          } }),
        el("span", {}, choice)))),
    noteLabel,
  );
}

// ---------------------------------------------------------------- the front desk slip

function drawSlip(record, state, changed) {
  const parts = { record, answers: state.answers, share: state.share };
  const slip = buildSlip(parts);
  const text = codeText(parts);
  const group = (title, lines) => lines.length > 0 && [el("h3", {}, title), el("ul", {}, lines.map((line) => el("li", {}, line)))];

  const total = LISTS.length + 1 - slip.leftOff.length;
  $("#progress").textContent = `${total - slip.unanswered.length} of ${total} checked`;
  $("#bar-progress").textContent = $("#progress").textContent;

  $("#slip-text").replaceChildren(...[
    el("p", { class: "name" }, slip.name),
    el("p", {}, `Born ${slip.born}`),
    group("Please check", slip.check),
    group("Patient says (not verified)", slip.says),
    group("Not checked by the patient yet", slip.unanswered.length ? [slip.unanswered.join(", ")] : []),
    group("On file", slip.onFile),
    group("Left off by the patient", slip.leftOff.length ? [slip.leftOff.join(", ")] : []),
    el("p", { class: "small" }, `L2 Access Check, ${slip.made}. Practice data. Not a real patient.`),
  ].flat().filter(Boolean));

  $("#code").replaceChildren(text ? drawCode(text) : el("p", {}, "This slip is too long for a code. Print it instead."));
  $("#scanner-text").textContent = text ?? "";

  if (!$("#share input")) {
    $("#share").append(...LISTS.map(({ type, title }) =>
      el("label", {},
        el("input", { type: "checkbox", checked: state.share[type] !== false,
          onchange: (event) => { state.share[type] = event.target.checked; changed(); } }),
        el("span", {}, title))));
  }

  $("#print").onclick = () => print();
  $("#save").disabled = record.person.state !== "found"; // IPS needs a name and a birth date
  $("#save").onclick = () => {
    saveFile("visit-summary-ips.json", buildIps({ record, says: slip.says, share: state.share }));
    $("#saved").textContent = "Your browser is saving visit-summary-ips.json.";
  };
}

function saveFile(name, content) {
  const link = el("a", { download: name, href: URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: "application/fhir+json" })) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Signing out removes the token and the patient's answers from this tab.
// replace() also drops this page from the tab's history, so Back cannot bring the record up again.
$("#signout").addEventListener("click", () => {
  sessionStorage.clear();
  location.replace("index.html");
});
