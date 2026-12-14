// Compares the live Apps Script project (pulled by clasp) with google-sheet/.
// Fails if the live project has files the repo does not, because `clasp push --force`
// would delete them. Set ALLOW_DELETE=true to accept that.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const [remoteDir, localDir] = process.argv.slice(2);
const CODE = new Set([".gs", ".js", ".html", ".json"]);

function walk(dir, base = dir, out = new Map()) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full, base, out); continue; }
    const ext = extname(name);
    if (!CODE.has(ext)) continue;
    const key = relative(base, full).slice(0, -ext.length);
    out.set(key, readFileSync(full, "utf8").replace(/\r\n/g, "\n").trim());
  }
  return out;
}

const remote = walk(remoteDir);
const local = walk(localDir);
const extra = [...remote.keys()].filter((k) => !local.has(k));
const added = [...local.keys()].filter((k) => !remote.has(k));
const changed = [...local.keys()].filter((k) => remote.has(k) && remote.get(k) !== local.get(k));

console.log("ไฟล์ใหม่ / New files:", added.join(", ") || "-");
console.log("ไฟล์ที่เปลี่ยน / Changed files:", changed.join(", ") || "-");
console.log("ไฟล์ที่มีแค่ใน Apps Script / Only in Apps Script:", extra.join(", ") || "-");

if (extra.length && process.env.ALLOW_DELETE !== "true") {
  console.error(
    `::error::Apps Script มีไฟล์ที่ไม่อยู่ใน repo (${extra.join(", ")}) — การ deploy จะลบไฟล์เหล่านี้ ` +
      "จึงหยุดไว้ก่อน ให้เพิ่มไฟล์เข้า repo หรือรัน workflow เองโดยเลือก allow_delete / " +
      "Apps Script has files that are not in the repo; deploying would delete them. " +
      "Add them to the repo, or run the workflow manually with allow_delete."
  );
  process.exit(1);
}
