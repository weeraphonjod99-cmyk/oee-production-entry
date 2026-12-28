const SPREADSHEET_ID = "1-3RKcRJC_ENe-xCWMIYYHqYYaKj0cyCG8n-MwMWQMXM";
const DATABASE_TITLE = "OEE Production Database";
const LOG_SHEET = "production_logs";
const MACHINE_SHEET = "machines";
const PRODUCT_MASTER_SHEET = "product_master";
const DOWNTIME_CATALOG_SHEET = "downtime_catalog";
const USER_SHEET = "app_users";
const ONLINE_USER_SHEET = "app_online_users";
const EMPLOYEE_STATUS_SHEET = "employee_machine_status";
const ROLE_NOTIFICATION_SHEET = "role_notifications";
const SUBMIT_HISTORY_SHEET = "submit_history";
const TIME_INTERVAL_SHEET = "time_sheet_entries";
const SUBMIT_HISTORY_SHEET_ID = 1754160605;
const ONLINE_USER_ACTIVE_WINDOW_MS = 2 * 60 * 1000;
const EMPLOYEE_STATUS_HEARTBEAT_MAX_AGE_MS = 16 * 60 * 60 * 1000;
const EMPLOYEE_STATUS_CACHE_KEY = "employee_machine_statuses_v2";
const EMPLOYEE_STATUS_CACHE_SECONDS = 3;
const ROLE_NOTIFICATION_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const ROLE_NOTIFICATION_MAX_ROWS = 300;
const HIDDEN_MACHINE_IDS = {
  "1-arc-stack": true,
  "2-arc-stack": true,
  "3-cut-chamber": true,
  "4-gv2": true,
  "5-arc-chute": true,
  "6-arc-chute": true,
  "7-arc-chute": true,
  "8-arc-chute": true,
};
function isVisibleMachineId(machineId) {
  return !HIDDEN_MACHINE_IDS[String(machineId || "").trim()];
}
const REQUIRED_MACHINE_DEFINITIONS = [
  {
    id: "13-110t",
    name: "13# 110T",
    capacityUnits: 0,
    capacityMinutes: 0,
    hasStep: true,
    rowCount: 0,
    afterId: "12-200t",
  },
];
function mergeRequiredMachines_(machines) {
  const next = machines.slice();
  const ids = {};
  next.forEach(function(machine) {
    ids[String(machine.id || "").trim().toLowerCase()] = true;
  });
  REQUIRED_MACHINE_DEFINITIONS.forEach(function(machine) {
    const id = String(machine.id || "").trim();
    const key = id.toLowerCase();
    if (!id || ids[key] || !isVisibleMachineId(id)) return;
    const machineCopy = {
      id: machine.id,
      name: machine.name,
      capacityUnits: Number(machine.capacityUnits || 0),
      capacityMinutes: Number(machine.capacityMinutes || 0),
      hasStep: machine.hasStep === true || String(machine.hasStep).toLowerCase() === "true",
      rowCount: Number(machine.rowCount || 0),
    };
    const afterKey = String(machine.afterId || "").trim().toLowerCase();
    let insertIndex = -1;
    if (afterKey) {
      insertIndex = next.findIndex(function(item) {
        return String(item.id || "").trim().toLowerCase() === afterKey;
      });
    }
    if (insertIndex >= 0) {
      next.splice(insertIndex + 1, 0, machineCopy);
    } else {
      next.push(machineCopy);
    }
    ids[key] = true;
  });
  return next;
}
function addRequiredMachinesToMap_(map) {
  REQUIRED_MACHINE_DEFINITIONS.forEach(function(machine) {
    if (!machine.id || !machine.name || !isVisibleMachineId(machine.id)) return;
    map[normalizeSheetName(machine.name)] = {
      id: machine.id,
      name: machine.name,
    };
  });
  return map;
}
const KPI_DASHBOARD_SHEET = "kpi_dashboard";
const KPI_MACHINE_SHEET = "kpi_machine";
const KPI_MACHINE_STEP_SHEET = "kpi_machine_step";
const KPI_MACHINE_JOB_STEP_SHEET = "kpi_machine_job_step";
const KPI_DAILY_DETAIL_SHEET = "kpi_daily_detail";
const KPI_NOTES_SHEET = "kpi_notes";
const KPI_REFRESH_ACTION = "refreshKpi";
const KPI_AUTO_REFRESH_HANDLER = "refreshKpiSheets";
const KPI_PD_CACHE_PREFIX = "pd_native_cache_";
const PRODUCTION_ORDER_SPREADSHEET_ID = "16lXp_T0yfqfwPWyuBlIfRyzTzVFjlRky2ZVmOoa8Klo";
const PRODUCTION_ORDER_SHEET_ENABLED = true;
const PRODUCTION_ORDER_WRITEBACK_ENABLED = false;
const PRODUCTION_ORDER_MAX_ROWS = 5000;
const PRODUCTION_ORDER_SOURCE_SHEET_IDS = [2004005001];
const PRODUCTION_ORDER_SOURCE_SHEET_NAMES = ["กรอกออเดอร์"];
const PRODUCTION_ORDER_SOURCE_SHEET_KEYWORDS = ["order", "ออเดอร์"];
const PRODUCTION_ORDER_READ_MAX_COLUMNS = 48;
const PRODUCTION_ORDER_COLUMNS = {
  no: 1,
  openedDate: 2,
  orderNo: 3,
  productName: 4,
  partNo: 5,
  rmNo: 6,
  orderQty: 7,
  unit: 8,
  dueDate: 9,
  shift: 10,
  kpi85: 11,
  dailyTarget: 12,
  expectedDoneDate: 13,
  expectedDoneTime: 14,
  startDate: 15,
  endDate: 16,
  producedQty: 17,
  readyForPainting: 18,
  backlogQty: 19,
  ngRework: 20,
  status: 21,
  progress: 22,
  stock: 23,
};
const PRODUCTION_ORDER_HEADERS = [
  "No.",
  "วันที่เปิดออเดอร์",
  "Order No.",
  "Part Name",
  "Part No.",
  "RM No.",
  "ยอดสั่งซื้อ",
  "",
  "วันที่ต้องการ ",
  "กะ",
  "KPI85 ชิ้น/นาที",
  "เป้าหมายผลิต/วัน KPI 85%",
  "คาดเสร็จวันที่",
  "คาดเสร็จเวลา",
  "วันที่เริ่ม",
  "วันที่จบ ",
  "ยอดการผลิต ",
  "Ready for painting",
  "ยอดค้างส่ง ",
  "NG/ReWork",
  "สถานะการผลิต ",
  "%ความคืบหน้า ",
  "Stock",
];
const PD_EXTERNAL_SHEETS = [
  {
    id: "1O1q9jOeTs81xOAUjTTXoDvVSqM5zFl5j",
    label: "PD 1",
    gid: "708075205",
    url: "https://docs.google.com/spreadsheets/d/1O1q9jOeTs81xOAUjTTXoDvVSqM5zFl5j/edit?gid=708075205#gid=708075205",
  },
  {
    id: "1eXby1xmCjhp_C8H_r7OC8JmnLu00WRYq",
    label: "PD 2",
    gid: "120835667",
    url: "https://docs.google.com/spreadsheets/d/1eXby1xmCjhp_C8H_r7OC8JmnLu00WRYq/edit?gid=120835667#gid=120835667",
  },
];
const PD_MAX_ROWS_PER_SHEET = 300;
const PD_KPI_MAX_ROWS_PER_SHEET = 2000;
const PD_MAX_COLUMNS_PER_SHEET = 40;
const PRODUCTION_CAPACITY_SPREADSHEET_ID = "1eXby1xmCjhp_C8H_r7OC8JmnLu00WRYq";
const PRODUCTION_CAPACITY_GID = "1541790103";
const PRODUCTION_CAPACITY_URL = "https://docs.google.com/spreadsheets/d/1eXby1xmCjhp_C8H_r7OC8JmnLu00WRYq/edit?gid=1541790103#gid=1541790103";
const PRODUCTION_CAPACITY_CACHE_KEY = "production_capacity_v1";
const PRODUCTION_CAPACITY_CACHE_SECONDS = 60;
const PRODUCTION_CAPACITY_MAX_ROWS_PER_SHEET = 700;
const PRODUCTION_CAPACITY_MAX_COLUMNS_PER_SHEET = 32;

const MACHINES_CSV_URL = "https://raw.githubusercontent.com/weeraphonjod99-cmyk/oee-production-entry/main/google-sheet/machines.csv";
const PRODUCT_MASTER_CSV_URL = "https://raw.githubusercontent.com/weeraphonjod99-cmyk/oee-production-entry/main/google-sheet/product_master.csv";
const PRODUCTION_LOGS_SEED_CSV_URL = "https://raw.githubusercontent.com/weeraphonjod99-cmyk/oee-production-entry/main/google-sheet/production_logs_seed.csv";
const OEE_HEADER_ROW = 3;
const OEE_FIRST_DATA_ROW = 4;
const OEE_MINUTES_PER_SLOT = 5;
const OEE_SHIFT_BREAK_MINUTES = 130;
const OEE_ENTRY_DATE_HEADER = "วันที่กรอกยอด\nEntry Date";
const OEE_ENTRY_TIME_HEADER = "เวลากรอก\nEntry Time";
const OEE_ENTRY_USER_HEADER = "ผู้กรอก\nEntry User";
const OEE_SUBMIT_TIME_HEADER = "เวลาส่งยอด\nSubmit Time";
const OEE_BUTTON_DETAILS_HEADER = "รายละเอียดการกดปุ่ม\nButton Details";
const OEE_TEST_HEADER = "งาน\nทดสอบ\n/Test";

const OEE_ORDER_NO_HEADER = "เลขที่ออเดอร์\nOrder No.";

const LOG_HEADERS = [
  "id",
  "recordDate",
  "recordTime",
  "entryUser",
  "submittedAt",
  "buttonDetails",
  "date",
  "shift",
  "shiftStartAt",
  "shiftEndAt",
  "machineId",
  "machineName",
  "productName",
  "partNo",
  "step",
  "materialOfProduction",
  "productionOrderNo",
  "workMinutes",
  "timeSlots",
  "minutesPerSlot",
  "machineSpeed",
  "cavityQty",
  "normalMinutes",
  "changeoverMinutes",
  "inspectionMinutes",
  "equipmentRepairMinutes",
  "moldRepairMinutes",
  "materialChangeMinutes",
  "emergencyStopMinutes",
  "meetingMinutes",
  "plannedStopMinutes",
  "newModelMinutes",
  "goodQty",
  "ngQty",
  "testQty",
  "note",
  "createdAt",
  "updatedAt",
  "source",
];

const LOG_NUMBER_HEADERS = [
  "workMinutes",
  "timeSlots",
  "minutesPerSlot",
  "machineSpeed",
  "cavityQty",
  "normalMinutes",
  "changeoverMinutes",
  "inspectionMinutes",
  "equipmentRepairMinutes",
  "moldRepairMinutes",
  "materialChangeMinutes",
  "emergencyStopMinutes",
  "meetingMinutes",
  "plannedStopMinutes",
  "newModelMinutes",
  "goodQty",
  "ngQty",
  "testQty",
];

const EMPLOYEE_STATUS_HEADERS = [
  "machineId",
  "machineName",
  "date",
  "shift",
  "productName",
  "partNo",
  "step",
  "materialOfProduction",
  "userName",
  "goodQty",
  "ngQty",
  "testQty",
  "workMinutes",
  "timeSlots",
  "minutesPerSlot",
  "machineSpeed",
  "cavityQty",
  "downtimeMinutes",
  "normalMinutes",
  "changeoverMinutes",
  "inspectionMinutes",
  "equipmentRepairMinutes",
  "moldRepairMinutes",
  "materialChangeMinutes",
  "emergencyStopMinutes",
  "meetingMinutes",
  "plannedStopMinutes",
  "newModelMinutes",
  "note",
  "activeTimerKey",
  "activeTimerLabel",
  "activeTimerStartedAt",
  "activeTimerBaseAt",
  "activeTimerBaseMinutes",
  "buttonDetails",
  "buttonDetailsUpdatedAt",
  "workStartedAt",
  "entryStartedAt",
  "status",
  "entryUpdatedAt",
  "updatedAt",
  "expiresAt",
];

const SUBMIT_HISTORY_HEADERS = [
  "historyId",
  "action",
  "entryDate",
  "entryTime",
  "submittedAt",
  "entryUser",
  "productionDate",
  "shift",
  "shiftStartAt",
  "shiftEndAt",
  "machineId",
  "machineName",
  "productName",
  "partNo",
  "step",
  "materialOfProduction",
  "productionOrderNo",
  "goodQty",
  "ngQty",
  "testQty",
  "totalQty",
  "workMinutes",
  "normalMinutes",
  "downtimeMinutes",
  "machineSpeed",
  "cavityQty",
  "recordDate",
  "recordTime",
  "logId",
  "formattedSheet",
  "formattedRow",
  "buttonDetails",
  "note",
  "createdAt",
];

const SUBMIT_HISTORY_NUMBER_HEADERS = [
  "goodQty",
  "ngQty",
  "testQty",
  "totalQty",
  "workMinutes",
  "normalMinutes",
  "downtimeMinutes",
  "machineSpeed",
  "cavityQty",
  "formattedRow",
];

const TIME_INTERVAL_HEADERS = [
  "submissionId", "productionDate", "shift", "machineId", "machineName",
  "productName", "partNo", "step", "entryUser", "startTime", "endTime",
  "activityCode", "minutes", "detail", "submittedAt",
  "machineSpeed", "cavityQty", "goodQty", "ngQty", "testQty",
];

// ---- Time records live in their own spreadsheet ----
// The production totals (logs, OEE rows, submit history) stay in the main workbook, which the dashboard and
// reports read. Every time record from the machine time sheet goes to a separate spreadsheet instead:
//   time_sheet_entries  one row per activity: start, end, activity code, minutes
//   บันทึกช่วงเวลา        one row per activity inside a 2-hour block, with its own quantities
// Nothing is written to both files. Rows carry submissionId, productionDate, shift and machineId, the same keys
// as the production log rows, so the two files can be joined (see the README tab of the new file).
// The file is created on first use in the Drive of the account that runs the script; its id is kept in the
// script property TIME_SHEET_SPREADSHEET_ID. Rows already in the main workbook are copied over once and the
// old tabs are renamed with "(ย้ายแล้ว / moved)" as a backup.
const TIME_SHEET_BOOK_PROPERTY = "TIME_SHEET_SPREADSHEET_ID";
const TIME_SHEET_BOOK_TITLE = "JRTL-PS · บันทึกเวลาการทำงานเครื่องจักร / Machine time records";
const TIME_SHEET_BOOK_SHEETS = ["time_sheet_entries", "บันทึกช่วงเวลา"];
let timeSheetBookCache_ = null;

function isTimeSheetBookSheet_(name) {
  return TIME_SHEET_BOOK_SHEETS.indexOf(String(name)) >= 0;
}

function timeSheetBook_(create) {
  if (timeSheetBookCache_) return timeSheetBookCache_;
  const properties = PropertiesService.getScriptProperties();
  const storedId = properties.getProperty(TIME_SHEET_BOOK_PROPERTY);
  if (storedId) {
    try {
      timeSheetBookCache_ = SpreadsheetApp.openById(storedId);
      repairTimeSheetBookTextOnce_(timeSheetBookCache_, properties);
      return timeSheetBookCache_;
    } catch (error) {
      if (!create) throw new Error("Time record spreadsheet cannot be opened: " + error.message);
    }
  }
  if (create === false) return null;
  const book = SpreadsheetApp.create(TIME_SHEET_BOOK_TITLE);
  properties.setProperty(TIME_SHEET_BOOK_PROPERTY, book.getId());
  timeSheetBookCache_ = book;
  writeTimeSheetBookReadme_(book);
  moveTimeSheetTabsFromMainWorkbook_(book);
  return book;
}

function writeTimeSheetBookReadme_(book) {
  const sheet = book.getSheets()[0];
  sheet.setName("อ่านก่อน / README");
  const main = getWorkbook();
  const rows = [
    ["ไฟล์นี้เก็บบันทึกเวลาการทำงานของเครื่องจักร / This file holds the machine time records"],
    ["time_sheet_entries: 1 แถวต่อ 1 กิจกรรม เริ่ม–ถึง รหัสกิจกรรม และจำนวนนาที / one row per activity: start, end, activity code, minutes"],
    ["บันทึกช่วงเวลา: 1 แถวต่อ 1 กิจกรรมในช่วง 2 ชั่วโมง พร้อมยอดงานดี NG Test / one row per activity in a 2-hour block, with Good, NG and Test"],
    ["ยอดรวมของกะยังอยู่ในไฟล์หลัก (Dashboard อ่านจากไฟล์นั้น) / Shift totals stay in the main file, which the dashboard reads: " + main.getUrl()],
    ["เชื่อมข้อมูลสองไฟล์ด้วย submissionId หรือ productionDate + shift + machineId / Join the two files on submissionId, or productionDate + shift + machineId"],
    ["ตัวอย่างดึงข้อมูลมารวม / Example to pull this data into another sheet: =IMPORTRANGE(\"" + book.getUrl() + "\", \"บันทึกช่วงเวลา!A:W\")"],
    ["อย่าเปลี่ยนชื่อแท็บหรือหัวคอลัมน์ / Do not rename the tabs or the column headers"],
  ];
  sheet.getRange(1, 1, rows.length, 1).setValues(rows);
  sheet.getRange(1, 1).setFontWeight("bold");
  sheet.setColumnWidth(1, 900);
}

function moveTimeSheetTabsFromMainWorkbook_(book) {
  const main = getWorkbook();
  TIME_SHEET_BOOK_SHEETS.forEach(function(name) {
    const old = main.getSheetByName(name);
    if (!old) return;
    // Copy the text as shown: raw values would turn dates and clock times into Date cells.
    const values = old.getLastRow() > 0 ? old.getDataRange().getDisplayValues() : [];
    if (values.length) {
      const target = book.getSheetByName(name) || book.insertSheet(name);
      ensureSheetSize(target, values.length, values[0].length);
      const range = target.getRange(1, 1, values.length, values[0].length);
      range.setNumberFormat("@");
      range.setValues(values);
      target.setFrozenRows(1);
    }
    old.setName(name + " (ย้ายแล้ว / moved)");
  });
}

// The first version of the move copied raw values, so dates and clock times became Date cells
// ("12/12/2026", "12/30/1899") that no longer match "2026-12-12" / "08:00". Rewrite them once as text:
// rows that came from the old tab take the text the old tab still shows; rows added since are formatted.
const TIME_SHEET_TEXT_FIX_PROPERTY = "TIME_SHEET_TEXT_FIX_V1";
const TIME_SHEET_TEXT_HEADERS = { productionDate: "yyyy-MM-dd", startTime: "HH:mm", endTime: "HH:mm", submittedAt: "yyyy-MM-dd'T'HH:mm:ss" };
const TIME_INTERVAL_NUMBER_HEADERS = ["minutes", "machineSpeed", "cavityQty", "goodQty", "ngQty", "testQty"];

function repairTimeSheetBookTextOnce_(book, properties) {
  if (properties.getProperty(TIME_SHEET_TEXT_FIX_PROPERTY)) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    if (properties.getProperty(TIME_SHEET_TEXT_FIX_PROPERTY)) return;
    repairTimeSheetBookText_(book);
    properties.setProperty(TIME_SHEET_TEXT_FIX_PROPERTY, new Date().toISOString());
  } catch (error) {
    console.error("Time sheet text repair failed: " + error);
  } finally {
    lock.releaseLock();
  }
}

// Can also be run by hand from the editor: Run ▸ repairTimeSheetBook
function repairTimeSheetBook() {
  const book = timeSheetBook_(false);
  if (!book) return "No time record file yet";
  const fixed = repairTimeSheetBookText_(book);
  PropertiesService.getScriptProperties().setProperty(TIME_SHEET_TEXT_FIX_PROPERTY, new Date().toISOString());
  Logger.log("Rows rewritten as text / แก้เป็นข้อความแล้ว: " + JSON.stringify(fixed));
  return fixed;
}

function repairTimeSheetBookText_(book) {
  const main = getWorkbook();
  const zone = book.getSpreadsheetTimeZone();
  const fixed = {};
  TIME_SHEET_BOOK_SHEETS.forEach(function(name) {
    const sheet = book.getSheetByName(name);
    if (!sheet || sheet.getLastRow() < 2) return;
    const width = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    const current = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
    const backup = main.getSheetByName(name + " (ย้ายแล้ว / moved)");
    const old = backup && backup.getLastRow() > 1 ? backup.getDataRange().getDisplayValues() : [];
    const oldHeaders = old.length ? old[0] : [];
    const idColumn = headers.indexOf("submissionId");
    const rows = current.map(function(row, index) {
      const source = old[index + 1];
      if (source && idColumn >= 0 && String(source[oldHeaders.indexOf("submissionId")]) === String(row[idColumn])) {
        return headers.map(function(header, column) {
          const at = oldHeaders.indexOf(header);
          return at >= 0 ? String(source[at] == null ? "" : source[at]) : timeSheetCellText_(row[column], header, zone);
        });
      }
      return row.map(function(value, column) { return timeSheetCellText_(value, headers[column], zone); });
    });
    const range = sheet.getRange(2, 1, rows.length, width);
    range.setNumberFormat("@");
    range.setValues(rows);
    fixed[name] = rows.length;
  });
  book.setSpreadsheetTimeZone("Asia/Bangkok");
  return fixed;
}

function timeSheetCellText_(value, header, zone) {
  if (value instanceof Date) return Utilities.formatDate(value, zone, TIME_SHEET_TEXT_HEADERS[header] || "yyyy-MM-dd HH:mm:ss");
  return value == null ? "" : String(value);
}

// Run this once from the Apps Script editor (Run ▸ setupTimeSheetBook) to create the time record file now and
// print its link in the execution log. Safe to run again: it only opens the existing file.
function setupTimeSheetBook() {
  const book = timeSheetBook_(true);
  ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
  ensureSheet(SHIFT_BLOCK_SHEET, SHIFT_BLOCK_HEADERS).setFrozenRows(1);
  Logger.log("Time record file / ไฟล์บันทึกเวลา: " + book.getUrl());
  return book.getUrl();
}

// Small helper for admins: the link to the time record file (null until the first time record is saved).
function timeSheetSheet_(name) {
  const book = timeSheetBook_(false);
  return book ? book.getSheetByName(name) : null;
}

function getTimeSheetBookInfo_() {
  const book = timeSheetBook_(false);
  return book ? { id: book.getId(), name: book.getName(), url: book.getUrl() } : null;
}

// One row per activity inside a 2-hour shift block, with its own quantities (machine-time-sheet.html).
const SHIFT_BLOCK_SHEET = "บันทึกช่วงเวลา";
const SHIFT_BLOCK_HEADERS = [
  "submissionId", "productionDate", "shift", "machineId", "machineName", "block",
  "startTime", "endTime", "activityCode", "activityLabel", "minutes",
  "productName", "partNo", "step", "machineSpeed", "cavityQty",
  "goodQty", "ngQty", "testQty", "speedTargetQty", "detail", "entryUser", "submittedAt",
  "toolingNo", "moNo", "materialCode", // new columns go last: ensureSheet then only adds the header
];
const SHIFT_BLOCK_NUMBER_HEADERS = ["minutes", "machineSpeed", "cavityQty", "goodQty", "ngQty", "testQty", "speedTargetQty"];
const SHIFT_BLOCK_CODE_LABELS = {
  A: "ผลิตงาน", B: "เปลี่ยนรุ่น", C: "ตรวจสอบ", D: "ซ่อมเครื่อง", E: "ซ่อมแม่พิมพ์", F: "เปลี่ยนวัตถุดิบ",
  G: "หยุดไม่ทราบสาเหตุ", H: "ประชุม / 5S / เปลี่ยนกะ", X: "หยุดตามแผน", N: "ทดลองงานใหม่",
};

const LOG_DATE_HEADERS = ["recordDate", "date"];

const MACHINE_NUMBER_HEADERS = ["capacityUnits", "capacityMinutes", "rowCount"];
const PRODUCT_NUMBER_HEADERS = ["sampleGoodQty", "sampleNgQty", "sampleTestQty"];
const EMPLOYEE_STATUS_NUMBER_HEADERS = [
  "goodQty",
  "ngQty",
  "testQty",
  "workMinutes",
  "timeSlots",
  "minutesPerSlot",
  "machineSpeed",
  "cavityQty",
  "downtimeMinutes",
  "normalMinutes",
  "changeoverMinutes",
  "inspectionMinutes",
  "equipmentRepairMinutes",
  "moldRepairMinutes",
  "materialChangeMinutes",
  "emergencyStopMinutes",
  "meetingMinutes",
  "plannedStopMinutes",
  "newModelMinutes",
  "activeTimerBaseMinutes",
];

const MACHINE_HEADERS = [
  "id",
  "name",
  "capacityUnits",
  "capacityMinutes",
  "hasStep",
  "rowCount",
];

const PRODUCT_MASTER_HEADERS = [
  "id",
  "machineId",
  "machineName",
  "productName",
  "partNo",
  "step",
  "sampleGoodQty",
  "sampleNgQty",
  "sampleTestQty",
];

const USER_HEADERS = [
  "username",
  "displayName",
  "role",
  "passwordHash",
  "builtIn",
  "createdAt",
  "passwordChangedAt",
  "active",
];

const DEFAULT_USER_ROWS = [
  ["admin", "Administrator", "admin", "c3baf7d2bef9cffb097eb144a14df41f143af3b023ef21d448f449d2e9d4baf0", true, "", "", true],
  ["production", "Production", "production", "86a1f963447b489c579084029ae10e1c31ffcc90081bc220fa9da83bf1dfe89f", true, "", "", true],
];

const ONLINE_USER_HEADERS = [
  "clientId",
  "username",
  "displayName",
  "role",
  "lastSeenAt",
  "userAgent",
];

const ROLE_NOTIFICATION_HEADERS = [
  "id",
  "createdAt",
  "targetRoles",
  "sourceRole",
  "sourceUser",
  "machineId",
  "machineName",
  "buttonCode",
  "buttonLabel",
  "message",
];

const DOWNTIME_CATALOG_ROWS = [
  ["key", "thLabel", "enLabel", "sortOrder"],
  ["changeoverMinutes", "เปลี่ยนรุ่น", "Changeover", 10],
  ["inspectionMinutes", "ตรวจสอบ", "Inspection", 20],
  ["equipmentRepairMinutes", "ซ่อมเครื่อง", "Equipment repair", 30],
  ["moldRepairMinutes", "ซ่อมแม่พิมพ์", "Mold repair", 40],
  ["materialChangeMinutes", "เปลี่ยนวัตถุดิบ", "Material change", 50],
  ["emergencyStopMinutes", "หยุดไม่ทราบสาเหตุ", "Emergency stop", 60],
  ["meetingMinutes", "ประชุม / 5S / เปลี่ยนกะ", "Meeting or shift break", 70],
  ["plannedStopMinutes", "หยุดตามแผน", "Planned stop", 80],
  ["newModelMinutes", "ทดลองงานใหม่ / New model", "New model", 90],
];

function doGet(e) {
  if (e && e.parameter && e.parameter.action === "dieBackupStatus") return jsonResponse({ok:true,service:"die-maintenance-backup-v1"});
  const action = e.parameter.action || "health";
  try {
    if (action === "logs") {
      if (String(e.parameter.swr || "") === "1") return jsonResponse(getLogsSwr_(e.parameter));
      const limit = Number(e.parameter.limit || 500);
      return jsonResponse({ ok: true, logs: getLogsCached_(limit, String(e.parameter.force || "") === "1") });
    }
    if (action === "timeSheetStatus") {
      return jsonResponse({ ok: true, entries: getTimeSheetStatus(e.parameter || {}) });
    }
    if (action === "timeSheetBook") {
      return jsonResponse({ ok: true, book: getTimeSheetBookInfo_() });
    }
    if (action === "shiftBlocks") {
      return jsonResponse({ ok: true, rows: getShiftBlocks_(e.parameter || {}) });
    }
    if (action === "orderOutput") {
      return jsonResponse(Object.assign({ ok: true }, getOrderOutput_()));
    }
    if (action === "sortingRoster") {
      return jsonResponse(Object.assign({ ok: true }, getSortingRoster_(e.parameter || {})));
    }
    if (action === "sortingPhoto") {
      return jsonResponse(Object.assign({ ok: true }, getSortingPhotos_(e.parameter || {})));
    }
    if (action === "staffRoster") {
      return jsonResponse(Object.assign({ ok: true }, getStaffRoster_(e.parameter || {})));
    }
    if (action === "sortingNgCodes") {
      return jsonResponse({ ok: true, codes: getSortingNgCodes_() });
    }
    if (action === "syncSortingOee") {
      return jsonResponse({ ok: true, result: syncSortingOeeAction_(e.parameter || {}) });
    }
    if (action === "sortingBlocks") {
      const sp = e.parameter || {};
      return jsonResponse(cachedRead_("sorting_" + [sp.date, sp.shift, sp.group || ""].map(encodeURIComponent).join("_").slice(0, 120), 60, function() {
        return { ok: true, rows: getSortingBlocks_(sp), report: getSortingShiftReport_(sp) };
      }));
    }
    if (action === "recentSubmissions") {
      return jsonResponse(Object.assign({ ok: true }, getRecentSubmissions_(e.parameter || {})));
    }
    if (action === "shiftActivity") {
      const ap = e.parameter || {};
      return jsonResponse(Object.assign({ ok: true }, cachedRead_("activity_" + [ap.date, ap.shift].map(encodeURIComponent).join("_").slice(0, 60), 60, function() { return getShiftActivity_(ap); })));
    }
    if (action === "sparePartPhotos") {
      return jsonResponse(Object.assign({ ok: true }, getSparePartPhotos_(e.parameter || {})));
    }
    if (action === "spareRequest") {
      return jsonResponse(Object.assign({ ok: true }, getSpareRequest_(e.parameter || {})));
    }
    if (action === "spareGeoCheck") {
      return jsonResponse(Object.assign({ ok: true }, spareGeoCheck_(e.parameter || {})));
    }
    if (action === "spareStaff") {
      return jsonResponse(Object.assign({ ok: true }, getSpareStaff_()));
    }
    if (action === "spareParts") {
      // The whole store is for administrators only (stock, moves, purchase orders, everyone's requests).
      spareAdmin_({ token: (e.parameter || {}).token });
      return jsonResponse(Object.assign({ ok: true }, getSpareParts_(e.parameter || {})));
    }
    if (action === "spareCatalog") {
      return jsonResponse(Object.assign({ ok: true }, getSpareCatalog_()));
    }
    if (action === "spareMine") {
      return jsonResponse(Object.assign({ ok: true }, getSpareMine_(e.parameter || {})));
    }
    if (action === "warehouseWork") {
      const wp = e.parameter || {};
      return jsonResponse(cachedRead_("whwork_" + [wp.from, wp.to].map(encodeURIComponent).join("_").slice(0, 60), 60, function() { return getWarehouseWork_(wp); }));
    }
    if (action === "partTagTemplates") {
      return jsonResponse({ ok: true, templates: getPartTagTemplates_() });
    }
    if (action === "partTagPhoto") {
      return jsonResponse({ ok: true, photo: getPartTagPhoto_(e.parameter || {}) });
    }
    if (action === "partTag") {
      return jsonResponse({ ok: true, tag: getPartTag_(e.parameter || {}) });
    }
    if (action === "partTags") {
      return jsonResponse({ ok: true, tags: getPartTags_(e.parameter || {}) });
    }
    if (action === "stopPhotos") {
      return jsonResponse({ ok: true, photos: getStopPhotos_(e.parameter || {}), driveReady: !repairDriveNeedsAuthorization_() });
    }
    if (action === "peopleSummary") {
      return jsonResponse(Object.assign({ ok: true }, getPeopleSummary_(e.parameter || {})));
    }
    if (action === "repairRecords") {
      return jsonResponse({ ok: true, records: getRepairRecords_(e.parameter || {}) });
    }
    if (action === "productionDaily") {
      return jsonResponse(Object.assign({ ok: true }, getProductionDaily_(e.parameter || {})));
    }
    if (action === "shiftReportIndex") {
      return jsonResponse({ ok: true, shifts: getShiftReportIndex_(e.parameter || {}) });
    }
    if (action === "toolingShots") {
      return jsonResponse({ ok: true, shots: getToolingShots_(e.parameter || {}) });
    }
    if (action === "cleanupPartSpellings") {
      return jsonResponse({ ok: true, result: cleanupPartSpellings_(e.parameter || {}) });
    }
    if (action === "toolingRegistry") {
      return jsonResponse({ ok: true, tooling: getToolingRegistryList_() });
    }
    if (action === "repairCavityQuantities") {
      return jsonResponse({ ok: true, result: repairCavityQuantitiesAction_(e.parameter || {}) });
    }
    if (action === "backfillOeeSlotHistory") {
      return jsonResponse({ ok: true, result: backfillOeeSlotHistoryAction_(e.parameter || {}) });
    }
    if (action === "repairProductNames") {
      return jsonResponse({ ok: true, result: repairProductNamesAction_(e.parameter || {}) });
    }
    if (action === "partSpecs") {
      return jsonResponse({ ok: true, parts: getMachinePartSpecs_(e.parameter || {}) });
    }
    if (action === "machines") {
      return jsonResponse({ ok: true, machines: cachedRead_("machines", 300, getMachines) });
    }
    if (action === "onlineUsers") {
      return jsonResponse({ ok: true, online: getOnlineUsersSummary() });
    }
    if (action === "employeeMachineStatuses") {
      return jsonResponse({ ok: true, statuses: getEmployeeMachineStatuses() });
    }
    if (action === "roleNotifications") {
      return jsonResponse({ ok: true, notifications: getRoleNotifications(e.parameter || {}) });
    }
    if (action === "productionOrders") {
      if (!PRODUCTION_ORDER_SHEET_ENABLED) {
        return jsonResponse({ ok: true, disabled: true, orders: [] });
      }
      return jsonResponse({ ok: true, orders: getProductionOrders(e.parameter || {}) });
    }
    if (action === "debugProductionOrders") {
      if (!PRODUCTION_ORDER_SHEET_ENABLED) {
        return jsonResponse({ ok: true, disabled: true, debug: [] });
      }
      return jsonResponse({ ok: true, debug: debugProductionOrders(e.parameter || {}) });
    }
    if (action === "productionOrderSummaries") {
      if (!PRODUCTION_ORDER_SHEET_ENABLED) {
        return jsonResponse({ ok: true, disabled: true, summaries: [] });
      }
      return jsonResponse({ ok: true, summaries: cachedRead_("order_summaries", 120, getProductionOrderSummaries) });
    }
    if (action === "productionCapacity") {
      return jsonResponse({ ok: true, capacity: getPublicProductionCapacityData(e.parameter || {}) });
    }
    if (action === "auditEmployeeMachineStatuses") {
      return jsonResponse({ ok: true, result: auditEmployeeMachineStatuses() });
    }
    if (action === "pdSheets") {
      return jsonResponse({ ok: true, sources: [], disabled: true });
    }
    if (action === KPI_REFRESH_ACTION || action === "kpi") {
      return jsonResponse({ ok: true, result: refreshKpiSheets() });
    }
    if (action === "setup") {
      const book = setupProductionWorkbook();
      return jsonResponse({
        ok: true,
        service: "oee-production-entry",
        spreadsheetId: book.getId(),
        spreadsheetUrl: book.getUrl(),
      });
    }
    if (action === "refreshMasterData") {
      return jsonResponse({ ok: true, result: refreshMasterData() });
    }
    if (action === "refreshSeedLogs") {
      return jsonResponse({ ok: true, result: refreshSeedLogs() });
    }
    if (action === "importCncMachineSheets") {
      return jsonResponse({ ok: true, result: importCncMachineSheets(e.parameter.force === "1") });
    }
    if (action === "repairOeeFormulas") {
      return jsonResponse({ ok: true, result: repairOeeFormulas() });
    }
    if (action === "repairSheetTypes") {
      return jsonResponse({ ok: true, result: repairSheetTypes() });
    }
    if (action === "alignOeeSpeeds") {
      return jsonResponse({ ok: true, result: alignOeeSpeedsToCapacity_(e.parameter || {}) });
    }
    if (action === "auditOeeCalc") {
      return jsonResponse({ ok: true, result: auditOeeCalculations_(e.parameter || {}) });
    }
    if (action === "auditOeeMachineSheets") {
      return jsonResponse({ ok: true, result: auditOeeMachineSheets() });
    }
    if (action === "repairMissingFormattedOeeRows") {
      return jsonResponse({ ok: true, result: repairMissingFormattedOeeRows() });
    }
    if (action === "compactOeeMachineRows") {
      return jsonResponse({ ok: true, result: compactOeeMachineRows() });
    }
    if (action === "migrateOeeEntryTimestampColumns") {
      return jsonResponse({ ok: true, result: migrateOeeEntryTimestampColumns() });
    }
    if (action === "migrateOeeTestColumns") {
      return jsonResponse({ ok: true, result: migrateOeeTestColumns() });
    }
    if (action === "migrateOeeMinuteInputColumns") {
      return jsonResponse({ ok: true, result: migrateOeeMinuteInputColumns() });
    }
    if (action === "repairOeeMinuteOutputValues") {
      return jsonResponse({ ok: true, result: repairOeeMinuteOutputValues() });
    }
    if (action === "repairOeeMinuteOutputFormulas") {
      return jsonResponse({ ok: true, result: repairOeeMinuteOutputValues() });
    }
    if (action === "repairNegativeOeeMinuteValues") {
      return jsonResponse({ ok: true, result: repairNegativeOeeMinuteValues() });
    }
    if (action === "repairOeeMinutePrecision") {
      return jsonResponse({ ok: true, result: repairOeeMinutePrecision() });
    }
    if (action === "setupSubmitHistory") {
      const sheet = ensureSubmitHistorySheet();
      return jsonResponse({
        ok: true,
        result: {
          sheetId: sheet.getSheetId(),
          sheetName: sheet.getName(),
          spreadsheetId: sheet.getParent().getId(),
          spreadsheetUrl: sheet.getParent().getUrl(),
        },
      });
    }
    return jsonResponse({ ok: true, service: "oee-production-entry" });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function doPost(e) {
  let logWrite = false, dataWrite = false;
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    // Log writes change the cached GET ?action=logs list: move it to a new key before and after the write.
    logWrite = !!LOG_CHANGING_ACTIONS_[body.action];
    if (logWrite) bumpLogsCacheVersion_();
    dataWrite = !NOT_DATA_ACTIONS_[body.action];
    if (body.action === "customerComplaints") return jsonResponse(customerComplaints_(body.payload));
    if (body.action === "syncDieMaintenance") return jsonResponse(syncDieMaintenance_(body.payload));
    if (body.action === "backupDieMaintenance") return jsonResponse(backupDieMaintenance_(body.payload));
    if (body.action === "saveSortingShiftReport") return jsonResponse({ ok: true, report: saveSortingShiftReport_(body.payload || {}) });
    if (body.action === "saveSortingBlock") return jsonResponse({ ok: true, saved: saveSortingBlock_(body.payload || {}) });
    if (body.action === "saveSparePart") return jsonResponse({ ok: true, part: saveSparePart_(body.payload || {}) });
    if (body.action === "moveSparePart") return jsonResponse(Object.assign({ ok: true }, moveSparePart_(body.payload || {})));
    if (body.action === "createSparePOs") return jsonResponse({ ok: true, pos: createSparePOs_(body.payload || {}) });
    if (body.action === "setSparePOStatus") return jsonResponse({ ok: true, po: setSparePOStatus_(body.payload || {}) });
    if (body.action === "saveSparePartPhotos") return jsonResponse({ ok: true, part: saveSparePartPhotos_(body.payload || {}) });
    if (body.action === "importSpareMoves") return jsonResponse(Object.assign({ ok: true }, importSpareMoves_(body.payload || {})));
    if (body.action === "createSpareRequest") return jsonResponse(Object.assign({ ok: true }, createSpareRequest_(body.payload || {})));
    if (body.action === "cancelSpareRequest") return jsonResponse(Object.assign({ ok: true }, cancelSpareRequest_(body.payload || {})));
    if (body.action === "fulfilSpareRequest") return jsonResponse(Object.assign({ ok: true }, fulfilSpareRequest_(body.payload || {})));
    if (body.action === "setSpareGeofence") return jsonResponse({ ok: true, geo: setSpareGeofence_(body.payload || {}) });
    if (body.action === "trustSpareDevice") return jsonResponse(Object.assign({ ok: true }, trustSpareDevice_(body.payload || {})));
    if (body.action === "setSpareLimits") return jsonResponse(Object.assign({ ok: true }, setSpareLimits_(body.payload || {})));
    if (body.action === "importSpareStaff") return jsonResponse(Object.assign({ ok: true }, importSpareStaff_(body.payload || {})));
    if (body.action === "importSpareParts") return jsonResponse(Object.assign({ ok: true }, importSpareParts_(body.payload || {})));
    if (body.action === "setEmployeeHidden") return jsonResponse({ ok: true, hidden: setEmployeeHidden_(body.payload || {}) });
    if (body.action === "saveStopPhoto") return jsonResponse({ ok: true, photo: saveStopPhoto_(body.payload || {}) });
    if (Object.prototype.hasOwnProperty.call(WH_ACTIONS_, body.action)) return jsonResponse(warehouseWorkAction_(body.action, body.payload));
    if (body.action === "createPartTags") return jsonResponse({ ok: true, tags: createPartTags_(body.payload || {}) });
    if (body.action === "updatePartTag") return jsonResponse({ ok: true, tag: updatePartTag_(body.payload || {}) });
    if (body.action === "savePartTagTemplate") return jsonResponse({ ok: true, template: savePartTagTemplate_(body.payload || {}) });
    if (body.action === "importPartTagTemplates") return jsonResponse(Object.assign({ ok: true }, importPartTagTemplates_(body.payload || {})));
    if (body.action === "saveRepairRecord") return jsonResponse({ ok: true, record: saveRepairRecord_(body.payload || {}) });
    if (body.action === "appendLog") {
      const log = appendLog(body.payload || {});
      return jsonResponse({ ok: true, log });
    }
        if (body.action === "updateTimeSheetSubmission") {
      return jsonResponse({ ok: true, log: updateTimeSheetSubmission_(body.payload || {}) });
    }
if (body.action === "deleteTimeSheetSubmission") {
      return jsonResponse({ ok: true, deleted: deleteTimeSheetSubmission_(body.payload || {}) });
    }
if (body.action === "deleteTimeSheetReport") {
      return jsonResponse({ ok: true, deleted: deleteTimeSheetReport_(body.payload || {}) });
    }
    if (body.action === "upsertLog") {
      const log = upsertLog(body.payload || {});
      return jsonResponse({ ok: true, log });
    }
    if (body.action === "upsertEmployeeMachineStatus") {
      const status = upsertEmployeeMachineStatus(body.payload || {});
      return jsonResponse({ ok: true, status });
    }
    if (body.action === "clearEmployeeMachineStatus") {
      clearEmployeeMachineStatus(body.payload || {});
      return jsonResponse({ ok: true });
    }
    if (body.action === "createRoleNotification") {
      const notification = createRoleNotification(body.payload || {});
      return jsonResponse({ ok: true, notification: notification });
    }
    if (body.action === "upsertProductionOrder") {
      if (!PRODUCTION_ORDER_SHEET_ENABLED) {
        return jsonResponse({ ok: false, disabled: true, error: "Production order sheet integration is disabled" });
      }
      const order = upsertProductionOrder(body.payload || {});
      return jsonResponse({ ok: true, order: order });
    }
    if (body.action === "reorderProductionOrder") {
      if (!PRODUCTION_ORDER_SHEET_ENABLED) {
        return jsonResponse({ ok: false, disabled: true, error: "Production order sheet integration is disabled" });
      }
      const order = reorderProductionOrder(body.payload || {});
      return jsonResponse({ ok: true, order: order });
    }
    if (body.action === "onlineUserHeartbeat") {
      return jsonResponse({ ok: true, online: onlineUserHeartbeat(body.payload || {}) });
    }
    if (body.action === "getProductDefaults") {
      return jsonResponse({ ok: true, defaults: getProductDefaults(body.payload || {}) });
    }
    if (body.action === "listUsers") {
      return jsonResponse({ ok: true, users: listAppUsers() });
    }
    if (body.action === "signIn") {
      return jsonResponse({ ok: true, session: signInUser(body.payload || {}) });
    }
    // Accounts are changed only by a signed-in administrator (user-admin-token.js sends the sign-in token);
    // anyone signed in may change their own password.
    if (body.action === "createUser") {
      requireUserAdmin_(body.payload, false);
      return jsonResponse({ ok: true, users: createAppUser(body.payload || {}) });
    }
    if (body.action === "updateUser") {
      requireUserAdmin_(body.payload, false);
      return jsonResponse({ ok: true, users: updateAppUser(body.payload || {}) });
    }
    if (body.action === "changePassword") {
      requireUserAdmin_(body.payload, true);
      return jsonResponse({ ok: true, users: changeAppUserPassword(body.payload || {}) });
    }
    if (body.action === "deleteUser") {
      requireUserAdmin_(body.payload, false);
      return jsonResponse({ ok: true, users: deleteAppUser(body.payload || {}) });
    }
    return jsonResponse({ ok: false, error: "Unknown action" });
  } catch (error) {
    return jsonResponse({ ok: false, error: String(error && error.message ? error.message : error) });
  } finally {
    if (logWrite) bumpLogsCacheVersion_();
    if (dataWrite) bumpDataCacheVersion_();
  }
}

// Who is online is short-lived, so it is kept in the script cache: the sheet needed a lock, a rewrite and row deletes
// every 45 seconds per open screen. Two heartbeats at the same instant can miss one another; the next one adds it back.
const ONLINE_USERS_CACHE_KEY_ = "online_users_v1";
function onlineUserHeartbeat(payload) {
  const clientId = String(payload.clientId || "").trim();
  if (!clientId) {
    throw new Error("clientId is required");
  }
  const now = new Date();
  const users = readOnlineUsers_(now).filter(function(user) { return user.clientId !== clientId; });
  users.push({
    clientId: clientId.slice(0, 120),
    username: String(payload.username || "").trim().slice(0, 120),
    displayName: String(payload.displayName || "").trim().slice(0, 120),
    role: String(payload.role || "").trim().slice(0, 40),
    lastSeenAt: now.toISOString(),
  });
  const kept = users.slice(-200);
  CacheService.getScriptCache().put(ONLINE_USERS_CACHE_KEY_, JSON.stringify(kept), 600);
  return onlineUsersSummary_(kept, now);
}

function readOnlineUsers_(now) {
  let users = [];
  try { users = JSON.parse(CacheService.getScriptCache().get(ONLINE_USERS_CACHE_KEY_) || "[]"); } catch (error) {}
  return users.filter(function(user) {
    const lastSeenAt = parseOnlineUserDate(user.lastSeenAt);
    return lastSeenAt && now.getTime() - lastSeenAt.getTime() <= ONLINE_USER_ACTIVE_WINDOW_MS;
  });
}

function onlineUsersSummary_(users, now) {
  const sorted = users.slice().sort(function(left, right) {
    return String(right.lastSeenAt || "").localeCompare(String(left.lastSeenAt || ""));
  });
  return {
    activeWindowSeconds: Math.floor(ONLINE_USER_ACTIVE_WINDOW_MS / 1000),
    onlineCount: sorted.length,
    updatedAt: now.toISOString(),
    users: sorted,
  };
}

function getOnlineUsersSummary() {
  const now = new Date();
  return onlineUsersSummary_(readOnlineUsers_(now), now);
}

function parseOnlineUserDate(value) {
  if (value instanceof Date) return value;
  const date = new Date(String(value || ""));
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeRoleList(value) {
  const allowed = {
    admin: true,
    production: true,
    qc: true,
    tooling_repair: true,
    technician: true,
    planning: true,
  };
  const source = Array.isArray(value) ? value : String(value || "").split(",");
  const seen = {};
  const roles = [];
  source.forEach(function(item) {
    const role = String(item || "").trim();
    if (!role || !allowed[role] || seen[role]) return;
    seen[role] = true;
    roles.push(role);
  });
  return roles;
}

function createRoleNotification(payload) {
  const now = new Date();
  const roles = normalizeRoleList(payload.targetRoles);
  const notification = {
    id: String(payload.id || Utilities.getUuid()),
    createdAt: String(payload.createdAt || now.toISOString()),
    targetRoles: roles.join(","),
    sourceRole: String(payload.sourceRole || ""),
    sourceUser: String(payload.sourceUser || ""),
    machineId: String(payload.machineId || ""),
    machineName: String(payload.machineName || ""),
    buttonCode: String(payload.buttonCode || ""),
    buttonLabel: String(payload.buttonLabel || ""),
    message: String(payload.message || ""),
  };
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const sheet = ensureSheet(ROLE_NOTIFICATION_SHEET, ROLE_NOTIFICATION_HEADERS);
    sheet.appendRow(ROLE_NOTIFICATION_HEADERS.map(function(header) {
      return notification[header] || "";
    }));
    pruneRoleNotifications(sheet, now);
  } finally {
    lock.releaseLock();
  }
  return normalizeRoleNotification(notification);
}

function getRoleNotifications(params) {
  const role = String(params.role || "").trim();
  if (!role) return [];
  if (role === "admin") return [];
  const sinceDate = parseOnlineUserDate(params.since);
  const now = new Date();
  const sheet = ensureSheet(ROLE_NOTIFICATION_SHEET, ROLE_NOTIFICATION_HEADERS);
  const values = sheet.getDataRange().getValues();
  const notifications = [];
  for (let i = values.length - 1; i >= 1; i--) {
    const item = normalizeRoleNotification(rowToObject(ROLE_NOTIFICATION_HEADERS, values[i]));
    const createdAt = parseOnlineUserDate(item.createdAt);
    if (!createdAt) continue;
    if (now.getTime() - createdAt.getTime() > ROLE_NOTIFICATION_MAX_AGE_MS) continue;
    if (sinceDate && createdAt.getTime() <= sinceDate.getTime()) continue;
    if (role !== "admin" && item.targetRoles.indexOf(role) < 0) continue;
    notifications.push(item);
    if (notifications.length >= 20) break;
  }
  return notifications;
}

function normalizeRoleNotification(item) {
  const targetRoles = normalizeRoleList(item.targetRoles);
  return {
    id: String(item.id || ""),
    createdAt: String(item.createdAt || ""),
    targetRoles: targetRoles,
    sourceRole: String(item.sourceRole || ""),
    sourceUser: String(item.sourceUser || ""),
    machineId: String(item.machineId || ""),
    machineName: String(item.machineName || ""),
    buttonCode: String(item.buttonCode || ""),
    buttonLabel: String(item.buttonLabel || ""),
    message: String(item.message || ""),
  };
}

function pruneRoleNotifications(sheet, now) {
  const values = sheet.getDataRange().getValues();
  let keptRows = 0;
  for (let i = values.length - 1; i >= 1; i--) {
    const createdAt = parseOnlineUserDate(values[i][1]);
    const expired = !createdAt || now.getTime() - createdAt.getTime() > ROLE_NOTIFICATION_MAX_AGE_MS;
    keptRows += expired ? 0 : 1;
    if (expired || keptRows > ROLE_NOTIFICATION_MAX_ROWS) {
      sheet.deleteRow(i + 1);
    }
  }
}

function appendLog(payload, skipShiftOverlapCheck) {
  payload = withProductName_(canonicalizeSubmissionParts_(payload || {}));
  // At the end of a report slot many machines send at once and queue for this lock: wait up to 90 s
  // (was 30 s, which ran out as "Lock timeout" on busy slots). The page also retries a lock timeout.
  const lock = LockService.getScriptLock();
  lock.waitLock(90000);
  try {
    const now = new Date();
    const productionDate = formatRecordDate(payload.date) || todayBangkok(now);
    const log = normalizeProductionLogMinuteFields(Object.assign({}, payload, {
      id: payload.id || Utilities.getUuid(),
      date: productionDate,
      buttonDetails: String(payload.buttonDetails || ""),
      entryUser: String(payload.entryUser || payload.userName || ""),
      recordDate: formatRecordDate(payload.recordDate) || todayBangkok(now),
      recordTime: formatRecordTime(payload.recordTime) || timeBangkok(now),
      submittedAt: formatRecordDateTime(payload.submittedAt) || dateTimeBangkok(now),
      shiftStartAt: payload.shiftStartAt || getShiftStartAt(productionDate, payload.shift),
      shiftEndAt: payload.shiftEndAt || getShiftEndAt(productionDate, payload.shift),
      createdAt: payload.createdAt || now.toISOString(),
      updatedAt: now.toISOString(),
      source: "google-sheet",
    }));
    const submissionId = String(log.id);
    const submittedDelta = Object.assign({}, log);
    const timeIntervals = validateTimeIntervals(payload.timeIntervals);
    const blockRows = validateShiftBlockRows_(payload.blockRows);
    if (timeIntervals.length && timeIntervalSubmissionExists(submissionId)) {
      return log;
    }
    if (!skipShiftOverlapCheck) assertShiftBlockNoOverlap_(log, blockRows, null);
    const sheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
    const match = findDuplicateOeeLogRow_(sheet, buildDuplicateOeeLogKey(log));
    const existing = match ? match.log : null;
    const existingRow = match ? match.row : -1;

    let orderProgressLog = log;
    if (existing && existingRow > 0) {
      // Treat submitted quantities as a delta and serialize the read/modify/write so
      // simultaneous operators cannot overwrite one another's production totals.
      log.id = existing.id || log.id;
      log.createdAt = existing.createdAt || log.createdAt;
      log.goodQty = nonNegativeNumber(existing.goodQty) + nonNegativeNumber(log.goodQty);
      log.ngQty = nonNegativeNumber(existing.ngQty) + nonNegativeNumber(log.ngQty);
      log.testQty = nonNegativeNumber(existing.testQty) + nonNegativeNumber(log.testQty);
      orderProgressLog = Object.assign({}, log, {
        goodQty: nonNegativeNumber(payload.goodQty),
        ngQty: nonNegativeNumber(payload.ngQty),
      });
      [
        "workMinutes", "normalMinutes", "changeoverMinutes", "inspectionMinutes",
        "equipmentRepairMinutes", "moldRepairMinutes", "materialChangeMinutes",
        "emergencyStopMinutes", "meetingMinutes", "plannedStopMinutes", "newModelMinutes",
      ].forEach(function(field) {
        log[field] = minuteNumber(existing[field]) + minuteNumber(submittedDelta[field]);
      });
      log.timeSlots = log.minutesPerSlot > 0 ? roundNumber(log.workMinutes / log.minutesPerSlot) : log.timeSlots;
      log.buttonDetails = [String(existing.buttonDetails || ""), String(submittedDelta.buttonDetails || "")].filter(Boolean).join("\n---\n");
      log.note = [String(existing.note || ""), String(submittedDelta.note || "")].filter(Boolean).join("\n");
      log.updatedAt = now.toISOString();
      writeSerializedLogRow(sheet, existingRow, log);
      const formattedRow = updateFormattedOeeRow(log);
      appendSubmitHistory(submittedDelta, "บวกยอดรอบใหม่", formattedRow || { sheetName: LOG_SHEET, row: existingRow });
    } else {
      const formattedRow = appendFormattedOeeRow(log);
      writeSerializedLogRow(sheet, Math.max(sheet.getLastRow() + 1, 2), log);
      appendSubmitHistory(log, "บันทึกยอดใหม่", formattedRow);
    }
    if (PRODUCTION_ORDER_SHEET_ENABLED) {
      log.productionOrderProgress = updateProductionOrderProgressFromLog(orderProgressLog);
    }
    if (timeIntervals.length) appendTimeIntervals(submissionId, submittedDelta, timeIntervals);
    if (blockRows.length) appendShiftBlockRows_(submissionId, submittedDelta, blockRows);
    if (blockRows.length) refreshOeeSlotHistory_(log);
    recordToolingShots_(submissionId, submittedDelta);
    return log;
  } finally {
    lock.releaseLock();
  }
}

// Finds the first production_logs row with the same date/shift/machine/part/step.
// Reads only the five key columns (not every column of every row), then the one matching row.
function findDuplicateOeeLogRow_(sheet, wantedKey) {
  const last = sheet.getLastRow();
  if (last < 2) return null;
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(String);
  const keys = ["date", "shift", "machineName", "partNo", "step"];
  const cols = keys.map(function(key) { return headers.indexOf(key); });
  if (cols.some(function(col) { return col < 0; })) return null;
  const from = Math.min.apply(null, cols), to = Math.max.apply(null, cols);
  const values = sheet.getRange(2, from + 1, last - 1, to - from + 1).getValues();
  const wantedMachine = wantedKey.split("::")[2];
  for (let index = 0; index < values.length; index += 1) {
    const row = values[index];
    if (normalizeSheetName(row[cols[2] - from]) !== wantedMachine) continue;
    const candidate = {};
    keys.forEach(function(key, k) { candidate[key] = row[cols[k] - from]; });
    if (buildDuplicateOeeLogKey(candidate) !== wantedKey) continue;
    const sheetRow = index + 2;
    return { row: sheetRow, log: rowToObject(headers, sheet.getRange(sheetRow, 1, 1, width).getValues()[0]) };
  }
  return null;
}

function validateShiftBlockRows_(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 120) throw new Error("Invalid shift block rows");
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  return raw.map(function(item) {
    const start = String(item && item.start || ""), end = String(item && item.end || ""), code = String(item && item.code || "");
    const block = String(item && item.block || "");
    const minutes = minuteNumber(item && item.minutes);
    if (!clock.test(start) || !clock.test(end) || !SHIFT_BLOCK_CODE_LABELS[code] || minutes < 1 || minutes > 720 ||
        !/^([01]\d|2[0-3]):[0-5]\d–([01]\d|2[0-3]):[0-5]\d$/.test(block)) {
      throw new Error("Invalid shift block row");
    }
    const qty = {};
    ["goodQty", "ngQty", "testQty"].forEach(function(key) {
      const value = Number(item[key] || 0);
      if (!Number.isInteger(value) || value < 0 || value > 10000000) throw new Error("ยอดผลิตต้องเป็นจำนวนเต็มที่ไม่ติดลบ");
      qty[key] = value;
    });
    const speed = item.machineSpeed == null || item.machineSpeed === "" ? 0 : Number(item.machineSpeed);
    if (!Number.isFinite(speed) || speed < 0) throw new Error("Invalid block machine speed");
    return {
      block: block, start: start, end: end, code: code, minutes: minutes,
      productName: String(item.productName || "").slice(0, 150), partNo: String(item.partNo || "").slice(0, 100),
      machineSpeed: speed, goodQty: qty.goodQty, ngQty: qty.ngQty, testQty: qty.testQty,
      detail: String(item.detail || "").slice(0, 500),
    };
  });
}

function ensureShiftBlockSheet_() {
  const sheet = ensureSheet(SHIFT_BLOCK_SHEET, SHIFT_BLOCK_HEADERS);
  if (sheet.getFrozenRows() < 1) sheet.setFrozenRows(1);
  return sheet;
}

function appendShiftBlockRows_(submissionId, log, rows) {
  const sheet = ensureShiftBlockSheet_();
  const cavity = Number(log.cavityQty || 0) || 1;
  const values = rows.map(function(item) {
    const speedTarget = item.code === "A" && item.machineSpeed > 0 ? Math.round(item.machineSpeed * item.minutes * cavity) : "";
    return [
      submissionId, String(log.date || ""), String(log.shift || ""), String(log.machineId || ""), String(log.machineName || ""), item.block,
      item.start, item.end, item.code, SHIFT_BLOCK_CODE_LABELS[item.code] || "", item.minutes,
      item.productName || String(log.productName || ""), item.partNo || String(log.partNo || ""), String(log.step || "-"),
      item.machineSpeed || Number(log.machineSpeed || 0), cavity,
      item.goodQty, item.ngQty, item.testQty, speedTarget, item.detail, String(log.entryUser || ""), String(log.submittedAt || ""),
      String(log.toolingNo || "").trim(), cleanMoNo_(log.moNo), cleanMoNo_(log.materialCode),
    ];
  });
  const first = sheet.getLastRow() + 1;
  const range = sheet.getRange(first, 1, values.length, SHIFT_BLOCK_HEADERS.length);
  // Keep dates, clock times and the submission stamp as typed text so Sheets does not convert them.
  range.setNumberFormat("@");
  SHIFT_BLOCK_NUMBER_HEADERS.forEach(function(header) {
    sheet.getRange(first, SHIFT_BLOCK_HEADERS.indexOf(header) + 1, values.length, 1).setNumberFormat("0.##");
  });
  range.setValues(values);
}

function deleteShiftBlockRowsBySubmission_(submissionId) {
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  const rows = [];
  ids.forEach(function(row, index) { if (String(row[0]) === String(submissionId)) rows.push(index + 2); });
  rows.reverse().forEach(function(row) { sheet.deleteRow(row); });
  return rows.length;
}

function getShiftBlocks_(params) {
  const machineId = String(params.machineId || "").trim();
  const machineName = String(params.machineName || "").trim().toLowerCase();
  const date = String(params.date || "").trim();
  const shift = String(params.shift || "").trim();
  if ((!machineId && !machineName) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (shift !== "day" && shift !== "night")) {
    throw new Error("Machine, production date and shift are required");
  }
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const width = Math.min(sheet.getLastColumn(), SHIFT_BLOCK_HEADERS.length);
  const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues();
  const result = [];
  values.forEach(function(row) {
    const entry = {};
    headers.forEach(function(header, index) { entry[header] = row[index] || ""; });
    if (formatRecordDate(entry.productionDate) !== date || toOriginalShift(entry.shift) !== toOriginalShift(shift)) return;
    if (machineId && String(entry.machineId) !== machineId && (!machineName || String(entry.machineName).trim().toLowerCase() !== machineName)) return;
    if (!machineId && String(entry.machineName).trim().toLowerCase() !== machineName) return;
    result.push(entry);
  });
  // The edit check compares against the time-sheet entry stamp, so hand that back with each submission.
  const versions = {};
  const ids = {};
  result.forEach(function(entry) { ids[entry.submissionId] = true; });
  const intervalSheet = timeSheetSheet_(TIME_INTERVAL_SHEET);
  if (intervalSheet && intervalSheet.getLastRow() > 1 && Object.keys(ids).length) {
    const stampColumn = TIME_INTERVAL_HEADERS.indexOf("submittedAt") + 1;
    const idValues = intervalSheet.getRange(2, 1, intervalSheet.getLastRow() - 1, 1).getDisplayValues();
    const stampValues = intervalSheet.getRange(2, stampColumn, intervalSheet.getLastRow() - 1, 1).getDisplayValues();
    idValues.forEach(function(row, index) { if (ids[row[0]] && !versions[row[0]]) versions[row[0]] = stampValues[index][0]; });
  }
  result.forEach(function(entry) { entry.version = versions[entry.submissionId] || entry.submittedAt; });
  return result.slice(-500);
}

// Every machine's time records for one shift (2-hour monitor, "all active machines" view):
// rows from the 2-hour block sheet and from the older per-interval sheet, read as shown text.
function getShiftActivity_(params) {
  const date = String(params.date || "").trim();
  const shift = String(params.shift || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (shift !== "day" && shift !== "night")) {
    throw new Error("Production date and shift are required");
  }
  const read = function(name) {
    const sheet = timeSheetSheet_(name);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const width = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues();
    const out = [];
    values.forEach(function(row) {
      const entry = {};
      headers.forEach(function(header, index) { if (header) entry[header] = row[index] || ""; });
      if (formatRecordDate(entry.productionDate) !== date || toOriginalShift(entry.shift) !== toOriginalShift(shift)) return;
      out.push(entry);
    });
    return out.slice(-3000);
  };
  return { blocks: read(SHIFT_BLOCK_SHEET), intervals: read(TIME_INTERVAL_SHEET) };
}

function validateTimeIntervals(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > 120) throw new Error("Invalid time intervals");
  const allowed = { A: true, B: true, C: true, D: true, E: true, F: true, G: true, H: true, X: true, N: true };
  return raw.map(function(item) {
    const start = String(item && item.start || "");
    const end = String(item && item.end || "");
    const code = String(item && item.code || "");
    const minutes = minuteNumber(item && item.minutes);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end) || !allowed[code] || minutes < 1 || minutes > 720) {
      throw new Error("Invalid time interval row");
    }
    const machineSpeed = item.machineSpeed == null || item.machineSpeed === "" ? null : Number(item.machineSpeed);
    if (machineSpeed != null && (!Number.isFinite(machineSpeed) || machineSpeed <= 0)) throw new Error("Invalid interval machine speed");
    return {
      start: start, end: end, code: code, minutes: minutes, detail: String(item.detail || "").slice(0, 500),
      productName: String(item.productName || "").slice(0, 150), partNo: String(item.partNo || "").slice(0, 100),
      machineSpeed: machineSpeed,
    };
  });
}

function timeIntervalSubmissionExists(submissionId) {
  const sheet = ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
  const last = sheet.getLastRow();
  return last > 1 && Boolean(sheet.getRange(2, 1, last - 1, 1).createTextFinder(submissionId).matchEntireCell(true).findNext());
}

function appendTimeIntervals(submissionId, log, intervals) {
  const sheet = ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
  const values = intervals.map(function(item, index) {
    return [
      submissionId, String(log.date || ""), String(log.shift || ""), String(log.machineId || ""),
      String(log.machineName || ""), item.productName || String(log.productName || ""), item.partNo || String(log.partNo || ""),
      String(log.step || "-"), String(log.entryUser || ""), item.start, item.end,
      item.code, item.minutes, item.detail, String(log.submittedAt || ""),
      item.machineSpeed == null ? Number(log.machineSpeed || 0) : item.machineSpeed, Number(log.cavityQty || 0),
      index === 0 ? Number(log.goodQty || 0) : "", index === 0 ? Number(log.ngQty || 0) : "", index === 0 ? Number(log.testQty || 0) : "",
    ];
  });
  const first = sheet.getLastRow() + 1;
  const range = sheet.getRange(first, 1, values.length, TIME_INTERVAL_HEADERS.length);
  // Keep dates, clock times and the submission stamp as typed text so Sheets does not convert them.
  range.setNumberFormat("@");
  TIME_INTERVAL_NUMBER_HEADERS.forEach(function(header) {
    sheet.getRange(first, TIME_INTERVAL_HEADERS.indexOf(header) + 1, values.length, 1).setNumberFormat("0.##");
  });
  range.setValues(values);
}

function getTimeSheetStatus(params) {
  const machineId = String(params.machineId || "").trim();
  const machineName = String(params.machineName || "").trim().toLowerCase();
  const date = String(params.date || "").trim();
  const shift = String(params.shift || "").trim();
  if ((!machineId && !machineName) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || (shift !== "day" && shift !== "night")) {
    throw new Error("Machine, production date and shift are required");
  }
  const sheet = ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const values = sheet.getRange(2, 1, last - 1, TIME_INTERVAL_HEADERS.length).getDisplayValues();
  const result = [];
  values.forEach(function(row) {
    const entry = {};
    TIME_INTERVAL_HEADERS.forEach(function(header, index) { entry[header] = row[index] || ""; });
    if (String(entry.productionDate) !== date || toOriginalShift(entry.shift) !== toOriginalShift(shift)) return;
    if (machineId && String(entry.machineId) !== machineId && (!machineName || String(entry.machineName).trim().toLowerCase() !== machineName)) return;
    if (!machineId && String(entry.machineName).trim().toLowerCase() !== machineName) return;
    result.push(entry);
  });
  return result.slice(-500);
}

function matchesMachineShiftReport_(record, target) {
  if (formatRecordDate(record.date || record.productionDate) !== target.date) return false;
  if (toOriginalShift(record.shift) !== toOriginalShift(target.shift)) return false;
  const wantedId = String(target.machineId || "").trim();
  const wantedName = String(target.machineName || "").trim().toLowerCase();
  const recordId = String(record.machineId || "").trim();
  const recordName = String(record.machineName || "").trim().toLowerCase();
  if (wantedId && recordId) return recordId === wantedId;
  if (wantedId && wantedName) return recordName === wantedName;
  return Boolean(wantedName && recordName === wantedName);
}

function deleteTimeSheetReport_(payload) {
  const user = requireDieSyncUser_(payload.token);
  if (user.role !== "admin") throw new Error("เฉพาะ Administrator เท่านั้นที่ล้างรายงานได้");
  const target = {
    machineId: String(payload.machineId || "").trim(),
    machineName: String(payload.machineName || "").trim(),
    date: String(payload.date || "").trim(),
    shift: String(payload.shift || "").trim(),
  };
  if ((!target.machineId && !target.machineName) || !/^\d{4}-\d{2}-\d{2}$/.test(target.date) || (target.shift !== "day" && target.shift !== "night")) {
    throw new Error("กรุณาระบุเครื่อง วันที่ และกะให้ถูกต้อง");
  }
  if (!target.machineName && target.machineId) {
    const machine = findMachineById(target.machineId);
    if (machine) target.machineName = machine.name;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const book = getWorkbook();
    const logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
    const logValues = logSheet.getDataRange().getValues();
    const logHeaders = logValues[0] || LOG_HEADERS;
    const matchingLogs = [];
    for (let index = 1; index < logValues.length; index += 1) {
      if (!logValues[index].some(function(cell) { return cell !== ""; })) continue;
      const log = rowToObject(logHeaders, logValues[index]);
      if (matchesMachineShiftReport_(log, target)) matchingLogs.push({ row: index + 1, log: log });
    }
    matchingLogs.forEach(function(item) {
      appendSubmitHistory(item.log, "ล้างรายงานเครื่อง/กะโดยผู้ดูแล", {
        sheetName: LOG_SHEET, row: item.row, machineName: target.machineName, productionDate: target.date,
        shift: target.shift, requestedBy: user.username,
      });
    });

    const intervalSheet = ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
    const intervalValues = intervalSheet.getDataRange().getValues();
    const intervalHeaders = intervalValues[0] || TIME_INTERVAL_HEADERS;
    const intervalRows = [];
    for (let index = 1; index < intervalValues.length; index += 1) {
      if (!intervalValues[index].some(function(cell) { return cell !== ""; })) continue;
      const entry = rowToObject(intervalHeaders, intervalValues[index]);
      if (matchesMachineShiftReport_(entry, target)) intervalRows.push(index + 1);
    }

    const machineSheet = findOeeMachineSheet(book, target.machineName, target.machineId);
    const oeeRows = [];
    if (machineSheet && machineSheet.getLastRow() >= OEE_FIRST_DATA_ROW) {
      const layout = getOeeLayout(machineSheet);
      const width = machineSheet.getLastColumn();
      const data = machineSheet.getRange(OEE_FIRST_DATA_ROW, 1, machineSheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, width).getValues();
      data.forEach(function(cells, offset) {
        const candidate = {
          date: cells[layout.date - 1], shift: cells[layout.shift - 1], machineId: target.machineId, machineName: target.machineName,
        };
        if (matchesMachineShiftReport_(candidate, target)) oeeRows.push({ row: OEE_FIRST_DATA_ROW + offset, cells: cells, layout: layout });
      });
    }
    if (!matchingLogs.length && oeeRows.length) {
      oeeRows.forEach(function(item) {
        const cells = item.cells, layout = item.layout;
        const archived = {
          machineId: target.machineId, machineName: target.machineName,
          date: cells[layout.date - 1], shift: cells[layout.shift - 1],
          productName: cells[layout.productName - 1], partNo: cells[layout.partNo - 1],
          step: layout.hasStep ? cells[layout.step - 1] : "-",
          goodQty: cells[layout.goodQty - 1], ngQty: cells[layout.ngQty - 1], testQty: cells[layout.testQty - 1],
          entryUser: "", note: "Archived from OEE machine row " + item.row,
        };
        appendSubmitHistory(archived, "ล้างรายงานเครื่อง/กะโดยผู้ดูแล", {
          sheetName: machineSheet.getName(), row: item.row, requestedBy: user.username,
        });
      });
    }

    function deleteRowsBottomUp(sheet, rows) {
      rows.sort(function(a, b) { return b - a; }).forEach(function(row) { sheet.deleteRow(row); });
    }
    deleteRowsBottomUp(logSheet, matchingLogs.map(function(item) { return item.row; }));
    deleteRowsBottomUp(intervalSheet, intervalRows);
    if (machineSheet) deleteRowsBottomUp(machineSheet, oeeRows.map(function(item) { return item.row; }));
    const blockSheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
    const blockRowsToDelete = [];
    if (blockSheet && blockSheet.getLastRow() > 1) {
      const blockValues = blockSheet.getDataRange().getValues();
      for (let index = 1; index < blockValues.length; index += 1) {
        const entry = rowToObject(blockValues[0], blockValues[index]);
        entry.productionDate = formatRecordDate(entry.productionDate);
        if (matchesMachineShiftReport_(entry, target)) blockRowsToDelete.push(index + 1);
      }
      deleteRowsBottomUp(blockSheet, blockRowsToDelete);
    }
    const toolingShotRows = deleteToolingShotsForShift_(target);

    return {
      machineId: target.machineId, machineName: target.machineName, date: target.date, shift: target.shift,
      deleted: { productionLogs: matchingLogs.length, timeIntervals: intervalRows.length, oeeRows: oeeRows.length, shiftBlockRows: blockRowsToDelete.length, toolingShots: toolingShotRows },
      auditRows: matchingLogs.length || oeeRows.length,
    };
  } finally { lock.releaseLock(); }
}

function updateFormattedOeeRow(log) {
  const sheet = findOeeMachineSheet(getWorkbook(), log.machineName, log.machineId);
  if (!sheet) return appendFormattedOeeRow(log); // makes the machine's tab when it has none
  const layout = getOeeLayout(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow >= OEE_FIRST_DATA_ROW) {
    const width = layout.hasStep ? layout.step : layout.partNo;
    const values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, lastRow - OEE_FIRST_DATA_ROW + 1, width).getValues();
    const wantedKey = buildDuplicateOeeLogKey(Object.assign({}, log, {
      step: layout.hasStep ? log.step : "-",
    }));
    for (let index = 0; index < values.length; index += 1) {
      const cells = values[index];
      const candidate = {
        date: cells[layout.date - 1], shift: cells[layout.shift - 1], machineName: log.machineName,
        partNo: cells[layout.partNo - 1], step: layout.hasStep ? cells[layout.step - 1] : "-",
      };
      if (buildDuplicateOeeLogKey(candidate) !== wantedKey) continue;
      const row = OEE_FIRST_DATA_ROW + index;
      writeOeeInputRow(sheet, layout, row, log, { keepToolingWhenEmpty: true });
      return { sheetName: sheet.getName(), row: row };
    }
  }
  return appendFormattedOeeRow(log);
}

function upsertLog(payload) {
  if (!payload.id) {
    return appendLog(payload);
  }

  const sheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const values = sheet.getDataRange().getValues();
  const idColumn = LOG_HEADERS.indexOf("id") + 1;
  const rowIndex = values.findIndex(function(row, index) {
    return index > 0 && String(row[idColumn - 1]) === String(payload.id);
  });
  const now = new Date();
  const productionDate = formatRecordDate(payload.date) || todayBangkok(now);
  const log = normalizeProductionLogMinuteFields(Object.assign({}, payload, {
    date: productionDate,
    buttonDetails: String(payload.buttonDetails || ""),
    entryUser: String(payload.entryUser || payload.userName || ""),
    recordDate: formatRecordDate(payload.recordDate) || todayBangkok(now),
    recordTime: formatRecordTime(payload.recordTime) || timeBangkok(now),
    submittedAt: formatRecordDateTime(payload.submittedAt) || dateTimeBangkok(now),
    shiftStartAt: payload.shiftStartAt || getShiftStartAt(productionDate, payload.shift),
    shiftEndAt: payload.shiftEndAt || getShiftEndAt(productionDate, payload.shift),
    createdAt: payload.createdAt || now.toISOString(),
    updatedAt: payload.updatedAt || now.toISOString(),
    source: "google-sheet",
  }));
  assertNoDuplicateOeeLog(log, payload.id, false);

  if (rowIndex >= 0) {
    writeSerializedLogRow(sheet, rowIndex + 1, log);
    appendSubmitHistory(log, "แก้ไขรายการบันทึก", { sheetName: LOG_SHEET, row: rowIndex + 1 });
    return log;
  }

  writeSerializedLogRow(sheet, Math.max(sheet.getLastRow() + 1, 2), log);
  appendSubmitHistory(log, "บันทึกยอดใหม่", { sheetName: LOG_SHEET, row: Math.max(sheet.getLastRow(), 2) });
  return log;
}

function getEmployeeMachineStatuses() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(EMPLOYEE_STATUS_CACHE_KEY);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (error) {
      cache.remove(EMPLOYEE_STATUS_CACHE_KEY);
    }
  }
  const sheet = ensureSheet(EMPLOYEE_STATUS_SHEET, EMPLOYEE_STATUS_HEADERS);
  const values = sheet.getDataRange().getValues();
  const now = new Date();
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const item = rowToObject(EMPLOYEE_STATUS_HEADERS, values[i]);
    if (!isVisibleMachineId(item.machineId)) continue;
    if (!isEmployeeMachineStatusFresh(item, now)) continue;
    rows.push(item);
  }
  const sortedRows = rows.sort(function(a, b) {
    return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
  });
  try {
    cache.put(EMPLOYEE_STATUS_CACHE_KEY, JSON.stringify(sortedRows), EMPLOYEE_STATUS_CACHE_SECONDS);
  } catch (error) {
    // Keep realtime reads working even when detailed status text is too large for CacheService.
  }
  return sortedRows;
}

function getEmployeeMachineStatusLastSeenAt(item) {
  const candidates = [
    item.updatedAt,
    item.entryUpdatedAt,
    item.buttonDetailsUpdatedAt,
    item.activeTimerBaseAt,
    item.activeTimerStartedAt,
    item.workStartedAt,
  ];
  for (let i = 0; i < candidates.length; i++) {
    if (!candidates[i]) continue;
    const parsed = new Date(candidates[i]);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function isEmployeeMachineStatusFresh(item, now) {
  if (!item.machineId || item.status !== "active") return false;
  if (!item.activeTimerKey && !item.workStartedAt) return false;

  const lastSeenAt = getEmployeeMachineStatusLastSeenAt(item);
  if (!lastSeenAt || now.getTime() - lastSeenAt.getTime() > EMPLOYEE_STATUS_HEARTBEAT_MAX_AGE_MS) return false;

  if (item.expiresAt) {
    const expiresAt = new Date(item.expiresAt);
    if (!isNaN(expiresAt.getTime()) && expiresAt.getTime() < now.getTime()) return false;
  }
  return true;
}

function auditEmployeeMachineStatuses() {
  const sheet = ensureSheet(EMPLOYEE_STATUS_SHEET, EMPLOYEE_STATUS_HEADERS);
  const values = sheet.getDataRange().getValues();
  const now = new Date();
  const nowIso = now.toISOString();
  const statusColumn = EMPLOYEE_STATUS_HEADERS.indexOf("status") + 1;
  const updatedAtColumn = EMPLOYEE_STATUS_HEADERS.indexOf("updatedAt") + 1;
  const expiresAtColumn = EMPLOYEE_STATUS_HEADERS.indexOf("expiresAt") + 1;
  const checked = Math.max(values.length - 1, 0);
  let cleared = 0;

  for (let i = 1; i < values.length; i++) {
    const item = rowToObject(EMPLOYEE_STATUS_HEADERS, values[i]);
    if (!item.machineId || item.status !== "active") continue;
    if (isEmployeeMachineStatusFresh(item, now)) continue;
    const row = i + 1;
    sheet.getRange(row, statusColumn).setValue("cleared");
    sheet.getRange(row, updatedAtColumn).setValue(nowIso);
    sheet.getRange(row, expiresAtColumn).setValue(nowIso);
    cleared++;
  }

  if (cleared > 0) {
    CacheService.getScriptCache().remove(EMPLOYEE_STATUS_CACHE_KEY);
  }
  return { checked: checked, cleared: cleared, at: nowIso };
}

function upsertEmployeeMachineStatus(payload) {
  const now = new Date();
  const status = {
    machineId: String(payload.machineId || ""),
    machineName: String(payload.machineName || ""),
    date: String(payload.date || ""),
    shift: String(payload.shift || ""),
    productName: String(payload.productName || ""),
    partNo: String(payload.partNo || ""),
    step: String(payload.step || "-"),
    materialOfProduction: String(payload.materialOfProduction || ""),
    userName: String(payload.userName || ""),
    goodQty: nonNegativeNumber(payload.goodQty),
    ngQty: nonNegativeNumber(payload.ngQty),
    testQty: nonNegativeNumber(payload.testQty),
    workMinutes: minuteNumber(payload.workMinutes),
    timeSlots: minuteNumber(payload.timeSlots),
    minutesPerSlot: nonNegativeNumber(payload.minutesPerSlot),
    machineSpeed: nonNegativeNumber(payload.machineSpeed),
    cavityQty: nonNegativeNumber(payload.cavityQty),
    downtimeMinutes: minuteNumber(payload.downtimeMinutes),
    normalMinutes: minuteNumber(payload.normalMinutes),
    changeoverMinutes: minuteNumber(payload.changeoverMinutes),
    inspectionMinutes: minuteNumber(payload.inspectionMinutes),
    equipmentRepairMinutes: minuteNumber(payload.equipmentRepairMinutes),
    moldRepairMinutes: minuteNumber(payload.moldRepairMinutes),
    materialChangeMinutes: minuteNumber(payload.materialChangeMinutes),
    emergencyStopMinutes: minuteNumber(payload.emergencyStopMinutes),
    meetingMinutes: minuteNumber(payload.meetingMinutes),
    plannedStopMinutes: minuteNumber(payload.plannedStopMinutes),
    newModelMinutes: minuteNumber(payload.newModelMinutes),
    note: String(payload.note || ""),
    activeTimerKey: String(payload.activeTimerKey || ""),
    activeTimerLabel: String(payload.activeTimerLabel || ""),
    activeTimerStartedAt: String(payload.activeTimerStartedAt || ""),
    activeTimerBaseAt: String(payload.activeTimerBaseAt || ""),
    activeTimerBaseMinutes: minuteNumber(payload.activeTimerBaseMinutes),
    buttonDetails: String(payload.buttonDetails || ""),
    buttonDetailsUpdatedAt: String(payload.buttonDetailsUpdatedAt || payload.entryUpdatedAt || now.toISOString()),
    workStartedAt: String(payload.workStartedAt || ""),
    entryStartedAt: String(payload.entryStartedAt || ""),
    status: "active",
    entryUpdatedAt: String(payload.entryUpdatedAt || now.toISOString()),
    updatedAt: now.toISOString(),
    expiresAt: String(payload.expiresAt || payload.shiftEndAt || new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString()),
  };
  if (!status.machineId) {
    throw new Error("machineId is required");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const sheet = ensureSheet(EMPLOYEE_STATUS_SHEET, EMPLOYEE_STATUS_HEADERS);
    const values = sheet.getDataRange().getValues();
    let rowIndex = -1;
    let existingStatus = null;
    for (let i = 1; i < values.length; i++) {
      if (String(values[i][0]) === status.machineId) {
        rowIndex = i + 1;
        existingStatus = rowToObject(EMPLOYEE_STATUS_HEADERS, values[i]);
        break;
      }
    }
    if (existingStatus && existingStatus.status === "cleared") {
      const existingUpdatedAt = new Date(existingStatus.updatedAt || existingStatus.expiresAt || "");
      const incomingUpdatedAt = new Date(payload.updatedAt || payload.entryUpdatedAt || payload.savedAt || "");
      if (!isNaN(existingUpdatedAt.getTime()) && !isNaN(incomingUpdatedAt.getTime()) && incomingUpdatedAt.getTime() <= existingUpdatedAt.getTime()) {
        return existingStatus;
      }
    }
    const row = EMPLOYEE_STATUS_HEADERS.map(function(header) {
      return status[header] || "";
    });
    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 1, 1, EMPLOYEE_STATUS_HEADERS.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }
    CacheService.getScriptCache().remove(EMPLOYEE_STATUS_CACHE_KEY);
    return status;
  } finally {
    lock.releaseLock();
  }
}

function clearEmployeeMachineStatus(payload) {
  const machineId = String(payload.machineId || "");
  if (!machineId) return;
  const sheet = ensureSheet(EMPLOYEE_STATUS_SHEET, EMPLOYEE_STATUS_HEADERS);
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]) === machineId) {
      const statusColumn = EMPLOYEE_STATUS_HEADERS.indexOf("status") + 1;
      const nowIso = payload.clearedAt ? String(payload.clearedAt) : new Date().toISOString();
      sheet.getRange(i + 1, statusColumn, 1, 4).setValues([["cleared", "", nowIso, nowIso]]);
      CacheService.getScriptCache().remove(EMPLOYEE_STATUS_CACHE_KEY);
      return;
    }
  }
}

function openProductionOrderWorkbook() {
  if (!PRODUCTION_ORDER_SHEET_ENABLED) {
    throw new Error("Production order sheet integration is disabled");
  }
  return SpreadsheetApp.openById(PRODUCTION_ORDER_SPREADSHEET_ID);
}

function normalizeOrderMachineName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/＃/g, "#")
    .replace(/#\s*(\d+)/g, "$1#")
    .replace(/[^a-z0-9#]/g, "");
}

function normalizeProductionOrderMachineKey(value) {
  const normalized = normalizeOrderMachineName(value);
  const cncMatch = normalized.match(/^(?:cnc)?c?(\d+)$/);
  if (cncMatch && (/^cnc/.test(normalized) || /^c\d+$/.test(normalized))) {
    return "c" + cncMatch[1];
  }
  return normalized.replace(/^cnc(?=c?\d+$)/, "");
}

function getProductionOrderMachineSignature(value) {
  const raw = String(value || "").toLowerCase();
  const cncMatch = raw.match(/(?:cnc\s*-?\s*)?c\s*(\d+)|cnc\s*-?\s*(\d+)/);
  if (cncMatch) return "cnc" + (cncMatch[1] || cncMatch[2]);
  const numberMatch = raw.match(/(\d+)\s*#|#\s*(\d+)/);
  const tonMatch = raw.match(/(\d+)\s*t/);
  if (numberMatch && tonMatch) return (numberMatch[1] || numberMatch[2]) + "#" + tonMatch[1] + "t";
  return normalizeProductionOrderMachineKey(value);
}

function productionOrderMachineMatches(expected, actual) {
  const expectedKey = normalizeProductionOrderMachineKey(expected);
  const actualKey = normalizeProductionOrderMachineKey(actual);
  if (!expectedKey) return true;
  if (!actualKey) return false;
  if (expectedKey === actualKey) return true;
  const expectedSignature = getProductionOrderMachineSignature(expected);
  const actualSignature = getProductionOrderMachineSignature(actual);
  return !!(expectedSignature && actualSignature && expectedSignature === actualSignature);
}

function isReadableProductionOrderSheet(sheet) {
  const name = String(sheet && sheet.getName ? sheet.getName() : "").trim();
  if (!name) return false;
  if (/^[_\.]/.test(name)) return false;
  if (typeof sheet.isSheetHidden === "function" && sheet.isSheetHidden()) return false;
  return true;
}

function shouldReadProductionOrderSheet(sheet) {
  if (!isReadableProductionOrderSheet(sheet)) return false;
  const name = String(sheet.getName()).trim();
  const lowerName = name.toLowerCase();
  const sheetId = typeof sheet.getSheetId === "function" ? sheet.getSheetId() : null;
  if (PRODUCTION_ORDER_SOURCE_SHEET_IDS.indexOf(sheetId) >= 0) return true;
  if (PRODUCTION_ORDER_SOURCE_SHEET_NAMES.indexOf(name) >= 0) return true;
  return PRODUCTION_ORDER_SOURCE_SHEET_KEYWORDS.some(function(keyword) {
    return lowerName.indexOf(String(keyword).toLowerCase()) >= 0;
  });
}

function getProductionOrderSourceSheets(book) {
  const sheets = book.getSheets().filter(isReadableProductionOrderSheet);
  const selected = [];
  const seen = {};
  function addSheet(sheet) {
    const key = String(typeof sheet.getSheetId === "function" ? sheet.getSheetId() : sheet.getName());
    if (seen[key]) return;
    seen[key] = true;
    selected.push(sheet);
  }

  sheets.forEach(function(sheet) {
    const sheetId = typeof sheet.getSheetId === "function" ? sheet.getSheetId() : null;
    if (PRODUCTION_ORDER_SOURCE_SHEET_IDS.indexOf(sheetId) >= 0) addSheet(sheet);
  });
  if (selected.length) return selected;

  sheets.forEach(function(sheet) {
    const name = String(sheet.getName()).trim();
    if (PRODUCTION_ORDER_SOURCE_SHEET_NAMES.indexOf(name) >= 0) addSheet(sheet);
  });
  if (selected.length) return selected;

  sheets.forEach(function(sheet) {
    const lowerName = String(sheet.getName()).toLowerCase();
    const hasKeyword = PRODUCTION_ORDER_SOURCE_SHEET_KEYWORDS.some(function(keyword) {
      return lowerName.indexOf(String(keyword).toLowerCase()) >= 0;
    });
    if (hasKeyword) addSheet(sheet);
  });
  if (selected.length) return selected;

  sheets.forEach(function(sheet) {
    if (looksLikeProductionOrderSourceSheet(sheet)) addSheet(sheet);
  });

  return selected;
}

function looksLikeProductionOrderSourceSheet(sheet) {
  try {
    if (!isReadableProductionOrderSheet(sheet)) return false;
    const lastRow = Math.min(sheet.getLastRow(), 120);
    const lastColumn = Math.min(sheet.getLastColumn(), PRODUCTION_ORDER_READ_MAX_COLUMNS);
    if (lastRow < 2 || lastColumn < 6) return false;
    const values = sheet.getRange(1, 1, lastRow, lastColumn).getDisplayValues();
    return !!findFixedProductionOrderTable(values);
  } catch (error) {
    console.warn("Unable to inspect production order sheet", sheet.getName(), error);
    return false;
  }
}

function normalizeProductionOrderHeader(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\r?\n/g, " ")
    .replace(/[()（）]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectProductionOrderColumns(headers) {
  const columns = {
    openedDate: -1,
    status: -1,
    machineName: -1,
    orderNo: -1,
    productName: -1,
    partNo: -1,
    step: -1,
    rmNo: -1,
    orderQty: -1,
    remainingQty: -1,
    producedQty: -1,
    ngRework: -1,
    dailyTarget: -1,
    usedHours: -1,
    startDate: -1,
    endDate: -1,
    resumeDate: -1,
  };
  for (let index = 0; index < headers.length; index++) {
    const header = normalizeProductionOrderHeader(headers[index]);
    if (!header) continue;
    if (header.indexOf("running") >= 0 || header.indexOf("เวลาเริ่ม") >= 0) columns.openedDate = index;
    else if (header.indexOf("สถานะ") >= 0 || header.indexOf("ลำดับ") >= 0 || header.indexOf("status") >= 0) columns.status = index;
    else if (header.indexOf("machine no") >= 0 || header === "machine") columns.machineName = index;
    else if (header.indexOf("order no") >= 0 || header.indexOf("order number") >= 0 || header === "order") columns.orderNo = index;
    else if (header.indexOf("part name") >= 0 || header.indexOf("product name") >= 0) columns.productName = index;
    else if (header.indexOf("part no") >= 0 || header.indexOf("part number") >= 0) columns.partNo = index;
    else if (header === "step" || header.indexOf("step") >= 0) columns.step = index;
    else if (header.indexOf("tooling") >= 0 || header.indexOf("rm no") >= 0 || header.indexOf("material") >= 0) columns.rmNo = index;
    else if (header.indexOf("order production") >= 0 || header.indexOf("order qty") >= 0) columns.orderQty = index;
    else if (header.indexOf("order remaining") >= 0 || header.indexOf("remaining") >= 0) columns.remainingQty = index;
    else if (header.indexOf("order actual") >= 0 || header.indexOf("actual") >= 0) columns.producedQty = index;
    else if (header.indexOf("qc") >= 0 || header.indexOf("ng") >= 0) columns.ngRework = index;
    else if (header.indexOf("qty/hr") >= 0 || header.indexOf("กำลังผลิต") >= 0) columns.dailyTarget = index;
    else if (header.indexOf("(hr)") >= 0 || header.indexOf("เวลาที่ใช้") >= 0) columns.usedHours = index;
    else if (header.indexOf("เริ่มตามคิว") >= 0 || header.indexOf("queue") >= 0) columns.startDate = index;
    else if (header.indexOf("วัน/เวลาจบ") >= 0 || header.indexOf("finish") >= 0 || header.indexOf("end") >= 0) columns.endDate = index;
    else if (header.indexOf("resume") >= 0 || header.indexOf("เริ่มเดินต่อ") >= 0) columns.resumeDate = index;
  }
  return columns;
}

function compactProductionOrderHeader(value) {
  return normalizeProductionOrderHeader(value)
    .replace(/[(){}\[\].:;,_\-\/\\]/g, " ")
    .replace(/\s+/g, "");
}

function productionOrderHeaderMatches(header, compact, tokens) {
  return tokens.some(function(token) {
    const normalized = normalizeProductionOrderHeader(token).replace(/[(){}\[\].:;,_\-\/\\]/g, " ").replace(/\s+/g, " ").trim();
    const compactToken = normalized.replace(/\s+/g, "");
    return (normalized && header.indexOf(normalized) >= 0) || (compactToken && compact.indexOf(compactToken) >= 0);
  });
}

function detectProductionOrderColumns(headers) {
  const columns = {
    openedDate: -1,
    status: -1,
    machineName: -1,
    orderNo: -1,
    productName: -1,
    partNo: -1,
    step: -1,
    rmNo: -1,
    orderQty: -1,
    remainingQty: -1,
    producedQty: -1,
    ngRework: -1,
    dailyTarget: -1,
    usedHours: -1,
    startDate: -1,
    endDate: -1,
    resumeDate: -1,
  };
  for (let index = 0; index < headers.length; index++) {
    const header = normalizeProductionOrderHeader(headers[index]).replace(/[(){}\[\].:;,_\-\/\\]/g, " ").replace(/\s+/g, " ").trim();
    const compact = compactProductionOrderHeader(headers[index]);
    if (!header) continue;
    if (productionOrderHeaderMatches(header, compact, ["running", "วัน เวลาเริ่ม", "เวลาเริ่ม"])) columns.openedDate = index;
    else if (productionOrderHeaderMatches(header, compact, ["status", "สถานะ", "ลำดับงาน", "ลำดับ"])) columns.status = index;
    else if (productionOrderHeaderMatches(header, compact, ["machine no", "machine", "m/c", "mc", "เครื่อง"])) columns.machineName = index;
    else if (
      productionOrderHeaderMatches(header, compact, ["order no", "order number", "เลขออเดอร์"]) &&
      !productionOrderHeaderMatches(header, compact, ["order production", "order remaining", "order actual"])
    ) columns.orderNo = index;
    else if (productionOrderHeaderMatches(header, compact, ["part name", "product name", "ชื่อชิ้นงาน", "รุ่น"])) columns.productName = index;
    else if (productionOrderHeaderMatches(header, compact, ["part no", "part number"])) columns.partNo = index;
    else if (productionOrderHeaderMatches(header, compact, ["step", "ขั้นตอน"])) columns.step = index;
    else if (productionOrderHeaderMatches(header, compact, ["tooling no", "tooling", "rm no", "material"])) columns.rmNo = index;
    else if (productionOrderHeaderMatches(header, compact, ["order production", "order qty", "production qty", "ยอดสั่งซื้อ"])) columns.orderQty = index;
    else if (productionOrderHeaderMatches(header, compact, ["order remaining", "remaining qty", "remaining"])) columns.remainingQty = index;
    else if (productionOrderHeaderMatches(header, compact, ["order actual", "actual qty", "actual", "ยอดการผลิต"])) columns.producedQty = index;
    else if (productionOrderHeaderMatches(header, compact, ["qc/ng", "ng/rework", "ng rework"]) || (compact.indexOf("qc") >= 0 && compact.indexOf("ng") >= 0)) columns.ngRework = index;
    else if (productionOrderHeaderMatches(header, compact, ["qty/hr", "target/hr", "กำลังผลิต"])) columns.dailyTarget = index;
    else if (productionOrderHeaderMatches(header, compact, ["used hr", "time hr", "เวลาที่ใช้"])) columns.usedHours = index;
    else if (productionOrderHeaderMatches(header, compact, ["queue", "เริ่มตามคิว"])) columns.startDate = index;
    else if (productionOrderHeaderMatches(header, compact, ["finish", "end", "วัน เวลาจบ", "จบ", "เสร็จ"])) columns.endDate = index;
    else if (productionOrderHeaderMatches(header, compact, ["resume", "เริ่มเดินต่อ"])) columns.resumeDate = index;
  }
  return columns;
}

function findProductionOrderHeader(values) {
  const scanRows = Math.min(values.length, 80);
  let best = null;
  let bestScore = 0;
  for (let rowIndex = 0; rowIndex < scanRows; rowIndex++) {
    const columns = detectProductionOrderColumns(values[rowIndex] || []);
    const score = [
      columns.machineName,
      columns.orderNo,
      columns.productName,
      columns.partNo,
      columns.remainingQty,
      columns.dailyTarget,
    ].filter(function(columnIndex) {
      return columnIndex >= 0;
    }).length;
    if (columns.machineName >= 0 && columns.orderNo >= 0 && (columns.productName >= 0 || columns.partNo >= 0) && score > bestScore) {
      best = { rowIndex, columns };
      bestScore = score;
    }
  }
  return best;
}

function getFixedProductionOrderColumns() {
  return {
    openedDate: 0,
    status: 1,
    machineName: 2,
    orderNo: 3,
    productName: 4,
    partNo: 5,
    step: 6,
    rmNo: 7,
    orderQty: 8,
    remainingQty: 9,
    producedQty: 10,
    ngRework: 11,
    dailyTarget: 12,
    usedHours: 13,
    startDate: 14,
    endDate: 15,
    resumeDate: 16,
  };
}

function compactProductionOrderHeaderText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\r?\n/g, " ")
    .replace(/[^a-z0-9ก-๙#]+/g, "");
}

function isFixedProductionOrderHeaderRow(row) {
  const values = row || [];
  const text = compactProductionOrderHeaderText(values.slice(0, 24).join(" "));
  const machineCell = compactProductionOrderHeaderText(values[2] || "");
  const orderCell = compactProductionOrderHeaderText(values[3] || "");
  const productCell = compactProductionOrderHeaderText(values[4] || "");
  const partCell = compactProductionOrderHeaderText(values[5] || "");
  const fixedColumnsLookRight = machineCell.indexOf("machineno") >= 0
    && orderCell.indexOf("orderno") >= 0
    && (productCell.indexOf("partname") >= 0 || productCell.indexOf("product") >= 0)
    && partCell.indexOf("partno") >= 0;
  const hasCoreHeaders = text.indexOf("machineno") >= 0
    && text.indexOf("orderno") >= 0
    && (text.indexOf("partno") >= 0 || text.indexOf("partname") >= 0 || text.indexOf("product") >= 0);
  const hasOrderAmount = text.indexOf("orderremaining") >= 0
    || text.indexOf("remaining") >= 0
    || text.indexOf("orderproduction") >= 0
    || text.indexOf("orderactual") >= 0;
  return fixedColumnsLookRight || (hasCoreHeaders && hasOrderAmount);
}

function isFixedProductionOrderDataRow(row) {
  const machineName = String((row && row[2]) || "").trim();
  const orderNo = String((row && row[3]) || "").trim();
  const productName = String((row && row[4]) || "").trim();
  const partNo = String((row && row[5]) || "").trim();
  if (!machineName || /^machine\s*no\.?$/i.test(machineName)) return false;
  if (!orderNo && !productName && !partNo) return false;
  const machineKey = normalizeProductionOrderMachineKey(machineName);
  if (/^(?:cnc\s*-?\s*)?c\s*\d+$/i.test(machineName) || /^cnc\s*-?\s*\d+$/i.test(machineName)) return true;
  if (/^c\d+$/.test(machineKey) || /^cnc\d+$/.test(machineKey)) return true;
  return /#|ocp|mhs|std|gtx|bending|sw|rv|rw|cnc|spot|tapping/i.test(machineName);
}

function findFixedProductionOrderTable(values) {
  const scanRows = Math.min(values.length, 80);
  for (let rowIndex = 0; rowIndex < scanRows; rowIndex++) {
    if (isFixedProductionOrderHeaderRow(values[rowIndex])) {
      return { rowIndex, columns: getFixedProductionOrderColumns(), source: "fixed" };
    }
  }
  for (let rowIndex = 0; rowIndex < values.length; rowIndex++) {
    if (isFixedProductionOrderDataRow(values[rowIndex])) {
      return {
        rowIndex: Math.max(0, rowIndex - 1),
        columns: getFixedProductionOrderColumns(),
        source: "fixed",
      };
    }
  }
  return null;
}

function getProductionOrderDisplayValue(row, columns, key) {
  const column = columns[key];
  return column >= 0 ? String(row[column] || "").trim() : "";
}

function cleanProductionOrderText(value) {
  const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return text === "-" ? "" : text;
}

function isExternalProductionOrderCompleted(status) {
  const text = String(status || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return false;
  const activeTokens = [
    "running",
    "hold",
    "waiting",
    "awaiting",
    "pending",
    "wip",
    "set machine",
    "repair",
    "rework",
    "tooling",
    "กำลัง",
    "ค้าง",
    "รอ",
    "ปกติ",
  ];
  if (activeTokens.some(function(token) { return text.indexOf(token) >= 0; })) return false;
  return ["complete", "completed", "done", "finished", "closed", "ผลิตเสร็จ", "เสร็จ", "จบ"].some(function(token) {
    return text.indexOf(token) >= 0;
  });
}

function parseProductionOrderSequence(status, fallback) {
  const match = String(status || "").match(/(?:^|\s|#)(\d{1,3})(?=\s|\.|-|$)/);
  return match ? Number(match[1]) : fallback;
}

function compareExternalProductionOrders(left, right) {
  const leftNo = Number(left.no || 0);
  const rightNo = Number(right.no || 0);
  if (leftNo !== rightNo) return leftNo - rightNo;
  return Number(left.rowNumber || 0) - Number(right.rowNumber || 0);
}

function getProductionOrderSheet(machineName, machineId) {
  if (!PRODUCTION_ORDER_WRITEBACK_ENABLED) {
    throw new Error("Production order writeback is disabled");
  }
  const book = openProductionOrderWorkbook();
  const foundSheet = findProductionOrderSheet(book, machineName, machineId);
  if (foundSheet) return foundSheet;
  const sheetName = String(machineName || machineId || "Production Orders").slice(0, 90);
  const sheet = book.insertSheet(sheetName);
  ensureProductionOrderLayout(sheet);
  return sheet;
}

function findProductionOrderSheet(book, machineName, machineId) {
  const target = normalizeOrderMachineName(machineName || machineId);
  const cncTarget = target && target.length <= 3 ? "cnc" + target : "";
  const sheets = book.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    const normalized = normalizeOrderMachineName(sheets[i].getName());
    if (normalized === target || (cncTarget && normalized === cncTarget)) return sheets[i];
  }
  for (let i = 0; i < sheets.length; i++) {
    const normalized = normalizeOrderMachineName(sheets[i].getName());
    if ((target && normalized.indexOf(target) >= 0) || (cncTarget && normalized.indexOf(cncTarget) >= 0)) return sheets[i];
  }
  return null;
}

function ensureProductionOrderLayout(sheet) {
  if (!PRODUCTION_ORDER_WRITEBACK_ENABLED) return;
  ensureSheetSize(sheet, 3, Math.max(PRODUCTION_ORDER_HEADERS.length, 30));
  const current = sheet.getRange(1, 1, 1, PRODUCTION_ORDER_HEADERS.length).getValues()[0];
  const hasHeader = current.some(function(value) {
    return String(value || "").trim();
  });
  if (!hasHeader) {
    sheet.getRange(1, 1, 1, PRODUCTION_ORDER_HEADERS.length).setValues([PRODUCTION_ORDER_HEADERS]);
    sheet.getRange(2, 23, 1, 7).setValues([["Min", "Blance", "Max", "1", "2", "3", "4"]]);
    sheet.setFrozenRows(2);
    sheet.getRange(1, 1, 2, PRODUCTION_ORDER_HEADERS.length).setFontWeight("bold").setBackground("#fbbf24").setFontColor("#111827");
  }
}

function getProductionOrders(params) {
  const book = openProductionOrderWorkbook();
  return readProductionOrdersFromWorkbook(book, params || {});
}

function readProductionOrdersFromWorkbook(book, params) {
  const expectedMachine = String((params && (params.machineName || params.machineId)) || "");
  const shouldFilterMachine = !!normalizeOrderMachineName(expectedMachine);
  const orders = [];
  const sheets = getProductionOrderSourceSheets(book);
  for (let sheetIndex = 0; sheetIndex < sheets.length; sheetIndex++) {
    const sheet = sheets[sheetIndex];
    if (!isReadableProductionOrderSheet(sheet)) continue;
    const lastRow = Math.min(sheet.getLastRow(), PRODUCTION_ORDER_MAX_ROWS + 20);
    const lastColumn = Math.min(sheet.getLastColumn(), PRODUCTION_ORDER_READ_MAX_COLUMNS);
    if (lastRow < 2 || lastColumn < 4) continue;
    const values = sheet.getRange(1, 1, lastRow, lastColumn).getDisplayValues();
    const detected = findFixedProductionOrderTable(values);
    if (!detected) continue;
    const columns = detected.columns;
    if (columns.machineName < 0 || columns.orderNo < 0 || (columns.productName < 0 && columns.partNo < 0)) continue;
    let lastMachineName = "";
    for (let rowIndex = detected.rowIndex + 1; rowIndex < values.length; rowIndex++) {
      const row = values[rowIndex];
      if (detected.source === "fixed") {
        const hasOrderIdentity = ["orderNo", "productName", "partNo"].some(function(key) {
          return String(getProductionOrderDisplayValue(row, columns, key) || "").trim();
        });
        if (!hasOrderIdentity) continue;
        const fixedMachineName = getProductionOrderDisplayValue(row, columns, "machineName");
        if (fixedMachineName && !isFixedProductionOrderDataRow(row)) continue;
      }
      const rawMachineName = getProductionOrderDisplayValue(row, columns, "machineName");
      if (rawMachineName) lastMachineName = rawMachineName;
      const machineName = rawMachineName || lastMachineName || sheet.getName();
      if (shouldFilterMachine && !productionOrderMachineMatches(expectedMachine, machineName)) continue;
      const orderNo = cleanProductionOrderText(getProductionOrderDisplayValue(row, columns, "orderNo"));
      const productName = cleanProductionOrderText(getProductionOrderDisplayValue(row, columns, "productName"));
      const partNo = cleanProductionOrderText(getProductionOrderDisplayValue(row, columns, "partNo"));
      if (![orderNo, productName, partNo].some(function(value) { return String(value || "").trim(); })) continue;
      const displayProductName = productName || partNo || orderNo;
      const status = getProductionOrderDisplayValue(row, columns, "status");
      if (isExternalProductionOrderCompleted(status)) continue;
      const remainingQtyText = getProductionOrderDisplayValue(row, columns, "remainingQty");
      const remainingQtyRaw = String(remainingQtyText || "").trim();
      const hasRemainingQty = remainingQtyRaw !== "" && remainingQtyRaw !== "-";
      const remainingQty = numberValue(remainingQtyRaw.replace(/,/g, ""));
      const orderQtyValue = numberValue(String(getProductionOrderDisplayValue(row, columns, "orderQty") || "").replace(/,/g, ""));
      const producedQty = numberValue(String(getProductionOrderDisplayValue(row, columns, "producedQty") || "").replace(/,/g, ""));
      if (hasRemainingQty && remainingQty <= 0 && orderQtyValue > 0 && producedQty >= orderQtyValue) continue;
      if (!hasRemainingQty && orderQtyValue > 0 && producedQty >= orderQtyValue) continue;
      const displayOrderQty = hasRemainingQty && remainingQty > 0 ? remainingQty : orderQtyValue;
      const sequence = parseProductionOrderSequence(status, orders.length + 1);
      orders.push({
        rowNumber: rowIndex + 1,
        sourceSheetName: sheet.getName(),
        machineId: machineName,
        machineName,
        no: String(sequence || ""),
        openedDate: getProductionOrderDisplayValue(row, columns, "openedDate"),
        orderNo,
        productName: displayProductName,
        partNo,
        rmNo: getProductionOrderDisplayValue(row, columns, "rmNo"),
        orderQty: displayOrderQty,
        remainingQty: hasRemainingQty ? remainingQty : "",
        unit: "PCS",
        dueDate: "",
        shift: "",
        step: getProductionOrderDisplayValue(row, columns, "step") || "-",
        kpi85: "",
        dailyTarget: numberValue(String(getProductionOrderDisplayValue(row, columns, "dailyTarget") || "").replace(/,/g, "")),
        expectedDoneDate: "",
        expectedDoneTime: "",
        startDate: getProductionOrderDisplayValue(row, columns, "startDate"),
        endDate: getProductionOrderDisplayValue(row, columns, "endDate"),
        producedQty,
        readyForPainting: "",
        backlogQty: "",
        ngRework: numberValue(String(getProductionOrderDisplayValue(row, columns, "ngRework") || "").replace(/,/g, "")),
        status,
        progress: "",
        stock: orderQtyValue,
      });
    }
  }
  orders.sort(compareExternalProductionOrders);
  return orders.slice(0, PRODUCTION_ORDER_MAX_ROWS);
}

function readProductionOrdersFromSheet(sheet, machineId) {
  const lastRow = Math.max(sheet.getLastRow(), 2);
  if (lastRow < 3) return [];
  const rowCount = Math.min(lastRow - 2, PRODUCTION_ORDER_MAX_ROWS);
  const values = sheet.getRange(3, 1, rowCount, PRODUCTION_ORDER_HEADERS.length).getDisplayValues();
  const orders = [];
  for (let index = 0; index < values.length; index++) {
    const row = values[index];
    const hasOrder = [row[2], row[3], row[4], row[6], row[20]].some(function(value) {
      return String(value || "").trim();
    });
    if (!hasOrder) continue;
    orders.push({
      rowNumber: index + 3,
      machineId: machineId,
      machineName: sheet.getName(),
      no: String(row[0] || ""),
      openedDate: String(row[1] || ""),
      orderNo: String(row[2] || ""),
      productName: String(row[3] || ""),
      partNo: String(row[4] || ""),
      rmNo: String(row[5] || ""),
      orderQty: numberValue(String(row[6] || "").replace(/,/g, "")),
      unit: String(row[7] || ""),
      dueDate: String(row[8] || ""),
      shift: String(row[9] || ""),
      kpi85: numberValue(String(row[10] || "").replace(/,/g, "")),
      dailyTarget: numberValue(String(row[11] || "").replace(/,/g, "")),
      expectedDoneDate: String(row[12] || ""),
      expectedDoneTime: String(row[13] || ""),
      startDate: String(row[14] || ""),
      endDate: String(row[15] || ""),
      producedQty: numberValue(String(row[16] || "").replace(/,/g, "")),
      readyForPainting: numberValue(String(row[17] || "").replace(/,/g, "")),
      backlogQty: numberValue(String(row[18] || "").replace(/,/g, "")),
      ngRework: numberValue(String(row[19] || "").replace(/,/g, "")),
      status: String(row[20] || ""),
      progress: String(row[21] || ""),
      stock: String(row[22] || ""),
    });
  }
  return orders;
}

function isCompletedProductionOrder(order) {
  const status = String(order && order.status || "").trim().toLowerCase();
  return status.indexOf("complete") >= 0 ||
    status.indexOf("done") >= 0 ||
    status.indexOf("finished") >= 0 ||
    status.indexOf("closed") >= 0 ||
    status.indexOf("cancelled") >= 0 ||
    status.indexOf("canceled") >= 0 ||
    status.indexOf("จบ") >= 0 ||
    status.indexOf("เสร็จ") >= 0 ||
    status.indexOf("ยกเลิก") >= 0;
}

function getProductionOrderSummaries() {
  const book = openProductionOrderWorkbook();
  const machines = getMachines();
  const allOrders = readProductionOrdersFromWorkbook(book, {});
  const summaries = machines.map(function(machine) {
    const orders = allOrders
      .filter(function(order) {
        return productionOrderMachineMatches(machine.name, order.machineName) ||
          productionOrderMachineMatches(machine.id, order.machineName);
      })
      .sort(function(left, right) {
        const leftNo = parseProductionOrderNumber(left.no);
        const rightNo = parseProductionOrderNumber(right.no);
        if (leftNo > 0 && rightNo > 0 && leftNo !== rightNo) return leftNo - rightNo;
        if (leftNo > 0 && rightNo <= 0) return -1;
        if (rightNo > 0 && leftNo <= 0) return 1;
        return Number(left.rowNumber || 0) - Number(right.rowNumber || 0);
      });
    return {
      machineId: machine.id,
      machineName: machine.name,
      pendingCount: orders.length,
      pendingOrders: orders.slice(0, 3).map(function(order) {
        return {
          rowNumber: order.rowNumber,
          no: order.no,
          orderNo: order.orderNo,
          productName: order.productName,
          partNo: order.partNo,
          orderQty: order.orderQty,
          remainingQty: order.remainingQty,
          unit: order.unit || "PCS",
          dueDate: order.dueDate,
          sequence: parseProductionOrderNumber(order.no),
          status: order.status,
        };
      }),
    };
  });
  return summaries;
}

function findNextProductionOrderRow(sheet) {
  const lastRow = Math.max(sheet.getLastRow(), 2);
  if (lastRow < 3) return 3;
  const values = sheet.getRange(3, 1, lastRow - 2, 6).getValues();
  for (let index = 0; index < values.length; index++) {
    const isEmpty = values[index].every(function(value) {
      return String(value || "").trim() === "";
    });
    if (isEmpty) return index + 3;
  }
  return lastRow + 1;
}

function upsertProductionOrder(payload) {
  if (!PRODUCTION_ORDER_WRITEBACK_ENABLED) {
    throw new Error("Production order writeback is disabled");
  }
  const machineName = String(payload.machineName || "");
  const machineId = String(payload.machineId || "");
  const sheet = getProductionOrderSheet(machineName, machineId);
  ensureProductionOrderLayout(sheet);
  const lastRow = Math.max(sheet.getLastRow(), 2);
  const rowNumber = Number(payload.rowNumber || 0);
  const targetRow = rowNumber >= 3 && rowNumber <= Math.max(lastRow + 1, 3) ? rowNumber : findNextProductionOrderRow(sheet);
  ensureSheetSize(sheet, targetRow, Math.max(PRODUCTION_ORDER_HEADERS.length, 30));
  const currentNo = String(sheet.getRange(targetRow, 1).getDisplayValue() || "");
  const nextNo = String(payload.no == null ? currentNo : payload.no);
  const currentUnit = String(sheet.getRange(targetRow, 8).getDisplayValue() || "");
  const row = [
    nextNo,
    String(payload.openedDate || sheet.getRange(targetRow, 2).getDisplayValue() || Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd")),
    String(payload.orderNo || ""),
    String(payload.productName || ""),
    String(payload.partNo || ""),
    String(payload.rmNo || payload.materialOfProduction || ""),
    numberValue(payload.orderQty || 0) || "",
    String(payload.unit || currentUnit || "pcs"),
    String(payload.dueDate || ""),
    String(payload.shift || ""),
    numberValue(payload.kpi85 || 0) || "",
    numberValue(payload.dailyTarget || 0) || "",
    String(payload.expectedDoneDate || ""),
    String(payload.expectedDoneTime || ""),
    String(payload.startDate || ""),
    String(payload.endDate || ""),
    numberValue(payload.producedQty || 0) || "",
    numberValue(payload.readyForPainting || 0) || "",
    numberValue(payload.backlogQty || 0) || "",
    numberValue(payload.ngRework || 0) || "",
    String(payload.status || ""),
    String(payload.progress || ""),
    String(payload.stock || ""),
  ];
  sheet.getRange(targetRow, 1, 1, row.length).setValues([row]);
  return getProductionOrders({ machineId: machineId, machineName: sheet.getName() }).filter(function(order) {
    return Number(order.rowNumber || 0) === targetRow;
  })[0] || {
    rowNumber: targetRow,
    machineId: machineId,
    machineName: sheet.getName(),
    orderNo: String(payload.orderNo || ""),
    productName: String(payload.productName || ""),
    partNo: String(payload.partNo || ""),
  };
}

function reorderProductionOrder(payload) {
  if (!PRODUCTION_ORDER_WRITEBACK_ENABLED) {
    throw new Error("Production order writeback is disabled");
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const machineName = String(payload.machineName || "");
    const machineId = String(payload.machineId || "");
    const sheet = getProductionOrderSheet(machineName, machineId);
    ensureProductionOrderLayout(sheet);
    const requestedSequence = parseProductionOrderNumber(payload.no);
    if (requestedSequence <= 0) {
      return upsertProductionOrder(payload);
    }

    const rowNumber = Number(payload.rowNumber || 0);
    const lastRow = Math.max(sheet.getLastRow(), 2);
    const targetRow = rowNumber >= 3 && rowNumber <= Math.max(lastRow + 1, 3) ? rowNumber : findNextProductionOrderRow(sheet);
    const orders = readProductionOrdersFromSheet(sheet, machineId).filter(function(order) {
      return !isCompletedProductionOrder(order);
    });
    const currentOrder = orders.filter(function(order) {
      return Number(order.rowNumber || 0) === targetRow;
    })[0];
    const previousSequence = currentOrder ? parseProductionOrderNumber(currentOrder.no) : 0;

    orders.forEach(function(order) {
      const orderRow = Number(order.rowNumber || 0);
      if (orderRow === targetRow) return;
      const sequence = parseProductionOrderNumber(order.no);
      if (sequence <= 0) return;
      let nextSequence = sequence;
      if (previousSequence > 0 && requestedSequence > previousSequence) {
        if (sequence > previousSequence && sequence <= requestedSequence) nextSequence = sequence - 1;
      } else if (sequence >= requestedSequence && (previousSequence <= 0 || sequence < previousSequence)) {
        nextSequence = sequence + 1;
      }
      if (nextSequence !== sequence) {
        sheet.getRange(orderRow, PRODUCTION_ORDER_COLUMNS.no).setValue(String(nextSequence));
      }
    });

    return upsertProductionOrder(Object.assign({}, payload, {
      rowNumber: targetRow,
      no: String(requestedSequence),
    }));
  } finally {
    lock.releaseLock();
  }
}

function parseProductionOrderNumber(value) {
  const text = String(value || "").replace(/,/g, "").replace(/[^\d.-]/g, "");
  return numberValue(text);
}

function setProductionOrderCell(sheet, row, column, value, options) {
  const cell = sheet.getRange(row, column);
  if (options && options.keepFormula && String(cell.getFormula() || "").trim()) return;
  cell.setValue(value);
}

function findProductionOrderRowForLog(sheet, log) {
  const requestedRow = Number(log.productionOrderRowNumber || 0);
  if (requestedRow >= 3 && requestedRow <= sheet.getMaxRows()) return requestedRow;

  const lastRow = Math.max(sheet.getLastRow(), 2);
  if (lastRow < 3) return 0;
  const values = sheet.getRange(3, 1, Math.min(lastRow - 2, PRODUCTION_ORDER_MAX_ROWS), PRODUCTION_ORDER_HEADERS.length).getDisplayValues();
  const orderNo = normalizeLookup(log.productionOrderNo || "");
  const productName = normalizeLookup(log.productName || "");
  const partNo = normalizeLookup(log.partNo || "");
  const activeStatuses = ["", "กำลังผลิต", "รอผลิต", "pending", "inprogress", "in progress"];

  if (orderNo) {
    for (let index = 0; index < values.length; index++) {
      if (normalizeLookup(values[index][PRODUCTION_ORDER_COLUMNS.orderNo - 1]) === orderNo) return index + 3;
    }
  }

  for (let index = 0; index < values.length; index++) {
    const row = values[index];
    const rowProduct = normalizeLookup(row[PRODUCTION_ORDER_COLUMNS.productName - 1]);
    const rowPart = normalizeLookup(row[PRODUCTION_ORDER_COLUMNS.partNo - 1]);
    const rowStatus = normalizeLookup(row[PRODUCTION_ORDER_COLUMNS.status - 1]);
    if (rowProduct !== productName || rowPart !== partNo) continue;
    if (activeStatuses.indexOf(rowStatus) >= 0) return index + 3;
  }

  return 0;
}

function updateProductionOrderProgressFromLog(log) {
  try {
    if (!PRODUCTION_ORDER_WRITEBACK_ENABLED) return null;
    if (!log || (!log.productionOrderRowNumber && !log.productionOrderNo)) return null;
    const goodQty = numberValue(log.goodQty);
    if (goodQty <= 0) return null;

    const sheet = getProductionOrderSheet(log.machineName || "", log.machineId || "");
    ensureProductionOrderLayout(sheet);
    const targetRow = findProductionOrderRowForLog(sheet, log);
    if (!targetRow) return null;

    const row = sheet.getRange(targetRow, 1, 1, PRODUCTION_ORDER_HEADERS.length).getDisplayValues()[0];
    const orderQty = parseProductionOrderNumber(row[PRODUCTION_ORDER_COLUMNS.orderQty - 1]) || numberValue(log.productionOrderQty);
    if (orderQty <= 0) return null;

    const currentProduced = parseProductionOrderNumber(row[PRODUCTION_ORDER_COLUMNS.producedQty - 1]);
    const currentNg = parseProductionOrderNumber(row[PRODUCTION_ORDER_COLUMNS.ngRework - 1]);
    const nextProduced = roundNumber(currentProduced + goodQty);
    const nextNg = roundNumber(currentNg + numberValue(log.ngQty));
    const backlog = Math.max(roundNumber(orderQty - nextProduced), 0);
    const progressPercent = Math.min(roundNumber((nextProduced / orderQty) * 100), 100);
    const completed = nextProduced >= orderQty;
    const submittedDate = formatRecordDate(log.submittedAt) || formatRecordDate(log.date) || todayBangkok(new Date());
    const productionDate = formatRecordDate(log.date) || submittedDate;

    if (!String(row[PRODUCTION_ORDER_COLUMNS.startDate - 1] || "").trim()) {
      setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.startDate, productionDate, { keepFormula: true });
    }
    setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.producedQty, nextProduced);
    setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.backlogQty, backlog, { keepFormula: true });
    if (numberValue(log.ngQty) > 0) {
      setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.ngRework, nextNg, { keepFormula: true });
    }
    setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.progress, progressPercent + "%", { keepFormula: true });
    setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.status, completed ? "จบการผลิตแล้ว" : "กำลังผลิต");
    if (completed) {
      setProductionOrderCell(sheet, targetRow, PRODUCTION_ORDER_COLUMNS.endDate, submittedDate, { keepFormula: true });
    }

    return {
      completed: completed,
      orderQty: orderQty,
      producedQty: nextProduced,
      remainingQty: backlog,
      rowNumber: targetRow,
      sheetName: sheet.getName(),
    };
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

function appendSubmitHistory(log, action, formattedRow) {
  const now = new Date();
  const sheet = ensureSubmitHistorySheet();
  const row = Math.max(sheet.getLastRow() + 1, 2);
  ensureRowExists(sheet, row);
  applyTypedRowFormats(sheet, row, SUBMIT_HISTORY_HEADERS, SUBMIT_HISTORY_NUMBER_HEADERS);
  sheet.getRange(row, 1, 1, SUBMIT_HISTORY_HEADERS.length).setValues([
    SUBMIT_HISTORY_HEADERS.map(function(header) {
      return serializeTypedValue(header, buildSubmitHistoryValue(header, log, action, formattedRow, now), SUBMIT_HISTORY_NUMBER_HEADERS);
    }),
  ]);
  return { row: row, sheetName: sheet.getName() };
}

function buildSubmitHistoryValue(header, log, action, formattedRow, now) {
  const totalQty = nonNegativeNumber(log.goodQty) + nonNegativeNumber(log.ngQty) + nonNegativeNumber(log.testQty);
  const formatted = formattedRow || {};
  const values = {
    historyId: Utilities.getUuid(),
    action: action || "บันทึกยอด",
    entryDate: formatRecordDate(log.recordDate) || todayBangkok(now),
    entryTime: formatRecordTime(log.recordTime) || timeBangkok(now),
    submittedAt: formatRecordDateTime(log.submittedAt) || dateTimeBangkok(now),
    entryUser: String(log.entryUser || log.userName || ""),
    productionDate: formatRecordDate(log.date) || todayBangkok(now),
    shift: String(toOriginalShift(log.shift) || ""),
    shiftStartAt: String(log.shiftStartAt || ""),
    shiftEndAt: String(log.shiftEndAt || ""),
    machineId: String(log.machineId || ""),
    machineName: String(log.machineName || ""),
    productName: String(log.productName || ""),
    partNo: String(log.partNo || ""),
    step: String(log.step || "-"),
    materialOfProduction: String(log.materialOfProduction || ""),
    productionOrderNo: String(log.productionOrderNo || ""),
    goodQty: nonNegativeNumber(log.goodQty),
    ngQty: nonNegativeNumber(log.ngQty),
    testQty: nonNegativeNumber(log.testQty),
    totalQty: totalQty,
    workMinutes: minuteNumber(log.workMinutes),
    normalMinutes: minuteNumber(log.normalMinutes),
    downtimeMinutes: getSubmitHistoryDowntimeMinutes(log),
    machineSpeed: nonNegativeNumber(log.machineSpeed),
    cavityQty: nonNegativeNumber(log.cavityQty),
    recordDate: formatRecordDate(log.recordDate) || todayBangkok(now),
    recordTime: formatRecordTime(log.recordTime) || timeBangkok(now),
    logId: String(log.id || ""),
    formattedSheet: String(formatted.sheetName || ""),
    formattedRow: nonNegativeNumber(formatted.row),
    buttonDetails: String(log.buttonDetails || ""),
    note: String(log.note || ""),
    createdAt: String(log.createdAt || now.toISOString()),
  };
  return values[header] == null ? "" : values[header];
}

function getSubmitHistoryDowntimeMinutes(log) {
  return (
    minuteNumber(log.changeoverMinutes) +
    minuteNumber(log.inspectionMinutes) +
    minuteNumber(log.equipmentRepairMinutes) +
    minuteNumber(log.moldRepairMinutes) +
    minuteNumber(log.materialChangeMinutes) +
    minuteNumber(log.emergencyStopMinutes) +
    minuteNumber(log.meetingMinutes) +
    minuteNumber(log.plannedStopMinutes) +
    minuteNumber(log.newModelMinutes)
  );
}

function ensureSubmitHistorySheet() {
  const book = getWorkbook();
  let sheet = getSheetById(book, SUBMIT_HISTORY_SHEET_ID) || book.getSheetByName(SUBMIT_HISTORY_SHEET);
  if (!sheet) {
    sheet = book.insertSheet(SUBMIT_HISTORY_SHEET);
  }
  if (sheet.getName() !== SUBMIT_HISTORY_SHEET) {
    try {
      sheet.setName(SUBMIT_HISTORY_SHEET);
    } catch (error) {
      // Keep the existing tab name if Google Sheets rejects the rename.
    }
  }
  ensureSubmitHistoryHeaders(sheet);
  return sheet;
}

function getSheetById(book, sheetId) {
  const wantedId = Number(sheetId || 0);
  if (!wantedId) return null;
  const sheets = book.getSheets();
  for (let index = 0; index < sheets.length; index++) {
    if (sheets[index].getSheetId() === wantedId) return sheets[index];
  }
  return null;
}

function getProductionCapacityData(params) {
  const force = params && String(params.force || "") === "1";
  const selectedGroup = normalizeProductionCapacityGroupParam(params && params.group);
  const cache = CacheService.getScriptCache();
  const cacheKey = PRODUCTION_CAPACITY_CACHE_KEY + "_" + (selectedGroup || "all");
  if (!force) {
    const cached = cache.get(cacheKey);
    const parsed = parseJsonSafe(cached);
    if (parsed) return parsed;
  }

  const book = SpreadsheetApp.openById(PRODUCTION_CAPACITY_SPREADSHEET_ID);
  const selectedSheet = getSheetById(book, PRODUCTION_CAPACITY_GID);
  const visibleSheets = book.getSheets().filter(function(sheet) {
    return !shouldSkipProductionCapacitySheet(sheet);
  });
  const sheets = selectedSheet
    ? [selectedSheet].concat(visibleSheets.filter(function(sheet) {
        return sheet.getSheetId() !== selectedSheet.getSheetId();
      }))
    : visibleSheets;
  const groups = buildProductionCapacityGroups(visibleSheets);
  const filteredSheets = selectedGroup
    ? sheets.filter(function(sheet) {
        return getProductionCapacityGroup(sheet.getName()) === selectedGroup;
      })
    : sheets;

  const machines = [];
  filteredSheets.forEach(function(sheet) {
    const machine = readProductionCapacityMachine(sheet);
    if (machine && machine.records.length > 0) machines.push(machine);
  });

  const result = {
    spreadsheetId: PRODUCTION_CAPACITY_SPREADSHEET_ID,
    spreadsheetUrl: PRODUCTION_CAPACITY_URL,
    sourceName: book.getName(),
    gid: PRODUCTION_CAPACITY_GID,
    fetchedAt: new Date().toISOString(),
    selectedGroup: selectedGroup,
    groups: groups,
    machines: machines,
    totalRows: machines.reduce(function(sum, machine) {
      return sum + machine.rowCount;
    }, 0),
  };
  try {
    cache.put(cacheKey, JSON.stringify(result), PRODUCTION_CAPACITY_CACHE_SECONDS);
  } catch (cacheError) {
    // Capacity payload can exceed Apps Script cache limits; keep serving live data.
  }
  return result;
}

function normalizeProductionCapacityGroupParam(value) {
  const group = normalizeKpiText(value).toUpperCase();
  if (!group || group === "ALL" || group === "OTHER" || group === "ทั้งหมด") return "";
  return group;
}

function buildProductionCapacityGroups(sheets) {
  const groupMap = {};
  sheets.forEach(function(sheet) {
    const group = getProductionCapacityGroup(sheet.getName());
    if (group && group !== "OTHER") groupMap[group] = true;
  });
  return Object.keys(groupMap).sort(function(a, b) {
    return productionCapacityGroupSort(a) - productionCapacityGroupSort(b) || a.localeCompare(b);
  });
}

function shouldSkipProductionCapacitySheet(sheet) {
  const rawName = sheet.getName();
  const name = normalizeKpiKey(rawName);
  if (typeof sheet.isSheetHidden === "function" && sheet.isSheetHidden()) return true;
  if (!name) return true;
  if (name.indexOf("APP_USERS") >= 0 || name.indexOf("SUBMIT_HISTORY") >= 0) return true;
  if (name.indexOf("PRODUCTION_LOG") >= 0 || name.indexOf("EMPLOYEE") >= 0) return true;
  if (name.indexOf("ORDER") >= 0 || name.indexOf("MASTER") >= 0 || name.indexOf("MACHINE") === 0) return true;
  if (name.indexOf("DASHBOARD") >= 0 || name.indexOf("NOTE") >= 0 || name.indexOf("KPI") === 0) return true;
  return false;
}

function readProductionCapacityMachine(sheet) {
  const lastRow = Math.min(sheet.getLastRow(), PRODUCTION_CAPACITY_MAX_ROWS_PER_SHEET);
  const lastColumn = Math.min(sheet.getLastColumn(), PRODUCTION_CAPACITY_MAX_COLUMNS_PER_SHEET);
  if (lastRow < 2 || lastColumn < 3) return null;

  const values = sheet.getRange(1, 1, lastRow, lastColumn).getDisplayValues();
  const layout = detectProductionCapacityLayout(values);
  if (!layout) return null;

  const records = [];
  for (let rowIndex = layout.headerRow + 1; rowIndex < values.length; rowIndex++) {
    const record = extractProductionCapacityRecord(values[rowIndex], layout, sheet.getName(), rowIndex + 1);
    if (record) records.push(record);
  }
  if (records.length === 0) return null;

  const partMap = {};
  let targetTotal = 0;
  let targetCount = 0;
  let targetMax = 0;
  let kpiTotal = 0;
  let kpiCount = 0;
  records.forEach(function(record) {
    const partKey = normalizeKpiKey(record.partNo || record.productName);
    if (partKey) partMap[partKey] = true;
    if (record.target8h > 0) {
      targetTotal += record.target8h;
      targetCount += 1;
      targetMax = Math.max(targetMax, record.target8h);
    }
    if (record.kpi85PerMinute > 0) {
      kpiTotal += record.kpi85PerMinute;
      kpiCount += 1;
    }
  });

  const machineName = inferProductionCapacityMachineName(sheet.getName(), records[0]);
  const group = getProductionCapacityGroup(machineName);
  records.forEach(function(record) {
    record.machineName = machineName;
    record.group = group;
  });

  return {
    sheetName: sheet.getName(),
    machineName: machineName,
    group: group,
    rowCount: records.length,
    partCount: Object.keys(partMap).length,
    avgKpi85PerMinute: kpiCount > 0 ? kpiTotal / kpiCount : 0,
    avgTarget8h: targetCount > 0 ? targetTotal / targetCount : 0,
    maxTarget8h: targetMax,
    totalTarget8h: targetTotal,
    records: records,
  };
}

function detectProductionCapacityLayout(values) {
  let best = null;
  values.forEach(function(row, rowIndex) {
    const headers = row.map(function(cell) {
      return normalizeKpiKey(cell);
    });
    const partNoIndex = findPdHeaderIndex(headers, ["PARTNO", "PARTNUMBER", "PN"]);
    const partNameIndex = findPdHeaderIndex(headers, ["PARTNAME", "PRODUCTNAME", "PRODUCT", "ITEMNAME"]);
    const stepIndex = findPdHeaderIndex(headers, ["STEP"]);
    const machineIndex = findPdHeaderIndex(headers, ["MCNO", "M/CNO", "MACHINE", "M/C"]);
    const targetIndex = findPdTargetIndex(headers);
    const cycleIndex = findPdHeaderIndex(headers, ["10MIN/PCS", "MIN/PCS", "CYCLE", "CYCLETIME"]);
    const score =
      (partNoIndex >= 0 ? 3 : 0) +
      (partNameIndex >= 0 ? 3 : 0) +
      (stepIndex >= 0 ? 1 : 0) +
      (targetIndex >= 0 ? 2 : 0) +
      (machineIndex >= 0 ? 1 : 0);
    if (!best || score > best.score) {
      best = {
        headerRow: rowIndex,
        score: score,
        partNameIndex: partNameIndex >= 0 ? partNameIndex : 1,
        partNoIndex: partNoIndex >= 0 ? partNoIndex : 2,
        stepIndex: stepIndex >= 0 ? stepIndex : 3,
        cycleIndex: cycleIndex >= 0 ? cycleIndex : 4,
        targetIndex: targetIndex >= 0 ? targetIndex : 25,
        machineIndex: machineIndex,
        target8h100Index: 14,
        target8h85Index: 16,
        target10_5h100Index: 17,
        target10_5h85Index: 19,
        target12_5h100Index: 20,
        target12_5h85Index: 22,
        machineTypeIndex: 23,
        machineNoIndex: 24,
      };
    }
  });
  if (best && best.score >= 4) return best;

  const fixedScore = values.some(function(row) {
    return normalizeKpiKey(row[1]).indexOf("PART") >= 0 && normalizeKpiKey(row[2]).indexOf("PART") >= 0;
  });
  return fixedScore
    ? {
        headerRow: 0,
        partNameIndex: 1,
        partNoIndex: 2,
        stepIndex: 3,
        cycleIndex: 4,
        targetIndex: 25,
        machineIndex: -1,
        target8h100Index: 14,
        target8h85Index: 16,
        target10_5h100Index: 17,
        target10_5h85Index: 19,
        target12_5h100Index: 20,
        target12_5h85Index: 22,
        machineTypeIndex: 23,
        machineNoIndex: 24,
      }
    : null;
}

function extractProductionCapacityRecord(row, layout, sheetName, rowNumber) {
  const productName = normalizeKpiText(row[layout.partNameIndex]);
  const partNo = normalizeKpiText(row[layout.partNoIndex]);
  if (!productName && !partNo) return null;
  const productKey = normalizeKpiKey(productName);
  const partKey = normalizeKpiKey(partNo);
  if (productKey.indexOf("PARTNAME") >= 0 || partKey.indexOf("PARTNO") >= 0) return null;

  const target8h100 = productionCapacityNumber(row[layout.target8h100Index]);
  const target8h85 = productionCapacityNumber(row[layout.target8h85Index]);
  const targetFallback = productionCapacityNumber(row[layout.targetIndex]);
  const target10_5h100 = productionCapacityNumber(row[layout.target10_5h100Index]);
  const target10_5h85 = productionCapacityNumber(row[layout.target10_5h85Index]);
  const target12_5h100 = productionCapacityNumber(row[layout.target12_5h100Index]);
  const target12_5h85 = productionCapacityNumber(row[layout.target12_5h85Index]);
  const target8h = firstProductionCapacityNumber([target8h85, targetFallback, target8h100]);
  const target8h100Resolved = firstProductionCapacityNumber([target8h100, target8h > 0 ? target8h / 0.85 : 0]);
  const target10_5h100Resolved = firstProductionCapacityNumber([target10_5h100, target10_5h85 > 0 ? target10_5h85 / 0.85 : 0]);
  const target12_5h100Resolved = firstProductionCapacityNumber([target12_5h100, target12_5h85 > 0 ? target12_5h85 / 0.85 : 0]);
  const kpi85PerMinute = target8h > 0 ? target8h / 480 : 0;
  const kpi100PerMinute = target8h100Resolved > 0 ? target8h100Resolved / 480 : 0;

  return {
    rowNumber: rowNumber,
    sheetName: sheetName,
    machineName: normalizeKpiText(row[layout.machineIndex], sheetName),
    group: getProductionCapacityGroup(sheetName),
    productName: productName,
    partNo: partNo,
    step: normalizeKpiText(row[layout.stepIndex], "-"),
    cycleMinutes: productionCapacityNumber(row[layout.cycleIndex]),
    kpi85PerMinute: kpi85PerMinute,
    kpi100PerMinute: kpi100PerMinute,
    target8h: target8h,
    target8h100: target8h100Resolved,
    target10_5h: target10_5h85,
    target10_5h100: target10_5h100Resolved,
    target12_5h: target12_5h85,
    target12_5h100: target12_5h100Resolved,
    machineType: normalizeKpiText(row[layout.machineTypeIndex]),
    machineNo: normalizeKpiText(row[layout.machineNoIndex]),
  };
}

function productionCapacityNumber(value) {
  const cleaned = String(value == null ? "" : value).replace(/,/g, "").trim();
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : 0;
}

function firstProductionCapacityNumber(values) {
  for (let index = 0; index < values.length; index++) {
    if (values[index] > 0) return values[index];
  }
  return 0;
}

function inferProductionCapacityMachineName(sheetName, record) {
  const machineNo = normalizeKpiText(record && record.machineNo);
  if (machineNo) return machineNo;
  return normalizeKpiText(sheetName, "Machine");
}

function getProductionCapacityGroup(machineName) {
  const text = normalizeKpiText(machineName).toUpperCase();
  const tonMatch = text.match(/(\d+)\s*T/);
  if (tonMatch) return tonMatch[1] + "T";
  if (text.indexOf("CNC") >= 0) return "CNC";
  if (text.indexOf("BENDING") >= 0) return "BENDING";
  if (text.indexOf("RW") >= 0) return "RW";
  if (text.indexOf("SW") >= 0) return "SW";
  if (text.indexOf("RIVETING") >= 0) return "RIVETING";
  if (text.indexOf("TAPPING") >= 0) return "TAPPING";
  return "OTHER";
}

function productionCapacityGroupSort(group) {
  const order = { "80T": 10, "110T": 20, "150T": 30, "200T": 40, "260T": 50, "300T": 60, "500T": 70, CNC: 80, BENDING: 90, RW: 100, SW: 110, RIVETING: 120, TAPPING: 130, OTHER: 999 };
  return order[group] || 500;
}

function ensureSubmitHistoryHeaders(sheet) {
  ensureSheetSize(sheet, 1, SUBMIT_HISTORY_HEADERS.length);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, SUBMIT_HISTORY_HEADERS.length).setValues([SUBMIT_HISTORY_HEADERS]);
  } else {
    const current = sheet.getRange(1, 1, 1, SUBMIT_HISTORY_HEADERS.length).getValues()[0].map(String);
    const hasHeaders = SUBMIT_HISTORY_HEADERS.every(function(header, index) {
      return current[index] === header;
    });
    if (!hasHeaders) {
      sheet.insertRowsBefore(1, 1);
      sheet.getRange(1, 1, 1, SUBMIT_HISTORY_HEADERS.length).setValues([SUBMIT_HISTORY_HEADERS]);
    }
  }
  formatHeader(sheet, SUBMIT_HISTORY_HEADERS.length);
  sheet.setFrozenRows(1);
  sheet.setColumnWidths(1, 6, 130);
  sheet.setColumnWidths(7, 10, 130);
  sheet.setColumnWidths(17, 12, 105);
  sheet.setColumnWidth(29, 130);
  sheet.setColumnWidth(30, 95);
  sheet.setColumnWidth(31, 420);
  sheet.setColumnWidth(32, 240);
  if (sheet.getLastRow() >= 2) {
    applySheetTypeFormats(sheet, SUBMIT_HISTORY_HEADERS, SUBMIT_HISTORY_NUMBER_HEADERS, sheet.getLastRow());
    sheet.getRange(2, 31, sheet.getLastRow() - 1, 2).setWrap(true);
  }
}

function assertNoDuplicateOeeLog(log, ignoredId, includeMachineSheet) {
  const duplicate = findDuplicateOeeLog(log, ignoredId, includeMachineSheet);
  if (!duplicate) return;
  throw new Error(
    "รายการซ้ำ: วันที่ " +
      formatLegacyDate(log.date) +
      " กะ " +
      toOriginalShift(log.shift) +
      " เครื่อง " +
      (log.machineName || duplicate.machineName || "") +
      " Part No. " +
      (log.partNo || duplicate.partNo || "") +
      " Step " +
      (log.step || duplicate.step || "-") +
      " มีการบันทึกแล้ว"
  );
}

function writeSerializedLogRow(sheet, row, log) {
  ensureRowExists(sheet, row);
  applyTypedRowFormats(sheet, row, LOG_HEADERS, LOG_NUMBER_HEADERS);
  sheet.getRange(row, 1, 1, LOG_HEADERS.length).setValues([
    LOG_HEADERS.map(function(header) {
      return serializeTypedValue(header, log[header], LOG_NUMBER_HEADERS);
    }),
  ]);
}

function serializeTypedValue(header, value, numberHeaders) {
  if (numberHeaders.indexOf(header) >= 0) {
    return nonNegativeNumber(value);
  }
  if (header === "shift") {
    return String(toOriginalShift(value) || "");
  }
  if (value instanceof Date) {
    return Utilities.formatDate(value, "Asia/Bangkok", "yyyy-MM-dd");
  }
  return value == null ? "" : String(value);
}

function applyTypedRowFormats(sheet, row, headers, numberHeaders) {
  headers.forEach(function(header, index) {
    const range = sheet.getRange(row, index + 1);
    if (numberHeaders.indexOf(header) >= 0) {
      range.setNumberFormat("0.##");
    } else {
      range.setNumberFormat("@");
    }
  });
}

function findDuplicateOeeLog(log, ignoredId, includeMachineSheet) {
  const wantedKey = buildDuplicateOeeLogKey(log);
  const logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const rows = logSheet.getDataRange().getValues();
  if (rows.length > 1) {
    const headers = rows[0];
    for (let index = 1; index < rows.length; index++) {
      const row = rows[index];
      if (!row.some(function(cell) { return cell !== ""; })) continue;
      const existing = rowToObject(headers, row);
      if (String(existing.id || "") === String(ignoredId || "")) continue;
      if (buildDuplicateOeeLogKey(existing) === wantedKey) return existing;
    }
  }

  if (!includeMachineSheet) return null;
  const book = getWorkbook();
  const machineSheet = findOeeMachineSheet(book, log.machineName, log.machineId);
  if (!machineSheet || machineSheet.getLastRow() < OEE_FIRST_DATA_ROW) return null;
  const layout = getOeeLayout(machineSheet);
  const rowCount = machineSheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
  const sourceWidth = layout.hasStep ? layout.step : layout.partNo;
  const values = machineSheet.getRange(OEE_FIRST_DATA_ROW, 1, rowCount, sourceWidth).getValues();
  for (let index = 0; index < values.length; index++) {
    const row = values[index];
    const productName = String(row[layout.productName - 1] || "").trim();
    const partNo = String(row[layout.partNo - 1] || "").trim();
    if (!productName || !partNo) continue;
    const existing = {
      date: formatLegacyDate(row[layout.date - 1]),
      shift: toOriginalShift(row[layout.shift - 1]),
      machineName: log.machineName,
      productName: productName,
      partNo: partNo,
      step: layout.hasStep ? String(row[layout.step - 1] || "-").trim() || "-" : "-",
    };
    if (buildDuplicateOeeLogKey(existing) === wantedKey) return existing;
  }
  return null;
}

function listAppUsers() {
  return getUserRows().map(function(item) {
    return toUserSummary(item.user);
  });
}

function signInUser(payload) {
  const username = normalizeUsername(payload.username);
  const passwordHash = String(payload.passwordHash || "");
  const user = getUserRows().map(function(item) { return item.user; }).find(function(item) {
    return item.username === username && item.active !== false;
  });
  if (!user || user.passwordHash !== passwordHash) {
    throw new Error("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
  }
  return {
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    dieSyncToken: issueDieSyncToken_(user),
    signedInAt: new Date().toISOString(),
  };
}

function createAppUser(payload) {
  const username = normalizeUsername(payload.username);
  const displayName = String(payload.displayName || username).trim() || username;
  const role = String(payload.role || "production").trim();
  const passwordHash = String(payload.passwordHash || "").trim();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error("Username ต้องเป็น a-z, 0-9, จุด, ขีดกลาง หรือ underscore ความยาว 3-32 ตัว");
  }
  if (["admin", "production", "qc", "tooling_repair", "technician", "planning"].indexOf(role) < 0) {
    throw new Error("Role ไม่ถูกต้อง");
  }
  if (!passwordHash) {
    throw new Error("Password hash is required");
  }

  const sheet = ensureUsersSheet();
  const users = getUserRows();
  if (users.some(function(item) { return item.user.username === username; })) {
    throw new Error("Username นี้มีอยู่แล้ว");
  }
  sheet.appendRow([username, displayName, role, passwordHash, false, new Date().toISOString(), "", true]);
  return listAppUsers();
}

function changeAppUserPassword(payload) {
  const username = normalizeUsername(payload.username);
  const passwordHash = String(payload.passwordHash || "").trim();
  if (!passwordHash) {
    throw new Error("Password hash is required");
  }
  const sheet = ensureUsersSheet();
  const rows = getUserRows();
  const found = rows.find(function(item) { return item.user.username === username; });
  if (!found) {
    throw new Error("ไม่พบบัญชีผู้ใช้");
  }
  sheet.getRange(found.row, 4).setValue(passwordHash);
  sheet.getRange(found.row, 7).setValue(new Date().toISOString());
  sheet.getRange(found.row, 8).setValue(true);
  return listAppUsers();
}

function updateAppUser(payload) {
  const username = normalizeUsername(payload.username);
  const displayName = String(payload.displayName || "").trim();
  const role = String(payload.role || "production").trim();
  if (!displayName) {
    throw new Error("กรุณากรอกชื่อแสดงผล");
  }
  if (["admin", "production", "qc", "tooling_repair", "technician", "planning"].indexOf(role) < 0) {
    throw new Error("Role ไม่ถูกต้อง");
  }
  const sheet = ensureUsersSheet();
  const rows = getUserRows();
  const found = rows.find(function(item) { return item.user.username === username; });
  if (!found) {
    throw new Error("ไม่พบบัญชีผู้ใช้");
  }
  sheet.getRange(found.row, 2).setValue(displayName);
  sheet.getRange(found.row, 3).setValue(role);
  sheet.getRange(found.row, 7).setValue(new Date().toISOString());
  return listAppUsers();
}

function deleteAppUser(payload) {
  const username = normalizeUsername(payload.username);
  const sheet = ensureUsersSheet();
  const rows = getUserRows();
  const found = rows.find(function(item) { return item.user.username === username; });
  if (!found) {
    throw new Error("ไม่พบบัญชีผู้ใช้");
  }
  if (found.user.builtIn) {
    throw new Error("ไม่สามารถลบบัญชีเริ่มต้นได้");
  }
  sheet.deleteRow(found.row);
  return listAppUsers();
}

function getProductDefaults(payload) {
  const book = getWorkbook();
  const sheet = findOeeMachineSheet(book, payload.machineName, payload.machineId);
  if (!sheet) {
    return { minutesPerSlot: OEE_MINUTES_PER_SLOT };
  }
  const layout = getOeeLayout(sheet);
  const row = findOeeProductRow(sheet, layout, {
    productName: payload.productName,
    partNo: payload.partNo,
    step: payload.step || "-",
  });
  if (!row || row < OEE_FIRST_DATA_ROW) {
    return { minutesPerSlot: OEE_MINUTES_PER_SLOT };
  }
  const machineSpeed = numberValue(sheet.getRange(row, layout.theoreticalImpulse).getValue());
  const cavityQty = numberValue(sheet.getRange(row, layout.cavityQty).getValue());
  return {
    machineSpeed: machineSpeed > 0 ? machineSpeed : "",
    cavityQty: cavityQty > 0 ? cavityQty : "",
    minutesPerSlot: OEE_MINUTES_PER_SLOT,
  };
}

function findOeeProductRow(sheet, layout, log) {
  const product = normalizeLookup(log.productName);
  const partNo = normalizeLookup(log.partNo);
  const step = normalizeLookup(log.step || "-");
  const lastRow = sheet.getLastRow();
  if (lastRow < OEE_FIRST_DATA_ROW) return null;

  const width = layout.hasStep ? 3 : 2;
  const values = sheet.getRange(OEE_FIRST_DATA_ROW, layout.productName, lastRow - OEE_FIRST_DATA_ROW + 1, width).getDisplayValues();
  for (let index = values.length - 1; index >= 0; index--) {
    const row = values[index];
    const sameProduct = normalizeLookup(row[0]) === product;
    const samePart = normalizeLookup(row[1]) === partNo;
    const sameStep = !layout.hasStep || normalizeLookup(row[2] || "-") === step;
    if (sameProduct && samePart && sameStep) {
      return OEE_FIRST_DATA_ROW + index;
    }
  }
  return null;
}

function ensureUsersSheet() {
  const sheet = ensureSheet(USER_SHEET, USER_HEADERS);
  const rows = getUserRows(false);
  DEFAULT_USER_ROWS.forEach(function(defaultRow) {
    const username = defaultRow[0];
    if (!rows.some(function(item) { return item.user.username === username; })) {
      sheet.appendRow(defaultRow);
    }
  });
  formatHeader(sheet, USER_HEADERS.length);
  return sheet;
}

function getUserRows(seedDefaults) {
  if (seedDefaults !== false) {
    ensureUsersSheet();
  }
  const sheet = ensureSheet(USER_SHEET, USER_HEADERS);
  const values = sheet.getDataRange().getValues();
  return values.slice(1).map(function(row, index) {
    return {
      row: index + 2,
      user: {
        username: normalizeUsername(row[0]),
        displayName: String(row[1] || row[0] || "").trim(),
        role: String(row[2] || "production").trim(),
        passwordHash: String(row[3] || "").trim(),
        builtIn: row[4] === true || String(row[4]).toLowerCase() === "true",
        createdAt: row[5] ? String(row[5]) : "",
        passwordChangedAt: row[6] ? String(row[6]) : "",
        active: row[7] === "" ? true : row[7] === true || String(row[7]).toLowerCase() === "true",
      },
    };
  }).filter(function(item) {
    return item.user.username && item.user.passwordHash && item.user.active !== false;
  });
}

function toUserSummary(user) {
  return {
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    builtIn: Boolean(user.builtIn),
    createdAt: user.createdAt,
    passwordChangedAt: user.passwordChangedAt,
  };
}

function normalizeUsername(value) {
  return String(value || "").trim().toLowerCase();
}

function appendFormattedOeeRow(log) {
  const book = getWorkbook();
  const sheet = findOeeMachineSheet(book, log.machineName, log.machineId) || createOeeMachineSheet_(book, log.machineName, log.machineId);
  if (!sheet) {
    throw new Error("ไม่พบแท็บของเครื่อง " + log.machineName + " ใน Google Sheet / Machine sheet not found: " + log.machineName);
  }

  ensureOeeEntryTimestampColumns(sheet);
  ensureOeeTestColumn(sheet);
  ensureOeeToolingNoColumn(sheet);
  const layout = getOeeLayout(sheet);
  const targetRow = findNextOeeInputRow(sheet, layout);
  ensureRowExists(sheet, targetRow);

  const templateRow = findOeeTemplateRow(sheet, layout, log, targetRow - 1);
  copyOeeTemplateRow(sheet, templateRow, targetRow);
  writeOeeInputRow(sheet, layout, targetRow, log);
  rememberMachineTabKey_(sheet, log);

  return { sheetName: sheet.getName(), row: targetRow };
}

function findOeeToolingNoColumn(sheet) {
  const headers = sheet.getRange(OEE_HEADER_ROW, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  for (let i = 0; i < headers.length; i++) {
    if (isOeeToolingNoHeader(headers[i])) return i + 1;
  }
  return 0;
}

function isOeeToolingNoHeader(value) {
  const text = String(value || "").toLowerCase().replace(/[\s._\-/]/g, "");
  return text === "toolingno" || text === "toolingnumber" || text === "หมายเลขแม่พิมพ์toolingno";
}

function moveOeeToolingNoAfterPartNo() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const machineByName = getMachineMap();
    const result = { checked: 0, moved: 0, sheets: [], errors: [] };
    getWorkbook().getSheets().forEach(function(sheet) {
      if (sheet.getName() === SUBMIT_HISTORY_SHEET || !isOeeDataSheet(sheet, machineByName)) return;
      result.checked++;
      try {
        // This legacy tab has its header on row 2. Align it with the shared row-3 layout.
        if (sheet.getName() === "CNC-C4") {
          const row2 = sheet.getRange(2,1,1,sheet.getLastColumn()).getDisplayValues()[0];
          if (row2.some(function(v){return /^part\s*no\.?$/i.test(String(v).trim());})) {
            const misplaced = findOeeToolingNoColumn(sheet);
            if (!misplaced || String(row2[misplaced-1] || "").trim()) throw new Error("CNC-C4 requires header review");
            sheet.getRange(3,misplaced).clearContent();
            sheet.insertRowsBefore(2,1);
            sheet.getRange(3,misplaced).setValue("หมายเลขแม่พิมพ์ / Tooling No.").setWrap(true);
          }
        }
        const source = ensureOeeToolingNoColumn(sheet);
        const partNo = getOeeLayout(sheet).partNo;
        const target = partNo + 1;
        if (source !== target) {
          const crossing = sheet.getRange(1,1,2,sheet.getLastColumn()).getMergedRanges().filter(function(r){return r.getColumn()<target && r.getLastColumn()>=target;});
          const merges = crossing.map(function(r){return {row:r.getRow(),column:r.getColumn(),rows:r.getNumRows(),columns:r.getNumColumns()};});
          crossing.forEach(function(r){r.breakApart();});
          sheet.moveColumns(sheet.getRange(1, source, sheet.getMaxRows(), 1), target);
          SpreadsheetApp.flush();
          merges.forEach(function(m){sheet.getRange(m.row,m.column,m.rows,m.columns+1).merge();});
          result.moved++;
        }
        const layout = getOeeLayout(sheet);
        if (layout.toolingNo !== layout.partNo + 1) throw new Error("Tooling No. position verification failed");
        result.sheets.push({ name: sheet.getName(), gid: sheet.getSheetId(), cell: sheet.getRange(OEE_HEADER_ROW, layout.toolingNo).getA1Notation() });
      } catch (error) { result.errors.push({ name: sheet.getName(), error: String(error) }); }
    });
    SpreadsheetApp.flush();
    console.log(JSON.stringify(result));
    return result;
  } finally { lock.releaseLock(); }
}

function auditOeeToolingPositions() {
  const names = ["CNC-C4", "Bending #1", "Bending #2", "SW1 spot", "RV1", "RV2"];
  getWorkbook().getSheets().forEach(function(sheet) {
    if (names.indexOf(sheet.getName()) < 0) return;
    console.log(JSON.stringify({name:sheet.getName(), headers:sheet.getRange(3,1,1,sheet.getLastColumn()).getDisplayValues()[0], merged:sheet.getRange(1,1,3,sheet.getLastColumn()).getMergedRanges().map(function(r){return r.getA1Notation();})}));
  });
}

function ensureOeeToolingNoColumn(sheet) {
  const existing = findOeeToolingNoColumn(sheet);
  if (existing) return existing;
  // Create in a free column first, then move it with Sheets' reference-aware operation.
  const target = getOeeLayout(sheet).partNo + 1;
  const column = sheet.getLastColumn() + 1;
  if (column > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), column - sheet.getMaxColumns());
  sheet.getRange(OEE_HEADER_ROW, getOeeLayout(sheet).partNo).copyTo(sheet.getRange(OEE_HEADER_ROW, column), { formatOnly: true });
  sheet.getRange(OEE_HEADER_ROW, column).setValue("หมายเลขแม่พิมพ์ / Tooling No.").setWrap(true);
  sheet.setColumnWidth(column, 180);
  sheet.getRange(OEE_FIRST_DATA_ROW, column, sheet.getMaxRows() - OEE_FIRST_DATA_ROW + 1, 1).setNumberFormat("@");
  if (column !== target) sheet.moveColumns(sheet.getRange(1, column, sheet.getMaxRows(), 1), target);
  return target;
}

function migrateOeeToolingNoColumns() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const machineByName = getMachineMap();
    const result = { checked: 0, added: 0, existing: 0, sheets: [], errors: [] };
    getWorkbook().getSheets().forEach(function(sheet) {
      if (sheet.getName() === SUBMIT_HISTORY_SHEET) return;
      if (!isOeeDataSheet(sheet, machineByName)) return;
      result.checked++;
      try {
        const existing = findOeeToolingNoColumn(sheet);
        const column = ensureOeeToolingNoColumn(sheet);
        if (existing) result.existing++; else result.added++;
        result.sheets.push({ name: sheet.getName(), gid: sheet.getSheetId(), cell: sheet.getRange(OEE_HEADER_ROW, column).getA1Notation() });
      } catch (error) {
        result.errors.push({ name: sheet.getName(), error: String(error) });
      }
    });
    SpreadsheetApp.flush();
    console.log(JSON.stringify(result));
    return result;
  } finally { lock.releaseLock(); }
}

function findNextOeeInputRow(sheet, layout) {
  const lastRow = Math.max(sheet.getLastRow(), OEE_FIRST_DATA_ROW);
  const width = Math.max(layout.date, layout.productName, layout.partNo, layout.hasStep ? layout.step : 0);
  const values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, lastRow - OEE_FIRST_DATA_ROW + 1, width).getDisplayValues();
  let lastInputRow = OEE_FIRST_DATA_ROW - 1;
  for (let index = 0; index < values.length; index++) {
    const row = values[index];
    const hasInput =
      String(row[layout.date - 1] || "").trim() ||
      String(row[layout.productName - 1] || "").trim() ||
      String(row[layout.partNo - 1] || "").trim() ||
      (layout.hasStep ? String(row[layout.step - 1] || "").trim() : "");
    if (hasInput) lastInputRow = OEE_FIRST_DATA_ROW + index;
  }
  return Math.max(lastInputRow + 1, OEE_FIRST_DATA_ROW);
}

function compactOeeMachineRows() {
  const book = getWorkbook();
  const result = {
    sheets: 0,
    moved: 0,
    skipped: [],
    errors: [],
  };
  book.getSheets().forEach(function(sheet) {
    const machine = findMachineBySheetName(sheet.getName());
    if (!machine || !isVisibleMachineId(machine.id)) return;
    if (sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    try {
      const layout = getOeeLayout(sheet);
      const lastRow = sheet.getLastRow();
      const width = Math.max(layout.date, layout.productName, layout.partNo, layout.hasStep ? layout.step : 0);
      const values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, lastRow - OEE_FIRST_DATA_ROW + 1, width).getDisplayValues();
      const dataRows = [];
      for (let index = 0; index < values.length; index++) {
        if (isOeeInputDisplayRow(values[index], layout)) {
          dataRows.push(OEE_FIRST_DATA_ROW + index);
        }
      }
      let targetRow = OEE_FIRST_DATA_ROW;
      const lastColumn = sheet.getLastColumn();
      dataRows.forEach(function(sourceRow) {
        if (sourceRow !== targetRow) {
          sheet
            .getRange(sourceRow, 1, 1, lastColumn)
            .copyTo(sheet.getRange(targetRow, 1, 1, lastColumn), { contentsOnly: false });
          sheet.getRange(sourceRow, 1, 1, lastColumn).clearContent();
          sheet.setRowHeight(targetRow, sheet.getRowHeight(sourceRow));
          result.moved++;
        }
        targetRow++;
      });
      result.sheets++;
    } catch (error) {
      result.errors.push({
        sheetName: sheet.getName(),
        error: String(error && error.message ? error.message : error),
      });
    }
  });
  return result;
}

function findMachineBySheetName(sheetName) {
  const wanted = normalizeSheetName(sheetName);
  const wantedLoose = normalizeLooseSheetName(sheetName);
  const machines = getMachines();
  for (let index = 0; index < machines.length; index++) {
    const machineName = String(machines[index].name || "");
    if (normalizeSheetName(machineName) === wanted || normalizeLooseSheetName(machineName) === wantedLoose) {
      return machines[index];
    }
  }
  return null;
}

function isOeeInputDisplayRow(row, layout) {
  return Boolean(
    String(row[layout.date - 1] || "").trim() ||
    String(row[layout.productName - 1] || "").trim() ||
    String(row[layout.partNo - 1] || "").trim() ||
    (layout.hasStep ? String(row[layout.step - 1] || "").trim() : "")
  );
}

function repairMissingFormattedOeeRows() {
  const logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const values = logSheet.getDataRange().getValues();
  const result = {
    checked: 0,
    appended: 0,
    skipped: 0,
    missingSheets: [],
    errors: [],
  };
  if (values.length <= 1) return result;

  const headers = values[0];
  const book = getWorkbook();
  for (let index = 1; index < values.length; index++) {
    const row = values[index];
    if (!row.some(function(cell) { return cell !== ""; })) continue;
    const log = rowToObject(headers, row);
    if (!isUsableLog(log) || !isVisibleMachineId(log.machineId)) continue;
    result.checked++;

    const sheet = findOeeMachineSheet(book, log.machineName, log.machineId);
    if (!sheet) {
      result.missingSheets.push({
        row: index + 1,
        machineId: String(log.machineId || ""),
        machineName: String(log.machineName || ""),
      });
      continue;
    }

    try {
      if (hasFormattedOeeRow(sheet, log)) {
        result.skipped++;
        continue;
      }
      appendFormattedOeeRow(log);
      result.appended++;
    } catch (error) {
      result.errors.push({
        row: index + 1,
        machineId: String(log.machineId || ""),
        machineName: String(log.machineName || ""),
        error: String(error && error.message ? error.message : error),
      });
    }
  }
  return result;
}

function hasFormattedOeeRow(sheet, log) {
  if (!sheet || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return false;
  const layout = getOeeLayout(sheet);
  const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
  const sourceWidth = layout.hasStep ? layout.step : layout.partNo;
  const values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, rowCount, sourceWidth).getDisplayValues();
  const wantedKey = buildDuplicateOeeLogKey(log);
  for (let index = 0; index < values.length; index++) {
    const row = values[index];
    const productName = String(row[layout.productName - 1] || "").trim();
    const partNo = String(row[layout.partNo - 1] || "").trim();
    if (!productName || !partNo) continue;
    const existing = {
      date: formatLegacyDate(row[layout.date - 1]),
      shift: toOriginalShift(row[layout.shift - 1]),
      machineName: log.machineName,
      productName: productName,
      partNo: partNo,
      step: layout.hasStep ? String(row[layout.step - 1] || "-").trim() || "-" : "-",
    };
    if (buildDuplicateOeeLogKey(existing) === wantedKey) return true;
  }
  return false;
}

// Machines whose OEE records belong in a tab with another name. SW6 NLC is the "SW6 Door NLC" tab: a second tab
// "SW6 NLC" was made for it by mistake, so records go to "SW6 Door NLC" even though a tab of the exact name exists.
const OEE_PREFERRED_TABS_ = { "sw6-nlc": "SW6 Door NLC", "sw6nlc": "SW6 Door NLC" };

function preferredOeeTabName_(machineName, machineId) {
  const id = String(machineId || "").trim().toLowerCase();
  return OEE_PREFERRED_TABS_[id] || OEE_PREFERRED_TABS_[normalizeLooseSheetName(machineName)] || "";
}

function findOeeMachineSheet(book, machineName, machineId) {
  const preferred = preferredOeeTabName_(machineName, machineId);
  if (preferred) {
    const tab = book.getSheetByName(preferred);
    if (tab) return tab;
  }
  const candidates = buildMachineSheetCandidates(machineName, machineId);
  for (let index = 0; index < candidates.length; index++) {
    const exact = book.getSheetByName(candidates[index]);
    if (exact) return exact;
  }

  const sheets = book.getSheets();
  const wantedNames = candidates.map(normalizeSheetName);
  const wantedLooseNames = candidates.map(normalizeLooseSheetName);
  for (let i = 0; i < sheets.length; i++) {
    const sheetName = sheets[i].getName();
    if (wantedNames.indexOf(normalizeSheetName(sheetName)) >= 0) {
      return sheets[i];
    }
    if (wantedLooseNames.indexOf(normalizeLooseSheetName(sheetName)) >= 0) {
      return sheets[i];
    }
  }
  // A short machine name of a longer tab name (SW5 CU → "SW5 CU COVER", SW4 NMS → "SW4 NMS/CU BOX"): use the
  // tab when exactly one tab starts that way, instead of making a new empty tab for the short name.
  for (let c = 0; c < wantedLooseNames.length; c++) {
    const want = wantedLooseNames[c];
    if (want.length < 4) continue;
    const hits = sheets.filter(function(sheet) { const loose = normalizeLooseSheetName(sheet.getName()); return loose.length > want.length && loose.indexOf(want) === 0; });
    if (hits.length === 1) return hits[0];
  }
  return null;
}

function buildMachineSheetCandidates(machineName, machineId) {
  const candidates = [];
  addMachineSheetCandidate(candidates, machineName);
  const id = String(machineId || "").trim();
  if (id) {
    addMachineSheetCandidate(candidates, id);
    const cncMatch = id.match(/^cnc[-_\s]?(c\d+)$/i);
    if (cncMatch) addMachineSheetCandidate(candidates, cncMatch[1].toUpperCase());
    const machine = findMachineById(id);
    if (machine && machine.name) addMachineSheetCandidate(candidates, machine.name);
  }
  return candidates;
}

function addMachineSheetCandidate(candidates, value) {
  const text = String(value || "").trim();
  if (!text) return;
  if (candidates.indexOf(text) < 0) candidates.push(text);
}

function findMachineById(machineId) {
  const wanted = String(machineId || "").trim().toLowerCase();
  if (!wanted) return null;
  const sheet = ensureSheet(MACHINE_SHEET, MACHINE_HEADERS);
  const rows = sheet.getDataRange().getValues();
  for (let index = 1; index < rows.length; index++) {
    const id = String(rows[index][0] || "").trim();
    if (id.toLowerCase() !== wanted) continue;
    return {
      id: id,
      name: String(rows[index][1] || "").trim(),
    };
  }
  const cncMatch = wanted.match(/^cnc[-_\s]?(c\d+)$/);
  if (!cncMatch) return null;
  for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
    const id = String(rows[rowIndex][0] || "").trim().toLowerCase();
    if (id !== cncMatch[1]) continue;
    return {
      id: String(rows[rowIndex][0] || "").trim(),
      name: String(rows[rowIndex][1] || "").trim(),
    };
  }
  return null;
}

function normalizeSheetName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeLooseSheetName(value) {
  return normalizeSheetName(value).replace(/[^a-z0-9]+/g, "");
}

function getOeeLayout(sheet) {
  const rawHeaders = sheet.getRange(OEE_HEADER_ROW, 1, 1, Math.min(sheet.getLastColumn(), 90)).getDisplayValues()[0];
  const toolingIndex = rawHeaders.findIndex(isOeeToolingNoHeader);
  // Calculate the established layout without the optional identifier, then map back.
  // Supports both old trailing Tooling No. and the new position after Part No.
  const headers = rawHeaders.filter(function(_header, index) { return index !== toolingIndex; });
  const hasEntryTimestamp = isOeeEntryTimestampHeader(headers[1], headers[2]);
  const hasEntryDetails = hasEntryTimestamp && isOeeEntryDetailsHeader(headers[3], headers[4], headers[5]);
  const hasEntryOrderNo = hasEntryDetails && isOeeOrderNoHeader(headers[6]);
  const offset = hasEntryTimestamp ? (hasEntryDetails ? (hasEntryOrderNo ? 6 : 5) : 2) : 0;
  const hasStep = String(headers[5 + offset] || "").toLowerCase().indexOf("step") >= 0;
  const detected = detectOeeOutputColumns(headers);
  const layout = hasStep
    ? {
      hasStep: true,
      hasEntryDetails: hasEntryDetails,
      hasEntryTimestamp: hasEntryTimestamp,
      sequence: 1,
      entryDate: hasEntryTimestamp ? 2 : 0,
      entryTime: hasEntryTimestamp ? 3 : 0,
      entryUser: hasEntryDetails ? 4 : 0,
      submittedAt: hasEntryDetails ? 5 : 0,
      buttonDetails: hasEntryDetails ? 6 : 0,
      productionOrderNo: hasEntryOrderNo ? 7 : 0,
      date: 2 + offset,
      shift: 3 + offset,
      productName: 4 + offset,
      partNo: 5 + offset,
      step: 6 + offset,
      normalSlot: 7 + offset,
      downtimeStart: 8 + offset,
      normalMinutes: 16 + offset,
      goodQty: detected.goodQty || 25 + offset,
      ngQty: detected.ngQty || 26 + offset,
      testQty: detected.testQty || 27 + offset,
      totalQty: detected.totalQty || 28 + offset,
      theoreticalImpulse: detected.theoreticalImpulse || 29 + offset,
      cavityQty: detected.cavityQty || 30 + offset,
    }
    : {
      hasStep: false,
      hasEntryDetails: hasEntryDetails,
      hasEntryTimestamp: hasEntryTimestamp,
      sequence: 1,
      entryDate: hasEntryTimestamp ? 2 : 0,
      entryTime: hasEntryTimestamp ? 3 : 0,
      entryUser: hasEntryDetails ? 4 : 0,
      submittedAt: hasEntryDetails ? 5 : 0,
      buttonDetails: hasEntryDetails ? 6 : 0,
      productionOrderNo: hasEntryOrderNo ? 7 : 0,
      date: 2 + offset,
      shift: 3 + offset,
      productName: 4 + offset,
      partNo: 5 + offset,
      normalSlot: 6 + offset,
      downtimeStart: 7 + offset,
      normalMinutes: 15 + offset,
      goodQty: detected.goodQty || 24 + offset,
      ngQty: detected.ngQty || 25 + offset,
      testQty: detected.testQty || 26 + offset,
      totalQty: detected.totalQty || 27 + offset,
      theoreticalImpulse: detected.theoreticalImpulse || 28 + offset,
      cavityQty: detected.cavityQty || 29 + offset,
    };
  layout.theoreticalEffectiveTime = detected.theoreticalEffectiveTime || layout.cavityQty + 1;
  layout.totalProductionTime = detected.totalProductionTime || layout.cavityQty + 2;
  layout.equipmentUtilizationRate = detected.equipmentUtilizationRate || layout.cavityQty + 3;
  layout.passRate = detected.passRate || layout.cavityQty + 4;
  layout.timeUtilizationRate = detected.timeUtilizationRate || layout.cavityQty + 5;
  layout.oeeRate = detected.oeeRate || layout.cavityQty + 6;
  if (toolingIndex >= 0) {
    Object.keys(layout).forEach(function(key) {
      if (typeof layout[key] === "number" && layout[key] > toolingIndex) layout[key]++;
    });
  }
  layout.toolingNo = toolingIndex + 1;
  return layout;
}

function detectOeeOutputColumns(headers) {
  const result = {};
  headers.forEach(function(header, index) {
    const text = normalizeHeaderText(header);
    const column = index + 1;
    if (!result.goodQty && text.indexOf("good") >= 0) result.goodQty = column;
    if (
      !result.ngQty &&
      (
        text.indexOf("不合格") >= 0 ||
        text.indexOf("ng quantity") >= 0 ||
        text.indexOf("ng quant") >= 0 ||
        text === "ng" ||
        /\bng\b/.test(text)
      )
    ) result.ngQty = column;
    if (!result.testQty && (text.indexOf("test") >= 0 || text.indexOf("ทดสอบ") >= 0)) result.testQty = column;
    if (!result.totalQty && text.indexOf("total") >= 0 && text.indexOf("quantity") >= 0) result.totalQty = column;
    if (!result.theoreticalImpulse && (text.indexOf("theoretical") >= 0 || text.indexOf("impulse") >= 0)) result.theoreticalImpulse = column;
    if (!result.cavityQty && (text.indexOf("cavity") >= 0 || text.indexOf("cavities") >= 0)) result.cavityQty = column;
    if (!result.theoreticalEffectiveTime && text.indexOf("theoretical effective production time") >= 0) result.theoreticalEffectiveTime = column;
    if (!result.totalProductionTime && text.indexOf("total production time") >= 0) result.totalProductionTime = column;
    if (!result.equipmentUtilizationRate && text.indexOf("equipment utilization") >= 0) result.equipmentUtilizationRate = column;
    if (!result.passRate && text.indexOf("pass rate") >= 0) result.passRate = column;
    if (!result.timeUtilizationRate && text.indexOf("time utilization") >= 0) result.timeUtilizationRate = column;
    if (!result.oeeRate && text.indexOf("oee") >= 0) result.oeeRate = column;
  });
  return result;
}

function normalizeHeaderText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isOeeEntryTimestampHeader(entryDateHeader, entryTimeHeader) {
  const dateText = String(entryDateHeader || "").toLowerCase();
  const timeText = String(entryTimeHeader || "").toLowerCase();
  return (
    dateText.indexOf("กรอกยอด") >= 0 ||
    dateText.indexOf("entry date") >= 0 ||
    timeText.indexOf("เวลากรอก") >= 0 ||
    timeText.indexOf("entry time") >= 0
  );
}

function isOeeEntryDetailsHeader(entryUserHeader, submitTimeHeader, buttonDetailsHeader) {
  const userText = normalizeHeaderText(entryUserHeader);
  const submitText = normalizeHeaderText(submitTimeHeader);
  const detailsText = normalizeHeaderText(buttonDetailsHeader);
  return (
    (userText.indexOf("entry user") >= 0 || userText.indexOf("ผู้กรอก") >= 0) &&
    (submitText.indexOf("submit time") >= 0 || submitText.indexOf("ส่งยอด") >= 0) &&
    (detailsText.indexOf("button details") >= 0 || detailsText.indexOf("รายละเอียด") >= 0)
  );
}

function isOeeOrderNoHeader(orderNoHeader) {
  const text = normalizeHeaderText(orderNoHeader);
  return text.indexOf("order no") >= 0 || text.indexOf("เลขที่ออเดอร์") >= 0;
}

function isOeeDataSheet(sheet, machineByName) {
  if (sheet && typeof sheet.getType === "function" && sheet.getType() !== SpreadsheetApp.SheetType.GRID) return false;
  if (!sheet || sheet.getLastRow() < OEE_HEADER_ROW) return false;
  if (machineByName && machineByName[normalizeSheetName(sheet.getName())]) return true;

  const headers = sheet.getRange(OEE_HEADER_ROW, 1, 1, Math.min(sheet.getLastColumn(), 90)).getDisplayValues()[0];
  if (isOeeEntryTimestampHeader(headers[1], headers[2])) return true;

  const headerText = headers.map(normalizeHeaderText).join(" ");
  const hasDate = headerText.indexOf("date") >= 0 || headerText.indexOf("日期") >= 0;
  const hasProduct = headerText.indexOf("product") >= 0 || headerText.indexOf("产品") >= 0;
  const hasPart = headerText.indexOf("part") >= 0;
  const hasOutput = headerText.indexOf("good") >= 0 || headerText.indexOf("total quantity") >= 0 || headerText.indexOf("normal production") >= 0;
  return hasDate && hasProduct && hasPart && hasOutput;
}

function ensureOeeEntryTimestampColumns(sheet) {
  const headers = sheet.getRange(OEE_HEADER_ROW, 1, 1, Math.min(sheet.getLastColumn(), 90)).getDisplayValues()[0];
  const hasEntryTimestamp = isOeeEntryTimestampHeader(headers[1], headers[2]);
  const hasEntryDetails = hasEntryTimestamp && isOeeEntryDetailsHeader(headers[3], headers[4], headers[5]);
  const hasEntryOrderNo = hasEntryDetails && isOeeOrderNoHeader(headers[6]);
  if (hasEntryTimestamp && hasEntryDetails && hasEntryOrderNo) return false;

  const insertAfter = !hasEntryTimestamp ? 1 : (hasEntryDetails ? 6 : 3);
  const insertCount = !hasEntryTimestamp ? 6 : (hasEntryDetails ? 1 : 4);
  sheet.insertColumnsAfter(insertAfter, insertCount);
  const headerColumn = !hasEntryTimestamp ? 2 : (hasEntryDetails ? 7 : 4);
  const headerValues = !hasEntryTimestamp
    ? [[OEE_ENTRY_DATE_HEADER, OEE_ENTRY_TIME_HEADER, OEE_ENTRY_USER_HEADER, OEE_SUBMIT_TIME_HEADER, OEE_BUTTON_DETAILS_HEADER, OEE_ORDER_NO_HEADER]]
    : (hasEntryDetails
      ? [[OEE_ORDER_NO_HEADER]]
      : [[OEE_ENTRY_USER_HEADER, OEE_SUBMIT_TIME_HEADER, OEE_BUTTON_DETAILS_HEADER, OEE_ORDER_NO_HEADER]]);
  const headerRange = sheet.getRange(OEE_HEADER_ROW, headerColumn, 1, insertCount);
  const styleSource = sheet.getRange(OEE_HEADER_ROW, headerColumn + insertCount, 1, 1);
  styleSource.copyTo(headerRange, { contentsOnly: false });
  headerRange.setValues(headerValues);
  headerRange
    .setBackground("#fbbc04")
    .setFontColor("#000000")
    .setFontWeight("bold")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  sheet.setColumnWidth(2, 105);
  sheet.setColumnWidth(3, 90);
  sheet.setColumnWidth(4, 140);
  sheet.setColumnWidth(5, 145);
  sheet.setColumnWidth(6, 360);
  sheet.setColumnWidth(7, 150);
  if (sheet.getLastRow() >= OEE_FIRST_DATA_ROW) {
    const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    sheet.getRange(OEE_FIRST_DATA_ROW, 2, rowCount, 6).setNumberFormat("@").setWrap(true);
  }
  return true;
}

function migrateOeeEntryTimestampColumns() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  let sheets = 0;
  let inserted = 0;
  const insertedSheets = [];
  const skippedSheets = [];
  book.getSheets().forEach(function(sheet) {
    try {
      if (!isOeeDataSheet(sheet, machineByName)) return;
      sheets++;
      if (ensureOeeEntryTimestampColumns(sheet)) {
        inserted++;
        insertedSheets.push(sheet.getName());
      }
    } catch (error) {
      skippedSheets.push({
        sheet: sheet && typeof sheet.getName === "function" ? sheet.getName() : "",
        error: String(error && error.message ? error.message : error),
      });
    }
  });
  return { sheets: sheets, inserted: inserted, insertedSheets: insertedSheets, skippedSheets: skippedSheets };
}

function ensureOeeTestColumn(sheet) {
  const headers = sheet.getRange(OEE_HEADER_ROW, 1, 1, Math.min(sheet.getLastColumn(), 80)).getDisplayValues()[0];
  const detected = detectOeeOutputColumns(headers);
  if (detected.testQty) return false;
  if (!detected.ngQty || !detected.totalQty || detected.ngQty >= detected.totalQty) return false;

  sheet.insertColumnAfter(detected.ngQty);
  const testColumn = detected.ngQty + 1;
  const headerRange = sheet.getRange(OEE_HEADER_ROW, testColumn);
  sheet.getRange(OEE_HEADER_ROW, detected.ngQty).copyTo(headerRange, { contentsOnly: false });
  headerRange
    .setValue(OEE_TEST_HEADER)
    .setBackground("#fbbc04")
    .setFontColor("#d00000")
    .setFontWeight("bold")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  sheet.setColumnWidth(testColumn, Math.max(sheet.getColumnWidth(detected.ngQty), 72));
  if (sheet.getLastRow() >= OEE_FIRST_DATA_ROW) {
    const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    sheet.getRange(OEE_FIRST_DATA_ROW, testColumn, rowCount, 1).clearContent().setNumberFormat("0.##");
  }
  return true;
}

function migrateOeeTestColumns() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  let sheets = 0;
  let inserted = 0;
  let totalFormulas = 0;
  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_HEADER_ROW) return;
    sheets++;
    ensureOeeEntryTimestampColumns(sheet);
    if (ensureOeeTestColumn(sheet)) inserted++;
    const layout = getOeeLayout(sheet);
    if (sheet.getLastRow() >= OEE_FIRST_DATA_ROW) {
      const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
      const formulas = [];
      for (let index = 0; index < rowCount; index++) {
        formulas.push([buildTotalQuantityFormula(OEE_FIRST_DATA_ROW + index, layout)]);
      }
      sheet.getRange(OEE_FIRST_DATA_ROW, layout.totalQty, rowCount, 1).setFormulas(formulas);
      sheet.getRange(OEE_FIRST_DATA_ROW, layout.goodQty, rowCount, 3).setNumberFormat("0.##");
      totalFormulas += rowCount;
    }
  });
  return { sheets: sheets, inserted: inserted, totalFormulas: totalFormulas };
}

function migrateOeeMinuteInputColumns() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  let sheets = 0;
  let rows = 0;
  const skippedSheets = [];

  book.getSheets().forEach(function(sheet) {
    try {
      if (!isOeeDataSheet(sheet, machineByName)) return;
      ensureOeeEntryTimestampColumns(sheet);
      ensureOeeTestColumn(sheet);

      const layout = getOeeLayout(sheet);
      const lastRow = sheet.getLastRow();
      if (lastRow < OEE_FIRST_DATA_ROW) return;

      const rowCount = lastRow - OEE_FIRST_DATA_ROW + 1;
      const sourceMinutes = sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalMinutes, rowCount, 9).getValues();
      const currentNormalInputs = sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalSlot, rowCount, 1).getValues();
      const currentDowntimeInputs = sheet.getRange(OEE_FIRST_DATA_ROW, layout.downtimeStart, rowCount, 8).getValues();
      const identityValues = sheet.getRange(
        OEE_FIRST_DATA_ROW,
        layout.productName,
        rowCount,
        layout.partNo - layout.productName + 1
      ).getDisplayValues();

      const nextNormalInputs = [];
      const nextDowntimeInputs = [];
      let changedRows = 0;

      for (let index = 0; index < rowCount; index++) {
        const productName = String(identityValues[index][0] || "").trim();
        const partNo = String(identityValues[index][identityValues[index].length - 1] || "").trim();
        const minuteRow = sourceMinutes[index];
        const hasMinuteSource = minuteRow.some(function(value) {
          return value !== "" && value != null && !isNaN(Number(value));
        });

        if (!productName || !partNo || !hasMinuteSource) {
          nextNormalInputs.push(currentNormalInputs[index]);
          nextDowntimeInputs.push(currentDowntimeInputs[index]);
          continue;
        }

        const currentMinuteInputs = [currentNormalInputs[index][0]].concat(currentDowntimeInputs[index]);
        const hasCurrentInput = currentMinuteInputs.some(function(value) {
          return value !== "" && value != null && !isNaN(Number(value));
        });

        if (hasCurrentInput) {
          nextNormalInputs.push(currentNormalInputs[index]);
          nextDowntimeInputs.push(currentDowntimeInputs[index]);
        } else {
          nextNormalInputs.push([minuteNumber(minuteRow[0])]);
          nextDowntimeInputs.push(minuteRow.slice(1, 9).map(function(value) {
            return minuteNumber(value);
          }));
          changedRows++;
        }
      }

      if (changedRows > 0) {
        sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalSlot, rowCount, 1).setNumberFormat("0").setValues(nextNormalInputs);
        sheet.getRange(OEE_FIRST_DATA_ROW, layout.downtimeStart, rowCount, 8).setNumberFormat("0").setValues(nextDowntimeInputs);
        sheets++;
        rows += changedRows;
      }
    } catch (error) {
      skippedSheets.push({
        sheet: sheet && typeof sheet.getName === "function" ? sheet.getName() : "",
        error: String(error && error.message ? error.message : error),
      });
    }
  });

  return { sheets: sheets, rows: rows, skippedSheets: skippedSheets };
}

function repairOeeMinuteOutputValues() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const result = {
    sheets: 0,
    rows: 0,
    formulas: 0,
    skippedSheets: [],
  };

  book.getSheets().forEach(function(sheet) {
    try {
      if (!isOeeDataSheet(sheet, machineByName)) return;
      ensureOeeEntryTimestampColumns(sheet);
      ensureOeeTestColumn(sheet);

      const layout = getOeeLayout(sheet);
      const rowCount = Math.max(sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, 0);
      if (rowCount <= 0) return;

      const targetRange = sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalMinutes, rowCount, 9);
      const targetFormulas = targetRange.getFormulas();
      const nextFormulas = [];
      let changed = false;
      let changedRows = {};

      for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
        const rowNumber = OEE_FIRST_DATA_ROW + rowIndex;
        const expectedFormulas = buildOeeMinuteOutputFormulas(rowNumber, layout);
        nextFormulas.push(expectedFormulas);

        for (let columnIndex = 0; columnIndex < 9; columnIndex++) {
          const currentFormula = targetFormulas[rowIndex][columnIndex];
          if (currentFormula !== expectedFormulas[columnIndex]) {
            changed = true;
            changedRows[rowIndex] = true;
            result.formulas++;
          }
        }
      }

      if (changed) {
        targetRange.setNumberFormat("0.00").setFormulas(nextFormulas);
        result.sheets++;
        result.rows += Object.keys(changedRows).length;
      }
    } catch (error) {
      result.skippedSheets.push({
        sheet: sheet && typeof sheet.getName === "function" ? sheet.getName() : "",
        error: String(error && error.message ? error.message : error),
      });
    }
  });

  return result;
}

function ensureRowExists(sheet, row) {
  if (row > sheet.getMaxRows()) {
    sheet.insertRowsAfter(sheet.getMaxRows(), row - sheet.getMaxRows());
  }
}

function findOeeTemplateRow(sheet, layout, log, lastDataRow) {
  const product = normalizeLookup(log.productName);
  const partNo = normalizeLookup(log.partNo);
  const step = normalizeLookup(log.step || "-");

  for (let row = lastDataRow; row >= OEE_FIRST_DATA_ROW; row--) {
    const width = layout.hasStep ? 3 : 2;
    const values = sheet.getRange(row, layout.productName, 1, width).getDisplayValues()[0];
    const sameProduct = normalizeLookup(values[0]) === product;
    const samePart = normalizeLookup(values[1]) === partNo;
    const sameStep = !layout.hasStep || normalizeLookup(values[2] || "-") === step;
    if (sameProduct && samePart && sameStep) {
      return row;
    }
  }

  return Math.max(lastDataRow, OEE_FIRST_DATA_ROW);
}

function normalizeLookup(value) {
  return String(value == null ? "" : value).trim().replace(/\s+/g, " ").toLowerCase();
}

function copyOeeTemplateRow(sheet, templateRow, targetRow) {
  if (templateRow < OEE_FIRST_DATA_ROW || templateRow === targetRow) return;
  const lastColumn = sheet.getLastColumn();
  sheet
    .getRange(templateRow, 1, 1, lastColumn)
    .copyTo(sheet.getRange(targetRow, 1, 1, lastColumn), { contentsOnly: false });
  sheet.setRowHeight(targetRow, sheet.getRowHeight(templateRow));
}

function writeOeeInputRow(sheet, layout, row, log, options) {
  const normalMinutes = minuteNumber(log.normalMinutes);
  const downtimeMinutes = [
    minutesToSheetMinutes(log.changeoverMinutes),
    minutesToSheetMinutes(log.inspectionMinutes),
    minutesToSheetMinutes(log.equipmentRepairMinutes),
    minutesToSheetMinutes(log.moldRepairMinutes),
    minutesToSheetMinutes(log.materialChangeMinutes),
    minutesToSheetMinutes(log.emergencyStopMinutes),
    minutesToSheetMinutes(log.meetingMinutes),
    minutesToSheetMinutes(log.plannedStopMinutes),
  ];

  sheet.getRange(row, layout.sequence).setFormula("=ROW()-ROW($A$3)");
  if (layout.entryDate) {
    sheet
      .getRange(row, layout.entryDate)
      .setNumberFormat("@")
      .setValue(formatRecordDate(log.recordDate) || todayBangkok(new Date()));
  }
  if (layout.entryTime) {
    sheet
      .getRange(row, layout.entryTime)
      .setNumberFormat("@")
      .setValue(formatRecordTime(log.recordTime) || timeBangkok(new Date()));
  }
  if (layout.entryUser) {
    sheet
      .getRange(row, layout.entryUser)
      .setNumberFormat("@")
      .setValue(String(log.entryUser || log.userName || ""));
  }
  if (layout.submittedAt) {
    sheet
      .getRange(row, layout.submittedAt)
      .setNumberFormat("@")
      .setValue(formatRecordDateTime(log.submittedAt) || dateTimeBangkok(new Date()));
  }
  if (layout.buttonDetails) {
    sheet
      .getRange(row, layout.buttonDetails)
      .setNumberFormat("@")
      .setWrap(true)
      .setValue(String(log.buttonDetails || ""));
  }
  if (layout.productionOrderNo) {
    sheet
      .getRange(row, layout.productionOrderNo)
      .setNumberFormat("@")
      .setValue(String(log.productionOrderNo || ""));
  }
  sheet.getRange(row, layout.date).setNumberFormat("@").setValue(formatRecordDate(log.date) || todayBangkok(new Date()));
  sheet.getRange(row, layout.shift).setNumberFormat("@").setValue(String(toOriginalShift(log.shift) || ""));
  sheet.getRange(row, layout.productName).setNumberFormat("@").setValue(String(log.productName || ""));
  sheet.getRange(row, layout.partNo).setNumberFormat("@").setValue(String(log.partNo || ""));
  // A copied template must never carry a previous production run's tooling number.
  const toolingColumn = findOeeToolingNoColumn(sheet);
  // Updating the same run keeps its tooling number when this submission did not carry one.
  const toolingNo = String(log.toolingNo || "").trim();
  if (toolingColumn && (toolingNo || !(options && options.keepToolingWhenEmpty))) {
    sheet.getRange(row, toolingColumn).setNumberFormat("@").setValue(toolingNo);
  }
  if (layout.hasStep) {
    sheet.getRange(row, layout.step).setNumberFormat("@").setValue(String(log.step || "-"));
  }

  sheet.getRange(row, layout.normalSlot).setNumberFormat("0").setValue(normalMinutes);
  sheet.getRange(row, layout.downtimeStart, 1, downtimeMinutes.length).setNumberFormat("0");
  sheet.getRange(row, layout.downtimeStart, 1, downtimeMinutes.length).setValues([downtimeMinutes]);
  sheet
    .getRange(row, layout.normalMinutes, 1, 9)
    .setNumberFormat("0")
    .setFormulas([buildOeeMinuteOutputFormulas(row, layout)]);
  sheet.getRange(row, layout.goodQty).setNumberFormat("0.##").setValue(numberValue(log.goodQty));
  sheet.getRange(row, layout.ngQty).setNumberFormat("0.##").setValue(numberValue(log.ngQty));
  sheet
    .getRange(row, layout.testQty)
    .setNumberFormat("0.##")
    .setValue(numberValue(log.testQty) > 0 ? numberValue(log.testQty) : "");
  sheet.getRange(row, layout.totalQty).setFormula(buildTotalQuantityFormula(row, layout));
  sheet.getRange(row, layout.theoreticalEffectiveTime, 1, 6).setFormulas([
    buildOeeComputedFormulas(row, layout),
  ]);

  sheet.getRange(row, layout.theoreticalImpulse).setNumberFormat("0.##").setValue(numberValue(log.machineSpeed));
  sheet.getRange(row, layout.cavityQty).setNumberFormat("0.##").setValue(numberValue(log.cavityQty));
  sheet.getRange(row, layout.equipmentUtilizationRate, 1, 4).setNumberFormat("0.00%");
}

function repairOeeFormulas() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const loggedTestValues = getLoggedTestValueMap();
  let sheetCount = 0;
  let testValueCount = 0;
  let totalFormulaCount = 0;
  let computedFormulaCount = 0;

  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    // A tab replaced by the machine's preferred tab ("SW6 NLC" → "SW6 Door NLC") is not read: its rows are also
    // in the log sheet, and reading it showed them twice.
    const preferred = preferredOeeTabName_(machine.name, machine.id);
    if (preferred && preferred !== sheet.getName() && book.getSheetByName(preferred)) return;
    ensureOeeEntryTimestampColumns(sheet);
    ensureOeeTestColumn(sheet);

    const layout = getOeeLayout(sheet);
    const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    const width = layout.partNo - layout.productName + 1;
    const identityValues = sheet.getRange(OEE_FIRST_DATA_ROW, layout.productName, rowCount, width).getDisplayValues();
    const sourceWidth = layout.hasStep ? layout.step : layout.partNo;
    const sourceValues = sheet.getRange(OEE_FIRST_DATA_ROW, 1, rowCount, sourceWidth).getValues();
    const testRange = sheet.getRange(OEE_FIRST_DATA_ROW, layout.testQty, rowCount, 1);
    const testValues = testRange.getValues();
    const testFormulas = testRange.getFormulas();
    const totalRange = sheet.getRange(OEE_FIRST_DATA_ROW, layout.totalQty, rowCount, 1);
    const totalFormulas = totalRange.getFormulas();
    const computedRange = sheet.getRange(OEE_FIRST_DATA_ROW, layout.theoreticalEffectiveTime, rowCount, 6);
    const computedFormulas = computedRange.getFormulas();
    let testChanged = false;
    let totalChanged = false;
    let computedChanged = false;

    sheetCount++;
    for (let index = 0; index < rowCount; index++) {
      const row = OEE_FIRST_DATA_ROW + index;
      const productName = String(identityValues[index][0] || "").trim();
      const partNo = String(identityValues[index][width - 1] || "").trim();
      if (!productName || !partNo) continue;

      const logKey = buildOeeLogKey({
        date: formatLegacyDate(sourceValues[index][layout.date - 1]),
        shift: toOriginalShift(sourceValues[index][layout.shift - 1]),
        machineName: machine.name,
        productName: productName,
        partNo: partNo,
        step: layout.hasStep ? String(sourceValues[index][layout.step - 1] || "-").trim() || "-" : "-",
      });
      if (Object.prototype.hasOwnProperty.call(loggedTestValues, logKey)) {
        const loggedTest = loggedTestValues[logKey];
        const nextTestValue = numberValue(loggedTest) > 0 ? numberValue(loggedTest) : "";
        if (testFormulas[index][0] || testValues[index][0] !== nextTestValue) {
          testValues[index][0] = nextTestValue;
          testValueCount++;
          testChanged = true;
        }
      } else if (testFormulas[index][0]) {
        testValues[index][0] = "";
        testValueCount++;
        testChanged = true;
      }

      const expectedFormula = buildTotalQuantityFormula(row, layout);
      if (totalFormulas[index][0] !== expectedFormula) {
        totalFormulas[index][0] = expectedFormula;
        totalFormulaCount++;
        totalChanged = true;
      }

      const expectedComputedFormulas = buildOeeComputedFormulas(row, layout);
      for (let computedIndex = 0; computedIndex < expectedComputedFormulas.length; computedIndex++) {
        if (computedFormulas[index][computedIndex] !== expectedComputedFormulas[computedIndex]) {
          computedFormulas[index][computedIndex] = expectedComputedFormulas[computedIndex];
          computedFormulaCount++;
          computedChanged = true;
        }
      }
    }

    if (testChanged) {
      testRange.setValues(testValues);
    }
    if (totalChanged) {
      totalRange.setFormulas(totalFormulas);
    }
    if (computedChanged) {
      computedRange.setFormulas(computedFormulas);
      sheet.getRange(OEE_FIRST_DATA_ROW, layout.equipmentUtilizationRate, rowCount, 4).setNumberFormat("0.00%");
    }
  });

  return {
    sheets: sheetCount,
    testValues: testValueCount,
    totalFormulas: totalFormulaCount,
    computedFormulas: computedFormulaCount,
  };
}

function repairSheetTypes() {
  const book = getWorkbook();
  let typedRows = 0;
  let typedSheets = 0;

  typedRows += rewriteTypedDataRows(ensureSheet(LOG_SHEET, LOG_HEADERS), LOG_HEADERS, LOG_NUMBER_HEADERS);
  typedSheets++;
  typedRows += rewriteTypedDataRows(ensureSheet(MACHINE_SHEET, MACHINE_HEADERS), MACHINE_HEADERS, MACHINE_NUMBER_HEADERS);
  typedSheets++;
  typedRows += rewriteTypedDataRows(ensureSheet(PRODUCT_MASTER_SHEET, PRODUCT_MASTER_HEADERS), PRODUCT_MASTER_HEADERS, PRODUCT_NUMBER_HEADERS);
  typedSheets++;
  typedRows += rewriteTypedDataRows(ensureSheet(EMPLOYEE_STATUS_SHEET, EMPLOYEE_STATUS_HEADERS), EMPLOYEE_STATUS_HEADERS, EMPLOYEE_STATUS_NUMBER_HEADERS);
  typedSheets++;

  const machineByName = getMachineMap();
  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    // A tab replaced by the machine's preferred tab ("SW6 NLC" → "SW6 Door NLC") is not read: its rows are also
    // in the log sheet, and reading it showed them twice.
    const preferred = preferredOeeTabName_(machine.name, machine.id);
    if (preferred && preferred !== sheet.getName() && book.getSheetByName(preferred)) return;
    ensureOeeEntryTimestampColumns(sheet);
    ensureOeeTestColumn(sheet);
    const layout = getOeeLayout(sheet);
    const rowCount = sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1;
    if (layout.entryDate) sheet.getRange(OEE_FIRST_DATA_ROW, layout.entryDate, rowCount, 1).setNumberFormat("yyyy-mm-dd");
    if (layout.entryTime) sheet.getRange(OEE_FIRST_DATA_ROW, layout.entryTime, rowCount, 1).setNumberFormat("@");
    if (layout.entryUser) sheet.getRange(OEE_FIRST_DATA_ROW, layout.entryUser, rowCount, 1).setNumberFormat("@");
    if (layout.submittedAt) sheet.getRange(OEE_FIRST_DATA_ROW, layout.submittedAt, rowCount, 1).setNumberFormat("@");
    if (layout.buttonDetails) sheet.getRange(OEE_FIRST_DATA_ROW, layout.buttonDetails, rowCount, 1).setNumberFormat("@").setWrap(true);
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.date, rowCount, 1).setNumberFormat("yyyy-mm-dd");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.shift, rowCount, 1).setNumberFormat("@");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.productName, rowCount, 1).setNumberFormat("@");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.partNo, rowCount, 1).setNumberFormat("@");
    if (layout.hasStep) {
      sheet.getRange(OEE_FIRST_DATA_ROW, layout.step, rowCount, 1).setNumberFormat("@");
    }
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalSlot, rowCount, 1).setNumberFormat("0");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.downtimeStart, rowCount, 8).setNumberFormat("0");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.goodQty, rowCount, 3).setNumberFormat("0.##");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.theoreticalImpulse, rowCount, 1).setNumberFormat("0.##");
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.cavityQty, rowCount, 1).setNumberFormat("0.##");
    typedSheets++;
  });

  return { sheets: typedSheets, rows: typedRows };
}

function repairNegativeOeeMinuteValues() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const result = {
    sheets: 0,
    rows: 0,
    cells: 0,
    skipped: [],
  };

  book.getSheets().forEach(function(sheet) {
    try {
      if (!isOeeDataSheet(sheet, machineByName)) return;
      ensureOeeEntryTimestampColumns(sheet);
      ensureOeeTestColumn(sheet);
      const layout = getOeeLayout(sheet);
      const rowCount = Math.max(sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, 0);
      if (rowCount <= 0) return;

      const minuteRanges = [
        { start: layout.normalSlot, width: 1 },
        { start: layout.downtimeStart, width: 8 },
      ];
      let sheetChanged = false;
      let changedRows = {};

      minuteRanges.forEach(function(item) {
        if (!item.start || item.start < 1 || item.width < 1) return;
        const range = sheet.getRange(OEE_FIRST_DATA_ROW, item.start, rowCount, item.width);
        const values = range.getValues();
        let changed = false;
        for (let rowIndex = 0; rowIndex < values.length; rowIndex++) {
          for (let columnIndex = 0; columnIndex < values[rowIndex].length; columnIndex++) {
            const value = values[rowIndex][columnIndex];
            if (value === "" || value == null || isNaN(Number(value))) continue;
            if (Number(value) < 0) {
              values[rowIndex][columnIndex] = 0;
              changed = true;
              sheetChanged = true;
              changedRows[rowIndex] = true;
              result.cells++;
            }
          }
        }
        if (changed) {
          range.setValues(values);
        }
      });

      if (sheetChanged) {
        result.sheets++;
        result.rows += Object.keys(changedRows).length;
      }
    } catch (error) {
      result.skipped.push({
        sheet: sheet && typeof sheet.getName === "function" ? sheet.getName() : "",
        error: String(error && error.message ? error.message : error),
      });
    }
  });

  return result;
}

function repairOeeMinutePrecision() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const result = {
    sheets: 0,
    rows: 0,
    cells: 0,
    skipped: [],
  };

  book.getSheets().forEach(function(sheet) {
    try {
      if (!isOeeDataSheet(sheet, machineByName)) return;
      ensureOeeEntryTimestampColumns(sheet);
      ensureOeeTestColumn(sheet);
      const layout = getOeeLayout(sheet);
      const rowCount = Math.max(sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, 0);
      if (rowCount <= 0) return;

      const minuteRanges = [
        { start: layout.normalSlot, width: 1 },
        { start: layout.downtimeStart, width: 8 },
      ];
      let sheetChanged = false;
      const changedRows = {};

      minuteRanges.forEach(function(item) {
        if (!item.start || item.start < 1 || item.width < 1) return;
        const range = sheet.getRange(OEE_FIRST_DATA_ROW, item.start, rowCount, item.width);
        const values = range.getValues();
        let changed = false;
        for (let rowIndex = 0; rowIndex < values.length; rowIndex++) {
          for (let columnIndex = 0; columnIndex < values[rowIndex].length; columnIndex++) {
            const value = values[rowIndex][columnIndex];
            if (value === "" || value == null || isNaN(Number(value))) continue;
            const rounded = minuteNumber(value);
            if (Number(value) !== rounded) {
              values[rowIndex][columnIndex] = rounded;
              changed = true;
              sheetChanged = true;
              changedRows[rowIndex] = true;
              result.cells++;
            }
          }
        }
        if (changed) {
          range.setNumberFormat("0").setValues(values);
        } else {
          range.setNumberFormat("0");
        }
      });

      if (sheetChanged) {
        result.sheets++;
        result.rows += Object.keys(changedRows).length;
      }
    } catch (error) {
      result.skipped.push({
        sheet: sheet && typeof sheet.getName === "function" ? sheet.getName() : "",
        error: String(error && error.message ? error.message : error),
      });
    }
  });

  return result;
}

function auditOeeMachineSheets() {
  const entryColumns = migrateOeeEntryTimestampColumns();
  const testColumns = migrateOeeTestColumns();
  const minuteInputColumns = migrateOeeMinuteInputColumns();
  const negativeMinutes = repairNegativeOeeMinuteValues();
  const minutePrecision = repairOeeMinutePrecision();
  const minuteOutputValues = repairOeeMinuteOutputValues();
  const formulas = repairOeeFormulas();
  const types = repairSheetTypes();
  const styles = formatOeeMachineSheets();
  const historySheet = ensureSubmitHistorySheet();

  return {
    entryColumns: entryColumns,
    testColumns: testColumns,
    minuteInputColumns: minuteInputColumns,
    negativeMinutes: negativeMinutes,
    minutePrecision: minutePrecision,
    minuteOutputValues: minuteOutputValues,
    formulas: formulas,
    types: types,
    styles: styles,
    storage: {
      logSheet: LOG_SHEET,
      submitHistorySheet: historySheet.getName(),
      submitHistorySheetId: historySheet.getSheetId(),
    },
    refreshedAt: new Date().toISOString(),
  };
}

function formatOeeMachineSheets() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const result = {
    sheets: 0,
    rows: 0,
    skipped: [],
  };

  book.getSheets().forEach(function(sheet) {
    if (!isOeeDataSheet(sheet, machineByName)) return;
    try {
      ensureOeeEntryTimestampColumns(sheet);
      ensureOeeTestColumn(sheet);
      const layout = getOeeLayout(sheet);
      const rowCount = Math.max(sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, 0);
      const lastColumn = Math.max(sheet.getLastColumn(), layout.oeeRate || 0);

      try {
        sheet.setFrozenRows(OEE_HEADER_ROW);
      } catch (freezeRowsError) {
        // Some imported sheets contain merged title cells; formatting should continue.
      }
      try {
        sheet.setFrozenColumns(Math.min(10, lastColumn));
      } catch (freezeColumnsError) {
        // Some imported sheets contain merged title cells; formatting should continue.
      }
      sheet.getRange(OEE_HEADER_ROW, 1, 1, lastColumn)
        .setBackground("#fbbc04")
        .setFontColor("#000000")
        .setFontWeight("bold")
        .setHorizontalAlignment("center")
        .setVerticalAlignment("middle")
        .setWrap(true);
      sheet.getRange(1, 1, 2, lastColumn)
        .setHorizontalAlignment("center")
        .setVerticalAlignment("middle")
        .setWrap(true);
      if (lastColumn >= 35) {
        sheet.getRange(1, 35, 1, 1)
          .setBackground("#ff0000")
          .setFontColor("#000000")
          .setFontWeight("bold")
          .setHorizontalAlignment("center");
      }

      applyOeeMachineDataFormats(sheet, layout, rowCount);
      applyOeeMachineColumnWidths(sheet, layout, lastColumn);

      result.sheets++;
      result.rows += rowCount;
    } catch (error) {
      result.skipped.push({
        sheet: sheet.getName(),
        error: String(error && error.message ? error.message : error),
      });
    }
  });

  return result;
}

function applyOeeMachineDataFormats(sheet, layout, rowCount) {
  if (rowCount <= 0) return;

  if (layout.entryDate) sheet.getRange(OEE_FIRST_DATA_ROW, layout.entryDate, rowCount, 1).setNumberFormat("yyyy-mm-dd");
  if (layout.entryTime) sheet.getRange(OEE_FIRST_DATA_ROW, layout.entryTime, rowCount, 1).setNumberFormat("@");
  if (layout.entryUser) sheet.getRange(OEE_FIRST_DATA_ROW, layout.entryUser, rowCount, 1).setNumberFormat("@");
  if (layout.submittedAt) sheet.getRange(OEE_FIRST_DATA_ROW, layout.submittedAt, rowCount, 1).setNumberFormat("@");
  if (layout.buttonDetails) sheet.getRange(OEE_FIRST_DATA_ROW, layout.buttonDetails, rowCount, 1).setNumberFormat("@").setWrap(true);

  sheet.getRange(OEE_FIRST_DATA_ROW, layout.date, rowCount, 1).setNumberFormat("yyyy-mm-dd");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.shift, rowCount, 1).setNumberFormat("@");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.productName, rowCount, 1).setNumberFormat("@").setWrap(true);
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.partNo, rowCount, 1).setNumberFormat("@").setWrap(true);
  if (layout.hasStep) {
    sheet.getRange(OEE_FIRST_DATA_ROW, layout.step, rowCount, 1).setNumberFormat("@").setWrap(true);
  }

  sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalSlot, rowCount, 1).setNumberFormat("0");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.downtimeStart, rowCount, 8).setNumberFormat("0");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.normalMinutes, rowCount, 9).setNumberFormat("0");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.goodQty, rowCount, 4).setNumberFormat("0.##");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.theoreticalImpulse, rowCount, 4).setNumberFormat("0.##");
  sheet.getRange(OEE_FIRST_DATA_ROW, layout.equipmentUtilizationRate, rowCount, 4).setNumberFormat("0.00%");
}

function applyOeeMachineColumnWidths(sheet, layout, lastColumn) {
  sheet.setColumnWidth(1, 55);
  if (lastColumn >= 2) sheet.setColumnWidth(2, 105);
  if (lastColumn >= 3) sheet.setColumnWidth(3, 90);
  if (lastColumn >= 4) sheet.setColumnWidth(4, 140);
  if (lastColumn >= 5) sheet.setColumnWidth(5, 145);
  if (lastColumn >= 6) sheet.setColumnWidth(6, 360);
  sheet.setColumnWidth(layout.productName, 145);
  sheet.setColumnWidth(layout.partNo, 120);
  if (layout.hasStep) sheet.setColumnWidth(layout.step, 70);
  if (lastColumn > layout.normalSlot) {
    sheet.setColumnWidths(layout.normalSlot, lastColumn - layout.normalSlot + 1, 72);
  }
}

function rewriteTypedDataRows(sheet, headers, numberHeaders) {
  applySheetTypeFormats(sheet, headers, numberHeaders);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return 0;
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const rewritten = values.map(function(row) {
    return headers.map(function(header, index) {
      return serializeTypedValue(header, row[index], numberHeaders);
    });
  });
  sheet.getRange(2, 1, rewritten.length, headers.length).setValues(rewritten);
  return rewritten.length;
}

function getLoggedTestValueMap() {
  const sheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const rows = sheet.getDataRange().getValues();
  const map = {};
  if (rows.length <= 1) return map;

  const headers = rows[0];
  rows.slice(1).forEach(function(row) {
    if (!row.some(function(cell) { return cell !== ""; })) return;
    const log = rowToObject(headers, row);
    const testQty = numberValue(log.testQty);
    if (testQty <= 0) return;
    map[buildOeeLogKey(log)] = testQty;
  });
  return map;
}

function buildOeeLogKey(log) {
  return [
    formatLegacyDate(log.date),
    toOriginalShift(log.shift),
    normalizeSheetName(log.machineName),
    normalizeLookup(log.productName),
    normalizeLookup(log.partNo),
    normalizeLookup(log.step || "-"),
  ].join("::");
}

function buildDuplicateOeeLogKey(log) {
  return [
    formatLegacyDate(log.date),
    toOriginalShift(log.shift),
    normalizeSheetName(log.machineName),
    normalizeLookup(log.partNo),
    normalizeLookup(log.step || "-"),
  ].join("::");
}

function minutesToSheetMinutes(value) {
  return minuteNumber(value);
}

function numberValue(value) {
  const number = Number(value || 0);
  return isFinite(number) ? number : 0;
}

function minuteNumber(value) {
  return Math.max(Math.round(numberValue(value)), 0);
}

function nonNegativeNumber(value) {
  return Math.max(roundNumber(value), 0);
}

function normalizeProductionLogMinuteFields(log) {
  const next = Object.assign({}, log);
  [
    "workMinutes",
    "normalMinutes",
    "timeSlots",
    "changeoverMinutes",
    "inspectionMinutes",
    "equipmentRepairMinutes",
    "moldRepairMinutes",
    "materialChangeMinutes",
    "emergencyStopMinutes",
    "meetingMinutes",
    "plannedStopMinutes",
    "newModelMinutes",
  ].forEach(function(key) {
    next[key] = minuteNumber(next[key]);
  });
  repairProductionLogMinuteConsistency(next);
  validateProductionLogMinuteConsistency(next);
  return next;
}

function productionLogOutputQty(log) {
  return numberValue(log.goodQty) + numberValue(log.ngQty) + numberValue(log.testQty);
}

function productionLogDowntimeMinutes(log) {
  return sumValues([
    log.changeoverMinutes,
    log.inspectionMinutes,
    log.equipmentRepairMinutes,
    log.moldRepairMinutes,
    log.materialChangeMinutes,
    log.emergencyStopMinutes,
    log.meetingMinutes,
    log.plannedStopMinutes,
    log.newModelMinutes,
  ]);
}

function repairProductionLogMinuteConsistency(log) {
  if (productionLogOutputQty(log) <= 0) {
    return log;
  }
  const downtimeMinutes = minuteNumber(productionLogDowntimeMinutes(log));
  if (minuteNumber(log.workMinutes) <= 0 && minuteNumber(log.normalMinutes) > 0) {
    log.workMinutes = minuteNumber(log.normalMinutes + downtimeMinutes);
    log.timeSlots = minuteNumber(log.workMinutes);
  }
  if (minuteNumber(log.normalMinutes) <= 0 && minuteNumber(log.workMinutes) > downtimeMinutes) {
    log.normalMinutes = minuteNumber(log.workMinutes - downtimeMinutes);
  }
  if (minuteNumber(log.normalMinutes) <= 0) {
    const currentWorkMinutes = minuteNumber(log.workMinutes);
    log.normalMinutes = 1;
    log.workMinutes = minuteNumber(Math.max(currentWorkMinutes, downtimeMinutes + 1));
    log.timeSlots = minuteNumber(log.workMinutes);
    const fallbackNote = "ระบบเติมเวลาผลิตขั้นต่ำอัตโนมัติ เนื่องจากมี Good/NG/Test แต่ตัวจับเวลาหน้าเว็บหลุด";
    if (String(log.buttonDetails || "").indexOf(fallbackNote) < 0) {
      log.buttonDetails = [log.buttonDetails, fallbackNote].filter(Boolean).join(" | ");
    }
  }
  return log;
}

function validateProductionLogMinuteConsistency(log) {
  if (productionLogOutputQty(log) <= 0) {
    return;
  }
  if (minuteNumber(log.normalMinutes) > 0) {
    return;
  }
  repairProductionLogMinuteConsistency(log);
}

function sumValues(values) {
  return values.reduce((sum, value) => sum + numberValue(value), 0);
}

function roundNumber(value) {
  return Math.round(numberValue(value) * 100) / 100;
}

function buildTotalQuantityFormula(row, layout) {
  return [
    "=",
    columnToLetter(layout.goodQty),
    row,
    "+",
    columnToLetter(layout.ngQty),
    row,
    "+",
    columnToLetter(layout.testQty),
    row,
  ].join("");
}

function buildOeeMinuteOutputFormulas(row, layout) {
  const startColumn = layout.normalSlot;
  const formulas = [];
  for (let index = 0; index < 9; index++) {
    const sourceCell = columnToLetter(startColumn + index) + row;
    formulas.push('=IF(' + sourceCell + '="","",MAX(' + sourceCell + ',0))');
  }
  return formulas;
}

function buildTheoreticalEffectiveTimeFormula(row, layout) {
  return "=IFERROR(" +
    columnToLetter(layout.totalQty) + row +
    "/(" + columnToLetter(layout.theoreticalImpulse) + row +
    "*" + columnToLetter(layout.cavityQty) + row + "),0)";
}

function buildTotalProductionTimeFormula(row, layout) {
  const normalColumn = layout.normalMinutes;
  const downtimeColumn = layout.normalMinutes + 1;
  const cells = [
    "MAX(" + columnToLetter(normalColumn) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn + 1) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn + 2) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn + 3) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn + 4) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn + 5) + row + ",0)",
    "MAX(" + columnToLetter(downtimeColumn + 6) + row + ",0)",
    // downtimeColumn + 7 is planned stop (X): not part of planned production time.
  ];
  // Planned time = every entered minute except planned stop (X). All rows of one date + shift on this machine
  // together never pass the 10.5-hour shift plan (630 min); when they do, every row is scaled down by the same
  // factor (as the web and KPI sheets do).
  const first = OEE_FIRST_DATA_ROW;
  const whole = function(column) { return "$" + columnToLetter(column) + "$" + first + ":$" + columnToLetter(column); };
  const sameShift = function(column) {
    return "SUMIFS(" + whole(column) + "," + whole(layout.date) + "," + columnToLetter(layout.date) + row + "," + whole(layout.shift) + "," + columnToLetter(layout.shift) + row + ")";
  };
  const shiftMinutes = [];
  for (let offset = 0; offset < 8; offset++) shiftMinutes.push(sameShift(normalColumn + offset));
  return "=IFERROR((" + cells.join("+") + ")*MIN(1," + KPI_SHIFT_PLAN_MINUTES + "/(" + shiftMinutes.join("+") + ")),0)";
}

function buildEquipmentUtilizationRateFormula(row, layout) {
  return "=IFERROR(" +
    columnToLetter(layout.theoreticalEffectiveTime) + row +
    "/MAX(" + columnToLetter(layout.normalMinutes) + row + ",0)" +
    ",0)";
}

function buildPassRateFormula(row, layout) {
  return "=IFERROR(" +
    columnToLetter(layout.goodQty) + row +
    "/(" + columnToLetter(layout.goodQty) + row +
    "+" + columnToLetter(layout.ngQty) + row + "),0)";
}

// A never passes 100%: run time above the capped plan counts as fully available (PPT = max(plan, run)).
function buildTimeUtilizationRateFormula(row, layout) {
  return "=IFERROR(MIN(1," +
    "MAX(" + columnToLetter(layout.normalMinutes) + row + ",0)" +
    "/" + columnToLetter(layout.totalProductionTime) + row +
    "),0)";
}

// OEE = A × P × Q (JRTL-PRD-PRO-OEE-001): performance × quality × availability.
function buildOeeRateFormula(row, layout) {
  return "=IFERROR(" +
    columnToLetter(layout.equipmentUtilizationRate) + row +
    "*" + columnToLetter(layout.passRate) + row +
    "*" + columnToLetter(layout.timeUtilizationRate) + row +
    ",0)";
}

function buildOeeComputedFormulas(row, layout) {
  return [
    buildTheoreticalEffectiveTimeFormula(row, layout),
    buildTotalProductionTimeFormula(row, layout),
    buildEquipmentUtilizationRateFormula(row, layout),
    buildPassRateFormula(row, layout),
    buildTimeUtilizationRateFormula(row, layout),
    buildOeeRateFormula(row, layout),
  ];
}

function columnToLetter(column) {
  let letter = "";
  while (column > 0) {
    const modulo = (column - 1) % 26;
    letter = String.fromCharCode(65 + modulo) + letter;
    column = Math.floor((column - modulo) / 26);
  }
  return letter;
}

function parseSheetDate(value) {
  const text = String(value || "");
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value || "";
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function toOriginalShift(value) {
  const text = String(value || "").trim();
  const lower = text.toLowerCase();
  if (text === "白" || text === "็ฝ" || lower === "day" || text.toUpperCase() === "A" || lower.indexOf("day") >= 0 || text.indexOf("เช้า") >= 0 || text.indexOf("กลางวัน") >= 0) return "白";
  if (text === "夜" || text === "ๅค\u009c" || lower === "night" || text.toUpperCase() === "B" || lower.indexOf("night") >= 0 || text.indexOf("ดึก") >= 0 || text.indexOf("กลางคืน") >= 0) return "夜";
  return text;
}

function isNightShift(shift) {
  return toOriginalShift(shift) === "夜";
}

function getLogs(limit) {
  const sheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return getLegacyOeeLogs().slice(0, limit);
  const headers = values[0];
  const productionLogs = values
    .slice(1)
    .filter((row) => row.some((cell) => cell !== ""))
    .map((row) => rowToObject(headers, row))
    .filter(isUsableLog)
    .filter(function(log) {
      return isVisibleMachineId(log.machineId);
    })
    .reverse();
  return mergeLogs(productionLogs, getLegacyOeeLogs().filter(function(log) {
    return isVisibleMachineId(log.machineId);
  })).slice(0, limit);
}

function refreshKpiSheets() {
  const book = getWorkbook();
  const refreshedAt = new Date().toISOString();
  ensureKpiAutoRefreshTrigger();
  const capacityLookup = {};
  // Reads every log; the dashboard's list is refreshed from the same read.
  const rawLogs = getLogsCached_(100000, true);
  // The analytics page reads the same logs: refresh its cached summary while they are in memory.
  try { writeProductionDailyCache_(buildProductionDaily_(rawLogs)); } catch (error) { console.error("productionDaily cache refresh failed: " + error); }
  const logs = dedupeKpiLogs(rawLogs, capacityLookup);
  const duplicateRowsRemoved = rawLogs.length - logs.length;
  const machineRows = buildKpiMachineRows(logs);
  const machineStepRows = buildKpiMachineStepRows(logs);
  const machineJobStepRows = buildKpiMachineJobStepRows(logs);
  const dailyRows = buildKpiDailyRows(logs);
  const mainTarget = writeKpiReportToBook(
    book,
    logs,
    machineRows,
    machineStepRows,
    machineJobStepRows,
    dailyRows,
    rawLogs.length,
    duplicateRowsRemoved,
    refreshedAt,
    true
  );
  return {
    spreadsheetId: book.getId(),
    spreadsheetUrl: book.getUrl(),
    refreshedAt: refreshedAt,
    rowsDownloaded: rawLogs.length,
    rowsUsed: logs.length,
    duplicateRowsRemoved: duplicateRowsRemoved,
    machineGroups: machineRows.length,
    machineStepGroups: machineStepRows.length,
    machineJobStepGroups: machineJobStepRows.length,
    dailyRows: dailyRows.length,
    sheets: [
      KPI_DASHBOARD_SHEET,
      KPI_MACHINE_SHEET,
      KPI_MACHINE_STEP_SHEET,
      KPI_MACHINE_JOB_STEP_SHEET,
      KPI_DAILY_DETAIL_SHEET,
      KPI_NOTES_SHEET,
    ],
    targets: [mainTarget],
  };
}

function writeKpiReportToBook(book, logs, machineRows, machineStepRows, machineJobStepRows, dailyRows, rawCount, duplicateRowsRemoved, refreshedAt, includeDailyDetail) {
  const sheets = [
    KPI_DASHBOARD_SHEET,
    KPI_MACHINE_SHEET,
    KPI_MACHINE_STEP_SHEET,
    KPI_MACHINE_JOB_STEP_SHEET,
    KPI_NOTES_SHEET,
  ];
  writeKpiDashboardSheet(book, logs, machineRows, machineStepRows, machineJobStepRows, rawCount, duplicateRowsRemoved, refreshedAt);
  writeKpiSheet(book, KPI_MACHINE_SHEET, getKpiMachineHeaders(), machineRows, getKpiMachineFormatRules());
  writeKpiSheet(book, KPI_MACHINE_STEP_SHEET, getKpiMachineStepHeaders(), machineStepRows, getKpiMachineStepFormatRules());
  writeKpiSheet(book, KPI_MACHINE_JOB_STEP_SHEET, getKpiMachineJobStepHeaders(), machineJobStepRows, getKpiMachineJobStepFormatRules());
  if (includeDailyDetail) {
    writeKpiSheet(book, KPI_DAILY_DETAIL_SHEET, getKpiDailyHeaders(), dailyRows, getKpiDailyFormatRules());
    sheets.splice(4, 0, KPI_DAILY_DETAIL_SHEET);
  }
  writeKpiSheet(book, KPI_NOTES_SHEET, ["Item", "Detail"], buildKpiNotesRows(refreshedAt, rawCount, rawCount - duplicateRowsRemoved, duplicateRowsRemoved), []);
  return {
    ok: true,
    spreadsheetId: book.getId(),
    spreadsheetUrl: book.getUrl(),
    sheets: sheets,
  };
}

function writeKpiReportsToPdBooks(logs, machineRows, machineStepRows, machineJobStepRows, dailyRows, rawCount, duplicateRowsRemoved, refreshedAt) {
  return [];
}

function ensureKpiAutoRefreshTrigger() {
  try {
    const exists = ScriptApp.getProjectTriggers().some(function(trigger) {
      return trigger.getHandlerFunction() === KPI_AUTO_REFRESH_HANDLER;
    });
    if (!exists) {
      ScriptApp.newTrigger(KPI_AUTO_REFRESH_HANDLER).timeBased().everyMinutes(10).create();
    }
  } catch (error) {
    // Web-app calls can still refresh KPI even if trigger permission has not been granted yet.
  }
}

function openPdSpreadsheet(source) {
  throw new Error("PD Sheets integration is disabled.");
}

function getNativePdSpreadsheetId(source) {
  return "";
}

function parseJsonSafe(value) {
  try {
    return value ? JSON.parse(value) : null;
  } catch (error) {
    return null;
  }
}

function buildKpiCapacityLookup() {
  return {};
}

function readPdCapacityRows(book, source) {
  return [];
}

function isKpiOutputSheet(name) {
  const normalized = String(name || "").trim().toLowerCase();
  if (normalized.indexOf("kpi_") === 0) return true;
  return [
    KPI_DASHBOARD_SHEET,
    KPI_MACHINE_SHEET,
    KPI_MACHINE_STEP_SHEET,
    KPI_MACHINE_JOB_STEP_SHEET,
    KPI_DAILY_DETAIL_SHEET,
    KPI_NOTES_SHEET,
  ].indexOf(normalized) >= 0;
}

function detectPdCapacityLayout(values) {
  let best = null;
  values.forEach(function(row, rowIndex) {
    const headers = row.map(normalizeKpiKey);
    const partNoIndex = findPdHeaderIndex(headers, ["PARTNO", "PARTNUMBER", "PN"]);
    const partNameIndex = findPdHeaderIndex(headers, ["PARTNAME", "PRODUCTNAME", "PRODUCT", "ITEMNAME"]);
    const stepIndex = findPdHeaderIndex(headers, ["STEP"]);
    const machineIndex = findPdHeaderIndex(headers, ["MCNO", "M/CNO", "MACHINE", "M/C"]);
    const targetIndex = findPdTargetIndex(headers);
    const score =
      (partNoIndex >= 0 ? 4 : 0) +
      (partNameIndex >= 0 ? 2 : 0) +
      (stepIndex >= 0 ? 2 : 0) +
      (machineIndex >= 0 ? 2 : 0) +
      (targetIndex >= 0 ? 4 : 0);
    if (!best || score > best.score) {
      best = {
        score: score,
        headerRow: rowIndex,
        partNoIndex: partNoIndex >= 0 ? partNoIndex : 2,
        partNameIndex: partNameIndex >= 0 ? partNameIndex : 1,
        stepIndex: stepIndex >= 0 ? stepIndex : 3,
        machineIndex: machineIndex,
        targetIndex: targetIndex,
      };
    }
  });
  if (!best || best.score < 4) return null;
  return best;
}

function findPdHeaderIndex(headers, tokens) {
  for (let index = 0; index < headers.length; index++) {
    if (tokens.some(function(token) { return headers[index].indexOf(token) >= 0; })) return index;
  }
  return -1;
}

function findPdTargetIndex(headers) {
  let fallback = -1;
  for (let index = 0; index < headers.length; index++) {
    const header = headers[index];
    if (!header) continue;
    if (header.indexOf("TARGET8") >= 0 || header.indexOf("TARGET/HOUR") >= 0 || header.indexOf("TARGET") >= 0) return index;
    if (header.indexOf("8HOUR") >= 0 || header.indexOf("8HR") >= 0) fallback = index;
  }
  return fallback;
}

function extractPdCapacityRow(row, layout, source, sheetName) {
  const partNo = normalizeKpiText(row[layout.partNoIndex]);
  const productName = normalizeKpiText(row[layout.partNameIndex]);
  const step = normalizeKpiText(row[layout.stepIndex], "-");
  const machineName = layout.machineIndex >= 0 ? normalizeKpiText(row[layout.machineIndex]) : "";
  const target8h = getPdCapacityTarget(row, layout.targetIndex);
  if ((!partNo && !productName) || target8h <= 0) return null;
  return {
    sourceLabel: source.label,
    sheetName: sheetName,
    machineName: machineName,
    machineAlias: sheetName,
    productName: productName,
    partNo: partNo,
    step: step,
    target8h: target8h,
    speedPcsPerMinute: target8h / 480,
  };
}

function getPdCapacityTarget(row, targetIndex) {
  if (targetIndex >= 0) {
    const target = numberValue(String(row[targetIndex] || "").replace(/,/g, ""));
    if (target > 0) return target;
  }
  for (let index = row.length - 1; index >= 0; index--) {
    const value = numberValue(String(row[index] || "").replace(/,/g, ""));
    if (value > 0) return value;
  }
  return 0;
}

function addKpiCapacityLookup(lookup, item) {
  const machineKeys = [
    normalizeKpiKey(item.machineName),
    normalizeKpiKey(item.machineAlias),
  ].filter(Boolean);
  const partKey = normalizeKpiKey(item.partNo);
  const productKey = normalizeKpiKey(item.productName);
  const stepKeys = getKpiStepKeys(item.step || "-");
  const keys = [];
  machineKeys.forEach(function(machineKey) {
    stepKeys.forEach(function(stepKey) {
      if (partKey) keys.push(machineKey + "|" + partKey + "|" + stepKey);
      if (productKey) keys.push(machineKey + "|" + productKey + "|" + stepKey);
    });
  });
  keys.forEach(function(key) {
    if (!lookup[key]) {
      lookup[key] = {
        target8h: item.target8h,
        speedPcsPerMinute: item.speedPcsPerMinute,
        source: "External capacity " + item.sourceLabel + " / " + item.sheetName,
      };
    }
  });
}

function findKpiCapacity(lookup, log) {
  if (!lookup) return null;
  const machineKeys = [
    normalizeKpiKey(log.machineId),
    normalizeKpiKey(log.machineName),
  ].filter(Boolean);
  const stepKeys = getKpiStepKeys(log.step || "-");
  const valueKeys = [
    normalizeKpiKey(log.partNo),
    normalizeKpiKey(log.productName),
  ].filter(Boolean);
  for (let machineIndex = 0; machineIndex < machineKeys.length; machineIndex++) {
    for (let valueIndex = 0; valueIndex < valueKeys.length; valueIndex++) {
      for (let stepIndex = 0; stepIndex < stepKeys.length; stepIndex++) {
        const exact = lookup[machineKeys[machineIndex] + "|" + valueKeys[valueIndex] + "|" + stepKeys[stepIndex]];
        if (exact) return exact;
      }
    }
  }
  return null;
}

function getKpiStepKeys(step) {
  const text = normalizeKpiText(step, "-");
  const keys = [normalizeKpiKey(text)];
  const slashMatch = text.match(/^(\d+)\s*\/\s*\d+$/);
  if (slashMatch) keys.push(normalizeKpiKey(slashMatch[1]));
  if (text === "/" || text === "-" || text === "1/1") keys.push(normalizeKpiKey("-"));
  return keys.filter(function(key, index, list) {
    return key && list.indexOf(key) === index;
  });
}

// A report sent from the web is kept twice: in the log tab and in the machine's OEE tab. The OEE tab holds later
// corrections, so its row is the one that counts. Same rule as docs/log-reconcile.js: change both together.
function dropMirroredLogs_(logs) {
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

function dedupeKpiLogs(rawLogs, capacityLookup) {
  const map = {};
  dropMirroredLogs_(rawLogs).forEach(function(raw) {
    const log = normalizeKpiLog(raw, capacityLookup);
    if (!log.date || !log.machineId || !log.partKey) return;
    const key = [
      log.date,
      log.shiftStartAt || log.shift,
      log.machineId,
      log.productKey,
      log.partKey,
      log.stepKey,
      // Two different OEE rows of one part in a shift are two runs; the same row twice is a copy.
      raw.source === "excel-seed" ? [log.goodQty, log.ngQty, log.normalMinutes].join("/") : "",
    ].join("|");
    map[key] = map[key] ? preferKpiLog(map[key], log) : log;
  });

  return capKpiShiftPlan_(Object.keys(map).map(function(key) { return map[key]; }))
    .sort(function(a, b) {
      return (
        a.date.localeCompare(b.date) ||
        a.machineName.localeCompare(b.machineName, undefined, { numeric: true }) ||
        a.partNo.localeCompare(b.partNo, undefined, { numeric: true }) ||
        a.step.localeCompare(b.step, undefined, { numeric: true })
      );
    });
}

// Planned time of one machine in one shift = everything recorded except planned stop (X), but never more than
// the 10.5-hour shift plan minus that shift's planned stop. When the records of a shift add up to more, each
// record's planned time (and its target) is scaled down so the shift total equals the cap.
const KPI_SHIFT_PLAN_MINUTES = 630;
function capKpiShiftPlan_(logs) {
  const groups = {};
  logs.forEach(function(log) {
    const key = [log.date, log.shift, log.machineId].join("|");
    const group = groups[key] || (groups[key] = { planned: 0, stop: 0, logs: [] });
    group.planned += log.plannedMinutes;
    group.stop += log.plannedStopMinutes;
    group.logs.push(log);
  });
  Object.keys(groups).forEach(function(key) {
    const group = groups[key];
    const cap = KPI_SHIFT_PLAN_MINUTES; // planned time already excludes X; the shift plan is 630 min
    if (!(group.planned > cap) || group.planned <= 0) return;
    const factor = cap / group.planned;
    group.logs.forEach(function(log) {
      log.plannedMinutes *= factor;
      log.targetQty *= factor;
      log.gapQty = log.actualOutput - log.targetQty;
      log.kpi = log.targetQty > 0 ? log.actualOutput / log.targetQty : 0;
      log.pptMinutes = Math.max(log.plannedMinutes, log.normalMinutes);
      log.availability = log.pptMinutes > 0 ? log.normalMinutes / log.pptMinutes : 0;
      log.oee = log.availability * log.performance * log.quality;
      if (log.speedWorkMinutes > 0) log.speedWorkMinutes = log.pptMinutes;
      log.shiftPlanCapped = true;
    });
  });
  return logs;
}

function normalizeKpiLog(raw, capacityLookup) {
  const workMinutes = numberValue(raw.workMinutes);
  const machineSpeed = numberValue(raw.machineSpeed);
  const cavityQty = numberValue(raw.cavityQty) || 1;
  const goodQty = numberValue(raw.goodQty);
  const ngQty = numberValue(raw.ngQty);
  const testQty = numberValue(raw.testQty);
  const downtimeMinutes = sumValues([
    raw.changeoverMinutes,
    raw.inspectionMinutes,
    raw.equipmentRepairMinutes,
    raw.moldRepairMinutes,
    raw.materialChangeMinutes,
    raw.emergencyStopMinutes,
    raw.meetingMinutes,
    raw.plannedStopMinutes,
    raw.newModelMinutes,
  ]);
  const rawNormalMinutes = numberValue(raw.normalMinutes);
  const normalMinutes = rawNormalMinutes > 0 ? rawNormalMinutes : Math.max(workMinutes - downtimeMinutes, 0);
  // Planned production time (PPT) = working time − planned stop (X). Every other stop (inspection, repair,
  // changeover, meeting, ...) stays in the plan; planned stop is not part of the target or of availability.
  const plannedStopMinutes = Math.min(numberValue(raw.plannedStopMinutes), workMinutes);
  const plannedMinutes = Math.max(workMinutes - plannedStopMinutes, 0);
  const machineId = normalizeKpiText(raw.machineId || raw.machineName, "unknown");
  const machineName = normalizeKpiText(raw.machineName, "Unknown machine");
  const productName = normalizeKpiText(raw.productName, "-");
  const partNo = normalizeKpiText(raw.partNo, "(blank)");
  const step = normalizeKpiText(raw.step, "-");
  const productKey = normalizeKpiKey(productName);
  const partKey = normalizeKpiKey(partNo);
  const stepKey = normalizeKpiKey(step || "-");
  const fallbackSpeed = machineSpeed >= 1000 ? machineSpeed / 480 : machineSpeed * cavityQty;
  const capacity = findKpiCapacity(capacityLookup, {
    machineId: machineId,
    machineName: machineName,
    productName: productName,
    productKey: productKey,
    partNo: partNo,
    partKey: partKey,
    step: step,
    stepKey: stepKey,
  });
  const speedPcsPerMinute = capacity ? capacity.speedPcsPerMinute : fallbackSpeed;
  const targetQty = speedPcsPerMinute * plannedMinutes;
  const actualOutput = goodQty + ngQty + testQty;
  const target8h = capacity ? capacity.target8h : speedPcsPerMinute * 480;
  const kpi = targetQty > 0 ? actualOutput / targetQty : 0;
  // Run time above the plan counts as fully available: PPT = max(plan, run), so A is never above 100%.
  const pptMinutes = Math.max(plannedMinutes, normalMinutes);
  const availability = pptMinutes > 0 ? normalMinutes / pptMinutes : 0;
  const quality = goodQty + ngQty > 0 ? goodQty / (goodQty + ngQty) : 0;
  // OEE = A × P × Q (JRTL-PRD-PRO-OEE-001). kpi (output ÷ speed × work time) already includes A, so it is not
  // multiplied by A again. idealMinutes = Total ÷ ideal rate, summed per Part No. for mixed-model periods.
  const idealMinutes = speedPcsPerMinute > 0 ? actualOutput / speedPcsPerMinute : 0;
  const performance = normalMinutes > 0 && speedPcsPerMinute > 0 ? idealMinutes / normalMinutes : 0;
  const goodIdealMinutes = speedPcsPerMinute > 0 ? goodQty / speedPcsPerMinute : 0;

  return {
    id: normalizeKpiText(raw.id),
    date: formatLegacyDate(raw.date),
    month: String(formatLegacyDate(raw.date)).slice(0, 7),
    shift: toOriginalShift(raw.shift) || "-",
    shiftStartAt: normalizeKpiText(raw.shiftStartAt),
    machineId: machineId,
    machineName: machineName,
    productName: productName,
    productKey: productKey,
    partNo: partNo,
    partKey: partKey,
    step: step,
    stepKey: stepKey,
    source: normalizeKpiText(raw.source, "unknown"),
    workMinutes: workMinutes,
    plannedMinutes: plannedMinutes,
    plannedStopMinutes: plannedStopMinutes,
    pptMinutes: pptMinutes,
    normalMinutes: normalMinutes,
    downtimeMinutes: Math.max(downtimeMinutes - plannedStopMinutes, 0),
    machineSpeed: machineSpeed,
    cavityQty: cavityQty,
    speedPcsPerMinute: speedPcsPerMinute,
    target8h: target8h,
    targetQty: targetQty,
    goodQty: goodQty,
    ngQty: ngQty,
    testQty: testQty,
    actualOutput: actualOutput,
    gapQty: actualOutput - targetQty,
    kpi: kpi,
    availability: availability,
    quality: quality,
    performance: performance,
    idealMinutes: idealMinutes,
    speedNormalMinutes: speedPcsPerMinute > 0 ? normalMinutes : 0,
    goodIdealMinutes: goodIdealMinutes,
    speedWorkMinutes: speedPcsPerMinute > 0 ? pptMinutes : 0,
    oee: availability * performance * quality,
    speedSource: capacity ? capacity.source : (machineSpeed >= 1000 ? "machineSpeed / 480" : "machineSpeed x cavityQty"),
    createdAt: normalizeKpiText(raw.createdAt),
    updatedAt: normalizeKpiText(raw.updatedAt),
  };
}

function preferKpiLog(current, candidate) {
  const currentScore = getKpiSourceScore(current) * 100000000000000 + getKpiTimestamp(current);
  const candidateScore = getKpiSourceScore(candidate) * 100000000000000 + getKpiTimestamp(candidate);
  return candidateScore > currentScore ? candidate : current;
}

function getKpiSourceScore(log) {
  if (log.source === "google-sheet") return 3;
  if (log.source === "local") return 2;
  return 1;
}

function getKpiTimestamp(log) {
  return Date.parse(log.updatedAt || log.createdAt || log.date || "") || 0;
}

function normalizeKpiText(value, fallback) {
  const text = String(value == null ? "" : value).replace(/\u00a0/g, " ").trim();
  return text || fallback || "";
}

function normalizeKpiKey(value) {
  return normalizeKpiText(value).toUpperCase().replace(/\s+/g, "");
}

function buildKpiMachineRows(logs) {
  return buildKpiGroupedRows(logs, function(log) {
    return log.machineId;
  }, function(rows) {
    const metrics = aggregateKpiRows(rows);
    return [
      rows[0].machineId,
      commonKpiValue(rows, "machineName"),
      rows.length,
      countUniqueKpi(rows, "partKey"),
      countUniqueKpi(rows, "stepKey"),
      metrics.firstDate,
      metrics.lastDate,
      metrics.workMinutes,
      metrics.normalMinutes,
      metrics.downtimeMinutes,
      metrics.speedPcsPerMinute,
      metrics.target8h,
      metrics.targetQty,
      metrics.actualOutput,
      metrics.gapQty,
      metrics.kpi,
      metrics.availability,
      metrics.quality,
      metrics.oee,
      metrics.goodQty,
      metrics.ngQty,
      metrics.testQty,
      sourceMixKpi(rows),
    ];
  }).sort(function(a, b) {
    return a[1].localeCompare(b[1], undefined, { numeric: true });
  });
}

function buildKpiMachineStepRows(logs) {
  return buildKpiGroupedRows(logs, function(log) {
    return log.machineId + "|" + log.stepKey;
  }, function(rows) {
    const metrics = aggregateKpiRows(rows);
    return [
      rows[0].machineId,
      commonKpiValue(rows, "machineName"),
      commonKpiValue(rows, "step"),
      rows.length,
      countUniqueKpi(rows, "partKey"),
      metrics.firstDate,
      metrics.lastDate,
      metrics.workMinutes,
      metrics.normalMinutes,
      metrics.downtimeMinutes,
      metrics.speedPcsPerMinute,
      metrics.target8h,
      metrics.targetQty,
      metrics.actualOutput,
      metrics.gapQty,
      metrics.kpi,
      metrics.availability,
      metrics.quality,
      metrics.oee,
      metrics.goodQty,
      metrics.ngQty,
      metrics.testQty,
      sourceMixKpi(rows),
    ];
  }).sort(function(a, b) {
    return (
      a[1].localeCompare(b[1], undefined, { numeric: true }) ||
      a[2].localeCompare(b[2], undefined, { numeric: true })
    );
  });
}

function buildKpiMachineJobStepRows(logs) {
  return buildKpiGroupedRows(logs, function(log) {
    return log.machineId + "|" + log.productKey + "|" + log.partKey + "|" + log.stepKey;
  }, function(rows) {
    const metrics = aggregateKpiRows(rows);
    return [
      rows[0].machineId,
      commonKpiValue(rows, "machineName"),
      commonKpiValue(rows, "productName"),
      commonKpiValue(rows, "partNo"),
      commonKpiValue(rows, "step"),
      rows.length,
      metrics.firstDate,
      metrics.lastDate,
      metrics.workMinutes,
      metrics.normalMinutes,
      metrics.downtimeMinutes,
      metrics.speedPcsPerMinute,
      metrics.target8h,
      metrics.targetQty,
      metrics.actualOutput,
      metrics.gapQty,
      metrics.kpi,
      metrics.availability,
      metrics.quality,
      metrics.oee,
      metrics.goodQty,
      metrics.ngQty,
      metrics.testQty,
      sourceMixKpi(rows),
    ];
  }).sort(function(a, b) {
    return (
      a[1].localeCompare(b[1], undefined, { numeric: true }) ||
      a[3].localeCompare(b[3], undefined, { numeric: true }) ||
      a[4].localeCompare(b[4], undefined, { numeric: true })
    );
  });
}

function buildKpiDailyRows(logs) {
  return logs.map(function(log) {
    return [
      log.date,
      log.month,
      log.shift,
      log.machineId,
      log.machineName,
      log.productName,
      log.partNo,
      log.step,
      log.workMinutes,
      log.normalMinutes,
      log.downtimeMinutes,
      log.machineSpeed,
      log.cavityQty,
      log.speedPcsPerMinute,
      log.target8h,
      log.targetQty,
      log.goodQty,
      log.ngQty,
      log.testQty,
      log.actualOutput,
      log.gapQty,
      log.kpi,
      log.availability,
      log.quality,
      log.oee,
      log.speedSource,
      log.source,
      log.createdAt,
      log.updatedAt,
    ];
  });
}

function buildKpiGroupedRows(logs, keyFn, rowFn) {
  const groups = {};
  logs.forEach(function(log) {
    const key = keyFn(log);
    if (!groups[key]) groups[key] = [];
    groups[key].push(log);
  });
  return Object.keys(groups).map(function(key) {
    return rowFn(groups[key]);
  });
}

function aggregateKpiRows(rows) {
  const metrics = {
    firstDate: "",
    lastDate: "",
    workMinutes: 0,
    plannedMinutes: 0,
    pptMinutes: 0,
    normalMinutes: 0,
    downtimeMinutes: 0,
    targetQty: 0,
    goodQty: 0,
    ngQty: 0,
    testQty: 0,
    actualOutput: 0,
    idealMinutes: 0,
    speedNormalMinutes: 0,
    goodIdealMinutes: 0,
    speedWorkMinutes: 0,
  };
  rows.forEach(function(row) {
    metrics.workMinutes += row.workMinutes;
    metrics.plannedMinutes += row.plannedMinutes != null ? row.plannedMinutes : row.workMinutes;
    metrics.pptMinutes += row.pptMinutes != null ? row.pptMinutes : (row.plannedMinutes != null ? row.plannedMinutes : row.workMinutes);
    metrics.normalMinutes += row.normalMinutes;
    metrics.downtimeMinutes += row.downtimeMinutes;
    metrics.targetQty += row.targetQty;
    metrics.goodQty += row.goodQty;
    metrics.ngQty += row.ngQty;
    metrics.testQty += row.testQty;
    metrics.actualOutput += row.actualOutput;
    metrics.idealMinutes += row.idealMinutes || 0;
    metrics.speedNormalMinutes += row.speedNormalMinutes || 0;
    metrics.goodIdealMinutes += row.goodIdealMinutes || 0;
    metrics.speedWorkMinutes += row.speedWorkMinutes || 0;
    if (!metrics.firstDate || row.date < metrics.firstDate) metrics.firstDate = row.date;
    if (!metrics.lastDate || row.date > metrics.lastDate) metrics.lastDate = row.date;
  });
  metrics.speedPcsPerMinute = metrics.plannedMinutes > 0 ? metrics.targetQty / metrics.plannedMinutes : 0;
  metrics.target8h = metrics.speedPcsPerMinute * 480;
  metrics.gapQty = metrics.actualOutput - metrics.targetQty;
  metrics.kpi = metrics.targetQty > 0 ? metrics.actualOutput / metrics.targetQty : 0;
  metrics.availability = metrics.pptMinutes > 0 ? metrics.normalMinutes / metrics.pptMinutes : 0;
  metrics.quality = metrics.goodQty + metrics.ngQty > 0 ? metrics.goodQty / (metrics.goodQty + metrics.ngQty) : 0;
  metrics.performance = metrics.speedNormalMinutes > 0 ? metrics.idealMinutes / metrics.speedNormalMinutes : 0;
  // Mixed Part No.: OEE = Σ(ICT × Good) ÷ Σ PPT (procedure section 8); for one part this equals A × P × Q.
  metrics.oee = metrics.speedWorkMinutes > 0 ? metrics.goodIdealMinutes / metrics.speedWorkMinutes : 0;
  return metrics;
}

function commonKpiValue(rows, field) {
  const counts = {};
  rows.forEach(function(row) {
    const value = normalizeKpiText(row[field]);
    if (!value) return;
    counts[value] = (counts[value] || 0) + 1;
  });
  return Object.keys(counts).sort(function(a, b) {
    return counts[b] - counts[a] || a.localeCompare(b, undefined, { numeric: true });
  })[0] || "";
}

function countUniqueKpi(rows, field) {
  const seen = {};
  rows.forEach(function(row) {
    const value = normalizeKpiText(row[field]);
    if (value) seen[value] = true;
  });
  return Object.keys(seen).length;
}

function sourceMixKpi(rows) {
  const counts = {};
  rows.forEach(function(row) {
    const source = normalizeKpiText(row.source, "unknown");
    counts[source] = (counts[source] || 0) + 1;
  });
  return Object.keys(counts)
    .sort()
    .map(function(source) {
      return source + ": " + counts[source];
    })
    .join("; ");
}

function writeKpiDashboardSheet(book, logs, machineRows, machineStepRows, machineJobStepRows, rawCount, duplicateRowsRemoved, refreshedAt) {
  const sheet = resetKpiSheet(book, KPI_DASHBOARD_SHEET);
  const overall = aggregateKpiRows(logs);
  const topRows = machineJobStepRows
    .filter(function(row) { return row[13] > 0; })
    .slice()
    .sort(function(a, b) { return b[16] - a[16] || b[14] - a[14]; })
    .slice(0, 10);
  const lowRows = machineJobStepRows
    .filter(function(row) { return row[13] > 0; })
    .slice()
    .sort(function(a, b) { return a[16] - b[16] || a[14] - b[14]; })
    .slice(0, 10);

  const matrix = [];
  matrix.push(["KPI by Machine, Job, and Step", "", "", "", "", "", "", ""]);
  matrix.push(["Production date range", (overall.firstDate || "") + " to " + (overall.lastDate || ""), "Rows used", logs.length, "Duplicates removed", duplicateRowsRemoved, "Refreshed at", refreshedAt]);
  matrix.push(["Raw rows", rawCount, "Machine groups", machineRows.length, "Machine+Step groups", machineStepRows.length, "Machine+Job+Step groups", machineJobStepRows.length]);
  matrix.push(["", "", "", "", "", "", "", ""]);
  matrix.push(["Metric", "Value", "Metric", "Value", "Metric", "Value", "Metric", "Value"]);
  matrix.push(["Actual Output", overall.actualOutput, "Target Qty", overall.targetQty, "Gap Qty", overall.gapQty, "KPI %", overall.kpi]);
  matrix.push(["Work Minutes", overall.workMinutes, "Normal Minutes", overall.normalMinutes, "Downtime Minutes", overall.downtimeMinutes, "Availability %", overall.availability]);
  matrix.push(["Good Qty", overall.goodQty, "NG Qty", overall.ngQty, "Test Qty", overall.testQty, "Quality %", overall.quality]);
  matrix.push(["", "", "", "", "", "", "", ""]);

  const topTitleRow = matrix.length + 1;
  matrix.push(["Top Machine+Job+Step by KPI %", "", "", "", "", "", "", ""]);
  matrix.push(["Machine", "Job", "Part No.", "Step", "KPI %", "Target Qty", "Actual Output", "Gap Qty"]);
  topRows.forEach(function(row) {
    matrix.push([row[1], row[2], row[3], row[4], row[16], row[13], row[14], row[15]]);
  });
  matrix.push(["", "", "", "", "", "", "", ""]);

  const lowTitleRow = matrix.length + 1;
  matrix.push(["Lowest Machine+Job+Step by KPI %", "", "", "", "", "", "", ""]);
  matrix.push(["Machine", "Job", "Part No.", "Step", "KPI %", "Target Qty", "Actual Output", "Gap Qty"]);
  lowRows.forEach(function(row) {
    matrix.push([row[1], row[2], row[3], row[4], row[16], row[13], row[14], row[15]]);
  });

  ensureKpiCapacity(sheet, matrix.length, 8);
  sheet.getRange(1, 1, matrix.length, 8).setValues(matrix);
  sheet.setFrozenRows(1);
  styleKpiHeaderRange(sheet.getRange(1, 1, 1, 8), "#1f4e79");
  styleKpiHeaderRange(sheet.getRange(5, 1, 1, 8), "#0f766e");
  styleKpiHeaderRange(sheet.getRange(topTitleRow, 1, 1, 8), "#1f4e79");
  styleKpiHeaderRange(sheet.getRange(topTitleRow + 1, 1, 1, 8), "#0f766e");
  styleKpiHeaderRange(sheet.getRange(lowTitleRow, 1, 1, 8), "#1f4e79");
  styleKpiHeaderRange(sheet.getRange(lowTitleRow + 1, 1, 1, 8), "#0f766e");
  sheet.getRange(1, 1, matrix.length, 8).setWrap(true).setVerticalAlignment("middle");
  sheet.getRange(6, 2, 3, 6).setNumberFormat("#,##0.0");
  sheet.getRange(6, 8, 3, 1).setNumberFormat("0.0%");
  if (topRows.length) {
    sheet.getRange(topTitleRow + 2, 5, topRows.length, 1).setNumberFormat("0.0%");
    sheet.getRange(topTitleRow + 2, 6, topRows.length, 3).setNumberFormat("#,##0.0");
  }
  if (lowRows.length) {
    sheet.getRange(lowTitleRow + 2, 5, lowRows.length, 1).setNumberFormat("0.0%");
    sheet.getRange(lowTitleRow + 2, 6, lowRows.length, 3).setNumberFormat("#,##0.0");
  }
  sheet.getRange(1, 1, matrix.length, 8).setBorder(true, true, true, true, true, true, "#d9e2ec", SpreadsheetApp.BorderStyle.SOLID);
  sheet.autoResizeColumns(1, 8);
}

function writeKpiSheet(book, name, headers, rows, formatRules) {
  const sheet = resetKpiSheet(book, name);
  const matrix = [headers].concat(rows);
  ensureKpiCapacity(sheet, matrix.length, headers.length);
  sheet.getRange(1, 1, matrix.length, headers.length).setValues(matrix);
  sheet.setFrozenRows(1);
  styleKpiHeaderRange(sheet.getRange(1, 1, 1, headers.length), "#17372f");
  sheet.getRange(1, 1, matrix.length, headers.length).setWrap(true).setVerticalAlignment("middle");
  sheet.getRange(1, 1, matrix.length, headers.length).setBorder(true, true, true, true, true, true, "#d9e2ec", SpreadsheetApp.BorderStyle.SOLID);
  applyKpiFormatRules(sheet, matrix.length, formatRules);
  if (matrix.length > 1) {
    sheet.getRange(1, 1, matrix.length, headers.length).createFilter();
  }
  sheet.autoResizeColumns(1, Math.min(headers.length, 26));
}

function resetKpiSheet(book, name) {
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  const filter = sheet.getFilter();
  if (filter) filter.remove();
  sheet.clear();
  return sheet;
}

function ensureKpiCapacity(sheet, rowCount, columnCount) {
  if (sheet.getMaxRows() < rowCount) {
    sheet.insertRowsAfter(sheet.getMaxRows(), rowCount - sheet.getMaxRows());
  }
  if (sheet.getMaxColumns() < columnCount) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), columnCount - sheet.getMaxColumns());
  }
}

function styleKpiHeaderRange(range, fill) {
  range
    .setFontWeight("bold")
    .setFontColor("#ffffff")
    .setBackground(fill)
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
}

function applyKpiFormatRules(sheet, rowCount, rules) {
  if (rowCount <= 1) return;
  rules.forEach(function(rule) {
    sheet.getRange(2, rule.start, rowCount - 1, rule.end - rule.start + 1).setNumberFormat(rule.format);
  });
}

function getKpiMachineHeaders() {
  return ["Machine ID", "Machine", "Logs", "Job Groups", "Step Groups", "First Date", "Last Date", "Work Minutes", "Normal Minutes", "Downtime Minutes", "Speed pcs/min", "Target/8h", "Target Qty", "Actual Output", "Gap Qty", "KPI %", "Availability %", "Quality %", "OEE %", "Good Qty", "NG Qty", "Test Qty", "Source Mix"];
}

function getKpiMachineStepHeaders() {
  return ["Machine ID", "Machine", "Step", "Logs", "Job Groups", "First Date", "Last Date", "Work Minutes", "Normal Minutes", "Downtime Minutes", "Speed pcs/min", "Target/8h", "Target Qty", "Actual Output", "Gap Qty", "KPI %", "Availability %", "Quality %", "OEE %", "Good Qty", "NG Qty", "Test Qty", "Source Mix"];
}

function getKpiMachineJobStepHeaders() {
  return ["Machine ID", "Machine", "Product / Job", "Part No.", "Step", "Logs", "First Date", "Last Date", "Work Minutes", "Normal Minutes", "Downtime Minutes", "Speed pcs/min", "Target/8h", "Target Qty", "Actual Output", "Gap Qty", "KPI %", "Availability %", "Quality %", "OEE %", "Good Qty", "NG Qty", "Test Qty", "Source Mix"];
}

function getKpiDailyHeaders() {
  return ["Date", "Month", "Shift", "Machine ID", "Machine", "Product / Job", "Part No.", "Step", "Work Minutes", "Normal Minutes", "Downtime Minutes", "Machine Speed", "Cavity Qty", "Speed pcs/min", "Target/8h", "Target Qty", "Good Qty", "NG Qty", "Test Qty", "Actual Output", "Gap Qty", "KPI %", "Availability %", "Quality %", "OEE %", "Speed Source", "Source", "Created At", "Updated At"];
}

function getKpiMachineFormatRules() {
  return [
    { start: 8, end: 15, format: "#,##0.0" },
    { start: 16, end: 19, format: "0.0%" },
    { start: 20, end: 22, format: "#,##0" },
  ];
}

function getKpiMachineStepFormatRules() {
  return [
    { start: 8, end: 15, format: "#,##0.0" },
    { start: 16, end: 19, format: "0.0%" },
    { start: 20, end: 22, format: "#,##0" },
  ];
}

function getKpiMachineJobStepFormatRules() {
  return [
    { start: 9, end: 16, format: "#,##0.0" },
    { start: 17, end: 20, format: "0.0%" },
    { start: 21, end: 23, format: "#,##0" },
  ];
}

function getKpiDailyFormatRules() {
  return [
    { start: 9, end: 21, format: "#,##0.0" },
    { start: 22, end: 25, format: "0.0%" },
  ];
}

function buildKpiNotesRows(refreshedAt, rawCount, usedCount, duplicateRowsRemoved) {
  return [
    ["Method", "KPI % = Actual Output / Target Qty. Target Qty = Work Minutes x Speed pcs/min."],
    ["Actual Output", "Good Qty + NG Qty + Test Qty."],
    ["Speed pcs/min", "Priority 1: if machineSpeed >= 1000, divide by 480. Priority 2: machineSpeed x cavityQty."],
    ["External capacity", "Disabled. KPI uses production log speed only."],
    ["Auto refresh", "KPI auto refresh trigger runs every 10 minutes after refreshKpi is called once."],
    ["Availability %", "Normal Minutes / Work Minutes."],
    ["Quality %", "Good Qty / (Good Qty + NG Qty). Test Qty is excluded from quality."],
    ["OEE %", "KPI % x Availability % x Quality %."],
    ["Machine KPI", "Grouped by machine."],
    ["Machine Step KPI", "Grouped by machine + step."],
    ["Machine Job Step KPI", "Grouped by machine + product/job + part no. + step."],
    ["Raw rows downloaded", rawCount],
    ["Rows used after duplicate preference", usedCount],
    ["Duplicate rows removed", duplicateRowsRemoved],
    ["Duplicate rule", "A web report and its row in the machine's OEE tab count once, with the OEE tab's figures. Identical OEE rows count once."],
    ["Refreshed at", refreshedAt],
  ];
}

function isUsableLog(log) {
  return Boolean(
    formatLegacyDate(log.date) &&
      String(log.machineId || log.machineName || "").trim() &&
      String(log.partNo || log.productName || "").trim()
  );
}

function getLegacyOeeLogs() {
  const book = getWorkbook();
  const machineByName = getMachineMap();
  const logs = [];
  book.getSheets().forEach(function(sheet) {
    const machine = machineByName[normalizeSheetName(sheet.getName())];
    if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
    // A tab replaced by the machine's preferred tab ("SW6 NLC" → "SW6 Door NLC") is not read: its rows are also
    // in the log sheet, and reading it showed them twice.
    const preferred = preferredOeeTabName_(machine.name, machine.id);
    if (preferred && preferred !== sheet.getName() && book.getSheetByName(preferred)) return;

    const layout = getOeeLayout(sheet);
    const lastColumn = Math.max(
      layout.cavityQty,
      layout.theoreticalImpulse,
      layout.testQty,
      layout.entryUser || 0,
      layout.submittedAt || 0,
      layout.buttonDetails || 0
    );
    const rows = sheet
      .getRange(OEE_FIRST_DATA_ROW, 1, sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, lastColumn)
      .getValues();

    rows.forEach(function(row, index) {
      const productName = String(row[layout.productName - 1] || "").trim();
      const partNo = String(row[layout.partNo - 1] || "").trim();
      if (!productName || !partNo) return;

      const date = formatLegacyDate(row[layout.date - 1]);
      if (!date) return;

      const step = layout.hasStep ? String(row[layout.step - 1] || "-").trim() || "-" : "-";
      const recordedNormalInputMinutes = minuteNumber(row[layout.normalSlot - 1]);
      const recordedNormalMinutes = minuteNumber(row[layout.normalMinutes - 1]);
      const downtimeMinutes = [];
      for (let column = layout.downtimeStart; column < layout.downtimeStart + 8; column++) {
        const minuteColumn = layout.normalMinutes + (column - layout.downtimeStart) + 1;
        const recordedMinutes = minuteNumber(row[minuteColumn - 1]);
        const inputMinutes = minuteNumber(row[column - 1]);
        downtimeMinutes.push(recordedMinutes > 0 ? recordedMinutes : inputMinutes);
      }
      const normalMinutes = recordedNormalMinutes > 0 ? recordedNormalMinutes : recordedNormalInputMinutes;
      const workMinutes = minuteNumber(normalMinutes + sumValues(downtimeMinutes));
      const sourceRow = index + OEE_FIRST_DATA_ROW;

      logs.push({
        id: "legacy-" + machine.id + "-" + sourceRow,
        recordDate: layout.entryDate ? formatRecordDate(row[layout.entryDate - 1]) : "",
        recordTime: layout.entryTime ? formatRecordTime(row[layout.entryTime - 1]) : "",
        entryUser: layout.entryUser ? String(row[layout.entryUser - 1] || "") : "",
        submittedAt: layout.submittedAt ? formatRecordDateTime(row[layout.submittedAt - 1]) : "",
        buttonDetails: layout.buttonDetails ? String(row[layout.buttonDetails - 1] || "") : "",
        date: date,
        shift: toOriginalShift(row[layout.shift - 1]),
        shiftStartAt: getShiftStartAt(date, row[layout.shift - 1]),
        shiftEndAt: getShiftEndAt(date, row[layout.shift - 1]),
        machineId: machine.id,
        machineName: machine.name,
        productName: productName,
        partNo: partNo,
        step: step,
        workMinutes: workMinutes,
        timeSlots: minuteNumber(workMinutes),
        minutesPerSlot: OEE_MINUTES_PER_SLOT,
        machineSpeed: numberValue(row[layout.theoreticalImpulse - 1]),
        cavityQty: numberValue(row[layout.cavityQty - 1]),
        normalMinutes: normalMinutes,
        changeoverMinutes: downtimeMinutes[0],
        inspectionMinutes: downtimeMinutes[1],
        equipmentRepairMinutes: downtimeMinutes[2],
        moldRepairMinutes: downtimeMinutes[3],
        materialChangeMinutes: downtimeMinutes[4],
        emergencyStopMinutes: downtimeMinutes[5],
        meetingMinutes: downtimeMinutes[6],
        plannedStopMinutes: downtimeMinutes[7],
        goodQty: numberValue(row[layout.goodQty - 1]),
        ngQty: numberValue(row[layout.ngQty - 1]),
        testQty: numberValue(row[layout.testQty - 1]),
        note: "",
        createdAt: date + "T00:00:00.000Z",
        updatedAt: "",
        source: "excel-seed",
      });
    });
  });

  return logs.sort(function(a, b) {
    return (b.date + "-" + b.createdAt).localeCompare(a.date + "-" + a.createdAt);
  });
}

function getMachineMap() {
  const sheet = ensureSheet(MACHINE_SHEET, MACHINE_HEADERS);
  const rows = sheet.getDataRange().getValues();
  const map = {};
  rows.slice(1).forEach(function(row) {
    const id = String(row[0] || "").trim();
    const name = String(row[1] || "").trim();
    if (!id || !name) return;
    map[normalizeSheetName(name)] = {
      id: id,
      name: name,
    };
  });
  return addRequiredMachinesToMap_(map);
}

function getMachines() {
  const sheet = ensureSheet(MACHINE_SHEET, MACHINE_HEADERS);
  const rows = sheet.getDataRange().getValues();
  const machines = rows.slice(1).map(function(row) {
    const id = String(row[0] || "").trim();
    const name = String(row[1] || "").trim();
    if (!isVisibleMachineId(id)) return null;
    if (!id || !name) return null;
    return {
      id: id,
      name: name,
      capacityUnits: Number(row[2] || 0),
      capacityMinutes: Number(row[3] || 0),
      hasStep: String(row[4]).toLowerCase() === "true" || row[4] === true,
      rowCount: Number(row[5] || 0),
    };
  }).filter(function(machine) {
    return Boolean(machine);
  });
  return mergeRequiredMachines_(machines);
}

function mergeLogs(primaryLogs, fallbackLogs) {
  const seen = {};
  const merged = [];
  primaryLogs.concat(fallbackLogs).forEach(function(log) {
    const key = String(log.id || "");
    if (!key || seen[key]) return;
    seen[key] = true;
    merged.push(log);
  });
  return merged.sort(function(a, b) {
    return String(b.date || "").localeCompare(String(a.date || ""));
  });
}

function formatLegacyDate(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, "Asia/Bangkok", "yyyy-MM-dd");
  }
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const slash = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/);
  if (!slash) return "";
  const year = Number(slash[3].length === 2 ? "20" + slash[3] : slash[3]);
  const month = Number(slash[2]);
  const day = Number(slash[1]);
  if (!year || !month || !day) return "";
  return Utilities.formatDate(new Date(year, month - 1, day), "Asia/Bangkok", "yyyy-MM-dd");
}

function formatRecordDate(value) {
  const text = String(value || "").trim();
  const isoDate = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoDate) return isoDate[1];
  return formatLegacyDate(value);
}

function formatRecordTime(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, "Asia/Bangkok", "HH:mm:ss");
  }
  const text = String(value || "").trim();
  const isoTime = text.match(/T(\d{2}:\d{2}(?::\d{2})?)/);
  if (isoTime) return normalizeTimeText(isoTime[1]);
  const time = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (time) return normalizeTimeText(time[1] + ":" + time[2] + ":" + (time[3] || "00"));
  return "";
}

function formatRecordDateTime(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
  }
  const text = String(value || "").trim();
  if (!text) return "";
  const readable = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2}(?::\d{2})?)/);
  if (readable) return readable[1] + " " + normalizeTimeText(readable[2]);
  const parsed = new Date(text);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
  }
  return text;
}

function normalizeTimeText(value) {
  const parts = String(value || "").split(":");
  const hour = String(Number(parts[0]) || 0).padStart(2, "0");
  const minute = String(Number(parts[1]) || 0).padStart(2, "0");
  const second = String(Number(parts[2]) || 0).padStart(2, "0");
  return hour + ":" + minute + ":" + second;
}

function todayBangkok(value) {
  return Utilities.formatDate(value || new Date(), "Asia/Bangkok", "yyyy-MM-dd");
}

function timeBangkok(value) {
  return Utilities.formatDate(value || new Date(), "Asia/Bangkok", "HH:mm:ss");
}

function dateTimeBangkok(value) {
  return Utilities.formatDate(value || new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
}

function addDaysToLegacyDate(date, days) {
  const formatted = formatLegacyDate(date);
  if (!formatted) return "";
  const parts = formatted.split("-").map(Number);
  const value = new Date(parts[0], parts[1] - 1, parts[2]);
  value.setDate(value.getDate() + days);
  return Utilities.formatDate(value, "Asia/Bangkok", "yyyy-MM-dd");
}

function getShiftStartAt(date, shift) {
  const productionDate = formatLegacyDate(date);
  if (!productionDate) return "";
  return productionDate + "T" + (isNightShift(shift) ? "20:00:00" : "08:00:00");
}

function getShiftEndAt(date, shift) {
  const productionDate = formatLegacyDate(date);
  if (!productionDate) return "";
  const isNight = isNightShift(shift);
  return (isNight ? addDaysToLegacyDate(productionDate, 1) : productionDate) + "T" + (isNight ? "08:00:00" : "20:00:00");
}

function setupProductionWorkbook() {
  const sheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  formatHeader(sheet, LOG_HEADERS.length);
  importCsvSheet(MACHINE_SHEET, MACHINE_HEADERS, MACHINES_CSV_URL);
  importCsvSheet(PRODUCT_MASTER_SHEET, PRODUCT_MASTER_HEADERS, PRODUCT_MASTER_CSV_URL);
  setupDowntimeCatalog();
  ensureUsersSheet();
  ensureSubmitHistorySheet();
  migrateOeeEntryTimestampColumns();
  migrateOeeTestColumns();
  return sheet.getParent();
}

function refreshMasterData() {
  const book = getWorkbook();
  const machineRows = importCsvSheetForce(MACHINE_SHEET, MACHINE_HEADERS, MACHINES_CSV_URL);
  const productRows = importCsvSheetForce(PRODUCT_MASTER_SHEET, PRODUCT_MASTER_HEADERS, PRODUCT_MASTER_CSV_URL);
  return {
    spreadsheetId: book.getId(),
    spreadsheetUrl: book.getUrl(),
    machines: machineRows,
    products: productRows,
    refreshedAt: new Date().toISOString(),
  };
}

function refreshSeedLogs() {
  const book = getWorkbook();
  const sheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const csv = UrlFetchApp.fetch(PRODUCTION_LOGS_SEED_CSV_URL).getContentText();
  const rows = Utilities.parseCsv(csv);
  if (!rows.length) {
    return {
      spreadsheetId: book.getId(),
      spreadsheetUrl: book.getUrl(),
      inserted: 0,
      kept: 0,
      removed: 0,
      total: 0,
      refreshedAt: new Date().toISOString(),
    };
  }

  const csvHeaders = rows[0].map(String);
  const sourceIndex = LOG_HEADERS.indexOf("source");
  const existingRowCount = Math.max(sheet.getLastRow() - 1, 0);
  const existingRows = existingRowCount
    ? sheet.getRange(2, 1, existingRowCount, LOG_HEADERS.length).getValues()
    : [];
  const keptRows = existingRows
    .filter(function(row) {
      return String(row[sourceIndex] || "").trim() !== "excel-seed";
    })
    .map(function(row) {
      return LOG_HEADERS.map(function(_header, index) {
        return row[index] === undefined ? "" : row[index];
      });
    });
  const seedRows = rows.slice(1).map(function(row) {
    return LOG_HEADERS.map(function(header, columnIndex) {
      const csvIndex = csvHeaders.indexOf(header);
      return serializeTypedValue(header, csvIndex >= 0 ? row[csvIndex] : row[columnIndex], LOG_NUMBER_HEADERS);
    });
  });
  const totalRows = 1 + keptRows.length + seedRows.length;

  ensureSheetSize(sheet, totalRows, LOG_HEADERS.length);
  sheet.clearContents();
  applySheetTypeFormats(sheet, LOG_HEADERS, LOG_NUMBER_HEADERS, totalRows);
  sheet.getRange(1, 1, 1, LOG_HEADERS.length).setValues([LOG_HEADERS]);
  if (keptRows.length) {
    sheet.getRange(2, 1, keptRows.length, LOG_HEADERS.length).setValues(keptRows);
  }
  if (seedRows.length) {
    sheet.getRange(2 + keptRows.length, 1, seedRows.length, LOG_HEADERS.length).setValues(seedRows);
  }
  formatHeader(sheet, LOG_HEADERS.length);

  return {
    spreadsheetId: book.getId(),
    spreadsheetUrl: book.getUrl(),
    inserted: seedRows.length,
    kept: keptRows.length,
    removed: existingRows.length - keptRows.length,
    total: keptRows.length + seedRows.length,
    refreshedAt: new Date().toISOString(),
  };
}

function importCncMachineSheets(force) {
  const book = getWorkbook();
  refreshMasterData();
  refreshSeedLogs();

  const cncIds = ["c1", "c2", "c3", "c4", "c5", "c6"];
  const csv = UrlFetchApp.fetch(PRODUCTION_LOGS_SEED_CSV_URL).getContentText();
  const rows = Utilities.parseCsv(csv);
  if (!rows.length) {
    return { created: [], skipped: [], rows: 0, refreshedAt: new Date().toISOString() };
  }

  const csvHeaders = rows[0].map(String);
  const logsByMachine = {};
  rows.slice(1).forEach(function(row) {
    const values = LOG_HEADERS.map(function(header, columnIndex) {
      const csvIndex = csvHeaders.indexOf(header);
      return csvIndex >= 0 ? row[csvIndex] : row[columnIndex];
    });
    const log = rowToObject(LOG_HEADERS, values);
    const machineId = String(log.machineId || "").trim().toLowerCase();
    if (cncIds.indexOf(machineId) < 0) return;
    if (!logsByMachine[machineId]) logsByMachine[machineId] = [];
    logsByMachine[machineId].push(log);
  });

  const machineSheet = ensureSheet(MACHINE_SHEET, MACHINE_HEADERS);
  const machineRows = machineSheet.getDataRange().getValues();
  const machinesById = {};
  machineRows.slice(1).forEach(function(row) {
    const id = String(row[0] || "").trim().toLowerCase();
    if (!id) return;
    machinesById[id] = {
      id: id,
      name: String(row[1] || "").trim() || id.toUpperCase(),
      capacityUnits: numberValue(row[2]),
      capacityMinutes: numberValue(row[3]),
      rowCount: numberValue(row[5]),
    };
  });

  const created = [];
  const skipped = [];
  let importedRows = 0;
  cncIds.forEach(function(machineId) {
    const machine = machinesById[machineId] || {
      id: machineId,
      name: machineId.toUpperCase(),
      capacityUnits: 0,
      capacityMinutes: 0,
      rowCount: 0,
    };
    const sheet = book.getSheetByName(machine.name) || book.insertSheet(machine.name);
    if (!force && sheet.getLastRow() >= OEE_FIRST_DATA_ROW && sheet.getRange(OEE_FIRST_DATA_ROW, 1, sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, 7).getDisplayValues().some(function(row) {
      return row.some(function(value) { return String(value || "").trim(); });
    })) {
      skipped.push({ machine: machine.name, reason: "sheet already has data" });
      return;
    }

    const logs = (logsByMachine[machineId] || []).sort(function(a, b) {
      return String(a.date || "").localeCompare(String(b.date || "")) || String(a.shift || "").localeCompare(String(b.shift || ""));
    });
    writeCncMachineSheet(sheet, machine, logs);
    importedRows += logs.length;
    created.push({ machine: machine.name, rows: logs.length });
  });

  return {
    spreadsheetId: book.getId(),
    spreadsheetUrl: book.getUrl(),
    created: created,
    skipped: skipped,
    rows: importedRows,
    refreshedAt: new Date().toISOString(),
  };
}

function writeCncMachineSheet(sheet, machine, logs) {
  const headers = getCncMachineSheetHeaders();
  const totalRows = Math.max(OEE_FIRST_DATA_ROW + logs.length - 1, OEE_FIRST_DATA_ROW);
  const totalColumns = headers.length;
  ensureSheetSize(sheet, totalRows, totalColumns);
  sheet.clear();
  sheet.setFrozenRows(OEE_HEADER_ROW);
  sheet.setFrozenColumns(10);

  const noteRow = new Array(totalColumns).fill("");
  noteRow[1] = "只填写黄色区域表格";
  noteRow[20] = "表中每小格代表5分钟，总个数132";
  noteRow[34] = "X2";
  const codeRow = new Array(totalColumns).fill("");
  const timeCodes = ["A", "B", "C", "D", "E", "F", "G", "H", "X", "A", "B", "C", "D", "E", "F", "G", "H", "X"];
  for (let index = 0; index < timeCodes.length; index++) {
    codeRow[10 + index] = timeCodes[index];
  }
  const values = [noteRow, codeRow, headers].concat(logs.map(function(log, index) {
    return buildCncMachineSheetRow(log, index + OEE_FIRST_DATA_ROW);
  }));

  sheet.getRange(1, 1, values.length, totalColumns).setValues(values);
  sheet.getRange(OEE_HEADER_ROW, 1, 1, totalColumns)
    .setBackground("#fbbc04")
    .setFontWeight("bold")
    .setFontColor("#000000")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  sheet.getRange(1, 1, 2, totalColumns)
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  sheet.getRange(1, 35, 1, 1).setBackground("#ff0000").setFontWeight("bold");
  sheet.getRange(OEE_FIRST_DATA_ROW, 2, Math.max(logs.length, 1), 5).setNumberFormat("@").setWrap(true);
  sheet.getRange(OEE_FIRST_DATA_ROW, 7, Math.max(logs.length, 1), 4).setNumberFormat("@");
  sheet.getRange(OEE_FIRST_DATA_ROW, 11, Math.max(logs.length, 1), totalColumns - 11).setNumberFormat("0.##");
  sheet.getRange(OEE_FIRST_DATA_ROW, totalColumns, Math.max(logs.length, 1), 1).setNumberFormat("@");
  sheet.getRange(OEE_FIRST_DATA_ROW, 37, Math.max(logs.length, 1), 4).setNumberFormat("0.00%");
  sheet.autoResizeColumns(1, totalColumns);
  sheet.setColumnWidths(1, 1, 55);
  sheet.setColumnWidths(2, 4, 105);
  sheet.setColumnWidth(6, 360);
  sheet.setColumnWidths(9, 2, 145);
}

function getCncMachineSheetHeaders() {
  return [
    "序号No",
    OEE_ENTRY_DATE_HEADER,
    OEE_ENTRY_TIME_HEADER,
    OEE_ENTRY_USER_HEADER,
    OEE_SUBMIT_TIME_HEADER,
    OEE_BUTTON_DETAILS_HEADER,
    "日期 Date",
    "D/N",
    "产品名称 Product Name",
    "Part No.",
    "正常生产normal production",
    "换产 Cheng Production line",
    "检验 Inspection",
    "设备维修 Equipment Repair",
    "模具维修Mold repair",
    "换料 Cheng materil",
    "不明停机 Emergency stop",
    "换班、前会、5s, Cheng shift",
    "计划停机Stop at plan",
    "正常生产ormal production",
    "换产 cheng shift",
    "检验 Inspection",
    "设备维修Equipment Repair",
    "模具维修Mold repair",
    "换料Cheng material",
    "不明停机Emergency stop",
    "Meeting or Shot Breack",
    "计划停机 stop at plan",
    "合格数     Good quantity",
    "不合格 NG quantity",
    OEE_TEST_HEADER,
    "总生产数 Total quantity",
    "理论冲次Theoretical impulse",
    "模腔数 Quantityof cavities",
    "理论有效生产时间Theoretical effective production time",
    "总生产时间          Total production time",
    "设备稼动率 Equipment utilization rate",
    "合格率 Pass rate",
    "时间利用率Time utilization",
    "理论冲次设备OEE",
    "模具维修次数Quantity of repair mold",
    "模具MTTR(分钟)",
    "模具MTBF（分钟）",
    OEE_ORDER_NO_HEADER,
  ];
}

function buildCncMachineSheetRow(log, rowNumber) {
  const downtimeMinutes = [
    minutesToSheetMinutes(log.changeoverMinutes),
    minutesToSheetMinutes(log.inspectionMinutes),
    minutesToSheetMinutes(log.equipmentRepairMinutes),
    minutesToSheetMinutes(log.moldRepairMinutes),
    minutesToSheetMinutes(log.materialChangeMinutes),
    minutesToSheetMinutes(log.emergencyStopMinutes),
    minutesToSheetMinutes(log.meetingMinutes),
    minutesToSheetMinutes(log.plannedStopMinutes),
  ];
  const totalFormula = "=AC" + rowNumber + "+AD" + rowNumber + "+AE" + rowNumber;
  return [
    "=ROW()-ROW($A$3)",
    formatRecordDate(log.recordDate),
    formatRecordTime(log.recordTime),
    String(log.entryUser || log.userName || ""),
    formatRecordDateTime(log.submittedAt),
    String(log.buttonDetails || ""),
    formatRecordDate(log.date),
    toOriginalShift(log.shift),
    String(log.productName || ""),
    String(log.partNo || ""),
    minuteNumber(log.normalMinutes),
  ]
    .concat(downtimeMinutes)
    .concat([
      minuteNumber(log.normalMinutes),
      minuteNumber(log.changeoverMinutes),
      minuteNumber(log.inspectionMinutes),
      minuteNumber(log.equipmentRepairMinutes),
      minuteNumber(log.moldRepairMinutes),
      minuteNumber(log.materialChangeMinutes),
      minuteNumber(log.emergencyStopMinutes),
      minuteNumber(log.meetingMinutes),
      minuteNumber(log.plannedStopMinutes),
      numberValue(log.goodQty),
      numberValue(log.ngQty),
      numberValue(log.testQty) > 0 ? numberValue(log.testQty) : "",
      totalFormula,
      nonNegativeNumber(log.machineSpeed),
      nonNegativeNumber(log.cavityQty),
      "=IFERROR(AF" + rowNumber + "/AG" + rowNumber + ",\"\")",
      minuteNumber(log.workMinutes),
      "=IFERROR(AI" + rowNumber + "/AJ" + rowNumber + ",\"\")",
      "=IFERROR(AC" + rowNumber + "/AF" + rowNumber + ",\"\")",
      "=IFERROR(T" + rowNumber + "/AJ" + rowNumber + ",\"\")",
      "=IFERROR(AK" + rowNumber + "*AL" + rowNumber + "*AM" + rowNumber + ",\"\")",
      "=IF(O" + rowNumber + ">0,1,0)",
      "=IF(AO" + rowNumber + ">0,X" + rowNumber + "/AO" + rowNumber + ",\"\")",
      "=IF(AO" + rowNumber + ">0,T" + rowNumber + "/AO" + rowNumber + ",\"\")",
      String(log.productionOrderNo || ""),
    ]);
}

function ensureSheetSize(sheet, rowCount, columnCount) {
  if (sheet.getMaxRows() < rowCount) {
    sheet.insertRowsAfter(sheet.getMaxRows(), rowCount - sheet.getMaxRows());
  }
  if (sheet.getMaxColumns() < columnCount) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), columnCount - sheet.getMaxColumns());
  }
}

function ensureSheet(name, headers) {
  const book = isTimeSheetBookSheet_(name) ? timeSheetBook_(true) : getWorkbook();
  const sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  } else {
    migrateHeaders(sheet, headers);
  }
  return sheet;
}

// openById costs a round trip each time; one submit used to open the same book many times.
let workbookCache_ = null;
function getWorkbook() {
  if (!workbookCache_) workbookCache_ = openWorkbook_();
  return workbookCache_;
}

function openWorkbook_() {
  if (SPREADSHEET_ID) {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }

  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }

  const properties = PropertiesService.getScriptProperties();
  const storedId = properties.getProperty("OEE_SPREADSHEET_ID");
  if (storedId) {
    try {
      return SpreadsheetApp.openById(storedId);
    } catch (error) {
      properties.deleteProperty("OEE_SPREADSHEET_ID");
    }
  }

  const book = SpreadsheetApp.create(DATABASE_TITLE);
  properties.setProperty("OEE_SPREADSHEET_ID", book.getId());
  return book;
}

function migrateHeaders(sheet, headers) {
  const lastRow = sheet.getLastRow();
  const lastColumn = Math.max(sheet.getLastColumn(), headers.length);
  if (sheet.getMaxColumns && sheet.getMaxColumns() < lastColumn) sheet.insertColumnsAfter(sheet.getMaxColumns(), lastColumn - sheet.getMaxColumns());
  const current = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(String);
  const isCurrent = headers.every((header, index) => current[index] === header);
  if (isCurrent) return;

  // Only new columns at the end: add their headers and leave every row as it is.
  const used = current.filter(String).length;
  if (used && used < headers.length && headers.every((header, index) => (current[index] || "") === (index < used ? header : ""))) {
    sheet.getRange(1, used + 1, 1, headers.length - used).setValues([headers.slice(used)]);
    return;
  }

  const data = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, lastColumn).getValues() : [];
  const rebuilt = data.map((row) => headers.map((header) => {
    const oldIndex = current.indexOf(header);
    return oldIndex >= 0 ? row[oldIndex] : "";
  }));

  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (rebuilt.length) {
    sheet.getRange(2, 1, rebuilt.length, headers.length).setValues(rebuilt);
  }
}

function importCsvSheet(name, headers, url) {
  const sheet = ensureSheet(name, headers);
  if (sheet.getLastRow() > 1) {
    applySheetTypeFormats(sheet, headers, getNumberHeadersForSheet(name));
    formatHeader(sheet, headers.length);
    return;
  }

  const csv = UrlFetchApp.fetch(url).getContentText();
  const rows = Utilities.parseCsv(csv);
  if (!rows.length) return;

  const normalizedRows = rows.map((row, index) => {
    if (index === 0) return headers;
    return headers.map((header, columnIndex) => serializeTypedValue(header, row[columnIndex], getNumberHeadersForSheet(name)));
  });

  sheet.clearContents();
  applySheetTypeFormats(sheet, headers, getNumberHeadersForSheet(name), normalizedRows.length);
  sheet.getRange(1, 1, normalizedRows.length, headers.length).setValues(normalizedRows);
  formatHeader(sheet, headers.length);
}

function importCsvSheetForce(name, headers, url) {
  const sheet = ensureSheet(name, headers);
  const csv = UrlFetchApp.fetch(url).getContentText();
  const rows = Utilities.parseCsv(csv);
  if (!rows.length) return 0;

  const normalizedRows = rows.map(function(row, index) {
    if (index === 0) return headers;
    return headers.map(function(header, columnIndex) {
      return serializeTypedValue(header, row[columnIndex], getNumberHeadersForSheet(name));
    });
  });

  sheet.clearContents();
  applySheetTypeFormats(sheet, headers, getNumberHeadersForSheet(name), normalizedRows.length);
  sheet.getRange(1, 1, normalizedRows.length, headers.length).setValues(normalizedRows);
  formatHeader(sheet, headers.length);
  return Math.max(normalizedRows.length - 1, 0);
}

function getNumberHeadersForSheet(name) {
  if (name === LOG_SHEET) return LOG_NUMBER_HEADERS;
  if (name === MACHINE_SHEET) return MACHINE_NUMBER_HEADERS;
  if (name === PRODUCT_MASTER_SHEET) return PRODUCT_NUMBER_HEADERS;
  return [];
}

function getPdExternalSheets() {
  return [];
  return PD_EXTERNAL_SHEETS.map(function(source) {
    try {
      const gid = source.gid || "0";
      const book = openPdSpreadsheet(source);
      let sheets = book.getSheets();
      const selectedSheets = sheets.filter(function(sheet) {
        return String(sheet.getSheetId()) === String(gid);
      });
      if (selectedSheets.length) sheets = selectedSheets;
      return {
        ok: true,
        id: source.id,
        label: source.label,
        gid: gid,
        name: source.label,
        url: source.url,
        fetchedAt: new Date().toISOString(),
        sheets: sheets.map(function(sheet) {
          const lastRow = Math.min(sheet.getLastRow(), PD_MAX_ROWS_PER_SHEET + 1);
          const lastColumn = Math.min(sheet.getLastColumn(), PD_MAX_COLUMNS_PER_SHEET);
          const normalized = lastRow > 0 && lastColumn > 0
            ? trimPdValues(sheet.getRange(1, 1, lastRow, lastColumn).getDisplayValues())
            : [];
          const headers = normalized.length ? normalized[0].map(function(value, index) {
            return value || "Column " + (index + 1);
          }) : [];
          return {
            name: sheet.getName(),
            headers: headers,
            rows: normalized.slice(1, PD_MAX_ROWS_PER_SHEET),
            rowCount: Math.max(sheet.getLastRow() - 1, 0),
            columnCount: headers.length,
            truncated: sheet.getLastRow() > PD_MAX_ROWS_PER_SHEET,
          };
        }),
      };
    } catch (error) {
      return {
        ok: false,
        id: source.id,
        label: source.label,
        gid: source.gid || "0",
        name: source.label,
        url: source.url,
        fetchedAt: new Date().toISOString(),
        error: "ยังอ่านไฟล์ PD ไม่ได้ กรุณากดปุ่ม เปิด Google Sheet แล้วตั้งค่า Share เป็น Anyone with the link can view จากนั้นกลับมากดรีเฟรชข้อมูล",
        technicalError: String(error && error.message ? error.message : error),
        sheets: [],
      };
    }
  });
}

function trimPdValues(values) {
  const lastColumnIndex = values.reduce(function(maxIndex, row) {
    for (let index = row.length - 1; index >= 0; index--) {
      if (String(row[index] || "").trim()) return Math.max(maxIndex, index);
    }
    return maxIndex;
  }, -1);
  if (lastColumnIndex < 0) return [];
  return values
    .map(function(row) {
      return row.slice(0, lastColumnIndex + 1).map(function(value) {
        return String(value || "").trim();
      });
    })
    .filter(function(row) {
      return row.some(function(value) {
        return value;
      });
    });
}

function applySheetTypeFormats(sheet, headers, numberHeaders, rowCount) {
  const rows = rowCount || Math.max(sheet.getMaxRows(), 2);
  sheet.getRange(1, 1, rows, headers.length).clearDataValidations();
  headers.forEach(function(header, index) {
    const range = sheet.getRange(1, index + 1, rows, 1);
    if (numberHeaders.indexOf(header) >= 0) {
      range.setNumberFormat("0.##");
    } else {
      range.setNumberFormat("@");
    }
  });
}

function setupDowntimeCatalog() {
  const headers = DOWNTIME_CATALOG_ROWS[0];
  const sheet = ensureSheet(DOWNTIME_CATALOG_SHEET, headers);
  sheet.clearContents();
  sheet.getRange(1, 1, DOWNTIME_CATALOG_ROWS.length, headers.length).setValues(DOWNTIME_CATALOG_ROWS);
  formatHeader(sheet, headers.length);
}

function formatHeader(sheet, columnCount) {
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, columnCount).setFontWeight("bold").setBackground("#17372f").setFontColor("#ffffff");
  sheet.autoResizeColumns(1, columnCount);
}

function rowToObject(headers, row) {
  const object = {};
  headers.forEach((header, index) => {
    const value = row[index];
    if (LOG_NUMBER_HEADERS.indexOf(header) >= 0) {
      object[header] = numberValue(value);
    } else if (LOG_DATE_HEADERS.indexOf(header) >= 0) {
      object[header] = formatRecordDate(value) || formatLegacyDate(value) || "";
    } else if (header === "shift") {
      object[header] = toOriginalShift(value);
    } else if (value instanceof Date) {
      object[header] = Utilities.formatDate(value, "Asia/Bangkok", "yyyy-MM-dd");
    } else {
      object[header] = value == null ? "" : String(value);
    }
  });
  return object;
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function backupDieMaintenance_(p) {
  if (!p || !/^[a-zA-Z0-9_-]{8,100}$/.test(p.backupId || "") || !/^[a-zA-Z0-9_-]{8,100}$/.test(p.clientId || "")) throw new Error("Invalid backup identity");
  var data = p.data;
  if (!data || !["dies","shots","checks","repairs"].every(function(k){return Array.isArray(data[k]);})) throw new Error("Invalid backup data");
  var text = JSON.stringify({version:1,dies:data.dies,shots:data.shots,checks:data.checks,repairs:data.repairs});
  if (text.length > 2000000) throw new Error("Backup exceeds 2 MB; export JSON and contact administrator");
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var sheet = ensureSheet("die_maintenance_backups", ["backup_id","client_id","received_at","part","parts","dies","shots","checks","repairs","json"]);
    var count = Math.ceil(text.length / 40000), rows = [];
    var existing = sheet.getLastRow() > 1 ? sheet.getRange(2,1,sheet.getLastRow()-1,5).getValues().filter(function(r){return r[0]===p.backupId && r[1]===p.clientId;}) : [];
    if (existing.length) {
      if (existing.length!==count) throw new Error("Incomplete backup; contact administrator");
      return {ok:true,backupId:p.backupId,receivedAt:String(existing[0][2]),parts:count};
    }
    var receivedAt = new Date().toISOString();
    for (var i=0;i<count;i++) rows.push([p.backupId,p.clientId,receivedAt,i+1,count,data.dies.length,data.shots.length,data.checks.length,data.repairs.length,text.slice(i*40000,(i+1)*40000)]);
    var start = sheet.getLastRow()+1;
    ensureSheetSize(sheet,start+rows.length-1,10);
    sheet.getRange(start,10,rows.length,1).setNumberFormat("@");
    // Prefix fragments to prevent spreadsheet formula evaluation. Strip 'json:' when restoring.
    rows.forEach(function(r){r[9]="json:"+r[9];});
    sheet.getRange(start,1,rows.length,10).setValues(rows);
    SpreadsheetApp.flush();
    return {ok:true,backupId:p.backupId,receivedAt:receivedAt,parts:count};
  } finally {lock.releaseLock();}
}

// Shared by the browser and server tests. No clock-based last-write-wins.
function canonicalDieData(data){
 const out=JSON.parse(JSON.stringify(data)),ids={};
 out.dies.forEach(d=>{if(d.toolingSource){const key=JSON.stringify([d.toolingSource.base,d.toolingSource.serial]);const id='source-'+Array.from(key).map(c=>c.codePointAt(0).toString(16)).join('-');ids[d.id]=id;d.id=id;}});
 ['shots','checks','repairs'].forEach(k=>out[k].forEach(r=>{r.dieId=ids[r.dieId]||r.dieId;}));return out;
}
function mergeDieData(remote,base,local){
 const result=JSON.parse(JSON.stringify(remote)),conflicts=[];
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),blank=v=>v===undefined||v===null||v===''||v===0;
 for(const kind of ['dies','shots','checks','repairs']){
  const rm=new Map(result[kind].map(r=>[r.id,r])),bm=new Map((base?.[kind]||[]).map(r=>[r.id,r])),lm=new Map(local[kind].map(r=>[r.id,r]));
  for(const id of new Set([...bm.keys(),...lm.keys()])){
   const b=bm.get(id),l=lm.get(id),r=rm.get(id);
   if(base&&same(b,l))continue;
   if(!l){if(same(r,b))rm.delete(id);else if(r)conflicts.push(kind+':'+id);continue;}
   if(!r){if(!b)rm.set(id,l);else conflicts.push(kind+':'+id);continue;}
   const merged={...r};
   for(const key of new Set([...Object.keys(b||{}),...Object.keys(l)])){
    if(key==='id'||same(l[key],r[key])||(base&&same(l[key],b?.[key])))continue;
    if(!base&&kind==='dies'&&(key==='toolingSource'||blank(l[key])))continue;
    if((base&&same(r[key],b?.[key]))||(!base&&blank(r[key]))) {if(l[key]===undefined)delete merged[key];else merged[key]=l[key];}
    else conflicts.push(kind+':'+id+':'+key);
   }
   rm.set(id,merged);
  }
  result[kind]=Array.from(rm.values());
 }
 const dies=new Set(result.dies.map(d=>d.id));
 for(const kind of ['shots','checks','repairs'])if(result[kind].some(r=>!dies.has(r.dieId)))conflicts.push('Missing die for history');
 return {data:result,conflicts};
}

function issueDieSyncToken_(user) {
 var props=PropertiesService.getScriptProperties(),secret=props.getProperty('DIE_SYNC_SECRET');
 if(!secret){secret=Utilities.getUuid()+Utilities.getUuid();props.setProperty('DIE_SYNC_SECRET',secret);}
 var body=Utilities.base64EncodeWebSafe(JSON.stringify({u:user.username,e:Date.now()+7*86400000}));
 return body+'.'+Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body,secret+user.passwordHash));
}
// The signed-in administrator behind payload.token, for account changes. ownOk: a user may act on their own account.
function requireUserAdmin_(payload, ownOk) {
  payload = payload || {};
  let user;
  try { user = requireDieSyncUser_(payload.token); }
  catch (e) { throw new Error("กรุณาออกจากระบบแล้วเข้าใหม่ด้วยบัญชีผู้ดูแล / Sign out and sign in again with an administrator account"); }
  if (user.role === "admin") return user;
  if (ownOk && user.username === normalizeUsername(payload.username)) return user;
  throw new Error("เฉพาะผู้ดูแลระบบเท่านั้น / Administrators only");
}
function requireDieSyncUser_(token){
 var parts=String(token||'').split('.'),body;
 try{body=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());}catch(e){throw Error('SYNC_LOGIN_REQUIRED');}
 var user=getUserRows().map(function(r){return r.user;}).find(function(u){return u.username===body.u&&u.active!==false;});
 var secret=PropertiesService.getScriptProperties().getProperty('DIE_SYNC_SECRET');
 if(!user||!secret||body.e<Date.now()||parts[1]!==Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0],secret+user.passwordHash)))throw Error('SYNC_LOGIN_REQUIRED');
 return user;
}
function syncDieMaintenance_(p){
 var user=requireDieSyncUser_(p&&p.token),lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  var sheet=ensureSheet('die_maintenance_shared',['revision','updated_at','updated_by','part','parts','json']);
  var rows=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,6).getValues():[],current={dies:[],shots:[],checks:[],repairs:[]},revision='',updatedAt='';
  if(rows.length){var last=rows[rows.length-1];revision=String(last[0]);updatedAt=String(last[1]);var pieces=rows.filter(function(r){return String(r[0])===revision;});if(pieces.length!==Number(last[4]))throw Error('Incomplete shared revision');current=JSON.parse(pieces.sort(function(a,b){return a[3]-b[3];}).map(function(r){return String(r[5]).slice(5);}).join(''));}
  if(!p.data)return {ok:true,data:current,revision:revision,updatedAt:updatedAt};
  function valid(d){return d&&['dies','shots','checks','repairs'].every(function(k){return Array.isArray(d[k])&&d[k].every(function(r){return r&&typeof r.id==='string';})&&new Set(d[k].map(function(r){return r.id;})).size===d[k].length;});}
  if(!valid(p.data)||(p.base&&!valid(p.base)))throw Error('Invalid sync data');
  var local=canonicalDieData(p.data),base=p.base?canonicalDieData(p.base):null;
  var merged=mergeDieData(current,base,local);
  if(merged.conflicts.length)return {ok:false,conflict:true,conflicts:merged.conflicts.slice(0,20)};
  var text=JSON.stringify(merged.data);if(text.length>1900000)throw Error('Shared data exceeds storage limit');
  if(text!==JSON.stringify(current)){
   revision=Utilities.getUuid();updatedAt=new Date().toISOString();var count=Math.ceil(text.length/40000),write=[];
   for(var i=0;i<count;i++)write.push([revision,updatedAt,user.username,i+1,count,'json:'+text.slice(i*40000,(i+1)*40000)]);
   var start=sheet.getLastRow()+1;ensureSheetSize(sheet,start+count-1,6);sheet.getRange(start,1,count,6).setNumberFormat('@').setValues(write);SpreadsheetApp.flush();
  }
  return {ok:true,data:merged.data,revision:revision,updatedAt:updatedAt};
 }finally{lock.releaseLock();}
}


function maintenanceKey(value){return String(value||'').normalize('NFKC').toUpperCase().replace(/[\s.\-_/&]+/g,'');}
function maintenanceMatch(d,rows){
 const key=maintenanceKey(d.dieNo);if(!key)return null;
 const candidates=rows.filter(r=>r.toolingNo&&maintenanceKey(r.toolingNo)===key&&Number.isSafeInteger(r.interval)&&r.interval>0);
 if(!candidates.length)return null;
 const parts=candidates.filter(r=>maintenanceKey(r.partNo)===maintenanceKey(d.partNo));
 const selected=parts.length?parts:candidates;
 // Repeated generic tool numbers must match their part. Never select the first row.
 if(!parts.length&&new Set(candidates.map(r=>maintenanceKey(r.partNo))).size>1)return null;
 if(new Set(selected.map(r=>r.interval)).size!==1)return null;
 return selected[0];
}
function applyMaintenancePeriods(dies,rows){
 let updated=0,matched=0;const used=new Set();
 const result=dies.map(d=>{const r=maintenanceMatch(d,rows);if(!r)return d;matched++;used.add(r.row);
 const version=JSON.stringify([r.row,r.toolingNo,r.partNo,r.interval]);
 if(d.maintenancePeriodSource?.version===version)return d;
 updated++;return {...d,interval:r.interval,maintenancePeriodSource:{file:'Tooling_Maintenance_List.xlsx',sheet:'Maintenance List',row:r.row,toolingNo:r.toolingNo,partNo:r.partNo,interval:r.interval,version}};
 });return {dies:result,updated,matched,used:[...used]};
}

function toolingMaintenanceRows20261016_(){return [{"row":2,"toolingNo":"22-TER009","partName":"OUTER","partNo":"TM-806A-1","interval":300000},{"row":3,"toolingNo":"COS Trophy GST","partName":"Load Term-Hi-Low","partNo":"48187055AA&48187255AA","interval":300000},{"row":4,"toolingNo":"L18TL145","partName":"Primary Latch","partNo":"48187061AA/S1B14877","interval":200000},{"row":5,"toolingNo":"COS Trophy GST","partName":"Middle Terminal","partNo":"48187096AA","interval":300000},{"row":6,"toolingNo":"COS Trophy GST","partName":"Magnet Loop","partNo":"48187070AA","interval":300000},{"row":7,"toolingNo":"L19-TER001","partName":"OUTER","partNo":"SB-185B-1","interval":300000},{"row":8,"toolingNo":"COS Trophy GST","partName":"Pad Locking","partNo":"48187864AA","interval":100000},{"row":9,"toolingNo":"23-TER020-1","partName":"HEAT SHIEL","partNo":"SB-070B-1","interval":300000},{"row":10,"toolingNo":"L19TL251","partName":"Upper Link","partNo":"48187060AA","interval":300000},{"row":11,"toolingNo":"20-TER002","partName":"LOWER PLATE","partNo":"SB-042B-2-1","interval":300000},{"row":12,"toolingNo":"20-TER004","partName":"OUTER","partNo":"TM-771A-1","interval":300000},{"row":13,"toolingNo":"D21.TL.75","partName":"SECONDARY LATCH","partNo":"48187062","interval":300000},{"row":14,"toolingNo":"20-TER007","partName":"PLATE","partNo":"TM-795A-1","interval":300000},{"row":15,"toolingNo":"20-TER003-2","partName":"PASSIVE BRACKRT ASSEMBLY","partNo":"SB-042B-2-2-2","interval":300000},{"row":16,"toolingNo":"D21.TL.65","partName":"Armature High Amp#4","partNo":"48187063AA","interval":300000},{"row":17,"toolingNo":"D21.TL.57","partName":"Clame Plate","partNo":"48187311AA","interval":300000},{"row":18,"toolingNo":"D21.TL.43","partName":"Cradle#4","partNo":"48187058AA#4","interval":300000},{"row":19,"toolingNo":"20-TER005","partName":"ORRIFICE PLATE","partNo":"TH-496A-2","interval":300000},{"row":20,"toolingNo":"D21.TL.61","partName":"Medium Arc Plate","partNo":"48187097AA","interval":300000},{"row":21,"toolingNo":"D21.TL.62","partName":"Arc Stack Top","partNo":"48187104AA","interval":300000},{"row":22,"toolingNo":"D21.TL.76","partName":"GV2 Arc Plate","partNo":"W11389353","interval":300000},{"row":23,"toolingNo":"D21.TL.64","partName":"High Arc Plate","partNo":"48187053AA","interval":300000},{"row":24,"toolingNo":"D21.TL.63","partName":"Arc Stack Plate","partNo":"48187199AA","interval":300000},{"row":25,"toolingNo":"D21.TL.56","partName":"Handle Arm","partNo":"48187057AA","interval":300000},{"row":26,"toolingNo":"D21.TL.104","partName":"Input Connector Greco","partNo":"51207042AA","interval":300000},{"row":27,"toolingNo":"D21.TL.103","partName":"Arc Plate Greco#5","partNo":"51207117AD1#5","interval":600000},{"row":28,"toolingNo":"D25.TL.208","partName":"SWITCH MECHANISM ROD 1 PRESSED","partNo":"AAV62979","interval":300000},{"row":29,"toolingNo":"23-TER017-3","partName":"FORMING","partNo":"SB-059A-2","interval":300000},{"row":30,"toolingNo":"23-TRE017-4","partName":"ASSEMBLY","partNo":"SB-059A-2","interval":300000},{"row":31,"toolingNo":"23-TER010","partName":"OUTER","partNo":"SB-064C-1","interval":300000},{"row":32,"toolingNo":"23-TER020-2","partName":"HEAT SHIEL","partNo":"SB-070B-1","interval":300000},{"row":33,"toolingNo":"Tranfer Tool","partName":"Mid-Term Heater-1JRI","partNo":"48187254AA","interval":100000},{"row":34,"toolingNo":"23-TER020-3","partName":"HEAT SHIEL","partNo":"SB-070B-1","interval":300000},{"row":35,"toolingNo":"23-TER020-4","partName":"HEAT SHIEL","partNo":"SB-070B-1","interval":300000},{"row":36,"toolingNo":"23-TER020-5","partName":"HEAT SHIEL","partNo":"SB-070B-1","interval":300000},{"row":37,"toolingNo":"Q24.JS.108","partName":"RETAINER KNEE","partNo":"1185578","interval":300000},{"row":38,"toolingNo":"D21.TL.38","partName":"BIMETAL SUPPORT GRECO(NEW)","partNo":"51207070","interval":300000},{"row":39,"toolingNo":"D23.TL.135","partName":"SORTIE BOBINE BORNE A2","partNo":"W113791670114","interval":300000},{"row":40,"toolingNo":"D23.TL.134","partName":"SORTIE BOBINE BORNE A1","partNo":"W113791660114","interval":300000},{"row":41,"toolingNo":"Q25.JS.077","partName":"CJ UPPER STAY FR, LH","partNo":"5038515","interval":200000},{"row":42,"toolingNo":"Q24.JS.028","partName":"CG BASE","partNo":"1191827","interval":300000},{"row":43,"toolingNo":"D21.TL.107","partName":"CT3 CoilTerminal A1","partNo":"W117239700111","interval":300000},{"row":44,"toolingNo":"D23.TL.110","partName":"BETA ARC","partNo":"72570400-8-3","interval":300000},{"row":45,"toolingNo":"Q24.TS.020","partName":"OUTER","partNo":"TM-860A-1","interval":300000},{"row":46,"toolingNo":"D23.TL.145","partName":"GV2 MOBILE","partNo":"W113890070111","interval":300000},{"row":47,"toolingNo":"D23.TL.146","partName":"GV2 P MOBILE","partNo":"W113890870111","interval":300000},{"row":48,"toolingNo":"Q24.JS.029","partName":"CG BRACKET RH","partNo":"2547476-AAO","interval":300000},{"row":49,"toolingNo":"D24.TL.137","partName":"METAL BOX","partNo":"PDB DBF45-8-U","interval":20000},{"row":50,"toolingNo":"Q24.JS.106","partName":"AH BUCKLE","partNo":"1186603-AA","interval":300000},{"row":51,"toolingNo":"Q24.JS.066","partName":"CG BASE","partNo":"1185509","interval":300000},{"row":52,"toolingNo":"24.TER027","partName":"INNER","partNo":"11-669A-2","interval":300000},{"row":53,"toolingNo":"Q24.JS.105","partName":"DIFFUSER","partNo":"1185583AA","interval":300000},{"row":54,"toolingNo":"D24.TL.145","partName":"GLAND PLATE","partNo":"75170148","interval":20000},{"row":55,"toolingNo":"D24.TL.148","partName":"LC600 COVER","partNo":"LC","interval":20000},{"row":56,"toolingNo":"D25.TL.158","partName":"LC600 COVER","partNo":"LC","interval":20000},{"row":57,"toolingNo":"D24.TL.146","partName":"GLAND PLATE","partNo":"75170148","interval":20000},{"row":58,"toolingNo":"D24.TL.143 (D25.TL.039)","partName":"LC600 BOX","partNo":"75170145","interval":20000},{"row":59,"toolingNo":"D24.TL.149","partName":"LC600 COVER","partNo":"LC","interval":20000},{"row":60,"toolingNo":"SB-075B-1-1","partName":"BRACKET","partNo":"DC75","interval":10000},{"row":61,"toolingNo":"L155. T.111","partName":"CG TIE BAR 92295","partNo":"1112163","interval":300000},{"row":62,"toolingNo":"L155. T.110","partName":"CG TIE BAR","partNo":"1118183-ADO","interval":300000},{"row":63,"toolingNo":"Q24.JS.110","partName":"RETAINER BRACKET L/R","partNo":"1185581/1185582","interval":300000},{"row":64,"toolingNo":"Q24.JS.109","partName":"RETAINER SIDE PLATE L/R","partNo":"1185579-1185580","interval":300000},{"row":65,"toolingNo":"Q24.JS.052","partName":"PLATE","partNo":"1186500-AB","interval":200000},{"row":66,"toolingNo":"Q25.JS.029","partName":"CG Base Frame","partNo":"1185900-AB","interval":300000},{"row":67,"toolingNo":"Q25.TS026-1","partName":"BRKT (FE)","partNo":"SB-104A-1-1","interval":300000},{"row":68,"toolingNo":"Q25.TS.026-3","partName":"BRKE (FE)","partNo":"SB-104A-1-1","interval":300000},{"row":69,"toolingNo":"Q25.TS.026-2","partName":"BRKE (FE)","partNo":"SB-104A-1-1","interval":300000},{"row":70,"toolingNo":"Q25.TS.27","partName":"BRKT (FE)","partNo":"SB-104A-1-2","interval":300000},{"row":71,"toolingNo":"D23.TL.140","partName":"OUTPUT","partNo":"S1B13952","interval":300000},{"row":72,"toolingNo":"D24.TL.141","partName":"LC600 FLAT DOOR","partNo":"75170162","interval":20000},{"row":73,"toolingNo":"D24.TL.165","partName":"Resi Box Bracket","partNo":"NVE96549","interval":20000},{"row":74,"toolingNo":"25-TER030-1","partName":"BRKT(FE)","partNo":"TH-538A-2-1","interval":300000},{"row":75,"toolingNo":"25-TER031","partName":"BRKT(FE)","partNo":"TH-538A-2-2","interval":300000},{"row":76,"toolingNo":"25-TER030-2","partName":"BRKT(FE)","partNo":"TH-538A-2-1","interval":300000},{"row":77,"toolingNo":"25-TER030-2.5","partName":"BRKT(FE)","partNo":"TH-538A-2-1","interval":300000},{"row":78,"toolingNo":"25-TER030-3","partName":"BRKT(FE)","partNo":"TH-538A-2-1","interval":300000},{"row":79,"toolingNo":"D23.TL.107","partName":"CT3 Tetra A1 Coil Screw Terminal A1","partNo":"W117239700111","interval":300000},{"row":80,"toolingNo":"D23.TL.108","partName":"CT3 Tetra A1 Coil Screw Terminal A2","partNo":"W117239710111","interval":300000},{"row":81,"toolingNo":"23-TER017-2","partName":"UPPER CUP","partNo":"SB-059C-2","interval":200000},{"row":82,"toolingNo":"25-TER029","partName":"BRKT(FE)","partNo":"TH-538A-1","interval":300000},{"row":83,"toolingNo":"D24.TL.166","partName":"Resi Box Bracket","partNo":"NVE96549","interval":20000},{"row":84,"toolingNo":"D25.TL.129","partName":"Metal Cover","partNo":"","interval":20000},{"row":85,"toolingNo":"D25.TL.135","partName":"BOX 2+6,6 WAY","partNo":"NVE96520","interval":20000},{"row":86,"toolingNo":"Q25.JS.073","partName":"CJ BASE","partNo":"1189790-91","interval":300000},{"row":87,"toolingNo":"D25.TL.136","partName":"BOX 2+10,10 WAY","partNo":"NVE96528","interval":20000},{"row":88,"toolingNo":"D25.TL.139","partName":"Box cover","partNo":"NVE","interval":20000},{"row":89,"toolingNo":"D25.TL.137","partName":"BOX 2+14,14 WAY","partNo":"NVE96535","interval":20000},{"row":90,"toolingNo":"D25.TL.138","partName":"BOX 2+18,18 WAY","partNo":"NVE96543","interval":20000},{"row":91,"toolingNo":"D25.TL.066","partName":"U BOX","partNo":"NLC","interval":20000},{"row":92,"toolingNo":"D25.TL.067","partName":"U BOX","partNo":"NLC","interval":20000},{"row":93,"toolingNo":"","partName":"OUTER","partNo":"ELM","interval":300000},{"row":94,"toolingNo":"D25.TL.064","partName":"Extension BOX","partNo":"NAT18070","interval":20000},{"row":95,"toolingNo":"D25.TL.068","partName":"U BOX 600mm","partNo":"BRU53715","interval":20000},{"row":96,"toolingNo":"D25.TL.069","partName":"U BOX 750mm","partNo":"BRU53716","interval":20000},{"row":97,"toolingNo":"D25.TL.070","partName":"U BOX 900mm","partNo":"BRU53771","interval":20000},{"row":98,"toolingNo":"D24.TL.093","partName":"Resi Cover Bracket","partNo":"NVE96548","interval":150000},{"row":99,"toolingNo":"D25.TL.072","partName":"Gland plate","partNo":"BRU53717","interval":20000},{"row":100,"toolingNo":"D25.TL.073","partName":"Gland plate","partNo":"BRU53717","interval":20000},{"row":101,"toolingNo":"D25.TL.005","partName":"Door 450mm","partNo":"BRU53743","interval":20000},{"row":102,"toolingNo":"D25.TL.076","partName":"Door 600mm","partNo":"BRU53744","interval":20000},{"row":103,"toolingNo":"D25.TL.077","partName":"Door 750mm","partNo":"BRU53747","interval":20000},{"row":104,"toolingNo":"W25.TL.004","partName":"SWITCH MECHANISM FLANGE","partNo":"AV18695","interval":400000},{"row":105,"toolingNo":"W25.TL.005","partName":"SWITCH MECHANISM FRAME","partNo":"AV18687","interval":400000},{"row":106,"toolingNo":"D25.TL.203","partName":"SWITCH MECHANISM ROD 1","partNo":"AV18685","interval":300000},{"row":107,"toolingNo":"D25.TL.078","partName":"Door 900mm","partNo":"BRU53749","interval":20000},{"row":108,"toolingNo":"Q25.TS.027","partName":"BRKT SUB ASSY","partNo":"SB-104A-1-2","interval":150000},{"row":109,"toolingNo":"Q26.TS.031","partName":"Brkt-Inst RHD","partNo":"M101-64278","interval":300000},{"row":110,"toolingNo":"D25.TL.092","partName":"NLC (Common)","partNo":"","interval":20000},{"row":111,"toolingNo":"D25.TL.080","partName":"NLC (Common)","partNo":"BRU53724-25","interval":20000},{"row":112,"toolingNo":"D25.TL.082","partName":"NLC (Common)","partNo":"","interval":20000},{"row":113,"toolingNo":"D25.TL.083","partName":"NLC (Common)","partNo":"BRU53726-28","interval":20000},{"row":114,"toolingNo":"D25.TL.085","partName":"NLC (Common)","partNo":"","interval":20000},{"row":115,"toolingNo":"D24.TL.139","partName":"METAL BOX WH CSL","partNo":"PDB DBS","interval":20000},{"row":116,"toolingNo":"D25.TL.239","partName":"Resi Cover","partNo":"","interval":20000},{"row":117,"toolingNo":"D25.TL.130","partName":"ResiCover","partNo":"","interval":20000},{"row":118,"toolingNo":"D24.TL.167","partName":"Resi Box Bracket","partNo":"NVE96549","interval":20000},{"row":119,"toolingNo":"D25.TL.071","partName":"Gland plate","partNo":"BRU53717","interval":150000},{"row":120,"toolingNo":"L18TL147","partName":"Bimetal Support Greco#3","partNo":"51207070AB#3","interval":200000},{"row":121,"toolingNo":"23-TER011-1","partName":"BRACKET","partNo":"SB-068-1-1","interval":300000},{"row":122,"toolingNo":"23-TER011-2","partName":"BRACKET","partNo":"SB-068-1-1","interval":300000},{"row":123,"toolingNo":"23-TRE012","partName":"LOWER PLATE","partNo":"SB-068-1-2","interval":300000},{"row":124,"toolingNo":"23-TER013","partName":"UPPER RING","partNo":"SB-068-1-3","interval":300000},{"row":125,"toolingNo":"W25.TP.011","partName":"LOWER SHEET METAL-R","partNo":"10383180","interval":300000},{"row":126,"toolingNo":"23-TER017-1","partName":"UPPER TOOL PLAN","partNo":"SB-059A-2","interval":300000},{"row":127,"toolingNo":"COS Trophy GST","partName":"Yoke","partNo":"48187064AA","interval":200000},{"row":128,"toolingNo":"D24.TL.129","partName":"METAL BOX 4/6 WAY","partNo":"NMS/BRU30887","interval":20000},{"row":129,"toolingNo":"D24.TL.130","partName":"METAL BOX 8/10 WAY","partNo":"NMS/BRU30888","interval":20000},{"row":130,"toolingNo":"D24.TL.131","partName":"METAL BOX 14WAY","partNo":"NMS/BRU30889","interval":20000},{"row":131,"toolingNo":"D24.TL.132","partName":"METAL BOX","partNo":"NMS","interval":20000},{"row":132,"toolingNo":"Q25.JS.051","partName":"Retainer Ring Assembly","partNo":"5036775-AA","interval":300000},{"row":133,"toolingNo":"D23.TL.132","partName":"Coil Output A1-A2","partNo":"MFR73710-711","interval":400000},{"row":134,"toolingNo":"D24.TL.133","partName":"METAL BOX","partNo":"NMS","interval":20000},{"row":135,"toolingNo":"21-TER008","partName":"CUP","partNo":"TM-818A-1","interval":300000},{"row":136,"toolingNo":"D24.TL.134","partName":"METAL BOX","partNo":"NMS","interval":20000},{"row":137,"toolingNo":"D24.TL.127","partName":"METAL COVER","partNo":"NMS/BRU30890-94","interval":20000},{"row":138,"toolingNo":"D25.TL.186","partName":"CORNE D","partNo":"AAV95851","interval":150000},{"row":139,"toolingNo":"D24.TL.138","partName":"METAL BOX","partNo":"PDB DBF60-8-U","interval":20000},{"row":140,"toolingNo":"Q25.JS.052","partName":"Anti-Rotation Clip","partNo":"5037028-AA","interval":300000},{"row":141,"toolingNo":"20-TER003-1","partName":"LOWER BASE","partNo":"SB-042B-2-2-1","interval":300000},{"row":142,"toolingNo":"20-TER006","partName":"PLATE","partNo":"TM-791A-1","interval":300000},{"row":143,"toolingNo":"D21.TL.79","partName":"Output Connector","partNo":"S1B13954","interval":300000},{"row":144,"toolingNo":"Q25.TP.055","partName":"REAR SUSPENSION LIMITER","partNo":"10378575","interval":300000},{"row":145,"toolingNo":"D23TL144","partName":"Magnet lanced","partNo":"48187068AA","interval":300000},{"row":146,"toolingNo":"D23TL141","partName":"Plate Thread","partNo":"48187084AA","interval":300000},{"row":147,"toolingNo":"W25.TP.010","partName":"LOWER SHEET METAL-L","partNo":"10383173","interval":300000},{"row":148,"toolingNo":"D23.TL.148","partName":"Lower Link","partNo":"48187059","interval":300000},{"row":149,"toolingNo":"D23.TL.143","partName":"Lock,Slide","partNo":"48187086AA","interval":300000},{"row":150,"toolingNo":"SB-087A-1","partName":"OUTER","partNo":"Q24.TS.091","interval":300000},{"row":151,"toolingNo":"Q25.JS.030","partName":"UPPER BRACKET","partNo":"1170026-AA","interval":300000},{"row":152,"toolingNo":"Q25.TS.023","partName":"OUTER","partNo":"SB-100B-1","interval":300000},{"row":153,"toolingNo":"Q.24TS.021","partName":"OUTER","partNo":"TM-865A-1","interval":300000},{"row":154,"toolingNo":"D23.TL.140","partName":"Output Connector Steel","partNo":"S1B13952","interval":300000},{"row":155,"toolingNo":"D23.TL.138","partName":"BIMETAL 61,62","partNo":"52107070","interval":300000},{"row":156,"toolingNo":"24-TER023","partName":"ACTIVE BRACKET LOWER","partNo":"SB-092B-1-2","interval":300000},{"row":157,"toolingNo":"24-TER024","partName":"STOPPER RING","partNo":"SB-092B-1-3","interval":300000},{"row":158,"toolingNo":"24-TER025","partName":"SPACER PLATE 1","partNo":"SB-092B-1-4","interval":300000},{"row":159,"toolingNo":"24-TER026","partName":"SPACER PLATE 2","partNo":"SB-092B-1-5","interval":300000},{"row":160,"toolingNo":"D23.TL.137","partName":"BIMETAL 51,52","partNo":"52107070","interval":300000},{"row":161,"toolingNo":"L20.TS.48-2","partName":"UPPER PLATE","partNo":"TM-755A-1","interval":200000},{"row":162,"toolingNo":"24-TER022-3","partName":"ACTIVE BRACKET UPPER","partNo":"SB-092B-1-1-3","interval":300000},{"row":163,"toolingNo":"24-TER022-4","partName":"ACTIVE BRACKET UPPER","partNo":"SB-092B-1-1-4","interval":300000},{"row":164,"toolingNo":"24-TER022-1","partName":"ACTIVE BRACKET UPPER","partNo":"SB-092B-1-1-1","interval":300000},{"row":165,"toolingNo":"24-TER022-2","partName":"ACTIVE BRACKET UPPER","partNo":"SB-092B-1-1-2","interval":300000},{"row":166,"toolingNo":"24-TER028","partName":"PLATE","partNo":"11-658A-3","interval":300000},{"row":167,"toolingNo":"23-TER016","partName":"LWR PLATE","partNo":"MC-103A-2","interval":300000},{"row":168,"toolingNo":"Q25.JS.053","partName":"Inflator Bracket RH/LH","partNo":"5037025/5036909","interval":300000},{"row":169,"toolingNo":"W25.TP.012-1","partName":"UPPER HOUSING","partNo":"10383172","interval":150000},{"row":170,"toolingNo":"W25.PT.013-1","partName":"UPPER HOUSING","partNo":"10383179","interval":150000},{"row":171,"toolingNo":"W25.TP.012-2","partName":"UPPER HOUSING","partNo":"10383172","interval":150000},{"row":172,"toolingNo":"W25.TP.013-2","partName":"UPPER HOUSING","partNo":"10383179","interval":150000},{"row":173,"toolingNo":"D23.TL.019","partName":"Lock,Slide","partNo":"48187068","interval":300000},{"row":174,"toolingNo":"23-TER019","partName":"ORIFICE PLATE","partNo":"SB-062A-2","interval":300000},{"row":175,"toolingNo":"L17.TL.222","partName":"MECH SIDE L/R","partNo":"48187088/089","interval":300000},{"row":176,"toolingNo":"D21.TL.78","partName":"LOCAL REINFORCEMENT PLATE","partNo":"GHM12023","interval":300000},{"row":177,"toolingNo":"Q25.TP.056-1","partName":"LOWER SHEET METAL ASSEMBLY","partNo":"10383086","interval":150000},{"row":178,"toolingNo":"D23.TL.133","partName":"Coil Output B1-B2","partNo":"MFR73712-13","interval":300000},{"row":179,"toolingNo":"24-TER021","partName":"ACTUATOR CUP","partNo":"TM-867A-1","interval":300000},{"row":180,"toolingNo":"Q25.JS.054","partName":"Retainer Ring Assembly","partNo":"5036755","interval":300000},{"row":181,"toolingNo":"D23.TL.018","partName":"Magnet Lanced HT Valide","partNo":"48187068","interval":300000},{"row":182,"toolingNo":"Q25.SH.046","partName":"SHIELD ASSY RESOLVER","partNo":"3507-2027","interval":300000},{"row":183,"toolingNo":"Q25.SH.045","partName":"SHIELD RESOLVER STATOR","partNo":"3605-2367","interval":300000},{"row":184,"toolingNo":"Q25.TP.056-3","partName":"Lower sheet metal assembly","partNo":"10383086","interval":300000},{"row":185,"toolingNo":"Q26.TS.030","partName":"BRKT-INST","partNo":"M101-64276-2","interval":300000},{"row":186,"toolingNo":"Q25.JS.072","partName":"STAY UPPER 0092","partNo":"1189785","interval":300000},{"row":187,"toolingNo":"Q25.JS.071","partName":"TIE BAR 0088","partNo":"1189792","interval":300000},{"row":188,"toolingNo":"D25.TL.178","partName":"Arc stack side right","partNo":"48187110","interval":150000},{"row":189,"toolingNo":"Q25.TP.056-2","partName":"LOWER SHEET METAL ASSEMBLY","partNo":"10383086","interval":150000},{"row":190,"toolingNo":"Q25.JS.078","partName":"CJ UPPER STAY FR, RH","partNo":"5038517","interval":300000},{"row":191,"toolingNo":"Q25.JS.076","partName":"CJ TIE BAR IEA 8710","partNo":"5038710","interval":300000},{"row":192,"toolingNo":"Q25.JS.075","partName":"CJ BASE FRAME 8709","partNo":"5038709","interval":200000},{"row":193,"toolingNo":"L20.TS.48","partName":"UPPER PLATE","partNo":"TM-755A-1","interval":100000},{"row":194,"toolingNo":"D25.TL.179","partName":"Arc stack side Left","partNo":"48187102","interval":150000}];}

function importToolingMaintenancePeriods20261016(){
 var lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
 var source=toolingMaintenanceRows20261016_();
 var sheet=ensureSheet('tooling_maintenance_periods',['Tooling No.','Part Name','Spec.','Maintenance Period','Source Row']);
 var values=source.map(function(r){return [r.toolingNo,r.partName,r.partNo,r.interval,r.row];});
 if(sheet.getLastRow()>1){var old=sheet.getRange(2,1,sheet.getLastRow()-1,5).getValues();if(JSON.stringify(old)!==JSON.stringify(values))throw Error('Existing maintenance source differs; review before replacing');}
 else {ensureSheetSize(sheet,values.length+1,5);sheet.getRange(2,1,values.length,3).setNumberFormat('@');sheet.getRange(2,1,values.length,5).setValues(values);sheet.getRange(2,4,values.length,2).setNumberFormat('#,##0');sheet.setFrozenRows(1);sheet.getRange(1,1,1,5).setBackground('#1b644e').setFontColor('#ffffff').setFontWeight('bold');sheet.setColumnWidth(1,200);sheet.setColumnWidth(2,280);sheet.setColumnWidth(3,260);sheet.setColumnWidth(4,180);}
 var shared=ensureSheet('die_maintenance_shared',['revision','updated_at','updated_by','part','parts','json']),rows=shared.getLastRow()>1?shared.getRange(2,1,shared.getLastRow()-1,6).getValues():[],matched=0,updated=0;
 if(rows.length){var last=rows[rows.length-1],pieces=rows.filter(function(r){return String(r[0])===String(last[0]);});if(pieces.length!==Number(last[4]))throw Error('Incomplete shared revision');var data=JSON.parse(pieces.sort(function(a,b){return a[3]-b[3];}).map(function(r){return String(r[5]).slice(5);}).join(''));
 var result=applyMaintenancePeriods(data.dies,source);matched=result.matched;updated=result.updated;
 if(updated){data.dies=result.dies;var text=JSON.stringify(data);if(text.length>1900000)throw Error('Shared storage limit');var count=Math.ceil(text.length/40000),revision=Utilities.getUuid(),now=new Date().toISOString(),write=[];for(var i=0;i<count;i++)write.push([revision,now,'maintenance-period-import',i+1,count,'json:'+text.slice(i*40000,(i+1)*40000)]);var start=shared.getLastRow()+1;ensureSheetSize(shared,start+count-1,6);shared.getRange(start,1,count,6).setNumberFormat('@').setValues(write);}
 }
 SpreadsheetApp.flush();console.log(JSON.stringify({sourceRows:values.length,sheetId:sheet.getSheetId(),sheetUrl:sheet.getParent().getUrl()+'#gid='+sheet.getSheetId(),sharedMatched:matched,sharedUpdated:updated,missingToolingNo:source.filter(function(r){return !r.toolingNo;}).map(function(r){return r.row;})}));
 }finally{lock.releaseLock();}
}

/** Customer complaints: authenticated append-only revisions in Google Sheet. */
function customerComplaints_(p){
 var user=requireDieSyncUser_(p&&p.token),lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  var sheet=ensureSheet('customer_complaints',['id','revision','updated_at','updated_by','json']);
  var all=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,5).getValues():[],map={};
  var pieces={};all.forEach(function(r){var key=r[0]+'@'+r[1];if(!pieces[key])pieces[key]=[];pieces[key].push(String(r[4]).slice(5));});Object.keys(pieces).forEach(function(key){var c=JSON.parse(pieces[key].join(''));map[c.id]=c;});
  function result(){return {ok:true,cases:Object.keys(map).map(function(k){return map[k];}).sort(function(a,b){return b.createdAt.localeCompare(a.createdAt);})};}
  if(p.op==='list')return result();
  var now=new Date().toISOString(),c,note='',event=p.op;
  function required(value,label){if(typeof value!=='string'||!value.trim()||value.length>5000)throw Error('กรุณาระบุ '+label);return value.trim();}
  if(p.op==='create'){
   var r=p.record||{};if(!/^[a-zA-Z0-9-]{8,100}$/.test(r.id||''))throw Error('Invalid id');
   if(map[r.id])return result();
   c={id:r.id,revision:0,createdAt:now,createdBy:user.username,status:'เปิดใหม่',history:[]};
   ['customer','part','problem','occurredAt','due','team','owner','priority'].forEach(function(k){c[k]=required(r[k],k);});
   if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(c.occurredAt)||!/^\d{4}-\d{2}-\d{2}$/.test(c.due))throw Error('วันที่ไม่ถูกต้อง');
   if(c.due<c.occurredAt.slice(0,10))throw Error('กำหนดเสร็จต้องไม่ก่อนวันที่พบปัญหา');
   c.photos=r.photos||[];if(!Array.isArray(c.photos)||c.photos.length>3)throw Error('แนบได้สูงสุด 3 รูป');c.photos=c.photos.map(function(photo){if(!photo||typeof photo.data!=='string'||photo.data.length>90000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(photo.data))throw Error('ข้อมูลรูปภาพไม่ถูกต้อง');return {name:String(photo.name||'photo').slice(0,150),data:photo.data};});
   event='บันทึกและเปิดแผนแก้ไข';
  }else{
   c=map[p.id];if(!c)throw Error('ไม่พบรายการ');if(c.revision!==p.revision)throw Error('รายการถูกแก้ไขโดยผู้ใช้อื่น กรุณาอัปเดตข้อมูลแล้วตรวจอีกครั้ง');
   if(c.status==='ปิดแล้ว')throw Error('รายการปิดแล้ว ไม่สามารถเปลี่ยนผลย้อนหลัง');
   if(p.op==='start'||p.op==='respond'){
    if(user.role!=='admin'&&user.username!==c.owner)throw Error('เฉพาะผู้รับผิดชอบหรือ Admin');
    if(p.op==='start'){if(c.status==='รอตรวจสอบ')throw Error('รายการอยู่ระหว่างตรวจสอบ');c.status='กำลังแก้ไข';event='รับงาน';}
    else{var response=p.response||{};['containment','rootCause','action','response','evidence'].forEach(function(k){c[k]=required(response[k],k);});if(!/^https:\/\//i.test(c.evidence))throw Error('หลักฐานต้องเป็นลิงก์ HTTPS');c.status='รอตรวจสอบ';c.respondedBy=user.username;event='ส่งคำตอบและหลักฐาน';note=c.response;}
   }else if(p.op==='review'){
    if(['admin','qc'].indexOf(user.role)<0)throw Error('เฉพาะ QC / Admin ตรวจรับได้');
    if(c.status!=='รอตรวจสอบ'||!c.evidence||!c.response)throw Error('ต้องมีคำตอบและเอกสารส่งตรวจก่อน');
    c.review=required(p.review,'ผลตรวจสอบ');c.reviewedBy=user.username;note=c.review;
    if(p.decision==='close'){c.status='ปิดแล้ว';c.closedAt=now;event='ตรวจผ่านและปิดปัญหา';}
    else if(p.decision==='return'){c.status='ส่งกลับแก้ไข';event='ส่งกลับแก้ไข';}else throw Error('Invalid decision');
   }else throw Error('Unknown operation');
  }
  c.revision++;c.history.push({at:now,by:user.username,event:event,note:note});
  var json=JSON.stringify(c);if(json.length>350000)throw Error('ประวัติรายการมีขนาดเกินขีดจำกัด กรุณาติดต่อผู้ดูแล');
  var writeRows=[];for(var pos=0;pos<json.length;pos+=40000)writeRows.push([c.id,c.revision,now,user.username,'json:'+json.slice(pos,pos+40000)]);sheet.getRange(sheet.getLastRow()+1,1,writeRows.length,5).setValues(writeRows);SpreadsheetApp.flush();map[c.id]=c;return result();
 }finally{lock.releaseLock();}
}

// ---------------------------------------------------------------------------
// Machine tab -> production_logs sync.
// The Dashboard reads production_logs, so a correction typed into a machine tab
// (e.g. "1# OCP-80T") must reach production_logs too:
//   - a changed quantity, minute, product name, speed or cavity updates the matching log;
//   - a tab row that is cleared or deleted removes the matching log (moved to
//     production_logs_removed, so it can be restored).
// Rows are matched on date + shift + machine + Part No. + Step. Only rows the tab has
// held since sync was set up are ever removed: a log that never had a tab row is left alone.
// Run setupMachineSheetSync() once from the Apps Script editor to install the triggers.
// ---------------------------------------------------------------------------
const MACHINE_SYNC_SHEET = "_machine_tab_sync";
const MACHINE_SYNC_REMOVED_SHEET = "production_logs_removed";
const MACHINE_SYNC_DIRTY_PROPERTY = "MACHINE_SYNC_DIRTY";
const MACHINE_SYNC_CHUNK = 40000;
const MACHINE_SYNC_DOWNTIME_FIELDS = [
  "changeoverMinutes", "inspectionMinutes", "equipmentRepairMinutes", "moldRepairMinutes",
  "materialChangeMinutes", "emergencyStopMinutes", "meetingMinutes", "plannedStopMinutes",
];
const MACHINE_SYNC_NUMBER_FIELDS = ["goodQty", "ngQty", "testQty", "machineSpeed", "cavityQty"];
const MACHINE_SYNC_MINUTE_FIELDS = ["normalMinutes"].concat(MACHINE_SYNC_DOWNTIME_FIELDS);

function setupMachineSheetSync() {
  const book = getWorkbook();
  const handlers = ["onMachineSheetEdit", "onMachineSheetChange", "syncDirtyMachineSheets"];
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (handlers.indexOf(trigger.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger("onMachineSheetEdit").forSpreadsheet(book).onEdit().create();
  ScriptApp.newTrigger("onMachineSheetChange").forSpreadsheet(book).onChange().create();
  ScriptApp.newTrigger("syncDirtyMachineSheets").timeBased().everyMinutes(10).create();
  const machineByName = getMachineMap();
  const result = { sheets: 0, keys: 0 };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    book.getSheets().forEach(function(sheet) {
      const machine = machineByName[normalizeSheetName(sheet.getName())];
      if (!machine || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return;
      const tab = readMachineTabRows_(sheet, getOeeLayout(sheet), machine);
      writeMachineSyncKeys_(sheet.getName(), Object.keys(tab));
      result.sheets++;
      result.keys += Object.keys(tab).length;
    });
  } finally { lock.releaseLock(); }
  console.log(JSON.stringify(result));
  return result;
}

function onMachineSheetEdit(e) {
  if (e && e.range) syncMachineSheetSafely_(e.range.getSheet());
}

function onMachineSheetChange(e) {
  // Cell edits arrive through onMachineSheetEdit; this catches deleted and inserted rows.
  if (!e || e.changeType === "EDIT" || e.changeType === "FORMAT") return;
  const sheet = e.source && e.source.getActiveSheet ? e.source.getActiveSheet() : null;
  if (sheet) syncMachineSheetSafely_(sheet);
}

function syncDirtyMachineSheets() {
  const properties = PropertiesService.getScriptProperties();
  const names = JSON.parse(properties.getProperty(MACHINE_SYNC_DIRTY_PROPERTY) || "[]");
  if (!names.length) return;
  properties.deleteProperty(MACHINE_SYNC_DIRTY_PROPERTY);
  const book = getWorkbook();
  names.forEach(function(name) {
    const sheet = book.getSheetByName(name);
    if (sheet) syncMachineSheetSafely_(sheet);
  });
}

function syncMachineSheetSafely_(sheet) {
  const name = sheet.getName();
  if (name === LOG_SHEET || name === MACHINE_SYNC_SHEET || name === MACHINE_SYNC_REMOVED_SHEET) return null;
  const machine = getMachineMap()[normalizeSheetName(name)];
  if (!machine) return null;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { markMachineSheetDirty_(name); return null; }
  try {
    return syncMachineSheetToLogs_(sheet, machine);
  } catch (error) {
    markMachineSheetDirty_(name);
    console.error("Machine tab sync failed for " + name + ": " + error);
    return null;
  } finally { lock.releaseLock(); }
}

function markMachineSheetDirty_(name) {
  const properties = PropertiesService.getScriptProperties();
  const names = JSON.parse(properties.getProperty(MACHINE_SYNC_DIRTY_PROPERTY) || "[]");
  if (names.indexOf(name) < 0) names.push(name);
  properties.setProperty(MACHINE_SYNC_DIRTY_PROPERTY, JSON.stringify(names));
}

// Reads a machine tab into { key: values }, using the input cells the submit writes.
function readMachineTabRows_(sheet, layout, machine) {
  const last = sheet.getLastRow();
  const result = {};
  if (last < OEE_FIRST_DATA_ROW) return result;
  const width = Math.max(layout.cavityQty, layout.theoreticalImpulse, layout.testQty, layout.goodQty, layout.ngQty,
    layout.downtimeStart + 7, layout.normalSlot, layout.partNo, layout.hasStep ? layout.step : 0);
  const rows = sheet.getRange(OEE_FIRST_DATA_ROW, 1, last - OEE_FIRST_DATA_ROW + 1, width).getValues();
  rows.forEach(function(row) {
    const date = formatLegacyDate(row[layout.date - 1]);
    const partNo = String(row[layout.partNo - 1] || "").trim();
    if (!date || !partNo) return;
    const step = layout.hasStep ? String(row[layout.step - 1] || "-").trim() || "-" : "-";
    const key = buildDuplicateOeeLogKey({ date: date, shift: row[layout.shift - 1], machineName: machine.name, partNo: partNo, step: step });
    const values = {
      productName: String(row[layout.productName - 1] || "").trim(),
      normalMinutes: minuteNumber(row[layout.normalSlot - 1]),
      goodQty: numberValue(row[layout.goodQty - 1]),
      ngQty: numberValue(row[layout.ngQty - 1]),
      testQty: numberValue(row[layout.testQty - 1]),
      machineSpeed: numberValue(row[layout.theoreticalImpulse - 1]),
      cavityQty: numberValue(row[layout.cavityQty - 1]),
    };
    MACHINE_SYNC_DOWNTIME_FIELDS.forEach(function(field, index) {
      values[field] = minuteNumber(row[layout.downtimeStart - 1 + index]);
    });
    const existing = result[key];
    if (!existing) { result[key] = values; return; }
    // The same job twice in one tab: the Dashboard should show the sum.
    MACHINE_SYNC_NUMBER_FIELDS.concat(MACHINE_SYNC_MINUTE_FIELDS).forEach(function(field) {
      if (field === "machineSpeed" || field === "cavityQty") return;
      existing[field] += values[field];
    });
  });
  return result;
}

// Decides what to change in production_logs. Pure: easy to test.
//   tab:   { key: values } from readMachineTabRows_
//   known: keys the tab held at the last sync (null on the first sync)
//   logs:  [{ row, key, log }] for this machine
function planMachineSheetSync_(tab, known, logs) {
  const byKey = {};
  logs.forEach(function(entry) { (byKey[entry.key] = byKey[entry.key] || []).push(entry); });
  const plan = { updates: [], removals: [] };
  if (!known) return plan;
  known.forEach(function(key) {
    if (!tab[key] && byKey[key]) byKey[key].forEach(function(entry) { plan.removals.push(entry); });
  });
  Object.keys(tab).forEach(function(key) {
    const entries = byKey[key];
    if (!entries || entries.length !== 1) return;
    const entry = entries[0], values = tab[key], changed = [];
    MACHINE_SYNC_NUMBER_FIELDS.forEach(function(field) {
      if (Math.abs(numberValue(entry.log[field]) - values[field]) > 0.001) changed.push(field);
    });
    MACHINE_SYNC_MINUTE_FIELDS.forEach(function(field) {
      if (minuteNumber(entry.log[field]) !== values[field]) changed.push(field);
    });
    if (values.productName && normalizeLookup(entry.log.productName) !== normalizeLookup(values.productName)) changed.push("productName");
    if (!changed.length) return;
    const log = Object.assign({}, entry.log);
    changed.forEach(function(field) { log[field] = values[field]; });
    log.workMinutes = minuteNumber(MACHINE_SYNC_MINUTE_FIELDS.reduce(function(sum, field) { return sum + minuteNumber(log[field]); }, 0) +
      minuteNumber(log.newModelMinutes));
    if (numberValue(log.minutesPerSlot) > 0) log.timeSlots = roundNumber(log.workMinutes / numberValue(log.minutesPerSlot));
    plan.updates.push({ row: entry.row, log: log, changed: changed });
  });
  return plan;
}

function syncMachineSheetToLogs_(sheet, machine) {
  const layout = getOeeLayout(sheet);
  const tab = readMachineTabRows_(sheet, layout, machine);
  const known = readMachineSyncKeys_(sheet.getName());
  const result = { sheet: sheet.getName(), updated: 0, removed: 0, initialized: !known };
  if (known) {
    const logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
    const values = logSheet.getLastRow() > 1 ? logSheet.getDataRange().getValues() : [];
    const headers = values.length ? values[0].map(String) : LOG_HEADERS;
    const machineName = normalizeSheetName(machine.name);
    const logs = [];
    for (let index = 1; index < values.length; index += 1) {
      const log = rowToObject(headers, values[index]);
      if (String(log.machineId || "") !== String(machine.id) && normalizeSheetName(log.machineName) !== machineName) continue;
      const key = buildDuplicateOeeLogKey(Object.assign({}, log, { machineName: machine.name, step: layout.hasStep ? log.step : "-" }));
      logs.push({ row: index + 1, key: key, log: log });
    }
    const plan = planMachineSheetSync_(tab, known, logs);
    const now = new Date().toISOString();
    plan.updates.forEach(function(update) {
      update.log.updatedAt = now;
      writeSerializedLogRow(logSheet, update.row, update.log);
      try { appendSubmitHistory(update.log, "แก้จากแท็บเครื่อง / Edited in machine tab", { sheetName: sheet.getName(), row: "" }); } catch (error) {}
      result.updated++;
    });
    if (plan.removals.length) {
      const removedSheet = ensureSheet(MACHINE_SYNC_REMOVED_SHEET, ["removedAt", "reason"].concat(LOG_HEADERS));
      const archive = plan.removals.map(function(entry) {
        return [now, "ลบในแท็บเครื่อง / Removed in machine tab: " + sheet.getName()].concat(LOG_HEADERS.map(function(header) {
          return serializeTypedValue(header, entry.log[header], LOG_NUMBER_HEADERS);
        }));
      });
      removedSheet.getRange(removedSheet.getLastRow() + 1, 1, archive.length, archive[0].length).setValues(archive);
      plan.removals.map(function(entry) { return entry.row; }).sort(function(a, b) { return b - a; }).forEach(function(row) {
        logSheet.deleteRow(row);
      });
      plan.removals.forEach(function(entry) {
        try { appendSubmitHistory(entry.log, "ลบจากแท็บเครื่อง / Removed in machine tab", { sheetName: sheet.getName(), row: "" }); } catch (error) {}
      });
      result.removed = plan.removals.length;
    }
  }
  writeMachineSyncKeys_(sheet.getName(), Object.keys(tab));
  try { result.timeRecords = syncTimeRecordSpeeds_(tab, machine, layout); } catch (error) { console.error("Time record speed sync failed: " + error); }
  if (result.updated || result.removed || result.timeRecords) console.log(JSON.stringify(result));
  return result;
}

// Speed / cavity edited in a machine tab: the 2-hour time records (separate file) keep their own copy of
// machineSpeed, cavityQty and speedTargetQty, which the 2-hour monitor and the shift report read. Bring every
// matching row (same date, shift, machine, Part No. and step) in line with the tab. Returns cells rows changed.
function planTimeRecordSpeedSync_(tab, headers, rows, machineName, hasStep) {
  const col = function(name) { return headers.indexOf(name); };
  const c = { date: col("productionDate"), shift: col("shift"), machine: col("machineName"), part: col("partNo"), step: col("step"),
    speed: col("machineSpeed"), cavity: col("cavityQty"), code: col("activityCode"), minutes: col("minutes"), target: col("speedTargetQty") };
  if (c.date < 0 || c.machine < 0 || c.part < 0 || c.speed < 0) return [];
  const machineKey = normalizeSheetName(machineName);
  const changes = [];
  rows.forEach(function(row, index) {
    if (normalizeSheetName(row[c.machine]) !== machineKey) return;
    const key = buildDuplicateOeeLogKey({ date: formatRecordDate(row[c.date]), shift: row[c.shift], machineName: machineName,
      partNo: row[c.part], step: hasStep && c.step >= 0 ? row[c.step] : "-" });
    const values = tab[key];
    if (!values || !(values.machineSpeed > 0)) return;
    const speed = values.machineSpeed, cavity = values.cavityQty > 0 ? values.cavityQty : (Number(row[c.cavity]) || 1);
    const next = {};
    if (Math.abs((Number(row[c.speed]) || 0) - speed) > 0.0001) next.machineSpeed = speed;
    if (c.cavity >= 0 && values.cavityQty > 0 && (Number(row[c.cavity]) || 0) !== cavity) next.cavityQty = cavity;
    if (c.target >= 0 && String(row[c.code]) === "A") {
      const target = Math.round(speed * (Number(row[c.minutes]) || 0) * cavity);
      if ((Number(row[c.target]) || 0) !== target) next.speedTargetQty = target;
    }
    if (Object.keys(next).length) changes.push({ row: index + 2, values: next });
  });
  return changes;
}

function syncTimeRecordSpeeds_(tab, machine, layout) {
  if (!Object.keys(tab).length || !timeSheetBook_(false)) return 0;
  let changed = 0;
  [SHIFT_BLOCK_SHEET, TIME_INTERVAL_SHEET].forEach(function(name) {
    const sheet = timeSheetSheet_(name);
    if (!sheet || sheet.getLastRow() < 2) return;
    const width = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues();
    planTimeRecordSpeedSync_(tab, headers, rows, machine.name, layout.hasStep).forEach(function(change) {
      Object.keys(change.values).forEach(function(field) {
        sheet.getRange(change.row, headers.indexOf(field) + 1).setValue(change.values[field]);
      });
      changed++;
    });
  });
  return changed;
}

// Run once from the editor after editing machine tabs while the sync triggers were off: syncs every machine tab
// to production_logs and the time records now.
function syncAllMachineSheetsNow() {
  const book = getWorkbook(), machines = getMachineMap(), results = [];
  book.getSheets().forEach(function(sheet) {
    if (!machines[normalizeSheetName(sheet.getName())]) return;
    const result = syncMachineSheetSafely_(sheet);
    if (result && (result.updated || result.removed || result.timeRecords)) results.push(result);
  });
  Logger.log(JSON.stringify(results));
  return results;
}

// Keys each machine tab held at its last sync: one row per tab, keys as JSON split over cells.
function machineSyncSheet_() {
  const book = getWorkbook();
  let sheet = book.getSheetByName(MACHINE_SYNC_SHEET);
  if (!sheet) { sheet = book.insertSheet(MACHINE_SYNC_SHEET); sheet.hideSheet(); }
  return sheet;
}

function readMachineSyncKeys_(sheetName) {
  const sheet = machineSyncSheet_();
  if (sheet.getLastRow() < 1) return null;
  const rows = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(1, sheet.getLastColumn())).getValues();
  for (let index = 0; index < rows.length; index += 1) {
    if (String(rows[index][0]) !== sheetName) continue;
    return JSON.parse(rows[index].slice(1).join("") || "[]");
  }
  return null;
}

function writeMachineSyncKeys_(sheetName, keys) {
  const sheet = machineSyncSheet_();
  const json = JSON.stringify(keys);
  const cells = [sheetName];
  for (let pos = 0; pos < json.length; pos += MACHINE_SYNC_CHUNK) cells.push(json.slice(pos, pos + MACHINE_SYNC_CHUNK));
  const last = sheet.getLastRow();
  let row = last + 1;
  if (last >= 1) {
    const names = sheet.getRange(1, 1, last, 1).getValues();
    for (let index = 0; index < names.length; index += 1) if (String(names[index][0]) === sheetName) { row = index + 1; break; }
  }
  const width = Math.max(cells.length, sheet.getLastColumn());
  while (cells.length < width) cells.push("");
  if (width > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  sheet.getRange(row, 1, 1, width).setNumberFormat("@").setValues([cells]);
}

// A job the submit just wrote into a tab: remember it, so deleting that row later removes its log.
function rememberMachineTabKey_(sheet, log) {
  try {
    const known = readMachineSyncKeys_(sheet.getName());
    if (!known) return;
    const layout = getOeeLayout(sheet);
    const key = buildDuplicateOeeLogKey(Object.assign({}, log, { machineName: sheet.getName(), step: layout.hasStep ? log.step : "-" }));
    if (known.indexOf(key) >= 0) return;
    known.push(key);
    writeMachineSyncKeys_(sheet.getName(), known);
  } catch (error) {
    console.error("Could not remember machine tab key: " + error);
  }
}


// Latest speed, cavity, product name and step this machine used for each Part No.,
// read from its machine tab, so the time sheet can fill them when a Part No. is picked.
function getMachinePartSpecs_(params) {
  const machineName = String(params.machineName || "").trim();
  const machineId = String(params.machineId || "").trim();
  if (!machineName && !machineId) throw new Error("Machine is required");
  const sheet = findOeeMachineSheet(getWorkbook(), machineName, machineId);
  if (!sheet || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return [];
  const layout = getOeeLayout(sheet);
  const width = Math.max(layout.date, layout.productName, layout.partNo, layout.hasStep ? layout.step : 0, layout.toolingNo || 0, layout.theoreticalImpulse, layout.cavityQty);
  const rows = sheet.getRange(OEE_FIRST_DATA_ROW, 1, sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, width).getValues();
  return buildMachinePartSpecs_(rows, layout, getToolingRegistryByPart_());
}

// Latest speed/cavity per Part No. plus every Step + Tooling No. pair this machine has run,
// so the time-sheet form can offer only values that exist in the history.
function buildMachinePartSpecs_(rows, layout, registry) {
  const byPart = {};
  rows.forEach(function(row) {
    const partNo = String(row[layout.partNo - 1] || "").trim();
    const speed = numberValue(row[layout.theoreticalImpulse - 1]);
    if (!partNo || !(speed > 0)) return;
    const date = formatLegacyDate(row[layout.date - 1]);
    const key = partNo.toLowerCase();
    const step = layout.hasStep ? String(row[layout.step - 1] || "-").trim() || "-" : "-";
    const toolingNo = layout.toolingNo ? String(row[layout.toolingNo - 1] || "").trim() : "";
    const cavityQty = numberValue(row[layout.cavityQty - 1]);
    const typedName = String(row[layout.productName - 1] || "").trim();
    // A Part No. typed as the product name is not a name (it would be offered again as one).
    const productName = productNameMissing_(typedName, partNo) ? "" : typedName;
    let part = byPart[key];
    if (!part) part = byPart[key] = { partNo: partNo, productName: productName, step: step, toolingNo: toolingNo, machineSpeed: speed, cavityQty: cavityQty, lastDate: date, combos: {} };
    else if (!date || !part.lastDate || date >= part.lastDate) Object.assign(part, { partNo: partNo, productName: productName || part.productName, step: step, toolingNo: toolingNo, machineSpeed: speed, cavityQty: cavityQty, lastDate: date || part.lastDate });
    const comboKey = step.toLowerCase() + "|" + toolingNo.toLowerCase();
    const combo = part.combos[comboKey];
    if (!combo) part.combos[comboKey] = { step: step, toolingNo: toolingNo, machineSpeed: speed, cavityQty: cavityQty, lastDate: date, count: 1 };
    else {
      combo.count += 1;
      if (!date || !combo.lastDate || date >= combo.lastDate) Object.assign(combo, { machineSpeed: speed, cavityQty: cavityQty, lastDate: date || combo.lastDate });
    }
  });
  return Object.keys(byPart).map(function(key) {
    const part = byPart[key];
    part.combos = Object.keys(part.combos).map(function(k) { return part.combos[k]; })
      .sort(function(a, b) { return String(b.lastDate).localeCompare(String(a.lastDate)) || b.count - a.count; });
    part.registeredTooling = (registry && registry[toolingPartKey_(part.partNo)]) || [];
    return part;
  });
}

function toolingPartKey_(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Molds registered per part in the tooling maintenance list (Spec. = Part No.).
// Tooling register rows (Tooling No., Part Name, Part No.) from "tooling_maintenance_periods", or the built-in copy.
function toolingRegistryRows_() {
  let rows = [];
  try {
    const sheet = getWorkbook().getSheetByName("tooling_maintenance_periods");
    if (sheet && sheet.getLastRow() > 1) rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getDisplayValues().map(function(r) { return { toolingNo: r[0], partName: r[1], partNo: r[2] }; });
  } catch (error) { rows = []; }
  if (!rows.length) rows = toolingMaintenanceRows20261016_();
  return rows;
}

// GET ?action=toolingRegistry: one entry per Tooling No., for the mold repair form's list.
function getToolingRegistryList_() {
  const seen = {};
  return toolingRegistryRows_().map(function(r) {
    return { toolingNo: String(r.toolingNo || "").trim(), partNo: String(r.partNo || "").trim(), partName: String(r.partName || "").trim() };
  }).filter(function(r) {
    const key = r.toolingNo.toLowerCase();
    if (!key || seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function getToolingRegistryByPart_() {
  const registry = {};
  const rows = toolingRegistryRows_();
  rows.forEach(function(r) {
    const toolingNo = String(r.toolingNo || "").trim();
    if (!toolingNo) return;
    // One mold can make several parts, written "A&B" or "A/B": it is offered for each of them.
    const keys = [toolingPartKey_(r.partNo)];
    String(r.partNo || "").split(/[&\/,\n]+/).map(toolingPartKey_).forEach(function(k) { if (k.length >= 6 && keys.indexOf(k) < 0) keys.push(k); });
    keys.filter(Boolean).forEach(function(key) {
      const list = registry[key] || (registry[key] = []);
      if (list.indexOf(toolingNo) < 0) list.push(toolingNo);
    });
  });
  return registry;
}
