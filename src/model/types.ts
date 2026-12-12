// The intermediate document model sits between Obsidian's rendered HTML and the
// Word writer. It records what the content is and leaves how it looks to the preset.

export interface Marks {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  highlight?: boolean;
  /** Target of an external hyperlink. */
  href?: string;
  /** Text rendered from an Obsidian internal link, styled like a link but not clickable in Word. */
  internalLink?: boolean;
}

export interface TextRun {
  kind: "text";
  text: string;
  marks: Marks;
}

export interface LineBreak {
  kind: "break";
}

export type Inline = TextRun | LineBreak;

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface Heading {
  kind: "heading";
  level: HeadingLevel;
  content: Inline[];
}

export interface Paragraph {
  kind: "paragraph";
  content: Inline[];
}

export interface ListItem {
  /** The first paragraph carries the bullet or number, later blocks hang under it. */
  blocks: Block[];
}

export interface List {
  kind: "list";
  ordered: boolean;
  /** First number of an ordered list. */
  start: number;
  items: ListItem[];
}

export type Block = Heading | Paragraph | List;

export interface DocumentModel {
  title: string;
  blocks: Block[];
}
