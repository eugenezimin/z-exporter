import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { formatNumber, formatValue, name, PdfDocument, PdfHex, PdfRef, text } from "../src/pdf/objects";

describe("formatValue", () => {
  it("writes numbers without exponents and with at most four decimals", () => {
    expect([12, 0.5, 451.29999, -0.00001, 1e-7].map(formatNumber)).toEqual(["12", "0.5", "451.3", "0", "0"]);
  });

  it("writes names, escaping characters outside the regular set", () => {
    expect(formatValue(name("FontFile2"))).toBe("/FontFile2");
    expect(formatValue(name("My Font#1"))).toBe("/My#20Font#231");
  });

  it("writes ASCII text as a literal string and other text as UTF-16", () => {
    expect(formatValue(text("Report (draft)"))).toBe("(Report \\(draft\\))");
    expect(formatValue(text("Отчёт"))).toBe("<FEFF041E0442044704510442>");
  });

  it("writes arrays, dictionaries, references and hex strings, skipping undefined entries", () => {
    const value = formatValue({ Type: name("Page"), Kids: [new PdfRef(3), 1.5, true, null], Missing: undefined, Code: new PdfHex(Uint8Array.of(0, 65)) });
    expect(value).toBe("<< /Type /Page /Kids [3 0 R 1.5 true null] /Code <0041> >>");
  });
});

describe("PdfDocument", () => {
  function build() {
    const doc = new PdfDocument();
    const pages = doc.allocate();
    const content = doc.addStream("BT /F1 12 Tf (Hi) Tj ET");
    const page = doc.add({ Type: name("Page"), Parent: pages, Contents: content });
    doc.set(pages, { Type: name("Pages"), Kids: [page], Count: 1 });
    const root = doc.add({ Type: name("Catalog"), Pages: pages });
    return { bytes: doc.toBytes(root), root };
  }

  it("records the byte offset of every object in the cross-reference table", () => {
    const { bytes } = build();
    const file = Buffer.from(bytes).toString("latin1");
    const xrefAt = Number(/startxref\n(\d+)\n%%EOF/.exec(file)![1]);
    expect(file.slice(xrefAt, xrefAt + 4)).toBe("xref");
    const offsets = [...file.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(4);
    offsets.forEach((offset, index) => expect(file.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true));
  });

  it("names the catalog in the trailer", () => {
    const { bytes, root } = build();
    expect(Buffer.from(bytes).toString("latin1")).toContain(`trailer\n<< /Size 5 /Root ${root.id} 0 R >>`);
  });

  it("compresses streams and records their exact length", () => {
    const { bytes } = build();
    const file = Buffer.from(bytes);
    const header = /<< \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/.exec(file.toString("latin1"))!;
    const start = header.index + header[0].length;
    const data = file.subarray(start, start + Number(header[1]));
    expect(inflateSync(data).toString()).toBe("BT /F1 12 Tf (Hi) Tj ET");
    expect(file.subarray(start + Number(header[1]), start + Number(header[1]) + 10).toString()).toBe("\nendstream");
  });

  it("refuses to write an object that was reserved but never set", () => {
    const doc = new PdfDocument();
    doc.allocate();
    const root = doc.add({ Type: name("Catalog") });
    expect(() => doc.toBytes(root)).toThrow(/reserved but never set/);
  });
});
