// A page for recording a demo on a phone. It is not part of the app.
// The app or its code is on top, and that half goes in the video. My notes are below it, one card at a time.
//
// The notes are in the address, after the #. A browser never sends that part to a server.
// Each line is one card: what to show | what to press | what to say
//   # Sign-in                             a new part
//   app | | This is my app.               shows the app
//   app #connect | Press Connect | ...    shows the app and circles that button
//   js/config.js 16-24 | | ...            shows this file and marks these lines
import { SMART } from "./config.js";
import { el } from "./el.js";

const EXAMPLE = `# The app
app #connect | Press Connect | Say what the app is for.
app | Press Login, then Approve | Say what the sandbox asks.
app .gaps | | Say what the app found.
# The code
js/connect.js 13 | | Say what this line does.`;

const SANDBOX = new URL(SMART.iss).host;
let cards = [];
let now = 0; // the number of the card on the screen
let circled = ""; // what to circle in the app, as a CSS selector
let scrolled = false; // true when the app has already moved to it
let startedAt = 0; // when I pressed Next for the first time

function $(selector) {
  return document.querySelector(selector);
}

// ---------------------------------------------------------------- the notes

function readCards(text) {
  const list = [];
  let part = "";
  for (const line of text.split("\n")) {
    if (line.startsWith("# ")) part = line.slice(2).trim();
    else if (line.includes("|")) {
      const [show, press, say] = line.split("|").map((piece) => piece.trim());
      list.push({ part, show, press, say });
    }
  }
  return list;
}

function start() {
  try {
    cards = readCards(decodeURIComponent(location.hash.slice(1)));
  } catch {
    cards = []; // the address was cut in the middle of a letter
  }
  $("#notes").hidden = cards.length === 0;
  $("#setup").hidden = cards.length > 0;
  if (cards.length === 0) {
    if (!$("#text").value) $("#text").value = EXAMPLE;
    return;
  }

  const first = { part: "Before you start", show: "app", press: "Don't read this one out loud", say: `${cards.length} cards are ready. Turn on the screen recording with the microphone. Then press Next and start reading.` };
  const last = { part: "The end", show: "app", press: "Don't read this one out loud", say: "That was the last card. Stop the recording." };
  cards = [first, ...cards, last];
  const parts = [...new Set(cards.map((card) => card.part))];
  $("#part").replaceChildren(...parts.map((part) => el("option", {}, part)));
  showCard(0);
}

function showCard(number) {
  now = number;
  const card = cards[now];
  const words = card.press.startsWith("Write: ") ? card.press.slice(7) : "";
  $("#part").value = card.part;
  $("#press").textContent = words ? "" : card.press;
  $("#write").textContent = `Write "${words}"`;
  $("#write").hidden = !words;
  $("#say").textContent = card.say;
  $("#after").textContent = now + 1 < cards.length - 1 && now > 0 ? cards[now + 1].say : "";
  $("#back").disabled = now === 0;
  $("#next").disabled = now === cards.length - 1;

  // Start with big letters and go smaller until the words fit. The gray words are the first to go.
  for (let size = 23; size > 14; size--) {
    $("#say").style.fontSize = size + "px";
    $("#after").hidden = size < 20;
    if ($("#words").scrollHeight <= $("#words").clientHeight) break;
  }

  const [place, target] = card.show.split(/\s+(.*)/); // "app #connect" becomes "app" and "#connect"
  $("#code").hidden = place === "app";
  circled = place === "app" ? target : "";
  scrolled = false;
  if (place !== "app") showCode(card, place, target);
}

// ---------------------------------------------------------------- the code

