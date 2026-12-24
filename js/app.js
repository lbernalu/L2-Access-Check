// The page the sandbox sends the browser back to (the redirect URI).
import { LISTS, loadPatient, loadList } from "./records.js";
import { showRecord, showProblem } from "./page.js";

async function start() {
  // Finishes the sign-in. The address now has a one-time code and the state value.
  // ready() checks the state, trades the code for an access token, and takes the code out of the address.
  // After a reload it uses the token that is already in this tab.
  const client = await FHIR.oauth2.ready();

  // Patient context: the token came with the ID of the patient who signed in.
  // Without it the app stops. It never guesses which patient to show.
  if (!client.patient.id) throw new Error("no-patient");

  // The sandbox's token lasts one hour. After that the patient signs in again.
  if (client.state.expiresAt * 1000 < Date.now()) throw new Error("expired");

  // Ask for the patient and the five lists. The library adds the access token to every request.
  const requests = [loadPatient(client)];
  for (const list of LISTS) requests.push(loadList(client, list.type));
  const answers = await Promise.all(requests); // wait until all six are back

  const lists = {};
  for (let i = 0; i < LISTS.length; i++) lists[LISTS[i].type] = answers[i + 1]; // answers[0] is the patient
  showRecord({ client: client, person: answers[0], lists: lists, loadedAt: new Date() });
}

start().catch((error) => {
  console.error(error);
  showProblem(error);
});
