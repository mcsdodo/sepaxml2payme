import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { defineConfig, type Plugin } from "vitest/config";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8"));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/**
 * Writes site/sw.js from scripts/sw-template.js. The cache name is a hash of
 * the app files, so any change ships a new worker.
 */
function serviceWorker(): Plugin {
  let outDir = "site";
  return {
    name: "sepaxml2payme-service-worker",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files = walk(outDir)
        .map((p) => relative(outDir, p).split(sep).join("/"))
        .filter((f) => f !== "sw.js")
        .sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const sw = readFileSync(new URL("./scripts/sw-template.js", import.meta.url), "utf-8")
        .replace("__SHELL_CACHE__", `shell-${hash.digest("hex").slice(0, 12)}`)
        .replace("__SHELL_FILES__", JSON.stringify(["./", ...files]));
      writeFileSync(join(outDir, "sw.js"), sw);
    },
  };
}

export default defineConfig({
  // Relative paths: the site is served from https://mcsdodo.github.io/sepaxml2payme/
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [serviceWorker()],
  build: {
    outDir: "site",
    target: "es2022",
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  test: {
    include: ["test/**/*.test.ts"],
  },
});
