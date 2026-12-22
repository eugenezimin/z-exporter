// Draws laid-out pages into a PDF file: text with embedded subset fonts, backgrounds, borders,
// underlines, pictures and link areas, plus bookmarks from the headings and the document title.

import type { SfntFont } from "../fonts/sfnt";
import { findHeading } from "../model/headings";
import type { Image } from "../model/types";
import type { LaidOutDocument } from "../typeset/document";
import type { PageItem } from "../typeset/paginate";
import type { FaceChoice, Line, TypesetFont } from "../typeset/types";
import { PdfFont } from "./font";
import { addImage } from "./images";
import { formatNumber as n, name, PdfDocument, text, type PdfRef, type PdfValue } from "./objects";

export interface PdfMetadata {
  title: string;
  /** Creation time; defaults to now. */
  created?: Date;
}

/** Slant of faked italic: tan 12°, close to the slant of real italics. */
const SYNTHETIC_ITALIC_SKEW = 0.2126;
/** Outline width of faked bold, as a fraction of the font size. */
const SYNTHETIC_BOLD_STROKE = 0.025;

interface Bookmark {
  page: number;
  level: number;
  title: string;
  x: number;
  y: number;
}

function isSfnt(font: TypesetFont): font is SfntFont {
  return "bytes" in font && "tables" in font;
}

function rgb(hex: string): string {
  return [0, 2, 4].map((at) => n(Number.parseInt(hex.slice(at, at + 2), 16) / 255)).join(" ");
}

function pdfDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

