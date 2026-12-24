// SVG pictures made self-contained. A browser that shows an SVG as a picture never loads what the
// SVG links to, so linked pictures, such as the icons draw.io takes from its library at
// https://app.diagrams.net/img/lib/..., are fetched once and written into the SVG as data URLs.

import { bytesDataUrl, IMAGE_MIME, sniffImageType } from "./images";

/** Fetches the bytes behind a URL, or rejects when it can't. */
export type FetchBytes = (url: string) => Promise<Uint8Array>;

const IMAGE_TAG = /<image\b[^>]*>/g;
const REMOTE_HREF = /(\s(?:xlink:)?href\s*=\s*)(["'])(https?:\/\/[^"']+)\2/g;

/**
 * Returns the SVG with every remote picture its <image> elements link to replaced by a data URL.
 * A picture that can't be fetched, or isn't in a format the model knows, keeps its link and
 * simply stays blank, as it would have anyway.
 */
export async function inlineSvgImages(svg: string, fetchBytes: FetchBytes): Promise<string> {
  const links = new Set<string>();
  for (const tag of svg.match(IMAGE_TAG) ?? []) {
    for (const match of tag.matchAll(REMOTE_HREF)) links.add(match[3]!);
  }
  if (links.size === 0) return svg;

  const inlined = new Map<string, string>();
  await Promise.all(
    Array.from(links, async (link) => {
      const bytes = await fetchBytes(unescapeXml(link)).catch(() => undefined);
      const type = bytes && sniffImageType(bytes);
      if (bytes && type) inlined.set(link, bytesDataUrl(bytes, IMAGE_MIME[type]));
    }),
  );
  return svg.replace(IMAGE_TAG, (tag) =>
    tag.replace(REMOTE_HREF, (whole, attribute: string, quote: string, link: string) => {
      const data = inlined.get(link);
      return data ? `${attribute}${quote}${data}${quote}` : whole;
    }),
  );
}

/** An attribute value as the URL it stands for; serialized SVG writes "&" in a URL as "&amp;". */
function unescapeXml(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos);/g, (_, entity: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[entity]!);
}
