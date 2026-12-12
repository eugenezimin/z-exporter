// Prints an HTML page to PDF with the Chromium inside Obsidian, through Electron's <webview>,
// which renders the page in its own context and exposes printToPDF.

import { pageSizePoints } from "../compile/css";
import type { Preset } from "../presets/types";

interface WebviewElement extends HTMLElement {
  executeJavaScript(code: string): Promise<unknown>;
  printToPDF(options: Record<string, unknown>): Promise<Uint8Array>;
}

const LOAD_TIMEOUT_MS = 15000;
const POINTS_PER_INCH = 72;

function waitFor(target: HTMLElement, event: string, timeoutMs: number, failure: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(failure)), timeoutMs);
    target.addEventListener(
      event,
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

export async function printHtmlToPdf(html: string, preset: Preset): Promise<Uint8Array> {
  const page = pageSizePoints(preset);
  const [top, right, bottom, left] = preset.page.margins;
  const webview = document.createElement("webview") as WebviewElement;
  webview.setAttribute("src", "about:blank");
  webview.setCssStyles({
    position: "fixed",
    left: "-100000px",
    top: "0",
    width: `${(page.width * 4) / 3}px`,
    height: "1000px",
  });
  document.body.appendChild(webview);

  try {
    await waitFor(webview, "dom-ready", LOAD_TIMEOUT_MS, "PDF export needs Electron's webview, which didn't start");
    // Replaces the blank page with ours, then waits until its pictures and fonts are ready.
    await webview.executeJavaScript(`
      document.open();
      document.write(${JSON.stringify(html)});
      document.close();
      Promise.all(Array.from(document.images, (img) => img.decode().catch(() => undefined)))
        .then(() => document.fonts.ready)
        .then(() => true);
    `);
    return await webview.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      pageSize: { width: page.width / POINTS_PER_INCH, height: page.height / POINTS_PER_INCH },
      margins: {
        top: top / POINTS_PER_INCH,
        right: right / POINTS_PER_INCH,
        bottom: bottom / POINTS_PER_INCH,
        left: left / POINTS_PER_INCH,
      },
      displayHeaderFooter: false,
      generateDocumentOutline: true,
      generateTaggedPDF: true,
    });
  } finally {
    webview.remove();
  }
}
