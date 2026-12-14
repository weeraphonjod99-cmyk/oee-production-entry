// New Production Capacity form, built as a SEPARATE Google Sheet file.
//
// Run buildCapacityMasterFile() once from the Apps Script editor. It reads the current
// "Production Capacity" workbook (read-only, through getPublicProductionCapacityData) and creates
// a new file with one flat table instead of 46 machine tabs with merged headers:
//   ตารางกำลังผลิต / Capacity   – one row per machine + Part No. + Step; you type the output per
//                                 10 min and the target %, every speed and target is a formula
//   เครื่องจักร / Machines       – one row per machine with counts of rows, missing speeds and checks
//   ตรวจสอบ / Check              – only the rows whose status is not OK, plus the parser's warnings
//   วิธีใช้ / How to use         – how the form works
// The original workbook is never written to and the dashboard keeps reading it, so the targets in
// use do not change. Column "เป้า 8 ชม. ที่ใช้อยู่ / Current 8 h target" is a snapshot of today's target
// for each row, so the new formulas can be compared with it before anything is switched over.

const CAPACITY_MASTER_PROP_ = "CAPACITY_MASTER_FILE_ID";
const CAPACITY_MASTER_NAME_ = "JRTL-PS · ตารางกำลังผลิต (แบบใหม่) / Production Capacity (new form)";
const CAPACITY_MASTER_HEADERS_ = [
  "ลำดับ\nNo.", "กลุ่มเครื่อง\nGroup", "เครื่อง\nMachine", "ชื่องาน\nPart name", "Part No.", "Step\n(n/m)",
  "ชิ้น / 10 นาที @100%\nOutput per 10 min", "ประสิทธิภาพเป้า\nTarget efficiency",
  "CT 100%\nวินาที/ชิ้น · sec/pc", "ความเร็ว 100%\nชิ้น/นาที · pcs/min", "ความเร็วเป้า\nชิ้น/นาที · pcs/min",
  "เป้า / ชม.\nTarget per hour", "เป้า 8 ชม.\nTarget 8 h", "เป้า 10.5 ชม.\nTarget 10.5 h", "เป้า 12.5 ชม.\nTarget 12.5 h",
  "เป้า 8 ชม. ที่ใช้อยู่\nCurrent 8 h target", "ต่าง\nDifference", "สถานะ\nStatus", "ที่มา (แท็บ · แถว)\nSource (tab · row)", "หมายเหตุ\nNote",
];

// Plain rows for the Capacity tab, built from getPublicProductionCapacityData()'s result.
// Output per 10 min and the target efficiency are chosen so the new 8 h formula equals today's target.
function capacityMasterRows_(capacity) {
  const rows = [];
  (capacity.machines || []).forEach(function (m) {
    (m.records || []).forEach(function (r) {
      const s85 = Number(r.kpi85PerMinute) > 0 ? Number(r.kpi85PerMinute) : 0;
      const s100 = Number(r.kpi100PerMinute) > 0 ? Number(r.kpi100PerMinute) : 0;
      const per10 = s100 ? s100 * 10 : s85 ? (s85 / 0.85) * 10 : "";
      const eff = s100 && s85 ? Math.round((s85 / s100) * 10000) / 10000 : 0.85;
      const current = s85 ? Math.round(s85 * 480 * 100) / 100 : "";
      rows.push([
        rows.length + 1,
        String(r.group || m.group || "").trim(),
        String(m.machineName || m.sheetName || r.machineName || "").trim(),
        String(r.productName || "").trim(),
        String(r.partNo || "").trim(),
        String(r.step || "").trim(),
        per10 === "" ? "" : Math.round(per10 * 10000) / 10000,
        eff,
        current,
        String(r.sheetName || m.sheetName || "").trim() + " · " + (r.rowNumber || ""),
      ]);
    });
  });
  return rows;
}

