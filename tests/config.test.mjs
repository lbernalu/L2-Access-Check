// Checks my SMART settings. Run all the tests with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SMART } from "../js/config.js";
import { LISTS } from "../js/records.js";

// The sandbox keeps my registration in the server address: .../sim/<long text>/fhir
// The long text is base64. Decoded, it is a list, and each setting has its own place in it.
const longText = SMART.iss.split("/sim/")[1].split("/")[0];
const registered = JSON.parse(Buffer.from(longText, "base64").toString());

test("my registration matches my settings", () => {
  assert.equal(registered[7], SMART.scope);
  assert.equal(registered[8], SMART.redirectUri);
  assert.equal(registered[9], SMART.clientId);
});

test("my registration is for a public app with standalone launch, PKCE and no secret", () => {
  assert.equal(registered[0], 3); // 3 is standalone launch for a patient
  assert.equal(registered[10], ""); // client secret
  assert.equal(registered[12], ""); // keys
  assert.equal(registered[13], ""); // keys
  assert.equal(registered[14], 0); // 0 is a public app
  assert.equal(registered[15], 2); // 2 is PKCE always
});

test("the app asks for one scope for each thing it reads, and nothing else", () => {
  const needed = ["launch/patient", "patient/Patient.r"];
  for (const list of LISTS) needed.push(`patient/${list.type}.s`);
  assert.deepEqual(SMART.scope.split(" "), needed);
});

test("both pages load files only from this site and send requests only to the sandbox", () => {
  for (const name of ["index.html", "app.html"]) {
    const page = readFileSync(new URL("../" + name, import.meta.url), "utf8");
    assert.ok(page.includes("default-src 'none'; script-src 'self';"));
    assert.ok(page.includes("connect-src https://launch.smarthealthit.org;"));
    assert.ok(!page.includes("<script>"), "no code inside the page itself");
    assert.ok(!page.includes("onclick="), "no code inside the page itself");
  }
});
