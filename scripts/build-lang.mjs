// Collects every "ภาษาไทย / English" label from the site's sources into docs/lang-pairs.js, so docs/lang.js can show
// one language and leave data (names, part numbers, dates) alone. Run after adding labels: node scripts/build-lang.mjs
import ts from "typescript";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const TH = /[\u0E00-\u0E7F]/, HOLE = "\u0001";
const texts = new Set();
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: "\u00a0", "#39": "'" };
const addText = (t) => { t = t.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ENT[e]).replace(/\s+/g, " ").trim(); if (TH.test(t) && t.length < 900) texts.add(t); };
// A string may hold HTML: its text parts and its title / placeholder values are separate labels.
const addString = (s) => {
  if (!TH.test(s)) return;
  // "ภาษาไทย <span>English</span>" (also after <br>): two halves in two elements.
  for (const m of s.matchAll(/([^<>]+?)(?:<\/b>)?\s*(?:<br\s*\/?>\s*)?<(span|small|em|i)\b[^<>]*>([^<>]+)<\/\2>/g)) {
    const [th, en] = [m[1], m[3]].map((x) => x.replace(/\s+/g, " ").trim());
    if (TH.test(th) && !th.includes(" / ") && !TH.test(en) && !/\u0001| = /.test(th + en) && /[a-z]{2}/.test(en)) texts.add(th + " / " + en.replace(/^\/ /, ""));
  }
  for (const m of s.matchAll(/(?:title|placeholder|alt|data-label)\s*=\s*"([^"]*)"/g)) addText(m[1]);
  s.replace(/<(?:"[^"]*"|'[^']*'|[^>"'])*>/g, "\u0002").split(/\u0002|\\n|\n/).forEach(addText);
};
function fromJs(code, name) {
  const src = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  // "a" + x + "b" and `a${x}b` become one text with a hole for x.
  const flat = (n) => ts.isStringLiteralLike(n) ? n.text
    : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => HOLE + s.literal.text).join("")
    : ts.isParenthesizedExpression(n) ? flat(n.expression)
    : ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken ? flat(n.left) + flat(n.right) : HOLE;
  const walk = (n) => {
    if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n) || (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)) addString(flat(n));
    ts.forEachChild(n, walk);
  };
  walk(src);
}
const SKIP = /bilingual-labels|^lang|-sw\.js$/;
for (const f of readdirSync("docs")) {
  if (SKIP.test(f)) continue;
  if (f.endsWith(".js")) fromJs(readFileSync("docs/" + f, "utf8"), f);
  if (f.endsWith(".html")) {
    const html = readFileSync("docs/" + f, "utf8");
    for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) if (TH.test(m[1])) fromJs(m[1], f);
    addString(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ""));
  }
}
const index = readFileSync("docs/index.html", "utf8");
for (const [, file] of new Map([...index.matchAll(/\.\/(assets\/[\w.-]+\.js\.gz\.txt)/g)].map((m) => [m[1], m[1]]))) {
  fromJs(gunzipSync(Buffer.from(readFileSync("docs/" + file, "utf8").trim(), "base64")).toString("utf8"), file);
}

// ---- texts → pairs
const pairs = new Map(), rules = new Map(), thaiOnly = new Set();
const MARKUP = /[<>]|="|\{\{|=>|\|\||"\+|\+"|\$\{/;
const trimHoles = (s) => s.replace(/^[\s\u0001·:,(–—|+\-]+/, "").replace(/[\s\u0001·:,(|–—]+$/, "").trim();
const holes = (s) => s.split(HOLE).length - 1;
const count = (s, x) => s.split(x).length - 1;
const WORD = /[A-Za-z]{2}/;
function addPair(th, en) {
  if (MARKUP.test(th + en) || !TH.test(th) || TH.test(en) || !/[A-Za-z]/.test(en)) return false;
  // "🖨 พิมพ์ / Print": the icon is not part of the label, so it stays in every language.
  const icon = /^[^\p{L}\p{N}\s\u0001(“"%+=–—-]+\s*/u;
  if (icon.test(th.trim()) && !icon.test(en.trim())) th = th.trim().replace(icon, "");
  if (/^[\d.,]+ /.test(th.trim()) && !/^\d/.test(en.trim())) th = th.trim().replace(/^[\d.,]+ +/, ""); // "8 ชม. / h"
  // "85% (ใช้คิดเป้า / used for targets)"
  if (count(th, "(") > count(th, ")") && count(en, ")") > count(en, "(")) { th = th.slice(th.lastIndexOf("(") + 1); en = en.replace(/\)[^)]*$/, ""); }
  // "กลางวัน / Day 08:00–20:00", "เช่น / e.g. 69066", "… — SW7": what follows the English is a value, not the label.
  if (!/\d/.test(th)) en = en.replace(/^(e\.g\.) .*$/, "$1").replace(/ \(?\d[\d:.,–%/-]*\)?$/, "");
  for (const cut of [" — ", " • "]) if (!th.includes(cut.trim()) && !holes(th + en)) en = en.split(cut)[0];
  const a = trimHoles(th), b = trimHoles(en);
  if (!a || !b) return false;
  if (!holes(a) && !holes(b)) { if (!pairs.has(a)) pairs.set(a, new Set()); pairs.get(a).add(b); return true; }
  const rule = th.trim() + " / " + en.trim(); rules.set(rule, [th.trim(), en.trim()]); return true;
}
for (const t of texts) {
  const parts = t.split(" / ");
  if (parts.length === 2 && TH.test(parts[0]) && !TH.test(parts[1]) && count(parts[0], " · ") === count(parts[1], " · ")) { addPair(...parts); if (holes(t)) continue; }
  for (const seg of t.split(" · ")) {
    const p = seg.split(" / ");
    if (p.length >= 2 && TH.test(p[0]) && !TH.test(p[1])) addPair(p[0], p[1]);
    else if (p.length === 1 && TH.test(seg)) { const x = trimHoles(seg); if (x && !holes(x)) thaiOnly.add(x); }
  }
}
// The English that bilingual-labels.js adds to Thai-only text of the compiled app.
const bi = readFileSync("docs/bilingual-labels.js", "utf8"), dict = new Function("return {" + bi.slice(bi.indexOf("const EN = {") + 12, bi.indexOf("\n  };")) + "}")();
for (const [th, en] of Object.entries(dict)) addPair(th.replace(/\{[nm]\d*\}/g, HOLE), en.replace(/\{[nm]\d*\}/g, HOLE));
const list = [...pairs].map(([th, en]) => [th, ...[...en].sort((a, b) => b.length - a.length)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
const ruleList = [...rules.values()].filter(([a, b]) => a.replace(/\u0001/g, "").trim().length > 1 && b.replace(/\u0001/g, "").trim().length > 1).sort((a, b) => (a[0] < b[0] ? -1 : 1));
writeFileSync("docs/lang-pairs.js", "// Generated by scripts/build-lang.mjs — do not edit.\n// p: [Thai, English, …]   r: the same with \\u0001 where a value goes\nwindow.__JRTL_LANG_PAIRS__ = {p:[\n" + list.map((x) => JSON.stringify(x)).join(",\n") + "\n],r:[\n" + ruleList.map((x) => JSON.stringify(x)).join(",\n") + "\n]};\n");
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify([...thaiOnly].filter((x) => !pairs.has(x)), null, 0));
console.log(`${list.length} pairs, ${ruleList.length} with values, ${thaiOnly.size} Thai only, ${texts.size} texts`);
