# Z-Exporter for Obsidian

![Z-Exporter: Obsidian notes to Word and PDF, with the same look](./branding/social-preview.png)

[![CI](https://img.shields.io/github/actions/workflow/status/eugenezimin/z-exporter/ci.yml?branch=main&label=CI)](https://github.com/eugenezimin/z-exporter/actions/workflows/ci.yml) [![Release workflow](https://img.shields.io/github/actions/workflow/status/eugenezimin/z-exporter/release.yml?label=release%20workflow)](https://github.com/eugenezimin/z-exporter/actions/workflows/release.yml) [![Latest release](https://img.shields.io/github/v/release/eugenezimin/z-exporter?sort=semver&label=latest%20release)](https://github.com/eugenezimin/z-exporter/releases/latest) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?label=Obsidian%20downloads&query=%24%5B%22z-exporter%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2FHEAD%2Fcommunity-plugin-stats.json&color=7c3aed&logo=obsidian&logoColor=white)](https://obsidian.md/plugins?id=z-exporter) [![Last commit](https://img.shields.io/github/last-commit/eugenezimin/z-exporter)](https://github.com/eugenezimin/z-exporter/commits/main) [![Stars](https://img.shields.io/github/stars/eugenezimin/z-exporter?style=flat)](https://github.com/eugenezimin/z-exporter/stargazers) [![Issues](https://img.shields.io/github/issues/eugenezimin/z-exporter)](https://github.com/eugenezimin/z-exporter/issues)

Z-Exporter is an Obsidian plugin that exports notes to Word (.docx), PDF and HTML with the same look. Every format is laid out from one shared model with the preset you pick, so the Word file stays fully editable while the PDF and the web page match it.

## Features

### Formats

- Word (.docx), fully editable, with Word's built-in heading styles and the paper and orientation in the file's own page setup, so Word prints on the same sheet as the PDF.
- PDF from Z-Exporter's own engine, written without any PDF library, which reads your installed fonts itself, lays out every line and page, embeds only the glyphs each font needs and adds bookmarks for the headings, or
  - with Chrome engine, the browser engine inside Obsidian, as an alternative to the built-in engine.
- HTML as a single file that carries its pictures inside it, so it can be mailed or published on its own:
  - with "Keep page sizing" shown in a browser as a sheet of the chosen paper with the preset's margins and printed on that same paper.
  - without "Keep page sizing" an ordinary web page that fills any window from a wide monitor down to a phone, without paper size, margins or page breaks.

### What carries over from a note

- Everything Obsidian's own renderer draws, so wikilinks, embeds and the output of other plugins appear as they do in reading view.
- Headings, which become Word's built-in heading styles.
- Lists, which keep their numbering and nesting.
- Markdown tables, which become real tables with their column alignment.
- Code blocks, shaded and colored by the same highlighter that reading view uses, with keywords, strings, comments and the other tokens in the preset's palette.
- Pictures, embedded at the text width or at their original size, while a size set in the note, as in `![[diagram.png|300]]`, always wins and a picture too tall for the page shrinks until it fits.
- Draw.io diagrams, embedded as `![[diagram.drawio]]` or written in a `drawio` code block, exactly as the Drawio community plugin (drawio-editor) draws them in reading view. They stay sharp vector drawings in the HTML page and the Chrome PDF, and become pictures at about 384 dpi in Word and the built-in PDF, because Word can't show the labels draw.io writes. The Drawio plugin has to be installed and turned on, and the export names any diagram it couldn't draw.

### Look and layout

- Seven presets, namely Plain, Classic, Report, Academic, Modern, Technical and Compact, each with fonts that come with both macOS and Windows and a code palette checked to stay readable on its code blocks.
- Text, heading and monospace fonts chosen over the preset's, with suggestions from the fonts installed on your computer, while an empty field keeps the preset's font.
- Body text left as in the note or justified.
- A3, A4, A5, B5, Letter, Legal, Tabloid or Executive paper, upright or turned to landscape, with the preset's margins.
- Page numbers at the left, center or right of the top or bottom margin, as the number alone or in a format of your own such as `Page {page} of {total}`, kept in Word as live page fields and printed from an HTML page by Chrome, Edge and other browsers built on Chromium.
- Code colors kept in Word as named character styles such as "Code Keyword" and "Code Comment", so changing one style recolors every keyword or comment in the document.

### The export dialog

- "Z-Exporter: Export current note to Word, PDF or HTML…" in the command palette and "Export…" in a note's file menu.
- A preview of the pages beside the choices, redrawn whenever a choice changes, and enlarged to a readable size when a page is clicked.
- A preview of the web page itself when an HTML page doesn't keep page sizing, with the paper choices greyed out and a button that opens the page at full size.
- One size for the dialog whatever you choose, since a choice that doesn't apply to the format is greyed out rather than hidden.
- A destination next to the note by default, or in any vault folder or at an absolute path outside the vault, with a warning before an existing file is replaced.
- Choices remembered between exports, including the destination picked for a note or for the notes in its folder.
- "Export current note with last settings", which repeats the last export without opening the dialog.

### Nothing else to install

- No Microsoft Word, LibreOffice, Pandoc, LaTeX or other converter, and no need for Word on your computer to create Word files.
- No downloads during an export except pictures that a note embeds from the web, and draw.io library icons that the Drawio plugin's offline copy of draw.io lacks.
- Obsidian on the desktop, since the plugin doesn't run on phones or tablets.

## The result

The same note comes out with the same fonts, spacing, indents, column widths, code colors and picture sizes whichever format you choose, because the Word file, both PDF engines and the HTML page take every measurement from one model and one preset. The Word file stays a document you can keep editing, the PDF looks like Word printed it, and the HTML page looks like the PDF until you let it fill the window.

![The same note exported with the Plain, Classic and Technical presets](./images/presets.png)

![The same note exported with the Report, Academic, Modern and Compact presets](./images/presets-more.png)

Before anything is written, the dialog shows the pages your choices make, so page breaks, tables and pictures can be judged in advance, and a click on a page opens the pages large enough to read.

<p align="center"><img src="./images/export-dialog.png" alt="The export dialog with a preview of the pages beside the format, preset, picture, alignment, page, font and destination choices" width="720"></p>

<p align="center"><img src="./images/preview-enlarged.png" alt="The enlarged preview, titled with the note and the page in view, showing the first page large enough to read" width="560"></p>

## Network and file access

Z-Exporter works offline and sends nothing anywhere. It makes a network request only when a note embeds a picture by web address, as in `![](https://example.com/chart.png)`, and then it downloads that picture during the export so it can be placed in the exported file. A draw.io diagram that shows an icon from draw.io's libraries takes the icon from the Drawio plugin's offline copy of draw.io, and downloads it from diagrams.net only when that copy doesn't have it.

Outside your vault, the plugin reads the system font folders, so the font fields can suggest the fonts installed on your computer and the built-in PDF engine can embed them, and it writes an export to a folder outside the vault only when you choose one as the destination.

## Installing

Copy `main.js`, `manifest.json` and `styles.css` from a release into `.obsidian/plugins/z-exporter` inside your vault, then enable Z-Exporter under Settings → Community plugins.

## Building

After `npm install`, `npm test` runs the tests, `npm run lint` checks the source against Obsidian's rules for community plugins, and `npm run build` type-checks the code and writes `main.js`. Setting `OBSIDIAN_PLUGIN_DIR` to a vault's `.obsidian/plugins/z-exporter` folder makes every build copy the plugin there, and `npm run dev` rebuilds on each change.

## License

Z-Exporter is released under the [MIT License](LICENSE).
