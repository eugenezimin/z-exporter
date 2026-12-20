// How the export dialog frames a web page for its preview, kept apart from the dialog so it can be
// tested without Obsidian.

/** The width of the browser window the small preview imitates, in CSS pixels, about that of an A4 page on screen. */
export const PREVIEW_WINDOW_WIDTH = 800;

/**
 * The page as the frame loads it. Its links open in a new window, which the sandbox forbids, so
 * clicking one leaves the preview where it is.
 */
export function framedPage(html: string): string {
  return html.replace("<head>", `<head><base target="_blank">`);
}

/** The scale that fits a window of `windowWidth` pixels into `available` pixels, never enlarging it. */
export function previewScale(available: number, windowWidth: number | undefined): number {
  if (!windowWidth || available <= 0) return 1;
  return Math.min(1, available / windowWidth);
}
