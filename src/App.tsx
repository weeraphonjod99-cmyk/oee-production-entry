import {RetainedMenu} from './components/RetainedMenu';
import {CustomerComplaints} from './components/CustomerComplaints';
import {OnlineUsersBadge} from './components/OnlineUsersBadge';
import type {OnlineUsersSummary} from './lib/api';
import {ToolingList} from './components/ToolingList';
import { DefectStatistics } from "./components/DefectStatistics";
import { ProductionSearch } from "./components/ProductionSearch";
import { ReliabilitySummary } from "./components/ReliabilitySummary";
import {CapacitySourceStatus,useCapacityRefreshTick} from './components/CapacitySourceStatus';
import {capacityMachineKey} from './lib/productionReport';
import {currentDashboardWeek, advanceDashboardWeek} from './lib/dashboardWeek';
import {MonthlyProductionReport} from './components/MonthlyProductionReport';
import './monthly-report.css';
import { StampingMachinePhoto } from "./components/StampingMachinePhoto";
import { EquipmentRegistry } from "./components/EquipmentRegistry";
import { ProductionReport } from "./components/ProductionReport";
import {
  BarChart3,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileText,
  Gauge,
  History,
  KeyRound,
  LockKeyhole,
  LogOut,
  MapPin,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Share2,
  TableProperties,
  Trash2,
  Upload,
  UserPlus,
  UserRound,
  Wifi,
  WifiOff,
} from "lucide-react";
import { CSSProperties, FormEvent, memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  appendRemoteLog,
  clearEmployeeMachineStatus,
  createRoleNotification,
  fetchEmployeeMachineStatuses,
  fetchMachines,
  fetchProductDefaults,
  fetchProductionCapacity,
  fetchProductionOrders,
  fetchProductionOrderSummaries,
  fetchRemoteLogs,
  fetchRoleNotifications,
  heartbeatOnlineUser,
  remoteEnabled,
  reorderProductionOrder,
  updateRemoteLog,
  upsertEmployeeMachineStatus,
  upsertProductionOrder,
  type EmployeeMachineStatus,
  type PdWorkbook,
  type ProductDefaults,
  type ProductionCapacityData,
  type ProductionCapacityRecord,
  type ProductionOrderMachineSummary,
  type RoleNotification,
} from "./lib/api";
import {
  canAccessTab,
  changePassword,
  clearSession,
  createUser,
  deleteUser,
  listUsers,
  loadSession,
  signIn,
  updateUser,
  type AppRole,
  type AppSession,
  type AppUserSummary,
} from "./lib/auth";
import {
  type DowntimeKey,
  downtimeFields,
  effectiveDowntimeValue,
  formatNumber,
  formatPercent,
  formatRate,
  groupDowntime,
  summarize,
  totalDowntime,
  totalOutput,
} from "./lib/metrics";
import { appendLocalLog, exportLogsCsv, exportMasterCsv, loadLocalLogs, saveLocalLogs, upsertLocalLog } from "./lib/storage";
import type { EntryDraft, Machine, ProductionLog, ProductMaster, ProductionOrder } from "./types";

type TabId = "complaints" | "spare" | "tooling" | "defects" | "productionSearch" | "employeeEntry" | "entry" | "capacity" | "dashboard" | "reports" | "history" | "master" | "users";

type Filters = {
  machineId: string;
  machineIds?: string[];
  shift: string;
  from: string;
  to: string;
};

type ProductFieldKey = "productName" | "partNo" | "step";
type ProductChoice = ProductMaster & {
  latestDate?: string;
  latestGoodQty?: number;
  source?: "master" | "history";
};
type ProductionOrderForm = {
  rowNumber?: number;
  no: string;
  orderNo: string;
  productName: string;
  partNo: string;
  rmNo: string;
  orderQty: string;
  dueDate: string;
  shift: string;
  status: string;
};
type EmployeeTimerKey = "work" | DowntimeKey;
type EmployeeActiveTimer = {
  key: EmployeeTimerKey;
  startedAt: string;
  originalStartedAt?: string;
};
type PendingEmployeeTimer = {
  key: EmployeeTimerKey;
  label: string;
  pressedDate: string;
  pressedTime: string;
  startedAt: string;
};

type DashboardCapacityContext = {
  exact: Map<string, ProductionCapacityRecord>;
  machinePartStep: Map<string, ProductionCapacityRecord>;
  machinePart: Map<string, ProductionCapacityRecord>;
  percent: number;
};

type DashboardSummary = ReturnType<typeof summarize> & {
  capacityMatchedLogs: number;
  kpi: number;
  oee: number;
  targetQty: number;
};

type OeeSummaryInput = ReturnType<typeof summarize> & Partial<Pick<DashboardSummary, "capacityMatchedLogs" | "kpi" | "oee" | "targetQty">>;

const employeeTimerRequiresReason = (key: EmployeeTimerKey) =>
  key === "emergencyStopMinutes" || key === "plannedStopMinutes";

const hiddenMachineIds = new Set([
  "1-arc-stack",
  "2-arc-stack",
  "3-cut-chamber",
  "4-gv2",
  "5-arc-chute",
  "6-arc-chute",
  "7-arc-chute",
  "8-arc-chute",
]);
const isVisibleMachineId = (machineId: string) => !hiddenMachineIds.has(String(machineId || "").trim());
const isVisibleMachine = (machine: Pick<Machine, "id">) => isVisibleMachineId(machine.id);
const isVisibleProduct = (product: Pick<ProductMaster, "machineId">) => isVisibleMachineId(product.machineId);
const isVisibleLog = (log: Pick<ProductionLog, "machineId">) => isVisibleMachineId(log.machineId);
const isVisibleEmployeeStatus = (status: Pick<EmployeeMachineStatus, "machineId">) => isVisibleMachineId(status.machineId);
const isVisibleOrderSummary = (summary: Pick<ProductionOrderMachineSummary, "machineId">) => isVisibleMachineId(summary.machineId);
const canonicalMachineNameOverrides: Record<string, string> = {
  "sw4-nms": "SW4 NMS/CU BOX",
  c1: "CNC-C1",
  c2: "CNC-C2",
  c3: "CNC-C3",
  c4: "CNC-C4",
  c5: "CNC-C5",
  c6: "CNC-C6",
};
const withCanonicalMachineDisplayName = (machine: Machine): Machine => {
  const canonicalName = canonicalMachineNameOverrides[machine.id];
  if (!canonicalName || machine.name === canonicalName) return machine;
  return { ...machine, name: canonicalName };
};
const requiredVisibleMachines: Machine[] = [
  {
    id: "13-110t",
    name: "13# 110T",
    capacityUnits: 0,
    capacityMinutes: 0,
    hasStep: true,
    rowCount: 0,
  },
];
const mergeRequiredMachines = (items: Machine[]) => {
  const next = [...items];
  const ids = new Set(next.map((machine) => String(machine.id || "").trim()));
  requiredVisibleMachines.forEach((machine) => {
    if (ids.has(machine.id) || !isVisibleMachine(machine)) return;
    const afterIndex = next.findIndex((item) => item.id === "12-200t");
    const beforeIndex = next.findIndex((item) => item.id === "bending-1");
    const insertIndex = afterIndex >= 0 ? afterIndex + 1 : beforeIndex >= 0 ? beforeIndex : next.length;
    next.splice(insertIndex, 0, machine);
    ids.add(machine.id);
  });
  return next;
};
const normalizeMachineList = (items: Machine[]) =>
  mergeRequiredMachines(items.filter(isVisibleMachine).map(withCanonicalMachineDisplayName));
const fallbackMachines: Machine[] = [
  {
    id: "1-ocp-80t",
    name: "1# OCP-80T",
    capacityUnits: 38,
    capacityMinutes: 190,
    hasStep: false,
    rowCount: 0,
  },
];

const getThailandDateTimeParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
    minute: "2-digit",
    month: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Bangkok",
    year: "numeric",
  }).formatToParts(date);
  const valueFor = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value || "00";
  return {
    day: valueFor("day"),
    hour: valueFor("hour"),
    minute: valueFor("minute"),
    month: valueFor("month"),
    second: valueFor("second"),
    year: valueFor("year"),
  };
};

const formatInputDate = (date: Date) => {
  const { year, month, day } = getThailandDateTimeParts(date);
  return `${year}-${month}-${day}`;
};

const getTodayInputValue = () => formatInputDate(new Date());

const formatInputTime = (date: Date) => {
  const { hour, minute, second } = getThailandDateTimeParts(date);
  return [hour, minute, second].join(":");
};

const getCurrentTimeInputValue = () => formatInputTime(new Date());

const parseLocalDateTime = (date: string, time: string) => {
  if (!date || !time) return null;
  const [year, month, day] = date.split("-").map(Number);
  const [hour = 0, minute = 0, second = 0] = time.split(":").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, hour, minute, second);
};

const formatClock = (date: Date) => formatInputTime(date);

const formatElapsedTime = (milliseconds: number) => {
  const totalSeconds = Math.max(Math.floor(milliseconds / 1000), 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours} ชม. ${minutes} นาที ${seconds} วิ`;
  if (minutes > 0) return `${minutes} นาที ${seconds} วิ`;
  return `${seconds} วิ`;
};

const formatDurationMinutes = (minutesValue: number) => {
  const totalSeconds = Math.max(Math.round(Number(minutesValue || 0) * 60), 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours} ชม. ${minutes} นาที ${seconds} วิ`;
  if (minutes > 0) return `${minutes} นาที ${seconds} วิ`;
  return `${seconds} วิ`;
};

const formatThailandDateTime = (date: Date) => `${formatInputDate(date)} ${formatInputTime(date)}`;

const getRecordDate = (log?: Pick<ProductionLog, "recordDate"> | null) => log?.recordDate || "";
const getDraftRecordDate = (log?: Pick<ProductionLog, "recordDate"> | null) => getRecordDate(log) || getTodayInputValue();
const getRecordTime = (log?: Pick<ProductionLog, "recordTime"> | null) => log?.recordTime || "";
const getDraftRecordTime = (log?: Pick<ProductionLog, "recordTime"> | null) => getRecordTime(log) || getCurrentTimeInputValue();

const downtimeExcelCodes = {
  changeoverMinutes: "B",
  inspectionMinutes: "C",
  equipmentRepairMinutes: "D",
  moldRepairMinutes: "E",
  materialChangeMinutes: "F",
  emergencyStopMinutes: "G",
  meetingMinutes: "H",
  plannedStopMinutes: "X",
  newModelMinutes: "N",
} as const;
const productionWorkExcelCode = "A";
const employeeMachineActivityLabels: Record<string, string> = {
  work: "A กำลังผลิตอยู่",
  changeoverMinutes: "B กำลังเปลี่ยนรุ่น",
  inspectionMinutes: "C กำลังตรวจงานอยู่",
  equipmentRepairMinutes: "D กำลังซ่อมเครื่อง",
  moldRepairMinutes: "E กำลังซ่อมแม่พิมพ์",
  materialChangeMinutes: "F กำลังเปลี่ยนวัตถุดิบ",
  emergencyStopMinutes: "G หยุดไม่ทราบสาเหตุ",
  meetingMinutes: "H ประชุม/5S/เปลี่ยนกะ",
  plannedStopMinutes: "X หยุดตามแผน",
  newModelMinutes: "N ทดลองงานใหม่ / New model",
};
const getEmployeeMachineActivityLabel = (status?: Pick<EmployeeMachineStatus, "activeTimerKey" | "activeTimerLabel" | "workStartedAt">) => {
  if (!status) return "";
  if (status.activeTimerKey) return employeeMachineActivityLabels[status.activeTimerKey] || status.activeTimerLabel || "กำลังกรอก";
  if (status.workStartedAt) return "A เริ่มงานแล้ว";
  return "ร่างรอบันทึก";
};

const defaultMachine = fallbackMachines[0];
const defaultProduct: ProductMaster = {
  id: "default-product",
  machineId: defaultMachine.id,
  machineName: defaultMachine.name,
  partNo: "",
  productName: "",
  sampleGoodQty: 0,
  sampleNgQty: 0,
  sampleTestQty: 0,
  step: "-",
};
const SHIFT_DAY = "day";
const SHIFT_NIGHT = "night";
const orderedShiftOptions = [SHIFT_DAY, SHIFT_NIGHT];
const brandLogoSrc = `${import.meta.env.BASE_URL}jr-logo.png`;
const productionShareUrl = "https://weeraphonjod99-cmyk.github.io/oee-production-entry/";
const factoryGeofenceEnabled = (import.meta.env.VITE_FACTORY_GEOFENCE_ENABLED ?? "false").toLowerCase() === "true";
const parseGeofenceNumber = (value: unknown) => {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
};
const factoryGeofenceLat = parseGeofenceNumber(import.meta.env.VITE_FACTORY_LAT);
const factoryGeofenceLng = parseGeofenceNumber(import.meta.env.VITE_FACTORY_LNG);
const factoryGeofenceRadiusM = parseGeofenceNumber(import.meta.env.VITE_FACTORY_RADIUS_M) ?? 100;
const factoryGeofenceConfigured = factoryGeofenceLat !== null && factoryGeofenceLng !== null;
const defaultMinutesPerSlot = 5;
const maxShiftWorkMinutes = 590;
const realtimeRemoteRefreshMs = 10000;
const employeeLiveStatusPublishMs = 30000;
const employeeStatusHeartbeatMs = 60000;
const roleNotificationsRefreshMs = 15000;
const remoteLogsRefreshMs = 120000;
const postSaveRemoteRefreshMs = 1800;
const postSaveRemoteLogsLimit = 600;
const postSaveOrderRefreshMs = 2200;
const remoteMachinesRefreshMs = 60000;
const productionOrderRefreshMs = 30000;
const PRODUCTION_ORDER_SHEET_ENABLED = true;
const PRODUCTION_ORDER_WRITEBACK_ENABLED = false;
const EMPLOYEE_DRAFT_KEY = "oee-production-employee-draft-v1";
const EMPLOYEE_SELECTED_MACHINE_KEY = "oee-production-selected-machine-v1";
const EMPLOYEE_MACHINE_STATUS_CACHE_KEY = "oee-production-employee-machine-status-cache-v1";
const MACHINE_ORDER_SUMMARY_CACHE_KEY = "oee-production-machine-order-summary-cache-v1";
const ONLINE_CLIENT_ID_KEY = "oee-production-online-client-id-v1";
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const calculateDistanceMeters = (fromLat: number, fromLng: number, toLat: number, toLng: number) => {
  const earthRadiusM = 6371000;
  const deltaLat = toRadians(toLat - fromLat);
  const deltaLng = toRadians(toLng - fromLng);
  const lat1 = toRadians(fromLat);
  const lat2 = toRadians(toLat);
  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) * Math.sin(deltaLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusM * c;
};
const getEmployeeDraftStorageKey = (machineId: string) => `${EMPLOYEE_DRAFT_KEY}::${machineId || "unknown"}`;
const getOnlineClientId = () => {
  const existing = window.localStorage.getItem(ONLINE_CLIENT_ID_KEY);
  if (existing) return existing;
  const generated =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `client-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.localStorage.setItem(ONLINE_CLIENT_ID_KEY, generated);
  return generated;
};
const shiftBreakSchedules = {
  [SHIFT_DAY]: [
    { label: "08:00-08:10", start: "08:00", end: "08:10", minutes: 10 },
    { label: "10:00-10:10", start: "10:00", end: "10:10", minutes: 10 },
    { label: "12:00-13:00", start: "12:00", end: "13:00", minutes: 60 },
    { label: "15:00-15:10", start: "15:00", end: "15:10", minutes: 10 },
    { label: "17:00-17:30", start: "17:00", end: "17:30", minutes: 30 },
    { label: "19:50-20:00", start: "19:50", end: "20:00", minutes: 10 },
  ],
  [SHIFT_NIGHT]: [
    { label: "20:00-20:10", start: "20:00", end: "20:10", minutes: 10 },
    { label: "22:00-22:10", start: "22:00", end: "22:10", minutes: 10 },
    { label: "00:00-01:00", start: "00:00", end: "01:00", minutes: 60 },
    { label: "03:00-03:10", start: "03:00", end: "03:10", minutes: 10 },
    { label: "05:00-05:30", start: "05:00", end: "05:30", minutes: 30 },
    { label: "07:50-08:00", start: "07:50", end: "08:00", minutes: 10 },
  ],
} as const;

const getShiftBreakItems = (shift: string) =>
  normalizeShiftCode(shift) === SHIFT_NIGHT ? shiftBreakSchedules[SHIFT_NIGHT] : shiftBreakSchedules[SHIFT_DAY];
const getShiftBreakMinutes = (shift: string) => getShiftBreakItems(shift).reduce((sum, item) => sum + item.minutes, 0);
const getShiftBreakLabel = (shift: string) =>
  `${getShiftBreakItems(shift)
    .map((item) => item.label)
    .join(", ")} รวม ${getShiftBreakMinutes(shift)} นาที`;

const toPositiveNumber = (value: string) => Math.max(Number(value) || 0, 0);
const numberInputValue = (value: number | undefined) => (Number(value || 0) > 0 ? String(value) : "");
const roundNumber = (value: number) => Number(value.toFixed(2));
const roundMinuteValue = (value: number) => Math.max(Math.round(Number(value) || 0), 0);
const getExcelCodeTone = (code: string) => {
  if (code === "A") return "code-a";
  if (code === "C") return "code-c";
  if (code === "E") return "code-e";
  if (code === "N") return "code-n";
  return "code-default";
};
const getEmployeeTimerExcelCode = (key?: string) => {
  if (!key) return "";
  if (key === "work") return productionWorkExcelCode;
  return downtimeExcelCodes[key as DowntimeKey] || "";
};
const getEmployeeTimerToneClass = (key?: string) => {
  const code = getEmployeeTimerExcelCode(key).toLowerCase();
  return code ? `timer-tone-${code}` : "";
};

const employeeTimerRolePermissions: Partial<Record<AppRole, EmployeeTimerKey[]>> = {
  qc: ["inspectionMinutes", "moldRepairMinutes"],
  tooling_repair: ["inspectionMinutes"],
  technician: ["work"],
  planning: [],
};

const employeeRoleLabel = (role: AppRole) => {
  if (role === "admin") return "Admin";
  if (role === "production") return "Production";
  if (role === "qc") return "QC";
  if (role === "tooling_repair") return "Tooling repair";
  if (role === "technician") return "Technician";
  if (role === "planning") return "Planing";
  return role;
};

const isReadOnlyRole = (role?: AppRole) => role === "planning";
const canSubmitProductionForRole = (role?: AppRole) => role === "admin" || role === "production";
const canManageProductionOrdersForRole = (role?: AppRole) => role === "admin" || role === "planning";

const canPressEmployeeTimerForRole = (role: AppRole | undefined, key: EmployeeTimerKey) => {
  if (key === "newModelMinutes") return role === "admin" || role === "tooling_repair";
  if (!role || role === "admin" || role === "production") return true;
  return (employeeTimerRolePermissions[role] ?? []).includes(key);
};
const clampRatio = (value: number) => Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 1);
const clampWorkMinutes = (value: number) => Math.min(roundMinuteValue(value), maxShiftWorkMinutes);

const slotsFromMinutes = (workMinutes: number, minutesPerSlot: number) =>
  minutesPerSlot > 0 ? Math.round(clampWorkMinutes(workMinutes) / minutesPerSlot) : 0;

const clampTimeSlots = (slots: number, minutesPerSlot: number) =>
  minutesPerSlot > 0 ? Math.min(roundNumber(Math.max(Number(slots) || 0, 0)), slotsFromMinutes(maxShiftWorkMinutes, minutesPerSlot)) : 0;

const removeAutomaticBreakMinutes = <T extends { meetingMinutes: number; shift: string }>(draft: T): T => ({
  ...draft,
  meetingMinutes:
    Number(draft.meetingMinutes || 0) === getShiftBreakMinutes(draft.shift) ? 0 : Number(draft.meetingMinutes || 0),
});

function createEmptyDraft(machine: Machine, product: ProductMaster): EntryDraft {
  const minutesPerSlot = defaultMinutesPerSlot;
  const workMinutes = clampWorkMinutes(machine.capacityMinutes);
  const currentShift = getCurrentProductionShift();
  return {
    date: currentShift.date,
    recordDate: getTodayInputValue(),
    recordTime: getCurrentTimeInputValue(),
    shift: currentShift.shift,
    shiftStartAt: shiftStartAt(currentShift.date, currentShift.shift),
    shiftEndAt: shiftEndAt(currentShift.date, currentShift.shift),
    machineId: machine.id,
    productName: product.productName,
    partNo: product.partNo,
    step: product.step,
    materialOfProduction: "",
    machineSpeed: 0,
    cavityQty: 0,
    workMinutes,
    timeSlots: slotsFromMinutes(workMinutes, minutesPerSlot),
    minutesPerSlot,
    changeoverMinutes: 0,
    inspectionMinutes: 0,
    equipmentRepairMinutes: 0,
    moldRepairMinutes: 0,
    materialChangeMinutes: 0,
    emergencyStopMinutes: 0,
    meetingMinutes: 0,
    plannedStopMinutes: 0,
    newModelMinutes: 0,
    goodQty: 0,
    ngQty: 0,
    testQty: 0,
    note: "",
  };
}

const shiftLabel = (shift: string) => {
  const normalized = normalizeShiftCode(shift);
  if (normalized === SHIFT_DAY) return "กะเช้า / Day";
  if (normalized === SHIFT_NIGHT) return "กะดึก / Night";
  return shift;
};

const makeLogId = () => `log-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const normalizeText = (value: unknown) => String(value ?? "").trim().toLowerCase();
const normalizeShiftCode = (value: unknown) => {
  const text = normalizeText(value);
  if (["白", "day", "a", "d", "็ฝ", "เนยเธ"].includes(text)) return SHIFT_DAY;
  if (["夜", "night", "b", "n", "ๅค", "เน…เธ\u009c"].includes(text)) return SHIFT_NIGHT;
  return text;
};

const addDaysToInputDate = (date: string, days: number) => {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  const value = new Date(year, month - 1, day);
  value.setDate(value.getDate() + days);
  return [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, "0"),
    String(value.getDate()).padStart(2, "0"),
  ].join("-");
};

const getCurrentProductionShift = (now = new Date()) => {
  const today = formatInputDate(now);
  const hour = Number(getThailandDateTimeParts(now).hour);
  if (hour < 8) {
    return { date: addDaysToInputDate(today, -1), shift: SHIFT_NIGHT };
  }
  if (hour >= 20) {
    return { date: today, shift: SHIFT_NIGHT };
  }
  return { date: today, shift: SHIFT_DAY };
};

const getShiftSchedule = (productionDate: string, shift: string) => {
  const date = productionDate || getTodayInputValue();
  const normalized = normalizeShiftCode(shift);
  if (normalized === SHIFT_NIGHT) {
    const endDate = addDaysToInputDate(date, 1);
    return {
      endDate,
      endTime: "08:00",
      label: "กะดึก",
      rangeLabel: `${date} 20:00 - ${endDate} 08:00`,
      startDate: date,
      startTime: "20:00",
    };
  }
  return {
    endDate: date,
    endTime: "20:00",
    label: "กะเช้า",
    rangeLabel: `${date} 08:00 - ${date} 20:00`,
    startDate: date,
    startTime: "08:00",
  };
};

const shiftWindowLabel = (productionDate: string, shift: string) => getShiftSchedule(productionDate, shift).rangeLabel;

const shiftStartAt = (productionDate: string, shift: string) => {
  const schedule = getShiftSchedule(productionDate, shift);
  return `${schedule.startDate}T${schedule.startTime}:00`;
};

const shiftEndAt = (productionDate: string, shift: string) => {
  const schedule = getShiftSchedule(productionDate, shift);
  return `${schedule.endDate}T${schedule.endTime}:00`;
};

const getBreakDateForShift = (productionDate: string, shift: string, time: string) => {
  const normalized = normalizeShiftCode(shift);
  const hour = Number(time.split(":")[0] || 0);
  if (normalized === SHIFT_NIGHT && hour < 20) return addDaysToInputDate(productionDate, 1);
  return productionDate;
};

const getShiftBreakWindows = (productionDate: string, shift: string) =>
  getShiftBreakItems(shift)
    .map((item) => {
      const startDate = getBreakDateForShift(productionDate, shift, item.start);
      let endDate = getBreakDateForShift(productionDate, shift, item.end);
      const startHour = Number(item.start.split(":")[0] || 0);
      const endHour = Number(item.end.split(":")[0] || 0);
      if (endHour < startHour) endDate = addDaysToInputDate(startDate, 1);
      const startAt = parseLocalDateTime(startDate, item.start);
      const endAt = parseLocalDateTime(endDate, item.end);
      return startAt && endAt ? { ...item, endAt, startAt } : null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

const overlapMinutes = (startA: Date, endA: Date, startB: Date, endB: Date) => {
  const start = Math.max(startA.getTime(), startB.getTime());
  const end = Math.min(endA.getTime(), endB.getTime());
  return Math.max(roundNumber((end - start) / 60000), 0);
};

const parseStoredDateTime = (value?: string) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const employeeStatusHeartbeatMaxAgeMs = 16 * 60 * 60 * 1000;
const employeeStatusesEmptyReadGrace = 12;
const employeeStoredDraftResumeMaxAgeMs = 3 * 60 * 1000;

const formatSharedStatusTime = (value?: string) => {
  const date = parseStoredDateTime(value);
  return date ? formatClock(date) : "-";
};

const getRemoteLogsSignature = (logs: ProductionLog[]) =>
  logs.map((log) => `${log.id}:${log.updatedAt || log.createdAt || ""}`).join("|");

const getMachinesSignature = (items: Machine[]) =>
  items
    .map((machine) =>
      [
        machine.id,
        machine.name,
        machine.capacityUnits || 0,
        machine.capacityMinutes || 0,
        machine.hasStep ? 1 : 0,
        machine.rowCount || 0,
      ].join(":"),
    )
    .join("|");

const isFreshEmployeeMachineStatus = (status: EmployeeMachineStatus) => {
  if (status.status !== "active") return false;
  if (!status.activeTimerKey && !status.workStartedAt) return false;
  const lastSeenAt = parseStoredDateTime(
    status.updatedAt || status.entryUpdatedAt || status.buttonDetailsUpdatedAt || status.activeTimerBaseAt || status.activeTimerStartedAt || status.workStartedAt,
  );
  if (!lastSeenAt || Date.now() - lastSeenAt.getTime() > employeeStatusHeartbeatMaxAgeMs) return false;
  const expiresAt = parseStoredDateTime(status.expiresAt);
  return !expiresAt || expiresAt.getTime() >= Date.now();
};

const getEmployeeMachineStatusTimeMs = (status: EmployeeMachineStatus) =>
  parseStoredDateTime(
    status.updatedAt || status.entryUpdatedAt || status.buttonDetailsUpdatedAt || status.activeTimerBaseAt || status.activeTimerStartedAt || status.workStartedAt,
  )?.getTime() || 0;

const isEmployeeMachineStatusAfterClear = (status: EmployeeMachineStatus, clearedAtByMachine: Record<string, string>) => {
  const clearedAt = parseStoredDateTime(clearedAtByMachine[status.machineId]);
  if (!clearedAt) return true;
  return getEmployeeMachineStatusTimeMs(status) > clearedAt.getTime();
};

const mergeEmployeeMachineStatuses = (
  previous: EmployeeMachineStatus[],
  incoming: EmployeeMachineStatus[],
  clearedAtByMachine: Record<string, string>,
) => {
  const mergedByMachine = new Map<string, EmployeeMachineStatus>();
  const now = Date.now();

  for (const status of previous) {
    if (!isVisibleEmployeeStatus(status) || !isFreshEmployeeMachineStatus(status) || !isEmployeeMachineStatusAfterClear(status, clearedAtByMachine)) continue;
    mergedByMachine.set(status.machineId, status);
  }

  for (const status of incoming) {
    if (!isVisibleEmployeeStatus(status) || !isFreshEmployeeMachineStatus(status) || !isEmployeeMachineStatusAfterClear(status, clearedAtByMachine)) continue;
    const previousStatus = mergedByMachine.get(status.machineId);
    if (!previousStatus) {
      mergedByMachine.set(status.machineId, status);
      continue;
    }

    const previousTime = getEmployeeMachineStatusTimeMs(previousStatus);
    const incomingTime = getEmployeeMachineStatusTimeMs(status);
    if (incomingTime >= previousTime || now - previousTime > employeeStatusHeartbeatMs * 2) {
      mergedByMachine.set(status.machineId, status);
    }
  }

  return Array.from(mergedByMachine.values())
    .filter(isFreshEmployeeMachineStatus)
    .sort((a, b) => a.machineId.localeCompare(b.machineId));
};

const getEmployeeStatusesSignature = (statuses: EmployeeMachineStatus[]) =>
  statuses
    .filter(isFreshEmployeeMachineStatus)
    .sort((a, b) => a.machineId.localeCompare(b.machineId))
    .map((status) =>
      [
        status.machineId,
        status.activeTimerKey || "",
        status.activeTimerLabel || "",
        status.userName || "",
        status.productName || "",
        status.partNo || "",
        status.step || "",
        status.materialOfProduction || "",
        status.goodQty || 0,
        status.ngQty || 0,
        status.testQty || 0,
        status.workMinutes || 0,
        status.timeSlots || 0,
        status.minutesPerSlot || 0,
        status.machineSpeed || 0,
        status.cavityQty || 0,
        status.downtimeMinutes || 0,
        status.normalMinutes || 0,
        status.changeoverMinutes || 0,
        status.inspectionMinutes || 0,
        status.equipmentRepairMinutes || 0,
        status.moldRepairMinutes || 0,
        status.materialChangeMinutes || 0,
        status.emergencyStopMinutes || 0,
        status.meetingMinutes || 0,
        status.plannedStopMinutes || 0,
        status.newModelMinutes || 0,
        status.activeTimerStartedAt || "",
        status.activeTimerBaseAt || "",
        status.activeTimerBaseMinutes || 0,
        status.buttonDetails || "",
        status.buttonDetailsUpdatedAt || "",
        status.note || "",
        status.entryUpdatedAt || "",
      ].join(":"),
    )
    .join("|");

const loadCachedList = <T,>(key: string): T[] => {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveCachedList = <T,>(key: string, items: T[]) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Best-effort cache only. The live system must continue even if storage is blocked.
  }
};

const loadCachedEmployeeMachineStatuses = () =>
  loadCachedList<EmployeeMachineStatus>(EMPLOYEE_MACHINE_STATUS_CACHE_KEY)
    .filter(isVisibleEmployeeStatus)
    .filter(isFreshEmployeeMachineStatus);

const saveCachedEmployeeMachineStatuses = (statuses: EmployeeMachineStatus[]) =>
  saveCachedList(EMPLOYEE_MACHINE_STATUS_CACHE_KEY, statuses.filter(isVisibleEmployeeStatus).filter(isFreshEmployeeMachineStatus));

const loadCachedMachineOrderSummaries = () =>
  PRODUCTION_ORDER_SHEET_ENABLED
    ? loadCachedList<ProductionOrderMachineSummary>(MACHINE_ORDER_SUMMARY_CACHE_KEY).filter(isVisibleOrderSummary)
    : [];

const saveCachedMachineOrderSummaries = (summaries: ProductionOrderMachineSummary[]) => {
  if (!PRODUCTION_ORDER_SHEET_ENABLED) return;
  saveCachedList(MACHINE_ORDER_SUMMARY_CACHE_KEY, summaries.filter(isVisibleOrderSummary));
};

const getEmployeeStatusPublishSignature = (status: EmployeeMachineStatus) =>
  [
    status.machineId,
    status.activeTimerKey || "",
    status.activeTimerLabel || "",
    status.userName || "",
    status.date || "",
    status.shift || "",
    status.productName || "",
    status.partNo || "",
    status.step || "",
    status.materialOfProduction || "",
    status.goodQty || 0,
    status.ngQty || 0,
    status.testQty || 0,
    status.timeSlots || 0,
    status.minutesPerSlot || 0,
    status.machineSpeed || 0,
    status.cavityQty || 0,
    status.changeoverMinutes || 0,
    status.inspectionMinutes || 0,
    status.equipmentRepairMinutes || 0,
    status.moldRepairMinutes || 0,
    status.materialChangeMinutes || 0,
    status.emergencyStopMinutes || 0,
    status.meetingMinutes || 0,
    status.plannedStopMinutes || 0,
    status.newModelMinutes || 0,
    status.activeTimerStartedAt || "",
    status.workStartedAt || "",
    status.entryStartedAt || "",
    status.buttonDetails || "",
    status.note || "",
  ].join(":");

const getSharedStatusLiveMinutes = (status: EmployeeMachineStatus | undefined, now = new Date()) => {
  if (!status?.activeTimerKey) return null;
  const baseMinutes = Number(status.activeTimerBaseMinutes || 0);
  const baseAt = status.activeTimerBaseAt || status.updatedAt || status.entryUpdatedAt || "";
  if (!baseAt) return baseMinutes;
  const liveMinutes = getElapsedShiftWorkMinutes(status.date || getTodayInputValue(), status.shift, now, baseAt);
  return roundMinuteValue(baseMinutes + liveMinutes);
};

const getElapsedShiftWorkMinutes = (productionDate: string, shift: string, now = new Date(), workStartedAt?: string) => {
  const schedule = getShiftSchedule(productionDate, shift);
  const shiftStart = parseLocalDateTime(schedule.startDate, schedule.startTime);
  const shiftEnd = parseLocalDateTime(schedule.endDate, schedule.endTime);
  if (!shiftStart || !shiftEnd) return 0;

  const actualStart = parseStoredDateTime(workStartedAt);
  if (!actualStart) return 0;
  const workStart = actualStart
    ? new Date(Math.min(Math.max(actualStart.getTime(), shiftStart.getTime()), shiftEnd.getTime()))
    : shiftStart;
  const cappedNow = new Date(Math.min(Math.max(now.getTime(), shiftStart.getTime()), shiftEnd.getTime()));
  const elapsed = Math.max(roundNumber((cappedNow.getTime() - workStart.getTime()) / 60000), 0);
  const breakElapsed = getShiftBreakWindows(schedule.startDate, shift).reduce(
    (sum, item) => sum + overlapMinutes(workStart, cappedNow, item.startAt, item.endAt),
    0,
  );
  return clampWorkMinutes(elapsed - breakElapsed);
};

const applyEmployeeTimerElapsed = (targetDraft: EntryDraft, timer: EmployeeActiveTimer | null, now = new Date()) => {
  if (!timer) return targetDraft;
  const minutesPerSlot = targetDraft.minutesPerSlot || defaultMinutesPerSlot;
  if (timer.key === "work") {
    const elapsed = getElapsedShiftWorkMinutes(targetDraft.date || getTodayInputValue(), targetDraft.shift, now, timer.startedAt);
    if (elapsed <= 0) return targetDraft;
    const workMinutes = clampWorkMinutes(Number(targetDraft.workMinutes || 0) + elapsed);
    return {
      ...targetDraft,
      timeSlots: slotsFromMinutes(workMinutes, minutesPerSlot),
      workMinutes,
    };
  }

  const elapsed = getElapsedShiftWorkMinutes(targetDraft.date || getTodayInputValue(), targetDraft.shift, now, timer.startedAt);
  if (elapsed <= 0) return targetDraft;
  const nextMinutes = Number(targetDraft[timer.key] || 0) + elapsed;
  return {
    ...targetDraft,
    [timer.key]: roundMinuteValue(nextMinutes),
  };
};

const applyShiftClockRuntime = (targetDraft: EntryDraft, now = new Date(), workStartedAt?: string) => {
  const minutesPerSlot = targetDraft.minutesPerSlot || defaultMinutesPerSlot;
  const workMinutes = getElapsedShiftWorkMinutes(targetDraft.date || getTodayInputValue(), targetDraft.shift, now, workStartedAt);
  return removeAutomaticBreakMinutes({
    ...targetDraft,
    minutesPerSlot,
    shiftStartAt: shiftStartAt(targetDraft.date || getTodayInputValue(), targetDraft.shift),
    shiftEndAt: shiftEndAt(targetDraft.date || getTodayInputValue(), targetDraft.shift),
    timeSlots: slotsFromMinutes(workMinutes, minutesPerSlot),
    workMinutes,
  });
};

type ReportRow = {
  good: number;
  ng: number;
  test: number;
  downtime: number;
  normalMinutes: number;
  total: number;
  count: number;
  label: string;
  detail: string;
};

type DowntimeStatRow = {
  count: number;
  key: string;
  label: string;
  minutes: number;
  percent: number;
  shortLabel: string;
};

type XlsxModule = {
  read: (data: ArrayBuffer, options: { type: "array" }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: {
    sheet_to_json: (sheet: unknown, options: { defval: string; header: 1; raw: false }) => unknown[][];
  };
};

const XLSX_MODULE_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";

const emptyReportRow = (label: string, detail = ""): ReportRow => ({
  good: 0,
  ng: 0,
  test: 0,
  downtime: 0,
  normalMinutes: 0,
  total: 0,
  count: 0,
  label,
  detail,
});

function aggregateReportRows(logs: ProductionLog[], keyFor: (log: ProductionLog) => string, detailFor: (log: ProductionLog) => string) {
  const map = new Map<string, ReportRow>();
  logs.forEach((log) => {
    const key = keyFor(log);
    const current = map.get(key) ?? emptyReportRow(key, detailFor(log));
    current.good += Number(log.goodQty || 0);
    current.ng += Number(log.ngQty || 0);
    current.test += Number(log.testQty || 0);
    current.downtime += totalDowntime(log);
    current.normalMinutes += Number(log.normalMinutes || 0);
    current.total += Number(log.goodQty || 0) + Number(log.ngQty || 0) + Number(log.testQty || 0);
    current.count += 1;
    map.set(key, current);
  });
  return [...map.values()].sort((a, b) => b.total - a.total || b.downtime - a.downtime || a.label.localeCompare(b.label));
}

function getDowntimeStats(logs: ProductionLog[]): DowntimeStatRow[] {
  const totalMinutes = logs.reduce((sum, log) => sum + totalDowntime(log), 0);
  return downtimeFields
    .map((field) => {
      const minutes = logs.reduce((sum, log) => sum + effectiveDowntimeValue(log, field.key), 0);
      const count = logs.reduce((sum, log) => sum + (effectiveDowntimeValue(log, field.key) > 0 ? 1 : 0), 0);
      return {
        ...field,
        count,
        minutes,
        percent: totalMinutes > 0 ? minutes / totalMinutes : 0,
      };
    })
    .sort((a, b) => b.minutes - a.minutes || b.count - a.count || a.label.localeCompare(b.label));
}

function getDowntimeActionText(key: string) {
  switch (key) {
    case "changeoverMinutes":
      return "เตรียม jig, material และเอกสารล่วงหน้า ลดเวลาตั้งเครื่องก่อนเปลี่ยนรุ่น / Prepare jigs, materials, and documents in advance to reduce setup time during changeovers.";
    case "inspectionMinutes":
      return "แจ้ง QC ก่อนเริ่มล็อต แยกจุดตรวจรอหน้างาน และกำหนดตัวอย่างมาตรฐาน";
    case "equipmentRepairMinutes":
      return "ตรวจ PM รายวัน เช็คอะไหล่หลัก และบันทึกอาการซ้ำเพื่อแก้ที่ต้นเหตุ";
    case "moldRepairMinutes":
      return "ตรวจสภาพแม่พิมพ์ก่อนขึ้นงาน ทำ PM แม่พิมพ์ และเตรียมอะไหล่ที่เสียบ่อย";
    case "materialChangeMinutes":
      return "จัดวัตถุดิบตามลำดับออเดอร์ ยืนยัน lot และเตรียมพื้นที่ก่อนเริ่มผลิต";
    case "emergencyStopMinutes":
      return "ระบุสาเหตุทุกครั้ง แยกปัญหาคน/เครื่อง/วัตถุดิบ แล้วปิด action ภายในกะ";
    case "meetingMinutes":
      return "ล็อกเวลาประชุม/5S ให้ชัด และไม่ให้ชนกับช่วงเร่งผลิต";
    case "plannedStopMinutes":
      return "วางแผนหยุดให้ตรงช่วงพักหรือช่วงไม่มีออเดอร์ เพื่อลดผลกระทบต่อ output";
    case "newModelMinutes":
      return "เตรียม check sheet ทดลองงาน และสรุปเงื่อนไขมาตรฐานหลังจบทดลอง";
    default:
      return "ตรวจสอบสาเหตุซ้ำ กำหนดผู้รับผิดชอบ และติดตามผลในกะถัดไป";
  }
}

const normalizeCell = (value: unknown) => String(value ?? "").trim();

const trimMatrix = (matrix: unknown[][]) =>
  matrix
    .map((row) => row.map(normalizeCell))
    .filter((row) => row.some(Boolean));

const detectHeaderRow = (rows: string[][]) => {
  const keywords = ["part", "part no", "part name", "product", "step", "target", "m/c", "machine", "pcs"];
  let bestIndex = 0;
  let bestScore = -1;
  rows.slice(0, 12).forEach((row, index) => {
    const joined = row.join(" ").toLowerCase();
    const score = keywords.reduce((sum, keyword) => sum + (joined.includes(keyword) ? 1 : 0), 0) + row.filter(Boolean).length / 20;
    if (score > bestScore) {
      bestIndex = index;
      bestScore = score;
    }
  });
  return bestIndex;
};

const matrixToPdWorksheet = (name: string, matrix: unknown[][]): PdWorkbook["sheets"][number] => {
  const rows = trimMatrix(matrix);
  if (!rows.length) {
    return { columnCount: 0, headers: [], name, rowCount: 0, rows: [], truncated: false };
  }
  const headerIndex = detectHeaderRow(rows);
  const headerRow = rows[headerIndex] ?? [];
  const columnCount = Math.max(...rows.map((row) => row.length), headerRow.length);
  const headers = Array.from({ length: columnCount }, (_, index) => headerRow[index] || `Column ${index + 1}`);
  const dataRows = rows
    .slice(headerIndex + 1)
    .map((row) => Array.from({ length: columnCount }, (_, index) => row[index] || ""))
    .filter((row) => row.some(Boolean));

  return {
    columnCount,
    headers,
    name,
    rowCount: dataRows.length,
    rows: dataRows.slice(0, 500),
    truncated: dataRows.length > 500,
  };
};

const parseCsvText = (text: string) => {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '"' && quoted && next === '"') {
      field += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field);
  rows.push(row);
  return rows;
};

async function readPdUploadFile(file: File): Promise<PdWorkbook> {
  const lowerName = file.name.toLowerCase();
  let sheets: PdWorkbook["sheets"];
  if (lowerName.endsWith(".csv") || lowerName.endsWith(".txt")) {
    const text = await file.text();
    sheets = [matrixToPdWorksheet("Sheet 1", parseCsvText(text))];
  } else {
    const XLSX = (await import(/* @vite-ignore */ XLSX_MODULE_URL)) as XlsxModule;
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    sheets = workbook.SheetNames.map((sheetName) =>
      matrixToPdWorksheet(
        sheetName,
        XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "", header: 1, raw: false }),
      ),
    );
  }
  return {
    fetchedAt: new Date().toISOString(),
    id: `upload-${file.name}-${file.lastModified}-${Date.now()}`,
    label: "นำเข้า",
    name: file.name,
    ok: true,
    sheets,
    url: "",
  };
}

const parseNumericCell = (value: unknown) => {
  const cleaned = String(value ?? "").replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : 0;
};

const headerIndex = (headers: string[], patterns: RegExp[]) =>
  headers.findIndex((header) => patterns.some((pattern) => pattern.test(header.toLowerCase())));

function summarizePdCapacity(sources: PdWorkbook[]) {
  const partSet = new Set<string>();
  const machineSet = new Set<string>();
  const topTargets: Array<{ label: string; target: number }> = [];
  let targetTotal = 0;
  let targetCount = 0;

  sources.forEach((source) => {
    source.sheets.forEach((sheet) => {
      const partIndex = headerIndex(sheet.headers, [/part\s*no/, /part no/, /พาร์ท/, /ชิ้นงาน/]);
      const partNameIndex = headerIndex(sheet.headers, [/part\s*name/, /product/, /รุ่น/, /ชื่อ/]);
      const machineIndex = headerIndex(sheet.headers, [/m\/c/, /machine/, /เครื่อง/]);
      const targetIndex = headerIndex(sheet.headers, [/target/, /เป้า/]);

      sheet.rows.forEach((row) => {
        const partNo = partIndex >= 0 ? row[partIndex] : "";
        const partName = partNameIndex >= 0 ? row[partNameIndex] : "";
        const machine = machineIndex >= 0 ? row[machineIndex] : "";
        const target = targetIndex >= 0 ? parseNumericCell(row[targetIndex]) : 0;

        if (partNo) partSet.add(partNo);
        if (machine) machineSet.add(machine);
        if (target > 0) {
          targetTotal += target;
          targetCount += 1;
          topTargets.push({ label: `${partName || partNo || source.name}${machine ? ` / ${machine}` : ""}`, target });
        }
      });
    });
  });

  return {
    machineCount: machineSet.size,
    partCount: partSet.size,
    targetAverage: targetCount > 0 ? Math.round(targetTotal / targetCount) : 0,
    targetCount,
    targetTotal,
    topTargets: topTargets.sort((a, b) => b.target - a.target).slice(0, 5),
  };
}

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const reportRangeLabel = (filters: Filters) => {
  if (filters.from && filters.to) return `${filters.from} ถึง ${filters.to}`;
  if (filters.from) return `ตั้งแต่ ${filters.from}`;
  if (filters.to) return `ถึง ${filters.to}`;
  return "ทั้งหมด";
};

const getFilterMachineIds = (filters: Filters) => {
  const ids = Array.isArray(filters.machineIds) ? filters.machineIds : [];
  const values = ids.length > 0 ? ids : filters.machineId ? [filters.machineId] : [];
  return Array.from(new Set(values.map((value) => String(value || "").trim()).filter(Boolean)));
};

const getFilterMachineLabel = (filters: Filters, machineItems: Machine[]) => {
  const machineIds = getFilterMachineIds(filters);
  if (machineIds.length === 0) return "ทุกเครื่อง";
  const names = machineIds.map((id) => machineItems.find((machine) => machine.id === id)?.name ?? id);
  if (names.length === 1) return names[0];
  const visibleNames = names.slice(0, 3).join(", ");
  return `${names.length} เครื่อง: ${visibleNames}${names.length > 3 ? ` +${names.length - 3}` : ""}`;
};

const reportMachineLabel = (filters: Filters, machineItems: Machine[]) => getFilterMachineLabel(filters, machineItems);

const reportShiftLabel = (filters: Filters) => (filters.shift ? shiftLabel(filters.shift) : "ทุกกะ");

const shiftRuleLabel = (shift: string) =>
  normalizeShiftCode(shift) === SHIFT_NIGHT ? "20:00 - 08:00 ของวันถัดไป" : "08:00 - 20:00 ของวันที่ผลิต";

const filterLogsByFilters = (logs: ProductionLog[], filters: Filters, includeDateRange = true) => {
  const selectedMachineIds = getFilterMachineIds(filters);
  const wantedShift = filters.shift ? normalizeShiftCode(filters.shift) : "";
  return logs.filter((log) => {
    if (selectedMachineIds.length > 0 && !selectedMachineIds.includes(log.machineId)) return false;
    if (wantedShift && normalizeShiftCode(log.shift) !== wantedShift) return false;
    if (includeDateRange && filters.from && log.date < filters.from) return false;
    if (includeDateRange && filters.to && log.date > filters.to) return false;
    return true;
  });
};

const getFilterAvailableDateRange = (logs: ProductionLog[]) => {
  if (logs.length === 0) return null;
  const dates = Array.from(new Set(logs.map((log) => log.date).filter(Boolean))).sort();
  return {
    count: logs.length,
    firstDate: dates[0],
    lastDate: dates[dates.length - 1],
  };
};

const getFilterEmptyMessage = (visibleLogs: ProductionLog[], filters: Filters, scopeLogs: ProductionLog[]) => {
  if (visibleLogs.length > 0 || (!filters.from && !filters.to)) return "";
  const range = getFilterAvailableDateRange(scopeLogs);
  if (!range) return "ไม่พบข้อมูลของเครื่องหรือกะที่เลือกในระบบ";
  return `ไม่พบข้อมูลในช่วงวันที่ที่เลือก มีข้อมูลของเครื่อง/กะนี้ตั้งแต่ ${range.firstDate} ถึง ${range.lastDate} รวม ${formatNumber(range.count)} รายการ`;
};

const getDashboardFilterDateLabel = (filters: Filters, logs: ProductionLog[]) => {
  if (filters.from && filters.to) return filters.from === filters.to ? filters.from : `${filters.from} - ${filters.to}`;
  if (filters.from) return `ตั้งแต่ ${filters.from}`;
  if (filters.to) return `ถึง ${filters.to}`;
  const range = getFilterAvailableDateRange(logs);
  if (range) return range.firstDate === range.lastDate ? range.firstDate : `${range.firstDate} - ${range.lastDate}`;
  return "ทุกวันที่ / All dates";
};

const tableRowsHtml = (rows: ReportRow[]) =>
  rows.length
    ? rows
        .map(
          (row, index) => `
            <tr>
              <td>${index + 1}</td>
              <td><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.detail)}</small></td>
              <td class="number">${formatNumber(row.good)}</td>
              <td class="number">${formatNumber(row.ng)}</td>
              <td class="number">${formatNumber(row.test)}</td>
              <td class="number">${formatNumber(row.total)}</td>
              <td class="number">${formatNumber(row.downtime)}</td>
              <td class="number">${formatNumber(row.normalMinutes)}</td>
              <td class="number">${formatNumber(row.count)}</td>
            </tr>`,
        )
        .join("")
    : `<tr><td colspan="9" class="empty">ไม่มีข้อมูลตามตัวกรองนี้</td></tr>`;

const downtimeStatsRowsHtml = (rows: DowntimeStatRow[]) =>
  rows.filter((row) => row.minutes > 0 || row.count > 0).length
    ? rows
        .filter((row) => row.minutes > 0 || row.count > 0)
        .map(
          (row, index) => `
            <tr>
              <td>${index + 1}</td>
              <td><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.shortLabel)}</small></td>
              <td class="number">${formatNumber(row.minutes)} นาที</td>
              <td class="number">${formatNumber(row.count)} ครั้ง</td>
              <td class="number">${formatPercent(row.percent)}</td>
            </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="empty">ไม่มีข้อมูลตามตัวกรองนี้</td></tr>`;

const detailRowsHtml = (logs: ProductionLog[]) =>
  logs.length
    ? logs
        .slice(0, 80)
        .map(
          (log, index) => `
            <tr>
              <td>${index + 1}</td>
              <td>${escapeHtml(getRecordDate(log))}</td>
              <td>${escapeHtml(getRecordTime(log))}</td>
              <td>${escapeHtml(log.date)}</td>
              <td><strong>${escapeHtml(shiftLabel(log.shift))}</strong><small>${escapeHtml(shiftWindowLabel(log.date, log.shift))}</small></td>
              <td>${escapeHtml(log.machineName)}</td>
              <td><strong>${escapeHtml(log.productName)}</strong><small>${escapeHtml(log.partNo)} | Step ${escapeHtml(log.step || "-")}</small></td>
              <td class="number">${formatNumber(Number(log.goodQty || 0))}</td>
              <td class="number">${formatNumber(Number(log.ngQty || 0))}</td>
              <td class="number">${formatNumber(Number(log.testQty || 0))}</td>
              <td class="number">${formatNumber(totalDowntime(log))}</td>
            </tr>`,
        )
        .join("")
    : `<tr><td colspan="11" class="empty">ไม่มีข้อมูลตามตัวกรองนี้</td></tr>`;

function openProductionPdfReport(logs: ProductionLog[], filters: Filters, machineItems: Machine[]) {
  const reportWindow = window.open("", "_blank", "width=1100,height=820");
  if (!reportWindow) return false;

  const summary = summarize(logs);
  const oee = summary.availability * summary.quality;
  const downtimeRows = groupDowntime(logs);
  const downtimeStats = getDowntimeStats(logs);
  const shiftRows = aggregateReportRows(
    logs,
    (log) => shiftLabel(log.shift),
    (log) => shiftRuleLabel(log.shift),
  );
  const machineRows = aggregateReportRows(logs, (log) => log.machineName, () => "");
  const partRows = aggregateReportRows(
    logs,
    (log) => `${log.productName} / ${log.partNo}`,
    (log) => `Step ${log.step || "-"} | ${log.machineName} | ${shiftWindowLabel(log.date, log.shift)}`,
  );
  const generatedAt = new Date().toLocaleString("th-TH");
  const html = `<!doctype html>
    <html lang="th">
      <head>
        <meta charset="utf-8" />
        <title>OEE Production Summary</title>
        <style>
          @page { margin: 12mm; size: A4 landscape; }
          * { box-sizing: border-box; }
          body { color: #172033; font-family: "Segoe UI", "Noto Sans Thai", Arial, sans-serif; margin: 0; }
          header { border-bottom: 3px solid #177245; display: flex; justify-content: space-between; gap: 24px; padding-bottom: 12px; }
          h1 { font-size: 24px; margin: 0 0 6px; }
          h2 { font-size: 16px; margin: 20px 0 8px; }
          p { margin: 0; }
          .muted { color: #667085; font-size: 12px; font-weight: 700; }
          .meta { display: grid; gap: 4px; min-width: 270px; text-align: right; }
          .kpis { display: grid; gap: 8px; grid-template-columns: repeat(4, 1fr); margin: 16px 0; }
          .kpi { border: 1px solid #d7dfd8; border-top: 4px solid #177245; padding: 10px; }
          .kpi.red { border-top-color: #dc2626; }
          .kpi.amber { border-top-color: #d97706; }
          .kpi.blue { border-top-color: #2563eb; }
          .kpi span { color: #53627b; display: block; font-size: 11px; font-weight: 800; text-transform: uppercase; }
          .kpi strong { display: block; font-size: 20px; margin-top: 4px; }
          table { border-collapse: collapse; font-size: 11px; margin-bottom: 14px; table-layout: fixed; width: 100%; }
          th, td { border: 1px solid #cfd8cf; padding: 6px 7px; vertical-align: top; }
          th { background: #17372f; color: #ffffff; text-align: left; }
          td small { color: #667085; display: block; font-size: 10px; margin-top: 2px; }
          .number { text-align: right; white-space: nowrap; }
          .empty { color: #667085; font-weight: 700; text-align: center; }
          .downtime-grid { display: grid; gap: 8px; grid-template-columns: repeat(4, 1fr); }
          .downtime-item { border: 1px solid #d7dfd8; padding: 8px; }
          .downtime-item b { display: block; font-size: 15px; }
          footer { border-top: 1px solid #d7dfd8; color: #667085; font-size: 10px; margin-top: 16px; padding-top: 8px; }
        </style>
      </head>
      <body>
        <header>
          <div>
            <p class="muted">OEE PRODUCTION ENTRY</p>
            <h1>รายงานสรุปการกรอกยอดผลิต / Production Summary Report</h1>
            <p>ช่วงวันที่ผลิต: ${escapeHtml(reportRangeLabel(filters))} | เครื่อง: ${escapeHtml(reportMachineLabel(filters, machineItems))} | กะ: ${escapeHtml(reportShiftLabel(filters))}</p>
            <p>กะเช้า 08:00-20:00 ของวันที่ผลิต | กะดึก 20:00-08:00 ของวันถัดไป</p>
          </div>
          <div class="meta">
            <strong>JR Production</strong>
            <span>สร้างรายงาน: ${escapeHtml(generatedAt)}</span>
            <span>จำนวนรายการ: ${formatNumber(logs.length)}</span>
          </div>
        </header>

        <section class="kpis">
          <div class="kpi"><span>จำนวนงานดี / Good quantity</span><strong>${formatNumber(summary.good)}</strong></div>
          <div class="kpi red"><span>จำนวนงานเสีย / NG quantity</span><strong>${formatNumber(summary.ng)}</strong></div>
          <div class="kpi amber"><span>จำนวนงานทดลอง / Test quantity</span><strong>${formatNumber(summary.test)}</strong></div>
          <div class="kpi blue"><span>จำนวนรวม / Total quantity</span><strong>${formatNumber(summary.total)}</strong></div>
          <div class="kpi red"><span>เวลาหยุด / Downtime</span><strong>${formatNumber(summary.downtime)} นาที</strong></div>
          <div class="kpi"><span>คุณภาพ / Quality</span><strong>${formatPercent(summary.quality)}</strong></div>
          <div class="kpi"><span>ประสิทธิผลเครื่องจักร / OEE</span><strong>${formatPercent(oee)}</strong></div>
          <div class="kpi amber"><span>ความพร้อมเดินเครื่อง / Availability</span><strong>${formatPercent(summary.availability)}</strong></div>
        </section>

        <h2>สรุปตามกะและช่วงเวลาทำงาน / Summary by Shift and Time</h2>
        <table>
          <thead><tr><th>ลำดับ / No.</th><th>กะ / ช่วงเวลา / Shift / Time window</th><th>งานดี / Good</th><th>งานเสีย / NG</th><th>งานทดลอง / Test</th><th>รวม / Total</th><th>หยุด (นาที) / Downtime (min)</th><th>ผลิต (นาที) / Normal (min)</th><th>รายการ / Records</th></tr></thead>
          <tbody>${tableRowsHtml(shiftRows)}</tbody>
        </table>

        <h2>สรุปตามเครื่องจักร / Summary by Machine</h2>
        <table>
          <thead><tr><th>ลำดับ / No.</th><th>เครื่องจักร / Machine</th><th>งานดี / Good</th><th>งานเสีย / NG</th><th>งานทดลอง / Test</th><th>รวม / Total</th><th>หยุด (นาที) / Downtime (min)</th><th>ผลิต (นาที) / Normal (min)</th><th>รายการ / Records</th></tr></thead>
          <tbody>${tableRowsHtml(machineRows)}</tbody>
        </table>

        <h2>สรุปตามรุ่น / Part No. / Summary by Part</h2>
        <table>
          <thead><tr><th>ลำดับ / No.</th><th>ชิ้นงาน / รหัสชิ้นงาน / Product / Part No.</th><th>งานดี / Good</th><th>งานเสีย / NG</th><th>งานทดลอง / Test</th><th>รวม / Total</th><th>หยุด (นาที) / Downtime (min)</th><th>ผลิต (นาที) / Normal (min)</th><th>รายการ / Records</th></tr></thead>
          <tbody>${tableRowsHtml(partRows.slice(0, 40))}</tbody>
        </table>

        <h2>Downtime แยกตามหัวข้อ / Downtime by Cause</h2>
        <div class="downtime-grid">
          ${downtimeRows
            .map((item) => `<div class="downtime-item"><span>${escapeHtml(item.shortLabel)}</span><b>${formatNumber(item.minutes)} นาที</b></div>`)
            .join("")}
        </div>

        <h2>สถิติการหยุดเครื่อง / Downtime Statistics</h2>
        <table>
          <thead><tr><th>ลำดับ / No.</th><th>สาเหตุหยุด / Downtime issue</th><th>เวลาหยุดรวม / Total stop time</th><th>จำนวนครั้ง / Count</th><th>แบ่งปัน / Share</th></tr></thead>
          <tbody>${downtimeStatsRowsHtml(downtimeStats)}</tbody>
        </table>
        <h2>รายละเอียดรายการผลิต / Production Details</h2>
        <table>
          <thead><tr><th>ลำดับ / No.</th><th>วันที่บันทึก / Entry date</th><th>เวลาบันทึก / Entry time</th><th>วันที่ผลิต / Production date</th><th>เวลากะ / Shift time</th><th>เครื่องจักร / Machine</th><th>ชิ้นงาน / รหัสชิ้นงาน / Product / Part No.</th><th>งานดี / Good</th><th>งานเสีย / NG</th><th>งานทดลอง / Test</th><th>เวลาหยุด / Downtime</th></tr></thead>
          <tbody>${detailRowsHtml(logs)}</tbody>
        </table>
        <footer>เอกสารนี้สร้างจากข้อมูลที่ถูกกรองในระบบ JRTL Production Management System (JRTL-PMS)</footer>
        <script>
          window.addEventListener("load", () => {
            window.focus();
            setTimeout(() => window.print(), 300);
          });
        </script>
      </body>
    </html>`;

  reportWindow.document.open();
  reportWindow.document.write(html);
  reportWindow.document.close();
  return true;
}

function uniqueProductValues(items: Array<Pick<ProductMaster, ProductFieldKey>>, key: ProductFieldKey) {
  return Array.from(new Set(items.map((item) => item[key]).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 100);
}

function uniqueLogs(logs: ProductionLog[]) {
  const map = new Map<string, ProductionLog>();
  for (const log of logs) {
    if (!map.has(log.id)) map.set(log.id, log);
  }
  const distinct = [...map.values()];
  const mirrorKey = (log: ProductionLog) => [
    log.date,
    normalizeShiftCode(log.shift),
    log.machineId || log.machineName,
    log.productName,
    log.partNo,
    log.step || "-",
  ].map((value) => String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ")).join("|");
  const amounts = (log: ProductionLog) => [log.goodQty, log.ngQty, log.testQty, log.normalMinutes]
    .map((value) => Number(value) || 0);
  const isLegacyMirror = (log: ProductionLog) => log.source === "excel-seed" || log.id.startsWith("legacy-");
  const primaryByJob = new Map<string, number[]>();
  for (const log of distinct) {
    if (isLegacyMirror(log)) continue;
    const key = mirrorKey(log);
    const totals = primaryByJob.get(key) || [0, 0, 0, 0];
    amounts(log).forEach((value, index) => { totals[index] += value; });
    primaryByJob.set(key, totals);
  }
  return distinct.filter((log) => {
    if (!isLegacyMirror(log)) return true;
    const primary = primaryByJob.get(mirrorKey(log));
    return !primary || !amounts(log).every((value, index) => Math.abs(value - primary[index]) < 0.01);
  }).sort((a, b) => `${b.date}-${b.createdAt}`.localeCompare(`${a.date}-${a.createdAt}`));
}

function withCanonicalMachineName<T extends { machineId?: string; machineName?: string }>(
  item: T,
  machineNameById: Map<string, string>,
): T {
  const canonicalName = item.machineId ? machineNameById.get(item.machineId) : "";
  if (!canonicalName || item.machineName === canonicalName) return item;
  return { ...item, machineName: canonicalName };
}

const sameProductKey = (left: Pick<ProductionLog | ProductMaster, "machineId" | "productName" | "partNo" | "step">) =>
  [left.machineId, left.productName, left.partNo, left.step || "-"].map(normalizeText).join("::");

const productChoiceKey = (item: Pick<ProductionLog | ProductMaster, "machineId" | "productName" | "partNo" | "step">) =>
  sameProductKey(item);

const duplicateEntryLookupKey = (item: Pick<ProductionLog | EntryDraft, "date" | "shift" | "machineId" | "partNo" | "step">) =>
  [
    item.date,
    normalizeShiftCode(item.shift),
    item.machineId,
    normalizeText(item.partNo),
    normalizeText(item.step || "-"),
  ].join("::");

function buildProductChoices(machineId: string, masterProducts: ProductMaster[], logs: ProductionLog[]) {
  const choices = new Map<string, ProductChoice>();
  masterProducts.forEach((product) => {
    choices.set(productChoiceKey(product), { ...product, source: "master" });
  });

  logs
    .filter((log) => log.machineId === machineId && log.productName && log.partNo)
    .sort((a, b) => `${b.date}-${b.updatedAt || b.createdAt}`.localeCompare(`${a.date}-${a.updatedAt || a.createdAt}`))
    .forEach((log) => {
      const key = productChoiceKey(log);
      const existing = choices.get(key);
      if (existing?.source === "history") return;
      const historyChoice: ProductChoice = {
        id: existing?.id || `history-${key}`,
        machineId: log.machineId,
        machineName: log.machineName,
        productName: log.productName,
        partNo: log.partNo,
        step: log.step || "-",
        sampleGoodQty: Number(log.goodQty || existing?.sampleGoodQty || 0),
        sampleNgQty: Number(log.ngQty || existing?.sampleNgQty || 0),
        sampleTestQty: Number(log.testQty || existing?.sampleTestQty || 0),
        latestDate: log.date,
        latestGoodQty: Number(log.goodQty || 0),
        source: existing ? "master" : "history",
      };
      choices.set(key, existing ? { ...existing, latestDate: log.date, latestGoodQty: Number(log.goodQty || 0) } : historyChoice);
    });

  return [...choices.values()].sort((a, b) => {
    const sourceOrder = Number(b.source === "history") - Number(a.source === "history");
    if (sourceOrder !== 0) return sourceOrder;
    const latestOrder = String(b.latestDate || "").localeCompare(String(a.latestDate || ""));
    if (latestOrder !== 0) return latestOrder;
    return `${a.productName} ${a.partNo} ${a.step}`.localeCompare(`${b.productName} ${b.partNo} ${b.step}`);
  });
}

function productChoiceLabel(product: ProductChoice) {
  const parts = [
    product.productName,
    product.partNo,
    `Step ${product.step || "-"}`,
    product.latestDate ? `ล่าสุด ${product.latestDate}` : "",
    product.latestGoodQty ? `Good ${formatNumber(product.latestGoodQty)}` : "",
  ].filter(Boolean);
  return parts.join(" • ");
}

const findMatchingProduct = (
  items: ProductChoice[],
  key: ProductFieldKey,
  value: string,
  current: EntryDraft,
) => {
  const normalized = normalizeText(value);
  if (!normalized) return null;

  const matches = items.filter((product) => normalizeText(product[key]) === normalized);
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];

  return (
    matches.find((product) => normalizeText(product.partNo) === normalizeText(current.partNo) && normalizeText(product.step) === normalizeText(current.step)) ??
    matches.find((product) => normalizeText(product.productName) === normalizeText(current.productName)) ??
    matches[0]
  );
};

const inferMachineSpeed = (
  product: Pick<ProductMaster, "machineId" | "productName" | "partNo" | "step" | "sampleGoodQty">,
  logs: ProductionLog[],
  machine: Machine,
) => {
  const productKey = sameProductKey(product);
  const matchedLogs = logs
    .filter((log) => sameProductKey(log) === productKey)
    .sort((a, b) => `${b.date}-${b.createdAt}`.localeCompare(`${a.date}-${a.createdAt}`));
  const loggedSpeed = matchedLogs.find((log) => Number(log.machineSpeed || 0) > 0)?.machineSpeed;
  if (loggedSpeed) return roundNumber(loggedSpeed);

  const calculatedSpeed = matchedLogs
    .map((log) => {
      const runMinutes = Number(log.normalMinutes || 0);
      const output = Number(log.goodQty || 0) + Number(log.ngQty || 0) + Number(log.testQty || 0);
      return runMinutes > 0 && output > 0 ? output / runMinutes : 0;
    })
    .find((value) => value > 0);
  if (calculatedSpeed) return roundNumber(calculatedSpeed);

  return machine.capacityMinutes > 0 ? roundNumber(Number(product.sampleGoodQty || 0) / machine.capacityMinutes) : 0;
};

const getLogWorkMinutes = (log: ProductionLog) =>
  Number(log.workMinutes || 0) || Number(log.normalMinutes || 0) + totalDowntime(log);

const getSpeedPcsPerMinute = (log: ProductionLog) => {
  const machineSpeed = Number(log.machineSpeed || 0);
  const cavityQty = Number(log.cavityQty || 1) || 1;
  if (machineSpeed <= 0) return 0;
  return machineSpeed >= 1000 ? machineSpeed / 480 : machineSpeed * cavityQty;
};

const getLogTargetQty = (log: ProductionLog) => roundNumber(getLogWorkMinutes(log) * getSpeedPcsPerMinute(log));

const normalizeCapacityLookupText = (value: unknown) =>
  normalizeText(value)
    .replace(/\s+/g, " ")
    .replace(/[‐‑‒–—]/g, "-");

const capacityKey = (machine: unknown, ...parts: unknown[]) => [capacityMachineKey(String(machine ?? '')), ...parts.map(normalizeCapacityLookupText)].join("::");

function buildDashboardCapacityContext(data: ProductionCapacityData | null, percent: number): DashboardCapacityContext | null {
  if (!data || !data.machines.length) return null;
  const exact = new Map<string, ProductionCapacityRecord>();
  const machinePartStep = new Map<string, ProductionCapacityRecord>();
  const machinePart = new Map<string, ProductionCapacityRecord>();
  const ambiguousParts = new Set<string>();
  const ambiguousSteps = new Set<string>();
  const ambiguousExact = new Set<string>();

  data.machines.forEach((machine) => {
    machine.records.forEach((record) => {
      const machineName = record.machineName || machine.machineName || record.sheetName;
      const step = record.step || "-";
      const recordWithMachine = { ...record, machineName };
      const exactKey = capacityKey(machineName, record.productName, record.partNo, step);
      const partStepKey = capacityKey(machineName, record.partNo, step);
      const partKey = capacityKey(machineName, record.partNo);
      const conflicts = (old: ProductionCapacityRecord | undefined) => old && (old.step !== record.step || old.kpi85PerMinute !== record.kpi85PerMinute);
      if (conflicts(exact.get(exactKey))) ambiguousExact.add(exactKey);
      if (conflicts(machinePartStep.get(partStepKey))) ambiguousSteps.add(partStepKey);
      if (conflicts(machinePart.get(partKey))) ambiguousParts.add(partKey);
      if (!exact.has(exactKey)) exact.set(exactKey, recordWithMachine);
      if (!machinePartStep.has(partStepKey)) machinePartStep.set(partStepKey, recordWithMachine);
      if (!machinePart.has(partKey)) machinePart.set(partKey, recordWithMachine);
    });
  });

  ambiguousExact.forEach(k => exact.delete(k));
  ambiguousSteps.forEach(k => machinePartStep.delete(k));
  ambiguousParts.forEach(k => machinePart.delete(k));
  return {
    exact,
    machinePart,
    machinePartStep,
    percent: clampCapacityPercent(percent),
  };
}

function findCapacityRecordForLog(log: ProductionLog, context: DashboardCapacityContext | null) {
  if (!context) return null;
  const step = log.step || "-";
  return (
    context.exact.get(capacityKey(log.machineName, log.productName, log.partNo, step)) ??
    context.machinePartStep.get(capacityKey(log.machineName, log.partNo, step)) ??
    (step === '-' ? context.machinePart.get(capacityKey(log.machineName, log.partNo)) : undefined) ??
    null
  );
}

function getCapacityTargetQtyForLog(log: ProductionLog, context: DashboardCapacityContext | null) {
  const record = findCapacityRecordForLog(log, context);
  // Unavailable targets propagate to aggregate displays as “—”; never reuse old logged speeds.
  if (!record) return { matched: false, targetQty: Number.NaN };
  const perMinute = capacityKpiPerMinute(record, context?.percent ?? MIN_CAPACITY_PERCENT);
  const workMinutes = getLogWorkMinutes(log);
  return {
    matched: perMinute > 0,
    targetQty: perMinute > 0 ? roundNumber(perMinute * workMinutes) : Number.NaN,
  };
}

function summarizeDashboardOee(logs: ProductionLog[], context: DashboardCapacityContext | null): DashboardSummary {
  const base = summarize(logs);
  const target = logs.reduce(
    (acc, log) => {
      const result = getCapacityTargetQtyForLog(log, context);
      acc.targetQty += result.targetQty;
      if (result.matched) acc.matched += 1;
      return acc;
    },
    { matched: 0, targetQty: 0 },
  );
  const kpi = Number.isFinite(target.targetQty) ? clampRatio(target.targetQty > 0 ? base.total / target.targetQty : 0) : Number.NaN;
  // Match the Google Sheet OEE formula: time utilization x pass rate.
  // Keep capacity target as a separate KPI so it does not pull OEE away from the sheet.
  const oee = clampRatio(base.availability) * clampRatio(base.quality);
  return {
    ...base,
    capacityMatchedLogs: target.matched,
    kpi,
    oee,
    targetQty: target.targetQty,
  };
}

const draftFromLog = (log: ProductionLog): EntryDraft => ({
  recordDate: getDraftRecordDate(log),
  recordTime: getDraftRecordTime(log),
  entryUser: log.entryUser || "",
  submittedAt: log.submittedAt || "",
  buttonDetails: log.buttonDetails || "",
  date: log.date || getTodayInputValue(),
  shift: log.shift,
  shiftStartAt: log.shiftStartAt || shiftStartAt(log.date || getTodayInputValue(), log.shift),
  shiftEndAt: log.shiftEndAt || shiftEndAt(log.date || getTodayInputValue(), log.shift),
  machineId: log.machineId,
  productName: log.productName,
  partNo: log.partNo,
  step: log.step,
  materialOfProduction: log.materialOfProduction || "",
  productionOrderRowNumber: log.productionOrderRowNumber,
  productionOrderNo: log.productionOrderNo || "",
  productionOrderQty: Number(log.productionOrderQty || 0),
  workMinutes: clampWorkMinutes(Number(log.workMinutes || 0) || Number(log.normalMinutes || 0) + totalDowntime(log)),
  timeSlots: clampTimeSlots(Number(log.timeSlots || 0), Number(log.minutesPerSlot || 0) || defaultMinutesPerSlot),
  minutesPerSlot: Number(log.minutesPerSlot || 0) || defaultMinutesPerSlot,
  machineSpeed: Number(log.machineSpeed || 0),
  cavityQty: Number(log.cavityQty || 0),
  changeoverMinutes: Number(log.changeoverMinutes || 0),
  inspectionMinutes: Number(log.inspectionMinutes || 0),
  equipmentRepairMinutes: Number(log.equipmentRepairMinutes || 0),
  moldRepairMinutes: Number(log.moldRepairMinutes || 0),
  materialChangeMinutes: Number(log.materialChangeMinutes || 0),
  emergencyStopMinutes: Number(log.emergencyStopMinutes || 0),
  meetingMinutes: removeAutomaticBreakMinutes({
    meetingMinutes: Number(log.meetingMinutes || 0),
    shift: log.shift,
  }).meetingMinutes,
  plannedStopMinutes: Number(log.plannedStopMinutes || 0),
  newModelMinutes: Number(log.newModelMinutes || 0),
  goodQty: Number(log.goodQty || 0),
  ngQty: Number(log.ngQty || 0),
  testQty: Number(log.testQty || 0),
  note: log.note || "",
});

function RequiredMark() {
  return <span className="required-mark" aria-label="required">*</span>;
}

function StampingPressIcon() {
  return (
    <svg aria-hidden="true" className="stamping-press-icon" viewBox="0 0 64 64">
      <path d="M14 52h36" />
      <path d="M18 52V18h28v34" />
      <path d="M22 18V10h20v8" />
      <path d="M24 30h16" />
      <path d="M28 30v12h8V30" />
      <path d="M21 42h22" />
      <path d="M13 24h10" />
      <path d="M41 24h10" />
      <path d="M46 18l6 6-6 6" />
      <path d="M18 18l-6 6 6 6" />
      <circle cx="32" cy="14" r="2" />
    </svg>
  );
}

type StoredEmployeeDraft = {
  draft: EntryDraft;
  entryEvents?: EmployeeDraftEvent[];
  entryStartedAt?: string;
  entryUpdatedAt?: string;
  emergencySubmitRequestedAt?: string;
  emergencySubmitReason?: string;
  savedAt: string;
  shiftEndAt: string;
  workStartedAt?: string;
  activeTimer?: EmployeeActiveTimer | null;
};

type EmployeeDraftEvent = {
  at: string;
  id: string;
  label: string;
  value?: string;
  key?: EmployeeTimerKey;
  user?: string;
  reason?: string;
  startedAt?: string;
  endedAt?: string;
  durationMinutes?: number;
};

const emptyProductionOrderForm: ProductionOrderForm = {
  no: "",
  orderNo: "",
  productName: "",
  partNo: "",
  rmNo: "",
  orderQty: "",
  dueDate: "",
  shift: "",
  status: "",
};

const productionOrderKey = (order: ProductionOrder) =>
  `${order.rowNumber || ""}:${order.orderNo || ""}:${order.productName || ""}:${order.partNo || ""}`;

const isCompletedProductionOrder = (order: ProductionOrder) => {
  const status = normalizeText(order.status);
  return (
    status.includes("จบ") ||
    status.includes("เสร็จ") ||
    status.includes("ยกเลิก") ||
    status.includes("complete") ||
    status.includes("completed") ||
    status.includes("cancelled") ||
    status.includes("canceled") ||
    status.includes("closed") ||
    status.includes("finished") ||
    status.includes("done")
  );
};

const getProductionOrderSequence = (order: ProductionOrder) => Number(String(order.no || "").replace(/[^\d.-]/g, "")) || 0;

const hasProductionOrderSequence = (order: ProductionOrder) => getProductionOrderSequence(order) > 0;

const compareProductionOrders = (left: ProductionOrder, right: ProductionOrder) => {
  const leftSequence = getProductionOrderSequence(left);
  const rightSequence = getProductionOrderSequence(right);
  if (leftSequence && rightSequence && leftSequence !== rightSequence) return leftSequence - rightSequence;
  if (leftSequence && !rightSequence) return -1;
  if (!leftSequence && rightSequence) return 1;
  return Number(left.rowNumber || 0) - Number(right.rowNumber || 0);
};

const clearProductionOrderSelection = {
  productionOrderRowNumber: undefined,
  productionOrderNo: "",
  productionOrderQty: 0,
};

const orderToForm = (order: ProductionOrder): ProductionOrderForm => ({
  rowNumber: order.rowNumber,
  no: order.no || "",
  orderNo: order.orderNo || "",
  productName: order.productName || "",
  partNo: order.partNo || "",
  rmNo: order.rmNo || "",
  orderQty: order.orderQty ? String(order.orderQty) : "",
  dueDate: order.dueDate || "",
  shift: order.shift || "",
  status: order.status || "",
});

type EmployeeMachineCardView = {
  activityCode: string;
  activityStatus: string;
  isLiveActive: boolean;
  currentShiftRecordCount: number;
  latestLog?: ProductionLog;
  localDraft?: StoredEmployeeDraft;
  logCount: number;
  machine: Machine;
  orderSummary?: ProductionOrderMachineSummary;
  productCount: number;
  sharedStatus?: EmployeeMachineStatus;
  timerToneClass: string;
};

type EmployeeMachineCardProps = {
  card: EmployeeMachineCardView;
  liveNowMs: number;
  machineOrderSummariesError: string;
  machineOrderSummariesLoading: boolean;
  onOpen: (machineId: string) => void;
};

const EmployeeMachineCard = memo(function EmployeeMachineCard({
  card,
  liveNowMs,
  machineOrderSummariesError,
  machineOrderSummariesLoading,
  onOpen,
}: EmployeeMachineCardProps) {
  const { activityCode, activityStatus, isLiveActive, currentShiftRecordCount, latestLog, localDraft, logCount, machine, orderSummary, productCount, sharedStatus, timerToneClass } = card;
  const sharedLiveMinutes = sharedStatus ? getSharedStatusLiveMinutes(sharedStatus, liveNowMs ? new Date(liveNowMs) : new Date()) : null;
  const sharedLiveDowntimeMinutes = sharedStatus
    ? downtimeFields.reduce((sum, field) => {
        const fieldMinutes =
          sharedStatus.activeTimerKey === field.key && sharedLiveMinutes !== null
            ? sharedLiveMinutes
            : Number(sharedStatus[field.key] || 0);
        return sum + fieldMinutes;
      }, 0)
    : 0;
  const buttonDetailLines: string[] = [];
  const statusUpdatedAt = sharedStatus?.entryUpdatedAt || sharedStatus?.updatedAt || sharedStatus?.activeTimerBaseAt || sharedStatus?.workStartedAt || "";
  const liveStatusTitle = activityStatus || "กำลังกรอกอยู่";
  const hiddenLocalDraft = localDraft as StoredEmployeeDraft;
  return (
    <button className={`machine-icon-card ${isLiveActive ? timerToneClass : ""} ${currentShiftRecordCount > 0 ? "machine-has-shift-record" : ""}`} onClick={() => onOpen(machine.id)} type="button">
      <span className="machine-card-header">
        <span className="machine-icon-symbol">
          <StampingPressIcon />
        </span>
        <strong className="machine-card-name">{machine.name}</strong>
        {currentShiftRecordCount > 0 && <span className="machine-shift-light" title={`บันทึกแล้วในกะนี้ ${currentShiftRecordCount} รายการ`} aria-label={`บันทึกแล้วในกะนี้ ${currentShiftRecordCount} รายการ`} />}
      </span>
      {isLiveActive && (
        <span className={`machine-activity-badge ${timerToneClass}`}>
          {activityCode && <b>{activityCode}</b>}
          <span>{liveStatusTitle.replace(/^[A-Z]\s*/, "")}</span>
        </span>
      )}
      <StampingMachinePhoto name={machine.name} />
      {!isLiveActive && <span className="machine-live-idle">ไม่มีการกรอกสด / No Live Entry</span>}
      <span className="machine-card-main">
        <small>
          {formatNumber(productCount)} รุ่น / {formatNumber(logCount)}  รายการ / Items
        </small>
      </span>
      <span className={`machine-order-status ${(orderSummary?.pendingCount || 0) > 0 ? "has-orders" : "no-orders"}`}>
        {machineOrderSummariesLoading && !orderSummary ? (
          <strong>กำลังโหลดออเดอร์...</strong>
        ) : machineOrderSummariesError && !orderSummary ? (
          <strong>โหลดออเดอร์ไม่ได้</strong>
        ) : (orderSummary?.pendingCount || 0) > 0 ? (
          <>
            <strong>มีออเดอร์รอผลิต {formatNumber(orderSummary?.pendingCount || 0)}  รายการ / Items</strong>
            {(orderSummary?.pendingOrders || []).slice(0, 2).map((order, orderIndex) => (
              <small key={`${machine.id}-order-${order.rowNumber || orderIndex}`}>
                #{getProductionOrderSequence(order) || orderIndex + 1} Order {order.orderNo || "-"} / {order.productName || "-"} / {order.partNo || "-"}
              </small>
            ))}
          </>
        ) : (
          <strong>ไม่มีออเดอร์การผลิต</strong>
        )}
      </span>
      {sharedStatus && (
        <span className="machine-shared-status">
          <strong>{activityStatus || "กำลังกรอก"}</strong>
          <b>{sharedStatus.userName ? `ผู้กรอก: ${sharedStatus.userName}` : "มีผู้ใช้งานกำลังกรอก"}</b>
          <small>{sharedStatus.productName || "-"} / {sharedStatus.partNo || "-"}</small>
          <small>
            {sharedStatus.activeTimerLabel
              ? `กำลังนับ: ${sharedStatus.activeTimerLabel}`
              : `อัปเดตล่าสุด: ${formatSharedStatusTime(sharedStatus.entryUpdatedAt || sharedStatus.updatedAt)}`}
          </small>
          <small>
            งานดี / Good {formatNumber(sharedStatus.goodQty || 0)} · NG {formatNumber(sharedStatus.ngQty || 0)} · DT{" "}
            {formatRate(sharedLiveDowntimeMinutes || sharedStatus.downtimeMinutes || 0)} นาที
          </small>
          {sharedStatus.activeTimerLabel && sharedLiveMinutes !== null && <small>ใช้เวลา {formatDurationMinutes(sharedLiveMinutes)}</small>}
          <small>
            ความเร็ว / Speed {formatRate(sharedStatus.machineSpeed || 0)} · Cavity {formatNumber(sharedStatus.cavityQty || 0)} · Material{" "}
            {sharedStatus.materialOfProduction || "-"}
          </small>
          {false && (
            <span className="machine-status-details">
              <span className="machine-status-details-title">รายละเอียดการกดล่าสุด / Latest Action Details</span>
              <span className="machine-status-detail-list">
                {buttonDetailLines.map((detail, detailIndex) => (
                  <span className="machine-status-detail-item" key={`${machine.id}-detail-${detailIndex}`}>
                    {detail}
                  </span>
                ))}
              </span>
            </span>
          )}
        </span>
      )}
      {localDraft && false && !sharedStatus && (
        <span className={`machine-shared-status ${timerToneClass}`}>
          <strong>{activityStatus || "ร่างกำลังกรอกอยู่"}</strong>
          <b>{hiddenLocalDraft.activeTimer ? "กำลังนับเวลาในเครื่องนี้" : "มีร่างการกรอกอยู่ในเครื่องนี้"}</b>
          <small>{hiddenLocalDraft.draft.productName || "-"} / {hiddenLocalDraft.draft.partNo || "-"}</small>
          <small>
            งานดี / Good {formatNumber(hiddenLocalDraft.draft.goodQty || 0)} · NG {formatNumber(hiddenLocalDraft.draft.ngQty || 0)} · DT{" "}
            {formatRate(totalDowntime(hiddenLocalDraft.draft))} นาที
          </small>
          <small>
            
            อัปเดตล่าสุด / Last Updated {formatSharedStatusTime(hiddenLocalDraft.entryUpdatedAt || hiddenLocalDraft.savedAt)}
          </small>
        </span>
      )}
      <span className="machine-card-detail">
        {latestLog ? `${latestLog.date} · ${shiftLabel(latestLog.shift)} · Good ${formatNumber(latestLog.goodQty)}` : "ยังไม่มีประวัติล่าสุด"}
      </span>
    </button>
  );
});

type FactoryGeofenceAccess = {
  accuracyM: number | null;
  allowed: boolean;
  checking: boolean;
  configured: boolean;
  distanceM: number | null;
  enabled: boolean;
  error: string;
  lastCheckedAt: string;
  refresh: () => void;
};

const geofencePassThrough: FactoryGeofenceAccess = {
  accuracyM: null,
  allowed: true,
  checking: false,
  configured: factoryGeofenceConfigured,
  distanceM: null,
  enabled: factoryGeofenceEnabled,
  error: "",
  lastCheckedAt: "",
  refresh: () => undefined,
};

function useFactoryGeofence(active: boolean): FactoryGeofenceAccess {
  const [access, setAccess] = useState<Omit<FactoryGeofenceAccess, "refresh">>(() => ({
    accuracyM: null,
    allowed: !factoryGeofenceEnabled,
    checking: false,
    configured: factoryGeofenceConfigured,
    distanceM: null,
    enabled: factoryGeofenceEnabled,
    error: "",
    lastCheckedAt: "",
  }));

  const checkPosition = useCallback(() => {
    if (!active || !factoryGeofenceEnabled) return;

    if (!factoryGeofenceConfigured || factoryGeofenceLat === null || factoryGeofenceLng === null) {
      setAccess({
        accuracyM: null,
        allowed: false,
        checking: false,
        configured: false,
        distanceM: null,
        enabled: true,
        error: "ยังไม่ได้ตั้งค่าพิกัดโรงงาน กรุณาใส่ VITE_FACTORY_LAT และ VITE_FACTORY_LNG",
        lastCheckedAt: formatInputTime(new Date()),
      });
      return;
    }

    if (!navigator.geolocation) {
      setAccess({
        accuracyM: null,
        allowed: false,
        checking: false,
        configured: true,
        distanceM: null,
        enabled: true,
        error: "อุปกรณ์นี้ไม่รองรับการตรวจตำแหน่ง GPS",
        lastCheckedAt: formatInputTime(new Date()),
      });
      return;
    }

    setAccess((current) => ({ ...current, checking: true, error: "" }));
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const distanceM = calculateDistanceMeters(
          position.coords.latitude,
          position.coords.longitude,
          factoryGeofenceLat,
          factoryGeofenceLng,
        );
        const allowed = distanceM <= factoryGeofenceRadiusM;
        setAccess({
          accuracyM: position.coords.accuracy,
          allowed,
          checking: false,
          configured: true,
          distanceM,
          enabled: true,
          error: allowed
            ? ""
            : `อยู่นอกรัศมี ${Math.round(factoryGeofenceRadiusM)} เมตรจากโซนโรงงาน ไม่อนุญาตให้ใช้งาน`,
          lastCheckedAt: formatInputTime(new Date()),
        });
      },
      (positionError) => {
        const message =
          positionError.code === positionError.PERMISSION_DENIED
            ? "กรุณาอนุญาต Location/GPS เพื่อใช้งานในโซนโรงงาน"
            : positionError.code === positionError.TIMEOUT
              ? "ตรวจตำแหน่งไม่สำเร็จเพราะใช้เวลานานเกินไป กรุณาลองใหม่"
              : "ตรวจตำแหน่งไม่สำเร็จ กรุณาเปิด GPS แล้วลองอีกครั้ง";
        setAccess({
          accuracyM: null,
          allowed: false,
          checking: false,
          configured: true,
          distanceM: null,
          enabled: true,
          error: message,
          lastCheckedAt: formatInputTime(new Date()),
        });
      },
      { enableHighAccuracy: true, maximumAge: 30000, timeout: 15000 },
    );
  }, [active]);

  useEffect(() => {
    if (!active || !factoryGeofenceEnabled) return;
    checkPosition();
    const intervalId = window.setInterval(checkPosition, 60000);
    return () => window.clearInterval(intervalId);
  }, [active, checkPosition]);

  if (!factoryGeofenceEnabled) return geofencePassThrough;
  return { ...access, refresh: checkPosition };
}

function App() {
  const [tab, setTab] = useState<TabId>("employeeEntry");
  const [machineSection, setMachineSection] = useState<'list' | 'maintenance' | 'repair'>('list');
  const capacityRefreshTick=useCapacityRefreshTick(tab==='capacity',10000);
  const [session, setSession] = useState<AppSession | null>(() => loadSession());
  const factoryAccess = useFactoryGeofence(Boolean(session));
  const [onlineUsers,setOnlineUsers]=useState<NonNullable<OnlineUsersSummary['users']>>([]);
  const [onlineUsersStale,setOnlineUsersStale]=useState(false);
  const [onlineUserCount, setOnlineUserCount] = useState(1);
  const [onlineUserUpdatedAt, setOnlineUserUpdatedAt] = useState("");
  const [localLogs, setLocalLogs] = useState<ProductionLog[]>([]);
  const [remoteLogs, setRemoteLogs] = useState<ProductionLog[]>([]);
  const [reportRemoteLogs, setReportRemoteLogs] = useState<ProductionLog[] | null>(null);
  const [reportDataError, setReportDataError] = useState("");
  const [reportDataLoading, setReportDataLoading] = useState(false);
  const [reportRefresh, setReportRefresh] = useState(0);
  const reportRemoteFetchedAtRef = useRef(0);
  const reportRefreshHandledRef = useRef(0);
  const [status, setStatus] = useState(remoteEnabled ? "พร้อมเชื่อมต่อ Google Sheet" : "โหมดทดลองในเครื่อง");
  const [remoteLoaded, setRemoteLoaded] = useState(!remoteEnabled);
  const [saving, setSaving] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const deferredProductSearch = useDeferredValue(productSearch);
  const deferredHistorySearch = useDeferredValue(historySearch);
  const [dashboardFilters, setDashboardFilters] = useState<Filters>(() => ({ machineId: "", shift: "", ...currentDashboardWeek() }));
  useEffect(() => {
    let previous = currentDashboardWeek();
    const refreshWeek = () => {
      const next = currentDashboardWeek();
      if (next.from !== previous.from) {
        const old = previous;
        setDashboardFilters(filters => advanceDashboardWeek(filters, old, next));
        previous = next;
      }
    };
    const timer = window.setInterval(refreshWeek, 30000);
    window.addEventListener("focus", refreshWeek);
    document.addEventListener("visibilitychange", refreshWeek);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWeek);
      document.removeEventListener("visibilitychange", refreshWeek);
    };
  }, []);
  const [reportFilters, setReportFilters] = useState<Filters>({ machineId: "", shift: "", from: "", to: "" });
  const [historyFilters, setHistoryFilters] = useState<Filters>({ machineId: "", shift: "", from: "", to: "" });
  const [dashboardProductionCapacity, setDashboardProductionCapacity] = useState<ProductionCapacityData | null>(null);
  const [productionCapacity, setProductionCapacity] = useState<ProductionCapacityData | null>(null);
  const [productionCapacityLoading, setProductionCapacityLoading] = useState(false);
  const [productionCapacityError, setProductionCapacityError] = useState("");
  const [productionCapacityGroup, setProductionCapacityGroup] = useState("80T");
  const [productionCapacityMachine, setProductionCapacityMachine] = useState("");
  const [productionCapacityPart, setProductionCapacityPart] = useState("");
  const [productionCapacitySearch, setProductionCapacitySearch] = useState("");
  const [productionCapacityPercent, setProductionCapacityPercent] = useState(85);
  const [machines, setMachines] = useState<Machine[]>(fallbackMachines);
  const [seedProducts, setSeedProducts] = useState<ProductMaster[]>([]);
  const [seedLogs, setSeedLogs] = useState<ProductionLog[]>([]);
  const [draft, setDraft] = useState<EntryDraft>(() => createEmptyDraft(defaultMachine, defaultProduct));
  const [employeeClearedMachineAt, setEmployeeClearedMachineAt] = useState<Record<string, string>>({});
  const [editingLog, setEditingLog] = useState<ProductionLog | null>(null);
  const [dateManuallyEdited, setDateManuallyEdited] = useState(false);
  const [successDialog, setSuccessDialog] = useState<{ title: string; message: string } | null>(null);
  const [problemDialog, setProblemDialog] = useState<{ title: string; message: string } | null>(null);
  const [confirmSaveDialog, setConfirmSaveDialog] = useState<{ title: string; message: string } | null>(null);
  const [downtimePressTimes, setDowntimePressTimes] = useState<Partial<Record<DowntimeKey, string>>>({});
  const [employeeDraftSavedAt, setEmployeeDraftSavedAt] = useState("");
  const [employeeDraftActive, setEmployeeDraftActive] = useState(false);
  const [employeeDraftStartedAt, setEmployeeDraftStartedAt] = useState("");
  const [employeeDraftUpdatedAt, setEmployeeDraftUpdatedAt] = useState("");
  const [employeeDraftEvents, setEmployeeDraftEvents] = useState<EmployeeDraftEvent[]>([]);
  const [employeeWorkStartedAt, setEmployeeWorkStartedAt] = useState("");
  const [employeeActiveTimer, setEmployeeActiveTimer] = useState<EmployeeActiveTimer | null>(null);
  const [pendingEmployeeTimer, setPendingEmployeeTimer] = useState<PendingEmployeeTimer | null>(null);
  const [pendingEmployeeTimerReason, setPendingEmployeeTimerReason] = useState("");
  const [employeeMachineSelected, setEmployeeMachineSelected] = useState(false);
  const [employeeDraftMachineIds, setEmployeeDraftMachineIds] = useState<Set<string>>(() => new Set());
  const [employeeStoredDraftByMachineId, setEmployeeStoredDraftByMachineId] = useState<Map<string, StoredEmployeeDraft>>(() => new Map());
  const [employeeSharedMachineStatuses, setEmployeeSharedMachineStatuses] = useState<EmployeeMachineStatus[]>(() => loadCachedEmployeeMachineStatuses());
  const [employeeReportNow, setEmployeeReportNow] = useState(() => new Date());
  const [machineOrderSummaries, setMachineOrderSummaries] = useState<ProductionOrderMachineSummary[]>(() => loadCachedMachineOrderSummaries());
  const [machineOrderSummariesLoading, setMachineOrderSummariesLoading] = useState(false);
  const [machineOrderSummariesError, setMachineOrderSummariesError] = useState("");
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>([]);
  const [productionOrdersLoading, setProductionOrdersLoading] = useState(false);
  const [productionOrdersError, setProductionOrdersError] = useState("");
  const [productionOrderForm, setProductionOrderForm] = useState<ProductionOrderForm>(emptyProductionOrderForm);
  const [savingProductionOrder, setSavingProductionOrder] = useState(false);
  const [roleNotifications, setRoleNotifications] = useState<RoleNotification[]>([]);
  const draftRef = useRef(draft);
  const employeeDraftEventsRef = useRef<EmployeeDraftEvent[]>([]);
  const productDefaultsCache = useRef(new Map<string, ProductDefaults>());
  const autoSubmittingEmployeeDraft = useRef(false);
  const employeeActiveTimerRef = useRef<EmployeeActiveTimer | null>(null);
  const employeeAutoSubmitKeyRef = useRef("");
  const employeeSelectedMachineRestoredRef = useRef(false);
  const machinesSignatureRef = useRef(getMachinesSignature(fallbackMachines));
  const remoteLogsSignatureRef = useRef("");
  const postSaveRemoteRefreshTimerRef = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const postSaveOrderRefreshTimerRef = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const employeeStatusesSignatureRef = useRef("");
  const employeePublishedStatusSignatureRef = useRef("");
  const employeePublishedStatusAtRef = useRef(0);
  const employeeStatusesEmptyReadsRef = useRef(0);
  const employeeSharedMachineStatusesRef = useRef<EmployeeMachineStatus[]>([]);
  const employeeClearedMachineAtRef = useRef<Record<string, string>>({});
  const roleNotificationLatestRef = useRef("");

  useEffect(() => {
    return () => {
      if (postSaveRemoteRefreshTimerRef.current) window.clearTimeout(postSaveRemoteRefreshTimerRef.current);
      if (postSaveOrderRefreshTimerRef.current) window.clearTimeout(postSaveOrderRefreshTimerRef.current);
    };
  }, []);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    employeeSharedMachineStatusesRef.current = employeeSharedMachineStatuses;
    saveCachedEmployeeMachineStatuses(employeeSharedMachineStatuses);
  }, [employeeSharedMachineStatuses]);

  useEffect(() => {
    saveCachedMachineOrderSummaries(machineOrderSummaries);
  }, [machineOrderSummaries]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void import("./data/oeeMasterData.generated")
        .then((seedData) => {
          if (cancelled) return;
          const nextMachines = normalizeMachineList(seedData.machines);
          const nextProducts = seedData.products.filter(isVisibleProduct);
          const nextLogs = seedData.seedLogs.filter(isVisibleLog);
          setSeedProducts(nextProducts);
          setSeedLogs(nextLogs);
          setMachines((current) => {
            const stillUsingFallback =
              current.length === fallbackMachines.length && current.every((machine, index) => machine.id === fallbackMachines[index]?.id);
            if (!stillUsingFallback || nextMachines.length === 0) return current;
            machinesSignatureRef.current = getMachinesSignature(nextMachines);
            return nextMachines;
          });
        })
        .catch(() => {
          // Keep the lightweight fallback if the generated offline data cannot be loaded.
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let refreshing = false;
    const updateOnlineUsers = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const online = await heartbeatOnlineUser({
          clientId: getOnlineClientId(),
          displayName: session.displayName,
          role: session.role,
          userAgent: navigator.userAgent,
          username: session.username,
        });
        if (!cancelled) {
          setOnlineUserCount(Math.max(1, Number(online.onlineCount || 1)));
          setOnlineUsers(online.users||[]);
          setOnlineUsersStale(false);
          setOnlineUserUpdatedAt(online.updatedAt || new Date().toISOString());
        }
      } catch {
        if(!cancelled)setOnlineUsersStale(true);
        if (!cancelled && !remoteEnabled) {
          setOnlineUserCount(1);
          setOnlineUsers([{clientId:getOnlineClientId(),username:session.username,displayName:session.displayName,role:session.role,lastSeenAt:new Date().toISOString()}]);
          setOnlineUserUpdatedAt(new Date().toISOString());
        }
      } finally {
        refreshing = false;
      }
    };
    void updateOnlineUsers();
    const timer = window.setInterval(() => {
      void updateOnlineUsers();
    }, 45000);
    const updateWhenVisible = () => {
      if (!document.hidden) void updateOnlineUsers();
    };
    window.addEventListener("focus", updateWhenVisible);
    document.addEventListener("visibilitychange", updateWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", updateWhenVisible);
      document.removeEventListener("visibilitychange", updateWhenVisible);
    };
  }, [session]);

  const loadProductionCapacity = useCallback(async () => {
    setProductionCapacityLoading(true);
    try {
      const capacityGroup = !productionCapacityGroup || productionCapacityGroup.toUpperCase() === "OTHER" || productionCapacityGroup === "ทั้งหมด" ? "80T" : productionCapacityGroup;
      const data = await fetchProductionCapacity(capacityGroup);
      setProductionCapacity(data);
      setProductionCapacityError("");
    } catch (error) {
      setProductionCapacityError(error instanceof Error ? error.message : "โหลดข้อมูลกำลังผลิตไม่สำเร็จ");
    } finally {
      setProductionCapacityLoading(false);
    }
  }, [productionCapacityGroup]);

  useEffect(() => {
    if (tab !== "capacity") return;
    void loadProductionCapacity();
  }, [loadProductionCapacity, tab, capacityRefreshTick]);

  const loadDashboardProductionCapacity = useCallback(async () => {
    try {
      const data = await fetchProductionCapacity("");
      setDashboardProductionCapacity(data);
    } catch (error) {
      console.warn("Dashboard production capacity refresh failed", error);
    }
  }, []);

  useEffect(() => {
    if (tab !== "dashboard") return;
    let cancelled = false;
    let refreshing = false;
    const refreshCapacity = async () => {
      if (cancelled || refreshing || document.hidden) return;
      refreshing = true;
      try {
        await loadDashboardProductionCapacity();
      } finally {
        refreshing = false;
      }
    };
    void refreshCapacity();
    const timer = window.setInterval(refreshCapacity, 60000);
    const refreshWhenVisible = () => {
      if (!document.hidden) void refreshCapacity();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [loadDashboardProductionCapacity, tab]);

  useEffect(() => {
    if (!remoteEnabled || !session) return;
    let cancelled = false;
    let refreshing = false;
    const refreshRoleNotifications = async () => {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        const notifications = await fetchRoleNotifications(session.role, roleNotificationLatestRef.current);
        if (!cancelled && notifications.length > 0) {
          const newest = notifications.reduce((latest, item) => (String(item.createdAt) > latest ? String(item.createdAt) : latest), roleNotificationLatestRef.current);
          roleNotificationLatestRef.current = newest;
          setRoleNotifications((current) => {
            const merged = new Map<string, RoleNotification>();
            [...notifications, ...current].forEach((item) => {
              if (item.id) merged.set(item.id, item);
            });
            return Array.from(merged.values())
              .sort((left, right) => String(right.createdAt || "").localeCompare(String(left.createdAt || "")))
              .slice(0, 5);
          });
        }
      } catch {
        // Notifications are non-blocking; keep the production entry flow fast.
      } finally {
        refreshing = false;
      }
    };
    void refreshRoleNotifications();
    const timer = window.setInterval(() => {
      void refreshRoleNotifications();
    }, roleNotificationsRefreshMs);
    const refreshWhenVisible = () => {
      if (!document.hidden) void refreshRoleNotifications();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [session]);

  useEffect(() => {
    setLocalLogs(loadLocalLogs().filter(isVisibleLog));
    if (!remoteEnabled) return;
    fetchRemoteLogs()
      .then((logs) => {
        const visibleLogs = logs.filter(isVisibleLog);
        remoteLogsSignatureRef.current = getRemoteLogsSignature(visibleLogs);
        setRemoteLogs(visibleLogs);
        setStatus(`เชื่อมต่อ Google Sheet แล้ว (${visibleLogs.length} records)`);
      })
      .catch((error) => setStatus(error instanceof Error ? error.message : "เชื่อมต่อ Google Sheet ไม่สำเร็จ"))
      .finally(() => setRemoteLoaded(true));
  }, []);

  useEffect(() => {
    if (!remoteEnabled) return;
    let cancelled = false;
    let refreshing = false;
    const refreshMachines = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const nextMachines = normalizeMachineList(await fetchMachines());
        if (cancelled || nextMachines.length === 0) return;
        const signature = getMachinesSignature(nextMachines);
        if (signature !== machinesSignatureRef.current) {
          machinesSignatureRef.current = signature;
          setMachines(nextMachines);
        }
      } catch {
        // Keep bundled machine data if the remote machine sheet is unavailable.
      } finally {
        refreshing = false;
      }
    };
    void refreshMachines();
    const timer = window.setInterval(() => {
      void refreshMachines();
    }, remoteMachinesRefreshMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!remoteEnabled) return;
    let cancelled = false;
    let refreshing = false;
    const refreshRemoteLogs = async () => {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        const logs = (await fetchRemoteLogs()).filter(isVisibleLog);
        const signature = getRemoteLogsSignature(logs);
        if (!cancelled && signature !== remoteLogsSignatureRef.current) {
          remoteLogsSignatureRef.current = signature;
          setRemoteLogs(logs);
        }
      } catch {
        // Keep the last successful data visible if a realtime refresh fails.
      } finally {
        refreshing = false;
      }
    };
    const timer = window.setInterval(() => {
      void refreshRemoteLogs();
    }, remoteLogsRefreshMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!remoteEnabled || tab !== "employeeEntry") return;
    let cancelled = false;
    let refreshing = false;
    const refreshSharedMachineStatuses = async () => {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        const statuses = (await fetchEmployeeMachineStatuses()).filter(isVisibleEmployeeStatus);
        const mergedStatuses = mergeEmployeeMachineStatuses(
          employeeSharedMachineStatusesRef.current,
          statuses,
          employeeClearedMachineAtRef.current,
        );
        if (statuses.filter(isFreshEmployeeMachineStatus).length === 0 && employeeSharedMachineStatusesRef.current.length > 0) {
          employeeStatusesEmptyReadsRef.current += 1;
          if (employeeStatusesEmptyReadsRef.current < employeeStatusesEmptyReadGrace) return;
        } else {
          employeeStatusesEmptyReadsRef.current = 0;
        }
        const signature = getEmployeeStatusesSignature(mergedStatuses);
        if (!cancelled && signature !== employeeStatusesSignatureRef.current) {
          employeeStatusesSignatureRef.current = signature;
          setEmployeeSharedMachineStatuses(mergedStatuses);
        }
      } catch {
        // Keep the last known shared machine statuses visible.
      } finally {
        refreshing = false;
      }
    };
    const initialTimer = window.setTimeout(() => {
      void refreshSharedMachineStatuses();
    }, Math.floor(Math.random() * 1500));
    const timer = window.setInterval(() => {
      void refreshSharedMachineStatuses();
    }, realtimeRemoteRefreshMs);
    return () => {
      cancelled = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [tab]);

  useEffect(() => {
    if (session && !canAccessTab(session, tab)) setTab("employeeEntry");
  }, [session, tab]);

  useEffect(() => {
    if (tab !== "employeeEntry" && tab !== "dashboard") return;
    setEmployeeReportNow(new Date());
    const timer = window.setInterval(() => setEmployeeReportNow(new Date()), tab === "dashboard" ? 60000 : 1000);
    return () => window.clearInterval(timer);
  }, [tab]);

  useEffect(() => {
    employeeActiveTimerRef.current = employeeActiveTimer;
  }, [employeeActiveTimer]);

  useEffect(() => {
    if ((tab !== "employeeEntry" && tab !== "entry") || editingLog || employeeDraftActive || employeeWorkStartedAt || employeeActiveTimer) return;
    const currentShift = getCurrentProductionShift(employeeReportNow);
    setDraft((prev) => {
      if (prev.date === currentShift.date && normalizeShiftCode(prev.shift) === currentShift.shift) return prev;
      return {
        ...prev,
        date: currentShift.date,
        meetingMinutes: removeAutomaticBreakMinutes({
          meetingMinutes: Number(prev.meetingMinutes || 0),
          shift: currentShift.shift,
        }).meetingMinutes,
        shift: currentShift.shift,
        shiftEndAt: shiftEndAt(currentShift.date, currentShift.shift),
        shiftStartAt: shiftStartAt(currentShift.date, currentShift.shift),
      };
    });
  }, [editingLog, employeeActiveTimer, employeeDraftActive, employeeReportNow, employeeWorkStartedAt, tab]);

  useEffect(() => {
    if (tab !== "employeeEntry" || editingLog) return;
    const activeTimer = employeeActiveTimerRef.current;
    const workStartedAt = employeeWorkStartedAt || activeTimer?.originalStartedAt || activeTimer?.startedAt || "";
    if (!activeTimer && !workStartedAt) return;
    setDraft((prev) => {
      return workStartedAt
        ? applyShiftClockRuntime(prev, employeeReportNow, workStartedAt)
        : prev;
    });
  }, [employeeReportNow, tab, editingLog, employeeWorkStartedAt]);

  const machineNameById = useMemo(() => new Map(machines.map((machine) => [machine.id, machine.name])), [machines]);
  const canonicalProducts = useMemo(
    () => seedProducts.map((product) => withCanonicalMachineName(product, machineNameById)),
    [machineNameById, seedProducts],
  );
  const canonicalEmployeeSharedMachineStatuses = useMemo(
    () => employeeSharedMachineStatuses.map((status) => withCanonicalMachineName(status, machineNameById)),
    [employeeSharedMachineStatuses, machineNameById],
  );
  const canonicalMachineOrderSummaries = useMemo(
    () =>
      machineOrderSummaries.map((summary) => ({
        ...withCanonicalMachineName(summary, machineNameById),
        pendingOrders: summary.pendingOrders.map((order) => withCanonicalMachineName(order, machineNameById)),
      })),
    [machineNameById, machineOrderSummaries],
  );
  const currentMachine = machines.find((machine) => machine.id === draft.machineId) ?? defaultMachine;
  const canManageProductionOrders = PRODUCTION_ORDER_WRITEBACK_ENABLED && canManageProductionOrdersForRole(session?.role);
  const mergeSavedRemoteLog = useCallback((saved: ProductionLog) => {
    setRemoteLogs((current) => {
      const next = uniqueLogs([saved, ...current]).filter(isVisibleLog);
      remoteLogsSignatureRef.current = getRemoteLogsSignature(next);
      return next;
    });
  }, []);
  const queuePostSaveRemoteRefresh = useCallback(
    (saved?: ProductionLog) => {
      if (!remoteEnabled) return;
      if (postSaveRemoteRefreshTimerRef.current) {
        window.clearTimeout(postSaveRemoteRefreshTimerRef.current);
      }
      postSaveRemoteRefreshTimerRef.current = window.setTimeout(() => {
        postSaveRemoteRefreshTimerRef.current = null;
        if (document.hidden) return;
        fetchRemoteLogs(postSaveRemoteLogsLimit)
          .then((logs) => {
            const visibleLogs = logs.filter(isVisibleLog);
            setRemoteLogs((current) => {
              const next = uniqueLogs(saved ? [saved, ...visibleLogs, ...current] : [...visibleLogs, ...current]).filter(
                isVisibleLog,
              );
              const signature = getRemoteLogsSignature(next);
              if (signature === remoteLogsSignatureRef.current) return current;
              remoteLogsSignatureRef.current = signature;
              return next;
            });
          })
          .catch(() => {
            if (saved) mergeSavedRemoteLog(saved);
          });
      }, postSaveRemoteRefreshMs);
    },
    [mergeSavedRemoteLog, remoteEnabled],
  );
  const queueProductionOrderRefresh = useCallback(
    (saved: ProductionLog) => {
      if (!PRODUCTION_ORDER_SHEET_ENABLED) return;
      if (postSaveOrderRefreshTimerRef.current) {
        window.clearTimeout(postSaveOrderRefreshTimerRef.current);
      }
      postSaveOrderRefreshTimerRef.current = window.setTimeout(() => {
        postSaveOrderRefreshTimerRef.current = null;
        if (document.hidden) return;
        if (saved.productionOrderRowNumber && saved.machineId === currentMachine.id) {
          fetchProductionOrders({ machineId: currentMachine.id, machineName: currentMachine.name })
            .then((orders) => setProductionOrders(orders))
            .catch((error) =>
              setProductionOrdersError(error instanceof Error ? error.message : "โหลด Order จาก Google Sheet ไม่สำเร็จ"),
            );
        }
        fetchProductionOrderSummaries()
          .then((summaries) => setMachineOrderSummaries(summaries.filter(isVisibleOrderSummary)))
          .catch(() => undefined);
      }, postSaveOrderRefreshMs);
    },
    [currentMachine.id, currentMachine.name],
  );
  const allLogs = useMemo(
    () => uniqueLogs([...localLogs, ...remoteLogs, ...seedLogs].map((log) => withCanonicalMachineName(log, machineNameById))),
    [localLogs, machineNameById, remoteLogs, seedLogs],
  );
  const duplicateLogsByKey = useMemo(() => {
    const map = new Map<string, ProductionLog[]>();
    for (const log of allLogs) {
      const key = duplicateEntryLookupKey(log);
      const current = map.get(key);
      if (current) current.push(log);
      else map.set(key, [log]);
    }
    return map;
  }, [allLogs]);
  const machineProducts = useMemo(
    () => canonicalProducts.filter((product) => product.machineId === draft.machineId),
    [canonicalProducts, draft.machineId],
  );
  const machineProductChoices = useMemo(
    () => buildProductChoices(draft.machineId, machineProducts, allLogs),
    [allLogs, draft.machineId, machineProducts],
  );
  const visibleProductionOrders = useMemo(() => {
    if (!PRODUCTION_ORDER_SHEET_ENABLED) return [];
    return productionOrders
      .filter((order) => !isCompletedProductionOrder(order) && (order.productName || order.partNo || order.orderNo))
      .filter((order) =>
        PRODUCTION_ORDER_WRITEBACK_ENABLED ? canManageProductionOrders || hasProductionOrderSequence(order) : true,
      )
      .sort(compareProductionOrders)
      .slice(0, 24);
  }, [canManageProductionOrders, productionOrders]);
  const filteredProducts = useMemo(() => {
    const query = deferredProductSearch.trim().toLowerCase();
    if (!query) return machineProductChoices.slice(0, 300);
    return machineProductChoices.filter((product) =>
      productChoiceLabel(product).toLowerCase().includes(query),
    );
  }, [machineProductChoices, deferredProductSearch]);
  const productNameOptions = useMemo(() => uniqueProductValues(filteredProducts, "productName"), [filteredProducts]);
  const productScopedChoices = useMemo(() => {
    const productName = normalizeText(draft.productName);
    if (!productName) return filteredProducts;
    return filteredProducts.filter((product) => normalizeText(product.productName) === productName);
  }, [draft.productName, filteredProducts]);
  const partScopedChoices = useMemo(() => {
    const partNo = normalizeText(draft.partNo);
    if (!partNo) return productScopedChoices;
    return productScopedChoices.filter((product) => normalizeText(product.partNo) === partNo);
  }, [draft.partNo, productScopedChoices]);
  const partNoOptions = useMemo(() => uniqueProductValues(productScopedChoices, "partNo"), [productScopedChoices]);
  const stepOptions = useMemo(() => uniqueProductValues(partScopedChoices, "step"), [partScopedChoices]);
  const productCountByMachineId = useMemo(() => {
    const map = new Map<string, number>();
    for (const product of canonicalProducts) {
      map.set(product.machineId, (map.get(product.machineId) ?? 0) + 1);
    }
    return map;
  }, [canonicalProducts]);
  const machineLogSummaryByMachineId = useMemo(() => {
    const map = new Map<string, { latestLog?: ProductionLog; logCount: number }>();
    for (const log of allLogs) {
      const current = map.get(log.machineId) ?? { logCount: 0 };
      const currentLatestKey = current.latestLog ? `${current.latestLog.date} ${current.latestLog.updatedAt || current.latestLog.createdAt || ""}` : "";
      const nextKey = `${log.date} ${log.updatedAt || log.createdAt || ""}`;
      map.set(log.machineId, {
        latestLog: !current.latestLog || nextKey.localeCompare(currentLatestKey) > 0 ? log : current.latestLog,
        logCount: current.logCount + 1,
      });
    }
    return map;
  }, [allLogs]);
  const currentCardShift = getCurrentProductionShift(employeeReportNow);
  const currentShiftRecordCountByMachineId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of allLogs) {
      if (log.date !== currentCardShift.date || normalizeShiftCode(log.shift) !== currentCardShift.shift) continue;
      counts.set(log.machineId, (counts.get(log.machineId) ?? 0) + 1);
    }
    return counts;
  }, [allLogs, currentCardShift.date, currentCardShift.shift]);
  const employeeSharedStatusByMachineId = useMemo(
    () => new Map(canonicalEmployeeSharedMachineStatuses.map((status) => [status.machineId, status])),
    [canonicalEmployeeSharedMachineStatuses],
  );
  const machineOrderSummaryByMachineId = useMemo(
    () => new Map(canonicalMachineOrderSummaries.map((summary) => [summary.machineId, summary])),
    [canonicalMachineOrderSummaries],
  );
  const currentMachineSharedStatus = employeeSharedStatusByMachineId.get(draft.machineId);
  const currentMachineSharedActivity = getEmployeeMachineActivityLabel(currentMachineSharedStatus);
  const currentMachineSharedTimerKey = currentMachineSharedStatus?.activeTimerKey || "";
  const currentMachineSharedLiveMinutes = getSharedStatusLiveMinutes(currentMachineSharedStatus, employeeReportNow);
  const currentMachineSharedDowntimeMinutes = currentMachineSharedStatus
    ? downtimeFields.reduce((sum, field) => {
        const fieldMinutes =
          currentMachineSharedTimerKey === field.key && currentMachineSharedLiveMinutes !== null
            ? currentMachineSharedLiveMinutes
            : Number(currentMachineSharedStatus[field.key] || 0);
        return sum + fieldMinutes;
      }, 0)
    : null;
  const employeeMachineCards = useMemo(
    () =>
      machines.map((machine) => {
        const sharedStatus = employeeSharedStatusByMachineId.get(machine.id);
        const localDraft = employeeStoredDraftByMachineId.get(machine.id);
        const logSummary = machineLogSummaryByMachineId.get(machine.id);
        const activeTimerKey = sharedStatus?.activeTimerKey || (sharedStatus?.workStartedAt ? "work" : "");
        const timerExcelCode = getEmployeeTimerExcelCode(activeTimerKey);
        return {
          activityCode: timerExcelCode,
          isLiveActive: Boolean(sharedStatus),
          currentShiftRecordCount: currentShiftRecordCountByMachineId.get(machine.id) ?? 0,
          localDraft,
          machine,
          productCount: productCountByMachineId.get(machine.id) ?? 0,
          sharedStatus,
          timerToneClass: getEmployeeTimerToneClass(activeTimerKey),
          activityStatus: getEmployeeMachineActivityLabel(sharedStatus),
          latestLog: logSummary?.latestLog,
          logCount: logSummary?.logCount ?? 0,
          orderSummary: machineOrderSummaryByMachineId.get(machine.id),
        };
      }),
    [
      draft.machineId,
      employeeStoredDraftByMachineId,
      employeeSharedStatusByMachineId,
      currentShiftRecordCountByMachineId,
      machineLogSummaryByMachineId,
      machineOrderSummaryByMachineId,
      machines,
      productCountByMachineId,
    ],
  );
  const dashboardLogs = useMemo(() => filterLogsByFilters(allLogs, dashboardFilters), [allLogs, dashboardFilters]);
  useEffect(() => {
    if ((tab !== "reports" && tab !== "productionSearch" && tab !== "defects") || !remoteEnabled) return;
    const manualRefresh = reportRefresh > reportRefreshHandledRef.current;
    const cacheIsFresh = Date.now() - reportRemoteFetchedAtRef.current < 60000;
    if (reportRemoteLogs !== null && !manualRefresh && cacheIsFresh) return;
    if (manualRefresh) reportRefreshHandledRef.current = reportRefresh;
    let cancelled = false;
    setReportDataLoading(reportRemoteLogs === null); setReportDataError("");
    fetchRemoteLogs(100000).then(logs => {
      if (!cancelled) {
        reportRemoteFetchedAtRef.current = Date.now();
        setReportRemoteLogs(logs.filter(isVisibleLog));
        if (logs.length >= 100000) setReportDataError("รายการถึงขีดจำกัด 100,000 รายการ ประวัติเก่าอาจไม่ครบ");
      }
    }).catch(error => {
      if (!cancelled) setReportDataError(`โหลดประวัติเต็มไม่สำเร็จ แสดงเฉพาะข้อมูลที่มี: ${error instanceof Error ? error.message : String(error)}`);
    }).finally(() => {
      if (!cancelled) setReportDataLoading(false);
    });
    return () => { cancelled = true; };
  }, [tab, reportRefresh, reportRemoteLogs]);
  // The full remote response already includes legacy workbook history. Do not
  // append the bundled seed snapshot again: its older IDs can count the same work twice.
  const reportAllLogs = useMemo(() => reportRemoteLogs === null ? allLogs : uniqueLogs([...localLogs, ...reportRemoteLogs].map(log => withCanonicalMachineName(log, machineNameById))), [allLogs,localLogs,reportRemoteLogs,machineNameById]);
  const reportLogs = useMemo(() => filterLogsByFilters(reportAllLogs, reportFilters), [reportAllLogs, reportFilters]);
  const historyLogs = useMemo(() => filterLogsByFilters(allLogs, historyFilters), [allLogs, historyFilters]);
  const dashboardScopeLogs = useMemo(() => filterLogsByFilters(allLogs, dashboardFilters, false), [allLogs, dashboardFilters]);
  const reportScopeLogs = useMemo(() => filterLogsByFilters(reportAllLogs, reportFilters, false), [reportAllLogs, reportFilters]);
  const historyScopeLogs = useMemo(() => filterLogsByFilters(allLogs, historyFilters, false), [allLogs, historyFilters]);
  const dashboardAvailableDateRange = useMemo(() => getFilterAvailableDateRange(dashboardScopeLogs), [dashboardScopeLogs]);
  const reportAvailableDateRange = useMemo(() => getFilterAvailableDateRange(reportScopeLogs), [reportScopeLogs]);
  const historyAvailableDateRange = useMemo(() => getFilterAvailableDateRange(historyScopeLogs), [historyScopeLogs]);
  const dashboardEmptyMessage = useMemo(
    () => getFilterEmptyMessage(dashboardLogs, dashboardFilters, dashboardScopeLogs),
    [dashboardFilters, dashboardLogs, dashboardScopeLogs],
  );
  const reportEmptyMessage = useMemo(
    () => getFilterEmptyMessage(reportLogs, reportFilters, reportScopeLogs),
    [reportFilters, reportLogs, reportScopeLogs],
  );
  const historyEmptyMessage = useMemo(
    () => getFilterEmptyMessage(historyLogs, historyFilters, historyScopeLogs),
    [historyFilters, historyLogs, historyScopeLogs],
  );
  const activeFilters = tab === "reports" ? reportFilters : tab === "history" ? historyFilters : dashboardFilters;
  const activeLogs = tab === "reports" ? reportLogs : tab === "history" ? historyLogs : dashboardLogs;

  const entryDateLogs = useMemo(
    () => allLogs.filter((log) => log.date === draft.date).slice(0, 8),
    [allLogs, draft.date],
  );

  const searchedHistory = useMemo(() => {
    const query = deferredHistorySearch.trim().toLowerCase();
    if (!query) return historyLogs.slice(0, 120);
    return historyLogs
      .filter((log) => `${log.machineName} ${log.productName} ${log.partNo} ${log.step}`.toLowerCase().includes(query))
      .slice(0, 120);
  }, [historyLogs, deferredHistorySearch]);

  const dashboardCapacityContext = useMemo(
    () => buildDashboardCapacityContext(dashboardProductionCapacity, productionCapacityPercent),
    [dashboardProductionCapacity, productionCapacityPercent],
  );
  const summary = useMemo(
    () => (tab === "dashboard" ? summarizeDashboardOee(dashboardLogs, dashboardCapacityContext) : summarizeDashboardOee([], null)),
    [dashboardCapacityContext, dashboardLogs, tab],
  );
  const downtime = useMemo(() => (tab === "dashboard" ? groupDowntime(dashboardLogs) : groupDowntime([])), [dashboardLogs, tab]);
  const isEmployeeEntry = tab === "employeeEntry";
  const readOnlyEntry = isReadOnlyRole(session?.role);
  const canSubmitProduction = canSubmitProductionForRole(session?.role);
  const employeeDraftAutosaveSignature = useMemo(() => {
    const activeKey = employeeActiveTimer?.key || "";
    const downtimeSnapshot = downtimeFields.map((field) => [
      field.key,
      activeKey === field.key ? "active" : Number(draft[field.key] || 0),
    ]);
    return JSON.stringify({
      cavityQty: draft.cavityQty || 0,
      date: draft.date,
      downtime: downtimeSnapshot,
      events: employeeDraftEvents.map((event) => [event.id, event.key, event.startedAt, event.endedAt, event.durationMinutes]),
      goodQty: draft.goodQty || 0,
      machineId: draft.machineId,
      machineSpeed: draft.machineSpeed || 0,
      materialOfProduction: draft.materialOfProduction || "",
      ngQty: draft.ngQty || 0,
      note: draft.note || "",
      partNo: draft.partNo || "",
      productName: draft.productName || "",
      productionOrderRowNumber: draft.productionOrderRowNumber || 0,
      shift: draft.shift,
      step: draft.step || "",
      testQty: draft.testQty || 0,
      timer: activeKey ? [activeKey, employeeActiveTimer?.originalStartedAt || employeeActiveTimer?.startedAt || ""] : "",
      workMinutes: employeeWorkStartedAt || activeKey ? "live" : draft.workMinutes || 0,
    });
  }, [draft, employeeActiveTimer?.key, employeeActiveTimer?.originalStartedAt, employeeActiveTimer?.startedAt, employeeDraftEvents, employeeWorkStartedAt]);

  useEffect(() => {
    if (!PRODUCTION_ORDER_SHEET_ENABLED || !remoteEnabled || !isEmployeeEntry || employeeMachineSelected) {
      setMachineOrderSummariesLoading(false);
      setMachineOrderSummaries([]);
      setMachineOrderSummariesError("");
      return;
    }
    let cancelled = false;
    const loadSummaries = (showLoading: boolean) => {
      if (showLoading) setMachineOrderSummariesLoading(true);
      setMachineOrderSummariesError("");
      fetchProductionOrderSummaries()
        .then((summaries) => {
          if (cancelled) return;
          setMachineOrderSummaries(summaries.filter(isVisibleOrderSummary));
        })
        .catch((error) => {
          if (cancelled) return;
          setMachineOrderSummariesError(error instanceof Error ? error.message : "โหลดสรุปออเดอร์การผลิตไม่สำเร็จ");
        })
        .finally(() => {
          if (!cancelled && showLoading) setMachineOrderSummariesLoading(false);
        });
    };
    loadSummaries(true);
    const timer = window.setInterval(() => loadSummaries(false), productionOrderRefreshMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [employeeMachineSelected, isEmployeeEntry]);

  useEffect(() => {
    if (!PRODUCTION_ORDER_SHEET_ENABLED || !remoteEnabled || !isEmployeeEntry || !employeeMachineSelected) {
      setProductionOrdersLoading(false);
      setProductionOrders([]);
      setProductionOrdersError("");
      return;
    }
    let cancelled = false;
    const loadOrders = (showLoading: boolean, resetForm: boolean) => {
      if (showLoading) setProductionOrdersLoading(true);
      setProductionOrdersError("");
      fetchProductionOrders({ machineId: currentMachine.id, machineName: currentMachine.name })
        .then((orders) => {
          if (cancelled) return;
          setProductionOrders(orders);
          if (resetForm) setProductionOrderForm(emptyProductionOrderForm);
        })
        .catch((error) => {
          if (cancelled) return;
          setProductionOrders([]);
          setProductionOrdersError(error instanceof Error ? error.message : "โหลดออเดอร์การผลิตไม่สำเร็จ");
        })
        .finally(() => {
          if (!cancelled && showLoading) setProductionOrdersLoading(false);
        });
    };
    loadOrders(true, true);
    const timer = window.setInterval(() => loadOrders(false, false), productionOrderRefreshMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [currentMachine.id, currentMachine.name, employeeMachineSelected, isEmployeeEntry]);

  const totalDraftDowntime = totalDowntime(draft);
  const sharedWorkStartedAt = currentMachineSharedStatus?.workStartedAt || "";
  const activeTimerWorkStartedAt = employeeActiveTimer?.originalStartedAt || employeeActiveTimer?.startedAt || "";
  const visibleWorkStartedAt = isEmployeeEntry ? employeeWorkStartedAt || activeTimerWorkStartedAt || sharedWorkStartedAt : "";
  const hasLocalWorkTimer = Boolean(employeeWorkStartedAt || activeTimerWorkStartedAt);
  const visibleWorkDate = hasLocalWorkTimer ? draft.date : currentMachineSharedStatus?.date || draft.date;
  const visibleWorkShift = hasLocalWorkTimer ? draft.shift : currentMachineSharedStatus?.shift || draft.shift;
  const localActiveDowntimeMinutes =
    isEmployeeEntry && employeeActiveTimer && employeeActiveTimer.key !== "work"
      ? getElapsedShiftWorkMinutes(
          draft.date || getTodayInputValue(),
          draft.shift,
          employeeReportNow,
          employeeActiveTimer.originalStartedAt || employeeActiveTimer.startedAt,
        )
      : 0;
  const visibleDowntimeMinutes = hasLocalWorkTimer
    ? totalDraftDowntime + localActiveDowntimeMinutes
    : currentMachineSharedDowntimeMinutes ?? totalDraftDowntime;
  const liveClockWorkMinutes =
    isEmployeeEntry && visibleWorkStartedAt
      ? getElapsedShiftWorkMinutes(visibleWorkDate || getTodayInputValue(), visibleWorkShift, employeeReportNow, visibleWorkStartedAt)
      : draft.workMinutes;
  const visibleWorkMinutes = isEmployeeEntry ? liveClockWorkMinutes : draft.workMinutes;
  const liveNormalMinutes = Math.max(liveClockWorkMinutes - visibleDowntimeMinutes, 0);
  const employeeEntryStartedAt = useMemo(
    () =>
      employeeDraftStartedAt
        ? new Date(employeeDraftStartedAt)
        : parseLocalDateTime(draft.recordDate || getTodayInputValue(), draft.recordTime || getCurrentTimeInputValue()),
    [draft.recordDate, draft.recordTime, employeeDraftStartedAt],
  );
  const employeeEntryElapsed = employeeEntryStartedAt
    ? formatElapsedTime(employeeReportNow.getTime() - employeeEntryStartedAt.getTime())
    : "-";
  const employeeWorkStartedDate = useMemo(() => parseStoredDateTime(employeeWorkStartedAt), [employeeWorkStartedAt]);
  const sharedWorkStartedDate = useMemo(() => parseStoredDateTime(sharedWorkStartedAt), [sharedWorkStartedAt]);
  const visibleWorkStartedDate = useMemo(() => parseStoredDateTime(visibleWorkStartedAt), [visibleWorkStartedAt]);
  const visibleWorkStartedUser = hasLocalWorkTimer ? session?.displayName || session?.username || "-" : currentMachineSharedStatus?.userName || "-";
  const currentMachineSharedWorkMinutes =
    currentMachineSharedStatus?.workStartedAt
      ? getElapsedShiftWorkMinutes(
          currentMachineSharedStatus.date || getTodayInputValue(),
          currentMachineSharedStatus.shift,
          employeeReportNow,
          currentMachineSharedStatus.workStartedAt,
        )
      : null;
  const employeeWorkElapsed = employeeWorkStartedDate
    ? formatElapsedTime(employeeReportNow.getTime() - employeeWorkStartedDate.getTime())
    : "-";
  const employeeWorkStartedLabel = employeeWorkStartedDate
    ? `${employeeWorkStartedDate.toLocaleDateString("th-TH")} ${formatClock(employeeWorkStartedDate)}`
    : "ยังไม่กดเริ่มงานจริง";
  const employeeDraftUpdatedLabel = employeeDraftUpdatedAt ? new Date(employeeDraftUpdatedAt).toLocaleString("th-TH") : "-";
  const employeeDraftTimeline = employeeDraftEvents.slice(0, 8);
  const visibleDowntimeFieldMinutes = (key: DowntimeKey) => {
    if (!isEmployeeEntry) return Number(draft[key] || 0);
    if (employeeActiveTimer?.key === key) return Number(draft[key] || 0);
    if (!currentMachineSharedStatus) return Number(draft[key] || 0);
    if (currentMachineSharedTimerKey === key && currentMachineSharedLiveMinutes !== null) return currentMachineSharedLiveMinutes;
    return Number(currentMachineSharedStatus[key] || 0);
  };
  const employeeOperatorName = session?.displayName || session?.username || "ไม่ระบุผู้กรอก";
  const employeeTimerEventsByKey = useMemo(() => {
    const grouped = new Map<EmployeeTimerKey, EmployeeDraftEvent[]>();
    employeeDraftEvents.forEach((event) => {
      if (!event.key) return;
      const list = grouped.get(event.key) ?? [];
      list.push(event);
      grouped.set(event.key, list);
    });
    return grouped;
  }, [employeeDraftEvents]);
  const employeeDowntimeDetails = useMemo(
    () =>
      downtimeFields
        .map((field) => ({
          ...field,
          lastPressed: downtimePressTimes[field.key],
          minutes: effectiveDowntimeValue(draft, field.key),
        }))
        .filter((field) => field.minutes > 0 || field.lastPressed),
    [draft, downtimePressTimes],
  );
  const findDuplicateForDraft = (targetDraft: EntryDraft, ignoredId?: string) => {
    if (!targetDraft.date || !targetDraft.shift || !targetDraft.machineId || !normalizeText(targetDraft.partNo)) return null;
    const matches = duplicateLogsByKey.get(duplicateEntryLookupKey(targetDraft));
    return matches?.find((log) => log.id !== ignoredId) ?? null;
  };
  const isDuplicateRemoteError = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error || "");
    return message.includes("รายการซ้ำ") || message.toLowerCase().includes("duplicate");
  };
  const applyProductToDraft = (product: ProductMaster, logs = allLogs, machine = currentMachine) => ({
    productName: product.productName,
    partNo: product.partNo,
    step: product.step,
    machineSpeed: inferMachineSpeed(product, logs, machine),
  });

  const loadProductDefaults = async (product: ProductMaster, machine: Machine) => {
    if (!remoteEnabled) return;
    const cacheKey = [machine.name, product.productName, product.partNo, product.step || "-"].map(normalizeText).join("::");
    const applyDefaults = (defaults: ProductDefaults) => {
      setDraft((prev) => {
        const sameProduct =
          prev.machineId === machine.id &&
          normalizeText(prev.productName) === normalizeText(product.productName) &&
          normalizeText(prev.partNo) === normalizeText(product.partNo) &&
          normalizeText(prev.step || "-") === normalizeText(product.step || "-");
        if (!sameProduct) return prev;
        const minutesPerSlot = Number(defaults.minutesPerSlot || prev.minutesPerSlot || defaultMinutesPerSlot);
        return {
          ...prev,
          machineSpeed: Number(defaults.machineSpeed || 0) > 0 ? roundNumber(Number(defaults.machineSpeed)) : prev.machineSpeed,
          cavityQty: Number(defaults.cavityQty || 0) > 0 ? roundNumber(Number(defaults.cavityQty)) : prev.cavityQty,
          minutesPerSlot,
          timeSlots: slotsFromMinutes(prev.workMinutes, minutesPerSlot),
        };
      });
    };
    const cachedDefaults = productDefaultsCache.current.get(cacheKey);
    if (cachedDefaults) {
      applyDefaults(cachedDefaults);
      return;
    }
    try {
      const defaults = await fetchProductDefaults({
        machineName: machine.name,
        productName: product.productName,
        partNo: product.partNo,
        step: product.step || "-",
      });
      productDefaultsCache.current.set(cacheKey, defaults);
      applyDefaults(defaults);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "โหลดความเร็วจาก Google Sheet ไม่สำเร็จ");
    }
  };

  const recordEmployeeDraftEvent = (
    label: string,
    value?: string,
    details: Partial<Omit<EmployeeDraftEvent, "id" | "label" | "value">> = {},
  ) => {
    if (!isEmployeeEntry) return;
    const now = new Date();
    const { at = now.toISOString(), ...eventDetails } = details;
    const event: EmployeeDraftEvent = {
      at,
      id: `evt-${now.getTime()}-${Math.random().toString(16).slice(2)}`,
      label,
      value,
      ...eventDetails,
      user: eventDetails.user || employeeOperatorName,
    };
    setEmployeeDraftUpdatedAt(event.at);
    employeeDraftEventsRef.current = [event, ...employeeDraftEventsRef.current].slice(0, 30);
    setEmployeeDraftEvents(employeeDraftEventsRef.current);
  };

  const clearEmployeeActiveTimer = () => {
    setEmployeeActiveTimer(null);
    employeeActiveTimerRef.current = null;
  };

  const hasEmployeeStoredDraftActivity = (stored: StoredEmployeeDraft) =>
    Boolean(stored.workStartedAt || stored.activeTimer || (Array.isArray(stored.entryEvents) && stored.entryEvents.length > 0));

  const readEmployeeStoredDraft = (machineId: string) => {
    const raw = window.localStorage.getItem(getEmployeeDraftStorageKey(machineId));
    if (!raw) return null;
    try {
      const stored = JSON.parse(raw) as StoredEmployeeDraft;
      if (!stored?.draft || !hasEmployeeStoredDraftActivity(stored)) return null;
      return stored;
    } catch {
      window.localStorage.removeItem(getEmployeeDraftStorageKey(machineId));
      return null;
    }
  };

  const getEmployeeSubmitSnapshot = (stored?: StoredEmployeeDraft | null) => {
    const currentDraft = draftRef.current;
    const isCurrentMachine = Boolean(employeeMachineSelected && stored?.draft?.machineId === currentDraft.machineId);
    if (!stored) {
      return {
        activeTimer: employeeActiveTimerRef.current,
        draft: currentDraft,
        entryEvents: employeeDraftEventsRef.current,
        entryUser: session?.displayName || session?.username || "",
        workStartedAt: employeeWorkStartedAt,
      };
    }

    if (!isCurrentMachine) {
      return {
        activeTimer: stored.activeTimer ?? null,
        draft: stored.draft,
        entryEvents: Array.isArray(stored.entryEvents) ? stored.entryEvents : [],
        entryUser: (Array.isArray(stored.entryEvents) ? stored.entryEvents.find((event) => event.user)?.user : "") || session?.displayName || session?.username || "",
        workStartedAt: stored.workStartedAt || "",
      };
    }

    return {
      activeTimer: employeeActiveTimerRef.current ?? stored.activeTimer ?? null,
      draft: { ...stored.draft, ...currentDraft },
      entryEvents: employeeDraftEventsRef.current.length > 0 ? employeeDraftEventsRef.current : Array.isArray(stored.entryEvents) ? stored.entryEvents : [],
      entryUser: session?.displayName || session?.username || "",
      workStartedAt: employeeWorkStartedAt || stored.workStartedAt || "",
    };
  };

  const refreshEmployeeDraftMachineIds = () => {
    const draftsByMachineId = new Map<string, StoredEmployeeDraft>();
    const ids = machines
      .filter((machine) => {
        const key = getEmployeeDraftStorageKey(machine.id);
        const raw = window.localStorage.getItem(key);
        if (!raw) return false;
        try {
          const stored = JSON.parse(raw) as StoredEmployeeDraft;
          const hasActivity = Boolean(stored?.draft) && hasEmployeeStoredDraftActivity(stored);
          if (!hasActivity) window.localStorage.removeItem(key);
          else draftsByMachineId.set(machine.id, stored);
          return hasActivity;
        } catch {
          window.localStorage.removeItem(key);
          return false;
        }
      })
      .map((machine) => machine.id);
    setEmployeeDraftMachineIds(new Set(ids));
    setEmployeeStoredDraftByMachineId(draftsByMachineId);
  };

  useEffect(() => {
    refreshEmployeeDraftMachineIds();
  }, []);

  const loadEmployeeStoredDraftForMachine = (machineId: string) => {
    const raw = window.localStorage.getItem(getEmployeeDraftStorageKey(machineId));
    if (!raw) return false;
    try {
      const stored = JSON.parse(raw) as StoredEmployeeDraft;
      if (!stored?.draft) return false;
      if (!hasEmployeeStoredDraftActivity(stored)) {
        window.localStorage.removeItem(getEmployeeDraftStorageKey(machineId));
        refreshEmployeeDraftMachineIds();
        return false;
      }
      const savedDate = stored.draft.date || getTodayInputValue();
      const minutesPerSlot = stored.draft.minutesPerSlot || defaultMinutesPerSlot;
      const workMinutes = clampWorkMinutes(stored.draft.workMinutes);
      const timeSlots = slotsFromMinutes(workMinutes, minutesPerSlot);
      const storedLastSeenAt = parseStoredDateTime(stored.savedAt || stored.entryUpdatedAt);
      const canResumeLiveDraft =
        Boolean(storedLastSeenAt) && Date.now() - storedLastSeenAt!.getTime() <= employeeStoredDraftResumeMaxAgeMs;
      const restoredActiveTimer = canResumeLiveDraft ? stored.activeTimer ?? null : null;
      const restoredWorkStartedAt = canResumeLiveDraft ? stored.workStartedAt || "" : "";
      const storedBaseDraft = removeAutomaticBreakMinutes({
        ...stored.draft,
        date: savedDate,
        minutesPerSlot,
        shiftStartAt: shiftStartAt(savedDate, stored.draft.shift),
        shiftEndAt: shiftEndAt(savedDate, stored.draft.shift),
        timeSlots,
        workMinutes,
      });
      const storedActiveDraft =
        restoredActiveTimer && restoredActiveTimer.key !== "work"
          ? applyEmployeeTimerElapsed(storedBaseDraft, restoredActiveTimer)
          : storedBaseDraft;
      setDraft(restoredWorkStartedAt ? applyShiftClockRuntime(storedActiveDraft, new Date(), restoredWorkStartedAt) : storedActiveDraft);
      setDateManuallyEdited(true);
      setProductSearch("");
      setDowntimePressTimes({});
      setEmployeeDraftActive(true);
      setEmployeeDraftStartedAt(stored.entryStartedAt || parseLocalDateTime(stored.draft.recordDate || getTodayInputValue(), stored.draft.recordTime || getCurrentTimeInputValue())?.toISOString() || "");
      setEmployeeDraftUpdatedAt(stored.entryUpdatedAt || stored.savedAt || "");
      employeeDraftEventsRef.current = Array.isArray(stored.entryEvents) ? stored.entryEvents : [];
      setEmployeeDraftEvents(employeeDraftEventsRef.current);
      setEmployeeWorkStartedAt(restoredWorkStartedAt);
      setEmployeeActiveTimer(restoredActiveTimer);
      employeeActiveTimerRef.current = restoredActiveTimer;
      if (stored.savedAt) setEmployeeDraftSavedAt(new Date(stored.savedAt).toLocaleString("th-TH"));
      if (canResumeLiveDraft) {
        publishEmployeeMachineStatus({ ...stored, activeTimer: restoredActiveTimer, workStartedAt: restoredWorkStartedAt });
      }
      return true;
    } catch {
      window.localStorage.removeItem(getEmployeeDraftStorageKey(machineId));
      refreshEmployeeDraftMachineIds();
      return false;
    }
  };

  const selectMachine = (machineId: string) => {
    const machine = machines.find((item) => item.id === machineId) ?? defaultMachine;
    const nextProduct = canonicalProducts.find((product) => product.machineId === machine.id) ?? defaultProduct;
    recordEmployeeDraftEvent("เปลี่ยนเครื่อง", machine.name);
    setProductSearch("");
    setEmployeeWorkStartedAt("");
    clearEmployeeActiveTimer();
    setDraft((prev) => ({
      ...prev,
      machineId: machine.id,
      ...applyProductToDraft(nextProduct, allLogs, machine),
      workMinutes: clampWorkMinutes(machine.capacityMinutes),
      timeSlots: slotsFromMinutes(machine.capacityMinutes, prev.minutesPerSlot),
    }));
    void loadProductDefaults(nextProduct, machine);
  };

  const openEmployeeMachineEntry = useCallback((machineId: string) => {
    if (employeeMachineSelected && employeeDraftActive) writeEmployeeStoredDraft(draft);
    window.localStorage.setItem(EMPLOYEE_SELECTED_MACHINE_KEY, machineId);
    if (!loadEmployeeStoredDraftForMachine(machineId)) {
      const machine = machines.find((item) => item.id === machineId) ?? defaultMachine;
      const nextProduct = canonicalProducts.find((product) => product.machineId === machine.id) ?? defaultProduct;
      const nextDraft = createEmptyDraft(machine, nextProduct);
      const preparedDraft = {
        ...nextDraft,
        ...applyProductToDraft(nextProduct, allLogs, machine),
      };
      refreshEmployeeDraftMachineIds();
      setDraft(preparedDraft);
      setDateManuallyEdited(false);
      setProductSearch("");
      setDowntimePressTimes({});
      setEmployeeDraftSavedAt("");
      setEmployeeDraftActive(false);
      setEmployeeDraftStartedAt("");
      setEmployeeDraftUpdatedAt("");
      employeeDraftEventsRef.current = [];
      setEmployeeDraftEvents([]);
      setEmployeeWorkStartedAt("");
      clearEmployeeActiveTimer();
      void loadProductDefaults(nextProduct, machine);
    }
    setEmployeeMachineSelected(true);
    setProductSearch("");
    setStatus(`เลือกเครื่อง ${machines.find((machine) => machine.id === machineId)?.name ?? machineId} สำหรับกรอกยอดพนักงาน`);
  }, [allLogs, canonicalProducts, draft, employeeDraftActive, employeeMachineSelected, machines]);

  const returnToEmployeeMachineMenu = () => {
    window.localStorage.removeItem(EMPLOYEE_SELECTED_MACHINE_KEY);
    setEmployeeMachineSelected(false);
  };

  useEffect(() => {
    if (employeeSelectedMachineRestoredRef.current || tab !== "employeeEntry" || employeeMachineSelected) return;
    const storedMachineId = window.localStorage.getItem(EMPLOYEE_SELECTED_MACHINE_KEY);
    if (!storedMachineId) return;
    if (!machines.some((machine) => machine.id === storedMachineId)) {
      if (machines.length > 0) window.localStorage.removeItem(EMPLOYEE_SELECTED_MACHINE_KEY);
      return;
    }
    employeeSelectedMachineRestoredRef.current = true;
    openEmployeeMachineEntry(storedMachineId);
  }, [employeeMachineSelected, machines, openEmployeeMachineEntry, tab]);

  const updateProductField = (key: ProductFieldKey, value: string) => {
    const matchedProduct = findMatchingProduct(machineProductChoices, key, value, draft);
    const productFieldLabels: Record<ProductFieldKey, string> = {
      partNo: "แก้ Part No.",
      productName: "แก้รุ่น",
      step: "แก้ Step",
    };
    recordEmployeeDraftEvent(productFieldLabels[key], matchedProduct ? `${matchedProduct.productName} / ${matchedProduct.partNo}` : value || "-");

    setDraft((prev) =>
      matchedProduct
        ? {
            ...prev,
            ...applyProductToDraft(matchedProduct),
            ...clearProductionOrderSelection,
          }
        : {
            ...prev,
            [key]: value,
            ...clearProductionOrderSelection,
          },
    );
    if (matchedProduct) void loadProductDefaults(matchedProduct, currentMachine);
  };

  const selectProductionOrder = (order: ProductionOrder) => {
    if (PRODUCTION_ORDER_WRITEBACK_ENABLED && !canManageProductionOrders && !hasProductionOrderSequence(order)) {
      setProblemDialog({
        title: "ยังไม่ได้จัดลำดับผลิต",
        message: "กรุณาให้ Administrator หรือ Planing จัดลำดับออเดอร์ก่อน ฝ่ายผลิตจึงจะเลือกออเดอร์นี้ได้",
      });
      return;
    }
    const matchedProduct =
      machineProductChoices.find(
        (product) =>
          normalizeText(product.productName) === normalizeText(order.productName) &&
          normalizeText(product.partNo) === normalizeText(order.partNo),
      ) || null;
    recordEmployeeDraftEvent("เลือก Order รอผลิต", `${order.productName || "-"} / ${order.partNo || "-"}`);
    setProductSearch("");
    setDraft((prev) => {
      const nextDraft = {
        ...prev,
        ...(matchedProduct ? applyProductToDraft(matchedProduct) : {}),
        productName: order.productName || matchedProduct?.productName || prev.productName,
        partNo: order.partNo || matchedProduct?.partNo || prev.partNo,
        step: order.step || matchedProduct?.step || prev.step || "-",
        materialOfProduction: order.rmNo || prev.materialOfProduction || "",
        productionOrderRowNumber: order.rowNumber,
        productionOrderNo: order.orderNo || "",
        productionOrderQty: Number(order.orderQty || 0),
        note: prev.note.trim()
          ? `${prev.note.trim()}\nOrder ${order.orderNo || "-"}`
          : `Order ${order.orderNo || "-"}`,
      };
      return nextDraft;
    });
    if (matchedProduct) void loadProductDefaults(matchedProduct, currentMachine);
  };

  const saveProductionOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!PRODUCTION_ORDER_SHEET_ENABLED) {
      setProductionOrders([]);
      setProductionOrdersError("");
      setProductionOrderForm(emptyProductionOrderForm);
      return;
    }
    if (!PRODUCTION_ORDER_WRITEBACK_ENABLED) {
      setProductionOrdersError("");
      setStatus("ออเดอร์อ่านจาก Google Sheet ต้นทางเท่านั้น กรุณาแก้ไขในไฟล์ออเดอร์โดยตรง");
      return;
    }
    if (!canManageProductionOrders) {
      setProblemDialog({ title: "ไม่มีสิทธิ์แก้ไขออเดอร์", message: "อนุญาตเฉพาะ Administrator และ Planing เท่านั้น" });
      return;
    }
    const requestedSequence = Number(productionOrderForm.no.replace(/[^\d.-]/g, "")) || 0;
    const orderUpdater = session?.displayName || session?.username || "";
    const orderPayload: ProductionOrder = {
      rowNumber: productionOrderForm.rowNumber,
      machineId: currentMachine.id,
      machineName: currentMachine.name,
      no: productionOrderForm.no.trim(),
      orderNo: productionOrderForm.orderNo.trim(),
      productName: productionOrderForm.productName.trim(),
      partNo: productionOrderForm.partNo.trim(),
      rmNo: productionOrderForm.rmNo.trim(),
      orderQty: Number(productionOrderForm.orderQty.replace(/,/g, "")) || 0,
      dueDate: productionOrderForm.dueDate.trim(),
      shift: productionOrderForm.shift.trim(),
      status: productionOrderForm.status.trim(),
      unit: "pcs",
      updatedBy: orderUpdater,
    };
    setSavingProductionOrder(true);
    try {
      const savedOrder = requestedSequence > 0 ? await reorderProductionOrder(orderPayload) : await upsertProductionOrder(orderPayload);
      const orders = await fetchProductionOrders({ machineId: currentMachine.id, machineName: currentMachine.name });
      setProductionOrders(orders);
      fetchProductionOrderSummaries()
        .then((summaries) => setMachineOrderSummaries(summaries.filter(isVisibleOrderSummary)))
        .catch(() => undefined);
      setProductionOrderForm(emptyProductionOrderForm);
      setSuccessDialog({
        title: productionOrderForm.rowNumber ? "แก้ไขออเดอร์แล้ว" : "เพิ่มออเดอร์แล้ว",
        message: `บันทึก Order ${savedOrder.orderNo || "-"} ลง Google Sheet ของเครื่อง ${currentMachine.name} แล้ว`,
      });
    } catch (error) {
      setProblemDialog({
        title: "บันทึกออเดอร์ไม่สำเร็จ",
        message: error instanceof Error ? error.message : "ไม่สามารถบันทึกออเดอร์ลง Google Sheet ได้",
      });
    } finally {
      setSavingProductionOrder(false);
    }
  };

  const handleNumber = (key: keyof EntryDraft, value: string) => {
    const nextValue = Math.max(Number(value) || 0, 0);
    const numberLabels: Partial<Record<keyof EntryDraft, string>> = {
      cavityQty: "แก้จำนวนคาวิตี้",
      goodQty: "แก้ Good quantity",
      machineSpeed: "แก้ความเร็วเครื่องจักร",
      ngQty: "แก้ NG quantity",
      testQty: "แก้ Test",
    };
    if (numberLabels[key]) recordEmployeeDraftEvent(numberLabels[key], formatRate(nextValue));
    setDraft((prev) => ({ ...prev, [key]: nextValue }));
  };

  const updateWorkMinutes = (value: string) => {
    const workMinutes = clampWorkMinutes(toPositiveNumber(value));
    setDraft((prev) => ({
      ...prev,
      workMinutes,
      timeSlots: prev.minutesPerSlot > 0 ? slotsFromMinutes(workMinutes, prev.minutesPerSlot) : prev.timeSlots,
    }));
  };

  const updateTimeSlots = (value: string) => {
    const rawTimeSlots = toPositiveNumber(value);
    recordEmployeeDraftEvent("แก้จำนวนช่องเวลา", `${formatRate(rawTimeSlots)} ช่อง`);
    setDraft((prev) => ({
      ...prev,
      timeSlots: clampTimeSlots(rawTimeSlots, prev.minutesPerSlot),
    }));
  };

  const updateMinutesPerSlot = (value: string) => {
    const minutesPerSlot = toPositiveNumber(value);
    recordEmployeeDraftEvent("แก้นาที/ช่อง", `${formatRate(minutesPerSlot)} นาที`);
    setDraft((prev) => ({
      ...prev,
      minutesPerSlot,
      timeSlots: slotsFromMinutes(prev.workMinutes, minutesPerSlot),
    }));
  };

  const updateDowntimeMinutes = (key: keyof typeof downtimeExcelCodes, value: string) => {
    const minutes = toPositiveNumber(value);
    setDraft((prev) => ({
      ...prev,
      [key]: roundMinuteValue(minutes),
    }));
  };

  const pressEmployeeWorkStart = () => {
    const now = new Date();
    const pressedDate = getTodayInputValue();
    const pressedTime = getCurrentTimeInputValue();
    const startedAt = now.toISOString();
    const noteLine = `[${pressedDate} ${pressedTime}] A เริ่มงานจริง`;
    setEmployeeWorkStartedAt(startedAt);
    recordEmployeeDraftEvent("A เริ่มงานจริง", `${pressedDate} ${pressedTime}`);
    setDraft((prev) =>
      applyShiftClockRuntime(
        {
          ...prev,
          note: prev.note.trim() ? `${prev.note.trim()}\n${noteLine}` : noteLine,
        },
        now,
        startedAt,
      ),
    );
    setStatus(`บันทึกเวลาเริ่มงานจริง A เวลา ${pressedTime}`);
  };

  const pressEmployeeDowntime = (key: DowntimeKey) => {
    if (false && !employeeWorkStartedAt) {
      const message = "";
      setStatus(message);
      setProblemDialog({ title: "", message });
      return;
    }
    const pressedDate = getTodayInputValue();
    const pressedTime = getCurrentTimeInputValue();
    const field = downtimeFields.find((item) => item.key === key);
    const minutesPerPress = draft.minutesPerSlot || defaultMinutesPerSlot;
    recordEmployeeDraftEvent(`กด ${field?.label ?? key}`, `+${formatRate(minutesPerPress)} นาที`);
    setDowntimePressTimes((prev) => ({ ...prev, [key]: pressedTime }));
    setDraft((prev) => {
      const minutesPerSlot = prev.minutesPerSlot || defaultMinutesPerSlot;
      const nextMinutes = roundNumber(Number(prev[key] || 0) + minutesPerSlot);
      const noteLine = `[${pressedDate} ${pressedTime}] ${field?.label ?? key} +${formatRate(minutesPerSlot)} นาที`;
      return {
        ...prev,
        [key]: nextMinutes,
        note: prev.note.trim() ? `${prev.note.trim()}\n${noteLine}` : noteLine,
      };
    });
    setStatus(`บันทึกเวลาหยุด ${field?.label ?? key} เวลา ${pressedTime}`);
  };

  const switchEmployeeTimerRealtime = (key: EmployeeTimerKey, label: string) => {
    if (!canPressEmployeeTimerForRole(session?.role, key)) {
      const message = `Role ${employeeRoleLabel(session?.role || "production")} ไม่มีสิทธิ์กดหัวข้อ ${getEmployeeTimerExcelCode(key) || ""} ${label}`;
      setStatus(message);
      setProblemDialog({ title: "ไม่มีสิทธิ์กดหัวข้อนี้", message });
      return false;
    }
    const activeTimer = employeeActiveTimerRef.current;
    if (activeTimer?.key === key) {
      const message = `${label} กำลังนับเวลาอยู่แล้ว ไม่ต้องกดซ้ำ`;
      setStatus(message);
      setSuccessDialog({ title: "กำลังนับอยู่แล้ว", message });
      return false;
    }
    const now = new Date();
    const pressedDate = getTodayInputValue();
    const pressedTime = getCurrentTimeInputValue();
    const startedAt = now.toISOString();
    setPendingEmployeeTimerReason("");
    setPendingEmployeeTimer({ key, label, pressedDate, pressedTime, startedAt });
    return true;
  };

  const getEmployeeTimerLabel = (key: EmployeeTimerKey) => {
    if (key === "work") return "A การทำงาน / เริ่มงานจริง";
    return downtimeFields.find((field) => field.key === key)?.label ?? key;
  };

  const getEmployeeTimerDuration = (timer: EmployeeActiveTimer, endedAt: Date) =>
    getElapsedShiftWorkMinutes(draft.date || getTodayInputValue(), draft.shift, endedAt, timer.originalStartedAt ?? timer.startedAt);

  const getEmployeeTimerDurationForDraft = (
    targetDraft: EntryDraft,
    _key: EmployeeTimerKey,
    startedAt: string,
    endedAt: Date,
  ) => getElapsedShiftWorkMinutes(targetDraft.date || getTodayInputValue(), targetDraft.shift, endedAt, startedAt);

  const buildEmployeeButtonDetails = (
    targetDraft: EntryDraft,
    events: EmployeeDraftEvent[],
    submittedAt: Date,
    activeTimer: EmployeeActiveTimer | null,
  ) => {
    const grouped = new Map<string, EmployeeDraftEvent>();
    events
      .filter((event) => event.key && event.startedAt)
      .forEach((event) => {
        const key = `${event.key}::${event.startedAt}`;
        const current = grouped.get(key);
        if (!current) {
          grouped.set(key, { ...event });
          return;
        }
        grouped.set(key, {
          ...current,
          endedAt: event.endedAt || current.endedAt,
          durationMinutes: typeof event.durationMinutes === "number" ? event.durationMinutes : current.durationMinutes,
          reason: event.reason || current.reason,
          user: event.user || current.user,
        });
      });

    if (activeTimer) {
      const startedAt = activeTimer.originalStartedAt ?? activeTimer.startedAt;
      const key = `${activeTimer.key}::${startedAt}`;
      const current = grouped.get(key);
      grouped.set(key, {
        ...(current ?? {
          at: startedAt,
          id: `submit-${key}`,
          key: activeTimer.key,
          label: getEmployeeTimerLabel(activeTimer.key),
          reason: getEmployeeTimerLabel(activeTimer.key),
          startedAt,
          user: employeeOperatorName,
        }),
        endedAt: submittedAt.toISOString(),
        durationMinutes: getEmployeeTimerDurationForDraft(targetDraft, activeTimer.key, startedAt, submittedAt),
      });
    }

    const rows = Array.from(grouped.values()).sort((left, right) => String(left.startedAt || left.at).localeCompare(String(right.startedAt || right.at)));
    return rows
      .map((event) => {
        const code = getEmployeeTimerExcelCode(event.key);
        const started = parseStoredDateTime(event.startedAt);
        const ended = parseStoredDateTime(event.endedAt);
        const duration =
          typeof event.durationMinutes === "number"
            ? event.durationMinutes
            : started && ended && event.key
              ? getEmployeeTimerDurationForDraft(targetDraft, event.key, event.startedAt || started.toISOString(), ended)
              : null;
        return [
          code ? `${code} ${event.reason || event.label}` : event.reason || event.label,
          `ผู้กด: ${event.user || employeeOperatorName}`,
          `เริ่ม: ${started ? formatThailandDateTime(started) : "-"}`,
          `จบ: ${ended ? formatThailandDateTime(ended) : "-"}`,
          `ใช้เวลา: ${duration === null ? "-" : formatDurationMinutes(duration)}`,
        ].join(" | ");
      })
      .join("\n");
  };

  const getEmployeeTimerNotificationRoles = (key: EmployeeTimerKey): AppRole[] => {
    const code = getEmployeeTimerExcelCode(key);
    const roles = new Set<AppRole>();
    if (code === "C") {
      roles.add("qc");
      return Array.from(roles);
    }
    roles.add("production");
    if (code === "D") roles.add("technician");
    if (code === "E") roles.add("tooling_repair");
    return Array.from(roles);
  };

  const publishRoleNotificationForTimer = (key: EmployeeTimerKey, label: string, targetDraft: EntryDraft, pressedTime: string) => {
    if (!remoteEnabled || !session) return;
    const code = getEmployeeTimerExcelCode(key);
    const machineName = machines.find((machine) => machine.id === targetDraft.machineId)?.name || targetDraft.machineId;
    const message = `${code || "-"} ${label} | ${machineName} | ${targetDraft.productName || "-"} / ${targetDraft.partNo || "-"} | ${pressedTime}`;
    void createRoleNotification({
      targetRoles: getEmployeeTimerNotificationRoles(key),
      sourceRole: session.role,
      sourceUser: session.displayName || session.username,
      machineId: targetDraft.machineId,
      machineName,
      buttonCode: code,
      buttonLabel: label,
      message,
    }).catch(() => undefined);
  };

  const confirmEmployeeTimer = () => {
    if (!pendingEmployeeTimer) return;
    const { key, label, pressedDate, pressedTime, startedAt } = pendingEmployeeTimer;
    const reasonRequired = employeeTimerRequiresReason(key);
    const typedReason = pendingEmployeeTimerReason.trim();
    if (reasonRequired && !typedReason) {
      setProblemDialog({ title: "กรุณากรอกเหตุผล", message: `หัวข้อ ${getEmployeeTimerExcelCode(key)} ${label} ต้องระบุเหตุผลก่อนยืนยัน` });
      return;
    }
    const eventReason = reasonRequired ? `${label} - ${typedReason}` : label;
    const activeTimer = employeeActiveTimerRef.current;
    const isFirstEmployeeEntry = !employeeWorkStartedAt;
    const now = parseStoredDateTime(startedAt) ?? new Date();
    const noteLine = `[${pressedDate} ${pressedTime}] เริ่ม ${label}`;
    if (activeTimer) {
      const previousLabel = getEmployeeTimerLabel(activeTimer.key);
      const previousStartedAt = activeTimer.originalStartedAt ?? activeTimer.startedAt;
      const previousStart = parseStoredDateTime(previousStartedAt);
      const previousStartTime = previousStart ? formatClock(previousStart) : "-";
      recordEmployeeDraftEvent(`จบ ${previousLabel}`, `${previousStartTime} - ${pressedTime}`, {
        at: startedAt,
        key: activeTimer.key,
        reason: previousLabel,
        startedAt: previousStartedAt,
        endedAt: startedAt,
        durationMinutes: getEmployeeTimerDuration(activeTimer, now),
      });
    }
    const nextTimer = { key, startedAt, originalStartedAt: startedAt };
    const workStart = employeeWorkStartedAt || startedAt;
    const finalizedDraft = activeTimer && activeTimer.key !== "work" ? applyEmployeeTimerElapsed(draft, activeTimer, now) : draft;
    const runtimeDraft = applyShiftClockRuntime(finalizedDraft, now, workStart);
    const nextDraft = {
      ...runtimeDraft,
      recordDate: isFirstEmployeeEntry ? pressedDate : runtimeDraft.recordDate || pressedDate,
      recordTime: isFirstEmployeeEntry ? pressedTime : runtimeDraft.recordTime || pressedTime,
      note: runtimeDraft.note.trim() ? `${runtimeDraft.note.trim()}\n${noteLine}` : noteLine,
    };
    setEmployeeActiveTimer(nextTimer);
    employeeActiveTimerRef.current = nextTimer;
    const entryStartedAt = isFirstEmployeeEntry ? startedAt : employeeDraftStartedAt || startedAt;
    if (isFirstEmployeeEntry || !employeeDraftStartedAt) setEmployeeDraftStartedAt(startedAt);
    setEmployeeDraftActive(true);
    recordEmployeeDraftEvent(`เริ่ม ${label}`, `${pressedDate} ${pressedTime}`, {
      at: startedAt,
      key,
      reason: eventReason,
      startedAt,
    });
    if (!employeeWorkStartedAt) setEmployeeWorkStartedAt(startedAt);
    const entryEventsSnapshot = employeeDraftEventsRef.current;
    const stored = persistEmployeeStoredDraft(buildEmployeeStoredDraft(nextDraft, !employeeDraftActive, {
      activeTimer: nextTimer,
      entryEvents: entryEventsSnapshot,
      entryStartedAt,
      entryUpdatedAt: startedAt,
      workStartedAt: workStart,
    }));
    setDraft(stored.draft);
    setEmployeeDraftUpdatedAt(stored.entryUpdatedAt || startedAt);
    publishEmployeeMachineStatus(stored);
    publishRoleNotificationForTimer(key, label, stored.draft, pressedTime);
    setEmployeeDraftSavedAt(new Date(stored.savedAt).toLocaleString("th-TH"));
    if (key !== "work") setDowntimePressTimes((prev) => ({ ...prev, [key]: pressedTime }));
    setStatus(`บันทึกเวลา ${label} เริ่ม ${pressedTime}`);
    setPendingEmployeeTimerReason("");
    setPendingEmployeeTimer(null);
    setSuccessDialog({ title: "การกรอกสำเร็จ", message: `บันทึกเวลา ${label} เวลา ${pressedTime} แล้ว` });
    setStatus(`บันทึกร่าง ${label} เวลา ${pressedTime} แล้ว ยังไม่ส่ง Google Sheet จนกว่าจะกดส่งยอดบันทึก`);
    setSuccessDialog({ title: "บันทึกร่างสำเร็จ", message: `บันทึกร่าง ${label} เวลา ${pressedTime} แล้ว ยังไม่ส่งยอดจนกว่าจะกดส่งยอดบันทึก` });
  };

  const pressEmployeeWorkStartRealtime = () => {
    switchEmployeeTimerRealtime("work", "A การทำงาน / เริ่มงานจริง");
  };

  const pressEmployeeDowntimeRealtime = (key: DowntimeKey) => {
    if (false && !employeeWorkStartedAt) {
      const message = "";
      setStatus(message);
      setProblemDialog({ title: "", message });
      return;
    }
    const pressedTime = getCurrentTimeInputValue();
    const field = downtimeFields.find((item) => item.key === key);
    switchEmployeeTimerRealtime(key, field?.label ?? key);
  };

  const resetDraft = (options: { clearProduct?: boolean } = {}) => {
    const product = canonicalProducts.find((item) => item.machineId === draft.machineId) ?? defaultProduct;
    const nextDraft = createEmptyDraft(currentMachine, product);
    setDraft(
      options.clearProduct
        ? {
            ...nextDraft,
            cavityQty: 0,
            machineSpeed: 0,
            materialOfProduction: "",
            partNo: "",
            productName: "",
            step: "-",
          }
        : {
            ...nextDraft,
            ...applyProductToDraft(product),
          },
    );
    setEditingLog(null);
    setDateManuallyEdited(false);
    setProductSearch("");
    setDowntimePressTimes({});
    window.localStorage.removeItem(getEmployeeDraftStorageKey(draft.machineId));
    window.localStorage.removeItem(EMPLOYEE_DRAFT_KEY);
    refreshEmployeeDraftMachineIds();
    setEmployeeDraftSavedAt("");
    setEmployeeDraftActive(false);
    setEmployeeDraftStartedAt("");
    setEmployeeDraftUpdatedAt("");
    employeeDraftEventsRef.current = [];
    setEmployeeDraftEvents([]);
    setEmployeeWorkStartedAt("");
    clearEmployeeActiveTimer();
    if (!options.clearProduct) void loadProductDefaults(product, currentMachine);
  };

  const editLog = (log: ProductionLog) => {
    const nextDraft = draftFromLog(log);
    const minutesPerSlot = nextDraft.minutesPerSlot || defaultMinutesPerSlot;
    setDraft({
      ...nextDraft,
      timeSlots: nextDraft.timeSlots || slotsFromMinutes(nextDraft.workMinutes, minutesPerSlot),
      minutesPerSlot,
    });
    setEditingLog(log);
    setDateManuallyEdited(true);
    setProductSearch("");
    setDowntimePressTimes({});
    setTab("entry");
    setStatus(`กำลังแก้ไขรายการ ${log.machineName} วันที่ ${log.date}`);
  };

  const getMissingSaveFields = (targetDraft = draft) =>
    [
      { label: "Good quantity / จำนวนงานดี", value: targetDraft.goodQty },
      { label: "ความเร็วเครื่องจักร", value: targetDraft.machineSpeed },
      { label: "จำนวนคาวิตี้", value: targetDraft.cavityQty },
    ]
      .filter((field) => Number(field.value || 0) <= 0)
      .map((field) => field.label);

  const getMissingEmployeeDraftFields = () =>
    getMissingSaveFields(draft).filter((label) => !label.startsWith("Good quantity"));

  const showMissingSaveFields = (missingFields: string[]) => {
    const message = `กรุณากรอก ${missingFields.join(", ")} ให้มากกว่า 0 ก่อนบันทึก`;
    setStatus(message);
    setProblemDialog({ title: "กรอกข้อมูลไม่ครบ", message });
  };

  const clearEmployeeStoredDraft = (machineId = draft.machineId) => {
    const clearedAt = new Date().toISOString();
    employeeClearedMachineAtRef.current = { ...employeeClearedMachineAtRef.current, [machineId]: clearedAt };
    window.localStorage.removeItem(getEmployeeDraftStorageKey(machineId));
    window.localStorage.removeItem(EMPLOYEE_DRAFT_KEY);
    setEmployeeClearedMachineAt((items) => ({ ...items, [machineId]: clearedAt }));
    if (remoteEnabled) {
      setEmployeeSharedMachineStatuses((items) => {
        const next = items.filter((item) => item.machineId !== machineId);
        employeeStatusesSignatureRef.current = getEmployeeStatusesSignature(next);
        return next;
      });
      void clearEmployeeMachineStatus(machineId, clearedAt).catch(() => undefined);
    }
    refreshEmployeeDraftMachineIds();
    if (machineId !== draft.machineId) return;
    setEmployeeDraftSavedAt("");
    setEmployeeDraftActive(false);
    setEmployeeDraftStartedAt("");
    setEmployeeDraftUpdatedAt("");
    employeeDraftEventsRef.current = [];
    setEmployeeDraftEvents([]);
    setEmployeeWorkStartedAt("");
    clearEmployeeActiveTimer();
  };

  const publishEmployeeMachineStatus = (stored: StoredEmployeeDraft) => {
    if (!remoteEnabled) return;
    const clearedAt = parseStoredDateTime(employeeClearedMachineAtRef.current[stored.draft.machineId]);
    const storedUpdatedAt = parseStoredDateTime(stored.savedAt || stored.entryUpdatedAt);
    if (clearedAt && storedUpdatedAt && storedUpdatedAt.getTime() <= clearedAt.getTime()) return;
    const expiresAt = parseStoredDateTime(stored.shiftEndAt || stored.draft.shiftEndAt)?.toISOString() || stored.shiftEndAt || stored.draft.shiftEndAt || "";
    const machineName = machines.find((machine) => machine.id === stored.draft.machineId)?.name || stored.draft.machineId;
    const downtimeMinutes = roundMinuteValue(totalDowntime(stored.draft));
    const statusWorkMinutes = clampWorkMinutes(stored.draft.workMinutes);
    const activeTimerStartedAt = stored.activeTimer?.originalStartedAt || stored.activeTimer?.startedAt || "";
    const activeTimerBaseAt = stored.activeTimer ? stored.savedAt : "";
    const activeTimerBaseMinutes = stored.activeTimer
      ? stored.activeTimer.key === "work"
        ? statusWorkMinutes
        : roundMinuteValue(Number(stored.draft[stored.activeTimer.key as DowntimeKey] || 0))
      : 0;
    const buttonDetails = buildEmployeeButtonDetails(stored.draft, Array.isArray(stored.entryEvents) ? stored.entryEvents : [], new Date(), stored.activeTimer ?? null);
    const status: EmployeeMachineStatus = {
      machineId: stored.draft.machineId,
      machineName,
      date: stored.draft.date,
      shift: stored.draft.shift,
      productName: stored.draft.productName,
      partNo: stored.draft.partNo,
      step: stored.draft.step || "-",
      materialOfProduction: stored.draft.materialOfProduction || "",
      userName: session?.displayName || session?.username || "",
      goodQty: Number(stored.draft.goodQty || 0),
      ngQty: Number(stored.draft.ngQty || 0),
      testQty: Number(stored.draft.testQty || 0),
      workMinutes: statusWorkMinutes,
      timeSlots: Number(stored.draft.timeSlots || 0),
      minutesPerSlot: Number(stored.draft.minutesPerSlot || 0),
      machineSpeed: Number(stored.draft.machineSpeed || 0),
      cavityQty: Number(stored.draft.cavityQty || 0),
      downtimeMinutes,
      normalMinutes: roundMinuteValue(Math.max(statusWorkMinutes - downtimeMinutes, 0)),
      changeoverMinutes: roundMinuteValue(Number(stored.draft.changeoverMinutes || 0)),
      inspectionMinutes: roundMinuteValue(Number(stored.draft.inspectionMinutes || 0)),
      equipmentRepairMinutes: roundMinuteValue(Number(stored.draft.equipmentRepairMinutes || 0)),
      moldRepairMinutes: roundMinuteValue(Number(stored.draft.moldRepairMinutes || 0)),
      materialChangeMinutes: roundMinuteValue(Number(stored.draft.materialChangeMinutes || 0)),
      emergencyStopMinutes: roundMinuteValue(Number(stored.draft.emergencyStopMinutes || 0)),
      meetingMinutes: roundMinuteValue(Number(stored.draft.meetingMinutes || 0)),
      plannedStopMinutes: roundMinuteValue(Number(stored.draft.plannedStopMinutes || 0)),
      newModelMinutes: roundMinuteValue(Number(stored.draft.newModelMinutes || 0)),
      note: stored.draft.note || "",
      activeTimerKey: stored.activeTimer?.key || "",
      activeTimerLabel: stored.activeTimer ? getEmployeeTimerLabel(stored.activeTimer.key) : "",
      activeTimerStartedAt,
      activeTimerBaseAt,
      activeTimerBaseMinutes,
      buttonDetails,
      buttonDetailsUpdatedAt: stored.entryUpdatedAt || stored.savedAt,
      workStartedAt: stored.workStartedAt || "",
      entryStartedAt: stored.entryStartedAt || "",
      status: "active",
      entryUpdatedAt: stored.entryUpdatedAt || stored.savedAt,
      updatedAt: stored.savedAt,
      expiresAt,
    };
    setEmployeeSharedMachineStatuses((items) => {
      const next = mergeEmployeeMachineStatuses(items, [status], employeeClearedMachineAtRef.current);
      employeeStatusesSignatureRef.current = getEmployeeStatusesSignature(next);
      return next;
    });
    const nowMs = Date.now();
    const publishSignature = getEmployeeStatusPublishSignature(status);
    const shouldPublishRemote =
      publishSignature !== employeePublishedStatusSignatureRef.current ||
      nowMs - employeePublishedStatusAtRef.current >= employeeStatusHeartbeatMs;
    if (shouldPublishRemote) {
      employeePublishedStatusSignatureRef.current = publishSignature;
      employeePublishedStatusAtRef.current = nowMs;
      void upsertEmployeeMachineStatus(status).catch(() => undefined);
    }
  };

  const buildEmployeeStoredDraft = (
    targetDraft: EntryDraft,
    freshRecordTime = false,
    options: {
      activeTimer?: EmployeeActiveTimer | null;
      entryEvents?: EmployeeDraftEvent[];
      entryStartedAt?: string;
      entryUpdatedAt?: string;
      workStartedAt?: string;
    } = {},
  ): StoredEmployeeDraft => {
    const now = new Date();
    const activeTimer = options.activeTimer !== undefined ? options.activeTimer : employeeActiveTimerRef.current;
    const workStartedAt = options.workStartedAt !== undefined ? options.workStartedAt : employeeWorkStartedAt;
    const activeDraft = activeTimer && activeTimer.key !== "work" ? applyEmployeeTimerElapsed(targetDraft, activeTimer, now) : targetDraft;
    const clockDraft = workStartedAt ? applyShiftClockRuntime(activeDraft, now, workStartedAt) : activeDraft;
    const savedDate = clockDraft.date || getTodayInputValue();
    const recordDate = freshRecordTime ? getTodayInputValue() : clockDraft.recordDate || getTodayInputValue();
    const recordTime = freshRecordTime ? getCurrentTimeInputValue() : clockDraft.recordTime || getCurrentTimeInputValue();
    const minutesPerSlot = clockDraft.minutesPerSlot || defaultMinutesPerSlot;
    const workMinutes = clampWorkMinutes(clockDraft.workMinutes);
    const timeSlots = slotsFromMinutes(workMinutes, minutesPerSlot);
    const nextDraft = removeAutomaticBreakMinutes({
      ...clockDraft,
      date: savedDate,
      minutesPerSlot,
      recordDate,
      recordTime,
      shiftStartAt: shiftStartAt(savedDate, clockDraft.shift),
      shiftEndAt: shiftEndAt(savedDate, clockDraft.shift),
      timeSlots,
      workMinutes,
    });
    const entryStartedAt =
      options.entryStartedAt ||
      ((freshRecordTime ? now : employeeDraftStartedAt ? new Date(employeeDraftStartedAt) : parseLocalDateTime(recordDate, recordTime))?.toISOString() ??
        now.toISOString());
    const entryUpdatedAt = options.entryUpdatedAt || employeeDraftUpdatedAt || now.toISOString();
    return {
      draft: nextDraft,
      entryEvents: options.entryEvents || employeeDraftEventsRef.current,
      entryStartedAt,
      entryUpdatedAt,
      savedAt: now.toISOString(),
      shiftEndAt: nextDraft.shiftEndAt,
      workStartedAt,
      activeTimer: activeTimer ? { ...activeTimer, startedAt: now.toISOString() } : null,
    };
  };

  const preserveEmergencySubmitFields = (stored: StoredEmployeeDraft): StoredEmployeeDraft => {
    const raw = window.localStorage.getItem(getEmployeeDraftStorageKey(stored.draft.machineId));
    if (!raw) return stored;
    try {
      const existing = JSON.parse(raw) as StoredEmployeeDraft;
      if (!existing?.emergencySubmitRequestedAt) return stored;
      return {
        ...stored,
        emergencySubmitRequestedAt: existing.emergencySubmitRequestedAt,
        emergencySubmitReason: existing.emergencySubmitReason,
      };
    } catch {
      return stored;
    }
  };

  const persistEmployeeStoredDraft = (stored: StoredEmployeeDraft) => {
    const preserved = preserveEmergencySubmitFields(stored);
    window.localStorage.setItem(getEmployeeDraftStorageKey(preserved.draft.machineId), JSON.stringify(preserved));
    setEmployeeDraftMachineIds((items) => {
      const next = new Set(items);
      next.add(preserved.draft.machineId);
      return next;
    });
    refreshEmployeeDraftMachineIds();
    return preserved;
  };

  const writeEmployeeStoredDraft = (targetDraft: EntryDraft, freshRecordTime = false) => {
    const stored = persistEmployeeStoredDraft(buildEmployeeStoredDraft(targetDraft, freshRecordTime));
    publishEmployeeMachineStatus(stored);
    setEmployeeDraftActive(true);
    setEmployeeDraftStartedAt(stored.entryStartedAt || "");
    setEmployeeDraftUpdatedAt(stored.entryUpdatedAt || "");
    setEmployeeDraftSavedAt(new Date(stored.savedAt).toLocaleString("th-TH"));
    return stored;
  };

  useEffect(() => {
    if (!remoteEnabled || tab !== "employeeEntry" || editingLog || !employeeMachineSelected) return;
    if (!employeeDraftActive && !employeeWorkStartedAt && !employeeActiveTimerRef.current) return;
    const publishLiveStatus = () => {
      if (autoSubmittingEmployeeDraft.current) return;
      const nowIso = new Date().toISOString();
      const stored = persistEmployeeStoredDraft(buildEmployeeStoredDraft(draftRef.current, false, { entryUpdatedAt: nowIso }));
      publishEmployeeMachineStatus(stored);
    };
    const timer = window.setInterval(publishLiveStatus, employeeLiveStatusPublishMs);
    publishLiveStatus();
    return () => window.clearInterval(timer);
  }, [editingLog, employeeDraftActive, employeeMachineSelected, employeeWorkStartedAt, employeeActiveTimer?.key, tab]);

  const saveEmployeeDraftLocally = () => {
    if (!isEmployeeEntry) return;
    if (readOnlyEntry) {
      const message = "Role Planing ดูได้อย่างเดียว ไม่สามารถกรอกหรือบันทึกได้";
      setStatus(message);
      setProblemDialog({ title: "ไม่มีสิทธิ์บันทึก", message });
      return;
    }
    if (editingLog) {
      setProblemDialog({ title: "ยังบันทึกร่างไม่ได้", message: "รายการที่กำลังแก้ไขให้กดยืนยันบันทึกโดยตรง" });
      return;
    }
    const missingFields = getMissingEmployeeDraftFields();
    if (missingFields.length > 0) {
      showMissingSaveFields(missingFields);
      return;
    }
    recordEmployeeDraftEvent(employeeDraftActive ? "อัปเดตร่าง" : "เริ่มบันทึกร่าง", employeeDraftActive ? "แก้ไขต่อ" : "เวลาเริ่มงาน");
    const stored = writeEmployeeStoredDraft(draft, !employeeDraftActive);
    setDraft(stored.draft);
    const savedAt = new Date(stored.savedAt).toLocaleString("th-TH");
    setStatus(`บันทึกร่างไว้แล้ว ยังไม่ส่งเข้าระบบ (${savedAt})`);
    setSuccessDialog({ title: "บันทึกร่างไว้แล้ว", message: "ร่างนี้ยังไม่ส่งเข้าระบบ จนกว่าจะกดส่งยอดบันทึก หรือระบบส่งให้อัตโนมัติหลังจบกะ" });
  };

  const submitProductionDraft = async (
    targetDraft: EntryDraft,
    options: {
      activeTimer?: EmployeeActiveTimer | null;
      autoSubmit?: boolean;
      editingLog?: ProductionLog | null;
      entryEvents?: EmployeeDraftEvent[];
      entryUser?: string;
      keepDraftOnRemoteError?: boolean;
      resetAfterSave?: boolean;
      submittedAt?: Date;
    } = {},
  ) => {
    const shouldValidateBeforeSave = !options.autoSubmit;
    if (
      PRODUCTION_ORDER_SHEET_ENABLED &&
      PRODUCTION_ORDER_WRITEBACK_ENABLED &&
      shouldValidateBeforeSave &&
      isEmployeeEntry &&
      !canManageProductionOrders &&
      !targetDraft.productionOrderRowNumber
    ) {
      const message = "ฝ่ายผลิตต้องเลือกออเดอร์ที่ Planning/Admin จัดลำดับไว้แล้วก่อนส่งยอด";
      setStatus(message);
      setProblemDialog({ title: "ต้องเลือกออเดอร์ตามลำดับผลิต", message });
      return false;
    }
    const missingFields = shouldValidateBeforeSave ? getMissingSaveFields(targetDraft) : [];
    if (missingFields.length > 0) {
      showMissingSaveFields(missingFields);
      return false;
    }
    const machine = machines.find((item) => item.id === targetDraft.machineId) ?? currentMachine;
    const shouldUpdate = Boolean(options.editingLog);
    const savedDate = targetDraft.date || getTodayInputValue();
    const savedRecordDate = shouldUpdate ? getDraftRecordDate(options.editingLog) : getDraftRecordDate(targetDraft);
    const savedRecordTime = shouldUpdate ? getDraftRecordTime(options.editingLog) : getDraftRecordTime(targetDraft);
    const submittedAt = options.submittedAt ?? new Date();
    const activeTimerForDetails = options.activeTimer !== undefined ? options.activeTimer : employeeActiveTimerRef.current;
    const entryEventsForDetails = options.entryEvents ?? employeeDraftEventsRef.current;
    const entryUser = options.entryUser || session?.displayName || session?.username || "";
    const savedMinutesPerSlot = targetDraft.minutesPerSlot || defaultMinutesPerSlot;
    const workStartCandidates = new Set<string>();
    const addWorkStartCandidate = (value?: string | null) => {
      if (!value) return;
      const parsed = parseStoredDateTime(value);
      if (parsed) workStartCandidates.add(parsed.toISOString());
    };
    if (isEmployeeEntry && !shouldUpdate) {
      addWorkStartCandidate(employeeWorkStartedAt);
      addWorkStartCandidate(activeTimerForDetails?.originalStartedAt || activeTimerForDetails?.startedAt);
      entryEventsForDetails.forEach((event) => {
        addWorkStartCandidate(event.startedAt);
        addWorkStartCandidate(event.at);
      });
    }
    const savedWorkMinutes = clampWorkMinutes(
      Array.from(workStartCandidates).reduce(
        (maxMinutes, startedAt) =>
          Math.max(maxMinutes, getElapsedShiftWorkMinutes(savedDate, targetDraft.shift, submittedAt, startedAt)),
        clampWorkMinutes(targetDraft.workMinutes),
      ),
    );
    const savedTimeSlots = slotsFromMinutes(savedWorkMinutes, savedMinutesPerSlot);
    const savedMeetingMinutes = removeAutomaticBreakMinutes({
      meetingMinutes: Number(targetDraft.meetingMinutes || 0),
      shift: targetDraft.shift,
    }).meetingMinutes;
    const normalizedTargetDraft = {
      ...targetDraft,
      workMinutes: savedWorkMinutes,
      timeSlots: savedTimeSlots,
      changeoverMinutes: roundMinuteValue(Number(targetDraft.changeoverMinutes || 0)),
      inspectionMinutes: roundMinuteValue(Number(targetDraft.inspectionMinutes || 0)),
      equipmentRepairMinutes: roundMinuteValue(Number(targetDraft.equipmentRepairMinutes || 0)),
      moldRepairMinutes: roundMinuteValue(Number(targetDraft.moldRepairMinutes || 0)),
      materialChangeMinutes: roundMinuteValue(Number(targetDraft.materialChangeMinutes || 0)),
      emergencyStopMinutes: roundMinuteValue(Number(targetDraft.emergencyStopMinutes || 0)),
      meetingMinutes: roundMinuteValue(savedMeetingMinutes),
      plannedStopMinutes: roundMinuteValue(Number(targetDraft.plannedStopMinutes || 0)),
      newModelMinutes: roundMinuteValue(Number(targetDraft.newModelMinutes || 0)),
    };
    const savedDowntimeMinutes = roundMinuteValue(totalDowntime(normalizedTargetDraft));
    const savedNormalMinutes = roundMinuteValue(Math.max(savedWorkMinutes - savedDowntimeMinutes, 0));
    const savedOutputQty = totalOutput(normalizedTargetDraft);
    if (savedOutputQty > 0 && savedNormalMinutes <= 0) {
      const message =
        savedWorkMinutes <= 0
          ? "มียอดชิ้นงาน Good/NG/Test แต่ยังไม่มีเวลางานจริง ระบบจะไม่บันทึกลง Google Sheet เพื่อป้องกันสูตร OEE ผิดพลาด กรุณากดเริ่มผลิตหรือกดหัวข้อเวลาที่ใช้งานจริงก่อนส่งยอด"
          : "มียอดชิ้นงาน Good/NG/Test แต่เวลาผลิตจริงเป็น 0 นาที เพราะเวลาที่บันทึกอยู่เป็น Downtime ทั้งหมด กรุณากด A เริ่มผลิตหรือแก้เวลาการผลิตก่อนส่งยอด";
      setStatus(message);
      setProblemDialog({ title: "ตรวจสอบเวลาผลิต", message });
      return false;
    }
    const log: ProductionLog = {
      ...normalizedTargetDraft,
      buttonDetails: isEmployeeEntry && !shouldUpdate ? buildEmployeeButtonDetails(normalizedTargetDraft, entryEventsForDetails, submittedAt, activeTimerForDetails) : targetDraft.buttonDetails || options.editingLog?.buttonDetails || "",
      entryUser: entryUser || targetDraft.entryUser || options.editingLog?.entryUser || "",
      minutesPerSlot: savedMinutesPerSlot,
      recordDate: savedRecordDate,
      recordTime: savedRecordTime,
      submittedAt: shouldUpdate ? targetDraft.submittedAt || options.editingLog?.submittedAt || formatThailandDateTime(submittedAt) : formatThailandDateTime(submittedAt),
      date: savedDate,
      shiftStartAt: shiftStartAt(savedDate, targetDraft.shift),
      shiftEndAt: shiftEndAt(savedDate, targetDraft.shift),
      id: options.editingLog?.id ?? makeLogId(),
      machineName: machine.name,
      normalMinutes: savedNormalMinutes,
      createdAt: options.editingLog?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: remoteEnabled ? "google-sheet" : "local",
    };

    setSaving(true);
    try {
      const saved = remoteEnabled ? (shouldUpdate ? await updateRemoteLog(log) : await appendRemoteLog(log)) : log;
      const next = shouldUpdate ? upsertLocalLog(saved) : appendLocalLog(saved);
      const successMessage = options.autoSubmit
        ? `ส่งยอดอัตโนมัติหลังจบกะแล้ว: ${saved.machineName} วันที่ ${saved.date}`
        : shouldUpdate
          ? `บันทึกการแก้ไขแล้ว: ${saved.machineName} วันที่ ${saved.date}`
          : `บันทึกยอดแล้ว: ${saved.machineName} วันที่ ${saved.date} (ลง Google Sheet และชีตเครื่องแล้ว)`;
      setLocalLogs(next);
      if (remoteEnabled) {
        mergeSavedRemoteLog(saved);
        queuePostSaveRemoteRefresh(saved);
        queueProductionOrderRefresh(saved);
      }
      setStatus(successMessage);
      setSuccessDialog({ title: options.autoSubmit ? "ส่งยอดอัตโนมัติแล้ว" : "บันทึกเสร็จแล้ว", message: successMessage });
      if (!shouldUpdate) clearEmployeeStoredDraft(saved.machineId);
      if (options.resetAfterSave !== false) resetDraft({ clearProduct: !shouldUpdate && isEmployeeEntry });
      return true;
    } catch (error) {
      if (!shouldUpdate && remoteEnabled && isDuplicateRemoteError(error)) {
        const existingDuplicate = findDuplicateForDraft(targetDraft);
        if (existingDuplicate?.id) {
          try {
            const repairedLog = {
              ...log,
              id: existingDuplicate.id,
              createdAt: existingDuplicate.createdAt || log.createdAt,
            };
            const saved = await updateRemoteLog(repairedLog);
            const next = upsertLocalLog(saved);
            setLocalLogs(next);
            mergeSavedRemoteLog(saved);
            queuePostSaveRemoteRefresh(saved);
            queueProductionOrderRefresh(saved);
            if (!shouldUpdate) clearEmployeeStoredDraft(saved.machineId);
            if (options.resetAfterSave !== false) resetDraft({ clearProduct: !shouldUpdate && isEmployeeEntry });
            const successMessage = options.autoSubmit
              ? `ส่งยอดอัตโนมัติและอัปเดตรายการเดิมแล้ว: ${saved.machineName} วันที่ ${saved.date}`
              : `อัปเดตรายการเดิมใน Google Sheet แล้ว: ${saved.machineName} วันที่ ${saved.date}`;
            setStatus(successMessage);
            setSuccessDialog({ title: "บันทึกเสร็จแล้ว", message: successMessage });
            return true;
          } catch {
            // Keep the draft below so the operator can retry after checking Google Sheet.
          }
        }
        queuePostSaveRemoteRefresh();
        const message =
          "รายการนี้มีอยู่ใน Google Sheet แล้ว ระบบล้างร่างและสถานะเครื่องนี้ให้แล้ว สามารถเลือกงานใหม่หรือเริ่มลงเวลาใหม่ได้";
        setStatus(message);
        setProblemDialog({ title: "รายการนี้บันทึกแล้ว", message });
        return false;
      }
      if (remoteEnabled || options.keepDraftOnRemoteError) {
        const message =
          error instanceof Error
            ? `${error.message} - ยังไม่บันทึกลง Google Sheet ข้อมูลยังค้างไว้ให้กดส่งยอดใหม่`
            : "ยังไม่บันทึกลง Google Sheet ข้อมูลยังค้างไว้ให้กดส่งยอดใหม่";
        setStatus(message);
        setProblemDialog({
          title: "บันทึก Google Sheet ไม่สำเร็จ",
          message,
        });
        return false;
      }
      const localLog = { ...log, source: "local" as const };
      const next = shouldUpdate ? upsertLocalLog(localLog) : appendLocalLog(localLog);
      setLocalLogs(next);
      if (!shouldUpdate) clearEmployeeStoredDraft(localLog.machineId);
      if (options.resetAfterSave !== false) resetDraft({ clearProduct: !shouldUpdate && isEmployeeEntry });
      setStatus(error instanceof Error ? `${error.message} - เก็บสำรองในเครื่องแล้ว` : "เก็บสำรองในเครื่องแล้ว");
      return true;
    } finally {
      setSaving(false);
    }
  };

  const finalizeEmployeeDraftForSubmit = (
    targetDraft: EntryDraft,
    activeTimer: EmployeeActiveTimer | null,
    finalAt: Date,
    reason = "สิ้นสุดการผลิต / ส่งยอดบันทึก",
    workStartedAt = employeeWorkStartedAt,
  ) => {
    const endDate = formatInputDate(finalAt);
    const endTime = formatInputTime(finalAt);
    const activeDraft = activeTimer && activeTimer.key !== "work" ? applyEmployeeTimerElapsed(targetDraft, activeTimer, finalAt) : targetDraft;
    const finalizedDraft = workStartedAt ? applyShiftClockRuntime(activeDraft, finalAt, workStartedAt) : activeDraft;
    const endNoteLine = `[${endDate} ${endTime}] ${reason}`;
    return {
      draft: {
        ...finalizedDraft,
        note: finalizedDraft.note.trim() ? `${finalizedDraft.note.trim()}\n${endNoteLine}` : endNoteLine,
      },
      endDate,
      endTime,
    };
  };

  const queueEmergencyEmployeeSubmit = (reason: string) => {
    if (!isEmployeeEntry || editingLog || autoSubmittingEmployeeDraft.current) return;
    const activeTimer = employeeActiveTimerRef.current;
    const hasActivity = employeeDraftActive || Boolean(employeeWorkStartedAt) || Boolean(activeTimer) || employeeDraftEventsRef.current.length > 0;
    if (!hasActivity) return;

    const now = new Date();
    const nowIso = now.toISOString();
    const stored = {
      ...buildEmployeeStoredDraft(draftRef.current, false, { entryUpdatedAt: nowIso }),
      emergencySubmitRequestedAt: nowIso,
      emergencySubmitReason: reason,
    };
    window.localStorage.setItem(getEmployeeDraftStorageKey(stored.draft.machineId), JSON.stringify(stored));
    publishEmployeeMachineStatus(stored);
    refreshEmployeeDraftMachineIds();
    setEmployeeDraftActive(true);
    setEmployeeDraftUpdatedAt(nowIso);
    setEmployeeDraftSavedAt(now.toLocaleString("th-TH"));
    setStatus(`${reason} - ระบบเก็บคิวส่งยอดฉุกเฉินไว้แล้ว`);
    if (remoteEnabled && navigator.onLine) {
      window.setTimeout(() => {
        void submitEmergencyStoredEmployeeDrafts();
      }, 0);
    }
  };

  const submitEmergencyStoredEmployeeDrafts = async () => {
    return;
  };

  const autoSubmitStoredEmployeeDraft = async () => {
    if (autoSubmittingEmployeeDraft.current) return;
    const draftKeys = machines.map((machine) => getEmployeeDraftStorageKey(machine.id));
    for (const draftKey of draftKeys) {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) continue;
      try {
        const stored = JSON.parse(raw) as StoredEmployeeDraft;
        if (!stored?.draft || !stored.shiftEndAt) continue;
        const finalAt = new Date(stored.shiftEndAt);
        if (Date.now() < finalAt.getTime()) continue;
        autoSubmittingEmployeeDraft.current = true;
        const snapshot = getEmployeeSubmitSnapshot(stored);
        const finalized = finalizeEmployeeDraftForSubmit(
          snapshot.draft,
          snapshot.activeTimer ?? null,
          finalAt,
          "ตัดกะอัตโนมัติ / ส่งยอดบันทึก",
          snapshot.workStartedAt || "",
        );
        await submitProductionDraft(finalized.draft, {
          activeTimer: snapshot.activeTimer ?? null,
          autoSubmit: true,
          entryEvents: snapshot.entryEvents,
          entryUser: snapshot.entryUser,
          keepDraftOnRemoteError: true,
          resetAfterSave: snapshot.draft.machineId === draftRef.current.machineId,
          submittedAt: finalAt,
        });
      } catch {
        refreshEmployeeDraftMachineIds();
      } finally {
        autoSubmittingEmployeeDraft.current = false;
      }
    }
  };

  const autoSubmitCurrentEmployeeDraft = async () => {
    if (!isEmployeeEntry || editingLog || autoSubmittingEmployeeDraft.current) return;
    const stored = readEmployeeStoredDraft(draftRef.current.machineId);
    const snapshot = getEmployeeSubmitSnapshot(stored);
    const activeTimer = snapshot.activeTimer;
    if (!employeeDraftActive && !activeTimer && !snapshot.workStartedAt) return;
    const productionDate = snapshot.draft.date || getTodayInputValue();
    const finalAt = parseStoredDateTime(shiftEndAt(productionDate, snapshot.draft.shift));
    if (!finalAt || Date.now() < finalAt.getTime()) return;

    const autoKey = `${productionDate}|${normalizeShiftCode(snapshot.draft.shift)}|${snapshot.draft.machineId}|${snapshot.draft.partNo}|${snapshot.draft.step}|${finalAt.toISOString()}`;
    if (employeeAutoSubmitKeyRef.current === autoKey) return;
    employeeAutoSubmitKeyRef.current = autoKey;
    autoSubmittingEmployeeDraft.current = true;
    try {
      const finalized = finalizeEmployeeDraftForSubmit(snapshot.draft, activeTimer, finalAt, "ตัดกะอัตโนมัติ / ส่งยอดบันทึก", snapshot.workStartedAt);
      setDraft(finalized.draft);
      setEmployeeDraftUpdatedAt(finalAt.toISOString());
      recordEmployeeDraftEvent("ตัดกะอัตโนมัติ / ส่งยอดบันทึก", `${finalized.endDate} ${finalized.endTime}`);
      const saved = await submitProductionDraft(finalized.draft, {
        activeTimer,
        autoSubmit: true,
        entryEvents: employeeDraftEventsRef.current.length > 0 ? employeeDraftEventsRef.current : snapshot.entryEvents,
        entryUser: snapshot.entryUser,
        keepDraftOnRemoteError: true,
        resetAfterSave: true,
        submittedAt: finalAt,
      });
      if (saved) {
        clearEmployeeActiveTimer();
      } else {
        employeeAutoSubmitKeyRef.current = "";
      }
    } finally {
      autoSubmittingEmployeeDraft.current = false;
    }
  };

  useEffect(() => {
    const raw = window.localStorage.getItem(EMPLOYEE_DRAFT_KEY);
    if (raw) {
      try {
        const stored = JSON.parse(raw) as StoredEmployeeDraft;
        if (stored?.draft) {
          window.localStorage.setItem(getEmployeeDraftStorageKey(stored.draft.machineId), JSON.stringify(stored));
          refreshEmployeeDraftMachineIds();
        }
        window.localStorage.removeItem(EMPLOYEE_DRAFT_KEY);
      } catch {
        window.localStorage.removeItem(EMPLOYEE_DRAFT_KEY);
        setEmployeeDraftActive(false);
        setEmployeeDraftStartedAt("");
        setEmployeeDraftUpdatedAt("");
        employeeDraftEventsRef.current = [];
        setEmployeeDraftEvents([]);
      }
    }
  }, []);

  useEffect(() => {
    const hasDraftChangeActivity = employeeDraftActive || employeeDraftEvents.length > 0 || Boolean(employeeWorkStartedAt) || Boolean(employeeActiveTimer);
    if (!isEmployeeEntry || !hasDraftChangeActivity || editingLog || autoSubmittingEmployeeDraft.current) return;
    const timer = window.setTimeout(() => {
      writeEmployeeStoredDraft(draftRef.current);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [editingLog, employeeDraftActive, employeeDraftAutosaveSignature, employeeDraftEvents.length, employeeWorkStartedAt, isEmployeeEntry]);

  useEffect(() => {
    if (!remoteLoaded) return;
    void autoSubmitCurrentEmployeeDraft();
    void autoSubmitStoredEmployeeDraft();
    const timer = window.setInterval(() => {
      void autoSubmitCurrentEmployeeDraft();
      void autoSubmitStoredEmployeeDraft();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [allLogs, draft, editingLog, employeeDraftActive, employeeWorkStartedAt, isEmployeeEntry, remoteLoaded]);

  const saveDraft = async () => {
    setConfirmSaveDialog(null);
    if (!canSubmitProduction) {
      const message = `Role ${employeeRoleLabel(session?.role || "production")} ไม่มีสิทธิ์กดปุ่มส่งยอดบันทึก อนุญาตเฉพาะ Admin และ Production`;
      setStatus(message);
      setProblemDialog({ title: "ไม่มีสิทธิ์ส่งยอดบันทึก", message });
      return;
    }
    const now = new Date();
    const isEmployeeSubmit = isEmployeeEntry && !editingLog;
    const storedBeforeSubmit = isEmployeeSubmit ? writeEmployeeStoredDraft(draftRef.current) : null;
    const snapshot = isEmployeeSubmit
      ? getEmployeeSubmitSnapshot(storedBeforeSubmit)
      : {
          activeTimer: employeeActiveTimerRef.current,
          draft,
          entryEvents: employeeDraftEventsRef.current,
          entryUser: session?.displayName || session?.username || "",
          workStartedAt: employeeWorkStartedAt,
        };
    const activeTimer = snapshot.activeTimer ?? null;
    const finalized = isEmployeeSubmit ? finalizeEmployeeDraftForSubmit(snapshot.draft, activeTimer, now, undefined, snapshot.workStartedAt || "") : null;
    const targetDraft =
      isEmployeeSubmit
        ? finalized?.draft ?? snapshot.draft
        : draft;
    if (targetDraft !== draft) setDraft(targetDraft);
    let submitEntryEvents = snapshot.entryEvents;
    const submitEntryStartedAt =
      storedBeforeSubmit?.entryStartedAt ||
      employeeDraftStartedAt ||
      snapshot.workStartedAt ||
      now.toISOString();
    const submitWorkStartedAt = snapshot.workStartedAt || employeeWorkStartedAt;
    if (isEmployeeSubmit) {
      setEmployeeDraftUpdatedAt(now.toISOString());
      recordEmployeeDraftEvent("สิ้นสุดการผลิต / ส่งยอดบันทึก", `${finalized?.endDate ?? formatInputDate(now)} ${finalized?.endTime ?? formatInputTime(now)}`);
    }
    if (isEmployeeSubmit) {
      submitEntryEvents = employeeDraftEventsRef.current.length > 0 ? employeeDraftEventsRef.current : snapshot.entryEvents;
      const storedForSubmit = persistEmployeeStoredDraft(buildEmployeeStoredDraft(targetDraft, false, {
        activeTimer,
        entryEvents: submitEntryEvents,
        entryStartedAt: submitEntryStartedAt,
        entryUpdatedAt: now.toISOString(),
        workStartedAt: submitWorkStartedAt,
      }));
      publishEmployeeMachineStatus(storedForSubmit);
    }
    if (isEmployeeSubmit) autoSubmittingEmployeeDraft.current = true;
    try {
      const saved = await submitProductionDraft(targetDraft, {
        activeTimer,
        editingLog,
        entryEvents: isEmployeeSubmit ? submitEntryEvents : undefined,
        entryUser: isEmployeeSubmit ? snapshot.entryUser : undefined,
        resetAfterSave: true,
        submittedAt: now,
      });
      if (saved && isEmployeeSubmit) {
        clearEmployeeActiveTimer();
        setEmployeeWorkStartedAt("");
      } else if (!saved && isEmployeeSubmit) {
        const nextTimer = activeTimer ? { ...activeTimer, startedAt: now.toISOString() } : null;
        if (nextTimer) {
          setEmployeeActiveTimer(nextTimer);
          employeeActiveTimerRef.current = nextTimer;
        }
        const storedAfterFailedSubmit = persistEmployeeStoredDraft(buildEmployeeStoredDraft(targetDraft, false, {
          activeTimer: nextTimer,
          entryEvents: submitEntryEvents,
          entryStartedAt: submitEntryStartedAt,
          entryUpdatedAt: now.toISOString(),
          workStartedAt: submitWorkStartedAt,
        }));
        publishEmployeeMachineStatus(storedAfterFailedSubmit);
      }
    } finally {
      if (isEmployeeSubmit) autoSubmittingEmployeeDraft.current = false;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmitProduction) {
      const message = `Role ${employeeRoleLabel(session?.role || "production")} ไม่มีสิทธิ์กดปุ่มส่งยอดบันทึก อนุญาตเฉพาะ Admin และ Production`;
      setStatus(message);
      setProblemDialog({ title: "ไม่มีสิทธิ์ส่งยอดบันทึก", message });
      return;
    }
    if (readOnlyEntry) {
      const message = "Role Planing ดูได้อย่างเดียว ไม่สามารถกรอกหรือบันทึกได้";
      setStatus(message);
      setProblemDialog({ title: "ไม่มีสิทธิ์บันทึก", message });
      return;
    }
    const missingFields = getMissingSaveFields();
    if (missingFields.length > 0) {
      showMissingSaveFields(missingFields);
      return;
    }
    const machine = machines.find((item) => item.id === draft.machineId) ?? currentMachine;
    setConfirmSaveDialog({
      title: "ยืนยันก่อนบันทึก",
      message: `ต้องการบันทึกยอด ${machine.name} วันที่ผลิต ${draft.date || getTodayInputValue()} กะ ${shiftLabel(draft.shift)} Part No. ${draft.partNo || "-"} Good ${formatNumber(draft.goodQty)} ใช่หรือไม่`,
    });
  };

  const clearLocal = () => {
    saveLocalLogs([]);
    setLocalLogs([]);
    setStatus("ล้างรายการทดลองในเครื่องแล้ว");
  };

  const signOut = () => {
    clearSession();
    setSession(null);
    setTab("entry");
  };

  const shareApp = async () => {
    const shareData = {
      title: "JRTL Production Management System (JRTL-PMS)",
      text: "เปิดระบบกรอกยอดผลิต OEE",
      url: productionShareUrl,
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }

      await navigator.clipboard.writeText(productionShareUrl);
      setStatus("คัดลอกลิงก์สำหรับแชร์แล้ว");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus(`ลิงก์สำหรับแชร์: ${productionShareUrl}`);
    }
  };

  const downloadPdfReport = () => {
    const opened = openProductionPdfReport(activeLogs, activeFilters, machines);
    if (!opened) {
      setProblemDialog({
        title: "เปิดรายงานไม่ได้",
        message: "เบราว์เซอร์บล็อกหน้าต่างรายงาน กรุณาอนุญาต pop-up แล้วกดดาวน์โหลด PDF อีกครั้ง",
      });
      return;
    }
    setStatus("เปิดรายงานแล้ว เลือก Save as PDF ในหน้าต่างพิมพ์");
  };
  const downloadCsv = () => {
    if (tab === "master") {
      exportMasterCsv(canonicalProducts);
      return;
    }
    exportLogsCsv(activeLogs);
  };

  const useLatestDashboardDate = () => {
    if (!dashboardAvailableDateRange?.lastDate) return;
    setDashboardFilters((prev) => ({ ...prev, from: dashboardAvailableDateRange.lastDate, to: dashboardAvailableDateRange.lastDate }));
  };
  const useLatestReportDate = () => {
    if (!reportAvailableDateRange?.lastDate) return;
    setReportFilters((prev) => ({ ...prev, from: reportAvailableDateRange.lastDate, to: reportAvailableDateRange.lastDate }));
  };
  const useLatestHistoryDate = () => {
    if (!historyAvailableDateRange?.lastDate) return;
    setHistoryFilters((prev) => ({ ...prev, from: historyAvailableDateRange.lastDate, to: historyAvailableDateRange.lastDate }));
  };
  const clearDashboardDates = () => {
    setDashboardFilters((prev) => ({ ...prev, from: "", to: "" }));
  };
  const clearReportDates = () => {
    setReportFilters((prev) => ({ ...prev, from: "", to: "" }));
  };
  const clearHistoryDates = () => {
    setHistoryFilters((prev) => ({ ...prev, from: "", to: "" }));
  };

  const getEmployeeTimerEventMinutes = (event: EmployeeDraftEvent) => {
    const activeTimer = employeeActiveTimer;
    if (typeof event.durationMinutes === "number") return event.durationMinutes;
    const activeStartedAt = activeTimer?.originalStartedAt ?? activeTimer?.startedAt;
    if (!event.startedAt || !activeTimer || activeTimer.key !== event.key || activeStartedAt !== event.startedAt) return null;
    return getElapsedShiftWorkMinutes(draft.date || getTodayInputValue(), draft.shift, employeeReportNow, event.startedAt);
  };

  const getEmployeeTimerEventRange = (event: EmployeeDraftEvent) => {
    const activeTimer = employeeActiveTimer;
    const activeStartedAt = activeTimer?.originalStartedAt ?? activeTimer?.startedAt;
    const started = parseStoredDateTime(event.startedAt);
    const ended = parseStoredDateTime(event.endedAt);
    if (started && ended) return `${formatClock(started)} - ${formatClock(ended)}`;
    if (started && activeTimer && activeTimer.key === event.key && activeStartedAt === event.startedAt) {
      return `${formatClock(started)} - กำลังนับ`;
    }
    return new Date(event.at).toLocaleTimeString("th-TH");
  };

  const renderEmployeeTimerHistory = (key: EmployeeTimerKey) => {
    const activeTimer = employeeActiveTimer;
    const activeStartedAt = activeTimer?.originalStartedAt ?? activeTimer?.startedAt;
    const events = (employeeTimerEventsByKey.get(key) ?? [])
      .filter((event) => Boolean(event.endedAt) || (activeTimer?.key === key && activeStartedAt === event.startedAt))
      .slice(0, 4);
    if (events.length === 0) return null;
    return (
      <div className="employee-timer-history">
        {events.map((event) => {
          const minutes = getEmployeeTimerEventMinutes(event);
          const currentStartedAt = employeeActiveTimer?.originalStartedAt ?? employeeActiveTimer?.startedAt;
          const isActive = employeeActiveTimer?.key === key && currentStartedAt === event.startedAt && !event.endedAt;
          return (
            <div className={`employee-timer-history-item ${isActive ? "is-active" : ""}`} key={event.id}>
              <div className="employee-timer-history-range">
                <b>ช่วงเวลา: {getEmployeeTimerEventRange(event)}</b>
                {minutes !== null && <strong>ใช้เวลา {formatDurationMinutes(minutes)}</strong>}
              </div>
              <span>ผู้กรอก: {event.user || employeeOperatorName}</span>
              <span>เหตุผล: {event.reason || event.label}</span>
            </div>
          );
        })}
      </div>
    );
  };

  if (!session) return <LoginScreen onSignedIn={setSession} />;

  if (factoryAccess.enabled && !factoryAccess.allowed) {
    return <FactoryGeofenceGate access={factoryAccess} onLogout={signOut} />;
  }

  return (
    <div className="app-shell">
      <aside className="side-nav">
        <div className="brand-mark">
          <img alt="JR logo" className="brand-logo" src={brandLogoSrc} />
          <div>
            <strong>JRTL-PMS</strong>
            <span>JRTL Production Management System</span>
          </div>
        </div>
        <nav>
            <button
              className={`employee-entry ${tab === "employeeEntry" ? "active" : ""}`}
              onClick={() => {
                setTab("employeeEntry");
                returnToEmployeeMachineMenu();
              }}
              type="button"
            >
            <span className="nav-icon-badge">
              <ClipboardCheck size={18} />
            </span>
            กรอกยอดสำหรับพนักงาน / Employee Entry
          </button>
          {canAccessTab(session, "dashboard") && (
            <button className={tab === "dashboard" ? "active" : ""} onClick={() => setTab("dashboard")} type="button">
              <BarChart3 size={18} /> ภาพรวม / Dashboard
            </button>
          )}
          {canAccessTab(session, "capacity") && (
            <button className={tab === "capacity" ? "active" : ""} onClick={() => setTab("capacity")} type="button">
              <TableProperties size={18} /> ดูกำลังผลิต / Production Capacity
            </button>
          )}
          {canAccessTab(session, "reports") && (
            <button className={tab === "reports" ? "active" : ""} onClick={() => setTab("reports")} type="button">
              <FileText size={18} /> รายงานการผลิต / Production Report
            </button>
          )}
          {canAccessTab(session, "productionSearch") && <button className={tab === "productionSearch" ? "active" : ""} onClick={() => setTab("productionSearch")} type="button"><FileText size={18} /> ค้นหาการผลิต / Production Search</button>}
          {canAccessTab(session, "defects") && <button className={tab === "defects" ? "active" : ""} onClick={() => setTab("defects")} type="button"><AlertTriangle size={18} /> สถิติงานเสีย / Defect Statistics</button>}
          <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")} type="button">
            <History size={18} /> ประวัติ / History
          </button>
          {canAccessTab(session, "master") && (
            <button className={tab === "master" ? "active" : ""} onClick={() => setTab("master")} type="button">
              <Database size={18} /> Machine Management System
            </button>
          )}
          {canAccessTab(session, "tooling") && <button className={tab === "tooling" ? "active" : ""} onClick={() => setTab("tooling")} type="button"><Database size={18} /> Tooling Management System</button>}
          {canAccessTab(session, "spare") && <button className={tab === "spare" ? "active" : ""} onClick={() => setTab("spare")} type="button"><Database size={18} /> Spare Part Management System</button>}
          {canAccessTab(session, "complaints") && <button className={tab === "complaints" ? "active" : ""} onClick={() => setTab("complaints")} type="button"><Database size={18} /> การร้องเรียนจากลูกค้า / Customer Complaints</button>}
          {canAccessTab(session, "users") && (
            <button className={tab === "users" ? "active" : ""} onClick={() => setTab("users")} type="button">
              <UserPlus size={18} /> ผู้ใช้งาน / Users
            </button>
          )}
        </nav>
        <div className="user-panel">
          <UserRound size={17} />
          <div>
            <strong>{session.displayName}</strong>
            <span>{session.role}</span>
          </div>
        </div>
        <div className={`connection ${remoteEnabled ? "online" : "offline"}`}>
          {remoteEnabled ? <Wifi size={16} /> : <WifiOff size={16} />}
          <span>{status}</span>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">ระบบบริหารจัดการการผลิต JRTL</p>
            <h1>JRTL Production Management System (JRTL-PMS)</h1>
          </div>
          <div className="topbar-actions">
            <OnlineUsersBadge count={onlineUserCount} users={onlineUsers} updatedAt={onlineUserUpdatedAt} stale={onlineUsersStale} />
            <button className="ghost-button" onClick={shareApp} type="button">
              <Share2 size={17} /> แบ่งปัน / Share
            </button>
            <button style={(tab === "defects" || tab === "tooling") ? {display:"none"} : undefined} className="ghost-button" onClick={downloadCsv} type="button">
              <Download size={17} /> CSV
            </button>
            <button style={(tab === "defects" || tab === "tooling") ? {display:"none"} : undefined} className="ghost-button" onClick={downloadPdfReport} type="button">
              <FileText size={17} /> PDF
            </button>
            <button className="ghost-button" onClick={signOut} type="button">
              <LogOut size={17} /> ออกจากระบบ / Logout
            </button>
          </div>
        </header>

        {['capacity','dashboard','reports','productionSearch'].includes(tab) && <CapacitySourceStatus intervalSeconds={tab==='capacity'?10:60} />}
        {roleNotifications.length > 0 && (
          <section className="role-notification-strip" aria-live="polite">
            {roleNotifications.map((notification) => (
              <article className={`role-notification-card ${getExcelCodeTone(notification.buttonCode)}`} key={notification.id}>
                <div>
                  <strong>
                    {notification.buttonCode || "-"} {notification.buttonLabel}
                  </strong>
                  <span>{notification.machineName || notification.machineId || "-"}</span>
                </div>
                <p>{notification.message}</p>
                <small>
                  {notification.sourceUser || "-"} · {formatSharedStatusTime(notification.createdAt)}
                </small>
              </article>
            ))}
          </section>
        )}

        <RetainedMenu active={tab === "employeeEntry" && !employeeMachineSelected}>{tab === "employeeEntry" && !employeeMachineSelected ? (
          <section className="employee-machine-menu">
            <div className="machine-menu-heading">
              <div>
                <p className="eyebrow">พนักงานบันทึกยอด / Employee entry</p>
                <h2>เลือกเครื่องจักรสำหรับกรอกยอด / Select Machine for Production Entry</h2>
              </div>
              <span>{formatNumber(machines.length)}  เครื่อง / Machine</span>
            </div>
            <div className="machine-icon-grid">
              {employeeMachineCards.map((card) => (
                <EmployeeMachineCard
                  card={card}
                  key={card.machine.id}
                  liveNowMs={card.sharedStatus ? employeeReportNow.getTime() : 0}
                  machineOrderSummariesError={machineOrderSummariesError}
                  machineOrderSummariesLoading={machineOrderSummariesLoading}
                  onOpen={openEmployeeMachineEntry}
                />
              ))}
            </div>
          </section>
        ) : null}</RetainedMenu>

        <RetainedMenu active={(tab === "employeeEntry" && employeeMachineSelected) || tab === "entry"}>{((tab === "employeeEntry" && employeeMachineSelected) || tab === "entry") ? (
          <section className="entry-layout">
            <form className={`entry-form ${readOnlyEntry ? "read-only-entry" : ""}`} onSubmit={submit}>
              <div className="section-title">
                <Gauge size={20} />
                <h2>{editingLog ? "แก้ไขยอดผลิต / Edit Production" : "กรอกยอดผลิต / Production Entry"}</h2>
                {isEmployeeEntry && !editingLog && (
                  <button className="ghost-button machine-menu-back" onClick={returnToEmployeeMachineMenu} type="button">
                    <ArrowLeft size={16} /> เลือกเครื่อง
                  </button>
                )}
              </div>

              {isEmployeeEntry && (
                <div className="selected-machine-lock" aria-live="polite">
                  <div className="selected-machine-main">
                    <span>เครื่อง / ไลน์ที่เลือก</span>
                    <strong>{currentMachine.name}</strong>
                    <small>ล็อกเครื่องนี้แล้ว หากต้องการเปลี่ยนให้กดปุ่มเลือกเครื่อง</small>
                  </div>
                  <div className="selected-machine-production">
                    <span>วันที่ผลิต / Production Date</span>
                    <strong>{draft.date || getTodayInputValue()}</strong>
                  </div>
                  <div className="selected-machine-production shift">
                    <span>กะผลิต / Production Shift</span>
                    <strong>{shiftLabel(draft.shift)}</strong>
                    <small>{shiftWindowLabel(draft.date, draft.shift)}</small>
                    <small>พัก H: {getShiftBreakLabel(draft.shift)}</small>
                  </div>
                  <div className="runtime-current-clock selected-machine-clock">
                    <span>เวลาปัจจุบัน / Current Time</span>
                    <strong>{formatClock(employeeReportNow)}</strong>
                  </div>
                </div>
              )}

              {readOnlyEntry && (
                <div className="duplicate-warning" role="status">
                  <AlertTriangle size={18} />
                  <span>Role Planing ดูได้อย่างเดียว ช่องกรอกและปุ่มบันทึกถูกปิด</span>
                </div>
              )}

              <fieldset className="entry-readonly-fieldset" disabled={readOnlyEntry}>
              <div className="form-grid entry-main-grid">
                <label>
                  <span className="label-text">วันที่กรอกยอด / Entry Date</span>
                  <input readOnly value={draft.recordDate || getTodayInputValue()} type="date" />
                </label>
                <label>
                  <span className="label-text">เวลากรอก / Entry Time</span>
                  <input readOnly step="1" value={draft.recordTime || getCurrentTimeInputValue()} type="time" />
                </label>
                {!isEmployeeEntry && (
                  <>
                    <label>
                      <span className="label-text">วันที่ผลิตงาน / Production Date <RequiredMark /></span>
                      <input
                        aria-readonly="true"
                        readOnly
                        tabIndex={-1}
                        value={draft.date}
                        type="text"
                      />
                    </label>
                    <label>
                      <span className="label-text">กะ / Shift <RequiredMark /></span>
                      <select
                        disabled
                        required
                        value={draft.shift}
                        onChange={(event) => {
                          const shift = event.target.value;
                          recordEmployeeDraftEvent("เปลี่ยนกะ", shiftLabel(shift));
                          setEmployeeWorkStartedAt("");
                          clearEmployeeActiveTimer();
                          setDraft({
                            ...draft,
                            meetingMinutes: removeAutomaticBreakMinutes({
                              meetingMinutes: Number(draft.meetingMinutes || 0),
                              shift,
                            }).meetingMinutes,
                            shift,
                            shiftEndAt: shiftEndAt(draft.date, shift),
                            shiftStartAt: shiftStartAt(draft.date, shift),
                          });
                        }}
                      >
                        {orderedShiftOptions.map((shift) => (
                          <option key={shift} value={shift}>
                            {shiftLabel(shift)}
                          </option>
                        ))}
                      </select>
                      <small className="field-help">เวลาทำงาน: {shiftWindowLabel(draft.date, draft.shift)} | พัก H: {getShiftBreakLabel(draft.shift)}</small>
                    </label>
                  </>
                )}
                {!isEmployeeEntry && (
                  <label>
                    <span className="label-text">เครื่อง / ไลน์ <RequiredMark /></span>
                    <select
                      required
                      value={draft.machineId}
                      onChange={(event) => selectMachine(event.target.value)}
                    >
                      {machines.map((machine) => (
                        <option key={machine.id} value={machine.id}>
                          {machine.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className={PRODUCTION_ORDER_SHEET_ENABLED ? "pending-order-panel" : "pending-order-panel production-order-disabled"} role="status" aria-live="polite">
                  <div className="pending-order-header">
                    <div>
                      <span>คิวงาน / ORDER QUEUE</span>
                      <strong>Order ที่รอผลิต / งานที่ต้องผลิต</strong>
                      <small>อ้างอิง Google Sheet ของเครื่อง {currentMachine.name}</small>
                    </div>
                    <b>{productionOrdersLoading ? "กำลังโหลด" : `${formatNumber(visibleProductionOrders.length)} รายการ`}</b>
                  </div>
                  {productionOrdersError && <p>{productionOrdersError}</p>}
                  {visibleProductionOrders.length > 0 ? (
                    <div className="pending-order-list">
                      {visibleProductionOrders.map((order) => {
                        const choiceKey = productionOrderKey(order);
                        const sequence = getProductionOrderSequence(order);
                        const isSelected =
                          normalizeText(order.productName) === normalizeText(draft.productName) &&
                          normalizeText(order.partNo) === normalizeText(draft.partNo);
                        return (
                          <div
                            className={`pending-order-item ${isSelected ? "selected" : ""} ${sequence ? "" : "unsequenced"}`}
                            key={choiceKey}
                            onClick={() => selectProductionOrder(order)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                selectProductionOrder(order);
                              }
                            }}
                            role="button"
                            tabIndex={0}
                          >
                            <span className="pending-order-rank">{sequence ? `#${sequence}` : "ยังไม่จัดลำดับ"}</span>
                            <span className="pending-order-main">
                              <strong>{order.productName || "-"}</strong>
                              <b className="pending-order-number">Order No. {order.orderNo || "-"}</b>
                              <small>รหัสชิ้นงาน / Part No. {order.partNo || "-"} • Step {order.step || "-"} • Order {order.orderNo || "-"}</small>
                            </span>
                            <span className="pending-order-meta">
                              {order.orderQty ? `จำนวน ${formatNumber(order.orderQty)} ${order.unit || "pcs"}` : "ยังไม่ระบุจำนวน"}
                              {order.dueDate ? ` • ต้องการ ${order.dueDate}` : ""}
                              {order.status ? ` • ${order.status}` : ""}
                            </span>
                            {canManageProductionOrders && (
                              <button
                                className="pending-order-edit"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setProductionOrderForm(orderToForm(order));
                                }}
                                type="button"
                              >
                                <Pencil size={14} /> แก้ไข
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p>ยังไม่มีออเดอร์ของเครื่องนี้ใน Google Sheet</p>
                  )}
                  {canManageProductionOrders && (
                    <form className="production-order-form" onSubmit={saveProductionOrder}>
                      <div className="production-order-form-title">
                        <strong>{productionOrderForm.rowNumber ? "แก้ไขออเดอร์" : "เพิ่มออเดอร์ใหม่"}</strong>
                        {productionOrderForm.rowNumber && (
                          <button type="button" onClick={() => setProductionOrderForm(emptyProductionOrderForm)}>
                            ล้างฟอร์ม
                          </button>
                        )}
                      </div>
                      <input
                        inputMode="numeric"
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, no: event.target.value }))}
                        placeholder="ลำดับผลิต เช่น 1, 2, 3"
                        value={productionOrderForm.no}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, orderNo: event.target.value }))}
                        placeholder="เลขออเดอร์ / Order No."
                        value={productionOrderForm.orderNo}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, productName: event.target.value }))}
                        placeholder="Part Name / รุ่น"
                        value={productionOrderForm.productName}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, partNo: event.target.value }))}
                        placeholder="รหัสชิ้นงาน / Part No."
                        value={productionOrderForm.partNo}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, rmNo: event.target.value }))}
                        placeholder="RM No. / Material"
                        value={productionOrderForm.rmNo}
                      />
                      <input
                        inputMode="numeric"
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, orderQty: event.target.value }))}
                        placeholder="ยอดสั่งซื้อ"
                        value={productionOrderForm.orderQty}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, dueDate: event.target.value }))}
                        placeholder="วันที่ต้องการ"
                        value={productionOrderForm.dueDate}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, shift: event.target.value }))}
                        placeholder="กะ / Shift"
                        value={productionOrderForm.shift}
                      />
                      <input
                        onChange={(event) => setProductionOrderForm((prev) => ({ ...prev, status: event.target.value }))}
                        placeholder="สถานะการผลิต"
                        value={productionOrderForm.status}
                      />
                      <button className="primary-button" disabled={savingProductionOrder} type="submit">
                        <Save size={16} /> {savingProductionOrder ? "กำลังบันทึก" : "บันทึกออเดอร์"}
                      </button>
                    </form>
                  )}
                </div>
                <label>
                  
                  ค้นหารุ่น / Search Part
                  <div className="input-with-icon">
                    <Search size={16} />
                    <input
                      value={productSearch}
                      onChange={(event) => setProductSearch(event.target.value)}
                      placeholder="ชิ้นงาน / รหัสชิ้นงาน / Product / Part No."
                      type="search"
                    />
                  </div>
                </label>
                <label>
                  <span className="label-text">รุ่น / Model <RequiredMark /></span>
                  <input
                    className="production-main-input"
                    onChange={(event) => updateProductField("productName", event.target.value)}
                    required
                    type="text"
                    value={draft.productName}
                  />
                  <select
                    aria-label="เลือกรุ่นจากประวัติเก่า"
                    className="production-inline-history-select"
                    onChange={(event) => {
                      updateProductField("productName", event.target.value);
                      event.currentTarget.value = "";
                    }}
                    value=""
                  >
                    <option value="">เลือกรุ่นจากประวัติเก่า</option>
                    {productNameOptions.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="label-text">รหัสชิ้นงาน / Part No. <RequiredMark /></span>
                  <input
                    className="production-main-input"
                    onChange={(event) => updateProductField("partNo", event.target.value)}
                    required
                    type="text"
                    value={draft.partNo}
                  />
                  <select
                    aria-label="เลือก Part No. จากประวัติเก่า"
                    className="production-inline-history-select"
                    onChange={(event) => {
                      updateProductField("partNo", event.target.value);
                      event.currentTarget.value = "";
                    }}
                    value=""
                  >
                    <option value="">เลือก Part No. จากประวัติเก่า</option>
                    {partNoOptions.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="label-text">ขั้นตอน / Step <RequiredMark /></span>
                  <input
                    className="production-main-input"
                    onChange={(event) => updateProductField("step", event.target.value)}
                    placeholder="-"
                    required
                    type="text"
                    value={draft.step}
                  />
                  <select
                    aria-label="เลือก Step จากประวัติเก่า"
                    className="production-inline-history-select"
                    onChange={(event) => {
                      updateProductField("step", event.target.value);
                      event.currentTarget.value = "";
                    }}
                    value=""
                  >
                    <option value="">เลือก Step จากประวัติเก่า</option>
                    {stepOptions.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="production-material-field">
                  <span className="label-text">วัตถุดิบผลิต / Material of Production</span>
                  <input
                    className="production-main-input"
                    onChange={(event) => {
                      recordEmployeeDraftEvent("แก้ Material of production", event.target.value || "-");
                      setDraft({ ...draft, materialOfProduction: event.target.value });
                    }}
                    placeholder="วัตถุดิบผลิต / Material of Production"
                    type="text"
                    value={draft.materialOfProduction || ""}
                  />
                </label>
              </div>
              <div className="runtime-panel">
                {!isEmployeeEntry && (
                  <div className="runtime-current-clock">
                    <span>เวลาปัจจุบัน / Current Time</span>
                    <strong>{formatClock(employeeReportNow)}</strong>
                  </div>
                )}
                <label className="runtime-input-block">
                  <span>เวลาตามกะ / Shift Time <RequiredMark /></span>
                  <div className="runtime-input-row">
                    <input
                      max={maxShiftWorkMinutes}
                      min="0"
                      onChange={(event) => {
                        if (!isEmployeeEntry) updateWorkMinutes(event.target.value);
                      }}
                      readOnly={isEmployeeEntry}
                      required
                      type="number"
                      value={isEmployeeEntry ? numberInputValue(visibleWorkMinutes) : draft.workMinutes}
                    />
                    <b>นาที</b>
                  </div>
                  {isEmployeeEntry && (
                    <small className="field-help">คำนวณอัตโนมัติจากเวลาจริงในกะ 08:00-20:00 / 20:00-08:00 หักพัก H แล้ว สูงสุด {maxShiftWorkMinutes} นาที</small>
                  )}
                </label>
                <label className="runtime-input-block">
                  <span>ความเร็วเครื่องจักร / Machine Speed <RequiredMark /></span>
                  <div className="runtime-input-row">
                    <input
                      min="0"
                      onChange={(event) => handleNumber("machineSpeed", event.target.value)}
                      step="0.01"
                      type="number"
                      value={numberInputValue(draft.machineSpeed)}
                    />
                    <b>ชิ้น/นาที</b>
                  </div>
                </label>
                <label className="runtime-input-block">
                  <span>จำนวนคาวิตี้ / Cavity Count <RequiredMark /></span>
                  <div className="runtime-input-row">
                    <input
                      min="0"
                      onChange={(event) => handleNumber("cavityQty", event.target.value)}
                      step="1"
                      type="number"
                      value={numberInputValue(draft.cavityQty)}
                    />
                    <b>ช่อง</b>
                  </div>
                </label>
                <div>
                  <span>เวลาหยุด / Downtime</span>
                  <strong>{formatRate(visibleDowntimeMinutes)} นาที</strong>
                </div>
                <div>
                  <span>เวลาตามจริง (เวลาโลก) / Actual Clock Time</span>
                  <strong>{formatRate(liveClockWorkMinutes)} นาที</strong>
                  {isEmployeeEntry && visibleWorkStartedDate && (
                    <small className="runtime-live-start">
                      เริ่มผลิต {formatThailandDateTime(visibleWorkStartedDate)} · ผู้กด {visibleWorkStartedUser} · นับสด{" "}
                      {formatDurationMinutes(liveClockWorkMinutes)}
                    </small>
                  )}
                </div>
              </div>

              <div className="section-title compact">
                <TableProperties size={19} />
                <h2>ยอดผลิต / Production Output</h2>
              </div>
              <div className="form-grid three output-quantity-grid">
                <label className="good-quantity-field">
                  <span className="label-text">จำนวนงานดี / Good quantity <RequiredMark /></span>
                  <input className="good-quantity-input" value={numberInputValue(draft.goodQty)} onChange={(event) => handleNumber("goodQty", event.target.value)} min="0" type="number" />
                </label>
                <label className="ng-quantity-field">
                  <span className="label-text">จำนวนงานเสีย / NG quantity</span>
                  <input className="ng-quantity-input" value={numberInputValue(draft.ngQty)} onChange={(event) => handleNumber("ngQty", event.target.value)} min="0" type="number" />
                </label>
                <label>
                  <span className="label-text">Test / ตรวจชิ้นงาน</span>
                  <input value={numberInputValue(draft.testQty)} onChange={(event) => handleNumber("testQty", event.target.value)} min="0" type="number" />
                </label>
              </div>

              <div className="section-title compact">
                <History size={19} />
                <h2>เวลาหยุด / Downtime</h2>
              </div>
              <p className="slot-help">
                {isEmployeeEntry
                  ? "กดหัวข้อใดก่อนก็ได้ ปุ่มแรกคือเวลาเริ่มงานจริง จากนั้นกดหัวข้อใหม่เพื่อหยุดหัวข้อก่อนหน้าและเริ่มนับหัวข้อใหม่"
                  : "กรอกเวลาหยุดเป็นนาทีจริง ระบบจะไม่คูณ 5 นาที และจะนำไปคำนวณ OEE/ปัญหาตามนาทีที่กรอก"}
              </p>
              {isEmployeeEntry && currentMachineSharedStatus && (
                <div className="employee-shared-entry-status" aria-live="polite">
                  <div>
                    <span>สถานะสดเครื่องนี้ / Live Machine Status</span>
                    <strong>{currentMachineSharedActivity || "กำลังกรอกอยู่"}</strong>
                  </div>
                  <p>
                    ผู้กรอก: {currentMachineSharedStatus.userName || "-"} · อัปเดตล่าสุด{" "}
                    {formatSharedStatusTime(currentMachineSharedStatus.entryUpdatedAt || currentMachineSharedStatus.updatedAt)}
                  </p>
                  {sharedWorkStartedDate && (
                    <p className="shared-work-start">
                      เริ่มผลิต: {formatThailandDateTime(sharedWorkStartedDate)} · ผู้กด {currentMachineSharedStatus.userName || "-"} · เวลาผลิตสด{" "}
                      {formatDurationMinutes(currentMachineSharedWorkMinutes || 0)}
                    </p>
                  )}
                  <p>
                    {currentMachineSharedStatus.productName || "-"} / {currentMachineSharedStatus.partNo || "-"} · Good{" "}
                    {formatNumber(currentMachineSharedStatus.goodQty || 0)} · NG {formatNumber(currentMachineSharedStatus.ngQty || 0)} · Downtime{" "}
                    {formatRate(currentMachineSharedStatus.downtimeMinutes || 0)} นาที
                  </p>
                  <p>
                    Material {currentMachineSharedStatus.materialOfProduction || "-"} · Speed{" "}
                    {formatRate(currentMachineSharedStatus.machineSpeed || 0)} · Cavity {formatNumber(currentMachineSharedStatus.cavityQty || 0)} ·
                    Test {formatNumber(currentMachineSharedStatus.testQty || 0)}
                  </p>
                  <p>
                    Work {formatRate(currentMachineSharedStatus.workMinutes || 0)} นาที · Normal{" "}
                    {formatRate(currentMachineSharedStatus.normalMinutes || 0)} นาที · Note {currentMachineSharedStatus.note || "-"}
                  </p>
                </div>
              )}
              <div className="downtime-grid">
                {isEmployeeEntry && (
                  <label className={`downtime-card ${getExcelCodeTone(productionWorkExcelCode)}`}>
                    <button
                      className={`downtime-press-button ${getExcelCodeTone(productionWorkExcelCode)} ${getEmployeeTimerToneClass("work")} ${employeeActiveTimer?.key === "work" ? "active-timer" : ""} ${currentMachineSharedTimerKey === "work" ? "shared-active-timer" : ""}`}
                      disabled={!canPressEmployeeTimerForRole(session.role, "work")}
                      onClick={pressEmployeeWorkStartRealtime}
                      title={!canPressEmployeeTimerForRole(session.role, "work") ? `Role ${employeeRoleLabel(session.role)} ไม่มีสิทธิ์กด A` : undefined}
                      type="button"
                    >
                      <span className="downtime-button-code">{productionWorkExcelCode}</span>
                      <span className="downtime-button-title">การทำงาน / เริ่มงานจริง</span>
                      <span className="downtime-button-action">กดบันทึกเวลาปัจจุบัน</span>
                      กดเริ่มงานจริงเวลาปัจจุบัน
                    </button>
                    {currentMachineSharedTimerKey === "work" && currentMachineSharedStatus && (
                      <small className="shared-topic-note">
                        {currentMachineSharedActivity || "กำลังกรอกอยู่"} · ผู้กรอก {currentMachineSharedStatus.userName || "-"}
                        {currentMachineSharedLiveMinutes !== null ? ` · ใช้เวลา ${formatDurationMinutes(currentMachineSharedLiveMinutes)}` : ""}
                      </small>
                    )}
                    <small>{employeeWorkStartedAt ? `เริ่มงานจริง ${formatClock(employeeWorkStartedDate ?? employeeReportNow)}` : "ยังไม่กดเริ่มงานจริง"}</small>
                    {employeeActiveTimer?.key === "work" && <small className="downtime-press-time">กำลังนับ A อยู่</small>}
                    {employeeWorkStartedAt && <small className="downtime-press-time">นับเวลางานจริงแล้ว {employeeWorkElapsed}</small>}
                    {renderEmployeeTimerHistory("work")}
                  </label>
                )}
                {downtimeFields.map((field) => (
                  <label className={`downtime-card ${getExcelCodeTone(downtimeExcelCodes[field.key])}`} key={field.key}>
                    {isEmployeeEntry ? (
                      <button
                        className={`downtime-press-button ${getExcelCodeTone(downtimeExcelCodes[field.key])} ${getEmployeeTimerToneClass(field.key)} ${employeeActiveTimer?.key === field.key ? "active-timer" : ""} ${currentMachineSharedTimerKey === field.key ? "shared-active-timer" : ""}`}
                        disabled={!canPressEmployeeTimerForRole(session.role, field.key)}
                        onClick={() => pressEmployeeDowntimeRealtime(field.key)}
                        title={
                          !canPressEmployeeTimerForRole(session.role, field.key)
                            ? `Role ${employeeRoleLabel(session.role)} ไม่มีสิทธิ์กด ${downtimeExcelCodes[field.key]}`
                            : undefined
                        }
                        type="button"
                      >
                        <span className="downtime-button-code">{downtimeExcelCodes[field.key]}</span>
                        <span className="downtime-button-title">{field.label}</span>
                        <span className="downtime-button-action">กดบันทึกเวลาปัจจุบัน</span>
                        กดบันทึกเวลาปัจจุบัน
                      </button>
                    ) : (
                      <div className="downtime-slot-input">
                        <input
                          value={numberInputValue(Number(draft[field.key] || 0))}
                          onChange={(event) => updateDowntimeMinutes(field.key, event.target.value)}
                          min="0"
                          step="0.01"
                          type="number"
                        />
                        <b>นาที</b>
                      </div>
                    )}
                    <small>{formatRate(visibleDowntimeFieldMinutes(field.key))} นาที</small>
                    {isEmployeeEntry && downtimePressTimes[field.key] && (
                      <small className="downtime-press-time">กดล่าสุด {downtimePressTimes[field.key]}</small>
                    )}
                    {isEmployeeEntry && currentMachineSharedTimerKey === field.key && currentMachineSharedStatus && (
                      <small className="shared-topic-note">
                        {currentMachineSharedActivity || "กำลังกรอกอยู่"} · ผู้กรอก {currentMachineSharedStatus.userName || "-"}
                        {currentMachineSharedLiveMinutes !== null ? ` · ใช้เวลา ${formatDurationMinutes(currentMachineSharedLiveMinutes)}` : ""}
                      </small>
                    )}
                    {isEmployeeEntry && employeeActiveTimer?.key === field.key && <small className="downtime-press-time">กำลังนับหัวข้อนี้อยู่</small>}
                    {isEmployeeEntry && renderEmployeeTimerHistory(field.key)}
                  </label>
                ))}
              </div>

              <label>
                หมายเหตุ / Notes
                <textarea value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} rows={3} />
              </label>

              {false && isEmployeeEntry && (
                <section className="employee-live-report" aria-live="polite">
                  <div className="employee-live-report-heading">
                    <div>
                      <span>รายงานสดพนักงาน / Realtime employee report</span>
                      <h3>รายงานสดการกรอกยอดพนักงาน / Live Employee Report</h3>
                    </div>
                    <strong>{formatClock(employeeReportNow)}</strong>
                  </div>
                  <div className="employee-live-report-grid">
                    <div className="employee-work-start-card">
                      <span>A การทำงาน / เริ่มงานจริง</span>
                      <b>{employeeWorkStartedLabel}</b>
                      <small>{employeeWorkStartedAt ? `นับเวลางานจริง ${employeeWorkElapsed}` : "ยังไม่กดหัวข้อแรก ระบบยังไม่นับเวลาผลิต"}</small>
                    </div>
                    <div>
                      <span>อัปเดตล่าสุด / Last Updated</span>
                      <b>{employeeDraftUpdatedLabel}</b>
                      <small>รวมเวลาการกรอกอัตโนมัติ {employeeEntryElapsed}</small>
                    </div>
                    <div>
                      <span>ช่วงเวลาการกรอก / Entry Period</span>
                      <b>
                        {draft.recordDate || getTodayInputValue()} {draft.recordTime || getCurrentTimeInputValue()} - {formatClock(employeeReportNow)}
                      </b>
                      <small>ใช้เวลา {employeeEntryElapsed}</small>
                    </div>
                    <div>
                      <span>วันที่ผลิต / กะ</span>
                      <b>{draft.date || getTodayInputValue()}</b>
                      <small>
                        {shiftLabel(draft.shift)} · {shiftWindowLabel(draft.date, draft.shift)}
                      </small>
                    </div>
                    <div>
                      <span>เครื่อง / ไลน์</span>
                      <b>{currentMachine.name}</b>
                      <small>{draft.productName || "-"}</small>
                    </div>
                    <div>
                      <span>รหัสชิ้นงาน / ขั้นตอน / Part No. / Step</span>
                      <b>{draft.partNo || "-"}</b>
                      <small>ขั้นตอน / Step {draft.step || "-"}</small>
                    </div>
                    <div>
                      <span>ยอดผลิต / Production Output</span>
                      <b>งานดี / Good {formatNumber(draft.goodQty || 0)}</b>
                      <small>
                        งานเสีย / NG {formatNumber(draft.ngQty || 0)} / Test {formatNumber(draft.testQty || 0)}
                      </small>
                    </div>
                    <div>
                      <span>เวลาผลิต / Run Time</span>
                      <b>{formatNumber(visibleWorkMinutes)} นาที</b>
                      <small>
                        เวลาหยุด / Downtime {formatRate(visibleDowntimeMinutes)} / Normal {formatRate(liveNormalMinutes)}
                      </small>
                    </div>
                  </div>
                  <div className="employee-live-downtime">
                    <span>รายละเอียดเวลาหยุด / Downtime Details</span>
                    {employeeDowntimeDetails.length > 0 ? (
                      <div>
                        {employeeDowntimeDetails.map((item) => (
                          <em key={item.key}>
                            {item.label}: {formatRate(item.minutes)} นาที{item.lastPressed ? ` (กดล่าสุด ${item.lastPressed})` : ""}
                          </em>
                        ))}
                      </div>
                    ) : (
                      <p>ยังไม่มีการกดหัวข้อเวลาหยุด</p>
                    )}
                  </div>
                  <div className="employee-live-timeline">
                    <span>ประวัติการกรอกล่าสุด / Recent Entry History</span>
                    {employeeDraftTimeline.length > 0 ? (
                      <ol>
                        {employeeDraftTimeline.map((item) => (
                          <li key={item.id}>
                            <time>{new Date(item.at).toLocaleTimeString("th-TH")}</time>
                            <b>{item.label}</b>
                            {item.value && <small>{item.value}</small>}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p>ยังไม่มีประวัติการแก้ไขร่าง</p>
                    )}
                  </div>
                </section>
              )}
              </fieldset>

              <div className="form-actions">
                <button
                  className={`primary-button ${canSubmitProduction ? "" : "restricted-submit-button"}`}
                  disabled={!canSubmitProduction || saving}
                  title={!canSubmitProduction ? "อนุญาตเฉพาะ Admin และ Production เท่านั้น" : undefined}
                  type="submit"
                >
                  <Save size={18} /> {saving ? "กำลังบันทึก" : editingLog ? "บันทึกการแก้ไข" : isEmployeeEntry ? "ส่งยอดบันทึก" : "บันทึกยอด"}
                </button>
                <button className="ghost-button" disabled={readOnlyEntry} onClick={() => resetDraft()} type="button">
                  {editingLog ? "ยกเลิกแก้ไข" : "ล้างฟอร์ม"}
                </button>
              </div>
            </form>

            <aside className="entry-summary">
              <div className="summary-block">
                <span>เครื่องที่เลือก / Selected Machine</span>
                <strong>{currentMachine.name}</strong>
                <p>{currentMachine.hasStep ? "มี Step ใน Excel" : "ไม่มี Step ใน Excel"}</p>
              </div>
              <div className="summary-block">
                <span>รุ่นในเครื่องนี้ / Machine Parts</span>
                <strong>{formatNumber(machineProducts.length)}</strong>
                <p>อิงจาก OEE-2026.xlsx</p>
              </div>
              <div className="recent-list">
                <h3>รายการล่าสุด / Recent Entries</h3>
                {entryDateLogs.map((log) => (
                  <div className="recent-item" key={log.id}>
                    <b>{log.machineName}</b>
                    <span>
                      {log.date} · {shiftLabel(log.shift)} · {shiftWindowLabel(log.date, log.shift)} · {log.productName} · Good {formatNumber(log.goodQty)} · Speed {formatRate(log.machineSpeed ?? 0)}
                    </span>
                  </div>
                ))}
                {entryDateLogs.length === 0 && <p className="empty-text">ยังไม่มีรายการของวันที่ {draft.date}</p>}
              </div>
            </aside>
          </section>
        ) : null}</RetainedMenu>

        {<RetainedMenu active={tab === "dashboard"}>{tab === "dashboard" ? (
          <section className="dashboard-layout">
            <MonthlyProductionReport logs={allLogs} />
            <div className="kpi-grid">
              <Kpi label="งานดี / Good" value={formatNumber(summary.good)} tone="green" />
              <Kpi label="งานเสีย / NG" value={formatNumber(summary.ng)} tone="red" />
              <Kpi label="คุณภาพ / Quality" value={formatPercent(summary.quality)} tone="blue" />
              <Kpi label="ความพร้อมเดินเครื่อง / Availability" value={formatPercent(summary.availability)} tone="amber" />
              <Kpi label="เวลาหยุด / Downtime" value={`${formatNumber(summary.downtime)} นาที`} tone="red" />
              <Kpi label="รายการบันทึก / Logs" value={formatNumber(dashboardLogs.length)} tone="neutral" />
            </div>
            <FiltersBar filters={dashboardFilters} machines={machines} setFilters={setDashboardFilters} />
            {summary.capacityMatchedLogs < dashboardLogs.length && <p className="capacity-target-warning">เป้าหมายจากชีตใหม่ยังจับคู่ไม่ครบ {dashboardLogs.length-summary.capacityMatchedLogs} รายการ — แสดง “—” เมื่อเป้ารวมไม่ครบ และไม่ใช้เป้าหมายเก่าแทน / Some new-sheet targets are missing; incomplete totals show “—” without old-target fallback.</p>}
            {dashboardEmptyMessage && (
              <FilterEmptyNotice
                latestDate={dashboardAvailableDateRange?.lastDate}
                message={dashboardEmptyMessage}
                onClearDates={clearDashboardDates}
                onUseLatest={useLatestDashboardDate}
              />
            )}
            <MachineComparisonPanel
              capacityContext={dashboardCapacityContext}
              logs={dashboardLogs}
              machines={machines}
              selectedMachineIds={getFilterMachineIds(dashboardFilters)}
            />
            <OeeSummaryChart downtimeItems={downtime} summary={summary} />
            <ReliabilitySummary logs={dashboardLogs} />
            <DailyMachineProfessionalTrendChart capacityContext={dashboardCapacityContext} logs={dashboardLogs} machines={machines} />
            <MachineCapacityDashboard capacityContext={dashboardCapacityContext} logs={dashboardLogs} machines={machines} />
            <PartNoSummary logs={dashboardLogs} />
            <MachineRanking logs={dashboardLogs} machines={machines} />
            <Trend logs={dashboardLogs} />
          </section>
        ) : null}</RetainedMenu>}

        {<RetainedMenu active={tab === "capacity"}>{tab === "capacity" ? (
          <ProductionCapacityView
            data={productionCapacity}
            error={productionCapacityError}
            loading={productionCapacityLoading}
            onRefresh={loadProductionCapacity}
            search={productionCapacitySearch}
            selectedGroup={productionCapacityGroup}
            selectedMachine={productionCapacityMachine}
            selectedPart={productionCapacityPart}
            selectedPercent={productionCapacityPercent}
            setSearch={setProductionCapacitySearch}
            setSelectedGroup={(value) => {
              setProductionCapacityGroup(value);
              setProductionCapacityMachine("");
              setProductionCapacityPart("");
            }}
            setSelectedMachine={(value) => {
              setProductionCapacityMachine(value);
              setProductionCapacityPart("");
            }}
            setSelectedPart={setProductionCapacityPart}
            setSelectedPercent={setProductionCapacityPercent}
          />
        ) : null}</RetainedMenu>}

        {<RetainedMenu active={tab === "reports"}>{tab === "reports" ? (
          <section className="reports-layout">
            <FiltersBar filters={reportFilters} machines={machines} setFilters={setReportFilters} />
            <div className="analysis-panel"><button type="button" className="ghost-button" disabled={reportDataLoading} onClick={() => setReportRefresh(v => v+1)}>{reportDataLoading ? "กำลังโหลดประวัติการผลิต…" : "โหลดประวัติการผลิตใหม่"}</button><p>รายงานใช้ประวัติจากชีตสูงสุด 100,000 รายการ รวมรายการในระบบตามตัวกรอง</p>{reportDataError && <p role="alert">{reportDataError}</p>}</div>
            {reportEmptyMessage && <FilterEmptyNotice latestDate={reportAvailableDateRange?.lastDate} message={reportEmptyMessage} onClearDates={clearReportDates} onUseLatest={useLatestReportDate} />}
            <ProductionReport logs={reportDataLoading ? [] : reportLogs} machines={machines} products={canonicalProducts} />
          </section>
        ) : null}</RetainedMenu>}

        {<RetainedMenu active={tab === "productionSearch"}>{tab === "productionSearch" ? <ProductionSearch
          logs={reportDataLoading ? [] : (reportRemoteLogs || []).map(log => withCanonicalMachineName(log, machineNameById))}
          loading={reportDataLoading}
          error={!remoteEnabled ? "ยังไม่ได้เชื่อมต่อ Google Sheet" : reportDataError}
          onRefresh={() => setReportRefresh(v => v+1)} /> : null}</RetainedMenu>}

        {<RetainedMenu active={tab === "tooling"}>{tab === "tooling" ? <ToolingList /> : null}</RetainedMenu>}
        {<RetainedMenu active={tab === "complaints"}>{tab === "complaints" ? <CustomerComplaints session={session} /> : null}</RetainedMenu>}
        {<RetainedMenu active={tab === "spare"}>{tab === "spare" ? <section className="tooling-list" aria-label="Spare Part Management System"><h2>Spare Part Management System</h2><p>การจัดการอะไหล่ / ยังไม่มีข้อมูลอะไหล่</p></section> : null}</RetainedMenu>}
        {<RetainedMenu active={tab === "defects"}>{tab === "defects" ? <DefectStatistics logs={reportAllLogs} loading={reportDataLoading} error={reportDataError} onRefresh={() => setReportRefresh(v => v+1)} /> : null}</RetainedMenu>}
        {<RetainedMenu active={tab === "history"}>{tab === "history" ? (
          <section className="table-view">
            <FiltersBar filters={historyFilters} machines={machines} setFilters={setHistoryFilters} />
            {historyEmptyMessage && (
              <FilterEmptyNotice
                latestDate={historyAvailableDateRange?.lastDate}
                message={historyEmptyMessage}
                onClearDates={clearHistoryDates}
                onUseLatest={useLatestHistoryDate}
              />
            )}
            <div className="table-toolbar">
              <div className="input-with-icon search-box">
                <Search size={16} />
                <input
                  value={historySearch}
                  onChange={(event) => setHistorySearch(event.target.value)}
                  placeholder="ค้นหาเครื่อง รุ่น หรือ Part No."
                  type="search"
                />
              </div>
              <button className="ghost-button danger" onClick={clearLocal} type="button">
                ล้าง local
              </button>
            </div>
            <LogsTable logs={searchedHistory} onEdit={editLog} />
          </section>
        ) : null}</RetainedMenu>}

        {<RetainedMenu active={tab === "master"}>{tab === "master" ? (
          <section className="table-view">
            <nav className="tooling-subnav" aria-label="เมนูเครื่องจักร / Machine menu">
              <button type="button" aria-pressed={machineSection === 'list'} onClick={() => setMachineSection('list')}>รายการเครื่องจักร / Machine List</button>
              <button type="button" aria-pressed={machineSection === 'maintenance'} onClick={() => setMachineSection('maintenance')}>แผนซ่อมบำรุง / Maintenance Plan</button>
              <button type="button" aria-pressed={machineSection === 'repair'} onClick={() => setMachineSection('repair')}>รายการซ่อมเครื่องจักร / Machine Repair List</button>
            </nav>
            <div hidden={machineSection !== 'list'}>
            <EquipmentRegistry machines={machines} />
            <div className="master-stats">
              <Kpi label="เครื่องจักร / Machines" value={formatNumber(machines.length)} tone="green" />
              <Kpi label="ชิ้นงาน / Products" value={formatNumber(canonicalProducts.length)} tone="blue" />
              <Kpi label="ประวัติต้นทาง / Seed logs" value={formatNumber(seedLogs.length)} tone="amber" />
            </div>
            <MasterTable products={canonicalProducts} />
            </div>
            {machineSection === 'maintenance' && <section className="tooling-list" aria-label="แผนซ่อมบำรุง / Maintenance Plan">
              <header><div><p>การบำรุงรักษาเครื่องจักร / Machine Maintenance</p><h2>แผนซ่อมบำรุง / Maintenance Plan</h2></div></header>
              <p>ยังไม่ได้เชื่อมต่อข้อมูลแผนซ่อมบำรุง / Maintenance plan data is not connected yet.</p>
            </section>}
            {machineSection === 'repair' && <section className="tooling-list" aria-label="รายการซ่อมเครื่องจักร / Machine Repair List">
              <header><div><p>การซ่อมเครื่องจักร / Machine Repair</p><h2>รายการซ่อมเครื่องจักร / Machine Repair List</h2></div></header>
              <p>ยังไม่ได้เชื่อมต่อข้อมูลรายการซ่อมเครื่องจักร / Machine repair data is not connected yet.</p>
            </section>}
          </section>
        ) : null}</RetainedMenu>}

        {<RetainedMenu active={tab === "users"}>{tab === "users" ? <UsersAdmin currentUsername={session.username} /> : null}</RetainedMenu>}
      </main>

      {confirmSaveDialog && (
        <div className="confirm-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-save-dialog-title">
          <div className="confirm-modal">
            <div className="confirm-modal-icon">
              <AlertTriangle size={30} />
            </div>
            <h2 id="confirm-save-dialog-title">{confirmSaveDialog.title}</h2>
            <p>{confirmSaveDialog.message}</p>
            <div className="modal-actions">
              <button
                className={`primary-button ${canSubmitProduction ? "" : "restricted-submit-button"}`}
                type="button"
                autoFocus
                disabled={!canSubmitProduction || saving}
                title={!canSubmitProduction ? "อนุญาตเฉพาะ Admin และ Production เท่านั้น" : undefined}
                onClick={() => void saveDraft()}
              >
                ยืนยันบันทึก
              </button>
              <button className="ghost-button" type="button" disabled={saving} onClick={() => setConfirmSaveDialog(null)}>
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingEmployeeTimer && (
        <div className="confirm-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-entry-dialog-title">
          <div className="confirm-modal">
            <div className="confirm-modal-icon">
              <AlertTriangle size={30} />
            </div>
            <h2 id="confirm-entry-dialog-title">ยืนยันการกรอก / Confirm Entry</h2>
            <p>
              ต้องการบันทึกเวลา {pendingEmployeeTimer.label} เวลา {pendingEmployeeTimer.pressedTime} ใช่หรือไม่
            </p>
            {employeeTimerRequiresReason(pendingEmployeeTimer.key) && (
              <label className="employee-reason-field">
                <span>เหตุผล / Reason</span>
                <textarea
                  autoFocus
                  value={pendingEmployeeTimerReason}
                  onChange={(event) => setPendingEmployeeTimerReason(event.target.value)}
                  placeholder="กรอกเหตุผลก่อนยืนยัน"
                  rows={3}
                />
              </label>
            )}
            <div className="modal-actions">
              <button
                className="primary-button"
                type="button"
                autoFocus={!employeeTimerRequiresReason(pendingEmployeeTimer.key)}
                disabled={employeeTimerRequiresReason(pendingEmployeeTimer.key) && !pendingEmployeeTimerReason.trim()}
                onClick={confirmEmployeeTimer}
              >
                ยืนยัน
              </button>
              <button className="ghost-button" type="button" onClick={() => {
                setPendingEmployeeTimerReason("");
                setPendingEmployeeTimer(null);
              }}>
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}

      {successDialog && (
        <div className="success-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="success-dialog-title">
          <div className="success-modal">
            <div className="success-modal-icon">
              <CheckCircle2 size={30} />
            </div>
            <h2 id="success-dialog-title">{successDialog.title}</h2>
            <p>{successDialog.message}</p>
            <button className="primary-button" type="button" autoFocus onClick={() => setSuccessDialog(null)}>
              ยืนยัน
            </button>
          </div>
        </div>
      )}

      {problemDialog && (
        <div className="problem-modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="problem-dialog-title">
          <div className="problem-modal">
            <div className="problem-modal-icon">
              <AlertTriangle size={30} />
            </div>
            <h2 id="problem-dialog-title">{problemDialog.title}</h2>
            <p>{problemDialog.message}</p>
            <button className="ghost-button danger" type="button" autoFocus onClick={() => setProblemDialog(null)}>
              ยืนยัน
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const emptyUserForm = {
  username: "",
  displayName: "",
  password: "",
  role: "production" as AppRole,
};

const userRoleOptions: Array<{ value: AppRole; label: string }> = [
  { value: "production", label: "การผลิต / Production" },
  { value: "qc", label: "QC" },
  { value: "tooling_repair", label: "Tooling repair" },
  { value: "technician", label: "Technician" },
  { value: "planning", label: "Planing" },
  { value: "admin", label: "Admin" },
];

const createEmptyPasswordForm = (username: string) => ({
  username,
  password: "",
  confirmPassword: "",
});

const createEmptyEditUserForm = (username = "", displayName = "", role: AppRole = "production") => ({
  username,
  displayName,
  role,
});

function UsersAdmin({ currentUsername }: { currentUsername: string }) {
  const [users, setUsers] = useState<AppUserSummary[]>([]);
  const [form, setForm] = useState(emptyUserForm);
  const [editUserForm, setEditUserForm] = useState(() => createEmptyEditUserForm());
  const [passwordForm, setPasswordForm] = useState(() => createEmptyPasswordForm(currentUsername));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [savingUser, setSavingUser] = useState(false);
  const [savingEditUser, setSavingEditUser] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    listUsers()
      .then((nextUsers) => {
        if (active) setUsers(nextUsers);
      })
      .catch((userError) => {
        if (active) setError(userError instanceof Error ? userError.message : "โหลดรายชื่อผู้ใช้ไม่สำเร็จ");
      });
    return () => {
      active = false;
    };
  }, []);

  const submitUser = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    setSavingUser(true);
    try {
      const nextUsers = await createUser(form);
      setUsers(nextUsers);
      setMessage(`สร้างผู้ใช้ ${form.username.trim().toLowerCase()} แล้ว`);
      setForm(emptyUserForm);
    } catch (userError) {
      setError(userError instanceof Error ? userError.message : "สร้างผู้ใช้ไม่สำเร็จ");
    } finally {
      setSavingUser(false);
    }
  };

  const removeUser = async (username: string) => {
    setMessage("");
    setError("");
    try {
      setUsers(await deleteUser(username));
      setMessage(`ลบผู้ใช้ ${username} แล้ว`);
    } catch (userError) {
      setError(userError instanceof Error ? userError.message : "ลบผู้ใช้ไม่สำเร็จ");
    }
  };

  const selectUserForEdit = (user: AppUserSummary) => {
    setMessage("");
    setError("");
    setEditUserForm(createEmptyEditUserForm(user.username, user.displayName, user.role));
    setPasswordForm(createEmptyPasswordForm(user.username));
  };

  const submitEditUser = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    if (!editUserForm.username) {
      setError("กรุณาเลือกผู้ใช้งานที่ต้องการแก้ไข");
      return;
    }
    setSavingEditUser(true);
    try {
      const nextUsers = await updateUser(editUserForm);
      setUsers(nextUsers);
      setMessage(`แก้ไขชื่อและ Role ผู้ใช้งาน ${editUserForm.username} แล้ว`);
      const updatedUser = nextUsers.find((user) => user.username === editUserForm.username);
      setEditUserForm(createEmptyEditUserForm(
        updatedUser?.username || editUserForm.username,
        updatedUser?.displayName || editUserForm.displayName,
        updatedUser?.role || editUserForm.role,
      ));
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : "แก้ไขผู้ใช้งานไม่สำเร็จ");
    } finally {
      setSavingEditUser(false);
    }
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    if (passwordForm.password !== passwordForm.confirmPassword) {
      setError("รหัสผ่านใหม่และยืนยันรหัสผ่านไม่ตรงกัน");
      return;
    }
    setChangingPassword(true);
    try {
      const nextUsers = await changePassword(passwordForm.username, passwordForm.password);
      setUsers(nextUsers);
      setMessage(`เปลี่ยนรหัสผ่าน ${passwordForm.username} แล้ว`);
      setPasswordForm(createEmptyPasswordForm(passwordForm.username));
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "เปลี่ยนรหัสผ่านไม่สำเร็จ");
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <section className="users-layout">
      <form className="user-form" onSubmit={submitUser}>
        <div className="section-title">
          <UserPlus size={20} />
          <h2>สร้างผู้ใช้งาน / Create User</h2>
        </div>
        <div className="form-grid">
          <label>
            <span className="label-text">ชื่อเข้าใช้ / Username <RequiredMark /></span>
            <input
              autoComplete="off"
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              placeholder="เช่น operator01"
              required
              type="text"
              value={form.username}
            />
          </label>
          <label>
            <span className="label-text">ชื่อแสดงผล / Display Name <RequiredMark /></span>
            <input
              autoComplete="off"
              onChange={(event) => setForm({ ...form, displayName: event.target.value })}
              placeholder="เช่น Line A"
              required
              type="text"
              value={form.displayName}
            />
          </label>
          <label>
            <span className="label-text">สิทธิ์ผู้ใช้ / Role <RequiredMark /></span>
            <select
              onChange={(event) => setForm({ ...form, role: event.target.value as AppRole })}
              required
              value={form.role}
            >
              {userRoleOptions.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label-text">รหัสผ่าน / Password <RequiredMark /></span>
            <input
              autoComplete="new-password"
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="อย่างน้อย 6 ตัว"
              required
              type="password"
              value={form.password}
            />
          </label>
        </div>
        <div className="form-actions">
          <button className="primary-button" disabled={savingUser} type="submit">
            <Save size={18} /> {savingUser ? "กำลังสร้าง" : "สร้างผู้ใช้"}
          </button>
        </div>
        {message && <p className="form-message success">{message}</p>}
        {error && <p className="form-message error">{error}</p>}
      </form>

      <form className="user-form" onSubmit={submitEditUser}>
        <div className="section-title">
          <Pencil size={20} />
          <h2>แก้ไขชื่อและ Role ผู้ใช้งาน / Edit User Profile and Role</h2>
        </div>
        <div className="form-grid">
          <label>
            <span className="label-text">บัญชี / Account <RequiredMark /></span>
            <select
              onChange={(event) => {
                const selectedUser = users.find((user) => user.username === event.target.value);
                setEditUserForm(createEmptyEditUserForm(selectedUser?.username || "", selectedUser?.displayName || "", selectedUser?.role || "production"));
              }}
              required
              value={editUserForm.username}
            >
              <option value="">เลือกผู้ใช้งาน</option>
              {users.map((user) => (
                <option key={user.username} value={user.username}>
                  {user.username} - {user.displayName}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label-text">ชื่อแสดงผล / Display Name <RequiredMark /></span>
            <input
              autoComplete="off"
              onChange={(event) => setEditUserForm({ ...editUserForm, displayName: event.target.value })}
              placeholder="ชื่อที่แสดงในระบบ"
              required
              type="text"
              value={editUserForm.displayName}
            />
          </label>
          <label>
            <span className="label-text">สิทธิ์ผู้ใช้ / Role <RequiredMark /></span>
            <select
              disabled={!editUserForm.username}
              onChange={(event) => setEditUserForm({ ...editUserForm, role: event.target.value as AppRole })}
              required
              value={editUserForm.role}
            >
              {userRoleOptions.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label-text">ชื่อเข้าใช้ / Username</span>
            <input readOnly value={editUserForm.username || "-"} type="text" />
          </label>
        </div>
        <div className="form-actions">
          <button className="primary-button" disabled={savingEditUser || !editUserForm.username} type="submit">
            <Save size={18} /> {savingEditUser ? "กำลังบันทึก" : "บันทึกชื่อและ Role"}
          </button>
        </div>
      </form>

      <form className="user-form" onSubmit={submitPassword}>
        <div className="section-title">
          <KeyRound size={20} />
          <h2>เปลี่ยนรหัสผ่าน / Change Password</h2>
        </div>
        <div className="form-grid three">
          <label>
            <span className="label-text">บัญชี / Account <RequiredMark /></span>
            <select
              onChange={(event) => setPasswordForm(createEmptyPasswordForm(event.target.value))}
              required
              value={passwordForm.username}
            >
              {users.map((user) => (
                <option key={user.username} value={user.username}>
                  {user.username} - {user.displayName}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label-text">รหัสผ่านใหม่ / New Password <RequiredMark /></span>
            <input
              autoComplete="new-password"
              onChange={(event) => setPasswordForm({ ...passwordForm, password: event.target.value })}
              placeholder="อย่างน้อย 6 ตัว"
              required
              type="password"
              value={passwordForm.password}
            />
          </label>
          <label>
            <span className="label-text">ยืนยันรหัสผ่าน / Confirm Password <RequiredMark /></span>
            <input
              autoComplete="new-password"
              onChange={(event) => setPasswordForm({ ...passwordForm, confirmPassword: event.target.value })}
              placeholder="พิมพ์ซ้ำอีกครั้ง"
              required
              type="password"
              value={passwordForm.confirmPassword}
            />
          </label>
        </div>
        <div className="form-actions">
          <button className="primary-button" disabled={changingPassword} type="submit">
            <Save size={18} /> {changingPassword ? "กำลังบันทึก" : "บันทึกรหัสผ่าน"}
          </button>
        </div>
      </form>

      <div className="data-table-wrap users-table">
        <table>
          <thead>
            <tr>
              <th>ชื่อเข้าใช้ / Username</th>
              <th>ชื่อแสดง / Display name</th>
              <th>สิทธิ์ผู้ใช้ / Role</th>
              <th>ประเภท / Type</th>
              <th>วันที่สร้าง / Created</th>
              <th>การจัดการ / Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => {
              const locked = user.builtIn || user.username === currentUsername;
              return (
                <tr key={user.username}>
                  <td>{user.username}</td>
                  <td>{user.displayName}</td>
                  <td>
                    <span className={`role-pill ${user.role}`}>{user.role}</span>
                  </td>
                  <td>{user.builtIn ? "Default" : "Custom"}</td>
                  <td>{user.createdAt ? new Date(user.createdAt).toLocaleString("th-TH") : "-"}</td>
                  <td>
                    <button
                      className="ghost-button compact"
                      onClick={() => selectUserForEdit(user)}
                      title="แก้ไขชื่อและรหัสผ่าน"
                      type="button"
                    >
                      <Pencil size={16} /> แก้ไข
                    </button>
                    <button
                      className="icon-danger-button"
                      disabled={locked}
                      onClick={() => removeUser(user.username)}
                      title={locked ? "บัญชีนี้ลบไม่ได้" : "ลบผู้ใช้"}
                      type="button"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function FactoryGeofenceGate({ access, onLogout }: { access: FactoryGeofenceAccess; onLogout: () => void }) {
  const distanceText = access.distanceM === null ? "-" : `${formatNumber(Math.round(access.distanceM))} เมตร`;
  const accuracyText = access.accuracyM === null ? "-" : `${formatNumber(Math.round(access.accuracyM))} เมตร`;
  const statusMessage = access.checking
    ? "กำลังตรวจตำแหน่งปัจจุบัน..."
    : access.error || "ตำแหน่งนี้อยู่นอกพื้นที่ที่อนุญาตให้ใช้งาน";

  return (
    <main className="login-screen geofence-screen">
      <section className="login-card geofence-card">
        <div className="login-brand">
          <img alt="JR logo" className="login-logo" src={brandLogoSrc} />
          <div>
            <strong>JRTL-PMS</strong>
            <span>พื้นที่ใช้งานโรงงาน / Factory zone access</span>
          </div>
        </div>
        <div className="login-heading">
          <MapPin size={24} />
          <h1>ใช้งานได้เฉพาะในโซนโรงงาน / Factory Zone Access Only</h1>
        </div>
        <p className="geofence-message">{statusMessage}</p>
        <div className="geofence-status-grid">
          <div>
            <span>รัศมีที่อนุญาต / Allowed Radius</span>
            <strong>{formatNumber(Math.round(factoryGeofenceRadiusM))} เมตร</strong>
          </div>
          <div>
            <span>ระยะจากโรงงาน / Distance from Factory</span>
            <strong>{distanceText}</strong>
          </div>
          <div>
            <span>ความแม่นยำ GPS</span>
            <strong>{accuracyText}</strong>
          </div>
          <div>
            <span>ตรวจล่าสุด / Last Checked</span>
            <strong>{access.lastCheckedAt || "-"}</strong>
          </div>
        </div>
        {!access.configured && (
          <p className="login-error">ต้องตั้งค่า VITE_FACTORY_LAT และ VITE_FACTORY_LNG ก่อนเปิดใช้งานการล็อกพื้นที่</p>
        )}
        <div className="geofence-actions">
          <button className="primary-button" disabled={access.checking} onClick={access.refresh} type="button">
            <RefreshCw size={16} /> {access.checking ? "กำลังตรวจ..." : "ตรวจตำแหน่งอีกครั้ง"}
          </button>
          <button className="ghost-button" onClick={onLogout} type="button">
            <LogOut size={16} /> ออกจากระบบ / Logout
          </button>
        </div>
        <p className="login-note">
          หากอยู่ในโรงงานแล้วยังเข้าไม่ได้ ให้เปิด Location/GPS และอนุญาตตำแหน่งให้เบราว์เซอร์ก่อนตรวจอีกครั้ง
        </p>
      </section>
    </main>
  );
}

function LoginScreen({ onSignedIn }: { onSignedIn: (session: AppSession) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const nextSession = await signIn(username, password);
      onSignedIn(nextSession);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-screen">
      <form className="login-card" onSubmit={submitLogin}>
        <div className="login-brand">
          <img alt="JR logo" className="login-logo" src={brandLogoSrc} />
          <div>
            <strong>JRTL-PMS</strong>
            <span>เข้าใช้งานการผลิต / Production access</span>
          </div>
        </div>
        <div className="login-heading">
          <LockKeyhole size={22} />
          <h1>เข้าสู่ระบบ / Sign In</h1>
        </div>
        <label>
          <span className="label-text">ชื่อเข้าใช้ / Username <RequiredMark /></span>
          <input
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            onChange={(event) => setUsername(event.target.value)}
            placeholder="admin หรือ production"
            required
            type="text"
            value={username}
          />
        </label>
        <label>
          <span className="label-text">รหัสผ่าน / Password <RequiredMark /></span>
          <input
            autoComplete="current-password"
            enterKeyHint="go"
            onChange={(event) => setPassword(event.target.value)}
            placeholder="รหัสผ่าน / Password"
            required
            type="password"
            value={password}
          />
        </label>
        {error && <p className="login-error">{error}</p>}
        <button className="primary-button login-button" disabled={loading} type="submit">
          {loading ? "กำลังตรวจสอบ" : "เข้าใช้งาน"}
        </button>
        <p className="login-note">
          เปิดใช้งานผ่าน Safari บน iPhone/iPad หรือ Chrome บน Android โดยเชื่อมต่ออินเทอร์เน็ตขณะใช้งาน
        </p>
        <details className="mobile-install-help">
          <summary>เพิ่มไอคอน OEE บนหน้าจอหลัก</summary>
          <p><strong>iPhone / iPad:</strong> เปิดด้วย Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม</p>
          <p><strong>Android:</strong> เปิดด้วย Chrome → เมนู ⋮ → เพิ่มลงในหน้าจอหลัก หรือ ติดตั้งแอป</p>
        </details>
      </form>
    </main>
  );
}

function FilterEmptyNotice({
  latestDate,
  message,
  onClearDates,
  onUseLatest,
}: {
  latestDate?: string;
  message: string;
  onClearDates: () => void;
  onUseLatest: () => void;
}) {
  return (
    <div className="filter-empty-message" role="status">
      <span>{message}</span>
      <div>
        {latestDate && (
          <button onClick={onUseLatest} type="button">
            ใช้วันที่ล่าสุด {latestDate}
          </button>
        )}
        <button onClick={onClearDates} type="button">
          ล้างวันที่
        </button>
      </div>
    </div>
  );
}

function PdSheetsView({
  error,
  loading,
  onRefresh,
  sources,
  updatedAt,
}: {
  error: string;
  loading: boolean;
  onRefresh: () => void;
  sources: PdWorkbook[];
  updatedAt: string;
}) {
  const [pdView, setPdView] = useState<"summary" | "search" | "tables">("summary");
  const [pdQuery, setPdQuery] = useState("");
  const [pdSourceFilter, setPdSourceFilter] = useState("");
  const [uploadedSources, setUploadedSources] = useState<PdWorkbook[]>([]);
  const [importError, setImportError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const allSources = useMemo(() => [...uploadedSources, ...sources], [uploadedSources, sources]);
  const totalSheets = allSources.reduce((sum, source) => sum + source.sheets.length, 0);
  const totalAllRows = allSources.reduce(
    (sum, source) => sum + source.sheets.reduce((sheetSum, sheet) => sheetSum + sheet.rowCount, 0),
    0,
  );
  const flatRows = useMemo(
    () =>
      allSources.flatMap((source) =>
        source.sheets.flatMap((sheet) =>
          sheet.rows.map((row, rowIndex) => ({
            row,
            rowIndex,
            sheet,
            source,
            text: [source.label, source.name, sheet.name, ...sheet.headers, ...row].join(" ").toLowerCase(),
          })),
        ),
      ),
    [allSources],
  );
  const visibleSearchRows = useMemo(() => {
    const query = pdQuery.trim().toLowerCase();
    return flatRows
      .filter((item) => (!pdSourceFilter || item.source.id === pdSourceFilter) && (!query || item.text.includes(query)))
      .slice(0, 120);
  }, [flatRows, pdQuery, pdSourceFilter]);
  const readySources = allSources.filter((source) => source.ok);
  const blockedSources = allSources.filter((source) => !source.ok);
  const totalColumns = allSources.reduce(
    (sum, source) => sum + source.sheets.reduce((sheetSum, sheet) => sheetSum + sheet.headers.length, 0),
    0,
  );
  const capacitySummary = useMemo(() => summarizePdCapacity(allSources), [allSources]);
  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setImportError("");
    try {
      const imported = await Promise.all([...files].map(readPdUploadFile));
      setUploadedSources((current) => [...imported, ...current]);
      setPdView("summary");
    } catch (uploadError) {
      setImportError(uploadError instanceof Error ? uploadError.message : "นำเข้าไฟล์ไม่สำเร็จ กรุณาลองใช้ไฟล์ .xlsx, .xls หรือ .csv");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <section className="pd-layout">
      <div className="report-toolbar analysis-panel">
        <div>
          <p className="eyebrow">PD Google Sheets</p>
          <h2>ข้อมูล PD จาก Google Sheet / PD Data from Google Sheet</h2>
          <p>ระบบจะรีเฟรชอัตโนมัติทุก 60 วินาทีเมื่อเปิดหน้านี้</p>
          {updatedAt && <p>อัปเดตล่าสุด: {updatedAt}</p>}
        </div>
        <div className="pd-toolbar-actions">
          <input
            accept=".xlsx,.xls,.csv,.txt"
            className="visually-hidden"
            multiple
            onChange={(event) => void importFiles(event.target.files)}
            ref={fileInputRef}
            type="file"
          />
          <button className="primary-button" onClick={() => fileInputRef.current?.click()} type="button">
            <Upload size={18} /> นำเข้าไฟล์
          </button>
          <button className="ghost-button" disabled={loading} onClick={onRefresh} type="button">
            <TableProperties size={18} /> {loading ? "กำลังโหลด" : "รีเฟรชข้อมูล"}
          </button>
        </div>
      </div>

      {error && (
        <div className="duplicate-warning" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}
      {importError && (
        <div className="duplicate-warning" role="alert">
          <AlertTriangle size={18} />
          <span>{importError}</span>
        </div>
      )}

      <div className="kpi-grid">
        <Kpi label="ไฟล์ / Files" value={formatNumber(allSources.length)} tone="blue" />
        <Kpi label="แผ่นงาน / Worksheets" value={formatNumber(totalSheets)} tone="green" />
        <Kpi label="แถว / Rows" value={formatNumber(totalAllRows)} tone="amber" />
        <Kpi label="รีเฟรชอัตโนมัติ / Auto refresh" value="60 วินาที" tone="neutral" />
      </div>

      {allSources.length === 0 && !loading && <p className="empty-text">ยังไม่มีข้อมูล PD ให้แสดง</p>}

      <div className="pd-view-tabs">
        {[
          { id: "summary", label: "สรุป / Summary" },
          { id: "search", label: "ค้นหา / Search" },
          { id: "tables", label: "ตารางข้อมูล / Data Tables" },
        ].map((item) => (
          <button
            className={pdView === item.id ? "active" : ""}
            key={item.id}
            onClick={() => setPdView(item.id as typeof pdView)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>

      {pdView === "summary" && (
        <div className="pd-summary-grid">
          <div className="analysis-panel pd-analysis-card">
            <p className="eyebrow">PD Analysis</p>
            <h2>ภาพรวมข้อมูล / Data Overview</h2>
            <div className="pd-mini-stats">
              <div>
                <span>พร้อมใช้</span>
                <strong>{formatNumber(readySources.length)}  ไฟล์ / Files</strong>
              </div>
              <div>
                <span>ต้องแก้สิทธิ์</span>
                <strong>{formatNumber(blockedSources.length)}  ไฟล์ / Files</strong>
              </div>
              <div>
                <span>คอลัมน์ / Columns</span>
                <strong>{formatNumber(totalColumns)}</strong>
              </div>
              <div>
                <span>รหัสชิ้นงาน / Part No.</span>
                <strong>{formatNumber(capacitySummary.partCount)}</strong>
              </div>
              <div>
                <span>เครื่องจักร / M/C</span>
                <strong>{formatNumber(capacitySummary.machineCount)}</strong>
              </div>
              <div>
                <span>เป้าหมายเฉลี่ย / Avg target</span>
                <strong>{formatNumber(capacitySummary.targetAverage)}</strong>
              </div>
            </div>
            <div className="pd-target-summary">
              <div>
                <span>เป้าหมายรวม / Target รวม</span>
                <strong>{formatNumber(capacitySummary.targetTotal)}</strong>
                <small>{formatNumber(capacitySummary.targetCount)} รายการที่มี target</small>
              </div>
              <div>
                <span>เป้าหมายสูงสุด / Top target</span>
                {capacitySummary.topTargets.length ? (
                  capacitySummary.topTargets.map((item) => (
                    <p key={`${item.label}-${item.target}`}>
                      <b>{formatNumber(item.target)}</b> {item.label}
                    </p>
                  ))
                ) : (
                  <p>ยังไม่พบคอลัมน์ target ในข้อมูล</p>
                )}
              </div>
            </div>
            <p className="pd-analysis-note">
              เมื่อแชร์ไฟล์เป็น Anyone with the link can view แล้ว หน้า PD จะสรุปและค้นหาข้อมูลใหม่อัตโนมัติ
            </p>
          </div>
          <div className="analysis-panel pd-source-menu">
            <div className="report-table-heading compact-heading">
              <h2>เมนูไฟล์ PD / PD Files</h2>
              <span>{formatNumber(allSources.length)}  ไฟล์ / Files</span>
            </div>
            {allSources.map((source) => (
              <PdSourceCard key={source.id} source={source} onOpenTables={() => setPdView("tables")} />
            ))}
          </div>
        </div>
      )}

      {pdView === "search" && (
        <div className="analysis-panel pd-search-panel">
          <div className="report-table-heading compact-heading">
            <h2>ค้นหาข้อมูล PD / Search PD Data</h2>
            <span>{formatNumber(visibleSearchRows.length)}  รายการ / Items</span>
          </div>
          <div className="pd-search-controls">
            <div className="input-with-icon">
              <Search size={16} />
              <input
                autoFocus
                onChange={(event) => setPdQuery(event.target.value)}
                placeholder="ค้นหา Part No., รุ่น, วันที่, ข้อความในตาราง"
                type="search"
                value={pdQuery}
              />
            </div>
            <select onChange={(event) => setPdSourceFilter(event.target.value)} value={pdSourceFilter}>
              <option value="">ทุกไฟล์ PD</option>
              {allSources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.label} - {source.name}
                </option>
              ))}
            </select>
          </div>
          <PdSearchResults rows={visibleSearchRows} />
        </div>
      )}

      {pdView === "tables" && allSources.map((source) => (
        <div className="analysis-panel pd-source" key={source.id}>
          <div className="pd-source-heading">
            <div>
              <p className="eyebrow">{source.label}</p>
              <h2>{source.name}</h2>
              {source.url && (
                <a href={source.url} rel="noreferrer" target="_blank">
                  เปิด Google Sheet
                </a>
              )}
            </div>
            <span className={source.ok ? "pd-status ok" : "pd-status error"}>{source.ok ? "พร้อมใช้งาน" : "อ่านไม่ได้"}</span>
          </div>
          {source.error && <PdAccessNotice source={source} />}
          {source.sheets.map((sheet) => (
            <PdWorksheetTable key={`${source.id}-${sheet.name}`} sheet={sheet} />
          ))}
        </div>
      ))}
    </section>
  );
}

function PdSourceCard({ onOpenTables, source }: { onOpenTables: () => void; source: PdWorkbook }) {
  const rows = source.sheets.reduce((sum, sheet) => sum + sheet.rowCount, 0);
  return (
    <div className="pd-source-card">
      <div>
        <span className={source.ok ? "pd-status ok" : "pd-status error"}>{source.ok ? "พร้อมใช้" : "ต้องแชร์ไฟล์"}</span>
        <strong>{source.name}</strong>
        <small>
          {formatNumber(source.sheets.length)} sheets / {formatNumber(rows)} rows
        </small>
      </div>
      <div>
        {source.url && (
          <a href={source.url} rel="noreferrer" target="_blank">
            เปิดไฟล์
          </a>
        )}
        <button onClick={onOpenTables} type="button">
          ดูตาราง
        </button>
      </div>
    </div>
  );
}

function PdSearchResults({
  rows,
}: {
  rows: Array<{
    row: string[];
    rowIndex: number;
    sheet: PdWorkbook["sheets"][number];
    source: PdWorkbook;
  }>;
}) {
  if (!rows.length) {
    return <p className="empty-text">ไม่พบข้อมูลตามคำค้น หรือไฟล์ PD ยังไม่ได้เปิดสิทธิ์ให้อ่าน</p>;
  }

  return (
    <div className="pd-search-results">
      {rows.map((item) => (
        <div className="pd-search-result" key={`${item.source.id}-${item.sheet.name}-${item.rowIndex}`}>
          <div>
            <strong>
              {item.source.label} / {item.sheet.name}
            </strong>
            <span>แถว / Row {formatNumber(item.rowIndex + 2)}</span>
          </div>
          <dl>
            {item.sheet.headers.slice(0, 8).map((header, index) => (
              <div key={`${header}-${index}`}>
                <dt>{header || `Column ${index + 1}`}</dt>
                <dd>{item.row[index] || "-"}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function PdAccessNotice({ source }: { source: PdWorkbook }) {
  return (
    <div className="pd-access-notice" role="status">
      <AlertTriangle size={20} />
      <div>
        <strong>ยังดึงข้อมูลจากไฟล์นี้ไม่ได้</strong>
        <p>{source.error}</p>
        {source.shareEmail && <p>อีเมลที่ใช้แชร์ให้ Apps Script: {source.shareEmail}</p>}
        {source.technicalError && <small>รายละเอียดระบบ: {source.technicalError}</small>}
      </div>
    </div>
  );
}

function PdWorksheetTable({ sheet }: { sheet: PdWorkbook["sheets"][number] }) {
  return (
    <div className="pd-sheet-block">
      <div className="report-table-heading">
        <h2>{sheet.name}</h2>
        <span>
          {formatNumber(sheet.rowCount)} rows / {formatNumber(sheet.columnCount)} cols
        </span>
      </div>
      {sheet.truncated && <p className="pd-note">แสดงข้อมูลบางส่วนเพื่อให้โหลดเร็ว หากมีข้อมูลเพิ่ม ระบบจะอ่านใหม่ตอนรีเฟรช</p>}
      <div className="data-table-wrap pd-table">
        <table>
          <thead>
            <tr>
              {sheet.headers.map((header, index) => (
                <th key={`${header}-${index}`}>{header || `Column ${index + 1}`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.length === 0 ? (
              <tr>
                <td className="empty-cell" colSpan={Math.max(sheet.headers.length, 1)}>
                  ไม่มีข้อมูลในชีตนี้
                </td>
              </tr>
            ) : (
              sheet.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {sheet.headers.map((_, columnIndex) => (
                    <td key={columnIndex}>{row[columnIndex] || ""}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReportsView({
  emptyMessage,
  filters,
  latestDate,
  logs,
  machines,
  onClearDates,
  onDownloadPdf,
  onUseLatest,
  setFilters,
}: {
  emptyMessage: string;
  filters: Filters;
  latestDate?: string;
  logs: ProductionLog[];
  machines: Machine[];
  onClearDates: () => void;
  onDownloadPdf: () => void;
  onUseLatest: () => void;
  setFilters: (filters: Filters) => void;
}) {
  const summary = summarize(logs);
  const oee = summary.availability * summary.quality;
  const shiftRows = aggregateReportRows(
    logs,
    (log) => shiftLabel(log.shift),
    (log) => shiftRuleLabel(log.shift),
  );
  const machineRows = aggregateReportRows(logs, (log) => log.machineName, () => "");
  const partRows = aggregateReportRows(
    logs,
    (log) => `${log.productName} / ${log.partNo}`,
    (log) => `Step ${log.step || "-"} | ${log.machineName} | ${shiftWindowLabel(log.date, log.shift)}`,
  );
  const downtimeRows = groupDowntime(logs);
  const downtimeStats = getDowntimeStats(logs);

  return (
    <section className="reports-layout">
      <div className="report-toolbar analysis-panel">
        <div>
          <p className="eyebrow">Production document</p>
          <h2>สรุปการกรอกยอดสำหรับดาวน์โหลด PDF / Production Summary for PDF</h2>
          <p>ช่วงวันที่ผลิต: {reportRangeLabel(filters)} | เครื่อง: {reportMachineLabel(filters, machines)} | กะ: {reportShiftLabel(filters)}</p>
          <p>กะเช้า 08:00-20:00 ของวันที่ผลิต | กะดึก 20:00-08:00 ของวันถัดไป</p>
        </div>
        <button className="primary-button" onClick={onDownloadPdf} type="button">
          <FileText size={18} /> ดาวน์โหลด PDF
        </button>
      </div>

      <FiltersBar filters={filters} machines={machines} setFilters={setFilters} />
      {emptyMessage && (
        <FilterEmptyNotice
          latestDate={latestDate}
          message={emptyMessage}
          onClearDates={onClearDates}
          onUseLatest={onUseLatest}
        />
      )}

      <div className="kpi-grid">
        <Kpi label="งานดี / Good" value={formatNumber(summary.good)} tone="green" />
        <Kpi label="งานเสีย / NG" value={formatNumber(summary.ng)} tone="red" />
        <Kpi label="งานทดลอง / Test" value={formatNumber(summary.test)} tone="amber" />
        <Kpi label="รวม / Total" value={formatNumber(summary.total)} tone="blue" />
        <Kpi label="เวลาหยุด / Downtime" value={`${formatNumber(summary.downtime)} นาที`} tone="red" />
        <Kpi label="รายการ / Records" value={formatNumber(logs.length)} tone="neutral" />
      </div>

      <div className="kpi-grid report-oee-kpis">
        <Kpi label="ประสิทธิผลเครื่องจักร / OEE" value={formatPercent(oee)} tone="green" />
        <Kpi label="ความพร้อมเดินเครื่อง / Availability" value={formatPercent(summary.availability)} tone="amber" />
        <Kpi label="คุณภาพ / Quality" value={formatPercent(summary.quality)} tone="blue" />
        <Kpi label="เวลาเดินเครื่อง / Run Time" value={`${formatNumber(summary.run)} นาที`} tone="neutral" />
      </div>
      <OeeSummaryChart downtimeItems={downtimeRows} summary={summary} />
      <DowntimeInsightPanel rows={downtimeStats} summary={summary} />

      <ReportRowsTable rows={shiftRows} title="สรุปตามกะและช่วงเวลาทำงาน / Summary by Shift and Time" />
      <ReportRowsTable rows={partRows.slice(0, 40)} title="สรุปตามรุ่น / Part No. / Summary by Part" />

      <div className="analysis-panel">
        <h2>Downtime แยกตามหัวข้อ / Downtime by Cause</h2>
        <div className="report-downtime-grid">
          {downtimeRows.map((item) => (
            <div className="report-downtime-item" key={item.key}>
              <span>{item.shortLabel}</span>
              <strong>{formatNumber(item.minutes)} นาที</strong>
            </div>
          ))}
        </div>
      </div>
      <DowntimeStatsTable rows={downtimeStats} />
    </section>
  );
}

function DowntimeInsightPanel({ rows, summary }: { rows: DowntimeStatRow[]; summary: ReturnType<typeof summarize> }) {
  const activeRows = rows.filter((row) => row.minutes > 0 || row.count > 0);
  const topRows = activeRows.slice(0, 5);
  const topIssue = activeRows[0];
  const topThreeMinutes = activeRows.slice(0, 3).reduce((sum, row) => sum + row.minutes, 0);
  const topThreePercent = summary.downtime > 0 ? topThreeMinutes / summary.downtime : 0;
  const maxMinutes = Math.max(...topRows.map((row) => row.minutes), 1);
  const downtimeShare = summary.run + summary.downtime > 0 ? summary.downtime / (summary.run + summary.downtime) : 0;
  const insightText = topIssue
    ? `ควรโฟกัส ${topIssue.shortLabel} ก่อน เพราะใช้เวลา ${formatNumber(topIssue.minutes)} นาที (${formatPercent(topIssue.percent)})`
    : "ยังไม่มี Downtime ตามตัวกรองนี้";

  return (
    <div className="analysis-panel downtime-insight-panel">
      <div className="report-table-heading compact-heading">
        <h2>วิเคราะห์การหยุดเครื่อง / Downtime Analysis</h2>
        <span>สรุปสั้น / Summary</span>
      </div>
      <div className="downtime-insight-grid">
        <div className="downtime-insight-card focus">
          <span>ปัญหาหลัก / Main Issue</span>
          <strong>{topIssue?.shortLabel ?? "-"}</strong>
          <p>{insightText}</p>
        </div>
        <div className="downtime-insight-card">
          <span>เวลาหยุดรวม / Downtime รวม</span>
          <strong>{formatNumber(summary.downtime)} นาที</strong>
          <p>คิดเป็น {formatPercent(downtimeShare)} ของเวลาทั้งหมด</p>
        </div>
        <div className="downtime-insight-card">
          <span>สามอันดับแรก / Top 3</span>
          <strong>{formatPercent(topThreePercent)}</strong>
          <p>ของเวลาหยุดทั้งหมด</p>
        </div>
        <div className="downtime-insight-card">
          <span>จำนวนปัญหา / Issue Count</span>
          <strong>{formatNumber(activeRows.length)}</strong>
          <p>หัวข้อที่เกิด downtime</p>
        </div>
      </div>
      <div className="downtime-insight-bars">
        {topRows.length === 0 ? (
          <p className="empty-text">ไม่มีข้อมูล Downtime ตามตัวกรองนี้</p>
        ) : (
          topRows.map((row) => (
            <div className="downtime-insight-bar" key={row.key}>
              <div>
                <span>{row.shortLabel}</span>
                <b>{formatNumber(row.minutes)} นาที</b>
              </div>
              <div className="downtime-insight-track">
                <i style={{ width: `${Math.max((row.minutes / maxMinutes) * 100, 4)}%` }} />
              </div>
              <em>{formatPercent(row.percent)}</em>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function DowntimeStatsTable({ rows }: { rows: DowntimeStatRow[] }) {
  const visibleRows = rows.filter((row) => row.minutes > 0 || row.count > 0);
  return (
    <div className="data-table-wrap report-table">
      <div className="report-table-heading">
        <h2>สถิติการหยุดเครื่อง / Downtime Statistics</h2>
        <span>{formatNumber(visibleRows.length)}  ปัญหา / Issue</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>ลำดับ / No.</th>
            <th>ปัญหาการหยุดเครื่อง / Downtime Cause</th>
            <th>เวลาหยุดรวม / Total Downtime</th>
            <th>จำนวนครั้ง / Occurrences</th>
            <th>สัดส่วน / Share</th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.length === 0 ? (
            <tr>
              <td className="empty-cell" colSpan={5}>
                ไม่มีข้อมูลตามตัวกรองนี้
              </td>
            </tr>
          ) : (
            visibleRows.map((row, index) => (
              <tr key={row.key}>
                <td>{index + 1}</td>
                <td>
                  <strong>{row.label}</strong>
                  <small>{row.shortLabel}</small>
                </td>
                <td>{formatNumber(row.minutes)} นาที</td>
                <td>{formatNumber(row.count)} ครั้ง</td>
                <td>{formatPercent(row.percent)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function ReportRowsTable({ rows, title }: { rows: ReportRow[]; title: string }) {
  return (
    <div className="data-table-wrap report-table">
      <div className="report-table-heading">
        <h2>{title}</h2>
        <span>{formatNumber(rows.length)}  รายการ / Items</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>ลำดับ / No.</th>
            <th>รายการ / Items</th>
            <th>งานดี / Good</th>
            <th>งานเสีย / NG</th>
            <th>งานทดลอง / Test</th>
            <th>รวม / Total</th>
            <th>เวลาหยุด / Downtime</th>
            <th>เวลาผลิต / Normal</th>
            <th>รายการ / Records</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="empty-cell" colSpan={9}>
                ไม่มีข้อมูลตามตัวกรองนี้
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={`${row.label}-${index}`}>
                <td>{index + 1}</td>
                <td>
                  <strong>{row.label}</strong>
                  {row.detail && <small>{row.detail}</small>}
                </td>
                <td>{formatNumber(row.good)}</td>
                <td>{formatNumber(row.ng)}</td>
                <td>{formatNumber(row.test)}</td>
                <td>{formatNumber(row.total)}</td>
                <td>{formatNumber(row.downtime)} นาที</td>
                <td>{formatNumber(row.normalMinutes)} นาที</td>
                <td>{formatNumber(row.count)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function FiltersBar({
  filters,
  machines,
  setFilters,
}: {
  filters: Filters;
  machines: Machine[];
  setFilters: (filters: Filters) => void;
}) {
  const today = getTodayInputValue();
  const oneDayValue = filters.from === filters.to ? filters.from : filters.from || filters.to || today;
  const selectedMachineIds = getFilterMachineIds(filters);
  const selectedMachineLabel = getFilterMachineLabel(filters, machines);
  const activeFilterCount = [filters.from, filters.to, selectedMachineIds.length > 0 ? "machines" : "", filters.shift].filter(Boolean).length;
  const updateFilters = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const setMachineIds = (machineIds: string[]) => {
    const uniqueIds = Array.from(new Set(machineIds.filter(Boolean)));
    updateFilters({ machineIds: uniqueIds, machineId: uniqueIds.length === 1 ? uniqueIds[0] : "" });
  };
  const toggleMachineId = (machineId: string) => {
    setMachineIds(
      selectedMachineIds.includes(machineId)
        ? selectedMachineIds.filter((id) => id !== machineId)
        : [...selectedMachineIds, machineId],
    );
  };

  return (
    <section className="filters-bar dashboard-filter-panel" aria-label="Dashboard filters">
      <div className="filter-panel-heading">
        <div>
          <span>ตัวกรอง / FILTERS</span>
          <h2>เลือกข้อมูลที่ต้องการดู / Select Data to View</h2>
          <p>{selectedMachineLabel} · {filters.shift ? shiftLabel(filters.shift) : "ทุกกะ"} · {activeFilterCount > 0 ? `${activeFilterCount} ตัวกรอง` : "ยังไม่กรองข้อมูล"}</p>
        </div>
        <div className="filter-quick-actions">
          <button type="button" onClick={() => updateFilters(currentDashboardWeek())}>สัปดาห์นี้ / This Week</button>
          <button type="button" onClick={() => updateFilters({ from: today, to: today })}>วันนี้ / Today</button>
          <button type="button" onClick={() => updateFilters({ from: "", to: "" })}>ทุกวัน / All Dates</button>
          <button type="button" onClick={() => setFilters({ machineId: "", machineIds: [], shift: "", from: "", to: "" })}>ล้างทั้งหมด / Clear All</button>
        </div>
      </div>
      <div className="filter-control-grid">
        <label className="filter-control">
          <span>จาก / From</span>
          <input value={filters.from} onChange={(event) => updateFilters({ from: event.target.value })} type="date" />
        </label>
        <label className="filter-control">
          <span>ถึง / To</span>
          <input value={filters.to} onChange={(event) => updateFilters({ to: event.target.value })} type="date" />
        </label>
        <label className="filter-one-day-picker">
          <span>เลือก 1 วัน / Single Day</span>
          <input
            aria-label="เลือกวันที่เดียว"
            type="date"
            value={oneDayValue}
            onChange={(event) => updateFilters({ from: event.target.value, to: event.target.value })}
          />
        </label>
        <div className="filter-control filter-control-wide">
          <span>เครื่องจักร / Machine</span>
          <details className="machine-multi-select">
            <summary>
              <b>{selectedMachineLabel}</b>
              <small>{selectedMachineIds.length === 0 ? "ทั้งหมด / All machines" : `${selectedMachineIds.length} เครื่องที่เลือก`}</small>
            </summary>
            <div className="machine-multi-menu">
              <div className="machine-multi-actions">
                <button type="button" onClick={() => setMachineIds([])}>ทั้งหมด</button>
                <button type="button" onClick={() => setMachineIds(machines.map((machine) => machine.id))}>เลือกทุกเครื่อง</button>
              </div>
              <div className="machine-multi-options">
                {machines.map((machine) => (
                  <label key={machine.id} className="machine-multi-option">
                    <input
                      checked={selectedMachineIds.includes(machine.id)}
                      onChange={() => toggleMachineId(machine.id)}
                      type="checkbox"
                    />
                    <span>{machine.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </details>
        </div>
        <label className="filter-control">
          <span>กะ / Shift</span>
          <select value={filters.shift} onChange={(event) => updateFilters({ shift: event.target.value })}>
            <option value="">ทุกกะ / All shifts</option>
            {orderedShiftOptions.map((shift) => (
              <option key={shift} value={shift}>
                {shiftLabel(shift)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className={`kpi ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function MachineComparisonPanel({
  capacityContext,
  logs,
  machines,
  selectedMachineIds,
}: {
  capacityContext: DashboardCapacityContext | null;
  logs: ProductionLog[];
  machines: Machine[];
  selectedMachineIds: string[];
}) {
  const rows = useMemo(() => {
    if (selectedMachineIds.length === 0) return [];
    const machineLookup = new Map(machines.map((machine) => [machine.id, machine]));
    return selectedMachineIds.map((machineId) => {
      const machine = machineLookup.get(machineId);
      const machineLogs = logs.filter((log) => log.machineId === machineId);
      const summary = summarizeDashboardOee(machineLogs, capacityContext);
      const downtimeProblems = getDowntimeStats(machineLogs)
        .filter((problem) => problem.minutes > 0)
        .slice(0, 3);
      const productRows = [
        ...machineLogs
          .reduce(
            (map, log) => {
              const productName = String(log.productName || "-").trim() || "-";
              const partNo = String(log.partNo || "-").trim() || "-";
              const step = String(log.step || "-").trim() || "-";
              const orderNo = String(log.productionOrderNo || "").trim();
              const key = JSON.stringify([productName, partNo, step, orderNo]);
              const current = map.get(key) ?? { logs: 0, partNo, productName, step, orderNo, total: 0, run: 0, downtime: 0, recorded: 0, target: 0, missingTarget: 0, capacityMatches: 0 };
              const target = getCapacityTargetQtyForLog(log, capacityContext);
              current.target += Number.isFinite(target.targetQty) && target.targetQty > 0 ? target.targetQty : 0;
              if (!(Number.isFinite(target.targetQty) && target.targetQty > 0)) current.missingTarget += 1;
              if (target.matched) current.capacityMatches += 1;
              current.logs += 1;
              current.run += Number(log.normalMinutes || 0);
              current.downtime += totalDowntime(log);
              current.recorded += getLogWorkMinutes(log);
              current.total += Number(log.goodQty || 0) + Number(log.ngQty || 0) + Number(log.testQty || 0);
              map.set(key, current);
              return map;
            },
            new Map<string, { logs: number; partNo: string; productName: string; step: string; orderNo: string; total: number; run: number; downtime: number; recorded: number; target: number; missingTarget: number; capacityMatches: number }>(),
          )
          .values(),
      ]
        .sort((a, b) => b.run - a.run || b.total - a.total || a.productName.localeCompare(b.productName));
      return {
        machineId,
        machineName: machine?.name ?? machineLogs[0]?.machineName ?? machineId,
        downtimeProblems,
        products: productRows,
        dailyTimes: [...machineLogs.reduce((map, log) => {
          const day = map.get(log.date) ?? { date: log.date, run: 0, downtime: 0, recorded: 0 };
          day.run += Number(log.normalMinutes || 0);
          day.downtime += totalDowntime(log);
          day.recorded += getLogWorkMinutes(log);
          map.set(log.date, day);
          return map;
        }, new Map<string, { date: string; run: number; downtime: number; recorded: number }>()).values()].sort((a, b) => a.date.localeCompare(b.date)),
        summary,
        logs: machineLogs.length,
      };
    });
  }, [capacityContext, logs, machines, selectedMachineIds]);

  if (rows.length === 0) return null;

  return (
    <section className="machine-compare-panel">
      <div className="machine-compare-heading">
        <div>
          <span>เปรียบเทียบ / COMPARE</span>
          <h2>เปรียบเทียบรายเครื่อง / Machine comparison</h2>
          <p>แสดงผลแยกตามเครื่องที่เลือก ไม่รวมยอดปนกัน</p>
        </div>
        <b>{formatNumber(rows.length)}  เครื่อง / Machine</b>
      </div>
      <div className="machine-compare-grid">
        {rows.map((row) => {
          const totalTime = row.summary.run + row.summary.downtime;
          const runPercent = totalTime > 0 ? row.summary.run / totalTime : 0;
          const oeePercent = Math.max(0, Math.min(row.summary.oee, 1));
          const availabilityPercent = Math.max(0, Math.min(row.summary.availability, 1));
          const qualityPercent = Math.max(0, Math.min(row.summary.quality, 1));
          const targetGap = row.summary.total - row.summary.targetQty;
          return (
            <article className="machine-compare-card" key={row.machineId}>
              <div className="machine-compare-card-head">
                <strong>{row.machineName}</strong>
                <span>ประสิทธิผลเครื่องจักร / OEE {formatPercent(row.summary.oee)}</span>
              </div>
              <div className="machine-compare-products">
                <small>เวลาทำงานแยกตามงาน • ทุกงาน</small>
              <section className="machine-time-total" aria-label="เวลาทำงานรวม">
                <small>เวลาผลิตจริงรวม • ตามช่วงและกะที่เลือก</small>
                <strong>{formatNumber(row.summary.run)} นาที</strong>
                <span>เวลาหยุด / Downtime {formatNumber(row.summary.downtime)} นาที</span>
                <span>เวลาบันทึกรวม / Total Recorded Time {formatNumber(row.products.reduce((sum, product) => sum + product.recorded, 0))} นาที</span>
              </section>

                {row.products.length > 0 ? (
                  <div>
                    {row.products.map((product) => (
                      <span key={JSON.stringify([product.productName, product.partNo, product.step, product.orderNo])}>
                        <b>{product.productName}</b>
                        <em>
                          รหัสชิ้นงาน / Part No. {product.partNo}{product.orderNo ? ` · ใบสั่ง ${product.orderNo}` : ""}
                          {product.step && product.step !== "-" ? ` · Step ${product.step}` : ""} · Output {formatNumber(product.total)}
                        </em>
                        <div className="product-kpi-grid">
                          <div><small>Target (ชิ้น)</small><strong>{product.missingTarget === 0 ? formatNumber(product.target) : "—"}</strong></div>
                          <div><small>Output (ชิ้น)</small><strong>{formatNumber(product.total)}</strong></div>
                          <div><small>เป้าเฉลี่ย / นาที</small><strong>{product.recorded > 0 && product.missingTarget === 0 ? formatRate(product.target / product.recorded) : "—"}</strong></div>
                          <div><small>ผลิตเฉลี่ย / นาที</small><strong>{product.recorded > 0 ? formatRate(product.total / product.recorded) : "—"}</strong></div>
                          <div className={product.missingTarget === 0 && product.target > 0 && product.recorded > 0 ? (product.total < product.target ? "job-kpi-negative" : "job-kpi-positive") : ""}><small>KPI เทียบเป้า</small><strong>{product.missingTarget === 0 && product.target > 0 && product.recorded > 0 ? formatPercent(product.total / product.target) : "—"}</strong></div>
                          <div className={product.missingTarget === 0 && product.target > 0 ? (product.total < product.target ? "job-kpi-negative" : "job-kpi-positive") : ""}><small>ส่วนต่าง (ชิ้น)</small><strong>{product.missingTarget === 0 ? `${product.total > product.target ? "+" : ""}${formatNumber(product.total - product.target)}` : "—"}</strong><b className="job-kpi-status">{product.missingTarget > 0 || product.target <= 0 ? "ข้อมูลเป้าไม่ครบ" : product.total < product.target ? "ต่ำกว่าเป้า" : product.total > product.target ? "เกินเป้า" : "ถึงเป้า"}</b></div>
                        </div>
                        <em>ค่าเฉลี่ยใช้เวลาบันทึกรวม {formatNumber(product.recorded)} นาที • Output รวม Good + NG + Test</em>
                        <em>{product.missingTarget > 0 ? `ยังคำนวณ KPI ไม่ได้: ขาดเป้า ${product.missingTarget} รายการ` : `เป้าจากตารางกำลังผลิต ${product.capacityMatches}/${product.logs} รายการ ที่เหลือใช้สูตรเป้าเดิมของรายการ`} • KPI = Output ÷ Target × 100</em>
                        <b className="product-work-time">ผลิตจริง / Actual Production {formatNumber(product.run)} นาที</b>
                        <em>หยุด / Stop {formatNumber(product.downtime)} นาที · บันทึกรวม {formatNumber(product.recorded)} นาที</em>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p>ยังไม่มีชิ้นงานในช่วงนี้</p>
                )}
              </div>
              <section className="machine-daily-times" aria-label="เวลาทำงานแยกตามวัน">
                <h3>เวลาทำงานของแต่ละวัน / Daily Working Time</h3>
                <p>นาที • รวมเฉพาะกะและรายการที่เลือก</p>
                {row.dailyTimes.length ? <div className="machine-daily-times-scroll"><table>
                  <thead><tr><th>วันที่ทำงาน / Work Date</th><th>ผลิตจริง / Actual Production</th><th>หยุด / Stop</th><th>บันทึกรวม / Recorded Total</th></tr></thead>
                  <tbody>{row.dailyTimes.map(day => <tr key={day.date}>
                    <th scope="row">{day.date}</th><td>{formatNumber(day.run)}</td><td>{formatNumber(day.downtime)}</td><td>{formatNumber(day.recorded)}</td>
                  </tr>)}</tbody>
                </table></div> : <p>ไม่มีรายการในช่วงที่เลือก</p>}
                <small>เวลาบันทึกไม่ใช่เวลาตามแผน ช่วงเวลาที่บันทึกซ้อนกันอาจถูกนับซ้ำ</small>
              </section>
              <div className="machine-compare-visual">
                <div
                  className="machine-compare-donut"
                  style={{
                    background: `conic-gradient(#16a34a 0% ${oeePercent * 100}%, #e8f0eb ${oeePercent * 100}% 100%)`,
                  }}
                >
                  <div>
                    <small>ประสิทธิผลเครื่องจักร / OEE</small>
                    <strong>{formatPercent(row.summary.oee)}</strong>
                  </div>
                </div>
                <div className="machine-compare-factors">
                  <div className="machine-compare-factor machine-compare-factor-availability" style={{ "--value": `${availabilityPercent * 100}%` } as CSSProperties}>
                    <span>
                      <b>ความพร้อมเดินเครื่อง / Availability</b>
                      <strong>{formatPercent(row.summary.availability)}</strong>
                    </span>
                    <i />
                  </div>
                  <div className="machine-compare-factor machine-compare-factor-quality" style={{ "--value": `${qualityPercent * 100}%` } as CSSProperties}>
                    <span>
                      <b>คุณภาพ / Quality</b>
                      <strong>{formatPercent(row.summary.quality)}</strong>
                    </span>
                    <i />
                  </div>
                </div>
              </div>
              <div className="machine-compare-metrics">
                <div>
                  <small>ยอดผลิต / Output</small>
                  <b>{formatNumber(row.summary.total)}</b>
                </div>
                <div>
                  <small>เป้าหมาย / Target</small>
                  <b>{formatNumber(row.summary.targetQty)}</b>
                </div>
                <div className={targetGap >= 0 ? "machine-compare-gap-positive" : "machine-compare-gap-negative"}>
                  <small>ส่วนต่าง / Gap</small>
                  <b>{row.summary.targetQty > 0 ? `${targetGap > 0 ? "+" : ""}${formatNumber(targetGap)}` : "-"}</b>
                </div>
                <div>
                  <small>งานดี / Good</small>
                  <b>{formatNumber(row.summary.good)}</b>
                </div>
                <div>
                  <small>งานเสีย / NG</small>
                  <b>{formatNumber(row.summary.ng)}</b>
                </div>
                <div>
                  <small>เวลาหยุด / Downtime</small>
                  <b>{formatNumber(row.summary.downtime)} นาที</b>
                </div>
              </div>
              <div className="machine-compare-downtime">
                <div className="machine-compare-downtime-head">
                  <small>Downtime Problem</small>
                  <b>{row.downtimeProblems.length > 0 ? `${formatNumber(row.summary.downtime)} นาที` : "ปกติ"}</b>
                </div>
                {row.downtimeProblems.length > 0 ? (
                  <div className="machine-compare-downtime-list">
                    {row.downtimeProblems.map((problem) => (
                      <div className="machine-compare-downtime-row" key={problem.key}>
                        <span>
                          <strong>{problem.label}</strong>
                          <em>{getDowntimeActionText(problem.key)}</em>
                        </span>
                        <b>
                          {formatNumber(problem.minutes)} นาที · {formatPercent(problem.percent)}
                        </b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>ไม่มีปัญหา downtime ในช่วงที่เลือก</p>
                )}
              </div>
              <div className="machine-compare-foot">
                <span>เดินเครื่อง / Run {formatNumber(row.summary.run)} นาที · {formatPercent(runPercent)}</span>
                <span>{formatNumber(row.logs)} logs</span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function PartNoSummary({ logs }: { logs: ProductionLog[] }) {
  const rows = [...logs
    .reduce(
      (map, log) => {
        const key = `${log.productName}::${log.partNo}::${log.step}`;
        const current =
          map.get(key) ??
          {
            good: 0,
            ng: 0,
            partNo: log.partNo,
            productName: log.productName,
            step: log.step,
            test: 0,
            total: 0,
          };
        current.good += Number(log.goodQty || 0);
        current.ng += Number(log.ngQty || 0);
        current.test += Number(log.testQty || 0);
        current.total += 1;
        map.set(key, current);
        return map;
      },
      new Map<
        string,
        {
          good: number;
          ng: number;
          partNo: string;
          productName: string;
          step: string;
          test: number;
          total: number;
        }
      >(),
    )
    .values()]
    .sort((a, b) => b.total - a.total || a.partNo.localeCompare(b.partNo));
  const visibleRows = rows.slice(0, 12);
  const hiddenCount = Math.max(rows.length - visibleRows.length, 0);

  return (
    <div className="analysis-panel part-summary-panel">
      <div className="part-summary-heading">
        <h2>รุ่น / Part No.</h2>
        <span>{formatNumber(rows.length)}  รหัสชิ้นงาน / Part No.</span>
      </div>
      {visibleRows.length > 0 ? (
        <>
          <div className="part-summary-grid">
            {visibleRows.map((row) => (
              <div className="part-summary-row" key={`${row.productName}-${row.partNo}-${row.step}`}>
                <div>
                  <strong>{row.partNo || "-"}</strong>
                  <span>{row.productName || "-"}</span>
                </div>
                <em>ขั้นตอน / Step {row.step || "-"}</em>
                <b>{formatNumber(row.good + row.ng + row.test)}</b>
                <small>{formatNumber(row.total)} logs</small>
              </div>
            ))}
          </div>
          {hiddenCount > 0 && <p className="empty-text">แสดงอีก {formatNumber(hiddenCount)} Part No. ในตารางประวัติ</p>}
        </>
      ) : (
        <p className="empty-text">ไม่มี Part No. ตามตัวกรองนี้</p>
      )}
    </div>
  );
}

function getOeeImprovementAction(label: string): string {
  const normalized = label.toLowerCase();
  if (label.includes("ซ่อมแม่พิมพ์") || normalized.includes("mold")) {
    return "จัดอันดับแม่พิมพ์เสียซ้ำ ทำ PM ก่อนขึ้นงาน และเตรียมอะไหล่หรือแม่พิมพ์สำรอง / Prioritize molds with recurring failures, perform preventive maintenance before production, and prepare spare parts or backup molds.";
  }
  if (label.includes("ตรวจสอบ") || normalized.includes("inspect") || normalized.includes("qc")) {
    return "แยกจุดตรวจที่ใช้เวลานาน แจ้ง QC ก่อนเริ่มล็อต และกำหนดมาตรฐานตัวอย่างงาน / Identify time-consuming inspection points, notify QC before each lot, and define reference sample standards.";
  }
  if (label.includes("หยุดตามแผน") || normalized.includes("plan")) {
    return "ล็อกช่วงหยุดให้ชัด ย้ายงานค้างก่อนถึงเวลาหยุด และตรวจเวลาที่เกินแผนทุกวัน / Define planned downtime windows, move unfinished work before shutdown, and review overruns daily.";
  }
  if (label.includes("เปลี่ยนรุ่น") || normalized.includes("change")) {
    return "เตรียม jig, material และเอกสารล่วงหน้า ลดเวลาตั้งเครื่องก่อนเปลี่ยนรุ่น / Prepare jigs, materials, and documents in advance to reduce setup time during changeovers.";
  }
  if (label.includes("วัตถุดิบ") || normalized.includes("material")) {
    return "ตรวจวัตถุดิบก่อนเริ่มกะ ตั้งจุดเติมใกล้เครื่อง และแจ้งเตือนเมื่อวัตถุดิบต่ำ / Check materials before each shift, locate replenishment points near machines, and set low-material alerts.";
  }
  if (label.includes("ซ่อมเครื่อง") || normalized.includes("equipment") || normalized.includes("repair")) {
    return "แยกอาการเสียซ้ำ เปิดรายการ PM และกำหนดเจ้าของเครื่องที่ต้องติดตาม / Identify recurring equipment faults, schedule preventive maintenance, and assign a responsible person for follow-up.";
  }
  return "เก็บเหตุผลให้ครบทุกครั้ง แล้วสรุปสาเหตุซ้ำรายวันเพื่อเลือกงานแก้ไขก่อน / Record every stop reason and review recurring causes daily to prioritize corrective actions.";
}

function OeeSummaryChart({
  downtimeItems = [],
  summary,
}: {
  downtimeItems?: ReturnType<typeof groupDowntime>;
  summary: OeeSummaryInput;
}) {
  const availability = clampRatio(summary.availability);
  const quality = clampRatio(summary.quality);
  const oee = clampRatio(summary.oee ?? availability * quality);
  const factors = [
    { label: "ความพร้อมเดินเครื่อง / Availability", value: availability, minutes: summary.run, color: "#22c55e", radius: 58 },
    { label: "คุณภาพ / Quality", value: quality, minutes: summary.run * quality, color: "#0ea5e9", radius: 44 },
    { label: "ประสิทธิผลเครื่องจักร / OEE", value: oee, minutes: summary.run * quality, color: "#facc15", radius: 30 },
  ];
  const issueColors = ["#ef4444", "#fb923c", "#facc15", "#94a3b8", "#64748b"];
  const topIssueItems = downtimeItems.filter((item) => item.minutes > 0).slice(0, 3);
  const topIssueMinutes = topIssueItems.reduce((total, item) => total + item.minutes, 0);
  const otherIssueMinutes = Math.max(summary.downtime - topIssueMinutes, 0);
  const issueRows =
    summary.downtime > 0
      ? [
          ...topIssueItems.map((item, index) => ({
            color: issueColors[index],
            label: item.label,
            minutes: item.minutes,
            percent: item.minutes / Math.max(summary.downtime, 1),
          })),
          ...(otherIssueMinutes > 0
            ? [
                {
                  color: issueColors[4],
                  label: "อื่นๆ / Other",
                  minutes: otherIssueMinutes,
                  percent: otherIssueMinutes / Math.max(summary.downtime, 1),
                },
              ]
            : []),
        ]
      : [{ color: "#16a34a", label: "ไม่มี Downtime", minutes: 1, percent: 0 }];
  let issueCursor = 0;
  const issueGradient =
    summary.downtime > 0
      ? issueRows
          .map((item) => {
            const start = issueCursor;
            const size = (item.minutes / Math.max(summary.downtime, 1)) * 100;
            issueCursor += size;
            return `${item.color} ${start}% ${issueCursor}%`;
          })
          .join(", ")
      : "#16a34a 0% 100%";
  const mainIssue = topIssueItems[0];
  const issueSummary =
    summary.downtime > 0 && mainIssue
      ? `${mainIssue.label} สูงสุด / Highest: ${formatNumber(mainIssue.minutes)} นาที / min (${formatPercent(mainIssue.minutes / Math.max(summary.downtime, 1))})`
      : "ไม่มี Downtime ตามตัวกรองนี้ / No downtime for the selected filters";
  const totalTime = summary.run + summary.downtime;
  const runPercent = totalTime > 0 ? summary.run / totalTime : 0;
  const downtimePercent = totalTime > 0 ? summary.downtime / totalTime : 0;
  const timeGradient =
    totalTime > 0
      ? `#16a34a 0% ${runPercent * 100}%, #dc2626 ${runPercent * 100}% 100%`
      : "#e5e7eb 0% 100%";
  const oeeStatus =
    oee >= 0.75 ? "ดีมาก / Very good" : oee >= 0.5 ? "ต้องติดตาม / Needs monitoring" : "ต้องแก้ไขเร่งด่วน / Urgent action needed";
  const oeeStatusClass = oee >= 0.75 ? "good" : oee >= 0.5 ? "warn" : "critical";
  const actionRows =
    topIssueItems.length > 0
      ? topIssueItems.map((item) => ({
          label: item.label,
          minutes: item.minutes,
          percent: item.minutes / Math.max(summary.downtime, 1),
          action: getOeeImprovementAction(item.label),
        }))
      : [
          {
            label: "ไม่มี Downtime หลัก / No major downtime",
            minutes: 0,
            percent: 0,
            action: "รักษามาตรฐานการผลิตและติดตามความเร็วเครื่องต่อเนื่อง / Maintain production standards and continuously monitor machine speed.",
          },
        ];

  return (
    <div className="analysis-panel oee-summary-chart">
      <div className="section-title">
        <Gauge size={20} />
        <h2>สรุป OEE / OEE Summary</h2>
      </div>
      <div className={`oee-executive-summary ${oeeStatusClass}`}>
        <div className="oee-hero-score">
          <span>OEE รวม / Overall OEE</span>
          <strong>{formatPercent(oee)}</strong>
          <b>{oeeStatus}</b>
        </div>
        <div className="oee-hero-metrics">
          <p>
            <span>เวลาเดินเครื่อง / Run time</span>
            <strong>{formatNumber(summary.run)} นาที / min</strong>
            <em>{formatPercent(runPercent)} ของเวลารวม / of total time</em>
          </p>
          <p>
            <span>เวลาหยุด / Downtime</span>
            <strong>{formatNumber(summary.downtime)} นาที / min</strong>
            <em>{formatPercent(downtimePercent)} ของเวลารวม / of total time</em>
          </p>
          <p>
            <span>ผลผลิตรวม / Total output</span>
            <strong>{formatNumber(summary.total)}</strong>
            <em>ยอดผลิตรวมตามตัวกรอง / Total output for the selected filters</em>
          </p>
        </div>
        <div className="oee-improvement-card">
          <span>แนวทางปรับปรุง / Improvement Focus</span>
          <strong>{mainIssue ? `โฟกัสปัญหา / Focus issue: ${mainIssue.label}` : "ยังไม่พบปัญหาหลัก / No main issue identified"}</strong>
          <ul>
            {actionRows.map((item, index) => (
              <li key={item.label}>
                <b>{index + 1}. {item.label}</b>
                <span>{formatNumber(item.minutes)} นาที / min · {formatPercent(item.percent)}</span>
                <em className="oee-action-copy">{item.action.split(" / ").map((text, index) => <span className="oee-action-language" lang={index === 0 ? "th" : "en"} key={index}>{text}</span>)}</em>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="oee-summary-layout">
        <div className="oee-factor-list">
          <div className="oee-factor-combo">
            <svg aria-label="Availability Quality OEE summary" className="oee-factor-combo-donut" viewBox="0 0 140 140" role="img">
              {factors.map((factor) => {
                const percent = Math.min(Math.max(factor.value, 0), 1);
                const ringLength = 2 * Math.PI * factor.radius;
                return (
                  <g key={factor.label}>
                    <circle className="oee-factor-ring-bg" cx="70" cy="70" r={factor.radius} />
                    <circle
                      className="oee-factor-ring-value"
                      cx="70"
                      cy="70"
                      r={factor.radius}
                      stroke={factor.color}
                      strokeDasharray={ringLength}
                      strokeDashoffset={ringLength * (1 - percent)}
                    />
                  </g>
                );
              })}
            </svg>
            <div className="oee-factor-combo-label">
              <span>รวม / Total</span>
              <strong>3 KPI</strong>
            </div>
          </div>
          <div className="oee-factor-combo-legend">
            {factors.map((factor) => (
              <p key={factor.label}>
                <i style={{ background: factor.color }} />
                <span>{factor.label}</span>
                <b>{formatNumber(factor.minutes)} นาที / min · {formatPercent(factor.value)}</b>
              </p>
            ))}
          </div>
          {false && factors.map((factor) => {
            const percent = Math.min(Math.max(factor.value, 0), 1);
            return (
              <div className="oee-factor" key={factor.label}>
                <div
                  className="oee-factor-mini-donut"
                  style={{
                    background: `conic-gradient(#16a34a 0% ${percent * 100}%, #eef1ee ${percent * 100}% 100%)`,
                  }}
                >
                  <div>{formatPercent(factor.value)}</div>
                </div>
                <div className="oee-factor-detail">
                  <span>{factor.label}</span>
                  <strong>{formatNumber(factor.minutes)} นาที / min · {formatPercent(factor.value)}</strong>
                </div>
              </div>
            );
          })}
        </div>
        <div className="oee-volume-summary">
          <div className="oee-time-donut" style={{ background: `conic-gradient(${timeGradient})` }}>
            <div>
              <span>เวลารวม / Total Time</span>
              <strong>{formatPercent(runPercent)}</strong>
              <small>เดินเครื่อง / Run</small>
            </div>
          </div>
          <div className="oee-time-legend">
            <p>
              <i className="run" />
              <span>เวลาเดินเครื่อง / Run time</span>
              <b>{formatNumber(summary.run)} นาที / min · {formatPercent(runPercent)}</b>
            </p>
            <p>
              <i className="down" />
              <span>เวลาหยุด / Downtime</span>
              <b>{formatNumber(summary.downtime)} นาที / min · {formatPercent(downtimePercent)}</b>
            </p>
            <p className="total-output">
              <span>ผลผลิตรวม / Total output</span>
              <strong>{formatNumber(summary.total)}</strong>
            </p>
          </div>
        </div>
        <div className="oee-issue-donut-card">
          <div className="oee-issue-donut" style={{ background: `conic-gradient(${issueGradient})` }}>
            <div>
              <span>ปัญหา / Issue</span>
              <strong>{summary.downtime > 0 ? formatNumber(summary.downtime) : "0"}</strong>
              <small>นาที</small>
            </div>
          </div>
          <div className="oee-issue-summary">
            <span>วิเคราะห์ปัญหา / Problem</span>
            <strong>{issueSummary}</strong>
            <div className="oee-issue-legend">
              {issueRows.map((item) => (
                <p key={item.label}>
                  <i style={{ background: item.color }} />
                  <span>{item.label}</span>
                  <b>
                    {summary.downtime > 0
                      ? `${formatNumber(item.minutes)} นาที / min · ${formatPercent(item.percent)}`
                      : "ปกติ"}
                  </b>
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

type MachineCapacityRow = {
  actualOutput: number;
  availability: number;
  count: number;
  downtime: number;
  firstDate: string;
  gapQty: number;
  lastDate: string;
  machine: Pick<Machine, "id" | "name">;
  normalMinutes: number;
  targetQty: number;
  utilization: number;
  workMinutes: number;
};

type CurrentShiftMachineOeeRow = {
  count: number;
  machineId: string;
  machineName: string;
  oee: number;
  output: number;
};

type DailyPerformanceRow = {
  actualOutput: number;
  availability: number;
  count: number;
  date: string;
  good: number;
  machineCount: number;
  machineNames: string[];
  ng: number;
  normalMinutes: number;
  oee: number;
  productNames: string[];
  quality: number;
  targetQty: number;
  test: number;
  utilization: number;
  workMinutes: number;
};

function buildCurrentShiftMachineOeeRows(
  logs: ProductionLog[],
  machines: Machine[],
  capacityContext: DashboardCapacityContext | null,
): CurrentShiftMachineOeeRow[] {
  const machineLookup = new Map(machines.map((machine, index) => [machine.id, { index, name: machine.name }]));
  const grouped = logs.reduce((map, log) => {
    const items = map.get(log.machineId) ?? [];
    items.push(log);
    map.set(log.machineId, items);
    return map;
  }, new Map<string, ProductionLog[]>());

  return [...grouped.entries()]
    .map(([machineId, machineLogs]) => {
      const machineInfo = machineLookup.get(machineId);
      const machineSummary = summarizeDashboardOee(machineLogs, capacityContext);
      return {
        count: machineLogs.length,
        machineId,
        machineName: machineInfo?.name || machineLogs[0]?.machineName || machineId,
        oee: machineSummary.oee,
        output: machineSummary.total,
      };
    })
    .sort((a, b) => {
      const leftIndex = machineLookup.get(a.machineId)?.index ?? Number.MAX_SAFE_INTEGER;
      const rightIndex = machineLookup.get(b.machineId)?.index ?? Number.MAX_SAFE_INTEGER;
      return leftIndex - rightIndex || a.machineName.localeCompare(b.machineName, "en");
    });
}

function CurrentShiftMachineOeeTable({
  capacityContext,
  filters,
  logs,
  machines,
}: {
  capacityContext: DashboardCapacityContext | null;
  filters: Filters;
  logs: ProductionLog[];
  machines: Machine[];
}) {
  const rows = useMemo(() => buildCurrentShiftMachineOeeRows(logs, machines, capacityContext), [capacityContext, logs, machines]);
  const totalOutput = rows.reduce((sum, row) => sum + row.output, 0);
  const shiftSummary = summarizeDashboardOee(logs, capacityContext);
  const shiftOee = shiftSummary.oee;
  const dateLabel = getDashboardFilterDateLabel(filters, logs);
  const shiftName = filters.shift ? shiftLabel(filters.shift) : "ทุกกะ / All shifts";

  return (
    <div className="data-table-wrap report-table current-shift-oee-table">
      <div className="report-table-heading current-shift-heading">
        <div>
          <h2>สรุปการผลิตตามตัวกรอง / Filtered Production Summary</h2>
          <p>
            
            วันที่ผลิต / Production Date {dateLabel} · {shiftName}
          </p>
        </div>
        <div className="current-shift-totals" aria-label="Current shift production totals">
          <span>ยอดผลิต / Output {formatNumber(totalOutput)}</span>
          <strong>ประสิทธิผลเครื่องจักร / OEE {formatPercent(shiftOee)}</strong>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>เครื่องจักร / Machine</th>
            <th>ยอดงาน / Output</th>
            <th>ประสิทธิผลเครื่องจักร / OEE</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="empty-cell" colSpan={3}>
                ยังไม่มีข้อมูลผลิตตามตัวกรองนี้
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.machineId}>
                <td>
                  <strong>{row.machineName}</strong>
                  <small>{formatNumber(row.count)}  รายการ / Items</small>
                </td>
                <td className="current-shift-output">{formatNumber(row.output)}</td>
                <td>
                  <span className="oee-value-pill">{formatPercent(row.oee)}</span>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function buildDailyPerformanceRows(
  logs: ProductionLog[],
  machines: Machine[],
  capacityContext: DashboardCapacityContext | null,
): DailyPerformanceRow[] {
  const machineNameLookup = new Map(machines.map((machine) => [machine.id, machine.name]));
  const rows = logs.reduce((map, log) => {
    const current =
      map.get(log.date) ??
      {
        actualOutput: 0,
        count: 0,
        date: log.date,
        good: 0,
        machineIds: new Set<string>(),
        machineNames: new Set<string>(),
        ng: 0,
        normalMinutes: 0,
        productNames: new Set<string>(),
        targetQty: 0,
        test: 0,
        workMinutes: 0,
      };
    const machineName = machineNameLookup.get(log.machineId) || log.machineName || log.machineId;
    const productLabel = [log.productName, log.partNo, log.step ? `Step ${log.step}` : ""].filter(Boolean).join(" / ");
    current.actualOutput += totalOutput(log);
    current.count += 1;
    current.good += Number(log.goodQty || 0);
    current.machineIds.add(log.machineId);
    current.machineNames.add(machineName);
    current.ng += Number(log.ngQty || 0);
    current.normalMinutes += Number(log.normalMinutes || 0);
    if (productLabel) current.productNames.add(productLabel);
    current.targetQty += getCapacityTargetQtyForLog(log, capacityContext).targetQty;
    current.test += Number(log.testQty || 0);
    current.workMinutes += getLogWorkMinutes(log);
    map.set(log.date, current);
    return map;
  }, new Map<string, Omit<DailyPerformanceRow, "availability" | "machineCount" | "machineNames" | "oee" | "productNames" | "quality" | "utilization"> & { machineIds: Set<string>; machineNames: Set<string>; productNames: Set<string> }>());

  return [...rows.values()]
    .map(({ machineIds, machineNames, productNames, ...row }) => {
      const availability = clampRatio(row.workMinutes > 0 ? row.normalMinutes / row.workMinutes : 0);
      const quality = clampRatio(row.good + row.ng > 0 ? row.good / (row.good + row.ng) : 0);
      const utilization = Number.isFinite(row.targetQty) ? clampRatio(row.targetQty > 0 ? row.actualOutput / row.targetQty : 0) : Number.NaN;
      const sortedMachineNames = [...machineNames].sort((a, b) => a.localeCompare(b, "en"));
      const sortedProductNames = [...productNames].sort((a, b) => a.localeCompare(b, "en"));
      return {
        ...row,
        availability,
        machineCount: machineIds.size,
        machineNames: sortedMachineNames,
        oee: availability * quality,
        productNames: sortedProductNames,
        quality,
        utilization,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

function formatDailyMachineNames(row: DailyPerformanceRow): string {
  if (row.machineNames.length === 0) {
    return "-";
  }
  if (row.machineNames.length <= 2) {
    return row.machineNames.join(", ");
  }
  return `${row.machineNames.slice(0, 2).join(", ")} +${formatNumber(row.machineNames.length - 2)}`;
}

function formatDailyProductNames(row: DailyPerformanceRow, limit = 2): string {
  if (row.productNames.length === 0) {
    return "-";
  }
  if (row.productNames.length <= limit) {
    return row.productNames.join(" | ");
  }
  return `${row.productNames.slice(0, limit).join(" | ")} +${formatNumber(row.productNames.length - limit)}`;
}

function compactChartLabel(value: string, maxLength = 64): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

function DailyMachineCompactTrendChart({
  capacityContext,
  logs,
  machines,
}: {
  capacityContext: DashboardCapacityContext | null;
  logs: ProductionLog[];
  machines: Machine[];
}) {
  const rows = useMemo(() => buildDailyPerformanceRows(logs, machines, capacityContext).slice(-30), [capacityContext, logs, machines]);
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : undefined;
  const maxOutput = Math.max(1, ...rows.map((row) => row.actualOutput));
  const latestOutputDelta = latest && previous ? latest.actualOutput - previous.actualOutput : 0;
  const latestOutputDeltaPercent = latest && previous && previous.actualOutput > 0 ? latestOutputDelta / previous.actualOutput : 0;
  const latestTrendClass = latestOutputDelta > 0 ? "up" : latestOutputDelta < 0 ? "down" : "flat";
  const latestTrendLabel = previous
    ? latestOutputDelta > 0
      ? `เพิ่มขึ้น +${formatNumber(latestOutputDelta)} / Up ${formatPercent(latestOutputDeltaPercent)}`
      : latestOutputDelta < 0
        ? `ลดลง -${formatNumber(Math.abs(latestOutputDelta))} / Down ${formatPercent(Math.abs(latestOutputDeltaPercent))}`
        : "เท่าเดิม / Stable"
    : "รอข้อมูลวันก่อนหน้า / Need previous day";
  const chartWidth = Math.max(960, rows.length * 92);
  const chartHeight = 300;
  const plotLeft = 42;
  const plotRight = 28;
  const plotTop = 44;
  const plotBottom = 86;
  const plotHeight = chartHeight - plotTop - plotBottom;
  const plotWidth = chartWidth - plotLeft - plotRight;
  const stepX = rows.length <= 1 ? 0 : plotWidth / (rows.length - 1);
  const barWidth = Math.max(18, Math.min(30, plotWidth / Math.max(rows.length, 1) * 0.32));
  const chartDays = rows.map((row, index) => {
    const ratio = Math.min(Math.max(row.actualOutput / maxOutput, 0), 1);
    const x = rows.length <= 1 ? plotLeft + plotWidth / 2 : plotLeft + index * stepX;
    const y = plotTop + plotHeight - ratio * plotHeight;
    const barHeight = Math.max(3, ratio * plotHeight);
    const productLabel = formatDailyProductNames(row, 3);
    return {
      barHeight,
      dateLabel: row.date.slice(5),
      isHighOee: row.oee >= 0.85,
      machineLabel: formatDailyMachineNames(row),
      outputLabel: formatNumber(row.actualOutput),
      productLabel,
      productPreview: compactChartLabel(productLabel, 68),
      row,
      x,
      y,
    };
  });
  const trendPoints = chartDays.map((point) => `${point.x},${point.y}`).join(" ");
  const trendAreaPath =
    chartDays.length > 0
      ? `M ${chartDays[0].x} ${plotTop + plotHeight} L ${chartDays.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${chartDays[chartDays.length - 1]?.x ?? chartDays[0].x} ${plotTop + plotHeight} Z`
      : "";

  return (
    <div className="analysis-panel daily-compact-trend-panel">
      <div className="report-table-heading compact-heading">
        <div>
          <h2>แนวโน้มกำลังผลิตรายวัน / Daily Production Trend</h2>
          <p>แท่งเดียวต่อวันดูจำนวนงาน เส้นด้านบนบอกทิศทางขึ้นลง พร้อมค่า Utilization และ Availability</p>
        </div>
        <span>{formatNumber(rows.length)} วัน</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty-text">ไม่มีข้อมูลรายวันตามตัวกรองนี้ / No daily data for this filter</p>
      ) : (
        <>
          {latest && (
            <div className="daily-performance-summary daily-compact-summary">
              <div>
                <span>วันล่าสุด / Latest date</span>
                <strong>{latest.date}</strong>
              </div>
              <div>
                <span>ยอดผลิต / Output</span>
                <strong>{formatNumber(latest.actualOutput)}</strong>
              </div>
              <div>
                <span>เวลาทำงาน / Work time</span>
                <strong>{formatNumber(latest.workMinutes)} นาที</strong>
              </div>
              <div>
                <span>อัตราการใช้กำลังผลิต / Utilization</span>
                <strong>{formatPercent(latest.utilization)}</strong>
              </div>
              <div>
                <span>ความพร้อมเดินเครื่อง / Availability</span>
                <strong>{formatPercent(latest.availability)}</strong>
              </div>
              <div className={`daily-trend-summary ${latestTrendClass}`}>
                <span>แนวโน้มงาน / Output trend</span>
                <strong>{latestTrendLabel}</strong>
              </div>
            </div>
          )}
          <div className="daily-performance-legend daily-compact-legend">
            <span><i className="output" /> จำนวนงานต่อวัน / Daily output</span>
            <span><i className="trend" /> เส้นแนวโน้ม / Trend line</span>
          </div>
          <div className="daily-compact-chart" role="img" aria-label="Daily output compact bar chart with trend line">
            <svg className="daily-compact-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={trendPoints} />
              {rows.map((row, index) => {
                const x = rows.length <= 1 ? 50 : (index / (rows.length - 1)) * 100;
                const y = 92 - Math.min(Math.max(row.actualOutput / maxOutput, 0), 1) * 74;
                return <circle cx={x} cy={y} key={row.date} r="1.35" />;
              })}
            </svg>
            {rows.map((row, index) => {
              const previousRow = index > 0 ? rows[index - 1] : undefined;
              const outputDelta = previousRow ? row.actualOutput - previousRow.actualOutput : 0;
              const outputDeltaPercent = previousRow && previousRow.actualOutput > 0 ? outputDelta / previousRow.actualOutput : 0;
              const trendClass = !previousRow ? "flat" : outputDelta > 0 ? "up" : outputDelta < 0 ? "down" : "flat";
              const trendMark = !previousRow ? "-" : outputDelta > 0 ? "↑" : outputDelta < 0 ? "↓" : "→";
              const trendText = !previousRow
                ? "เริ่มต้น"
                : outputDelta > 0
                  ? `+${formatNumber(outputDelta)} (${formatPercent(outputDeltaPercent)})`
                  : outputDelta < 0
                    ? `-${formatNumber(Math.abs(outputDelta))} (${formatPercent(Math.abs(outputDeltaPercent))})`
                    : "0";
              const outputHeight = `${Math.min(Math.max(row.actualOutput / maxOutput, 0), 1) * 100}%`;
              return (
                <div className="daily-compact-day" key={row.date}>
                  <div className={`daily-compact-delta ${trendClass}`}>
                    <b>{trendMark}</b>
                    <span>{trendText}</span>
                  </div>
                  <strong className="daily-compact-output">{formatNumber(row.actualOutput)}</strong>
                  <div className="daily-compact-bar">
                    <i><b style={{ height: outputHeight }} /></i>
                  </div>
                  <div className="daily-compact-meta">
                    <strong>{row.date.slice(5)}</strong>
                    <span className="daily-performance-machine-name" title={row.machineNames.join(", ")}>
                      {formatDailyMachineNames(row)}
                    </span>
                    <em title={`Products: ${formatDailyProductNames(row, 8)}`}>ประสิทธิผลเครื่องจักร / OEE {formatPercent(row.oee)}</em>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function DailyMachineProfessionalTrendChart({
  capacityContext,
  logs,
  machines,
}: {
  capacityContext: DashboardCapacityContext | null;
  logs: ProductionLog[];
  machines: Machine[];
}) {
  const rows = useMemo(() => buildDailyPerformanceRows(logs, machines, capacityContext).slice(-30), [capacityContext, logs, machines]);
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : undefined;
  const maxOutput = Math.max(1, ...rows.map((row) => row.actualOutput));
  const latestOutputDelta = latest && previous ? latest.actualOutput - previous.actualOutput : 0;
  const latestOutputDeltaPercent = latest && previous && previous.actualOutput > 0 ? latestOutputDelta / previous.actualOutput : 0;
  const latestTrendClass = latestOutputDelta > 0 ? "up" : latestOutputDelta < 0 ? "down" : "flat";
  const latestTrendLabel = previous
    ? latestOutputDelta > 0
      ? `+${formatNumber(latestOutputDelta)} / Up ${formatPercent(latestOutputDeltaPercent)}`
      : latestOutputDelta < 0
        ? `-${formatNumber(Math.abs(latestOutputDelta))} / Down ${formatPercent(Math.abs(latestOutputDeltaPercent))}`
        : "Stable"
    : "Need previous day";
  const chartWidth = Math.max(960, rows.length * 94);
  const chartHeight = 328;
  const plotLeft = 44;
  const plotRight = 34;
  const plotTop = 50;
  const plotBottom = 108;
  const plotHeight = chartHeight - plotTop - plotBottom;
  const plotWidth = chartWidth - plotLeft - plotRight;
  const stepX = rows.length <= 1 ? 0 : plotWidth / (rows.length - 1);
  const barWidth = Math.max(18, Math.min(30, plotWidth / Math.max(rows.length, 1) * 0.32));
  const chartDays = rows.map((row, index) => {
    const ratio = Math.min(Math.max(row.actualOutput / maxOutput, 0), 1);
    const x = rows.length <= 1 ? plotLeft + plotWidth / 2 : plotLeft + index * stepX;
    const y = plotTop + plotHeight - ratio * plotHeight;
    const barHeight = Math.max(3, ratio * plotHeight);
    const productLabel = formatDailyProductNames(row, 3);
    return {
      barHeight,
      dateLabel: row.date.slice(5),
      isHighOee: row.oee >= 0.85,
      machineLabel: formatDailyMachineNames(row),
      outputLabel: formatNumber(row.actualOutput),
      productLabel,
      productPreview: compactChartLabel(productLabel, 68),
      row,
      x,
      y,
    };
  });
  const trendPoints = chartDays.map((point) => `${point.x},${point.y}`).join(" ");
  const trendAreaPath =
    chartDays.length > 0
      ? `M ${chartDays[0].x} ${plotTop + plotHeight} L ${chartDays.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${chartDays[chartDays.length - 1]?.x ?? chartDays[0].x} ${plotTop + plotHeight} Z`
      : "";

  return (
    <div className="analysis-panel daily-pro-trend-panel">
      <div className="report-table-heading compact-heading">
        <div>
          <h2>แนวโน้มกำลังผลิตรายวัน / Daily Production Trend</h2>
          <p>ดูจำนวนงานรายวันและทิศทางการผลิตแบบสรุป อ่านง่ายสำหรับเทียบขึ้นลงในแต่ละวัน / Compare daily output and production trends at a glance.</p>
        </div>
        <span>{formatNumber(rows.length)} วัน</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty-text">ไม่มีข้อมูลรายวันตามตัวกรองนี้ / No daily data for this filter</p>
      ) : (
        <>
          {latest && (
            <div className="daily-pro-summary">
              <div>
                <span>วันที่ล่าสุด / Latest date</span>
                <strong>{latest.date}</strong>
              </div>
              <div>
                <span>ยอดผลิต / Output</span>
                <strong>{formatNumber(latest.actualOutput)}</strong>
              </div>
              <div>
                <span>เวลาทำงาน / Work time</span>
                <strong>{formatNumber(latest.workMinutes)} นาที</strong>
              </div>
              <div>
                <span>อัตราการใช้กำลังผลิต / Utilization</span>
                <strong>{formatPercent(latest.utilization)}</strong>
              </div>
              <div>
                <span>ความพร้อมเดินเครื่อง / Availability</span>
                <strong>{formatPercent(latest.availability)}</strong>
              </div>
              <div className={`daily-pro-trend-card ${latestTrendClass}`}>
                <span>แนวโน้มผลผลิต / Output trend</span>
                <strong>{latestTrendLabel}</strong>
              </div>
            </div>
          )}
          <div className="daily-pro-legend">
            <span><i className="output" /> ผลผลิตรายวัน / Daily output</span>
            <span><i className="trend" /> เส้นแนวโน้ม / Trend line</span>
          </div>
          <div className="daily-pro-chart" role="img" aria-label="Daily output trend chart">
            <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ width: chartWidth, minWidth: chartWidth }}>
              <defs>
                <linearGradient id="dailyOutputGradient" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#fb923c" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
                <linearGradient id="dailyTrendFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                const y = plotTop + plotHeight - tick * plotHeight;
                return (
                  <g key={tick}>
                    <line className="daily-pro-grid" x1={plotLeft} x2={chartWidth - plotRight} y1={y} y2={y} />
                    <text className="daily-pro-axis" x={plotLeft - 10} y={y + 4} textAnchor="end">
                      {Math.round(tick * 100)}%
                    </text>
                  </g>
                );
              })}
              <path className="daily-pro-area" d={trendAreaPath} />
              <polyline className="daily-pro-line" points={trendPoints} />
              {chartDays.map((point) => {
                const barX = point.x - barWidth / 2;
                const barY = plotTop + plotHeight - point.barHeight;
                const tooltipWidth = 260;
                const tooltipHeight = 160;
                const tooltipX = Math.min(Math.max(point.x - tooltipWidth / 2, plotLeft), chartWidth - plotRight - tooltipWidth);
                const tooltipY = point.y - tooltipHeight - 16 < 8 ? point.y + 18 : point.y - tooltipHeight - 16;
                return (
                  <g className={`daily-pro-point ${point.isHighOee ? "high-oee" : ""}`} key={point.row.date}>
                    <title>{`${point.row.date} ${point.machineLabel}: Output ${point.outputLabel}, Work time ${formatNumber(point.row.workMinutes)} min, Target ${formatNumber(point.row.targetQty)}, OEE ${formatPercent(point.row.oee)}, Products ${point.productLabel}`}</title>
                    <rect className="daily-pro-hit-area" x={point.x - 36} y={plotTop - 12} width="72" height={plotHeight + 110} rx="10" />
                    <rect className="daily-pro-track" x={barX} y={plotTop} width={barWidth} height={plotHeight} rx="10" />
                    <rect className="daily-pro-output-bar" x={barX} y={barY} width={barWidth} height={point.barHeight} rx="8" />
                    <circle className="daily-pro-dot" cx={point.x} cy={point.y} r="4" />
                    <text className="daily-pro-output-label" x={point.x} y={Math.max(18, barY - 10)} textAnchor="middle">
                      {point.outputLabel}
                    </text>
                    <text className="daily-pro-date" x={point.x} y={plotTop + plotHeight + 25} textAnchor="middle">
                      {point.dateLabel}
                    </text>
                    <text className="daily-pro-machine" x={point.x} y={plotTop + plotHeight + 43} textAnchor="middle">
                      {point.machineLabel}
                    </text>
                    <text className="daily-pro-metrics" x={point.x} y={plotTop + plotHeight + 61} textAnchor="middle">
                      {`OEE ${formatPercent(point.row.oee)}`}
                    </text>
                    <text className="daily-pro-worktime" x={point.x} y={plotTop + plotHeight + 78} textAnchor="middle">
                      {`Work ${formatNumber(point.row.workMinutes)} min`}
                    </text>
                    <g className="daily-pro-tooltip" transform={`translate(${tooltipX} ${tooltipY})`}>
                      <rect width={tooltipWidth} height={tooltipHeight} rx="12" />
                      <text className="daily-pro-tooltip-title" x="14" y="23">
                        {point.row.date} · {point.machineLabel}
                      </text>
                      <text className="daily-pro-tooltip-label" x="14" y="47">กำลังผลิต / Output</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 14} y="47" textAnchor="end">
                        {point.outputLabel}
                      </text>
                      <text className="daily-pro-tooltip-label" x="14" y="68">ความสามารถ / Target</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 14} y="68" textAnchor="end">
                        {formatNumber(point.row.targetQty)}
                      </text>
                      <text className="daily-pro-tooltip-label" x="14" y="89">ประสิทธิผลเครื่องจักร / OEE</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 14} y="89" textAnchor="end">
                        {formatPercent(point.row.oee)}
                      </text>
                      <text className="daily-pro-tooltip-label" x="14" y="110">Products stamped</text>
                      <text className="daily-pro-tooltip-product" x="14" y="130">
                        {point.productPreview}
                      </text>
                    </g>
                  </g>
                );
              })}
              {chartDays.map((point) => {
                const tooltipWidth = 520;
                const tooltipHeight = 264;
                const tooltipX = Math.min(Math.max(point.x - tooltipWidth / 2, plotLeft), chartWidth - plotRight - tooltipWidth);
                const preferredTooltipY = point.y - tooltipHeight - 22;
                const tooltipY = Math.min(Math.max(preferredTooltipY, 8), chartHeight - tooltipHeight - 8);
                return (
                  <g className="daily-pro-hover" key={`${point.row.date}-${point.machineLabel}-front-tooltip`}>
                    <rect className="daily-pro-tooltip-hit-area" x={point.x - 62} y={plotTop - 22} width="124" height={plotHeight + 146} rx="14" />
                    <g className="daily-pro-tooltip daily-pro-tooltip-front" transform={`translate(${tooltipX} ${tooltipY})`}>
                      <rect width={tooltipWidth} height={tooltipHeight} rx="12" />
                      <text className="daily-pro-tooltip-title" x="22" y="36">
                        {point.row.date} - {point.machineLabel}
                      </text>
                      <text className="daily-pro-tooltip-label" x="22" y="76">ยอดผลิต / Output</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 22} y="76" textAnchor="end">
                        {point.outputLabel}
                      </text>
                      <text className="daily-pro-tooltip-label" x="22" y="112">เวลาทำงาน / Work time</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 22} y="112" textAnchor="end">
                        {formatNumber(point.row.workMinutes)} min
                      </text>
                      <text className="daily-pro-tooltip-label" x="22" y="148">เป้าหมาย / Target</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 22} y="148" textAnchor="end">
                        {formatNumber(point.row.targetQty)}
                      </text>
                      <text className="daily-pro-tooltip-label" x="22" y="184">ประสิทธิผลเครื่องจักร / OEE</text>
                      <text className="daily-pro-tooltip-value" x={tooltipWidth - 22} y="184" textAnchor="end">
                        {formatPercent(point.row.oee)}
                      </text>
                      <text className="daily-pro-tooltip-label" x="22" y="220">Products stamped</text>
                      <text className="daily-pro-tooltip-product" x="22" y="244">
                        {point.productPreview}
                      </text>
                    </g>
                  </g>
                );
              })}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

function DailyMachineProductionTrendChart({
  capacityContext,
  logs,
  machines,
}: {
  capacityContext: DashboardCapacityContext | null;
  logs: ProductionLog[];
  machines: Machine[];
}) {
  const rows = useMemo(() => buildDailyPerformanceRows(logs, machines, capacityContext).slice(-30), [capacityContext, logs, machines]);
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : undefined;
  const maxOutput = Math.max(1, ...rows.map((row) => row.actualOutput));
  const trendPoints = rows
    .map((row, index) => {
      const x = rows.length <= 1 ? 50 : (index / (rows.length - 1)) * 100;
      const y = 92 - Math.min(Math.max(row.actualOutput / maxOutput, 0), 1) * 72;
      return `${x},${y}`;
    })
    .join(" ");
  const latestOutputDelta = latest && previous ? latest.actualOutput - previous.actualOutput : 0;
  const latestOutputDeltaPercent = latest && previous && previous.actualOutput > 0 ? latestOutputDelta / previous.actualOutput : 0;
  const latestTrendClass = latestOutputDelta > 0 ? "up" : latestOutputDelta < 0 ? "down" : "flat";
  const latestTrendLabel = previous
    ? latestOutputDelta > 0
      ? `เพิ่มขึ้น +${formatNumber(latestOutputDelta)} / Up ${formatPercent(latestOutputDeltaPercent)}`
      : latestOutputDelta < 0
        ? `ลดลง -${formatNumber(Math.abs(latestOutputDelta))} / Down ${formatPercent(Math.abs(latestOutputDeltaPercent))}`
        : "เท่าเดิม / Stable"
    : "รอข้อมูลวันก่อนหน้า / Need previous day";

  return (
    <div className="analysis-panel daily-performance-panel">
      <div className="report-table-heading compact-heading">
        <div>
          <h2>แนวโน้มกำลังผลิตรายวัน / Daily Production Trend</h2>
          <p>แสดงจำนวนงานผลิตของแต่ละวัน พร้อมทิศทางขึ้นลง Utilization และ Availability</p>
        </div>
        <span>{formatNumber(rows.length)} วัน</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty-text">ไม่มีข้อมูลรายวันตามตัวกรองนี้ / No daily data for this filter</p>
      ) : (
        <>
          {latest && (
            <div className="daily-performance-summary">
              <div>
                <span>วันล่าสุด / Latest date</span>
                <strong>{latest.date}</strong>
              </div>
              <div>
                <span>อัตราการใช้กำลังผลิต / Utilization</span>
                <strong>{formatPercent(latest.utilization)}</strong>
              </div>
              <div>
                <span>ความพร้อมเดินเครื่อง / Availability</span>
                <strong>{formatPercent(latest.availability)}</strong>
              </div>
              <div>
                <span>เครื่อง / Logs</span>
                <strong>{formatNumber(latest.machineCount)} / {formatNumber(latest.count)}</strong>
              </div>
              <div className={`daily-trend-summary ${latestTrendClass}`}>
                <span>แนวโน้มงาน / Output trend</span>
                <strong>{latestTrendLabel}</strong>
              </div>
            </div>
          )}
          <div className="daily-performance-legend">
            <span><i className="utilization" /> อัตราการใช้เครื่อง / Utilization</span>
            <span><i className="availability" /> ประสิทธิภาพเครื่อง / Availability</span>
            <span><i className="output" /> จำนวนงาน / Output</span>
          </div>
          <div className="daily-performance-column-chart" role="img" aria-label="Daily production output trend with utilization and availability">
            {rows.map((row, index) => {
              const previousRow = index > 0 ? rows[index - 1] : undefined;
              const outputDelta = previousRow ? row.actualOutput - previousRow.actualOutput : 0;
              const outputDeltaPercent = previousRow && previousRow.actualOutput > 0 ? outputDelta / previousRow.actualOutput : 0;
              const trendClass = !previousRow ? "flat" : outputDelta > 0 ? "up" : outputDelta < 0 ? "down" : "flat";
              const trendMark = !previousRow ? "-" : outputDelta > 0 ? "↑" : outputDelta < 0 ? "↓" : "→";
              const trendText = !previousRow
                ? "เริ่มต้น"
                : outputDelta > 0
                  ? `+${formatNumber(outputDelta)} (${formatPercent(outputDeltaPercent)})`
                  : outputDelta < 0
                    ? `-${formatNumber(Math.abs(outputDelta))} (${formatPercent(Math.abs(outputDeltaPercent))})`
                    : "0";
              const utilizationHeight = `${Math.min(Math.max(row.utilization, 0), 1) * 100}%`;
              const availabilityHeight = `${Math.min(Math.max(row.availability, 0), 1) * 100}%`;
              const outputHeight = `${Math.min(Math.max(row.actualOutput / maxOutput, 0), 1) * 100}%`;
              return (
                <div className="daily-performance-column" key={row.date}>
                  <div className={`daily-output-trend ${trendClass}`}>
                    <b>{trendMark}</b>
                    <span>{trendText}</span>
                  </div>
                  <div className="daily-performance-value-labels">
                    <span className="utilization-value">{formatPercent(row.utilization)}</span>
                    <span className="availability-value">{formatPercent(row.availability)}</span>
                    <span className="output-value">{formatNumber(row.actualOutput)}</span>
                  </div>
                  <div className="daily-performance-column-bars">
                    <i className="utilization" title="อัตราการใช้เครื่อง / Utilization"><b style={{ height: utilizationHeight }} /></i>
                    <i className="availability" title="ประสิทธิภาพเครื่อง / Availability"><b style={{ height: availabilityHeight }} /></i>
                    <i className="output" title="จำนวนงาน / Output"><b style={{ height: outputHeight }} /></i>
                  </div>
                  <div className="daily-performance-bar-labels" aria-hidden="true">
                    <span>ใช้</span>
                    <span>ประสิทธิภาพ / Performance</span>
                    <span>งาน</span>
                  </div>
                  <div className="daily-performance-column-date">
                    <strong>{row.date.slice(5)}</strong>
                    <span className="daily-performance-machine-name" title={row.machineNames.join(", ")}>
                      {formatDailyMachineNames(row)}
                    </span>
                    <span>{formatNumber(row.machineCount)} เครื่อง / Machines</span>
                    <em>ยอดผลิต / Output {formatNumber(row.actualOutput)}</em>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function DailyMachinePerformanceChart({
  capacityContext,
  logs,
  machines,
}: {
  capacityContext: DashboardCapacityContext | null;
  logs: ProductionLog[];
  machines: Machine[];
}) {
  const rows = useMemo(() => buildDailyPerformanceRows(logs, machines, capacityContext).slice(-30), [capacityContext, logs, machines]);
  const latest = rows[rows.length - 1];
  const previous = rows.length > 1 ? rows[rows.length - 2] : undefined;
  const maxOutput = Math.max(1, ...rows.map((row) => row.actualOutput));
  const latestOutputDelta = latest && previous ? latest.actualOutput - previous.actualOutput : 0;
  const latestOutputDeltaPercent = latest && previous && previous.actualOutput > 0 ? latestOutputDelta / previous.actualOutput : 0;
  const latestTrendClass = latestOutputDelta > 0 ? "up" : latestOutputDelta < 0 ? "down" : "flat";
  const latestTrendLabel = previous
    ? latestOutputDelta > 0
      ? `เพิ่มขึ้น +${formatNumber(latestOutputDelta)} / Up ${formatPercent(latestOutputDeltaPercent)}`
      : latestOutputDelta < 0
        ? `ลดลง -${formatNumber(Math.abs(latestOutputDelta))} / Down ${formatPercent(Math.abs(latestOutputDeltaPercent))}`
        : "เท่าเดิม / Stable"
    : "รอข้อมูลวันก่อนหน้า / Need previous day";

  return (
    <div className="analysis-panel daily-performance-panel">
      <div className="report-table-heading compact-heading">
        <div>
          <h2>แผนภูมิแท่งรายวัน / Daily Bar Chart</h2>
          <p>อัตราการใช้เครื่องและประสิทธิภาพเครื่อง / Utilization and Availability</p>
        </div>
        <span>{formatNumber(rows.length)} วัน</span>
      </div>
      {rows.length === 0 ? (
        <p className="empty-text">ไม่มีข้อมูลรายวันตามตัวกรองนี้ / No daily data for this filter</p>
      ) : (
        <>
          {latest && (
            <div className="daily-performance-summary">
              <div>
                <span>วันล่าสุด / Latest date</span>
                <strong>{latest.date}</strong>
              </div>
              <div>
                <span>อัตราการใช้กำลังผลิต / Utilization</span>
                <strong>{formatPercent(latest.utilization)}</strong>
              </div>
              <div>
                <span>ความพร้อมเดินเครื่อง / Availability</span>
                <strong>{formatPercent(latest.availability)}</strong>
              </div>
              <div>
                <span>เครื่อง / Logs</span>
                <strong>{formatNumber(latest.machineCount)} / {formatNumber(latest.count)}</strong>
              </div>
              <div className={`daily-trend-summary ${latestTrendClass}`}>
                <span>แนวโน้มงาน / Output trend</span>
                <strong>{latestTrendLabel}</strong>
              </div>
            </div>
          )}
          <div className="daily-performance-legend">
            <span><i className="utilization" /> อัตราการใช้เครื่อง / Utilization</span>
            <span><i className="availability" /> ประสิทธิภาพเครื่อง / Availability</span>
            <span><i className="output" /> จำนวนงาน / Quantity</span>
          </div>
          <div className="daily-performance-column-chart" role="img" aria-label="Daily machine utilization, availability, and quantity bar chart">
            {rows.map((row, index) => {
              const previousRow = index > 0 ? rows[index - 1] : undefined;
              const outputDelta = previousRow ? row.actualOutput - previousRow.actualOutput : 0;
              const outputDeltaPercent = previousRow && previousRow.actualOutput > 0 ? outputDelta / previousRow.actualOutput : 0;
              const trendClass = !previousRow ? "flat" : outputDelta > 0 ? "up" : outputDelta < 0 ? "down" : "flat";
              const trendMark = !previousRow ? "-" : outputDelta > 0 ? "↑" : outputDelta < 0 ? "↓" : "→";
              const trendText = !previousRow
                ? "เริ่มต้น"
                : outputDelta > 0
                  ? `+${formatNumber(outputDelta)} (${formatPercent(outputDeltaPercent)})`
                  : outputDelta < 0
                    ? `-${formatNumber(Math.abs(outputDelta))} (${formatPercent(Math.abs(outputDeltaPercent))})`
                    : "0";
              const utilizationHeight = `${Math.min(Math.max(row.utilization, 0), 1) * 100}%`;
              const availabilityHeight = `${Math.min(Math.max(row.availability, 0), 1) * 100}%`;
              const outputHeight = `${Math.min(Math.max(row.actualOutput / maxOutput, 0), 1) * 100}%`;
              return (
                <div className="daily-performance-column" key={row.date}>
                  <div className={`daily-output-trend ${trendClass}`}>
                    <b>{trendMark}</b>
                    <span>{trendText}</span>
                  </div>
                  <div className="daily-performance-value-labels">
                    <span className="utilization-value">{formatPercent(row.utilization)}</span>
                    <span className="availability-value">{formatPercent(row.availability)}</span>
                    <span className="output-value">{formatNumber(row.actualOutput)}</span>
                  </div>
                  <div className="daily-performance-column-bars">
                    <i className="utilization" title="อัตราการใช้เครื่อง / Utilization"><b style={{ height: utilizationHeight }} /></i>
                    <i className="availability" title="ประสิทธิภาพเครื่อง / Availability"><b style={{ height: availabilityHeight }} /></i>
                    <i className="output" title="จำนวนงาน / Quantity"><b style={{ height: outputHeight }} /></i>
                  </div>
                  <div className="daily-performance-bar-labels" aria-hidden="true">
                    <span>ใช้</span>
                    <span>ประสิทธิภาพ / Performance</span>
                    <span>งาน</span>
                  </div>
                  <div className="daily-performance-column-date">
                    <strong>{row.date.slice(5)}</strong>
                    <span className="daily-performance-machine-name" title={row.machineNames.join(", ")}>
                      {formatDailyMachineNames(row)}
                    </span>
                    <span>{formatNumber(row.machineCount)} เครื่อง / Machines</span>
                    <em>Quantity {formatNumber(row.actualOutput)}</em>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function buildMachineCapacityRows(
  logs: ProductionLog[],
  machines: Machine[],
  capacityContext: DashboardCapacityContext | null,
): MachineCapacityRow[] {
  const rows = logs.reduce((map, log) => {
    const machine = machines.find((item) => item.id === log.machineId) ?? { id: log.machineId, name: log.machineName || log.machineId };
    const current =
      map.get(log.machineId) ??
      {
        actualOutput: 0,
        count: 0,
        downtime: 0,
        firstDate: log.date,
        gapQty: 0,
        lastDate: log.date,
        machine,
        normalMinutes: 0,
        targetQty: 0,
        workMinutes: 0,
      };
    const workMinutes = getLogWorkMinutes(log);
    const targetQty = getCapacityTargetQtyForLog(log, capacityContext).targetQty;
    current.actualOutput += totalOutput(log);
    current.count += 1;
    current.downtime += totalDowntime(log);
    current.firstDate = current.firstDate ? (log.date < current.firstDate ? log.date : current.firstDate) : log.date;
    current.lastDate = current.lastDate ? (log.date > current.lastDate ? log.date : current.lastDate) : log.date;
    current.normalMinutes += Number(log.normalMinutes || 0);
    current.targetQty += targetQty;
    current.workMinutes += workMinutes;
    map.set(log.machineId, current);
    return map;
  }, new Map<string, Omit<MachineCapacityRow, "availability" | "gapQty" | "utilization">>());

  const machineOrder = new Map(machines.map((machine, index) => [machine.id, index]));
  return [...rows.values()]
    .map((row) => ({
      ...row,
      availability: clampRatio(row.workMinutes > 0 ? row.normalMinutes / row.workMinutes : 0),
      gapQty: row.actualOutput - row.targetQty,
      utilization: Number.isFinite(row.targetQty) ? (row.targetQty > 0 ? row.actualOutput / row.targetQty : 0) : Number.NaN,
    }))
    .sort(
      (a, b) =>
        (machineOrder.get(a.machine.id) ?? Number.MAX_SAFE_INTEGER) -
          (machineOrder.get(b.machine.id) ?? Number.MAX_SAFE_INTEGER) ||
        a.machine.name.localeCompare(b.machine.name),
    );
}

function MachineCapacityDashboard({
  capacityContext,
  logs,
  machines,
}: {
  capacityContext: DashboardCapacityContext | null;
  logs: ProductionLog[];
  machines: Machine[];
}) {
  const rows = useMemo(() => buildMachineCapacityRows(logs, machines, capacityContext), [capacityContext, logs, machines]);
  return (
    <div className="analysis-panel capacity-panel">
      <div className="report-table-heading compact-heading">
        <h2>ผลผลิตเทียบเป้าตามเวลาบันทึก / Output vs Target by Recorded Time</h2>
        <span>{formatNumber(rows.length)}  เครื่อง / Machine</span>
      </div>
      <div className="data-table-wrap capacity-table">
        <table>
          <thead>
            <tr>
              <th>เครื่องจักร / Machine</th>
              <th>ช่วงวันที่ / Dates</th>
              <th>รายการบันทึก / Logs</th>
              <th title="รวมเวลาจากรายการบันทึก ไม่ใช่เวลาตามแผน">เวลาบันทึก (นาที) / Recorded Time (min)</th>
              <th>เป้าหมาย / Target</th>
              <th>ผลิตจริง / Actual</th>
              <th>ส่วนต่าง / Gap</th>
              <th>ผลผลิตเทียบเป้า / Output vs Target</th>
              <th>ความพร้อมเดินเครื่อง / Availability</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="empty-cell" colSpan={9}>
                  ไม่มีข้อมูลตามตัวกรองนี้
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const utilizationTone = row.utilization >= 1 ? "good" : row.utilization >= 0.85 ? "warn" : "risk";
                const utilizationWidth = `${Math.min(Math.max(row.utilization, 0), 1) * 100}%`;
                return (
                  <tr key={row.machine.id}>
                    <td>
                      <strong>{row.machine.name}</strong>
                    </td>
                    <td>
                      <span className="muted-cell">
                        {row.firstDate === row.lastDate ? row.firstDate : `${row.firstDate} - ${row.lastDate}`}
                      </span>
                    </td>
                    <td>{formatNumber(row.count)}</td>
                    <td>{formatNumber(row.workMinutes)}</td>
                    <td>{formatNumber(row.targetQty)}</td>
                    <td>{formatNumber(row.actualOutput)}</td>
                    <td className={row.gapQty >= 0 ? "gap-positive" : "gap-negative"}>{formatNumber(row.gapQty)}</td>
                    <td>
                      <div className={`capacity-utilization ${utilizationTone}`}>
                        <strong>{formatPercent(row.utilization)}</strong>
                        <div className="capacity-utilization-track">
                          <i style={{ width: utilizationWidth }} />
                        </div>
                      </div>
                    </td>
                    <td>{formatPercent(row.availability)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const PRODUCTION_CAPACITY_GROUP_OPTIONS = ["80T", "110T", "150T", "200T", "260T", "300T", "500T", "CNC", "BENDING", "RW", "SW", "RIVETING", "TAPPING"];

const MIN_CAPACITY_PERCENT = 85;
const MAX_CAPACITY_PERCENT = 100;

function clampCapacityPercent(value: number) {
  if (!Number.isFinite(value)) return MIN_CAPACITY_PERCENT;
  return Math.min(MAX_CAPACITY_PERCENT, Math.max(MIN_CAPACITY_PERCENT, Math.round(value)));
}

function capacityTargetForPercent(target100: number | undefined, target85: number | undefined, percent: number) {
  const base100 = Number(target100 || 0) > 0 ? Number(target100 || 0) : Number(target85 || 0) > 0 ? Number(target85 || 0) / 0.85 : 0;
  return base100 > 0 ? base100 * (percent / 100) : 0;
}

function capacityTarget8h(record: ProductionCapacityRecord, percent: number) {
  return capacityTargetForPercent(record.target8h100, record.target8h, percent);
}

function capacityTarget10_5h(record: ProductionCapacityRecord, percent: number) {
  return capacityTargetForPercent(record.target10_5h100, record.target10_5h, percent);
}

function capacityTarget12_5h(record: ProductionCapacityRecord, percent: number) {
  return capacityTargetForPercent(record.target12_5h100, record.target12_5h, percent);
}

function capacityKpiPerMinute(record: ProductionCapacityRecord, percent: number) {
  const target8h = capacityTarget8h(record, percent);
  return target8h > 0 ? target8h / 480 : 0;
}

function ProductionCapacityView({
  data,
  error,
  loading,
  onRefresh,
  search,
  selectedGroup,
  selectedMachine,
  selectedPart,
  selectedPercent,
  setSearch,
  setSelectedGroup,
  setSelectedMachine,
  setSelectedPart,
  setSelectedPercent,
}: {
  data: ProductionCapacityData | null;
  error: string;
  loading: boolean;
  onRefresh: () => void;
  search: string;
  selectedGroup: string;
  selectedMachine: string;
  selectedPart: string;
  selectedPercent: number;
  setSearch: (value: string) => void;
  setSelectedGroup: (value: string) => void;
  setSelectedMachine: (value: string) => void;
  setSelectedPart: (value: string) => void;
  setSelectedPercent: (value: number) => void;
}) {
  const groups = useMemo(() => {
    const items = data?.groups?.length ? data.groups : [];
    const groupSet = new Set([...PRODUCTION_CAPACITY_GROUP_OPTIONS, ...items]);
    groupSet.delete("ทั้งหมด");
    groupSet.delete("OTHER");
    return Array.from(groupSet).sort((a, b) => PRODUCTION_CAPACITY_GROUP_OPTIONS.indexOf(a) - PRODUCTION_CAPACITY_GROUP_OPTIONS.indexOf(b));
  }, [data]);

  const groupValue = selectedGroup && groups.includes(selectedGroup) ? selectedGroup : "";
  const machines = useMemo(() => {
    const source = data?.machines ?? [];
    return source
      .filter((machine) => !groupValue || machine.group === groupValue)
      .sort((a, b) => a.machineName.localeCompare(b.machineName));
  }, [data, groupValue]);

  const machineValue = selectedMachine && machines.some((machine) => machine.machineName === selectedMachine) ? selectedMachine : "";
  const machineRecords = useMemo(() => {
    return machines.filter((machine) => !machineValue || machine.machineName === machineValue).flatMap((machine) => machine.records);
  }, [machineValue, machines]);

  const partOptions = useMemo(() => {
    const optionMap = new Map<string, { label: string; value: string }>();
    machineRecords.forEach((record) => {
      const partNo = String(record.partNo || "").trim();
      if (!partNo) return;
      if (!optionMap.has(partNo)) {
        optionMap.set(partNo, { label: partNo, value: partNo });
      }
    });
    return Array.from(optionMap.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [machineRecords]);

  const partValue = selectedPart && partOptions.some((option) => option.value === selectedPart) ? selectedPart : "";
  const selectedPartDetails = useMemo(() => {
    if (!partValue) return null;
    const matched = machineRecords.filter((record) => String(record.partNo || "").trim() === partValue);
    const productNames = Array.from(
      new Set(matched.map((record) => String(record.productName || "").trim()).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));
    const steps = Array.from(new Set(matched.map((record) => String(record.step || "-").trim() || "-"))).sort((a, b) =>
      a.localeCompare(b),
    );
    return { count: matched.length, productNames, steps };
  }, [machineRecords, partValue]);
  const normalizedSearch = search.trim().toLowerCase();
  const records = useMemo(() => {
    return machineRecords
      .filter((record) => {
        if (!partValue) return true;
        return String(record.partNo || "").trim() === partValue;
      })
      .filter((record) => {
        if (!normalizedSearch) return true;
        return [record.machineName, record.productName, record.partNo, record.step, record.machineNo, record.machineType]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);
      })
      .sort((a, b) => a.machineName.localeCompare(b.machineName) || a.productName.localeCompare(b.productName) || a.partNo.localeCompare(b.partNo));
  }, [machineRecords, normalizedSearch, partValue]);

  const summary = useMemo(() => {
    const totalTarget8h = records.reduce((sum, record) => sum + capacityTarget8h(record, selectedPercent), 0);
    const kpiValues = records.map((record) => capacityKpiPerMinute(record, selectedPercent)).filter((value) => value > 0);
    const avgKpi = kpiValues.length > 0 ? kpiValues.reduce((sum, value) => sum + value, 0) / kpiValues.length : 0;
    const partCount = new Set(records.map((record) => `${record.partNo}|${record.step}`)).size;
    return { avgKpi, partCount, totalTarget8h };
  }, [records, selectedPercent]);

  return (
    <section className="capacity-layout">
      <div className="analysis-panel production-capacity-hero">
        <div>
          <p className="eyebrow">Production capacity</p>
          <h2>ดูกำลังผลิตตามเครื่องจักร / Machine Production Capacity</h2>
          <p>อ้างอิงจาก Google Sheet กำลังผลิต แยกตาม sheet ของแต่ละเครื่อง</p>
        </div>
        <button className="ghost-button" disabled={loading} onClick={onRefresh} type="button">
          <RefreshCw size={17} /> {loading ? "กำลังโหลด" : "อัปเดตข้อมูล"}
        </button>
      </div>

      {error && (
        <div className="inline-alert danger">
          <AlertTriangle size={17} />
          <span>{error}</span>
        </div>
      )}

      <div className="filters-bar production-capacity-toolbar">
        <label>
          กลุ่มเครื่อง / Machine Group
          <select value={groupValue} onChange={(event) => setSelectedGroup(event.target.value)}>
            <option value="">ทั้งหมด / All</option>
            {groups.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>
        </label>
        <label>
          
          เครื่อง / Machine
          <select value={machineValue} onChange={(event) => setSelectedMachine(event.target.value)}>
            <option value="">ทั้งหมด</option>
            {machines.map((machine) => (
              <option key={machine.machineName} value={machine.machineName}>
                {machine.machineName}
              </option>
            ))}
          </select>
        </label>
        <label>
          ชิ้นงาน / Part No. / Part No.
          <select value={partValue} onChange={(event) => setSelectedPart(event.target.value)}>
            <option value="">ทั้งหมด</option>
            {partOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {selectedPartDetails && (
          <div className="capacity-part-details">
            <span>Part No. ที่เลือก</span>
            <strong>{selectedPartDetails.productNames.join(", ") || "-"}</strong>
            <small>
              รหัสชิ้นงาน / Part No. {partValue} · Step {selectedPartDetails.steps.join(", ") || "-"} · {formatNumber(selectedPartDetails.count)}  รายการ / Items
            </small>
          </div>
        )}
        <label className="capacity-percent-field">
          
          ตัวชี้วัด / KPI %
          <input
            max={MAX_CAPACITY_PERCENT}
            min={MIN_CAPACITY_PERCENT}
            onBlur={(event) => setSelectedPercent(clampCapacityPercent(Number(event.target.value)))}
            onChange={(event) => setSelectedPercent(clampCapacityPercent(Number(event.target.value)))}
            step={1}
            type="number"
            value={selectedPercent}
          />
        </label>
        <label className="capacity-search-field">
          ค้นหา / Search
          <div className="input-with-icon">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="ค้นหา Part No. / ชื่อชิ้นงาน / Step"
              type="search"
            />
          </div>
        </label>
      </div>

      <div className="daily-performance-summary production-capacity-summary">
        <div>
          <span>แหล่งข้อมูล / Data Source</span>
          <strong>{data?.sourceName || "-"}</strong>
        </div>
        <div>
          <span>เครื่อง / Records</span>
          <strong>
            {formatNumber(machines.length)} / {formatNumber(records.length)}
          </strong>
        </div>
        <div>
          <span>ชิ้นงานและขั้นตอน / Part + Step</span>
          <strong>{formatNumber(summary.partCount)}</strong>
        </div>
        <div>
          <span>ตัวชี้วัด / KPI {selectedPercent}% เฉลี่ย</span>
          <strong>{formatRate(summary.avgKpi)}</strong>
        </div>
        <div>
          <span>Target 8H รวม</span>
          <strong>{formatNumber(summary.totalTarget8h)}</strong>
        </div>
      </div>

      <div className="production-capacity-machine-grid">
        {machines.length === 0 ? (
          <div className="empty-state">ไม่พบข้อมูลกำลังผลิตของกลุ่มที่เลือก</div>
        ) : (
          machines.map((machine) => {
            const machineKpis = machine.records.map((record) => capacityKpiPerMinute(record, selectedPercent)).filter((value) => value > 0);
            const machineAvgKpi = machineKpis.length ? machineKpis.reduce((sum, value) => sum + value, 0) / machineKpis.length : 0;
            const machineTarget8h = machine.records.reduce((sum, record) => sum + capacityTarget8h(record, selectedPercent), 0);
            return (
              <button
                className={`production-capacity-card ${machine.machineName === machineValue ? "active" : ""}`}
                key={machine.sheetName}
                onClick={() => {
                  setSelectedMachine(machine.machineName === machineValue ? "" : machine.machineName);
                  setSelectedPart("");
                }}
                type="button"
              >
                <span>{machine.group}</span>
                <strong>{machine.machineName}</strong>
                <small>{machine.sheetName}</small>
                <b>{formatNumber(machine.rowCount)}  รายการ / Items</b>
                <em>ตัวชี้วัด / KPI {selectedPercent}% {formatRate(machineAvgKpi)} · Target 8H {formatNumber(machineTarget8h)}</em>
              </button>
            );
          })
        )}
      </div>

      <div className="analysis-panel production-capacity-table-panel">
        <div className="report-table-heading compact-heading">
          <div>
            <h2>รายการกำลังผลิต / Capacity Records</h2>
            <p>{data?.fetchedAt ? `อัปเดตล่าสุด ${formatSharedStatusTime(data.fetchedAt)}` : "ยังไม่มีข้อมูล"}</p>
          </div>
          <span>{formatNumber(records.length)}  รายการ / Items</span>
        </div>
        <div className="data-table-wrap production-capacity-table">
          <table>
            <thead>
              <tr>
                <th>เครื่อง / Machine</th>
                <th>รุ่น / Part No.</th>
                <th>ขั้นตอน / Step</th>
                <th>ตัวชี้วัด / KPI {selectedPercent}%/นาที</th>
                <th>เป้าหมาย 8 ชม. / Target 8H</th>
                <th>เป้าหมาย 10.5 ชม. / Target 10.5H</th>
                <th>เป้าหมาย 12.5 ชม. / Target 12.5H</th>
                <th>เครื่องจักร / M/C</th>
              </tr>
            </thead>
            <tbody>
              {records.length === 0 ? (
                <tr>
                  <td className="empty-cell" colSpan={8}>
                    ไม่มีข้อมูลตามตัวกรองนี้
                  </td>
                </tr>
              ) : (
                records.map((record) => (
                  <tr key={`${record.sheetName}-${record.rowNumber}-${record.partNo}-${record.step}`}>
                    <td>
                      <strong>{record.machineName}</strong>
                      <small>{record.group}</small>
                    </td>
                    <td>
                      <strong>{record.productName || "-"}</strong>
                      <small>{record.partNo || "-"}</small>
                    </td>
                    <td>{record.step || "-"}</td>
                    <td>{formatRate(capacityKpiPerMinute(record, selectedPercent))}</td>
                    <td>{formatNumber(capacityTarget8h(record, selectedPercent))}</td>
                    <td>{formatNumber(capacityTarget10_5h(record, selectedPercent))}</td>
                    <td>{formatNumber(capacityTarget12_5h(record, selectedPercent))}</td>
                    <td>
                      <strong>{record.machineNo || "-"}</strong>
                      <small>{record.machineType || ""}</small>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function MachineRanking({ logs, machines }: { logs: ProductionLog[]; machines: Machine[] }) {
  const summaries = logs.reduce(
    (map, log) => {
      const current =
        map.get(log.machineId) ??
        {
          downtime: 0,
          good: 0,
          ng: 0,
          normalMinutes: 0,
          test: 0,
          count: 0,
        };
      current.good += Number(log.goodQty || 0);
      current.ng += Number(log.ngQty || 0);
      current.test += Number(log.testQty || 0);
      current.normalMinutes += Number(log.normalMinutes || 0);
      current.downtime += totalDowntime(log);
      current.count += 1;
      map.set(log.machineId, current);
      return map;
    },
    new Map<
      string,
      {
        count: number;
        downtime: number;
        good: number;
        ng: number;
        normalMinutes: number;
        test: number;
      }
    >(),
  );
  const rows = [...summaries.entries()]
    .map(([machineId, row]) => {
      const machine = machines.find((item) => item.id === machineId) ?? { id: machineId, name: machineId };
      const qualityValue = row.good + row.ng === 0 ? 0 : row.good / (row.good + row.ng);
      return { machine, quality: qualityValue, ...row };
    })
    .sort((a, b) => b.good - a.good)
    .slice(0, 10);

  return (
    <div className="analysis-panel">
      <h2>อันดับเครื่องจักร / Machine ranking</h2>
      <div className="ranking-list">
        {rows.map((row, index) => (
          <div className="ranking-row" key={row.machine.id}>
            <span>{index + 1}</span>
            <strong>{row.machine.name}</strong>
            <b>{formatNumber(row.good)}</b>
            <em>{formatPercent(row.quality)}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

function Trend({ logs }: { logs: ProductionLog[] }) {
  const points = [
    ...logs
      .reduce((map, log) => {
        map.set(log.date, (map.get(log.date) ?? 0) + Number(log.goodQty || 0));
        return map;
      }, new Map<string, number>())
      .entries(),
  ]
    .map(([date, good]) => ({ date, good }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-18);
  const max = Math.max(...points.map((point) => point.good), 1);
  const width = 900;
  const height = 220;
  const path = points
    .map((point, index) => {
      const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
      const y = height - (point.good / max) * (height - 28) - 14;
      return `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="analysis-panel trend-panel">
      <h2>แนวโน้มงานดี / Good quantity trend</h2>
      <svg viewBox={`0 0 ${width} ${height}`} role="img">
        <path d={path} fill="none" stroke="#2563eb" strokeLinecap="round" strokeWidth="4" />
        {points.map((point, index) => {
          const x = points.length === 1 ? width / 2 : (index / (points.length - 1)) * width;
          const y = height - (point.good / max) * (height - 28) - 14;
          return <circle cx={x} cy={y} fill="#16a34a" key={point.date} r="5" />;
        })}
      </svg>
      <div className="trend-labels">
        {points.map((point) => (
          <span key={point.date}>{point.date.slice(5)}</span>
        ))}
      </div>
    </div>
  );
}

function LogsTable({ logs, onEdit }: { logs: ProductionLog[]; onEdit: (log: ProductionLog) => void }) {
  return (
    <div className="data-table-wrap">
      <table>
        <thead>
          <tr>
            <th>การจัดการ / Action</th>
            <th>วันที่บันทึก / Entry Date</th>
            <th>เวลาบันทึก / Entry Time</th>
            <th>วันที่ผลิต / Production Date</th>
            <th>กะ / Shift</th>
            <th>เวลากะ / Shift Time</th>
            <th>เครื่องจักร / Machine</th>
            <th>ชิ้นงาน / Product</th>
            <th>รหัสชิ้นงาน / Part No.</th>
            <th>ขั้นตอน / Step</th>
            <th>ความเร็ว / Speed</th>
            <th>งานดี / Good</th>
            <th>งานเสีย / NG</th>
            <th>เวลาหยุด / Downtime</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <tr key={log.id}>
              <td>
                <button className="icon-action-button" onClick={() => onEdit(log)} title="แก้ไขรายการนี้" type="button">
                  <Pencil size={16} />
                </button>
              </td>
              <td>{getRecordDate(log)}</td>
              <td>{getRecordTime(log)}</td>
              <td>{log.date}</td>
              <td>{shiftLabel(log.shift)}</td>
              <td>{shiftWindowLabel(log.date, log.shift)}</td>
              <td>{log.machineName}</td>
              <td>{log.productName}</td>
              <td>{log.partNo}</td>
              <td>{log.step}</td>
              <td>{formatRate(log.machineSpeed ?? 0)}</td>
              <td>{formatNumber(log.goodQty)}</td>
              <td>{formatNumber(log.ngQty)}</td>
              <td>{formatNumber(totalDowntime(log))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MasterTable({ products }: { products: ProductMaster[] }) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return products.slice(0, 200);
    return products
      .filter((product) =>
        `${product.machineName} ${product.productName} ${product.partNo} ${product.step}`.toLowerCase().includes(search),
      )
      .slice(0, 200);
  }, [query]);

  return (
    <>
      <div className="table-toolbar">
        <div className="input-with-icon search-box">
          <Search size={16} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหา master data" type="search" />
        </div>
      </div>
      <div className="data-table-wrap">
        <table>
          <thead>
            <tr>
              <th>เครื่องจักร / Machine</th>
              <th>ชิ้นงาน / Product</th>
              <th>รหัสชิ้นงาน / Part No.</th>
              <th>ขั้นตอน / Step</th>
              <th>ตัวอย่างงานดี / Sample Good</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((product) => (
              <tr key={product.id}>
                <td>{product.machineName}</td>
                <td>{product.productName}</td>
                <td>{product.partNo}</td>
                <td>{product.step}</td>
                <td>{formatNumber(product.sampleGoodQty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default App;

