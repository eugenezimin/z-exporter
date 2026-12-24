// The intermediate document model sits between Obsidian's rendered HTML and the
// Word writer. It records what the content is and leaves how it looks to the preset.

export interface Marks {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  highlight?: boolean;
  /** Target of a hyperlink: an external URL, or the heading an internal link points at as "#Heading". */
  href?: string;
  /** Text rendered from an Obsidian internal link, styled like a link; only same-note heading targets are clickable. */
  internalLink?: boolean;
}

export interface TextRun {
  kind: "text";
  text: string;
  marks: Marks;
}

export interface LineBreak {
  kind: "break";
}

export interface Image {
  kind: "image";
  /** URL the rendered <img> loaded, used later to fetch the bytes. */
  src: string;
  alt: string;
  /** Rendered size in points, so the picture keeps the size it had in the render. */
  width: number;
  height: number;
  /** True when the note set the size itself, as in ![[picture.png|300]], which always wins. */
  sized: boolean;
  /** Filled in by the image loader before writing. */
  data?: ImageData;
}

export interface ImageData {
  /** SVG stays vector only where a browser shows it; Word and the built-in PDF get it as PNG. */
  type: "png" | "jpg" | "gif" | "bmp" | "svg";
  bytes: Uint8Array;
}

export type Inline = TextRun | LineBreak | Image;

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface Heading {
  kind: "heading";
  level: HeadingLevel;
  content: Inline[];
}

export interface Paragraph {
  kind: "paragraph";
  content: Inline[];
}

export interface ListItem {
  /** The first paragraph carries the bullet or number, later blocks hang under it. */
  blocks: Block[];
}

export interface List {
  kind: "list";
  ordered: boolean;
  /** First number of an ordered list. */
  start: number;
  items: ListItem[];
}

/**
 * Kinds of source code token a preset colors in code blocks. Prism's many token names fold into
 * these few, and text outside every token keeps the code block's own color.
 */
export type SyntaxToken =
  | "comment"
  | "keyword"
  | "string"
  | "number"
  | "function"
  | "type"
  | "tag"
  | "attribute"
  | "variable"
  | "inserted"
  | "deleted";

/** A stretch of source code within one line, colored as its token when it has one. */
export interface CodeSpan {
  text: string;
  token?: SyntaxToken;
}

export interface CodeBlock {
  kind: "code";
  language: string;
  /** Source lines with their whitespace kept exactly, each split into spans; an empty line has none. */
  lines: CodeSpan[][];
}

export interface ThematicBreak {
  kind: "rule";
}

export type CellAlignment = "left" | "center" | "right";

export interface TableCell {
  content: Inline[];
}

export interface Table {
  kind: "table";
  /** Alignment per column, undefined where the Markdown left it unset. */
  align: (CellAlignment | undefined)[];
  /** Rendered column widths in points; empty when the renderer gave no layout. */
  columnWidths: number[];
  header: TableCell[];
  rows: TableCell[][];
}

export type Block = Heading | Paragraph | List | CodeBlock | ThematicBreak | Table;

export interface DocumentModel {
  title: string;
  blocks: Block[];
}
