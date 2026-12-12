// A preset describes the look of an exported document. Every length is in points and
// every property is something Word can render, so the preview and the .docx can agree.

/** A hex color such as "#1f2328", or the name of an entry in `Preset.colors`. */
export type ColorRef = string;

export type FontRole = "body" | "heading" | "mono";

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
    size: "A4" | "Letter";
    /** Top, right, bottom, left. */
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
}
