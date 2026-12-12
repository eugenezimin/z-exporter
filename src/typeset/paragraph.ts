// Lays out one paragraph: styled text and inline pictures in, positioned lines out. Lines are
// filled greedily, as Word fills them; justified lines widen only their spaces, and never on the
// paragraph's last line or before a manual line break.

import { splitByCoverage } from "../fonts/fallback";
import { breakOpportunities, SOFT_HYPHEN } from "./breaks";
import type {
  BaselineRule,
  Decoration,
  FaceChoice,
  FontSource,
  Fragment,
  Line,
  ParagraphOptions,
  RunStyle,
  StyledInline,
} from "./types";

/** Centers the glyphs' ascent and descent inside the line, as CSS does; Word's rule may differ. */
export const halfLeading: BaselineRule = (lineHeight, ascent, descent) => (lineHeight - (ascent + descent)) / 2 + ascent;

const EPSILON = 1e-6;
const OBJECT_REPLACEMENT = "￼";

interface CharAtom {
  kind: "char";
  text: string;
  width: number;
  style: RunStyle;
  face: FaceChoice;
  space: boolean;
  softHyphen: boolean;
  /** Width of the visible hyphen drawn when a line breaks at a soft hyphen. */
  hyphenWidth: number;
}

interface ImageAtom {
  kind: "image";
  width: number;
  height: number;
  image: unknown;
}

interface BreakAtom {
  kind: "break";
}

type Atom = CharAtom | ImageAtom | BreakAtom;

interface Unit {
  atoms: Atom[];
  width: number;
  /** Width of the spaces at the end, which don't count when the unit ends a line. */
  trailing: number;
  /** Extra width when the unit ends a line at a soft hyphen, which then shows a hyphen. */
  hyphen: number;
  forcedBreak: boolean;
}

/** Strut metrics for a paragraph, so even an empty line has a height and a baseline. */
export interface Strut {
  ascent: number;
  descent: number;
}

const metric = (face: FaceChoice, size: number, value: number) => (value * size) / face.font.unitsPerEm;

function charWidth(face: FaceChoice, size: number, char: string): number {
  return metric(face, size, face.font.advance(face.font.glyphFor(char.codePointAt(0)!)));
}

function atomsOf(inlines: readonly StyledInline[], fonts: FontSource): Atom[] {
  const atoms: Atom[] = [];
  for (const inline of inlines) {
    if (inline.kind === "break") {
      atoms.push({ kind: "break" });
    } else if (inline.kind === "image") {
      atoms.push({ kind: "image", width: inline.width, height: inline.height, image: inline.image });
    } else {
      const { style } = inline;
      const primary = fonts.face(style.family, style.bold, style.italic);
      const faces = [primary, ...fonts.fallbacks];
      for (const run of splitByCoverage(inline.text, faces.map((face) => face.font))) {
        const face = faces[run.font]!;
        for (const char of run.text) {
          const softHyphen = char === SOFT_HYPHEN;
          atoms.push({
            kind: "char",
            text: char,
            width: softHyphen ? 0 : charWidth(face, style.size, char),
            style,
            face,
            space: char === " ",
            softHyphen,
            hyphenWidth: softHyphen ? charWidth(face, style.size, "-") : 0,
          });
        }
      }
    }
  }
  return atoms;
}

