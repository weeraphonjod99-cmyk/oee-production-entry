// People data for the Employees page and the Manpower panel: a small summary from the Apps Script API
// (action=peopleSummary, under 100 KB) instead of the people system's own files (about 10 MB).
// Falls back to those files when the summary cannot be read.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const DB = "https://wachirawit-c8582-default-rtdb.asia-southeast1.firebasedatabase.app/ppms";
  const json = async (url) => { const res = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-store" }); if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); };
  const HIDDEN_KEY = "jrtl-hidden-employees-v1";
  let last = null, busy = null;
  async function load(force) {
    try {
      const body = await json(`${API}?action=peopleSummary${force ? "&force=1" : ""}&t=${Date.now()}`);
      if (body.ok !== true || !Array.isArray(body.employees) || !body.employees.length) throw new Error(body.error || "No people data");
      try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(body.hidden || [])); } catch {}
      return body;
    } catch (cause) {
      console.warn("People summary failed, reading the source files", cause);
      const [employees, deleted, former, formerHistory] = await Promise.all([json(DB + "/employees.json"),
        json(DB + "/deletedEmployeeIds.json").catch(() => []), json(DB + "/formerEmployees.json").catch(() => ({})), json(DB + "/formerEmployeeHistory.json").catch(() => ({}))]);
      // People deleted in this system are kept by the API only: use the list from the last good answer.
      let hidden = []; try { hidden = JSON.parse(localStorage.getItem(HIDDEN_KEY) || "[]") || []; } catch {}
      const own = Array.isArray(deleted) ? deleted : Object.values(deleted || {});
      return { employees, deleted: own.concat(hidden.map((p) => p.id)), hidden, former, formerHistory };
    }
  }
  window.__JRTL_PEOPLE__ = (force = false) => {
    if (busy) return busy;
    if (!force && last && Date.now() - last.at < 60000) return Promise.resolve(last.data);
    busy = load(force).then((data) => { last = { at: Date.now(), data }; return data; }).finally(() => { busy = null; });
    return busy;
  };
  // Administrators: take a person off this system's list, or put them back (google-sheet/HiddenEmployees.gs).
  window.__JRTL_SET_EMPLOYEE_HIDDEN__ = async (token, person, hidden) => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, signal: ctl.signal,
        body: JSON.stringify({ action: "setEmployeeHidden", payload: { token, id: person.id, name: person.name, department: person.department, hidden } }) });
      const ans = await res.json();
      if (!res.ok || ans.ok === false || !Array.isArray(ans.hidden)) throw new Error(ans.error || "HTTP " + res.status);
      last = null;
      try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(ans.hidden)); } catch {}
      return ans.hidden;
    } finally { clearTimeout(t); }
  };
  window.__JRTL_ADMIN_SIGN_IN__ = async (username, passwordHash) => {
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action: "signIn", payload: { username, passwordHash } }) });
    const ans = await res.json();
    if (!res.ok || ans.ok === false) throw new Error(ans.error || "HTTP " + res.status);
    if (ans.session?.role !== "admin" || !ans.session?.dieSyncToken) throw new Error("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล / Not an administrator account");
    return ans.session;
  };
  // A picture kept inside the person's row, read one at a time when it comes on screen.
  const photos = new Map();
  window.__JRTL_PERSON_PHOTO__ = (key) => {
    if (!photos.has(key)) photos.set(key, json(`${DB}/employees/${encodeURIComponent(key)}/photoData.json`).then((v) => (/^data:image\//i.test(v || "") ? v : "")).catch(() => { photos.delete(key); return ""; }));
    return photos.get(key);
  };
})();
