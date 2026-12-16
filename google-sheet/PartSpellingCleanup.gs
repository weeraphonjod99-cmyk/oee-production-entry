// Part No. / product name / Tooling No. spelling cleanup.
// The correct spelling is the one used most often in the machine sheets' history:
//  - spellings that differ only in case, spaces or punctuation (Q.24TS.020 / Q24.TS.020, Bru53717 / BRU53717)
//    become the spelling used most often across all machines;
//  - on one machine, a rarely used Part No. that is the start of the only other Part No. run with the same
//    Tooling No. (TM-860 with Q24.TS.020, where TM-860A-1 is the usual part) becomes that Part No.
//  - a Part No. that the Production Capacity master does not list for that machine becomes the master's Part No.
//    when exactly one master Part No. of the machine starts with it (TM-860 -> TM-860A-1) or differs from it by
//    one missing character (0135-080005 -> 0135-0800005), so the record gets its target. A product name that is just the
//    old Part No. becomes the machine's usual name for the new part (else the master's name).
// GET ?action=cleanupPartSpellings lists what would change; &apply=1 writes it to the machine sheets,
// production_logs, time_sheet_entries, the shift block sheet and tooling_shots.
// New submissions are corrected the same way by canonicalizeSubmissionParts_ (called from appendLog).

const PART_PREFIX_FIX_MAX_ROWS_ = 3;

function partSpellingKey_(value) {
  return String(value == null ? "" : value).toUpperCase().replace(/[^0-9A-Z฀-๿]/g, "");
}

function partSpellingTally_(map, key, spelling, n) {
  if (!key || !spelling) return;
  const bucket = map[key] || (map[key] = {});
  bucket[spelling] = (bucket[spelling] || 0) + (n || 1);
}

function partSpellingBest_(bucket) {
  let best = "", count = -1;
  Object.keys(bucket || {}).forEach(function(spelling) { if (bucket[spelling] > count) { best = spelling; count = bucket[spelling]; } });
  return best;
}

// machines: [{ id, rows: [{ partNo, productName, toolingNo }] }]
// Returns { [machineId]: { part: {old: new}, tool: {old: new}, name: {"<new part>\u0001<old name>": new name} } }
function planPartSpellingFixes_(machines) {
  const tools = {}, parts = {}, names = {};
  const clean = function(v) { return String(v == null ? "" : v).trim(); };
  machines.forEach(function(m) {
    m.rows.forEach(function(r) {
      partSpellingTally_(tools, partSpellingKey_(r.toolingNo), clean(r.toolingNo));
      partSpellingTally_(parts, partSpellingKey_(r.partNo), clean(r.partNo));
    });
  });
  const canonTool = function(v) { const k = partSpellingKey_(v); return k && tools[k] ? partSpellingBest_(tools[k]) : clean(v); };
  const canonPart = function(v) { const k = partSpellingKey_(v); return k && parts[k] ? partSpellingBest_(parts[k]) : clean(v); };

  const plans = {};
  machines.forEach(function(m) {
    // Rows per (Tooling No., Part No.) on this machine, after spelling-only fixes.
    const byTool = {}, partTools = {};
    m.rows.forEach(function(r) {
      const part = canonPart(r.partNo), tool = canonTool(r.toolingNo);
      if (!part) return;
      (partTools[part] = partTools[part] || {})[tool] = true;
      if (!tool) return;
      const t = byTool[tool] || (byTool[tool] = {});
      t[part] = (t[part] || 0) + 1;
    });
    const prefix = {};
    Object.keys(byTool).forEach(function(tool) {
      const counts = byTool[tool];
      Object.keys(counts).forEach(function(a) {
        const ka = partSpellingKey_(a);
        if (!ka || counts[a] > PART_PREFIX_FIX_MAX_ROWS_ || Object.keys(partTools[a]).length !== 1) return;
        const longer = Object.keys(counts).filter(function(b) {
          const kb = partSpellingKey_(b);
          return kb !== ka && kb.indexOf(ka) === 0 && counts[b] > counts[a];
        });
        if (longer.length === 1) prefix[a] = longer[0];
      });
    });
    const finalPart = function(v) { const p = prefix[canonPart(v)] || canonPart(v); return capacityPartFor_(m.capacity, p) || p; };
    m.rows.forEach(function(r) {
      const part = finalPart(r.partNo);
      if (part) partSpellingTally_(names, partSpellingKey_(part) + "\u0001" + partSpellingKey_(r.productName), clean(r.productName));
    });
    m.finalPart = finalPart;
  });

  machines.forEach(function(m) {
    const plan = { part: {}, tool: {}, name: {} };
    m.rows.forEach(function(r) {
      const oldPart = clean(r.partNo), newPart = m.finalPart(r.partNo);
      if (oldPart && newPart !== String(r.partNo == null ? "" : r.partNo)) plan.part[String(r.partNo)] = newPart;
      const oldTool = String(r.toolingNo == null ? "" : r.toolingNo), newTool = canonTool(r.toolingNo);
      if (clean(oldTool) && newTool !== oldTool) plan.tool[oldTool] = newTool;
      const oldName = String(r.productName == null ? "" : r.productName);
      const bucket = names[partSpellingKey_(newPart) + "\u0001" + partSpellingKey_(oldName)];
      let newName = bucket ? partSpellingBest_(bucket) : clean(oldName);
      if (newPart && newPart !== oldPart && partSpellingKey_(oldName) === partSpellingKey_(oldPart)) {
        newName = usualPartName_(names, newPart, m.capacity) || newName;
      }
      if (newPart && clean(oldName) && newName !== oldName) plan.name[newPart + "\u0001" + oldName] = newName;
    });
    delete m.finalPart;
    if (Object.keys(plan.part).length || Object.keys(plan.tool).length || Object.keys(plan.name).length) plans[m.id] = plan;
  });
  return plans;
}

