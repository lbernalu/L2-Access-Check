// Draws a QR code as one black shape on white. The white edge is part of the code. Scanners need it.
import { qrcode } from "../vendor/qrcode-generator/qrcode.js";

const SVG = "http://www.w3.org/2000/svg";
const EDGE = 4;

export function drawCode(text) {
  qrcode.stringToBytes = (words) => [...new TextEncoder().encode(words)];
  const code = qrcode(0, "L"); // 0 picks the smallest size that fits
  code.addData(text);
  code.make();

  const size = code.getModuleCount();
  let shape = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) if (code.isDark(row, col)) shape += `M${col} ${row}h1v1h-1z`;
  }

  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `${-EDGE} ${-EDGE} ${size + 2 * EDGE} ${size + 2 * EDGE}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "QR code with the words on this slip");
  svg.setAttribute("shape-rendering", "crispEdges");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", shape);
  svg.append(path);
  return svg;
}
