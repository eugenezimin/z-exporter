# Z-Exporter for Obsidian

![Z-Exporter: Obsidian notes to Word and PDF, with the same look](./branding/social-preview.png)

[![CI](https://img.shields.io/github/actions/workflow/status/eugenezimin/z-exporter/ci.yml?branch=main&label=CI)](https://github.com/eugenezimin/z-exporter/actions/workflows/ci.yml) [![Release workflow](https://img.shields.io/github/actions/workflow/status/eugenezimin/z-exporter/release.yml?label=release%20workflow)](https://github.com/eugenezimin/z-exporter/actions/workflows/release.yml) [![Latest release](https://img.shields.io/github/v/release/eugenezimin/z-exporter?sort=semver&label=latest%20release)](https://github.com/eugenezimin/z-exporter/releases/latest) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?label=Obsidian%20downloads&query=%24%5B%22z-exporter%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2FHEAD%2Fcommunity-plugin-stats.json&color=7c3aed&logo=obsidian&logoColor=white)](https://obsidian.md/plugins?id=z-exporter) [![Last commit](https://img.shields.io/github/last-commit/eugenezimin/z-exporter)](https://github.com/eugenezimin/z-exporter/commits/main) [![Stars](https://img.shields.io/github/stars/eugenezimin/z-exporter?style=flat)](https://github.com/eugenezimin/z-exporter/stargazers) [![Issues](https://img.shields.io/github/issues/eugenezimin/z-exporter)](https://github.com/eugenezimin/z-exporter/issues)

Z-Exporter is an Obsidian plugin that exports notes to Word (.docx), PDF and HTML with the same look. You pick a preset, fonts, alignment and paper, watch the pages take shape in a preview, and every format is laid out from one shared model, so the Word file stays fully editable while the PDF and the web page match it.

![The same note exported with the Plain, Classic and Technical presets](./images/presets.png)

## Nothing else to install

Z-Exporter needs nothing but Obsidian. It never calls Microsoft Word, LibreOffice, Pandoc, LaTeX or any other converter, it downloads nothing when you export except pictures a note embeds from the web, and you don't need Word on your computer to create Word files.

The PDF engine is Z-Exporter's own code, written without any PDF library. It reads your installed fonts itself, keeps only the glyphs a document uses, lays out every line and page, and writes the PDF file directly.

## What it exports

The plugin renders a note with Obsidian's own renderer, so wikilinks, embeds and the output of other plugins appear as they do in reading view. Headings become Word's built-in heading styles, lists keep their numbering, Markdown tables become real tables that span the page, code blocks become shaded boxes whose keywords, strings and comments are colored by the same highlighter that reading view uses, and pictures are embedded at the text width unless the note gives them a size, as in `![[diagram.png|300]]`, while a picture too tall for the page is scaled down with its proportions kept until it fits between the margins. A PDF is made from the same document model with the same preset, so its fonts, spacing, indents, column widths and picture sizes match the Word file. Z-Exporter lays the pages out itself and writes the PDF directly, embedding only the glyphs each font needs and adding bookmarks for the headings, and Chrome, the browser engine inside Obsidian, remains available as an alternative. An HTML export saves the very page that Chrome would print, as a single file that carries its pictures inside it, so it can be mailed or published on its own, and a browser shows it as a sheet of the chosen paper with the preset's margins, then prints it on that same paper when asked. Turning off "Keep page sizing" in the dialog trades the sheet for an ordinary web page, which keeps the preset's fonts, colors and spacing but lets the text, code blocks, full-width tables and pictures fill whatever window it is opened in, from a wide monitor down to a phone, and leaves out the paper size, the margins and every page break.

Seven presets ship with the plugin, namely Plain, Classic, Report, Academic, Modern, Technical and Compact, and every one of them uses fonts that come with both macOS and Windows and colors code with a palette of its own, chosen to stay readable on that preset's code blocks. In a Word file those colors live in named character styles such as "Code Keyword" and "Code Comment", so changing one of them recolors every keyword or comment in the document at once.

![The same note exported with the Report, Academic, Modern and Compact presets](./images/presets-more.png)

## Using it

Run "Z-Exporter: Export current note to Word, PDF or HTML…" from the command palette, or choose "Export…" from a note's file menu. The dialog asks for the format, along with the engine for a PDF or whether an HTML page keeps page sizing, then the preset, the picture sizing, the text alignment, the page, the text, heading and monospace fonts, and the destination. The page can be printed on A3, A4, A5, B5, Letter, Legal, Tabloid or Executive paper, upright or turned to landscape, while the margins stay those of the preset, and the Word file carries the paper and orientation in its own page setup, so Word prints on the same sheet as the PDF. Beside the choices, the dialog previews the pages they make, laid out by the built-in engine one under another and redrawn whenever a choice changes, so page breaks, tables and pictures can be judged before anything is written, and a click on a page opens the pages large enough to read. An HTML page without page sizing has no pages to show, so the paper choices are greyed out and the preview shows the web page itself, wrapped as a browser window would wrap it, with a button in its corner that opens the page at full size. Each font field suggests the fonts installed on your computer and falls back to the preset's font when left empty, and the destination defaults to the note's folder but accepts any vault folder or an absolute path outside the vault. The dialog remembers your choices, including a destination picked for a note or for the notes in its folder, and "Export current note with last settings" repeats the last export without asking.

<p align="center"><img src="./images/export-dialog.png" alt="The export dialog with a preview of the pages beside the format, preset, picture, alignment, page, font and destination choices" width="720"></p>

<p align="center"><img src="./images/preview-enlarged.png" alt="The enlarged preview, titled with the note and the page in view, showing the first page large enough to read" width="560"></p>

The plugin runs on desktop only.

## Network and file access

Z-Exporter works offline and sends nothing anywhere. It makes a network request only when a note embeds a picture by web address, as in `![](https://example.com/chart.png)`, and then it downloads that picture during the export so it can be placed in the exported file.

Outside your vault, the plugin reads the system font folders, so the font fields can suggest the fonts installed on your computer and the built-in PDF engine can embed them, and it writes an export to a folder outside the vault only when you choose one as the destination.

## Installing

Copy `main.js`, `manifest.json` and `styles.css` from a release into `.obsidian/plugins/z-exporter` inside your vault, then enable Z-Exporter under Settings → Community plugins.

## Building

After `npm install`, `npm test` runs the tests, `npm run lint` checks the source against Obsidian's rules for community plugins, and `npm run build` type-checks the code and writes `main.js`. Setting `OBSIDIAN_PLUGIN_DIR` to a vault's `.obsidian/plugins/z-exporter` folder makes every build copy the plugin there, and `npm run dev` rebuilds on each change.

## License

Z-Exporter is released under the [MIT License](LICENSE).
