// The "How this app signed in" part of the page. It shows the real values from this session.
// The access token is never shown, not even a piece of it.
import { SMART } from "./config.js";
import { LISTS, canRead } from "./records.js";
import { el } from "./el.js";

const STEPS = [
  ["Connect", "The app read the server's sign-in addresses from /.well-known/smart-configuration."],
  ["Sign in and approve", "The browser went to the sandbox with the client ID, the scopes and the redirect address."],
  ["Come back with a code", "The sandbox sent the browser back here with a one-time code and the same state value."],
  ["Trade the code for a token", "The app sent the code and its PKCE proof. It got an access token and one patient ID."],
  ["Ask for records", "Every request carried the token and that patient ID."],
];

const WHY = {
  "launch/patient": "Tells the app which patient was chosen",
  "patient/Patient.r": "Read one record: name, birth date, phone, address, language",
  "patient/Coverage.s": "Search insurance",
  "patient/AllergyIntolerance.s": "Search allergies",
  "patient/MedicationRequest.s": "Search medicine orders",
  "patient/Condition.s": "Search health problems",
  "patient/Immunization.s": "Search vaccines",
};

export function signInDetails(record) {
  const client = record.client;
  const until = new Date(client.state.expiresAt * 1000).toLocaleTimeString("en-US", { timeStyle: "short" });

  const steps = el("ol", { class: "trip" });
  for (const [title, text] of STEPS) {
    steps.append(el("li", {}, el("strong", {}, title), el("span", {}, text)));
  }

  const settings = [
    ["Launch type", "Standalone, patient", "You opened the app first. It sent you to the server to sign in. No health record system opened it."],
    ["FHIR server (iss)", shorten(client.state.serverUrl), "Where the records live. The app keeps this address in config.js. In an EHR launch, the health record system would send it."],
    ["Client ID", client.state.clientId, "The app's public name on that server. It is not a secret and not a token."],
    ["Redirect URI", client.state.redirectUri, "The one page the server may send you back to. It must match the registered address."],
    ["Patient context", `Patient/${client.patient.id}`, "The patient who signed in. It came back with the token."],
    ["Access token", `Received. Hidden. Works until ${until}`, "Proof that the app may read. It stays in this tab and is sent only to the FHIR server."],
  ];

  const scopes = [];
  for (const scope of SMART.scope.split(" ")) {
    scopes.push([scope, wasGranted(client, scope) ? "Granted" : "Not granted", WHY[scope]]);
  }

  const requests = [["Patient/{id}", resultOf(record.person), "Your details"]];
  for (const list of LISTS) {
    requests.push([`${list.type}?patient={id}`, resultOf(record.lists[list.type]), list.title]);
  }

  return [
    steps,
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

// Did the server give this scope? The token response says which ones it gave.
function wasGranted(client, scope) {
  if (scope === "launch/patient") {
    const granted = client.state.tokenResponse.scope || "";
    return granted.split(" ").includes(scope) || Boolean(client.patient.id); // with an ID, a patient was picked
  }
  const [type, letter] = scope.replace("patient/", "").split("."); // "patient/Condition.s" becomes "Condition" and "s"
  return canRead(client, type, letter);
}

function resultOf(part) {
  if (part.state === "blocked") return "No permission";
  if (part.state === "failed") return "Failed";
  if (part.state === "none") return "0 returned";
  if (!part.items) return "1 returned"; // the patient's own details are one record, not a list
  return `${part.items.length} returned`;
}

// Rows with a name, a value and what it means.
function facts(rows) {
  const list = el("dl", { class: "facts" });
  for (const [name, value, meaning] of rows) {
    list.append(el("div", {}, el("dt", {}, name), el("dd", { class: "value" }, value), el("dd", {}, meaning)));
  }
  return list;
}

// The server address is very long, because the sandbox keeps the registration in it.
// This shows only the two ends: https://launch.smarthealthit.org/v/r4/sim/WzMs...IiXQ/fhir
function shorten(address) {
  const [start, rest] = address.split("/sim/");
  if (!rest) return address;
  const registration = rest.split("/")[0];
  return `${start}/sim/${registration.slice(0, 4)}...${registration.slice(-4)}/fhir`;
}
