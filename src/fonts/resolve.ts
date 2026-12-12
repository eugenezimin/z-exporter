// Picks the face of a family that a document asks for, the way Word does: by the four standard
// styles first, then by weight, and fakes bold or italic when the family has no such face.

export interface FaceStyle {
  family: string;
  subfamily: string;
  weight: number;
  italic: boolean;
}

export interface FaceRequest {
  family: string;
  bold: boolean;
  italic: boolean;
}

export interface ResolvedFace<F extends FaceStyle> {
  face: F;
  /** The family has no bold face, so strokes must be thickened. */
  syntheticBold: boolean;
  /** The family has no italic face, so glyphs must be slanted. */
  syntheticItalic: boolean;
}

const STYLE_NAMES: Record<string, string[]> = {
  regular: ["regular", "roman", "book", "normal", "plain", "medium"],
  bold: ["bold"],
  italic: ["italic", "oblique"],
  "bold italic": ["bold italic", "bold oblique", "italic bold"],
};

function styleKey(bold: boolean, italic: boolean): string {
  return bold ? (italic ? "bold italic" : "bold") : italic ? "italic" : "regular";
}

/**
 * Orders weights the way CSS font matching does: for a target up to 500, the nearest weights up to
 * 500 first, then lighter ones, then heavier ones; for a heavier target, heavier weights first.
 */
function weightDistance(weight: number, target: number): number {
  if (target <= 500) {
    if (weight >= target && weight <= 500) return weight - target;
    if (weight < target) return 1000 + (target - weight);
    return 2000 + (weight - target);
  }
  if (weight >= target) return weight - target;
  return 1000 + (target - weight);
}

export function resolveFace<F extends FaceStyle>(faces: readonly F[], request: FaceRequest): ResolvedFace<F> | undefined {
  const family = request.family.trim().toLowerCase();
  const candidates = faces.filter((face) => face.family.toLowerCase() === family);
  if (candidates.length === 0) return undefined;

  const result = (face: F): ResolvedFace<F> => ({
    face,
    syntheticBold: request.bold && face.weight < 600 && !/bold|black|heavy/i.test(face.subfamily),
    syntheticItalic: request.italic && !face.italic,
  });

  // The four standard style names, which Word uses to link a family's faces, in order of preference.
  for (const name of STYLE_NAMES[styleKey(request.bold, request.italic)]!) {
    const named = candidates.find((face) => face.subfamily.trim().toLowerCase() === name);
    if (named) return result(named);
  }

  // Otherwise the closest weight among faces of the right slant, or of any slant.
  const target = request.bold ? 700 : 400;
  const slanted = candidates.filter((face) => face.italic === request.italic);
  const pool = slanted.length > 0 ? slanted : candidates;
  const best = [...pool].sort((a, b) => weightDistance(a.weight, target) - weightDistance(b.weight, target))[0]!;
  return result(best);
}