/** URI action targets are 7-bit ASCII in PDF, so other bytes and spaces become percent escapes. */
function pdfUri(href: string): string {
  let out = "";
  for (const byte of new TextEncoder().encode(href)) {
    out += byte > 0x20 && byte < 0x7f ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

class PdfWriter {
  private readonly doc = new PdfDocument();
  private readonly fonts = new Map<SfntFont, { font: PdfFont; key: string }>();
  private readonly images = new Map<Uint8Array, { ref: PdfRef; key: string }>();
  private readonly bookmarks: Bookmark[] = [];

  constructor(private readonly laid: LaidOutDocument) {}

  write(meta: PdfMetadata): Uint8Array {
    const { doc, laid } = this;
    const pagesRef = doc.allocate();
    const pageRefs = laid.pages.map(() => doc.allocate());
    // Headings are known before any link or outline needs their destination.
    this.bookmarks.length = 0;
    laid.pages.forEach((page, index) => {
      for (const item of page.items) {
        if (item.kind === "bookmark") {
          this.bookmarks.push({ page: index, level: item.level, title: item.title, x: item.x, y: item.y });
        }
      }
    });
    const contents = laid.pages.map((page) => this.page(page.items, pageRefs));

    // Fonts are embedded last, once every glyph they draw is known.
    const fontResources: Record<string, PdfRef> = {};
    for (const { font, key } of this.fonts.values()) fontResources[key] = font.embed(doc);
    const imageResources: Record<string, PdfRef> = {};
    for (const { ref, key } of this.images.values()) imageResources[key] = ref;

    contents.forEach((content, index) => {
      doc.set(pageRefs[index]!, {
        Type: name("Page"),
        Parent: pagesRef,
        MediaBox: [0, 0, laid.width, laid.height],
        Resources: { Font: fontResources, XObject: this.images.size > 0 ? imageResources : undefined },
        Contents: doc.addStream(content.ops),
        Annots: content.annotations.length > 0 ? content.annotations : undefined,
      });
    });
    doc.set(pagesRef, { Type: name("Pages"), Kids: pageRefs, Count: pageRefs.length });

    const outlines = this.outlines(pageRefs);
    const info = doc.add({ Title: text(meta.title), Producer: text("Z-Exporter"), CreationDate: text(pdfDate(meta.created ?? new Date())) });
    const catalog = doc.add({
      Type: name("Catalog"),
      Pages: pagesRef,
      Outlines: outlines,
      PageMode: outlines ? name("UseOutlines") : undefined,
      ViewerPreferences: { DisplayDocTitle: true },
    });
    return doc.toBytes(catalog, info);
  }

  private fontKey(face: FaceChoice): { font: PdfFont; key: string } {
    if (!isSfnt(face.font)) throw new Error("Only fonts read from font files can be embedded");
    let entry = this.fonts.get(face.font);
    if (!entry) {
      entry = { font: new PdfFont(face.font), key: `F${this.fonts.size + 1}` };
      this.fonts.set(face.font, entry);
    }
    return entry;
  }

  private imageKey(image: Image): string | undefined {
    if (!image.data) return undefined;
    let entry = this.images.get(image.data.bytes);
    if (!entry) {
      entry = { ref: addImage(this.doc, image.data), key: `Im${this.images.size + 1}` };
      this.images.set(image.data.bytes, entry);
    }
    return entry.key;
  }

  private page(items: PageItem[], pageRefs: readonly PdfRef[]): { ops: string; annotations: PdfRef[] } {
    const height = this.laid.height;
    const ops: string[] = [];
    const annotations: PdfRef[] = [];
    for (const item of items) {
      if (item.kind === "rect") {
        ops.push(`${rgb(item.color)} rg ${n(item.x)} ${n(height - item.y - item.height)} ${n(item.width)} ${n(item.height)} re f`);
      } else if (item.kind === "stroke") {
        ops.push(`${rgb(item.color)} RG ${n(item.width)} w 0 J ${n(item.x1)} ${n(height - item.y1)} m ${n(item.x2)} ${n(height - item.y2)} l S`);
      } else if (item.kind === "line") {
        ops.push(...this.line(item.line, item.x, item.y, annotations, pageRefs));
      }
    }
    return { ops: ops.join("\n"), annotations };
  }

  private destination(bookmark: Bookmark, pageRefs: readonly PdfRef[]): PdfValue[] {
    return [pageRefs[bookmark.page]!, name("XYZ"), bookmark.x, this.laid.height - bookmark.y, null];
  }

  private linkAction(href: string, pageRefs: readonly PdfRef[]): Record<string, PdfValue> | undefined {
    if (!href.startsWith("#")) return { S: name("URI"), URI: text(pdfUri(href)) };
    const heading = findHeading(this.bookmarks, href.slice(1));
    if (!heading) return undefined;
    return { S: name("GoTo"), D: this.destination(heading, pageRefs) };
  }

  private line(line: Line, x: number, top: number, annotations: PdfRef[], pageRefs: readonly PdfRef[]): string[] {
    const height = this.laid.height;
    const baseline = height - (top + line.baseline);
    const ops: string[] = [];
    // Backgrounds go under the text, underlines and strikethroughs over it.
    for (const decoration of line.decorations) {
      if (decoration.kind !== "background") continue;
      ops.push(
        `${rgb(decoration.color!)} rg ${n(x + decoration.x)} ${n(baseline - decoration.descent!)} ${n(decoration.width)} ${n(decoration.ascent! + decoration.descent!)} re f`,
      );
    }
    for (const fragment of line.fragments) {
      if (fragment.kind === "image") {
        const key = this.imageKey(fragment.image as Image);
        if (key) ops.push(`q ${n(fragment.width)} 0 0 ${n(fragment.height)} ${n(x + fragment.x)} ${n(baseline)} cm /${key} Do Q`);
        continue;
      }
      const { font, key } = this.fontKey(fragment.face);
      const color = rgb(fragment.color);
      const skew = fragment.face.syntheticItalic ? SYNTHETIC_ITALIC_SKEW : 0;
      const bold = fragment.face.syntheticBold
        ? `${color} RG ${n(fragment.size * SYNTHETIC_BOLD_STROKE)} w 2 Tr`
        : "0 Tr";
      ops.push(`BT /${key} ${n(fragment.size)} Tf ${color} rg ${bold} 1 0 ${n(skew)} 1 ${n(x + fragment.x)} ${n(baseline)} Tm ${font.encode(fragment.text)} Tj ET`);
    }
    for (const decoration of line.decorations) {
      if (decoration.kind === "underline" || decoration.kind === "strike") {
        const y = baseline + decoration.y! - decoration.thickness! / 2;
        ops.push(`${rgb(decoration.color!)} rg ${n(x + decoration.x)} ${n(y)} ${n(decoration.width)} ${n(decoration.thickness!)} re f`);
      } else if (decoration.kind === "link" && decoration.href) {
        const action = this.linkAction(decoration.href, pageRefs);
        if (!action) continue;
        annotations.push(
          this.doc.add({
            Type: name("Annot"),
            Subtype: name("Link"),
            Rect: [x + decoration.x, height - top - line.height, x + decoration.x + decoration.width, height - top],
            Border: [0, 0, 0],
            A: action,
          }),
        );
      }
    }
    return ops;
  }

  /** The bookmark tree, nested by heading level. */
  private outlines(pageRefs: PdfRef[]): PdfRef | undefined {
    if (this.bookmarks.length === 0) return undefined;
    interface Node {
      ref: PdfRef;
      bookmark?: Bookmark;
      children: Node[];
      parent?: Node;
    }
    const root: Node = { ref: this.doc.allocate(), children: [] };
    const stack: Node[] = [root];
    for (const bookmark of this.bookmarks) {
      while (stack.length > 1 && stack.at(-1)!.bookmark!.level >= bookmark.level) stack.pop();
      const parent = stack.at(-1)!;
      const node: Node = { ref: this.doc.allocate(), bookmark, children: [], parent };
      parent.children.push(node);
      stack.push(node);
    }
    const descendants = (node: Node): number => node.children.reduce((sum, child) => sum + 1 + descendants(child), 0);
    const write = (node: Node) => {
      node.children.forEach((child, index) => {
        const bookmark = child.bookmark!;
        const entry: Record<string, PdfValue | undefined> = {
          Title: text(bookmark.title),
          Parent: node.ref,
          Prev: node.children[index - 1]?.ref,
          Next: node.children[index + 1]?.ref,
          First: child.children[0]?.ref,
          Last: child.children.at(-1)?.ref,
          Count: child.children.length > 0 ? descendants(child) : undefined,
          Dest: this.destination(bookmark, pageRefs),
        };
        this.doc.set(child.ref, entry);
        write(child);
      });
    };
    write(root);
    this.doc.set(root.ref, { Type: name("Outlines"), First: root.children[0]!.ref, Last: root.children.at(-1)!.ref, Count: descendants(root) });
    return root.ref;
  }
}

export function writePdf(laid: LaidOutDocument, meta: PdfMetadata): Uint8Array {
  return new PdfWriter(laid).write(meta);
}
