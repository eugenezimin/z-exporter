// A preset describes the look of an exported document. Every length is in points and
// every property is something Word can render, so the preview and the .docx can agree.

import type { SyntaxToken } from "../model/types";

/** A hex color such as "#1f2328", or the name of an entry in `Preset.colors`. */
export type ColorRef = string;

export type FontRole = "body" | "heading" | "mono";

/** Paper sizes Word offers by name; their dimensions are in presets/page.ts. */
export type PaperSize = "A3" | "A4" | "A5" | "B5" | "Letter" | "Legal" | "Tabloid" | "Executive";

export type Orientation = "portrait" | "landscape";

/** Where page numbers sit: nowhere, or at the left, center or right of the top or bottom margin. */
export type PageNumberPosition =
  | "none"
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface HeadingStyle {
  size: number;
  bold: boolean;
  italic?: boolean;
  color?: ColorRef;
  font?: FontRole;
  /** Multiple of the font size; defaults to the body line height. */
  lineHeight?: number;
  spaceBefore: number;
  spaceAfter: number;
}

export interface Preset {
  id: string;
  name: string;
  page: {
    size: PaperSize;
    /** Defaults to portrait. */
    orientation?: Orientation;
    /** Top, right, bottom, left, as seen on the page the way it is turned. */
    margins: [number, number, number, number];
  };
  fonts: Record<FontRole, string>;
  colors: { text: string } & Record<string, string>;
  body: {
    /** Alignment of body paragraphs and list items; headings, tables and code stay left-aligned. */
    align: "left" | "justify";
    size: number;
    /** Multiple of the font size, rendered in Word as exact line spacing. */
    lineHeight: number;
    spaceBefore: number;
    spaceAfter: number;
  };
  headings: Record<"h1" | "h2" | "h3" | "h4" | "h5" | "h6", HeadingStyle>;
  lists: {
    /** Indent added per nesting level. */
    indent: number;
    /** Smallest distance from the start of the marker to the item text. */
    hanging: number;
    /** Smallest space between the end of the widest marker and the item text. */
    gap: number;
    /** Bullet glyphs by nesting level, repeating when nesting goes deeper. */
    bullets: string[];
    /** Space after each list item, used instead of the body paragraph spacing. */
    itemSpacing: number;
  };
  inlineCode: {
    size: number;
    color: ColorRef;
    background: ColorRef;
  };
  link: {
    color: ColorRef;
    underline: boolean;
  };
  highlight: {
    background: ColorRef;
  };
  codeBlock: {
    size: number;
    lineHeight: number;
    color: ColorRef;
    background: ColorRef;
    border: ColorRef;
    borderWidth: number;
    /** Vertical and horizontal padding inside the block. */
    padding: [number, number];
    spaceAfter: number;
    /** Color of each kind of syntax token, chosen to read well on the block's background. */
    syntax: Record<SyntaxToken, ColorRef>;
  };
  table: {
    /** "full" stretches every table across the text width, as Obsidian's reading view does. */
    width: "full" | "content";
    size: number;
    lineHeight: number;
    border: ColorRef;
    borderWidth: number;
    headerBackground: ColorRef;
    headerColor: ColorRef;
    headerBold: boolean;
    /** Vertical and horizontal padding inside each cell. */
    cellPadding: [number, number];
    spaceAfter: number;
  };
  rule: {
    color: ColorRef;
    width: number;
    spaceBefore: number;
    spaceAfter: number;
  };
  image: {
    align: "left" | "center";
  };
  /** Page numbers, set in the body font halfway between the paper's edge and the text. */
  pageNumbers: {
    position: PageNumberPosition;
    /** The text of each number, where {page} stands for the page and {total} for the number of pages. */
    format: string;
    size: number;
    color: ColorRef;
  };
}
