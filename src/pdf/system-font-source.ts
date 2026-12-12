// Supplies the built-in PDF writer with fonts from the computer: every style of the families a
// preset uses, the fallback fonts for missing characters, and substitutes for families that aren't
// installed or whose license forbids embedding them.

import { platform } from "node:os";
import { FALLBACK_FAMILIES } from "../fonts/fallback";
import { loadFace } from "../fonts/load";
import { embeddingRights } from "../fonts/permissions";
import { resolveFace } from "../fonts/resolve";
import { systemFaces, type InstalledFace } from "../fonts/system-fonts";
import type { FaceChoice, FontSource } from "../typeset/types";

/** Families tried, in order, in place of one that can't be used. */
const SUBSTITUTES = ["Arial", "Helvetica Neue", "Liberation Sans", "DejaVu Sans"];

export interface SystemFontSource {
  fonts: FontSource;
  /** Families that had to be replaced, with what replaced them, for the export notice. */
  substitutions: { family: string; substitute: string; reason: "missing" | "license" }[];
}

const key = (family: string, bold: boolean, italic: boolean) => `${family.trim().toLowerCase()}|${bold}|${italic}`;

export async function systemFontSource(families: Iterable<string>): Promise<SystemFontSource> {
  const faces = await systemFaces();
  const usable = (face: InstalledFace) => embeddingRights(face.fsType).embed;

  const choose = async (family: string, bold: boolean, italic: boolean): Promise<FaceChoice | undefined> => {
    const resolved = resolveFace(faces.filter(usable), { family, bold, italic });
    if (!resolved) return undefined;
    return { font: await loadFace(resolved.face), syntheticBold: resolved.syntheticBold, syntheticItalic: resolved.syntheticItalic };
  };

  const substitutions: SystemFontSource["substitutions"] = [];
  const loaded = new Map<string, FaceChoice>();
  let fallbackFamily: string | undefined;
  for (const candidate of SUBSTITUTES) {
    if (await choose(candidate, false, false)) {
      fallbackFamily = candidate;
      break;
    }
  }

  for (const family of new Set(families)) {
    const installed = resolveFace(faces, { family, bold: false, italic: false });
    const embeddable = resolveFace(faces.filter(usable), { family, bold: false, italic: false });
    const target = embeddable ? family : fallbackFamily;
    if (!embeddable && fallbackFamily) {
      substitutions.push({ family, substitute: fallbackFamily, reason: installed ? "license" : "missing" });
    }
    if (!target) continue;
    for (const bold of [false, true]) {
      for (const italic of [false, true]) {
        const face = await choose(target, bold, italic);
        if (face) loaded.set(key(family, bold, italic), face);
      }
    }
  }

  const fallbacks: FaceChoice[] = [];
  for (const family of FALLBACK_FAMILIES[platform()] ?? FALLBACK_FAMILIES.linux!) {
    const face = await choose(family, false, false);
    if (face) fallbacks.push(face);
  }

  const any = loaded.values().next().value ?? fallbacks[0];
  if (!any) throw new Error("No usable font was found on this computer");
  return {
    substitutions,
    fonts: {
      face: (family, bold, italic) => loaded.get(key(family, bold, italic)) ?? loaded.get(key(family, false, false)) ?? any,
      fallbacks,
    },
  };
}
