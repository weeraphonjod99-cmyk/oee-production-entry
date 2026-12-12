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
    return distinct.filter((log) => {
      if (log.source !== "excel-seed" && !String(log.id).startsWith("legacy-")) return true;
      const primary = primaryByJob.get(key(log));
      return !primary || !quantities(log).every((value, index) => Math.abs(value - primary[index]) < 0.01);
    }).sort((a, b) => `${b.date}-${b.createdAt}`.localeCompare(`${a.date}-${a.createdAt}`));
  }

  root.__JRTL_UNIQUE_LOGS__ = uniqueLogs;
  if (typeof module !== "undefined") module.exports = { uniqueLogs };
})(typeof globalThis !== "undefined" ? globalThis : window);
