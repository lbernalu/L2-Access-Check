// The "How this app signed in" part of the page. It shows the real values from this session.
// The access token is never shown, not even a piece of it.
import { SMART } from "./config.js";
import { LISTS, canRead } from "./records.js";
import { el } from "./page.js";

const WHY = {
  "launch/patient": "Tells the app which patient was chosen",
  "patient/Patient.r": "Read one record: name, birth date, phone, address, language",
  "patient/Coverage.s": "Search insurance",
  "patient/AllergyIntolerance.s": "Search allergies",
  "patient/MedicationRequest.s": "Search medicine orders",
  "patient/Condition.s": "Search health problems",
  "patient/Immunization.s": "Search vaccines",
};

export function signInDetails({ client, person, lists }) {
  const { serverUrl, clientId, redirectUri, tokenResponse, expiresAt } = client.state;
  const granted = tokenResponse.scope ?? "";
  const until = new Date(expiresAt * 1000).toLocaleTimeString("en-US", { timeStyle: "short" });
  const patientId = client.patient.id;

  const steps = [
    ["Connect", "The app read the server's sign-in addresses from /.well-known/smart-configuration."],
    ["Sign in and approve", "The browser went to the sandbox with the client ID, the scopes and the redirect address."],
    ["Come back with a code", "The sandbox sent the browser back here with a one-time code and the same state value."],
    ["Trade the code for a token", "The app sent the code and its PKCE proof. It got an access token and one patient ID."],
    ["Ask for records", "Every request carried the token and that patient ID."],
  ];

  const settings = [
    ["Launch type", "Standalone, patient", "You opened the app first. It sent you to the server to sign in. No health record system opened it."],
    ["FHIR server (iss)", shorten(serverUrl), "Where the records live. The app keeps this address in config.js. In an EHR launch, the health record system would send it."],
    ["Client ID", clientId, "The app's public name on that server. It is not a secret and not a token."],
    ["Redirect URI", redirectUri, "The one page the server may send you back to. It must match the registered address."],
    ["Patient context", `Patient/${patientId}`, "The patient who signed in. It came back with the token."],
    ["Access token", `Received. Hidden. Works until ${until}`, "Proof that the app may read. It stays in this tab and is sent only to the FHIR server."],
  ];

  const scopes = SMART.scope.split(" ").map((scope) => {
    const [, type, letters] = /^patient\/(\w+)\.(\w+)/.exec(scope) ?? [];
    const given = type ? [...letters].every((letter) => canRead(granted, type, letter)) : granted.split(/\s+/).includes(scope) || Boolean(patientId);
    return [scope, given ? "Granted" : "Not granted", WHY[scope]];
  });

  const result = ({ state, items }) => ({ found: `${items?.length ?? 1} returned`, none: "0 returned", blocked: "Not asked, no permission", failed: "Failed" })[state];
  const requests = [
    ["Patient/{id}", result(person), "Your details"],
    ...LISTS.map(({ type, title }) => [`${type}?patient={id}`, result(lists[type]), title]),
  ];

  return [
    el("ol", { class: "trip" }, steps.map(([title, text]) => el("li", {}, el("strong", {}, title), el("span", {}, text)))),
    el("h3", {}, "Settings in this session"),
    facts(settings),
    el("h3", {}, "Scopes: what the app asked for and what it got"),
    facts(scopes),
    el("p", { class: "small" }, "r reads one record by its ID. s searches a list. The app asks for only the one it uses, and never to create, update or delete. A server can grant less than an app asks for, so the app checks before each request."),
    el("h3", {}, "Requests: what the app read"),
    facts(requests),
    el("p", { class: "small" }, "{id} is the patient ID above. Every record in the five lists points back to that one Patient record."),
  ];
}

const facts = (rows) =>
  el("dl", { class: "facts" }, rows.map(([name, value, meaning]) =>
    el("div", {}, el("dt", {}, name), el("dd", { class: "value" }, value), el("dd", {}, meaning))));

// https://launch.smarthealthit.org/v/r4/sim/WzMs...IiJd/fhir
const shorten = (url) => url.replace(/\/sim\/(.{4}).+(.{4})\/fhir/, "/sim/$1...$2/fhir");
