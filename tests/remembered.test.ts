import { describe, expect, it } from "vitest";
import {
  emptyDestinations,
  forgetRemembered,
  normalizeFolder,
  recallDestination,
  rememberDestination,
  renameRemembered,
} from "../src/export/remembered";

const note = "Projects/Report v.2.md";
const source = "Projects";
const basename = "Report v.2";
const remember = (folder: string, fileName = "Report v.2.docx", memory = emptyDestinations()) =>
  rememberDestination(memory, note, source, basename, { folder, fileName });

describe("recallDestination", () => {
  it("offers the note's own folder and name when nothing was chosen", () => {
    expect(recallDestination(emptyDestinations(), note, source, basename)).toEqual({
      folder: "Projects",
      fileName: "Report v.2",
      source: "default",
    });
    expect(recallDestination(emptyDestinations(), "Top.md", "", "Top")).toMatchObject({ folder: "/" });
  });

  it("offers a note's own last choice first", () => {
    const memory = remember("~/Documents/Exports", "Policy.docx");
    expect(recallDestination(memory, note, source, basename)).toEqual({
      folder: "~/Documents/Exports",
      fileName: "Policy",
      source: "note",
    });
  });

  it("offers the folder choice to other notes in the same folder, with their own names", () => {
    const memory = remember("Exports");
    expect(recallDestination(memory, "Projects/Other.md", source, "Other")).toEqual({
      folder: "Exports",
      fileName: "Other",
      source: "folder",
    });
    expect(recallDestination(memory, "Elsewhere/Note.md", "Elsewhere", "Note").source).toBe("default");
  });
});

describe("rememberDestination", () => {
  it("remembers nothing when the defaults were kept", () => {
    expect(remember("Projects/")).toEqual(emptyDestinations());
  });

  it("remembers a custom name for the note alone", () => {
    expect(remember("Projects", "Final.docx")).toEqual({
      notes: { [note]: { folder: "Projects", fileName: "Final" } },
      folders: {},
    });
  });

  it("forgets both rules when the note's own folder is chosen again", () => {
    const memory = remember("Exports");
    expect(remember("Projects", "Report v.2.docx", memory)).toEqual(emptyDestinations());
  });

  it("recalls names saved with an extension by older versions without it", () => {
    const memory = { notes: { [note]: { folder: "Exports", fileName: "Old.docx" } }, folders: {} };
    expect(recallDestination(memory, note, source, basename).fileName).toBe("Old");
  });

  it("normalizes the folder and file name it stores", () => {
    expect(remember(" Exports/ ", "Final.pdf").notes[note]).toEqual({ folder: "Exports", fileName: "Final" });
  });
});

describe("normalizeFolder", () => {
  it("writes the root as / and drops trailing slashes", () => {
    expect(normalizeFolder("")).toBe("/");
    expect(normalizeFolder("/")).toBe("/");
    expect(normalizeFolder("~/Docs/")).toBe("~/Docs");
  });
});

describe("renames and deletions", () => {
  const memory = remember("Exports");

  it("follow a renamed note", () => {
    const renamed = renameRemembered(memory, note, "Projects/Policy v.3.md");
    expect(Object.keys(renamed.notes)).toEqual(["Projects/Policy v.3.md"]);
  });

  it("follow a renamed folder, including notes inside it", () => {
    const renamed = renameRemembered(memory, "Projects", "Archive");
    expect(Object.keys(renamed.notes)).toEqual(["Archive/Report v.2.md"]);
    expect(renamed.folders).toEqual({ Archive: "Exports" });
  });

  it("don't touch folders that only share a prefix", () => {
    const renamed = renameRemembered(memory, "Proj", "Other");
    expect(renamed).toEqual(memory);
  });

  it("drop entries of a deleted folder", () => {
    expect(forgetRemembered(memory, "Projects")).toEqual(emptyDestinations());
  });
});
