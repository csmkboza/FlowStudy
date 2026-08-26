import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const frontendRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function collectTsxFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return collectTsxFiles(path);
    return entry.isFile() && entry.name.endsWith(".tsx") ? [path] : [];
  });
}

test("every button declares its form behavior", () => {
  const files = [
    ...collectTsxFiles(join(frontendRoot, "app")),
    ...collectTsxFiles(join(frontendRoot, "components")),
  ];

  const missingTypes = [];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/<button\b[\s\S]*?>/g)) {
      if (!/\btype\s*=/.test(match[0])) {
        missingTypes.push(`${file.slice(frontendRoot.length + 1)}:${match.index}`);
      }
    }
  }

  assert.deepEqual(missingTypes, []);
});

test("full pages rely on document scrolling", () => {
  const pageFiles = collectTsxFiles(join(frontendRoot, "app")).filter((file) => file.endsWith("page.tsx"));
  const fixedViewportPages = pageFiles
    .filter((file) => /\bh-screen\b/.test(readFileSync(file, "utf8")))
    .map((file) => file.slice(frontendRoot.length + 1));

  assert.deepEqual(fixedViewportPages, []);
});

test("the shared dialog owns keyboard and focus behavior", () => {
  const dialog = readFileSync(join(frontendRoot, "components", "AccessibleDialog.tsx"), "utf8");

  assert.match(dialog, /role="dialog"/);
  assert.match(dialog, /aria-modal="true"/);
  assert.match(dialog, /event\.key === "Escape"/);
  assert.match(dialog, /event\.key !== "Tab"/);
  assert.match(dialog, /previousFocusRef/);
});

test("global motion and not-found fallbacks remain present", () => {
  const styles = readFileSync(join(frontendRoot, "app", "globals.css"), "utf8");
  const notFound = readFileSync(join(frontendRoot, "app", "not-found.tsx"), "utf8");

  assert.match(styles, /prefers-reduced-motion:\s*reduce/);
  assert.match(notFound, /<h1/);
  assert.match(notFound, /Return home/);
});
