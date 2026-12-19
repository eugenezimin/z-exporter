import { describe, expect, it } from "vitest";
import { baseFileName, displayFolder, outputFileName, resolveDestination } from "../src/export/destination";

const base = "/Users/me/Vault";
const home = "/Users/me";
const resolve = (folder: string, name = "Note") => resolveDestination(folder, name, "docx", base, home);

describe("file names", () => {
  it("strip export extensions and replace forbidden characters", () => {
    expect(baseFileName("Отчёт v.2")).toBe("Отчёт v.2");
    expect(baseFileName("report.DOCX")).toBe("report");
    expect(baseFileName("report.pdf")).toBe("report");
    expect(baseFileName("report.html")).toBe("report");
    expect(baseFileName("a/b:c")).toBe("a-b-c");
    expect(baseFileName("  ")).toBe("Untitled");
  });

  it("take the extension of the chosen format", () => {
    expect(outputFileName("Отчёт v.2", "docx")).toBe("Отчёт v.2.docx");
    expect(outputFileName("report.docx", "pdf")).toBe("report.pdf");
    expect(outputFileName("report.pdf", "html")).toBe("report.html");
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

  it("names the file for the format", () => {
    expect(resolveDestination("Projects", "Note.docx", "pdf", base, home).path).toBe("Projects/Note.pdf");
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
