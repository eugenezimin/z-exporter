// A font's license flags (OS/2 fsType) say whether a document may carry the font.

export interface EmbeddingRights {
  /** The font's outlines may be embedded. */
  embed: boolean;
  /** Only the glyphs in use may be embedded; when false, the whole font has to go in. */
  subset: boolean;
}

const RESTRICTED = 0x0002;
const PREVIEW_AND_PRINT = 0x0004;
const EDITABLE = 0x0008;
const NO_SUBSETTING = 0x0100;
const BITMAP_ONLY = 0x0200;

export function embeddingRights(fsType: number): EmbeddingRights {
  // The usage bits can be combined, and then the least restrictive one applies.
  const restricted = (fsType & RESTRICTED) !== 0 && (fsType & (PREVIEW_AND_PRINT | EDITABLE)) === 0;
  return {
    embed: !restricted && (fsType & BITMAP_ONLY) === 0,
    subset: (fsType & NO_SUBSETTING) === 0,
  };
}
