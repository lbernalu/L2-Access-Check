// Draws a QR code: one small black square for each dark spot, on white.
// The white edge around it is part of the code. Scanners need it.
import { qrcode } from "../vendor/qrcode-generator/qrcode.js";

const EDGE = 4;

export function drawCode(text) {
  qrcode.stringToBytes = (words) => Array.from(new TextEncoder().encode(words)); // so letters like é work too
  const code = qrcode(0, "L"); // 0 picks the smallest size that fits the text
  code.addData(text);
  code.make();

  // "M3 5h1v1h-1z" draws one square at column 3, row 5.
  const size = code.getModuleCount();
  let squares = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (code.isDark(row, col)) squares += `M${col} ${row}h1v1h-1z`;
    }
  }

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `${-EDGE} ${-EDGE} ${size + 2 * EDGE} ${size + 2 * EDGE}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "QR code with the words on this slip");
  svg.setAttribute("shape-rendering", "crispEdges");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", squares);
  svg.append(path);
  return svg;
}
