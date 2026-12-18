// Product name (ชื่อชิ้นงาน) of a part. A record sent without a name, or with the Part No. typed as the
// name (e.g. "TM-865A-2" in the Product Name column), takes the name from:
//   1. this machine's OEE tab history (the latest row of the same Part No. with a real name), then
//   2. Production Capacity (the public capacity book, any machine tab; this machine's tab first).
function productNameKey_(value) {
  return String(value == null ? "" : value).toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
}

function productNameMissing_(name, partNo) {
  const n = productNameKey_(name);
  return !n || n === productNameKey_(partNo);
}

// Part key -> [{ machine, name }] from Production Capacity; {} when the book cannot be read.
function capacityProductNames_(cache) {
  if (cache && cache.capacity) return cache.capacity;
  const out = {};
  try {
    const data = getPublicProductionCapacityData({});
    (data.machines || []).forEach(function(m) {
      (m.records || []).forEach(function(r) {
        const name = String(r.productName || "").trim();
        if (productNameMissing_(name, r.partNo)) return;
        String(r.partNo || "").split(/[\n,&]+/).forEach(function(p) {
          const k = productNameKey_(p);
          if (k) (out[k] = out[k] || []).push({ machine: productNameKey_(r.machineName || m.machineName), name: name });
        });
      });
    });
  } catch (error) {
    console.warn("Production Capacity names unavailable: " + (error && error.message || error));
  }
  if (cache) cache.capacity = out;
  return out;
}

// Part key -> latest real product name on one OEE tab.
function oeeTabProductNames_(sheet) {
  const out = {};
  if (!sheet || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return out;
  const layout = getOeeLayout(sheet);
  const width = Math.max(layout.productName, layout.partNo);
  const rows = sheet.getRange(OEE_FIRST_DATA_ROW, 1, sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, width).getDisplayValues();
  rows.forEach(function(row) {
    const part = row[layout.partNo - 1], name = String(row[layout.productName - 1] || "").trim();
    if (!productNameKey_(part) || productNameMissing_(name, part)) return;
    out[productNameKey_(part)] = name; // later rows win
  });
  return out;
}

function lookupProductName_(machineName, machineId, partNo, cache) {
  const key = productNameKey_(partNo);
  if (!key) return "";
  cache = cache || {};
  const tabKey = "tab:" + machineName + "|" + machineId;
  if (!cache[tabKey]) {
    try { cache[tabKey] = oeeTabProductNames_(findOeeMachineSheet(getWorkbook(), machineName, machineId)); }
    catch (error) { cache[tabKey] = {}; }
  }
  if (cache[tabKey][key]) return cache[tabKey][key];
  const list = capacityProductNames_(cache)[key] || [];
  const own = list.filter(function(x) { return x.machine === productNameKey_(machineName); })[0];
  return (own || list[0] || {}).name || "";
}

// Fills the product name of a submission (and of its time rows) when it is missing or is the Part No.
function withProductName_(payload) {
  if (!payload) return payload;
  const cache = {};
  const fill = function(item) {
    if (!item || !productNameKey_(item.partNo) || !productNameMissing_(item.productName, item.partNo)) return;
    const name = lookupProductName_(payload.machineName, payload.machineId, item.partNo, cache);
    if (name) item.productName = name;
  };
  try {
    fill(payload);
    (Array.isArray(payload.timeIntervals) ? payload.timeIntervals : []).forEach(fill);
    (Array.isArray(payload.blockRows) ? payload.blockRows : []).forEach(fill);
  } catch (error) {
    console.warn("Product name lookup failed: " + (error && error.message || error));
  }
  return payload;
}

// GET ?action=repairProductNames[&apply=1] — rows whose Product Name is blank or is the Part No., on every
// machine OEE tab and in production_logs. Preview by default; apply=1 writes the names found.
function repairProductNamesAction_(params) {
  const apply = String(params && params.apply || "") === "1";
  const book = getWorkbook(), machineByName = getMachineMap(), cache = {};
  const result = { apply: apply, sheets: [], logs: { rows: 0, fixed: 0, samples: [] }, unresolved: {} };
  const resolve = function(tabNames, machineName, part) {
    return tabNames[productNameKey_(part)] || (function() {
      const list = capacityProductNames_(cache)[productNameKey_(part)] || [];
      const own = list.filter(function(x) { return x.machine === productNameKey_(machineName); })[0];
      return (own || list[0] || {}).name || "";
    })();
  };
  const tabNamesByMachine = {};
  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    const layout = getOeeLayout(sheet), names = oeeTabProductNames_(sheet);
    tabNamesByMachine[productNameKey_(machine.name)] = names;
    const count = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    const range = sheet.getRange(OEE_FIRST_DATA_ROW, layout.productName, count, 1);
    const shown = range.getDisplayValues();
    const parts = sheet.getRange(OEE_FIRST_DATA_ROW, layout.partNo, count, 1).getDisplayValues();
    const info = { sheet: sheet.getName(), fixed: 0, samples: [] };
    for (let i = 0; i < count; i++) {
      const part = parts[i][0], name = shown[i][0];
      if (!productNameKey_(part) || !productNameMissing_(name, part)) continue;
      const found = resolve(names, machine.name, part);
      if (!found) { result.unresolved[part] = (result.unresolved[part] || 0) + 1; continue; }
      info.fixed++;
      if (info.samples.length < 10) info.samples.push({ row: OEE_FIRST_DATA_ROW + i, partNo: part, was: name, name: found });
      if (apply) sheet.getRange(OEE_FIRST_DATA_ROW + i, layout.productName).setValue(found);
    }
    if (info.fixed) result.sheets.push(info);
  });
  const logs = book.getSheetByName(LOG_SHEET);
  if (logs && logs.getLastRow() > 1) {
    const values = logs.getRange(1, 1, logs.getLastRow(), logs.getLastColumn()).getDisplayValues();
    const h = values[0], pc = h.indexOf("productName"), pp = h.indexOf("partNo"), pm = h.indexOf("machineName");
    if (pc >= 0 && pp >= 0) {
      for (let i = 1; i < values.length; i++) {
        const part = values[i][pp], name = values[i][pc], machineName = pm >= 0 ? values[i][pm] : "";
        if (!productNameKey_(part) || !productNameMissing_(name, part)) continue;
        result.logs.rows++;
        const found = resolve(tabNamesByMachine[productNameKey_(machineName)] || {}, machineName, part);
        if (!found) { result.unresolved[part] = (result.unresolved[part] || 0) + 1; continue; }
        result.logs.fixed++;
        if (result.logs.samples.length < 10) result.logs.samples.push({ row: i + 1, machineName: machineName, partNo: part, was: name, name: found });
        if (apply) logs.getRange(i + 1, pc + 1).setValue(found);
      }
    }
  }
  return result;
}