// Machine names compared without spaces and punctuation: the master writes "13#-110T" and "SW7 LC /NLC BOX".
function capacityMachineKey_(name) {
  return String(name == null ? "" : name).toLowerCase().replace(/[^0-9a-z#\u0e00-\u0e7f]/g, "");
}

// Production Capacity master Part Nos. per machine: { "<machine key>": [{ partNo, productName }] }.
function capacityPartsByMachine_() {
  try {
    const out = {};
    (getPublicProductionCapacityData({}).machines || []).forEach(function(m) {
      const list = out[capacityMachineKey_(m.machineName)] || (out[capacityMachineKey_(m.machineName)] = []);
      (m.records || []).forEach(function(r) {
        const part = String(r.partNo == null ? "" : r.partNo).trim();
        if (part) list.push({ partNo: part, productName: String(r.productName == null ? "" : r.productName).trim() });
      });
    });
    return out;
  } catch (e) {
    console.warn("capacityPartsByMachine_: " + (e && e.message));
    return {};
  }
}

// One character missing or extra (0135-080005 / 0135-0800005). A changed character is a different part or
// revision (SB-092B-1-1 / SB-092B-1-2, 5038788-AB / 5038788-AC), so it never matches.
function partEditDistanceIsOne_(a, b) {
  if (Math.abs(a.length - b.length) !== 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) === 1;
}

// The master's Part No. for a record's Part No. that the master does not list for this machine; "" when none
// or more than one master Part No. fits.
function capacityPartFor_(capacity, partNo) {
  const key = partSpellingKey_(partNo);
  if (!key || !capacity || !capacity.length) return "";
  const byKey = {};
  capacity.forEach(function(c) { const k = partSpellingKey_(c.partNo); if (k && !byKey[k]) byKey[k] = c.partNo; });
  if (byKey[key]) return "";
  const keys = Object.keys(byKey);
  const prefix = key.length >= 4 ? keys.filter(function(k) { return k.indexOf(key) === 0; }) : [];
  if (prefix.length === 1) return byKey[prefix[0]];
  if (prefix.length > 1) return "";
  const near = key.length >= 6 ? keys.filter(function(k) { return k.length >= 6 && partEditDistanceIsOne_(key, k); }) : [];
  return near.length === 1 ? byKey[near[0]] : "";
}

// Most-used product name for a Part No. in this machine's history, else the capacity master's name.
function usualPartName_(names, part, capacity) {
  const pk = partSpellingKey_(part);
  let best = "", count = 0;
  Object.keys(names || {}).forEach(function(k) {
    const parts = k.split("\u0001");
    if (parts[0] !== pk || !parts[1] || parts[1] === pk) return;
    Object.keys(names[k]).forEach(function(n) { if (names[k][n] > count) { best = n; count = names[k][n]; } });
  });
  if (best) return best;
  const hit = (capacity || []).filter(function(c) { return partSpellingKey_(c.partNo) === pk && c.productName; })[0];
  return hit ? hit.productName : "";
}

// Applies one machine's plan to a row object; returns the fields that change.
function applyPartSpellingPlan_(plan, row) {
  const out = {};
  if (!plan) return out;
  const part = String(row.partNo == null ? "" : row.partNo);
  const newPart = Object.prototype.hasOwnProperty.call(plan.part, part) ? plan.part[part] : part;
  if (newPart !== part) out.partNo = newPart;
  if (row.toolingNo !== undefined) {
    const tool = String(row.toolingNo == null ? "" : row.toolingNo);
    if (Object.prototype.hasOwnProperty.call(plan.tool, tool) && plan.tool[tool] !== tool) out.toolingNo = plan.tool[tool];
  }
  if (row.productName !== undefined) {
    const name = String(row.productName == null ? "" : row.productName), key = newPart.trim() + "\u0001" + name;
    if (Object.prototype.hasOwnProperty.call(plan.name, key) && plan.name[key] !== name) out.productName = plan.name[key];
  }
  return out;
}

function readMachinePartRows_(sheet) {
  const layout = getOeeLayout(sheet);
  const tooling = layout.toolingNo || findOeeToolingNoColumn(sheet) || 0;
  const width = Math.max(layout.date, layout.productName, layout.partNo, layout.hasStep ? layout.step : 0, tooling);
  const last = sheet.getLastRow();
  if (last < OEE_FIRST_DATA_ROW) return { layout: layout, tooling: tooling, rows: [] };
  const values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, last - OEE_FIRST_DATA_ROW + 1, width).getDisplayValues();
  const rows = [];
  values.forEach(function(v, i) {
    if (!isOeeInputDisplayRow(v, layout)) return;
    rows.push({ row: OEE_FIRST_DATA_ROW + i, partNo: v[layout.partNo - 1], productName: v[layout.productName - 1], toolingNo: tooling ? v[tooling - 1] : "" });
  });
  return { layout: layout, tooling: tooling, rows: rows };
}

function cleanupPartSpellings_(params) {
  const apply = String((params && params.apply) || "") === "1";
  const lock = apply ? LockService.getScriptLock() : null;
  if (lock) lock.waitLock(30000);
  try {
    const book = getWorkbook();
    const machines = [];
    book.getSheets().forEach(function(sheet) {
      const machine = findMachineBySheetName(sheet.getName());
      if (!machine || !isVisibleMachineId(machine.id)) return;
      const read = readMachinePartRows_(sheet);
      machines.push({ id: String(machine.id), name: String(machine.name), sheet: sheet, layout: read.layout, tooling: read.tooling, rows: read.rows });
    });
    const capacity = capacityPartsByMachine_();
    const plans = planPartSpellingFixes_(machines.map(function(m) { return { id: m.id, rows: m.rows, capacity: capacity[capacityMachineKey_(m.name)] || [] }; }));
    const changes = [];
    const setText = function(sheet, row, col, value) { if (apply) sheet.getRange(row, col).setNumberFormat("@").setValue(value); };

    machines.forEach(function(m) {
      const plan = plans[m.id];
      if (!plan) return;
      m.rows.forEach(function(r) {
        const fix = applyPartSpellingPlan_(plan, r);
        [["partNo", m.layout.partNo], ["productName", m.layout.productName], ["toolingNo", m.tooling]].forEach(function(f) {
          if (fix[f[0]] === undefined || !f[1]) return;
          changes.push({ sheet: m.sheet.getName(), row: r.row, field: f[0], from: r[f[0]], to: fix[f[0]] });
          setText(m.sheet, r.row, f[1], fix[f[0]]);
        });
      });
    });

    const nameToId = {};
    machines.forEach(function(m) { nameToId[normalizeSheetName(m.name)] = m.id; });
    const other = [
      { name: LOG_SHEET, headers: LOG_HEADERS },
      { name: TIME_INTERVAL_SHEET, headers: TIME_INTERVAL_HEADERS },
      { name: SHIFT_BLOCK_SHEET, headers: SHIFT_BLOCK_HEADERS },
      { name: TOOLING_SHOT_SHEET, headers: TOOLING_SHOT_HEADERS },
    ];
    const otherCounts = {};
    other.forEach(function(o) {
      const sheet = ensureSheet(o.name, o.headers);
      if (sheet.getLastRow() < 2) return;
      const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
      const head = values[0].map(function(h) { return String(h).trim(); });
      const col = function(n) { return head.indexOf(n); };
      const cId = col("machineId"), cName = col("machineName"), fields = ["partNo", "productName", "toolingNo"].filter(function(f) { return col(f) >= 0; });
      let n = 0;
      for (let i = 1; i < values.length; i++) {
        const id = (cId >= 0 && String(values[i][cId]).trim()) || (cName >= 0 && nameToId[normalizeSheetName(values[i][cName])]) || "";
        const plan = plans[id];
        if (!plan) continue;
        const row = {};
        fields.forEach(function(f) { row[f] = values[i][col(f)]; });
        const fix = applyPartSpellingPlan_(plan, row);
        fields.forEach(function(f) {
          if (fix[f] === undefined) return;
          n++;
          setText(sheet, i + 1, col(f) + 1, fix[f]);
        });
      }
      otherCounts[o.name] = n;
    });
    if (apply) SpreadsheetApp.flush();
    const readable = {};
    Object.keys(plans).forEach(function(id) {
      const p = plans[id];
      readable[id] = {
        partNo: p.part, toolingNo: p.tool,
        productName: Object.keys(p.name).reduce(function(o, k) { o[k.replace("\u0001", " | ")] = p.name[k]; return o; }, {}),
      };
    });
    return { applied: apply, machineSheetCells: changes.length, otherSheetCells: otherCounts, plans: readable, changes: changes.slice(0, 500) };
  } finally {
    if (lock) lock.releaseLock();
  }
}

// New submissions: use this machine's usual spelling of the Part No., product name and Tooling No.
// A Part No. never seen on the machine that is the start of the only Part No. run with the same
// Tooling No. becomes that Part No. Never blocks a submission.
function canonicalizeSubmissionParts_(payload) {
  try {
    if (!payload || !String(payload.partNo || "").trim()) return payload;
    const sheet = findOeeMachineSheet(getWorkbook(), String(payload.machineName || ""), String(payload.machineId || ""));
    if (!sheet) return payload;
    const capacity = capacityPartsByMachine_()[capacityMachineKey_(payload.machineName || sheet.getName())] || [];
    return canonicalizeSubmissionPartsFromRows_(payload, readMachinePartRows_(sheet).rows, capacity);
  } catch (e) {
    console.warn("canonicalizeSubmissionParts_: " + (e && e.message));
    return payload;
  }
}

function canonicalizeSubmissionPartsFromRows_(payload, rows, capacity) {
  const out = Object.assign({}, payload);
  const tools = {}, parts = {}, names = {}, toolParts = {};
  rows.forEach(function(r) {
    const p = String(r.partNo || "").trim(), t = String(r.toolingNo || "").trim();
    partSpellingTally_(parts, partSpellingKey_(p), p);
    partSpellingTally_(tools, partSpellingKey_(t), t);
  });
  rows.forEach(function(r) {
    const pk = partSpellingKey_(r.partNo), tk = partSpellingKey_(r.toolingNo);
    if (!pk) return;
    const part = partSpellingBest_(parts[pk]);
    partSpellingTally_(names, pk + "\u0001" + partSpellingKey_(r.productName), String(r.productName || "").trim());
    if (tk) partSpellingTally_(toolParts, tk, part);
  });
  const tk = partSpellingKey_(out.toolingNo);
  if (tk && tools[tk]) out.toolingNo = partSpellingBest_(tools[tk]);
  const pk = partSpellingKey_(out.partNo);
  if (parts[pk]) {
    out.partNo = partSpellingBest_(parts[pk]);
  } else if (pk && tk && toolParts[tk]) {
    const longer = Object.keys(toolParts[tk]).filter(function(p) { const k = partSpellingKey_(p); return k !== pk && k.indexOf(pk) === 0; });
    if (longer.length === 1) out.partNo = longer[0];
  }
  const before = out.partNo, master = capacityPartFor_(capacity, out.partNo);
  if (master) {
    out.partNo = master;
    if (partSpellingKey_(out.productName) === partSpellingKey_(before) || !String(out.productName || "").trim()) {
      out.productName = usualPartName_(names, master, capacity) || out.productName;
    }
  }
  const nk = partSpellingKey_(out.partNo) + "\u0001" + partSpellingKey_(out.productName);
  if (names[nk]) out.productName = partSpellingBest_(names[nk]);
  return out;
}