// Shows one file from this site, with its line numbers, and marks the lines I talk about.
async function showCode(card, file, lines) {
  const [from, to = from] = lines.split("-").map(Number);
  const text = await (await fetch(file)).text();
  if (card !== cards[now]) return; // I already pressed Next

  const rows = [];
  for (const line of text.trimEnd().split("\n")) {
    const [, code, comment] = line.match(/^(.*?)((?:\/\/ .*)?)$/); // what comes before the comment, and the comment
    const marked = rows.length + 1 >= from && rows.length + 1 <= to;
    rows.push(el("li", { class: marked ? "marked" : "" }, code, el("span", {}, comment), "\n"));
  }
  $("#code").replaceChildren(...rows);
  $("#where").textContent = "L2-Access-Check/" + file;

  const top = rows[from - 1].offsetTop;
  const bottom = rows[to - 1].offsetTop + rows[to - 1].offsetHeight;
  $("#code").scrollTop = (top + bottom - $("#code").clientHeight) / 2; // the marked lines in the middle
}

// ---------------------------------------------------------------- the app

// Runs before every picture the browser draws. It keeps the address line right and the red circle in its place,
// also while the record loads and while the page scrolls.
function follow() {
  const page = $("#app").contentDocument; // null while the sandbox is in the frame, because that is another site
  if ($("#code").hidden) $("#where").textContent = page ? page.location.host + page.location.pathname : SANDBOX;

  const boxes = [];
  if (page && circled) for (const piece of page.querySelectorAll(circled)) boxes.push(piece.getBoundingClientRect());
  const shown = boxes.filter((box) => box.width > 0); // a hidden piece has no width
  $("#circle").hidden = shown.length === 0;
  if (shown.length > 0) circle(page.defaultView, shown);
  requestAnimationFrame(follow);
}

// One circle around all the pieces. The first time, the app also scrolls to them.
function circle(view, boxes) {
  const top = Math.min(...boxes.map((box) => box.top));
  const left = Math.min(...boxes.map((box) => box.left));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  if (!scrolled) view.scrollBy(0, Math.min((top + bottom - view.innerHeight) / 2, top - 14)); // to the middle, or to its top when it is tall
  scrolled = true;

  const style = $("#circle").style;
  style.left = left * zoom() - 8 + "px";
  style.top = top * zoom() + $("#app").offsetTop - 8 + "px";
  style.width = (right - left) * zoom() + 16 + "px";
  style.height = (bottom - top) * zoom() + 16 + "px";
}

// The app is drawn a little smaller than it is. This says how much.
function zoom() {
  return $("#app").getBoundingClientRect().width / $("#app").offsetWidth;
}

$("#app").addEventListener("load", () => {
  const page = $("#app").contentDocument;
  if (!page) return;
  // The app's bars stay on the screen while you scroll. In this small frame they cover too much, so here they scroll away.
  for (const bar of page.querySelectorAll(".top, .bar")) bar.style.position = "static";
  page.addEventListener("pointerdown", showPress);
});

// A screen recording doesn't show where I press, so this draws a dot there.
function showPress(event) {
  const dot = el("div", { class: "dot" });
  dot.style.left = event.clientX * zoom() + "px";
  dot.style.top = event.clientY * zoom() + $("#app").offsetTop + "px";
  dot.addEventListener("animationend", () => dot.remove());
  $("#stage").append(dot);
}

// Types the words into the circled box, one letter at a time, so the phone's keyboard doesn't cover the screen.
async function write(words) {
  const box = $("#app").contentDocument?.querySelector(circled);
  if (!box) return;
  $("#write").disabled = true;
  box.value = "";
  for (const letter of words) {
    box.value += letter;
    box.dispatchEvent(new Event("input"));
    await new Promise((done) => setTimeout(done, 45));
  }
  $("#write").disabled = false;
}

// ---------------------------------------------------------------- the buttons and the clock

$("#next").addEventListener("click", () => {
  if (now === 0) startedAt = Date.now();
  showCard(now + 1);
});
$("#back").addEventListener("click", () => showCard(now - 1));
$("#write").addEventListener("click", () => write(cards[now].press.slice(7)));
$("#part").addEventListener("change", () => showCard(cards.findIndex((card) => card.part === $("#part").value)));
$("#use").addEventListener("click", () => {
  location.hash = encodeURIComponent($("#text").value);
});
window.addEventListener("hashchange", start);

setInterval(() => {
  if (!startedAt || now === cards.length - 1) return;
  const seconds = Math.floor((Date.now() - startedAt) / 1000);
  $("#clock").textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}, 500);

start();
follow();
