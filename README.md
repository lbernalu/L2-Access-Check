# L2 Access Check

A patient signs in before a visit, sees what is on file, writes down what is missing, and brings one slip to the front desk.

**Open the app: https://lbernalu.github.io/L2-Access-Check/**

Student project for the HL7 FHIR App Builder Credential, Fall 2026. Every patient in it is made up (synthetic data). Do not enter real health information.

![The record page after signing in as Mr. Bill Reinger. A box named Ask about these first says that no current allergy is on file but the medicines include an epinephrine auto-injector. The front desk slip with its QR code is on the right.](img/record.webp)

---

## Launch instructions

| What | Value |
|---|---|
| First URL to open | https://lbernalu.github.io/L2-Access-Check/ |
| Sandbox | SMART Health IT sandbox, `launch.smarthealthit.org`, FHIR R4 |
| Launch mode | Standalone launch, patient. Start from the app. Do not start from the launcher page. |
| Settings to type in | None. The public settings are already in [js/config.js](js/config.js). |
| Password | The sandbox fills one in. Leave it as it is. |
| Browser | Chrome or Edge. The app was tested in their engine (Chromium), not in Safari or Firefox. By [Mozilla's compatibility data](https://github.com/mdn/browser-compat-data), Safari 16.2 and Firefox 113 or later have every feature it needs. |

**Steps**

1. Open https://lbernalu.github.io/L2-Access-Check/ in a browser on a computer or a phone.
2. Press **Connect to a practice record**. The sandbox opens its patient sign-in page.
3. Pick **Mr. Bill Reinger**. Leave the password as it is. Press **Login**.
4. The sandbox lists what the app asks for. Press **Approve**.
5. Wait a few seconds. The browser returns to the app at `app.html`.

To see the second patient, press **Sign out** and repeat the steps with **Mr. Fidel Bins**.

**What a successful launch shows**

The page title is the patient's name and birth date. Under it are a box named **Ask about these first**, six numbered parts, the front desk slip with a QR code, and a part named **How this app signed in** where all seven scopes say **Granted**.

| | Mr. Bill Reinger, born Dec 25, 1992 | Mr. Fidel Bins, born May 30, 1976 |
|---|---|---|
| First thing to ask about | No current allergy on file, but the medicines include an epinephrine auto-injector | No reaction recorded for 7 of 7 allergies |
| Insurance | No records came back | No records came back |
| Allergies | No records came back | 7 |
| Medicines | 3, 1 of them past | 3 |
| Health problems | 5, 4 of them past | 5, 2 of them past |
| Vaccines | 7 | 10 |

These steps were followed from beginning to end on December 23, 2026. The sandbox is shared and accepts changes from anyone, so the counts can be different on another day.

**If something goes wrong**

| The page says | What to do |
|---|---|
| "The sandbox did not answer" | Press **Connect** again. |
| "You are not signed in" | You opened `app.html` directly. Start from the first URL. |
| "Your sign-in has ended" | Access lasts one hour. Press **Go to the start** and connect again. |

**Public settings**

| Setting | Value |
|---|---|
| FHIR server (`iss`) | `https://launch.smarthealthit.org/v/r4/sim/<registration>/fhir` |
| Client ID | `l2-access-check` |
| Client type | Public. There is no client secret. |
| Redirect URI | `https://lbernalu.github.io/L2-Access-Check/app.html` |
| Scopes | `launch/patient` `patient/Patient.r` `patient/Coverage.s` `patient/AllergyIntolerance.s` `patient/MedicationRequest.s` `patient/Condition.s` `patient/Immunization.s` |
| PKCE | Required, S256 |

You can see this registration on the sandbox's own page: [open the launcher with these settings](https://launch.smarthealthit.org/?launch=WzMsIjNiZTI2OGQ4LWVjMDEtNDcxYS05MzdkLTI2N2JmMGVkMGI1Yyw2MDMxOWNhNi1mOGI4LTQ5YTItOGFiZi03Y2EwMDY1YTIxZDQiLCIiLCJBVVRPIiwwLDAsMCwibGF1bmNoL3BhdGllbnQgcGF0aWVudC9QYXRpZW50LnIgcGF0aWVudC9Db3ZlcmFnZS5zIHBhdGllbnQvQWxsZXJneUludG9sZXJhbmNlLnMgcGF0aWVudC9NZWRpY2F0aW9uUmVxdWVzdC5zIHBhdGllbnQvQ29uZGl0aW9uLnMgcGF0aWVudC9JbW11bml6YXRpb24ucyIsImh0dHBzOi8vbGJlcm5hbHUuZ2l0aHViLmlvL0wyLUFjY2Vzcy1DaGVjay9hcHAuaHRtbCIsImwyLWFjY2Vzcy1jaGVjayIsIiIsIiIsIiIsIiIsMCwyLCIiXQ&tab=1), then press **Strict**. It is only for looking. The app does not need it.

---

## Requirement 1: Working app and clear purpose

**Who it is for.** A patient with a visit coming up. The front desk is the second reader, through the slip.

**The problem.** Front desks ask the same questions visit after visit: insurance, allergies, medicines. Patients answer from memory, often on paper, even when some of it is already in the record. A gap in the record often comes up only when the patient is already at the desk.

**What the patient can do**

- See their details, insurance, allergies, medicines, health problems and vaccines in plain words.
- See what is missing first, in **Ask about these first**.
- Answer one question for each part and add a short note.
- Bring one slip: on the screen, on paper, or as a QR code. Any list can be left off.
- Save the record as an International Patient Summary (IPS) file.

**What was added beyond the starter app.** The starting pattern is the browser example in the [fhirclient documentation](https://github.com/smart-on-fhir/client-js): one page calls `authorize()`, and a second page calls `ready()`, asks for `Patient` and writes the raw answer to the browser console. This app keeps those two steps and adds:

| Added | Where |
|---|---|
| Five more kinds of records, with every page of results | [js/records.js](js/records.js#L91-L107) |
| Four separate outcomes for a list: found, empty, not allowed, did not load | [js/records.js](js/records.js#L85-L107) |
| **Ask about these first**: gaps in the record, turned into questions for the visit | [js/records.js](js/records.js#L241-L277) |
| The patient's answers, kept apart from the chart | [js/page.js](js/page.js#L152-L174) |
| The front desk slip and its QR code | [js/slip.js](js/slip.js) |
| The IPS file | [js/ips.js](js/ips.js) |
| A view of the sign-in with the scopes that were granted | [js/signin.js](js/signin.js) |

---

## Requirement 2: FHIR data retrieval and use

**Sandbox.** SMART Health IT sandbox, FHIR R4.

**Requests.** After sign-in the app sends six requests at the same time. Each one is a GET and carries the access token.

| Request | What the app uses it for |
|---|---|
| `Patient/{id}?_elements=name,birthDate,telecom,address,communication` | Name, birth date, phone, address, language |
| `Coverage?patient={id}` | Insurance plan, status, end date |
| `AllergyIntolerance?patient={id}` | Allergy, reaction, date recorded |
| `MedicationRequest?patient={id}` | Medicine, what it was ordered for, date ordered |
| `Condition?patient={id}` | Health problem, status, since when |
| `Immunization?patient={id}` | Vaccine, number of doses, latest date |

`_elements` asks the server for only the fields a front desk checks. The full Patient record also holds Social Security, license and passport numbers, and the app never receives them.

**How the resources relate**

```mermaid
flowchart LR
  Coverage -- beneficiary --> Patient
  AllergyIntolerance -- patient --> Patient
  Immunization -- patient --> Patient
  Condition -- subject --> Patient
  MedicationRequest -- subject --> Patient
  MedicationRequest -- reasonReference --> Condition
```

- The patient ID comes from the token response, not from the address bar and not from a text box. It goes into every request, so the app asks about the right patient.
- When records arrive, the app checks that each one points back to that same patient and leaves out any that do not.
- A medicine order can link to the health problem it was ordered for. The app follows that link and shows the name of the problem next to the medicine.

**The code**

| Step | Where |
|---|---|
| Ask for the patient | [js/records.js, line 74](js/records.js#L74-L83) |
| Ask for a list and read every page of it | [js/records.js, line 91](js/records.js#L91-L107) |
| Follow a medicine to its health problem | [js/records.js, line 176](js/records.js#L176-L182) |
| Compare the lists and find the gaps | [js/records.js, line 241](js/records.js#L241-L277) |
| Draw the page | [js/page.js, line 44](js/page.js#L44-L90) |

---

## Requirement 3: SMART workflow and settings

**Library.** [fhirclient](https://github.com/smart-on-fhir/client-js) 3.0.2, the SMART on FHIR JavaScript client. The file is in this repository, so the page loads no code from another site.

| Component | In this app | Where |
|---|---|---|
| **Launch type** | Standalone launch. The patient opens the app first, and the app sends them to the server to sign in. The app already knows the server address from its own settings. The patient is chosen on the sandbox's sign-in page. In an EHR launch, the health record system opens the app and sends both `iss` and a `launch` value. | [js/connect.js, line 7](js/connect.js#L7-L25) |
| **FHIR server base URL (`iss`)** | The address of the FHIR server the app reads from. The library adds `/.well-known/smart-configuration` to it and reads a small file there. That file gives the authorization address and the token address. | [js/config.js, line 7](js/config.js#L5-L7) |
| **Client ID** | `l2-access-check`. It is the app's public name on that server. It identifies the app, not the patient. It is not a client secret, which is a password for apps that can hide one. It is not an access token, which is the proof that this app may read this patient's records for a limited time. | [js/config.js, line 10](js/config.js#L9-L10) |
| **Scopes** | What the app asks permission to do. See the next table. | [js/config.js, line 16](js/config.js#L15-L24) |
| **Redirect URI** | `.../app.html`, the page the browser returns to after sign-in. It must match the registered address exactly. The one-time code is delivered there, so a server that accepted any address could hand the code to someone else's site. | [js/config.js, line 13](js/config.js#L12-L13) |
| **`FHIR.oauth2.authorize()`** | Starts the sign-in. It reads the discovery file, makes a random `state` value and a PKCE pair, keeps them in the tab, and sends the browser to the authorization address. | [js/connect.js, line 13](js/connect.js#L11-L19) |
| **`FHIR.oauth2.ready()`** | Finishes the sign-in on `app.html`. It checks the `state` value, trades the one-time code and the PKCE verifier for an access token, and returns a client that adds the token to every FHIR request. After a reload it uses the token already in the tab. | [js/app.js, line 9](js/app.js#L6-L16) |

**Scopes**

`r` reads one record by its ID. `s` searches a list and gets the records in it. The app asks for only the one it uses. It never asks to create, update or delete.

| Scope | Why the app needs it |
|---|---|
| `launch/patient` | Asks the server to let someone pick a patient and to send back that patient's ID. Without it the app has no patient ID. |
| `patient/Patient.r` | Reads that one person's details. It does not search for people. |
| `patient/Coverage.s` | Insurance |
| `patient/AllergyIntolerance.s` | Allergies |
| `patient/MedicationRequest.s` | Medicine orders |
| `patient/Condition.s` | Health problems |
| `patient/Immunization.s` | Vaccines |

The sandbox's approve page words `launch/patient` as "Read all data about the selected patient". [HL7's definition](https://hl7.org/fhir/smart-app-launch/STU2.2/scopes-and-launch-context.html) is narrower: ask for a patient to be selected at launch time. This scope does not cover any records, so the app asks for each kind of record with a scope of its own.

**Granted scopes can differ.** A server can grant fewer scopes than the app asked for. The token response says what was granted. The app reads that list before each request ([js/records.js, line 111](js/records.js#L109-L118)). If a scope is missing it does not send the request, and the page says "Not allowed to read" instead of showing an empty list. This sandbox grants all seven when the patient presses Approve. The other case was tested by changing the token response in a test browser.

**How it connects**

```mermaid
sequenceDiagram
  autonumber
  actor P as Patient
  participant A as L2 Access Check (browser)
  participant S as Sandbox sign-in (authorization server)
  participant F as Sandbox FHIR server
  P->>A: Press Connect
  A->>F: GET /.well-known/smart-configuration
  F-->>A: Authorization and token addresses
  A->>S: Redirect with client ID, scopes, redirect URI, aud, state, PKCE challenge
  P->>S: Pick a patient, Login, Approve
  S-->>A: Redirect to app.html with a one-time code and the same state
  A->>S: POST code, redirect URI and PKCE verifier
  S-->>A: Access token, granted scopes, patient ID
  A->>F: GET records for that patient ID, with the access token
  F-->>A: FHIR records
```

**Patient context.** The token response holds the ID of the patient who signed in. If it does not, the app stops and asks for nothing ([js/app.js, line 13](js/app.js#L11-L13)). It never guesses.

**The registration.** This sandbox has no accounts. It keeps an app's registration inside the server address, as the text between `/sim/` and `/fhir`. With this registration the sandbox refuses a different client ID, a different redirect address, an extra scope, and a request without PKCE. All four were tried.

---

## Requirement 4: Accurate and understandable information

**Missing is not the same as none.** A list can come back in four ways, and the page keeps them apart:

| What happened | What the page says |
|---|---|
| Records came back | How many, with past ones folded away |
| The server answered with an empty list | "No allergy records came back. That does not mean you have no allergies. It means this server has none on file." |
| The app has no permission for the list | "Not allowed to read" and "There may be something on file." |
| The request failed | "Did not load" and "There may be something on file." A **Try again** button sends the request again. |

- The app never writes "no known allergies" on its own. If a clinician recorded that in the chart, it is shown as a record, in the clinic's words.
- The patient's own details follow the same rules. A name that did not load reads "not loaded", never "not on file".
- When a list loads after **Try again**, the page asks a new question, and the answer to the old one leaves the slip.
- A blank field says "Not recorded". If a medicine links to a health problem that did not load, the page says "A health problem not shown here".
- An entry the chart marks as a mistake is left out, and the page says how many were left out.
- What the patient types is always labelled "Patient says (not verified)".
- The medicine list says "Ordered on", because an order does not prove that the patient takes it.
- An epinephrine auto-injector is labelled for emergency treatment of allergic reactions. When one is on file with no current allergy, the page points out that the two lists do not fit together. It asks a question. It does not make a diagnosis.

**Limits of the information**

- It reads five lists. Lab results, visits and notes are not in it.
- It does not look up whether the patient needs an interpreter. The page says so and lets the patient write it down.
- The auto-injector check is the only comparison across lists. It is not an allergy or drug interaction checker, and the app gives no medical advice.

---

## Requirement 5: Responsible development

**Synthetic data.** The app connects only to the SMART Health IT sandbox. Both patients are made up. The page, the slip, the QR code and the IPS file all say so.

**Secret protection**

- There is no secret to leak. A browser app cannot hide one, so this app is registered as a public client and uses PKCE instead.
- The access token is never in the code, never in this repository, and never shown on the page. The page says "Received. Hidden."
- The library keeps the token in the tab's session storage. Sign out clears it. Closing the tab clears it.
- The sandbox's sign-in page handles the password. This app never sees it.
- A content security policy lets the pages load files only from this site and send requests only to the sandbox ([app.html, line 8](app.html#L7-L8)).
- Text from the server is added to the page as text, never as HTML, so a record cannot run code.

**Limits of the app**

- It is a demonstration, not ready for real health information. It has not had a security review.
- It works with one sandbox and two test patients. It has not been connected to a real clinic system.
- It supports standalone launch only.
- It cannot change the clinic's record.
- Sign out clears the tab, but the sandbox has no way to cancel a token early. The token ends on its own after one hour.
- It was tested in Chromium at phone and desktop sizes. It has not been tested on a physical iPhone, in Safari or Firefox, or with a front desk scanner.

**Use of AI.** AI coding tools (Claude Code) helped write the code, the tests and this README, and ran the screen in the demo video.

---

## Requirement 6: "Kill the Clipboard" feature

The app is for patients. The front desk slip is meant to take the place of the paper form they fill in again at each visit.

**What it shares.** Name, birth date, what to check, the patient's answers, and a short summary of what is on file. The patient chooses which lists go on it. If a list is left off, the slip says it was left off and gives no hint of what is in it.

**How it works**

1. The app reads the record and the patient answers one question for each part.
2. [js/slip.js](js/slip.js) builds one slip. The screen, the printed page and the QR code all come from it.
3. The patient shows the code or prints the page.
4. **Save IPS file** writes the record as an International Patient Summary, HL7's standard for a short health summary ([js/ips.js](js/ips.js)). It also holds the patient's answers in a section of their own.

**What the recipient opens.** The QR code holds plain text, not a link. A scanner that reads QR codes gets the exact words on the slip, and **What the scanner reads** on the page shows the same text. A phone camera can act differently: an iPhone may offer to search the web for the words ([example](https://www.softmatic.com/posts/how-to-scan-qr-codes.html)). The IPS file is a FHIR document (JSON) for a system that can read IPS.

**How it reduces repeated work.** The patient confirms what is already on file and writes down only what changed. The front desk sees what is missing before the visit starts and reads the answers instead of handwriting.

| Works now | Planned |
|---|---|
| Slip on screen, on paper and as a QR code | A SMART Health Link, so the code opens the IPS file and can be turned off later. It needs a server, and this app has none. |
| Leaving any list off | Loading the IPS file into a clinic's system. Today the front desk reads the slip and types what it needs. |
| Saving an IPS file. HL7's FHIR validator found 0 errors against IPS 2.0.1 for both patients on December 23, 2026. It ran offline, so it could not look up the LOINC, SNOMED CT, RxNorm and CVX codes. | Insurance in the file. IPS has no insurance section, so it is on the slip only. |

**One caution.** The code has no password. Anyone who scans it can read it, and the page says so. A web search from a phone would also send the words to a search engine. That is acceptable for made-up patients. For real patients it would have to become a SMART Health Link with an expiry date.

---

## Code map

| File | What it does |
|---|---|
| [index.html](index.html), [js/connect.js](js/connect.js) | Start page. Begins the sign-in. |
| [app.html](app.html), [js/app.js](js/app.js) | Record page. Finishes the sign-in and asks for the records. |
| [js/config.js](js/config.js) | The public SMART settings |
| [js/records.js](js/records.js) | Requests, outcomes, reading a record, finding gaps, choosing the questions |
| [js/page.js](js/page.js), [css/app.css](css/app.css) | Draws the page |
| [js/signin.js](js/signin.js) | The part named "How this app signed in" |
| [js/slip.js](js/slip.js), [js/code.js](js/code.js) | The slip and its QR code |
| [js/ips.js](js/ips.js) | The IPS file |
| [tests/](tests) | Tests that need no browser and no network |

There is no build step and no server. GitHub Pages serves these files as they are.

**Run the tests:** `npm test` with Node.js 22 or later. Nothing needs to be installed.

**Run a copy of your own:** the sandbox returns only to the registered address, so a copy at another address cannot sign in with these settings. Change `redirectUri` in [js/config.js](js/config.js), type the same address on the [launcher's](https://launch.smarthealthit.org/) registration page, and put the server address it gives you in `iss`.

## Credits

| What | Who and license |
|---|---|
| [fhirclient](https://github.com/smart-on-fhir/client-js) 3.0.2 | Boston Children's Hospital, Apache 2.0. Not changed. |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | Kazuhiko Arase, MIT. The file was renamed from `qrcode.mjs` to `qrcode.js`. Nothing else was changed. |
| [Inter](https://github.com/rsms/inter) and [Manrope](https://github.com/googlefonts/manrope) | Fonts, SIL Open Font License 1.1 |

HL7 and FHIR are registered trademarks of Health Level Seven International. Their use does not mean HL7 endorses this app. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.
