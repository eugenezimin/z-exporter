// Where a line may end, for the left-to-right scripts the built-in PDF writer covers. A position p
// means the text may break between p - 1 and p.

const SPACE = /[ \t]/;
const HYPHENS = new Set(["-", "‐", "–", "—"]);
const WORD_CHAR = /[\p{L}\p{N}]/u;
export const SOFT_HYPHEN = "­";
const ZERO_WIDTH_SPACE = "​";
/** Han ideographs and kana, between which lines may break without spaces. */
const IDEOGRAPHIC = /[぀-ヿ㐀-䶿一-鿿豈-﫿]/;

export function breakOpportunities(text: string): number[] {
  const chars = Array.from(text);
  const positions: number[] = [];
  let offset = 0;
  const offsets = chars.map((char) => {
    const at = offset;
    offset += char.length;
    return at;
  });
  for (let index = 0; index < chars.length - 1; index += 1) {
    const char = chars[index]!;
    const next = chars[index + 1]!;
    const previous = index > 0 ? chars[index - 1]! : "";
    const after = offsets[index + 1]!;
    if (SPACE.test(char) && !SPACE.test(next)) positions.push(after);
    else if (HYPHENS.has(char) && WORD_CHAR.test(previous) && WORD_CHAR.test(next)) positions.push(after);
    else if (char === ZERO_WIDTH_SPACE || char === SOFT_HYPHEN) positions.push(after);
    else if (IDEOGRAPHIC.test(char) && IDEOGRAPHIC.test(next)) positions.push(after);
  }
  return positions;
}
