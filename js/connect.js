// The start page. Pressing Connect starts the SMART sign-in (standalone launch).
import { SMART } from "./config.js";

const button = document.querySelector("#connect");
const message = document.querySelector("#message");

async function connect() {
  button.disabled = true;
  message.textContent = "Opening the sandbox sign-in page.";
  try {
    // This finds the server's sign-in address and sends the browser there.
    // The library also makes the "state" value and the PKCE pair, and keeps them in this tab.
    await FHIR.oauth2.authorize({
      iss: SMART.iss,
      clientId: SMART.clientId,
      scope: SMART.scope,
      redirectUri: SMART.redirectUri,
      pkceMode: "required",
    });
  } catch (error) {
    console.error(error);
    button.disabled = false;
    message.textContent = "The sandbox did not answer. Check your connection and press Connect again.";
  }
}

button.addEventListener("click", connect);

// In an EHR launch, the health record system opens this page and adds "launch" to the address.
// My app doesn't do that yet, so I take it out of the address and tell the user what to do.
let firstMessage = "";
if (new URLSearchParams(location.search).has("launch")) {
  history.replaceState(null, "", location.pathname);
  firstMessage = "This app starts on its own (standalone launch). Press Connect to use the sandbox.";
}

// The Back button can bring this page back the way it was left, with the button still off.
// This runs every time the page shows, so the button always works.
window.addEventListener("pageshow", () => {
  button.disabled = false;
  message.textContent = firstMessage;
});