// R1C1 formulas for one Capacity row (columns I–O, Q, R). Row-relative, so one set fits every row.
function capacityMasterFormulasR1C1_() {
  return {
    ct: '=IF(RC7>0,600/RC7,"")',
    speed100: '=IF(RC7>0,RC7/10,"")',
    speedTarget: '=IF(RC7>0,RC10*RC8,"")',
    perHour: '=IF(RC7>0,RC11*60,"")',
    t8: '=IF(RC7>0,RC11*480,"")',
    t105: '=IF(RC7>0,RC11*630,"")',
    t125: '=IF(RC7>0,RC11*750,"")',
    diff: '=IF(AND(ISNUMBER(RC13),ISNUMBER(RC16)),RC13-RC16,"")',
    status: '=IF(RC5="","",IF(NOT(RC7>0),"❌ ไม่มีความเร็ว / No speed",' +
      'IF(AND(RC6<>"",NOT(REGEXMATCH(TO_TEXT(RC6),"^\\d+(/\\d+)?$"))),"⚠ Step ไม่ใช่ n/m / Step not n/m",' +
      'IF(COUNTIFS(C3,RC3,C5,RC5,C6,RC6)>1,"⚠ ซ้ำ / Duplicate",' +
      'IF(AND(ISNUMBER(RC17),ABS(RC17)>MAX(1,RC16*0.01)),"⚠ ต่างจากเป้าเดิม / Differs from current","✅ OK")))))',
  };
}

