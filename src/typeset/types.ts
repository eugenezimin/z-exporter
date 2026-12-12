// Types shared by the text layout engine: styled text going in, positioned lines coming out.

/** What layout needs from a font: glyphs, widths and vertical metrics. SfntFont satisfies it. */
export interface TypesetFont {
  glyphFor(codePoint: number): number;
  advance(glyph: number): number;
  unitsPerEm: number;
  ascender: number;
  descender: number;
  underlinePosition: number;
  underlineThickness: number;
  strikeoutPosition: number;
  strikeoutSize: number;
}

/** A face chosen for a family and style, and whether bold or italic must be faked. */
export interface FaceChoice {
  font: TypesetFont;
  syntheticBold: boolean;
  syntheticItalic: boolean;
}

/** Supplies faces by family and style, and the fallback faces for characters a face lacks. */
export interface FontSource {
  face(family: string, bold: boolean, italic: boolean): FaceChoice;
  readonly fallbacks: readonly FaceChoice[];
}

/** The look of a run of text, in points and hexadecimal colors without "#". */
export interface RunStyle {
  family: string;
  bold: boolean;
  italic: boolean;
  size: number;
  color: string;
  background?: string;
  underline?: boolean;
  strike?: boolean;
  /** Target of a link the run belongs to. */
  href?: string;
}

export type StyledInline =
  | { kind: "text"; text: string; style: RunStyle }
  | { kind: "break" }
  | { kind: "image"; width: number; height: number; image: unknown };

export type Alignment = "left" | "center" | "right" | "justify";

/** Where the baseline sits inside a line of the given height, measured from the line's top. */
export type BaselineRule = (lineHeight: number, ascent: number, descent: number) => number;

export interface ParagraphOptions {
  /** Width available to the text, in points. */
  width: number;
  /** Exact line height, in points; lines holding a picture grow to fit it. */
  lineHeight: number;
  align: Alignment;
  baseline?: BaselineRule;
}

export interface TextFragment {
  kind: "text";
  x: number;
  width: number;
  text: string;
  face: FaceChoice;
  size: number;
  color: string;
}

export interface ImageFragment {
  kind: "image";
  x: number;
  width: number;
  height: number;
  image: unknown;
}

export type Fragment = TextFragment | ImageFragment;

/** Backgrounds, underlines, strikethroughs and link areas, already merged across fragments. */
export interface Decoration {
  kind: "background" | "underline" | "strike" | "link";
  x: number;
  width: number;
  /** For backgrounds, underlines and strikethroughs. */
  color?: string;
  /** Vertical position relative to the baseline (positive is up) and thickness, for lines. */
  y?: number;
  thickness?: number;
  /** For backgrounds: how far the box reaches above and below the baseline. */
  ascent?: number;
  descent?: number;
  href?: string;
}

export interface Line {
  height: number;
  /** Distance from the top of the line to its baseline. */
  baseline: number;
  /** Width of the content, without trailing spaces. */
  width: number;
  fragments: Fragment[];
  decorations: Decoration[];
}
