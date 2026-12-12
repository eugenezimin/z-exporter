# Word Export for Obsidian

Word Export turns an Obsidian note into a Microsoft Word document or a PDF that looks like the note rendered with a chosen preset. Both formats are laid out from the same preset and the same document model, so they come out the same, and the Word file stays an ordinary, editable document. The design and the milestones are described in [docs/PLAN.md](docs/PLAN.md).

## Development

After `npm install`, the command `npm test` runs the unit tests and `npm run build` type-checks the code and writes `main.js`.

The test vault lives in `vault-test/test-plugin`, so the plugin can be tried without touching a real vault. Running `npm run dev:vault` rebuilds the plugin into that vault on every change, and `npm run build:vault` does a single production build there. Open the folder as a vault in Obsidian, turn on community plugins in Settings, enable Word Export, and run "Word Export: Export current note to Word or PDF…" from the command palette or choose "Export to Word or PDF…" from a note's file menu. The dialog that opens asks for the format, the preset, the fonts, the text alignment, the picture sizing and the destination, which defaults to the note's folder.

To install the plugin in another vault, point `OBSIDIAN_PLUGIN_DIR` at that vault's `.obsidian/plugins/word-export` folder when running `node esbuild.config.mjs`.
