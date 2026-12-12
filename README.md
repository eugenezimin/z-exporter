# Z-Exporter for Obsidian

Z-Exporter is an Obsidian plugin that exports notes to Word (.docx) and PDF with the same look. You pick a preset, fonts and alignment, and both formats are laid out from one shared model, so the Word file stays fully editable and the PDF matches it. The design and the milestones are described in [docs/PLAN.md](docs/PLAN.md).

## Development

After `npm install`, the command `npm test` runs the unit tests and `npm run build` type-checks the code and writes `main.js`.

The scripts `npm run dev:vault` and `npm run build:vault` build the plugin into a local test vault at `vault-test/test-plugin`, which git ignores so that each developer keeps their own notes there. The first script rebuilds the plugin on every change and the second does a single production build. Create that folder and open it as a vault in Obsidian, run one of the scripts, then turn on community plugins in Settings and enable Z-Exporter. To try it, run "Z-Exporter: Export current note to Word or PDF…" from the command palette or choose "Export to Word or PDF…" from a note's file menu. The dialog that opens asks for the format, the preset, the fonts, the text alignment, the picture sizing and the destination, which defaults to the note's folder.

To install the plugin in another vault, point `OBSIDIAN_PLUGIN_DIR` at that vault's `.obsidian/plugins/z-exporter` folder when running `node esbuild.config.mjs`.

## License

Z-Exporter is released under the [MIT License](LICENSE).
