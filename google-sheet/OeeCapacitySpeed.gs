// Machine sheets take their ideal speed from the Production Capacity master (100% speed, pcs/min), the same
// rate the web dashboard uses, so P and OEE in the sheets match the web.
// ?action=alignOeeSpeeds previews; ?action=alignOeeSpeeds&apply=1 writes. Only "theoretical impulse" changes:
// it becomes (capacity pcs/min ÷ cavity), so impulse × cavity = the capacity rate and the cavity count is kept.
const OEE_SPEED_DIGITS_ = 4;

function capacityStepOrdinal_(value) {
  const match = String(value == null ? "" : value).replace(/\s+/g, "").match(/^(\d+)(?:\/\d+)?$/);
  return match ? String(Number(match[1])) : "";
}

function capacitySwRvKey_(value) {
  const match = String(value == null ? "" : value).toUpperCase().match(/(?:^|[^A-Z0-9])(SW|RV)\s*[-#]?\s*(\d+)(?=$|[^0-9])/);
  return match ? match[1] + match[2] : "";
}

function capacityPartKey_(value) {
  return partSpellingKey_(String(value == null ? "" : value).replace(/^NMS\//i, ""));
}

// { machines: [{ key, swRv, records }] } from the capacity master; records carry kpi100PerMinute.
function capacityRateIndex_(capacity) {
  return (capacity.machines || []).map(function(m) {
    const name = m.machineName || m.sheetName || "";
    return { key: capacityMachineKey_(name), swRv: capacitySwRvKey_(name), records: (m.records || []).filter(function(r) { return Number(r.kpi100PerMinute) > 0; }) };
  });
}

// The capacity rate (pcs/min at 100%) for one machine-sheet row, or 0 when the master has none or is ambiguous.
function capacityRateFor_(index, machineName, row) {
  const key = capacityMachineKey_(machineName), swRv = capacitySwRvKey_(machineName);
  const records = [];
  index.forEach(function(m) {
    if (swRv && m.swRv ? swRv === m.swRv : m.key === key) records.push.apply(records, m.records);
  });
  const part = capacityPartKey_(row.partNo);
  if (!part) return 0;
  const candidates = records.filter(function(r) { return capacityPartKey_(r.partNo) === part; });
  if (!candidates.length) return 0;
  const ordinal = capacityStepOrdinal_(row.step);
  const byStep = ordinal ? candidates.filter(function(r) { return capacityStepOrdinal_(r.step) === ordinal; }) : [];
  let pool = byStep.length ? byStep : candidates;
  const rates = function(list) { return list.map(function(r) { return Number(r.kpi100PerMinute); }).filter(function(v, i, all) { return all.indexOf(v) === i; }); };
  if (rates(pool).length > 1) {
    const byName = pool.filter(function(r) { return partSpellingKey_(r.productName) === partSpellingKey_(row.productName); });
    if (byName.length) pool = byName;
  }
  const found = rates(pool);
  return found.length === 1 ? found[0] : 0;
}

function alignOeeSpeedsToCapacity_(params) {
  const apply = String((params && params.apply) || "") === "1";
  const sampleLimit = Math.max(1, Math.min(Number((params && params.samples) || 10), 100));
  const capacity = getPublicProductionCapacityData({ force: String((params && params.force) || "") });
  const index = capacityRateIndex_(capacity);
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const result = { apply: apply, rows: 0, matched: 0, changed: 0, unmatched: 0, sheets: [], checkedAt: new Date().toISOString() };

  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    const layout = getOeeLayout(sheet);
    const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    const width = Math.max(layout.partNo, layout.step || 0, layout.productName);
    const ids = sheet.getRange(OEE_FIRST_DATA_ROW, 1, rowCount, width).getDisplayValues();
    const speedRange = sheet.getRange(OEE_FIRST_DATA_ROW, layout.theoreticalImpulse, rowCount, 1);
    const speeds = speedRange.getValues();
    const cavities = sheet.getRange(OEE_FIRST_DATA_ROW, layout.cavityQty, rowCount, 1).getValues();
    const info = { sheet: sheet.getName(), rows: 0, matched: 0, changed: 0, unmatched: 0, samples: [], unmatchedParts: {} };
    let changed = false;
    for (let i = 0; i < rowCount; i++) {
      const row = { productName: String(ids[i][layout.productName - 1] || "").trim(), partNo: String(ids[i][layout.partNo - 1] || "").trim(), step: layout.hasStep ? String(ids[i][layout.step - 1] || "").trim() : "-" };
      if (!row.productName || !row.partNo) continue;
      info.rows++;
      const rate = capacityRateFor_(index, machine.name, row);
      if (!rate) {
        info.unmatched++;
        const k = row.partNo + (row.step && row.step !== "-" ? " " + row.step : "");
        info.unmatchedParts[k] = (info.unmatchedParts[k] || 0) + 1;
        continue;
      }
      info.matched++;
      const cavity = Number(cavities[i][0]) > 0 ? Number(cavities[i][0]) : 1;
      const next = Math.round(rate / cavity * Math.pow(10, OEE_SPEED_DIGITS_)) / Math.pow(10, OEE_SPEED_DIGITS_);
      const current = Number(speeds[i][0]) || 0;
      if (Math.abs(current * cavity - rate) <= rate * 0.0005) continue;
      info.changed++;
      if (info.samples.length < sampleLimit) info.samples.push({ row: OEE_FIRST_DATA_ROW + i, part: row.partNo, step: row.step, cavity: cavity, speedWas: current, speedNow: next, rateWas: Math.round(current * cavity * 1000) / 1000, rateNow: rate });
      speeds[i][0] = next;
      changed = true;
    }
    if (apply && changed) speedRange.setNumberFormat("0.####").setValues(speeds);
    ["rows", "matched", "changed", "unmatched"].forEach(function(k) { result[k] += info[k]; });
    result.sheets.push(info);
  });
  return result;
}
