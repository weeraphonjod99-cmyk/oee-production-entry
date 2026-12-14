// Compares the live Apps Script project (pulled by clasp) with google-sheet/.
// Fails if the live project has files the repo does not, because `clasp push --force`
// would delete them. Set ALLOW_DELETE=true to accept that.
import { readdirSync, readFileSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { join, relative, extname } from "node:path";

const [remoteDir, localDir] = process.argv.slice(2);
const CODE = new Set([".gs", ".js", ".html", ".json"]);

const files = new Map();
function walk(dir, base = dir, out = new Map()) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full, base, out); continue; }
    const ext = extname(name);
    if (!CODE.has(ext)) continue;
    const key = relative(base, full).slice(0, -ext.length);
    out.set(key, readFileSync(full, "utf8").replace(/\r\n/g, "\n").trim());
    if (base === remoteDir) files.set(key, full);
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

// A live file whose every function also exists in the repo is an old copy (for example the
// default "รหัส" / "Code" file holding an earlier Code.gs): replacing it loses nothing.
const fnNames = (src) => new Set([...src.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map((m) => m[1]));
const localFns = new Set([...local.values()].flatMap((src) => [...fnNames(src)]));
const unsafe = [];
for (const key of extra) {
  if (key === "appsscript") continue;
  const names = [...fnNames(remote.get(key))];
  const missing = names.filter((name) => !localFns.has(name));
  if (missing.length === names.length) {
    // Nothing in it clashes with the repo: keep the live file as it is.
    copyFileSync(files.get(key), join(localDir, `${key}.js`));
    console.log(`เก็บ "${key}" ไว้ตามเดิม / keeping "${key}" as it is`);
    continue;
  }
  if (missing.length) unsafe.push(`${key}: ${missing.join(", ")}`);
  else console.log(`"${key}" มีแต่ฟังก์ชันที่อยู่ใน repo แล้ว แทนที่ได้ / only holds functions already in the repo, safe to replace`);
}

if (unsafe.length && process.env.ALLOW_DELETE !== "true") {
  console.error(
    `::error::Apps Script มีฟังก์ชันที่ไม่อยู่ใน repo — ${unsafe.join(" | ")} — การ deploy จะลบฟังก์ชันเหล่านี้ ` +
      "จึงหยุดไว้ก่อน ให้เพิ่มเข้า repo หรือรัน workflow เองโดยเลือก allow_delete / " +
      "The live project has functions that are not in the repo; deploying would delete them. " +
      "Add them to the repo, or run the workflow manually with allow_delete."
  );
  process.exit(1);
}

// Keep the live web-app settings and scope behaviour so a deploy never changes who can call
// the API or what it may access; only add the repo's scopes when the live project lists scopes.
if (remote.has("appsscript") && local.has("appsscript")) {
  const live = JSON.parse(remote.get("appsscript"));
  const mine = JSON.parse(local.get("appsscript"));
  const merged = { ...live };
  if (live.oauthScopes) merged.oauthScopes = [...new Set([...live.oauthScopes, ...(mine.oauthScopes || [])])];
  for (const k of new Set([...Object.keys(live), ...Object.keys(merged)])) {
    if (JSON.stringify(live[k]) !== JSON.stringify(merged[k])) {
      console.log(`appsscript.json ${k}: ${JSON.stringify(live[k])} -> ${JSON.stringify(merged[k])}`);
    }
  }
  writeFileSync(join(localDir, "appsscript.json"), JSON.stringify(merged, null, 2) + "\n");
}
