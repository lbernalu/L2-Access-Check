// Draws the code on the start page's example slip, from the words on that slip.
import { drawCode } from "./code.js";

const words = document.querySelector("#sample-words").textContent.trim().replace(/\s*\n\s*/g, "\n");
document.querySelector("#sample-code").append(drawCode(`EXAMPLE. NOT A REAL PATIENT.\n${words}`));
