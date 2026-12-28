// Employee lookup by ID for the report pages (machine QR start, machine time sheet).
// The list comes from the people system through Apps Script (action=staffRoster: ID, name, section, photo),
// kept in localStorage for a day so the lookup also works on a weak signal; it is refreshed on every page load.
(() => {
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const KEY = "jrtl-staff-roster-v1", DAY = 86400000;
  const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  let list = [], byId = new Map(), loading = null;
  const index = (people) => { list = people || []; byId = new Map(list.map((p) => [clean(p.id).toLowerCase(), p])); };
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && Date.now() - c.at < DAY) index(c.people); } catch {}
  function load() {
    if (loading) return loading;
    loading = (async () => {
      const url = new URL(API); url.searchParams.set("action", "staffRoster");
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
      try {
        const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json();
        if (ans && ans.ok !== false && Array.isArray(ans.people) && ans.people.length) {
          index(ans.people);
          try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), people: ans.people })); } catch {}
        }
      } catch {} finally { clearTimeout(t); }
      return list;
    })();
    return loading;
  }
  // "ชื่อ (รหัส)": what a report saves as the reporter, so the ID travels with the name.
  const label = (p) => `${clean(p.name)} (${clean(p.id)})`;
  // The ID back from a saved "ชื่อ (รหัส)".
  const idFromLabel = (v) => { const m = /\(([^()]+)\)\s*$/.exec(clean(v)); return m ? clean(m[1]) : ""; };
  const photo = (p, w = 160) => String(p && p.photoUrl || "").replace(/([?&]sz=)w\d+/, `$1w${w}`);
  window.JRTL_STAFF = {
    load, label, idFromLabel, photo,
    ready: () => list.length > 0,
    all: () => list.slice(),
    find: (id) => byId.get(clean(id).toLowerCase()) || null,
  };
})();
