import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

// Obsidian's recommended rules, which the Community directory's scanner also applies. Like the
// scanner, this checks only the plugin's own source, not its tests or build tooling.
export default defineConfig([
  globalIgnores(["node_modules", "**/.obsidian", "main.js", "esbuild.config.mjs", "vitest.config.ts", "scripts", "tests"]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.*"] },
      },
    },
  },
]);
