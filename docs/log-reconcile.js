(function (root) {
  function key(log) {
    const clean = (value) => String(value ?? "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
    const shift = /^(白|day|เช้า)$/i.test(String(log.shift || "").trim()) ? "day" : /^(夜|night|ดึก)$/i.test(String(log.shift || "").trim()) ? "night" : log.shift;
    return [log.date, shift, log.machineId || log.machineName,
      log.productName, log.partNo, log.step || "-"].map(clean).join("|");
  }

  function quantities(log) {
    return ["goodQty", "ngQty", "testQty", "normalMinutes"].map((field) => Number(log[field]) || 0);
  }

  // A report sent from the web is kept twice: in the log tab and in the machine's OEE tab. The OEE tab holds later
  // corrections, so its row is the one that counts. Same rule as dropMirroredLogs_ in google-sheet/Code.gs.
  function dropMirrored(logs) {
    const clean = (value) => String(value == null ? "" : value).toUpperCase().replace(/[^0-9A-Z]/g, "");
    const isSheet = (log) => log.source === "excel-seed" || /^legacy-/.test(String(log.id));
    const num = (value) => Number(value) || 0;
    const shiftOf = (value) => (/^(夜|night|ดึก)$/i.test(String(value || "").trim()) ? "n" : "d");
    const place = (log) => [log.date, shiftOf(log.shift), clean(log.machineId || log.machineName)].join("|");
    const samePart = (a, b) => { const x = clean(a.partNo), y = clean(b.partNo); return x === y || (Math.min(x.length, y.length) >= 6 && (x.endsWith(y) || y.endsWith(x))) || (Math.min(x.length, y.length) >= 8 && (x.startsWith(y) || y.startsWith(x))); };
    const sheetRows = {}, claimed = new Set(), mirrored = new Set();
    logs.forEach((log) => { if (isSheet(log)) (sheetRows[place(log)] = sheetRows[place(log)] || []).push(log); });
    const web = logs.filter((log) => !isSheet(log) && sheetRows[place(log)]);
    // The same submission: same sending time and part, or the same output.
    web.forEach((log) => {
      const twin = sheetRows[place(log)].find((row) => !claimed.has(row) && (
        (log.submittedAt && row.submittedAt === log.submittedAt && samePart(row, log)) ||
        (num(log.goodQty) > 0 && num(row.goodQty) === num(log.goodQty) && num(row.ngQty) === num(log.ngQty))));
      if (twin) { claimed.add(twin); mirrored.add(log); }
    });
    // The rest: a sheet row of the same part that no submission has claimed holds the corrected figures.
    web.forEach((log) => {
      if (!mirrored.has(log) && sheetRows[place(log)].some((row) => !claimed.has(row) && samePart(row, log) && (num(row.goodQty) > 0 || num(row.normalMinutes) > 0))) mirrored.add(log);
    });
    return logs.filter((log) => !mirrored.has(log));
  }

  function uniqueLogs(logs) {
    const byId = new Map();
    for (const log of logs) if (!byId.has(log.id)) byId.set(log.id, log);
    const distinct = [...byId.values()];
    const primaryByJob = new Map();
    for (const log of distinct) {
      if (log.source === "excel-seed" || String(log.id).startsWith("legacy-")) continue;
      const job = key(log);
      const totals = primaryByJob.get(job) || [0, 0, 0, 0];
      quantities(log).forEach((value, index) => { totals[index] += value; });
      primaryByJob.set(job, totals);
    }
    const copies = new Set();
    return dropMirrored(distinct.filter((log) => {
      if (log.source !== "excel-seed" && !String(log.id).startsWith("legacy-")) return true;
      // The same OEE row entered twice is a copy.
      const copy = [key(log), log.goodQty, log.ngQty, log.normalMinutes].join("|");
      if (copies.has(copy)) return false;
      copies.add(copy);
      const primary = primaryByJob.get(key(log));
      return !primary || !quantities(log).every((value, index) => Math.abs(value - primary[index]) < 0.01);
    })).sort((a, b) => `${b.date}-${b.createdAt}`.localeCompare(`${a.date}-${a.createdAt}`));
  }

  root.__JRTL_UNIQUE_LOGS__ = uniqueLogs;
  if (typeof module !== "undefined") module.exports = { uniqueLogs };
})(typeof globalThis !== "undefined" ? globalThis : window);
