// Prints an HTML page to PDF with the Chromium inside Obsidian, through Electron's <webview>,
// which renders the page in its own context and exposes printToPDF.

import { printPage } from "../compile/css";
import type { Preset } from "../presets/types";
import { pageNumberTemplates } from "./print-templates";
import { waitUntil, withTimeout } from "../util/async";

interface WebviewElement extends HTMLElement {
  executeJavaScript(code: string): Promise<unknown>;
  printToPDF(options: Record<string, unknown>): Promise<Uint8Array>;
}

declare global {
  interface HTMLElementTagNameMap {
    webview: WebviewElement;
  }
}

const START_TIMEOUT_MS = 15_000;
const LOAD_TIMEOUT_MS = 60_000;
const PRINT_TIMEOUT_MS = 180_000;
const POINTS_PER_INCH = 72;

function once(target: HTMLElement, event: string): Promise<void> {
  return new Promise((resolve) => target.addEventListener(event, () => resolve(), { once: true }));
}

export async function printHtmlToPdf(html: string, preset: Preset): Promise<Uint8Array> {
  const page = printPage(preset);
  const [top, right, bottom, left] = page.margins;
  const numbers = pageNumberTemplates(preset);
  // Chromium stops rendering pages it considers hidden, so the webview stays inside the window,
  // fully transparent and behind everything (see styles.css), with background throttling off.
  const webview = createEl("webview", {
    cls: "z-exporter-print-frame",
    attr: { webpreferences: "backgroundThrottling=false", src: "about:blank" },
  });
  webview.setCssProps({ "--z-exporter-page-width": `${Math.round((page.width * 4) / 3)}px` });
  const started = once(webview, "dom-ready");
  activeDocument.body.appendChild(webview);

  try {
    await withTimeout(started, START_TIMEOUT_MS, "PDF export couldn't start Electron's webview");

    // The script returns right after writing the page; readiness is checked by polling below,
    // because in-page promises such as document.fonts.ready only settle when frames are drawn.
    await withTimeout(
      webview.executeJavaScript(`document.open(); document.write(${JSON.stringify(html)}); document.close(); true`),
      LOAD_TIMEOUT_MS,
      "PDF export couldn't load the page into the webview",
    );
    await waitUntil(
      async () =>
        (await webview.executeJavaScript(
          `document.readyState === "complete" && Array.from(document.images).every((img) => img.complete)`,
        )) === true,
      { intervalMs: 100, timeoutMs: LOAD_TIMEOUT_MS, message: "PDF export timed out waiting for the page and its pictures" },
    );

    return await withTimeout(
      webview.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        pageSize: { width: page.width / POINTS_PER_INCH, height: page.height / POINTS_PER_INCH },
        margins: {
          top: top / POINTS_PER_INCH,
          right: right / POINTS_PER_INCH,
          bottom: bottom / POINTS_PER_INCH,
          left: left / POINTS_PER_INCH,
        },
        // Chromium draws the page numbers itself; the page's CSS leaves them out (see compileCss).
        ...(numbers ? { displayHeaderFooter: true, ...numbers } : { displayHeaderFooter: false }),
        generateDocumentOutline: true,
        generateTaggedPDF: true,
      }),
      PRINT_TIMEOUT_MS,
      "PDF export timed out while printing",
    );
  } finally {
    webview.remove();
  }
}
