// The start page. Pressing Connect starts the SMART sign-in (standalone launch).
import { SMART } from "./config.js";

const button = document.querySelector("#connect");
const message = document.querySelector("#message");

async function connect() {
  button.disabled = true;
  message.textContent = "Opening the sandbox sign-in page.";
  try {
    // Finds the server's sign-in address, then sends the browser there.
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

// The Back button can bring this page back exactly as it was left, so make it usable again.
addEventListener("pageshow", () => {
  button.disabled = false;
  message.textContent = "";
});

// Another system tried to open the app with its own patient (EHR launch). This app does not do that yet.
if (new URLSearchParams(location.search).has("launch")) {
  history.replaceState(null, "", location.pathname);
  addEventListener("pageshow", () => {
    message.textContent = "This app starts on its own (standalone launch). Press Connect to use the sandbox.";
  });
}
