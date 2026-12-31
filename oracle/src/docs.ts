// Keeps the Blood code in the user documentation equal to code that is compiled and run.
//
// Every ```blood block in README.md and docs/*.md follows a line
// `<!-- example: examples/<file>.blood#<name> -->`, and holds the lines of that file between
// `// docs: <name>` and `// docs: end`, without their common indentation. `blood test examples`
// runs the examples, and `test/docs.test.ts` fails when a block differs.
//
// `node src/docs.ts` rewrites the blocks from the examples.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");

/** The documents whose Blood blocks come from the examples. */
export function documents(): string[] {
  const guides = readdirSync(join(root, "docs")).filter((name) => name.endsWith(".md"));
  return ["README.md", ...guides.map((name) => `docs/${name}`)];
}

function region(file: string, name: string): string {
  const lines = readFileSync(join(root, file), "utf8").split("\n");
  const start = lines.findIndex((line) => line.trim() === `// docs: ${name}`);
  const length = lines.slice(start + 1).findIndex((line) => line.trim() === "// docs: end");
  if (start < 0 || length < 0) throw new Error(`${file} has no region called ${name}`);
  const body = lines.slice(start + 1, start + 1 + length);
  const indent = Math.min(
    ...body.filter((line) => line.trim() !== "").map((line) => line.length - line.trimStart().length),
  );
  return body.map((line) => line.slice(indent)).join("\n");
}

/** The document as it is, and as the examples say it should be. */
export function synced(document: string): { actual: string; expected: string } {
  const actual = readFileSync(join(root, document), "utf8");
  const marked = /(<!-- example: (\S+)#(\S+) -->\n```blood\n)([\s\S]*?)(^```$)/gm;
  const expected = actual.replace(
    marked,
    (_, open: string, file: string, name: string, __, close: string) =>
      `${open}${region(file, name)}\n${close}`,
  );
  const unmarked = expected.replace(marked, "");
  if (unmarked.includes("```blood")) {
    throw new Error(`${document} has a Blood block that no example backs`);
  }
  return { actual, expected };
}

if (import.meta.main) {
  for (const document of documents()) {
    const { actual, expected } = synced(document);
    if (actual !== expected) writeFileSync(join(root, document), expected);
  }
}