/** Groups atoms into the pieces a line may not break inside. */
function unitsOf(atoms: Atom[]): Unit[] {
  const text = atoms.map((atom) => (atom.kind === "char" ? atom.text : atom.kind === "image" ? OBJECT_REPLACEMENT : "\n")).join("");
  // Break opportunities are in UTF-16 offsets; atoms can be two code units long.
  const atomAt = new Map<number, number>();
  let offset = 0;
  atoms.forEach((atom, index) => {
    atomAt.set(offset, index);
    offset += atom.kind === "char" ? atom.text.length : 1;
  });
  const breaksBefore = new Set(breakOpportunities(text).map((at) => atomAt.get(at)!));
  atoms.forEach((atom, index) => {
    // Pictures can be wrapped like words, and a manual break ends its unit.
    if (atom.kind === "image") {
      breaksBefore.add(index);
      breaksBefore.add(index + 1);
    }
    if (atom.kind === "break") breaksBefore.add(index + 1);
  });

  const units: Unit[] = [];
  let current: Atom[] = [];
  const flush = () => {
    if (current.length === 0) return;
    let trailing = 0;
    for (let index = current.length - 1; index >= 0; index -= 1) {
      const atom = current[index]!;
      if (atom.kind === "char" && atom.space) trailing += atom.width;
      else break;
    }
    const last = current.filter((atom) => !(atom.kind === "char" && atom.space)).at(-1);
    units.push({
      atoms: current,
      width: current.reduce((sum, atom) => sum + (atom.kind === "break" ? 0 : atom.width), 0),
      trailing,
      hyphen: last?.kind === "char" && last.softHyphen ? last.hyphenWidth : 0,
      forcedBreak: current.at(-1)?.kind === "break",
    });
    current = [];
  };
  atoms.forEach((atom, index) => {
    if (breaksBefore.has(index)) flush();
    current.push(atom);
  });
  flush();
  return units;
}

interface LineDraft {
  atoms: Atom[];
  endsWithBreak: boolean;
}

/** Fills lines greedily; a unit wider than a whole line is broken between characters. */
function fillLines(units: Unit[], width: number): LineDraft[] {
  const lines: LineDraft[] = [];
  let atoms: Atom[] = [];
  let used = 0;
  const flush = (endsWithBreak: boolean) => {
    lines.push({ atoms, endsWithBreak });
    atoms = [];
    used = 0;
  };
  for (const unit of units) {
    const needed = unit.width - unit.trailing + unit.hyphen;
    if (atoms.length > 0 && used + needed > width + EPSILON) flush(false);
    if (atoms.length === 0 && needed > width + EPSILON) {
      for (const atom of unit.atoms) {
        const atomWidth = atom.kind === "break" ? 0 : atom.width;
        const isSpace = atom.kind === "char" && atom.space;
        if (atoms.length > 0 && !isSpace && used + atomWidth > width + EPSILON) flush(false);
        atoms.push(atom);
        used += atomWidth;
      }
    } else {
      atoms.push(...unit.atoms);
      used += unit.width;
    }
    if (unit.forcedBreak) flush(true);
  }
  if (atoms.length > 0 || lines.length === 0 || lines.at(-1)!.endsWithBreak) flush(false);
  return lines;
}

function decorationKey(decoration: Decoration): string {
  return [decoration.kind, decoration.color, decoration.href, decoration.y, decoration.thickness, decoration.ascent, decoration.descent].join("|");
}

