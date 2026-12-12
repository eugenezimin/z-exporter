import { describe, expect, it } from "vitest";
import { displayFolder, docxFileName, resolveDestination } from "../src/export/destination";

const base = "/Users/me/Vault";
const home = "/Users/me";
const resolve = (folder: string, name = "Note") => resolveDestination(folder, name, base, home);

describe("docxFileName", () => {
  it("adds the extension once and replaces forbidden characters", () => {
    expect(docxFileName("Отчёт v.2")).toBe("Отчёт v.2.docx");
    expect(docxFileName("report.DOCX")).toBe("report.DOCX");
    expect(docxFileName("a/b:c")).toBe("a-b-c.docx");
    expect(docxFileName("  ")).toBe("Untitled.docx");
  });
});

describe("resolveDestination", () => {
  it("keeps vault folders inside the vault", () => {
    expect(resolve("Projects")).toEqual({ kind: "vault", folder: "Projects", path: "Projects/Note.docx" });
    expect(resolve("Projects/out/")).toMatchObject({ path: "Projects/out/Note.docx" });
  });

  it("treats / and an empty folder as the vault root", () => {
    expect(resolve("/")).toEqual({ kind: "vault", folder: "", path: "Note.docx" });
    expect(resolve("")).toMatchObject({ kind: "vault", path: "Note.docx" });
  });

  it("writes absolute folders and ~ to disk", () => {
    expect(resolve("/Users/me/Documents/")).toEqual({
      kind: "filesystem",
      folder: "/Users/me/Documents",
      path: "/Users/me/Documents/Note.docx",
    });
    expect(resolve("~/Desktop")).toMatchObject({ kind: "filesystem", path: "/Users/me/Desktop/Note.docx" });
    expect(resolve("C:\\Exports")).toMatchObject({ kind: "filesystem", path: "C:/Exports/Note.docx" });
  });

  it("maps absolute folders inside the vault back to vault paths", () => {
    expect(resolve("/Users/me/Vault/Projects")).toEqual({ kind: "vault", folder: "Projects", path: "Projects/Note.docx" });
    expect(resolve("/Users/me/Vault")).toMatchObject({ kind: "vault", path: "Note.docx" });
    expect(resolve("/Users/me/Vault2")).toMatchObject({ kind: "filesystem" });
  });
});

describe("displayFolder", () => {
  it("shows the vault root as /", () => {
    expect(displayFolder("")).toBe("/");
    expect(displayFolder("Projects")).toBe("Projects");
  });
});
