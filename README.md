# L2 Access Check

You go to a visit, and the front desk asks the same questions again. Insurance. Allergies. Medicines. You answer from memory, even when it's already in your record.

I made this app for the patient. You sign in before the visit and see what's on file and what's missing. Then you bring one slip to the front desk.

**Open the app: https://lbernalu.github.io/L2-Access-Check/**

This is a working prototype. It's my student project for the HL7® FHIR® App Builder Credential, Fall 2026, and it's only for learning. Every patient in it is made up (synthetic data), so please don't enter real health information.

![The record page after signing in as Mr. Bill Reinger. A box named Ask about these first says that no current allergy is on file but the medicines include an epinephrine auto-injector. The front desk slip with its QR code is on the right.](img/record.webp)

---

## Launch instructions

- **First URL to open:** https://lbernalu.github.io/L2-Access-Check/
- **Sandbox:** SMART Health IT sandbox (`launch.smarthealthit.org`), FHIR R4.
- **Launch mode:** Standalone launch, patient. Start from my app, not from the launcher page.
- **Settings to enter:** None. My public settings are already in [js/config.js](js/config.js).
- **Password:** The sandbox fills one in. Leave it as it is.
- **Browser:** Chrome, Edge or Firefox. The steps work in Chromium (the engine in Chrome and Edge), in Firefox, and in WebKitGTK, which has the same engine as Safari. Safari itself wasn't tested.

**The steps**

1. Open https://lbernalu.github.io/L2-Access-Check/ on a computer or a phone.
2. Press **Connect to a practice record**. The sandbox opens its patient sign-in page.
3. Pick **Mr. Bill Reinger**. Leave the password as it is. Press **Login**.
4. The sandbox shows what my app is asking for. Press **Approve**.
5. Wait a few seconds. You come back to my app, and the record is on the page.

To see the second patient, press **Sign out** and do the steps again with **Mr. Fidel Bins**.

**What you should see**

The patient's name and birth date are at the top. Under that there's a box named **Ask about these first**. Then come six numbered parts, the front desk slip with a QR code, and a part named **How this app signed in**, where all seven scopes say **Granted**.

| | Bill Reinger | Fidel Bins |
|---|---|---|
| Born | Dec 25, 1992 | May 30, 1976 |
| Asks about first | No current allergy, but an epinephrine auto-injector is on file | No reaction recorded for 7 of 7 allergies |
| Insurance | None came back | None came back |
| Allergies | None came back | 7 |
| Medicines | 3 (1 past) | 3 |
| Health problems | 5 (4 past) | 5 (2 past) |
| Vaccines | 7 | 10 |

Last tested from the first step to the last on December 25, 2026, on the live app. Anyone can change the data in this sandbox, so your numbers can be a little different.

**If something goes wrong**

- "The sandbox did not answer": press **Connect** again.
- "You are not signed in": you opened `app.html` directly. Start from the first URL.
- "Your sign-in has ended": access lasts one hour. Press **Go to the start** and connect again.

---

## Requirement 1: Working app and clear purpose

**Who it's for.** A patient with a visit coming up. The front desk reads it too, because they get the slip.

**Why it exists.** I work in patient access. That's the scheduling and registration side of healthcare. I also study health informatics. So I picked a front desk problem. CMS is working on the same one. Its guide says the goal is to "end the redundant paperwork patients fill out at every visit" ([CMS guide](https://www.cms.gov/initiatives/health-technology-ecosystem/overview/health-tech-ecosystem-categories/provider-kill-clipboard-guide)).

**The problem.** You keep answering the same questions, often on paper, even when the answers are already in your record. And if something's missing, you might find out when you're already standing at the desk.

**What you can do with it**

- See your details, insurance, allergies, medicines, health problems and vaccines in plain words.
- See what's missing first, in **Ask about these first**.
- Answer one question in each part and add a short note.
- Bring one slip, on your screen, on paper or as a QR code. You can leave any list off.
- Save your record as an International Patient Summary (IPS) file.

