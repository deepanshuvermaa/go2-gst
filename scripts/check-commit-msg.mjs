// Keep commit messages free of co-author trailers. Some environments append
// those trailers automatically; strip them so the saved commit stays clean.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("commit-msg: missing commit message file path");
  process.exit(1);
}

let raw;
try {
  raw = readFileSync(file);
} catch (err) {
  console.error(`commit-msg: cannot read ${file}: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
}

const text = raw.toString("utf8").replace(/^\uFEFF/, "");
const cleaned = text
  .split(/\r?\n/)
  .filter((line) => !/^[ \t]*(?:co[-_ ]?authored[-_ ]?by|co[-_ ]?author(?:s)?)[ \t]*:/i.test(line))
  .join("\n")
  .replace(/\n{3,}/g, "\n\n")
  .trimEnd() + "\n";

if (!cleaned.trim()) {
  console.error("commit-msg: commit message is empty after removing co-author trailers.");
  process.exit(1);
}

if (cleaned !== text) writeFileSync(file, cleaned);
process.exit(0);
