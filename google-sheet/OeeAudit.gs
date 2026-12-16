// Read-only check of the OEE calculation on every machine sheet (?action=auditOeeCalc).
// It changes nothing: it compares each row's formulas with the expected ones, recomputes
// A, P, Q and OEE from the row's own inputs, and lists rows whose inputs look wrong.
function auditOeeCalculations_(params) {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const sampleLimit = Math.max(1, Math.min(Number((params && params.samples) || 8), 50));
  const from = String((params && params.from) || "");
  const result = { sheets: [], totals: { rows: 0, runOverPpt: 0, formulaRows: 0, valueRows: 0, noSpeed: 0, perfOver: 0, perfLow: 0, noRun: 0, capped: 0, shiftOver: 0 }, checkedAt: new Date().toISOString() };
  const r4 = function(v) { return Math.round(Number(v || 0) * 10000) / 10000; };

  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    const layout = getOeeLayout(sheet);
    const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    // The six computed columns are written side by side from theoreticalEffectiveTime (see writeOeeRow).
    const eff = layout.theoreticalEffectiveTime;
    const width = Math.max(eff + 5, layout.cavityQty, layout.theoreticalImpulse, layout.testQty);
    const values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, rowCount, width).getValues();
    const formulaStart = layout.normalMinutes;
    const formulas = sheet.getRange(OEE_FIRST_DATA_ROW, formulaStart, rowCount, width - formulaStart + 1).getFormulas();
    const at = function(row, column) { return row[column - 1]; };
    const fAt = function(index, column) { return formulas[index][column - formulaStart] || ""; };
    const info = { sheet: sheet.getName(), machine: machine.name, columns: { run: columnToLetter(layout.normalSlot), ppt: columnToLetter(eff + 1), oee: columnToLetter(eff + 5) }, rows: 0, runOverPpt: 0, formulaRows: 0, valueRows: 0, noSpeed: 0, perfOver: 0, perfLow: 0, noRun: 0, capped: 0, shiftOver: 0, sum: { run: 0, ppt: 0, good: 0, ng: 0, ideal: 0, goodIdeal: 0, runP: 0, pptP: 0 }, samples: {} };
    const sample = function(kind, item) { (info.samples[kind] = info.samples[kind] || []); if (info.samples[kind].length < sampleLimit) info.samples[kind].push(item); };
    const shifts = {};
    // Same grouping as the sheet's SUMIFS: identical date cell and shift cell.
    const rawKey = function(row) { const d = at(row, layout.date); return (d instanceof Date ? d.getTime() : String(d)) + "|" + String(at(row, layout.shift)); };
    const posMinute = function(row, column) { const v = Number(at(row, column)); return isFinite(v) && v > 0 ? v : 0; };
    values.forEach(function(row) {
      const k = rawKey(row), g = shifts[k] || (shifts[k] = { raw: 0, stop: 0, rows: [] });
      for (let c = 0; c < 8; c++) g.raw += posMinute(row, layout.normalSlot + c);
      g.stop += posMinute(row, layout.downtimeStart + 7);
    });

    for (let index = 0; index < rowCount; index++) {
      const row = values[index];
      const sheetRow = OEE_FIRST_DATA_ROW + index;
      const productName = String(at(row, layout.productName) || "").trim();
      const partNo = String(at(row, layout.partNo) || "").trim();
      const date = formatLegacyDate(at(row, layout.date));
      if (!productName || !partNo || !date) continue;
      if (from && date < from) continue;
      info.rows++;

      // 1. formulas
      const expected = [];
      buildOeeMinuteOutputFormulas(sheetRow, layout).forEach(function(f, i) { expected.push([layout.normalMinutes + i, f]); });
      expected.push([layout.totalQty, buildTotalQuantityFormula(sheetRow, layout)]);
      buildOeeComputedFormulas(sheetRow, layout).forEach(function(f, i) { expected.push([layout.theoreticalEffectiveTime + i, f]); });
      const wrong = expected.filter(function(pair) { return fAt(index, pair[0]) !== pair[1]; });
      if (wrong.length) {
        info.formulaRows++;
        sample("formula", { row: sheetRow, date: date, column: columnToLetter(wrong[0][0]), found: fAt(index, wrong[0][0]) || String(at(row, wrong[0][0])), expected: wrong[0][1], count: wrong.length });
      }

      // 2. recompute from the row's inputs
      const minute = function(column) { const v = Number(at(row, column)); return isFinite(v) && v > 0 ? v : 0; };
      const run = minute(layout.normalSlot);
      let down = 0;
      for (let c = 0; c < 7; c++) down += minute(layout.downtimeStart + c);
      const plannedStop = minute(layout.downtimeStart + 7);
      const group = shifts[rawKey(row)];
      const cap = Math.max(KPI_SHIFT_PLAN_MINUTES - group.stop, 0);
      const ppt = group.raw > 0 ? (run + down) * Math.min(1, cap / group.raw) : 0;
      if (group.raw > cap) info.capped++;
      group.rows.push(sheetRow); group.cap = cap;
      if (run > ppt + 0.5) { info.runOverPpt++; sample("runOverPpt", { row: sheetRow, date: date, run: run, ppt: ppt, plannedStop: plannedStop }); }
      const good = Number(at(row, layout.goodQty)) || 0;
      const ng = Number(at(row, layout.ngQty)) || 0;
      const test = Number(at(row, layout.testQty)) || 0;
      const total = good + ng + test;
      const speed = Number(at(row, layout.theoreticalImpulse)) || 0;
      const cavity = Number(at(row, layout.cavityQty)) || 0;
      const rate = speed * cavity;
      const A = ppt > 0 ? Math.min(1, run / ppt) : 0;
      const P = rate > 0 && run > 0 ? total / rate / run : 0;
      const Q = good + ng > 0 ? good / (good + ng) : 0;
      const oee = A * P * Q;
      const brief = { row: sheetRow, date: date, shift: String(at(row, layout.shift) || ""), part: partNo, step: layout.hasStep ? String(at(row, layout.step) || "") : "-", speed: speed, cavity: cavity, run: run, ppt: ppt, good: good, ng: ng, test: test };

      const sheetP = Number(at(row, eff + 2)) || 0;
      const sheetQ = Number(at(row, eff + 3)) || 0;
      const sheetA = Number(at(row, eff + 4)) || 0;
      const sheetOee = Number(at(row, eff + 5)) || 0;
      if (Math.abs(sheetOee - oee) > 0.0005 || Math.abs(sheetA - A) > 0.0005 || Math.abs(sheetP - P) > 0.0005 || Math.abs(sheetQ - Q) > 0.0005) {
        info.valueRows++;
        sample("value", Object.assign({ sheet: { A: r4(sheetA), P: r4(sheetP), Q: r4(sheetQ), OEE: r4(sheetOee) }, expected: { A: r4(A), P: r4(P), Q: r4(Q), OEE: r4(oee) } }, brief));
      }

      // 3. inputs that make the result unreliable
      if (total > 0 && run <= 0) { info.noRun++; sample("noRun", brief); }
      if (total > 0 && run > 0 && rate <= 0) { info.noSpeed++; sample("noSpeed", brief); }
      if (rate > 0 && run >= 30 && P > 1.05) { info.perfOver++; sample("perfOver", Object.assign({ P: r4(P) }, brief)); }
      if (rate > 0 && run >= 30 && total > 0 && P < 0.2) { info.perfLow++; sample("perfLow", Object.assign({ P: r4(P) }, brief)); }

      const pptEff = Math.max(ppt, run);
      info.sum.run += run; info.sum.ppt += pptEff; info.sum.good += good; info.sum.ng += ng;
      if (rate > 0) { info.sum.ideal += total / rate; info.sum.goodIdeal += good / rate; info.sum.runP += run; info.sum.pptP += pptEff; }
    }

    Object.keys(shifts).forEach(function(key) {
      const s = shifts[key];
      // Shifts with more than one row whose entered time passed 630 − ΣX (scaled down together).
      if (s.rows.length > 1 && s.raw > s.cap + 0.5) { info.shiftOver++; sample("shiftOver", { rows: s.rows, entered: Math.round(s.raw), cap: s.cap }); }
    });
    const sum = info.sum;
    info.kpi = {
      A: sum.ppt > 0 ? r4(sum.run / sum.ppt) : null,
      P: sum.runP > 0 ? r4(sum.ideal / sum.runP) : null,
      Q: sum.good + sum.ng > 0 ? r4(sum.good / (sum.good + sum.ng)) : null,
      OEE: sum.pptP > 0 ? r4(sum.goodIdeal / sum.pptP) : null,
    };
    delete info.sum;
    ["rows", "runOverPpt", "formulaRows", "valueRows", "noSpeed", "perfOver", "perfLow", "noRun", "capped", "shiftOver"].forEach(function(k) { result.totals[k] += info[k]; });
    result.sheets.push(info);
  });
  return result;
}
