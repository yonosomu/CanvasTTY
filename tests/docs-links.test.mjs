import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

test("local links in repository documentation resolve", async () => {
  const markdownFiles = [
    ...await markdownIn(root, false, (name) => (
      name.startsWith("README") || name.startsWith("SECURITY") || name.startsWith("CHANGELOG")
    )),
    ...await markdownIn(resolve(root, "docs"), true),
    ...await markdownIn(resolve(root, "spec"), true)
  ];
  const broken = [];

  for (const file of markdownFiles) {
    const content = await readFile(file, "utf8");
    const targets = [
      ...content.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g),
      ...content.matchAll(/(?:href|src)="([^"]+)"/g)
    ].map((match) => match[1]);

    for (const target of targets) {
      if (/^(?:https?:|mailto:|#)/.test(target)) continue;
      const cleanTarget = decodeURIComponent(target.split("#", 1)[0]);
      if (!cleanTarget) continue;
      try {
        await stat(resolve(dirname(file), cleanTarget));
      } catch {
        broken.push(`${file.slice(root.length + 1)} -> ${target}`);
      }
    }
  }

  assert.deepEqual(broken, []);
});

test("each project scenario has one specification and one verification row", async () => {
  const ids = text => Array.from(text.matchAll(/^\|\s*([A-Z]+-\d+)\s*\|/gm), match => match[1]);
  const specs = await markdownIn(resolve(root, "spec"), true);
  const scenarios = (await Promise.all(specs.map(async path => ids(await readFile(path, "utf8"))))).flat();
  const verified = ids(await readFile(resolve(root, "docs/verification.md"), "utf8"));
  assert.ok(scenarios.length > 0);
  assert.equal(new Set(scenarios).size, scenarios.length, "each scenario ID belongs to one module");
  assert.deepEqual(verified.sort(), scenarios.sort(), "check for missing, repeated or unknown scenario IDs");
});

async function markdownIn(directory, recursive, include = () => true) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isFile() && extname(entry.name) === ".md" && include(entry.name)) files.push(path);
    if (recursive && entry.isDirectory() && entry.name !== "assets") {
      files.push(...await markdownIn(path, true));
    }
  }
  return files;
}