**What's different from the starter app.** The course has a starter app, [Smart-App](https://github.com/samoanGuy7/Smart-App). It signs a patient in, lists what's on file, and makes an International Patient Summary and a SMART Health Link. My code is separate. It started from the two-page browser example in the [fhirclient docs](https://github.com/smart-on-fhir/client-js).

| | The starter app | My app |
|---|---|---|
| When nothing comes back | "None recorded" | Four different answers: found, empty, not allowed, did not load ([js/records.js, line 85](js/records.js#L85-L107)) |
| What to ask about | Not in it | **Ask about these first** turns what's missing into questions for the visit ([js/records.js, line 329](js/records.js#L329-L344)) |
| The patient's own answers | Not in it | One question in each part, kept apart from the chart ([js/page.js, line 205](js/page.js#L205-L231)) |
| Insurance | Not in it | One of the five lists ([js/records.js, line 4](js/records.js#L4-L58)) |
| For the front desk | A code that opens the full summary, kept on a public demo server | One slip on the screen, on paper or as a QR code. It doesn't go to a server ([js/slip.js](js/slip.js)) |
| International Patient Summary | It's what the code opens | A file you save, with your answers in their own section ([js/ips.js](js/ips.js)) |
| How it signed in | Not in it | A part that shows the settings and which scopes it got ([js/signin.js](js/signin.js)) |
| Lab results | Yes | No |
| SMART Health Link | Yes | Planned |

---

## Requirement 2: FHIR data retrieval and use

My app connects to the SMART Health IT sandbox (FHIR R4). After you sign in, it sends six GET requests at the same time. Each one carries the access token.

| Request | What I use it for |
|---|---|
| `Patient/{id}` | Name, birth date, phone, address, language |
| `Coverage?patient={id}` | Insurance plan, status, end date |
| `AllergyIntolerance?patient={id}` | Allergy, reaction, date recorded |
| `MedicationRequest?patient={id}` | Medicine, what it was ordered for, date ordered |
| `Condition?patient={id}` | Health problem, status, since when |
| `Immunization?patient={id}` | Vaccine, number of doses, latest date |

For the patient I only ask for five fields: `_elements=name,birthDate,telecom,address,communication`. The full test record also has made-up Social Security, license and passport numbers. The slip doesn't need them, so my app never gets them.

**How the resources relate**

- Everything points to one `Patient`. Coverage does it with `beneficiary`, AllergyIntolerance and Immunization with `patient`, and Condition and MedicationRequest with `subject`.
- The patient's ID comes with the access token. I don't take it from the address bar or from a text box. It goes into every request, so the app asks about the right patient.
- When the records come back, I check that each one points to that same patient. If one doesn't, I leave it out.
- A medicine order can link to the health problem it was ordered for (`reasonReference`). I follow that link and show the problem next to the medicine.
- I also compare the allergies with the medicines. That's how the app finds an epinephrine auto-injector with no current allergy on file.

**Where to look in the code**

- Send all six requests: [js/records.js, line 109](js/records.js#L109-L118)
- Ask for the patient: [js/records.js, line 73](js/records.js#L73-L83)
- Ask for one list and read every page of it: [js/records.js, line 91](js/records.js#L91-L107)
- Check that a record is about this patient: [js/records.js, line 158](js/records.js#L158-L164)
- Follow a medicine to its health problem: [js/records.js, line 242](js/records.js#L242-L255)
- Compare allergies and medicines: [js/records.js, line 365](js/records.js#L365-L384)

---

## Requirement 3: SMART workflow and settings

I use [fhirclient](https://github.com/smart-on-fhir/client-js) 3.0.2, the SMART on FHIR JavaScript library. The file is in this repository, so my pages don't load code from another site.

**Launch type.** It's a standalone launch. You open my app first, and my app sends you to the server to sign in. The server address is in my settings, and you pick the patient on the sandbox's sign-in page. In an EHR launch, the health record system opens the app and sends it the `iss` and a `launch` value. See [js/connect.js, line 7](js/connect.js#L7-L25).

**FHIR server base URL (`iss`).** That's the address of the FHIR server my app reads from: `https://launch.smarthealthit.org/v/r4/sim/<my registration>/fhir`. The library adds `/.well-known/smart-configuration` to it and reads a small file there. That file has the authorization address, where you sign in, and the token address, where the code gets traded for a token. See [js/config.js, line 5](js/config.js#L5-L7).

**Client ID.** `l2-access-check`. It's my app's public name on that server. It says which app is asking, not which patient. It's not a client secret. That's a password for apps that can hide one. It's not an access token either. That's what lets my app read this patient's records for a limited time. See [js/config.js, line 9](js/config.js#L9-L10).

**Scopes.** That's what my app asks permission for. `r` reads one record by its ID. `s` searches a list. I only ask for the one I use, and I never ask to create, update or delete. See [js/config.js, line 15](js/config.js#L15-L24).

- `launch/patient`: asks the server to let you pick a patient, and to send my app that patient's ID. The sandbox's approve page calls this "Read all data about the selected patient", but it doesn't cover any records ([HL7's definition](https://hl7.org/fhir/smart-app-launch/STU2.2/scopes-and-launch-context.html)). That's why every kind of record below has its own scope.
- `patient/Patient.r`: reads that one person's name, birth date and contact details. It doesn't search for people.
- `patient/Coverage.s`: searches insurance, so you can check your plan before the visit.
- `patient/AllergyIntolerance.s`: searches allergies, for the list and to compare them with your medicines.
- `patient/MedicationRequest.s`: searches medicine orders, for the list and for that same comparison.
- `patient/Condition.s`: searches health problems, for the list and to show what a medicine was ordered for.
- `patient/Immunization.s`: searches vaccines, for the list.

A server can grant fewer scopes than I asked for. The token response says which ones I got, and I check that list before every request ([js/records.js, line 133](js/records.js#L133-L147)). If a scope is missing, my app doesn't send the request. The page says "Not allowed to read" instead of showing an empty list. This sandbox grants all seven when you press Approve, so the other case was tested with a changed token response, in a test browser.

**Redirect URI.** `https://lbernalu.github.io/L2-Access-Check/app.html`. That's the page the browser comes back to after you sign in. It has to match the address I registered, letter by letter. The one-time code goes there. If the server accepted any address, the code could end up on someone else's site. See [js/config.js, line 12](js/config.js#L12-L13).

**`FHIR.oauth2.authorize()`** starts the sign-in. It makes a random `state` value and a PKCE pair, keeps them in the tab, and sends the browser to the authorization address. See [js/connect.js, line 11](js/connect.js#L11-L19).

**`FHIR.oauth2.ready()`** finishes the sign-in on `app.html`. It checks the `state` value and trades the one-time code and the PKCE verifier for an access token. Then it gives me a client that adds the token to every FHIR request. If you reload, it uses the token that's already in the tab. See [js/app.js, line 6](js/app.js#L6-L9).

**The whole trip, in order**

1. You press Connect. The library reads the server's configuration file.
2. The browser goes to the sandbox with the client ID, the scopes, the redirect URI, the server address, the `state` value and the PKCE challenge.
3. You pick a patient, press Login and press Approve.
4. The sandbox sends the browser back to `app.html` with a one-time code and the same `state` value.
5. The library sends the code and the PKCE verifier to the token address. The access token, the granted scopes and the patient's ID come back.
6. My app asks for that patient's records, and every request carries the access token.

If the `state` value doesn't match, the sign-in didn't start in this tab, and the library stops. PKCE protects the one-time code. The library makes up a random value (the verifier) and first sends only a hash of it (the challenge). If someone steals the code, they can't use it without the verifier.

**Patient context.** The token response has the ID of the patient who signed in. If it's not there, my app stops and asks for nothing. It never guesses. See [js/app.js, line 11](js/app.js#L11-L13).

**My registration.** This sandbox has no accounts. It keeps my registration inside the server address, in the long text between `/sim/` and `/fhir`. That's how it knows what to refuse: a different client ID, a different redirect address, an extra scope, or a request without PKCE. In the tests it refused all four.

---

## Requirement 4: Accurate and understandable information

**How it shows the information.** The page talks to the patient. It says Medicines, not MedicationRequest. It says Dec 25, 1992, not 1992-12-25. What to ask about comes first. Then there are six numbered parts. Each one says what came back and asks one question. Past items are folded away.

**Missing doesn't mean none.** A list can come back in four ways, and I keep them apart:

| What happened | What the page says |
|---|---|
| Records came back | How many. Past ones are folded away. |
| The list was empty | "No allergy records came back. That does not mean you have no allergies. It means this server has none on file." |
| My app has no permission | "Not allowed to read" and "There may be something on file." |
| The request broke | "Did not load" and "There may be something on file." **Try again** sends it again. |

- My app never writes "no known allergies" by itself. If a clinician put that in the chart, it shows as a record, in the clinic's words.
- The patient's own details work the same way. A name that didn't load says "not loaded", never "not on file".
- After **Try again**, a list can load and the question changes. Then the answer to the old question leaves the slip.
- A blank field says "Not recorded". If a medicine links to a health problem that didn't load, the page says "A health problem not shown here".
- If the chart marks an entry as a mistake, I leave it out, and the page says how many are left out.
- What the patient types always says "Patient says (not verified)", so nobody mixes it up with the chart.
- The medicine list says "Ordered on", because an order doesn't prove that the patient takes the medicine.

**What the information can't tell you**

- It's only five lists. Lab results, visits and notes aren't in it.
- It doesn't look up whether the patient needs an interpreter. The page says so, and the patient can write it down.
- The epinephrine check is the only one that compares two lists. It asks a question. It doesn't check allergies or drug interactions, and it's not medical advice.

---

## Requirement 5: Responsible development

**Synthetic data.** My app only connects to the SMART Health IT sandbox. Both patients are made up. The page, the slip, the QR code and the IPS file all say so.

**Secret protection**

- There's no secret to leak. A browser app can't hide one, so mine is registered as a public app. PKCE protects the sign-in.
- The access token is never in the code, never in this repository and never on the screen. The page only says "Received. Hidden." So it's not in my video either.
- After you approve, the address bar shows the one-time code for a moment. That's not the token. The library takes the code out of the address and trades it right away. Without the right PKCE verifier it's useless. In a test with a wrong one, the sandbox refused.
- The library keeps the token in the tab's session storage. Sign out clears it. Closing the tab clears it too.
- The sandbox's sign-in page handles the password. My app never sees it.
- The pages can only load files from this site and only send requests to the sandbox (content security policy, [app.html, line 7](app.html#L7-L8)).
- Text from the server goes on the page as text, never as HTML, so a record can't run code.

**What my app can't do**

- It's a prototype for learning. It's not ready for real health information, and it hasn't had a security review.
- It works with one sandbox and two test patients. It was never connected to a real clinic system.
- It only does standalone launch.
- It can't change the clinic's record.
- Sign out clears the tab, but this sandbox has no way to cancel a token early. The token ends by itself after one hour.
- It was tested in Chromium at phone and desktop sizes, and in Firefox and WebKitGTK in a wide and a narrow window. It wasn't tested in Safari itself, on a real phone, or with a front desk scanner.

---

## Requirement 6: "Kill the Clipboard" feature

My app is for patients. The front desk slip is meant to replace the paper form you fill out again at every visit.

**What it shares.** Your name, your birth date, what to check, your answers, and a short summary of what's on file. You choose which lists go on it. If you leave one off, the slip says so and gives no hint of what's in it.

**How it works**

1. The app reads your record, and you answer one question in each part.
2. [js/slip.js](js/slip.js) makes one slip. The screen, the printed page and the QR code all come from it, so they never disagree.
3. You show the code or hand over the page.
4. **Save IPS file** saves your record as an International Patient Summary, HL7's standard for a short health summary ([js/ips.js](js/ips.js)). Your own answers go in a separate section.

**What the front desk can open.** The QR code holds plain text, not a link. A scanner that reads QR codes gets the words on the slip. **What the scanner reads** on the page shows the same text. If your notes make the slip too long, the code holds a shorter version, or the page says to print it. A phone camera can act differently. An iPhone may offer to search the web for the words. The IPS file is a FHIR document (JSON) for a system that can read IPS.

**How it cuts repeated work.** You check what's already on file and only write down what changed. The front desk sees what's missing and reads your answers instead of handwriting.

**What works now**

- The slip on the screen, on paper and as a QR code.
- Leaving any list off.
- Saving the IPS file. HL7's FHIR validator found 0 errors against IPS 2.0.1 for both patients on December 24, 2026. It ran offline, so it couldn't look up the LOINC, SNOMED CT, RxNorm and CVX codes. IPS has no insurance section, so insurance is on the slip only.

**What's planned**

- A SMART Health Link, the kind of code CMS describes in its guide. The code would open the IPS file, and the patient could turn it off later. That needs a server that holds the file. The starter app uses a public demo server for it. My app doesn't send your record to any other server, so I left this out for now.
- Loading the IPS file into a clinic's system. Today the front desk reads the slip and types what it needs.

**Be careful with the code.** It has no password, so anyone who scans it can read it. The page says so. That's okay for made-up patients. For real patients it would have to be a SMART Health Link with an expiry date.

---

## The files

- [index.html](index.html) and [js/connect.js](js/connect.js): the start page. It begins the sign-in.
- [app.html](app.html) and [js/app.js](js/app.js): the record page. It finishes the sign-in and asks for the records.
- [js/config.js](js/config.js): my public SMART settings.
- [js/records.js](js/records.js): sends the requests, reads the records and finds the gaps.
- [js/page.js](js/page.js), [js/el.js](js/el.js) and [css/app.css](css/app.css): draw the page.
- [js/signin.js](js/signin.js): the part named "How this app signed in".
- [js/slip.js](js/slip.js) and [js/code.js](js/code.js): the slip and its QR code.
- [js/ips.js](js/ips.js): the IPS file.
- [record.html](record.html), [js/record.js](js/record.js) and [css/record.css](css/record.css): a page for recording the demo, on a computer or a phone. The app is inside the red frame, and my notes are outside of it. The app doesn't need it.
- [tests/](tests): tests that don't need a browser or a network.

There's no build step and no server of my own. GitHub Pages serves these files as they are. To run the tests, use `npm test` with Node.js 22 or later. You don't have to install anything.

**To run your own copy:** the sandbox only sends people back to my registered address, so a copy at another address can't sign in with my settings. Change `redirectUri` in [js/config.js](js/config.js), type the same address on the [launcher's](https://launch.smarthealthit.org/) registration page, and put the server address it gives you in `iss`.

## Credits

- [fhirclient](https://github.com/smart-on-fhir/client-js) 3.0.2 by Boston Children's Hospital, Apache 2.0. I didn't change it.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase, MIT. The file was renamed from `qrcode.mjs` to `qrcode.js`. Nothing else was changed.
- [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), the font, SIL Open Font License 1.1. It was made for readers with low vision.

HL7® and FHIR® are the registered trademarks of Health Level Seven International and their use does not constitute endorsement by HL7. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.
