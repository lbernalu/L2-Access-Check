// The page the sandbox sends the browser back to (the redirect URI).
import { LISTS, loadPatient, loadList } from "./records.js";
import { showRecord, showProblem } from "./page.js";

async function start() {
  // Finishes the sign-in. The address now holds a one-time code and the state value.
  // ready() checks the state, trades the code for an access token, and removes the code from the address.
  // After a reload it uses the token already kept in this tab.
  const client = await FHIR.oauth2.ready();

  // Patient context: the token came with the ID of the patient who signed in.
  // Without it the app stops. It never guesses which patient to show.
  if (!client.patient.id) throw new Error("no-patient");

  // The sandbox's token lasts one hour. After that the patient signs in again.
  if (client.state.expiresAt * 1000 < Date.now()) throw new Error("expired");

  // Ask for the records. The library adds the access token to every request.
  const [person, ...answers] = await Promise.all([
    loadPatient(client),
    ...LISTS.map((list) => loadList(client, list.type)),
  ]);

  const lists = Object.fromEntries(LISTS.map((list, i) => [list.type, answers[i]]));
  showRecord({ client, person, lists, loadedAt: new Date() });
}

start().catch((error) => {
  console.error(error);
  showProblem(error);
});
