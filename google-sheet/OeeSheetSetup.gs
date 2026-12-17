// A machine in the machine list can have no OEE tab in the main workbook yet (for example a new welding
// machine). Its first production entry then failed with "Machine sheet not found". The tab is now made
// from the tab of a similar machine: same Step layout, preferably a name with the same prefix
// (SW…, CNC…). Its data rows are removed and the first data row keeps only its formulas.

function oeeSheetPrefix_(name) {
  const m = normalizeLooseSheetName(name).match(/^[a-z]+/);
  return m ? m[0] : "";
}

function pickOeeTemplateSheet_(book, machineName, hasStep) {
  const known = getMachineMap();
  const prefix = oeeSheetPrefix_(machineName);
  let best = null, bestScore = -1;
  book.getSheets().forEach(function(sheet) {
    if (!known[normalizeSheetName(sheet.getName())] || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    let layout;
    try { layout = getOeeLayout(sheet); } catch (e) { return; }
    if (!layout || !layout.partNo || !layout.date) return;
    const score = (Boolean(layout.hasStep) === Boolean(hasStep) ? 2 : 0) + (prefix && oeeSheetPrefix_(sheet.getName()) === prefix ? 1 : 0);
    if (score > bestScore) { best = sheet; bestScore = score; }
  });
  return best;
}

function createOeeMachineSheet_(book, machineName, machineId) {
  const name = String(machineName || "").trim();
  if (!name) return null;
  const machine = getMachines().filter(function(m) { return m.name === name || (machineId && m.id === machineId); })[0];
  if (!machine) return null; // only machines in the machine list get a tab
  const template = pickOeeTemplateSheet_(book, machine.name, machine.hasStep);
  if (!template) return null;
  const sheet = template.copyTo(book).setName(machine.name);
  book.setActiveSheet(sheet);
  book.moveActiveSheet(template.getIndex() + 1);
  const last = sheet.getLastRow();
  if (last > OEE_FIRST_DATA_ROW) sheet.deleteRows(OEE_FIRST_DATA_ROW + 1, last - OEE_FIRST_DATA_ROW);
  const width = sheet.getLastColumn();
  const first = sheet.getRange(OEE_FIRST_DATA_ROW, 1, 1, width);
  const formulas = first.getFormulas()[0];
  formulas.forEach(function(f, i) { if (!f) sheet.getRange(OEE_FIRST_DATA_ROW, i + 1).clearContent(); });
  // Header rows may name the template machine.
  const oldName = template.getName().trim();
  if (oldName) sheet.getRange(1, 1, OEE_FIRST_DATA_ROW - 1, width).createTextFinder(oldName).matchEntireCell(false).replaceAllWith(machine.name);
  console.log("Created OEE tab " + machine.name + " from " + template.getName());
  return sheet;
}
