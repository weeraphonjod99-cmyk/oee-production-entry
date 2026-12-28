// Account changes (create, edit, password, delete) are accepted by the server only from a signed-in administrator,
// or from a user changing their own password. The app bundle does not send who is signed in, so this adds the
// sign-in token (from localStorage "oee-production-session-v1") to those requests. Server side: requireUserAdmin_ in Code.gs.
(() => {
  "use strict";
  if (window.__jrtlUserAdminToken) return;
  window.__jrtlUserAdminToken = true;
  const API_PATH = "/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const ACCOUNT = /^(createUser|updateUser|changePassword|deleteUser)$/;
  const token = () => { try { return JSON.parse(localStorage.getItem("oee-production-session-v1") || "null")?.dieSyncToken || ""; } catch { return ""; } };
  const next = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      const url = typeof input === "string" ? input : input?.url || "";
      if (init && init.method === "POST" && typeof init.body === "string" && url.includes(API_PATH) && /"action":"(createUser|updateUser|changePassword|deleteUser)"/.test(init.body.slice(0, 80))) {
        const body = JSON.parse(init.body);
        if (body && ACCOUNT.test(body.action || "") && !body.payload?.token) {
          body.payload = { ...(body.payload || {}), token: token() };
          init = { ...init, body: JSON.stringify(body) };
        }
      }
    } catch {}
    return next(input, init);
  };
})();
