// Run all tests with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SMART } from "../js/config.js";
import { LISTS } from "../js/records.js";

const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

// The registration sits in the server address: .../sim/<base64 text>/fhir
const registered = JSON.parse(Buffer.from(SMART.iss.split("/sim/")[1].split("/")[0], "base64").toString());

test("the registration in the server address matches the app's settings", () => {
  assert.equal(registered[7], SMART.scope, "scopes");
  assert.equal(registered[8], SMART.redirectUri, "redirect address");
  assert.equal(registered[9], SMART.clientId, "client ID");
});

test("the registration is for a public app: standalone launch, PKCE, no secret, no key", () => {
  const STANDALONE_PATIENT = 3, PUBLIC = 0, ALWAYS = 2;
  assert.equal(registered[0], STANDALONE_PATIENT);
  assert.equal(registered[10], "", "client secret");
  assert.equal(registered[12] + registered[13], "", "keys");
  assert.equal(registered[14], PUBLIC);
  assert.equal(registered[15], ALWAYS, "PKCE");
});

test("the app asks for exactly what it uses: read one Patient, search the five lists, nothing else", () => {
  assert.deepEqual(SMART.scope.split(" "), ["launch/patient", "patient/Patient.r", ...LISTS.map(({ type }) => `patient/${type}.s`)]);
});

test("both pages may load files only from this site and may talk only to the sandbox", () => {
  for (const page of ["index.html", "app.html"]) {
    const rule = /Content-Security-Policy" content="([^"]+)"/.exec(file(page))[1];
    assert.match(rule, /default-src 'none'; script-src 'self';/);
    assert.match(rule, /connect-src https:\/\/launch\.smarthealthit\.org;/);
    assert.doesNotMatch(file(page), /<script(?![^>]*\bsrc=)[^>]*>|\son\w+=/, "no code inside the HTML");
  }
});
