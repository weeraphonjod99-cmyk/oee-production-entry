// People data for the Employees page and the Manpower panel: a small summary from the Apps Script API
// (action=peopleSummary, under 100 KB) instead of the people system's own files (about 10 MB).
// Falls back to those files when the summary cannot be read.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const DB = "https://wachirawit-c8582-default-rtdb.asia-southeast1.firebasedatabase.app/ppms";
  const json = async (url) => { const res = await fetch(url, { mode: "cors", credentials: "omit", cache: "no-store" }); if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); };
  let last = null, busy = null;
  async function load(force) {
    try {
      const body = await json(`${API}?action=peopleSummary${force ? "&force=1" : ""}&t=${Date.now()}`);
      if (body.ok !== true || !Array.isArray(body.employees) || !body.employees.length) throw new Error(body.error || "No people data");
      return body;
    } catch (cause) {
      console.warn("People summary failed, reading the source files", cause);
      const [employees, deleted, former, formerHistory] = await Promise.all([json(DB + "/employees.json"),
        json(DB + "/deletedEmployeeIds.json").catch(() => []), json(DB + "/formerEmployees.json").catch(() => ({})), json(DB + "/formerEmployeeHistory.json").catch(() => ({}))]);
      return { employees, deleted, former, formerHistory };
    }
  }
  window.__JRTL_PEOPLE__ = (force = false) => {
    if (busy) return busy;
    if (!force && last && Date.now() - last.at < 60000) return Promise.resolve(last.data);
    busy = load(force).then((data) => { last = { at: Date.now(), data }; return data; }).finally(() => { busy = null; });
    return busy;
  };
  // A picture kept inside the person's row, read one at a time when it comes on screen.
  const photos = new Map();
  window.__JRTL_PERSON_PHOTO__ = (key) => {
    if (!photos.has(key)) photos.set(key, json(`${DB}/employees/${encodeURIComponent(key)}/photoData.json`).then((v) => (/^data:image\//i.test(v || "") ? v : "")).catch(() => { photos.delete(key); return ""; }));
    return photos.get(key);
  };
})();