function positionLine(draft: LineDraft, lastLine: boolean, options: ParagraphOptions, strut: Strut): Line {
  const visible = [...draft.atoms];
  // Spaces at the end of a line take no room, and a soft hyphen there becomes a visible hyphen.
  while (visible.length > 0) {
    const last = visible.at(-1)!;
    if (last.kind === "break" || (last.kind === "char" && last.space)) visible.pop();
    else break;
  }
  const endsAtSoftHyphen = visible.at(-1)?.kind === "char" && (visible.at(-1) as CharAtom).softHyphen;
  const content = visible.filter((atom): atom is CharAtom | ImageAtom => atom.kind !== "break");
  const naturalWidth =
    content.reduce((sum, atom) => sum + atom.width, 0) + (endsAtSoftHyphen ? (visible.at(-1) as CharAtom).hyphenWidth : 0);

  const spaces = content.filter((atom) => atom.kind === "char" && atom.space).length;
  const justify = options.align === "justify" && !lastLine && !draft.endsWithBreak && spaces > 0 && naturalWidth < options.width;
  const extra = justify ? (options.width - naturalWidth) / spaces : 0;
  const slack = Math.max(0, options.width - naturalWidth);
  let x = options.align === "center" ? slack / 2 : options.align === "right" ? slack : 0;

  const fragments: Fragment[] = [];
  const decorations: Decoration[] = [];
  let ascent = strut.ascent;
  let descent = strut.descent;
  let pictureHeight = 0;

  const addDecoration = (decoration: Decoration) => {
    let previous: Decoration | undefined;
    for (let index = decorations.length - 1; index >= 0 && !previous; index -= 1) {
      if (decorationKey(decorations[index]!) === decorationKey(decoration)) previous = decorations[index];
    }
    if (previous && Math.abs(previous.x + previous.width - decoration.x) < EPSILON) previous.width = decoration.x + decoration.width - previous.x;
    else decorations.push(decoration);
  };

  content.forEach((atom, index) => {
    if (atom.kind === "image") {
      fragments.push({ kind: "image", x, width: atom.width, height: atom.height, image: atom.image });
      pictureHeight = Math.max(pictureHeight, atom.height);
      x += atom.width;
      return;
    }
    const { style, face } = atom;
    const atLineEnd = index === content.length - 1;
    if (atom.softHyphen && !(atLineEnd && endsAtSoftHyphen)) return;
    const drawn = atom.softHyphen ? "-" : atom.text;
    const width = atom.softHyphen ? atom.hyphenWidth : atom.width;
    const advance = width + (atom.space ? extra : 0);
    const size = style.size;
    ascent = Math.max(ascent, metric(face, size, face.font.ascender));
    descent = Math.max(descent, -metric(face, size, face.font.descender));

    const last = fragments.at(-1);
    if (
      last?.kind === "text" &&
      last.face === face &&
      last.size === size &&
      last.color === style.color &&
      Math.abs(last.x + last.width - x) < EPSILON
    ) {
      last.text += drawn;
      last.width += width;
    } else {
      fragments.push({ kind: "text", x, width, text: drawn, face, size, color: style.color });
    }

    const span = { x, width: advance };
    if (style.background) {
      addDecoration({
        kind: "background",
        ...span,
        color: style.background,
        ascent: metric(face, size, face.font.ascender),
        descent: -metric(face, size, face.font.descender),
      });
    }
    if (style.underline) {
      addDecoration({
        kind: "underline",
        ...span,
        color: style.color,
        y: metric(face, size, face.font.underlinePosition),
        thickness: metric(face, size, face.font.underlineThickness),
      });
    }
    if (style.strike) {
      addDecoration({
        kind: "strike",
        ...span,
        color: style.color,
        y: metric(face, size, face.font.strikeoutPosition),
        thickness: metric(face, size, face.font.strikeoutSize),
      });
    }
    if (style.href) addDecoration({ kind: "link", ...span, href: style.href });
    x += advance;
  });

  // Decorations don't continue over a justified space at their end.
  for (const decoration of decorations) {
    const end = decoration.x + decoration.width;
    if (end > x - EPSILON && justify) decoration.width = Math.max(0, x - decoration.x);
  }

  const rule = options.baseline ?? halfLeading;
  if (pictureHeight + descent > options.lineHeight) {
    const height = pictureHeight + descent;
    return { height, baseline: pictureHeight, width: naturalWidth, fragments, decorations };
  }
  return {
    height: options.lineHeight,
    baseline: rule(options.lineHeight, Math.max(ascent, pictureHeight), descent),
    width: naturalWidth,
    fragments,
    decorations,
  };
}

export function layoutParagraph(
  inlines: readonly StyledInline[],
  options: ParagraphOptions,
  fonts: FontSource,
  strut: Strut,
): Line[] {
  const drafts = fillLines(unitsOf(atomsOf(inlines, fonts)), options.width);
  return drafts.map((draft, index) => positionLine(draft, index === drafts.length - 1, options, strut));
}
