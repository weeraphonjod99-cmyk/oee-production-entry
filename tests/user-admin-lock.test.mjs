import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync("google-sheet/Code.gs", "utf8");
const fn = (name) => { const i = code.indexOf(`function ${name}(`); let d = 0, j = code.indexOf("{", i); for (; j < code.length; j++) { if (code[j] === "{") d++; if (code[j] === "}" && !--d) break; } return code.slice(i, j + 1); };

test("account changes need a signed-in administrator; users may change their own password", () => {
  const users = { a: { username: "boss", role: "admin" }, p: { username: "68061", role: "production" } };
  const c = vm.createContext({ requireDieSyncUser_: (t) => { if (!users[t]) throw Error("SYNC_LOGIN_REQUIRED"); return users[t]; } });
  vm.runInContext(fn("normalizeUsername") + fn("requireUserAdmin_"), c);
  assert.equal(c.requireUserAdmin_({ token: "a", username: "x" }, false).username, "boss");
  assert.throws(() => c.requireUserAdmin_({ username: "hacker", role: "admin" }, false), /sign in again/);
  assert.throws(() => c.requireUserAdmin_({ token: "p", username: "other" }, false), /Administrators only/);
  assert.throws(() => c.requireUserAdmin_({ token: "p", username: "other" }, true), /Administrators only/);
  assert.equal(c.requireUserAdmin_({ token: "p", username: " 68061 " }, true).username, "68061");
  for (const a of ["createUser", "updateUser", "changePassword", "deleteUser"]) {
    const at = code.indexOf(`body.action === "${a}"`);
    assert.match(code.slice(at, at + 160), /requireUserAdmin_\(body\.payload/, a);
  }
});

test("the page adds the sign-in token to account requests only", async () => {
  const sent = [];
  const store = { "oee-production-session-v1": JSON.stringify({ username: "boss", role: "admin", dieSyncToken: "tok" }) };
  const win = { fetch: async (u, init) => { sent.push(init && init.body); return {}; } };
  const c = vm.createContext({ window: win, localStorage: { getItem: (k) => store[k] ?? null }, JSON });
  vm.runInContext(readFileSync("docs/user-admin-token.js", "utf8"), c);
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const post = (body) => win.fetch(API, { method: "POST", body: JSON.stringify(body) });
  await post({ action: "createUser", payload: { username: "x", passwordHash: "h" } });
  await post({ action: "changePassword", payload: { username: "x", passwordHash: "h" } });
  await post({ action: "appendLog", payload: { a: 1 } });
  await win.fetch("https://example.com/", { method: "POST", body: JSON.stringify({ action: "createUser", payload: {} }) });
  assert.equal(JSON.parse(sent[0]).payload.token, "tok");
  assert.equal(JSON.parse(sent[1]).payload.token, "tok");
  assert.equal(JSON.parse(sent[2]).payload.token, undefined);
  assert.equal(JSON.parse(sent[3]).payload.token, undefined);
});
