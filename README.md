# Word Export for Obsidian

Word Export turns an Obsidian note into a Microsoft Word document that looks like the note rendered with a chosen preset, while the result stays an ordinary, editable Word file. The design and the milestones are described in [docs/PLAN.md](docs/PLAN.md).

## Development

After `npm install`, the command `npm test` runs the unit tests and `npm run build` type-checks the code and writes `main.js`.

The test vault lives in `vault-test/test-plugin`, so the plugin can be tried without touching a real vault. Running `npm run dev:vault` rebuilds the plugin into that vault on every change, and `npm run build:vault` does a single production build there. Open the folder as a vault in Obsidian, turn on community plugins in Settings, enable Word Export, and run "Word Export: Export current note to Word…" from the command palette or choose "Export to Word…" from a note's file menu. The dialog that opens asks for the preset, the fonts, the text alignment, the picture sizing and the destination, which defaults to the note's folder.

To install the plugin in another vault, point `OBSIDIAN_PLUGIN_DIR` at that vault's `.obsidian/plugins/word-export` folder when running `node esbuild.config.mjs`.