function buildCapacityMasterFile() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty(CAPACITY_MASTER_PROP_);
  if (existingId) {
    let alive = false;
    try { alive = !DriveApp.getFileById(existingId).isTrashed(); } catch (ignore) {}
    if (alive) {
      const url = "https://docs.google.com/spreadsheets/d/" + existingId + "/edit";
      Logger.log("มีไฟล์แบบใหม่อยู่แล้ว ไม่สร้างทับ / The new file already exists and is not overwritten: " + url);
      return url;
    }
  }

  const capacity = getPublicProductionCapacityData({ force: "1" });
  const rows = capacityMasterRows_(capacity);
  const book = SpreadsheetApp.create(CAPACITY_MASTER_NAME_);
  book.setSpreadsheetTimeZone("Asia/Bangkok");
  const sheet = book.getSheets()[0];
  sheet.setName("ตารางกำลังผลิต / Capacity");
  const cols = CAPACITY_MASTER_HEADERS_.length, n = rows.length, last = n + 1;
  if (sheet.getMaxColumns() < cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());
  if (sheet.getMaxRows() < last + 200) sheet.insertRowsAfter(sheet.getMaxRows(), last + 200 - sheet.getMaxRows());

  sheet.getRange(1, 1, 1, cols).setValues([CAPACITY_MASTER_HEADERS_])
    .setFontWeight("bold").setFontColor("#ffffff").setBackground("#0f2a44")
    .setWrap(true).setVerticalAlignment("middle").setHorizontalAlignment("center");
  sheet.setRowHeight(1, 48);

  // Text columns stay text, so "2/5" is not turned into a date and Part No. keeps leading zeros.
  sheet.getRange(2, 2, last + 199, 5).setNumberFormat("@");
  sheet.getRange(2, 19, last + 199, 2).setNumberFormat("@");
  if (n) {
    sheet.getRange(2, 1, n, 8).setValues(rows.map(function (r) { return r.slice(0, 8); }));
    sheet.getRange(2, 16, n, 1).setValues(rows.map(function (r) { return [r[8]]; }));
    sheet.getRange(2, 19, n, 1).setValues(rows.map(function (r) { return [r[9]]; }));
    const f = capacityMasterFormulasR1C1_();
    const block = rows.map(function () { return [f.ct, f.speed100, f.speedTarget, f.perHour, f.t8, f.t105, f.t125]; });
    sheet.getRange(2, 9, n, 7).setFormulasR1C1(block);
    sheet.getRange(2, 17, n, 2).setFormulasR1C1(rows.map(function () { return [f.diff, f.status]; }));
  }

  // Number formats and colours: yellow = you type here, blue-grey = formula.
  const body = Math.max(n, 1);
  sheet.getRange(2, 7, body, 1).setNumberFormat("0.##").setBackground("#fff8db");
  sheet.getRange(2, 8, body, 1).setNumberFormat("0%").setBackground("#fff8db");
  sheet.getRange(2, 2, body, 5).setBackground("#fff8db");
  sheet.getRange(2, 9, body, 1).setNumberFormat("0.0");
  sheet.getRange(2, 10, body, 2).setNumberFormat("0.00");
  sheet.getRange(2, 12, body, 6).setNumberFormat("#,##0");
  sheet.getRange(2, 9, body, 7).setBackground("#eef4fa");
  sheet.getRange(2, 16, body, 2).setBackground("#f4f4f4").setFontColor("#5d758c");
  sheet.getRange(2, 13, body, 1).setFontWeight("bold");

  // Checks while typing.
  const dv = SpreadsheetApp.newDataValidation;
  sheet.getRange(2, 7, last + 199, 1).setDataValidation(dv().requireNumberGreaterThan(0).setAllowInvalid(false)
    .setHelpText("ชิ้นที่ผลิตได้ใน 10 นาทีที่ 100% / Pieces made in 10 minutes at 100%").build());
  sheet.getRange(2, 8, last + 199, 1).setDataValidation(dv().requireNumberBetween(0.5, 1).setAllowInvalid(false)
    .setHelpText("ปกติ 85% / Usually 85%").build());
  sheet.getRange(2, 6, last + 199, 1).setDataValidation(dv().requireFormulaSatisfied('=OR(F2="",REGEXMATCH(TO_TEXT(F2),"^\\d+(/\\d+)?$"))')
    .setAllowInvalid(true).setHelpText("รูปแบบ n/m เช่น 2/5 · หนึ่งแถวต่อหนึ่ง Step / Form n/m such as 2/5 · one row per step").build());

  const status = sheet.getRange(2, 18, last + 199, 1);
  sheet.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("❌").setBackground("#fde2e2").setFontColor("#a11d1d").setRanges([status]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("⚠").setBackground("#fff1d6").setFontColor("#8a5300").setRanges([status]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("✅").setFontColor("#0a7a1c").setRanges([status]).build(),
  ]);

  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(5);
  [54, 90, 150, 200, 130, 70, 120, 110, 90, 100, 100, 90, 95, 95, 95, 110, 80, 210, 170, 200]
    .forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
  sheet.getRange(1, 1, last, cols).createFilter();
  sheet.getRange(1, 9, last, 9).protect().setDescription("สูตร / Formulas").setWarningOnly(true);
  sheet.getRange(1, 16, last, 1).protect().setDescription("เป้าที่ใช้อยู่ / Current target snapshot").setWarningOnly(true);

  // Machines tab.
  const machines = book.insertSheet("เครื่องจักร / Machines");
  const mHead = ["กลุ่มเครื่อง\nGroup", "เครื่อง\nMachine", "รายการ\nRows", "Part No.", "ไม่มีความเร็ว\nNo speed", "ต้องตรวจ\nTo check", "เป้า 8 ชม. เฉลี่ย\nAverage 8 h target"];
  machines.getRange(1, 1, 1, mHead.length).setValues([mHead]).setFontWeight("bold").setFontColor("#ffffff").setBackground("#0f2a44").setWrap(true).setHorizontalAlignment("center");
  const list = (capacity.machines || []).map(function (m) { return [String(m.group || "").trim(), String(m.machineName || m.sheetName || "").trim()]; });
  machines.getRange(2, 1, Math.max(list.length, 1), 2).setNumberFormat("@");
  if (list.length) {
    machines.getRange(2, 1, list.length, 2).setValues(list);
    const C = "'ตารางกำลังผลิต / Capacity'!";
    machines.getRange(2, 3, list.length, 5).setFormulasR1C1(list.map(function () {
      return [
        "=COUNTIF(" + C + "C3,RC2)",
        "=IFERROR(COUNTUNIQUE(FILTER(" + C + "C5," + C + "C3=RC2)),0)",
        "=COUNTIFS(" + C + "C3,RC2," + C + "C18,\"❌*\")",
        "=COUNTIFS(" + C + "C3,RC2," + C + "C18,\"⚠*\")",
        "=IFERROR(AVERAGEIFS(" + C + "C13," + C + "C3,RC2),\"\")",
      ];
    }));
    machines.getRange(2, 7, list.length, 1).setNumberFormat("#,##0");
  }
  machines.setFrozenRows(1);
  [110, 190, 80, 80, 100, 90, 130].forEach(function (w, i) { machines.setColumnWidth(i + 1, w); });
  sheet.getRange(2, 3, last + 199, 1).setDataValidation(dv().requireValueInRange(machines.getRange("B2:B"), true).setAllowInvalid(false)
    .setHelpText("เลือกเครื่องจากแท็บ เครื่องจักร / Machines").build());

  // Check tab: live list of rows that are not OK, then the parser's warnings about the original file.
  const check = book.insertSheet("ตรวจสอบ / Check");
  check.getRange("A1").setValue("แถวที่ต้องตรวจ (อัปเดตเอง) / Rows to check (updates by itself)").setFontWeight("bold").setFontSize(12);
  check.getRange(2, 1, 1, 9).setValues([[CAPACITY_MASTER_HEADERS_[0], CAPACITY_MASTER_HEADERS_[1], CAPACITY_MASTER_HEADERS_[2], CAPACITY_MASTER_HEADERS_[3],
    CAPACITY_MASTER_HEADERS_[4], CAPACITY_MASTER_HEADERS_[5], CAPACITY_MASTER_HEADERS_[6], CAPACITY_MASTER_HEADERS_[17], CAPACITY_MASTER_HEADERS_[18]]])
    .setFontWeight("bold").setFontColor("#ffffff").setBackground("#0f2a44").setWrap(true);
  check.setFrozenRows(2);
  check.getRange("A3").setFormula("=IFERROR(FILTER({'ตารางกำลังผลิต / Capacity'!A2:F,'ตารางกำลังผลิต / Capacity'!G2:G,'ตารางกำลังผลิต / Capacity'!R2:S}," +
    "'ตารางกำลังผลิต / Capacity'!E2:E<>\"\",LEFT('ตารางกำลังผลิต / Capacity'!R2:R,1)<>\"✅\"),\"ไม่มีแถวที่ต้องตรวจ / Nothing to check\")");
  const warn = (capacity.warnings || []).map(function (w) { return [w]; });
  const wRow = Math.max(n, 1) + 8;
  check.getRange(wRow, 1).setValue("คำเตือนจากไฟล์เดิม ณ วันที่สร้าง / Warnings from the original file when this was built").setFontWeight("bold");
  if (warn.length) check.getRange(wRow + 1, 1, warn.length, 1).setValues(warn);
  [54, 90, 150, 200, 130, 70, 110, 210, 170].forEach(function (w, i) { check.setColumnWidth(i + 1, w); });

  // How-to tab.
  const help = book.insertSheet("วิธีใช้ / How to use");
  help.getRange(1, 1, 9, 1).setValues([
    ["วิธีใช้ตารางกำลังผลิตแบบใหม่ / How to use the new capacity form"],
    ["1. หนึ่งแถว = เครื่อง + Part No. + Step หนึ่งชุด ห้ามรวมหลาย Step ในแถวเดียว / One row = one machine + Part No. + step; never several steps in one row"],
    ["2. ช่องสีเหลืองคือช่องที่กรอก: เครื่อง, ชื่องาน, Part No., Step (n/m), ชิ้น/10 นาที, ประสิทธิภาพเป้า / Yellow cells are typed: machine, part name, Part No., step, output per 10 min, target efficiency"],
    ["3. ช่องสีฟ้าเป็นสูตร คำนวณ CT ความเร็ว และเป้า 8 / 10.5 / 12.5 ชม. เอง ไม่ต้องแก้ / Blue cells are formulas for CT, speed and 8 / 10.5 / 12.5 h targets; do not edit them"],
    ["4. คอลัมน์ สถานะ บอกปัญหา: ❌ ไม่มีความเร็ว, ⚠ Step ผิดรูป, ⚠ ซ้ำ, ⚠ ต่างจากเป้าเดิม / The Status column flags problems: no speed, bad step, duplicate, differs from the current target"],
    ["5. เพิ่มงานใหม่: เพิ่มแถวต่อท้าย แล้วคัดลอกสูตรจากแถวบน (คอลัมน์ I–O, Q–R) / New job: add a row at the end and copy the formulas from the row above (columns I–O, Q–R)"],
    ["6. เพิ่มเครื่องใหม่: เพิ่มที่แท็บ เครื่องจักร ก่อน / New machine: add it on the Machines tab first"],
    ["7. ไฟล์นี้ยังไม่ถูกใช้คิดเป้า ระบบ OEE ยังอ่านไฟล์ Production Capacity เดิม จนกว่าจะสั่งสลับ / This file does not drive targets yet; the OEE system keeps reading the original Production Capacity file until it is switched over"],
    ["ไฟล์ต้นฉบับ / Original file: https://docs.google.com/spreadsheets/d/" + PUBLIC_CAPACITY_SHEET_ID_ + "/edit"],
  ]).setWrap(true);
  help.getRange("A1").setFontWeight("bold").setFontSize(14);
  help.setColumnWidth(1, 900);

  book.setActiveSheet(sheet);
  props.setProperty(CAPACITY_MASTER_PROP_, book.getId());
  const url = book.getUrl();
  Logger.log("สร้างไฟล์แบบใหม่แล้ว " + n + " แถว / Built the new file with " + n + " rows: " + url);
  return url;
}

function capacityMasterFileUrl() {
  const id = PropertiesService.getScriptProperties().getProperty(CAPACITY_MASTER_PROP_);
  const url = id ? "https://docs.google.com/spreadsheets/d/" + id + "/edit" : "ยังไม่ได้สร้าง / Not built yet";
  Logger.log(url);
  return url;
}
