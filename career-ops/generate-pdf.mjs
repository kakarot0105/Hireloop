#!/usr/bin/env node
/**
 * Render an HTML file to PDF via Playwright Chromium.
 * Usage: node generate-pdf.mjs <input.html> <output.pdf> [--format=letter|a4]
 */
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function resolvePlaywright() {
  const local = path.join(__dirname, "node_modules", "playwright");
  if (fs.existsSync(local)) return require(local);
  try {
    return require("playwright");
  } catch {
    throw new Error(
      "Playwright not found. Run: cd career-ops && npm install && npx playwright install chromium"
    );
  }
}

const [,, htmlPath, pdfPath, ...rest] = process.argv;
if (!htmlPath || !pdfPath) {
  console.error("Usage: node generate-pdf.mjs <input.html> <output.pdf> [--format=letter|a4]");
  process.exit(1);
}

const formatArg = rest.find((a) => a.startsWith("--format="));
const format = (formatArg?.split("=")[1] || "letter").toLowerCase();

const { chromium } = resolvePlaywright();

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const absHtml = path.resolve(htmlPath);
  await page.goto(`file://${absHtml}`, { waitUntil: "networkidle" });
  await page.pdf({
    path: path.resolve(pdfPath),
    format: format === "a4" ? "A4" : "Letter",
    printBackground: true,
    margin: { top: "0.5in", right: "0.5in", bottom: "0.5in", left: "0.5in" },
  });
  console.log(`PDF written: ${pdfPath}`);
} finally {
  await browser.close();
}
