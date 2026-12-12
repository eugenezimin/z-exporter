import type { Preset } from "./types";

// Fonts that ship with both macOS and Windows, so the built-in preset travels well.
export const PLAIN: Preset = {
  id: "plain",
  name: "Plain",
  page: { size: "A4", margins: [72, 72, 72, 72] },
  fonts: { body: "Arial", heading: "Arial", mono: "Courier New" },
  colors: {
    text: "#1f2328",
    heading: "#111418",
    accent: "#2563c9",
    muted: "#656d76",
    codeBackground: "#eff1f3",
    blockBackground: "#f6f8fa",
    border: "#d0d7de",
    highlight: "#fff3a3",
  },
  body: { size: 11, lineHeight: 1.5, spaceBefore: 0, spaceAfter: 8 },
  headings: {
    h1: { size: 22, bold: true, color: "heading", font: "heading", lineHeight: 1.25, spaceBefore: 20, spaceAfter: 10 },
    h2: { size: 17, bold: true, color: "heading", font: "heading", lineHeight: 1.25, spaceBefore: 18, spaceAfter: 8 },
    h3: { size: 14, bold: true, color: "heading", font: "heading", lineHeight: 1.3, spaceBefore: 14, spaceAfter: 6 },
    h4: { size: 12, bold: true, color: "heading", font: "heading", lineHeight: 1.3, spaceBefore: 12, spaceAfter: 6 },
    h5: { size: 11, bold: true, color: "heading", font: "heading", lineHeight: 1.4, spaceBefore: 10, spaceAfter: 4 },
    h6: { size: 11, bold: true, italic: true, color: "muted", font: "heading", lineHeight: 1.4, spaceBefore: 10, spaceAfter: 4 },
  },
  lists: { indent: 18, hanging: 14, gap: 5, bullets: ["•", "◦", "▪"], itemSpacing: 2 },
  inlineCode: { size: 10, color: "text", background: "codeBackground" },
  link: { color: "accent", underline: true },
  highlight: { background: "highlight" },
  codeBlock: {
    size: 9.5,
    lineHeight: 1.45,
    color: "text",
    background: "blockBackground",
    border: "border",
    borderWidth: 0.75,
    padding: [8, 10],
    spaceAfter: 10,
  },
  table: {
    width: "full",
    size: 10,
    lineHeight: 1.35,
    border: "border",
    borderWidth: 0.75,
    headerBackground: "blockBackground",
    headerColor: "text",
    headerBold: true,
    cellPadding: [4, 6],
    spaceAfter: 10,
  },
  rule: { color: "border", width: 1, spaceBefore: 12, spaceAfter: 12 },
  image: { align: "center" },
};

export const BUILTIN_PRESETS: readonly Preset[] = [PLAIN];
