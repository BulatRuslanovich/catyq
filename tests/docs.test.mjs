import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const guides = readdirSync("docs")
  .filter((name) => name.endsWith(".md"))
  .map((name) => join("docs", name));

for (const path of ["README.md", "CONTRIBUTING.md", "ROADMAP.md", ...guides]) {
  test(`Links and JSON examples in ${path}`, () => {
    const source = readFileSync(path, "utf8");
    for (const [, target] of source.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^(https?:|#)/.test(target)) continue;
      const [file] = target.split("#");
      assert.ok(existsSync(resolve(dirname(path), file)), `Missing ${target}`);
    }
    for (const [, sample] of source.matchAll(
      /\x60{3}json\r?\n([\s\S]*?)\x60{3}/g,
    )) {
      JSON.parse(sample);
    }
  });
}
