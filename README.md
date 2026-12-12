# Z-Exporter for Obsidian

Z-Exporter is an Obsidian plugin that exports notes to Word (.docx) and PDF with the same look. You pick a preset, fonts and alignment, and both formats are laid out from one shared model, so the Word file stays fully editable and the PDF matches it. The design and the milestones are described in [docs/PLAN.md](docs/PLAN.md).

## Development

After `npm install`, the command `npm test` runs the unit tests and `npm run build` type-checks the code and writes `main.js`.

The test vault lives in `vault-test/test-plugin`, so the plugin can be tried without touching a real vault. Running `npm run dev:vault` rebuilds the plugin into that vault on every change, and `npm run build:vault` does a single production build there. Open the folder as a vault in Obsidian, turn on community plugins in Settings, enable Z-Exporter, and run "Z-Exporter: Export current note to Word or PDF…" from the command palette or choose "Export to Word or PDF…" from a note's file menu. The dialog that opens asks for the format, the preset, the fonts, the text alignment, the picture sizing and the destination, which defaults to the note's folder.

To install the plugin in another vault, point `OBSIDIAN_PLUGIN_DIR` at that vault's `.obsidian/plugins/z-exporter` folder when running `node esbuild.config.mjs`.
