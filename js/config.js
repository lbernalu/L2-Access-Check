// My SMART settings. Everything in this file is public. There is no secret here,
// because a browser app has no safe place to hide one.

export const SMART = {
  // FHIR server base URL (iss). This is the SMART Health IT sandbox.
  // The library adds /.well-known/smart-configuration to it to find the sign-in addresses.
  iss: "https://launch.smarthealthit.org/v/r4/sim/" + sandboxSettings() + "/fhir",

  // My app's public name on that server. It is not a password and not a token.
  clientId: "l2-access-check",

  // The page the browser comes back to after sign-in. It must match the registered address.
  redirectUri: "https://lbernalu.github.io/L2-Access-Check/app.html",

  // What my app asks to read. "r" reads one record by its ID. "s" searches a list. It never asks to change anything.
  scope: [
    "launch/patient",                 // tells my app which patient was picked
    "patient/Patient.r",              // name, birth date, phone, address, language
    "patient/Coverage.s",             // insurance
    "patient/AllergyIntolerance.s",   // allergies
    "patient/MedicationRequest.s",    // medicines that were ordered
    "patient/Condition.s",            // health problems
    "patient/Immunization.s",         // vaccines
  ].join(" "),
};

// This sandbox has no accounts. It keeps an app's registration inside the server address, as one long text.
// The launcher page at launch.smarthealthit.org makes that text from the settings you pick there.
// Mine says: standalone launch, two made-up patients, and the client ID, redirect address,
// scopes and PKCE rule the sandbox will accept. It refuses anything else.
// tests/config.test.mjs reads it back and compares it with the settings above.
function sandboxSettings() {
  return "WzMsIjNiZTI2OGQ4LWVjMDEtNDcxYS05MzdkLTI2N2JmMGVkMGI1Yyw2MDMxOWNhNi1mOGI4LTQ5" +
  "YTItOGFiZi03Y2EwMDY1YTIxZDQiLCIiLCJBVVRPIiwwLDAsMCwibGF1bmNoL3BhdGllbnQgcGF0" +
  "aWVudC9QYXRpZW50LnIgcGF0aWVudC9Db3ZlcmFnZS5zIHBhdGllbnQvQWxsZXJneUludG9sZXJh" +
  "bmNlLnMgcGF0aWVudC9NZWRpY2F0aW9uUmVxdWVzdC5zIHBhdGllbnQvQ29uZGl0aW9uLnMgcGF0" +
  "aWVudC9JbW11bml6YXRpb24ucyIsImh0dHBzOi8vbGJlcm5hbHUuZ2l0aHViLmlvL0wyLUFjY2Vz" +
  "cy1DaGVjay9hcHAuaHRtbCIsImwyLWFjY2Vzcy1jaGVjayIsIiIsIiIsIiIsIiIsMCwyLCIiXQ";
}
