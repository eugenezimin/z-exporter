import esbuild from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { builtinModules } from "node:module";
import path from "node:path";

const production = process.argv[2] === "production";
// When set, every build is also copied into this vault plugin folder for manual testing.
const installDir = process.env.OBSIDIAN_PLUGIN_DIR;

const installPlugin = {
  name: "install-plugin",
  setup(build) {
    build.onEnd(async (result) => {
      if (!installDir || result.errors.length > 0) return;
      await mkdir(installDir, { recursive: true });
      for (const file of ["main.js", "manifest.json", "styles.css"]) {
        await copyFile(file, path.join(installDir, file));
      }
      console.log(`installed into ${installDir}`);
    });
  },
};

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", ...builtinModules, ...builtinModules.map((name) => `node:${name}`)],
  format: "cjs",
  target: "es2022",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  minify: production,
  outfile: "main.js",
  plugins: [installPlugin],
});

if (production) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}
