/*
  Generic Scheduler Demo - Refactored scheduling core
  ------------------------------------------------
  This file rewrites the scheduling engine into the same phase order the user
  described when they do the schedule manually:

  1) 夜班 + 夜休 + 夜班补休
  2) 白班 + 白班微 + (可选)白班补休钩子
  3) 副班 + 副班待补休账本
  4) 工作日上午岗位
  5) 工作日下午岗位
  6) 冲突与细节收尾

  The goal is not to freeze every rule forever, but to make the engine readable,
  editable, and easy to extend when more rules are added.
*/

function showBootError(message) {
  try {
    const id = 'bootErrorBanner';
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText = 'margin:16px auto;max-width:1500px;padding:12px 14px;border:1px solid #ef4444;border-radius:14px;background:#fef2f2;color:#991b1b;font:14px/1.5 sans-serif;white-space:pre-wrap;';
      const mount = document.body || document.documentElement;
      mount.insertBefore(el, mount.firstChild);
    }
    el.textContent = `页面脚本报错：\n${message}`;
  } catch {}
}

window.addEventListener('error', (event) => {
  const detail = `${event.message || '未知错误'}\n${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`;
  showBootError(detail);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason?.stack || event.reason?.message || String(event.reason || 'Promise rejected');
  showBootError(reason);
});

const STAFF = [
  { id: "staff01", name: "成员01", short: "01", skills: ["微生物", "体液"], canNight: true },
  { id: "staff02", name: "成员02", short: "02", skills: ["血液", "前处理"], canNight: true },
  { id: "staff03", name: "成员03", short: "03", skills: ["微生物", "生化", "体液", "前处理"], canNight: true },
  { id: "staff04", name: "成员04", short: "04", skills: ["微生物"], canNight: true },
  { id: "staff05", name: "成员05", short: "05", skills: ["分子"], canNight: true },
  { id: "staff06", name: "成员06", short: "06", skills: ["免疫"], canNight: true },
  { id: "staff07", name: "成员07", short: "07", skills: ["微生物", "体液", "免疫", "生化", "血液", "前处理"], canNight: true },
  { id: "staff08", name: "成员08", short: "08", skills: ["分子", "体液", "免疫", "生化", "血液", "前处理"], canNight: true },
  { id: "staff09", name: "成员09", short: "09", skills: ["分子", "体液", "免疫", "生化", "血液", "前处理"], canNight: true },
  { id: "staff10", name: "成员10", short: "10", skills: ["生化"], canNight: true },
  { id: "staff11", name: "成员11", short: "11", skills: ["血液", "体液", "前处理", "生化", "免疫"], canNight: true },
  { id: "staff12", name: "成员12", short: "12", skills: ["免疫", "体液", "前处理", "血液", "生化"], canNight: true },
  { id: "staff13", name: "成员13", short: "13", skills: ["体液", "前处理", "血液", "生化", "免疫"], canNight: true },
  { id: "staff14", name: "成员14", short: "14", skills: ["分子", "体液", "血液", "前处理"], canNight: true },
  { id: "staff15", name: "成员15", short: "15", skills: ["微生物", "血液", "体液", "前处理", "生化"], canNight: true },
  { id: "staff16", name: "成员16", short: "16", skills: ["分子", "血液", "体液", "前处理"], canNight: true },
  { id: "staff17", name: "成员17", short: "17", skills: ["免疫", "体液", "血液", "前处理"], canNight: true },
];

const STAFF_BY_ID = Object.fromEntries(STAFF.map((p) => [p.id, p]));

const NIGHT_ORDER = [
  "staff03", "staff16", "staff09", "staff15", "staff02", "staff04", "staff12", "staff14",
  "staff07", "staff05", "staff06", "staff13", "staff08", "staff11", "staff10", "staff17",
];

const WHITE_ORDER = [
  "staff08", "staff03", "staff07", "staff09", "staff14", "staff15", "staff02", "staff04", "staff01",
  "staff05", "staff10", "staff17", "staff06", "staff11", "staff12", "staff13", "staff16",
];

const ASSIST_ORDER = [
  "staff01", "staff02", "staff07", "staff09", "staff14", "staff04", "staff03", "staff15", "staff08",
  "staff05", "staff10", "staff17", "staff06", "staff11", "staff12", "staff13", "staff16",
];

const MIDDLE_ORDER = [
  "staff02", "staff15", "staff03", "staff04", "staff07", "staff14", "staff09", "staff08", "staff01",
  "staff05", "staff10", "staff17", "staff06", "staff11", "staff12", "staff13", "staff16",
];

const WHITE_MICRO_POOL = ["staff01", "staff03", "staff04", "staff07", "staff15"];
const FESTIVAL_MOLECULAR_ORDER = ["staff05", "staff16", "staff09", "staff08", "staff14"];

const MOLECULAR_MONTH_ROTATION = {
  "2026-03": "staff14",
  "2026-04": "staff14",
  "2026-05": "staff16",
  "2026-06": "staff16",
  "2026-07": "staff09",
  "2026-08": "staff09",
  "2026-09": "staff08",
  "2026-10": "staff08",
};

// The user asked to use the official 2026 State Council holiday arrangement.
const STATUTORY_HOLIDAYS_2026 = new Set([
  "2026-01-01", "2026-01-02", "2026-01-03",
  "2026-02-15", "2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19",
  "2026-02-20", "2026-02-21", "2026-02-22", "2026-02-23",
  "2026-04-04", "2026-04-05", "2026-04-06",
  "2026-05-01", "2026-05-02", "2026-05-03", "2026-05-04", "2026-05-05",
  "2026-06-19", "2026-06-20", "2026-06-21",
  "2026-09-25", "2026-09-26", "2026-09-27",
  "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06", "2026-10-07",
]);

const ADJUSTED_WORKDAYS_2026 = new Set([
  "2026-01-04",
  "2026-02-14", "2026-02-28",
  "2026-05-09",
  "2026-09-20", "2026-10-10",
]);

// Edit these windows when the new round of rotation is known.
const ROTATION_WINDOWS = [
  { start: "2026-04-13", end: "2026-05-10", out: "staff13" },
  { start: "2026-05-11", end: "2026-12-31", out: "staff12" },
];

const DEFAULT_CONFIG = {
  maxOffEquivalentPerDay: 6,
  enableWhiteCompOffAutoPlacement: true,
  whiteCompOffStrategy: 'nearest_workday',
  whiteEquivalentTypes: ['white', 'white_micro', 'festival_molecular'],
  enableFestivalMolecularSlot: true,
  strictWhiteTargetEnforcement: true,
  maxConsecutiveWhiteDays: 2,
};

const WORKFLOW_STEPS = [
  { id: 'night', title: '1. 夜班夜休补休' },
  { id: 'white', title: '2. 白班及补休' },
  { id: 'assist', title: '3. 副班' },
  { id: 'morning', title: '4. 上午岗位' },
  { id: 'middle', title: '5. 中班' },
  { id: 'afternoon', title: '6. 下午岗位' },
  { id: 'finalize', title: '7. 微调检查' },
];

function fmtDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMonthDates(month) {
  const [year, monthNum] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNum, 0).getDate();
  return Array.from({ length: lastDay }, (_, i) => new Date(year, monthNum - 1, i + 1));
}

function getWeekKey(date) {
  const offset = (date.getDay() + 6) % 7; // Monday-based week
  const monday = new Date(date);
  monday.setDate(date.getDate() - offset);
  return fmtDate(monday);
}

function isWeekend(date) {
  return date.getDay() === 0 || date.getDay() === 6;
}

function isStatutoryHoliday(dateKey) {
  return STATUTORY_HOLIDAYS_2026.has(dateKey);
}

function isWorkday(date) {
  const key = fmtDate(date);
  if (ADJUSTED_WORKDAYS_2026.has(key)) return true;
  if (STATUTORY_HOLIDAYS_2026.has(key)) return false;
  return !isWeekend(date);
}

// In this project, "festival day" means weekend or statutory holiday, except adjusted workdays.
function isFestivalDay(date) {
  const key = fmtDate(date);
  if (ADJUSTED_WORKDAYS_2026.has(key)) return false;
  return isStatutoryHoliday(key) || isWeekend(date);
}

function isPreFestivalWorkday(date, dates) {
  const index = dates.findIndex((d) => fmtDate(d) === fmtDate(date));
  if (index < 0 || !isWorkday(date)) return false;
  const next = dates[index + 1];
  return !!next && isFestivalDay(next);
}

function isFirstFestivalDay(date, dates) {
  const index = dates.findIndex((d) => fmtDate(d) === fmtDate(date));
  if (index < 0 || !isFestivalDay(date)) return false;
  if (index === 0) return true;
  return !isFestivalDay(dates[index - 1]);
}

function getRotationStatus(personId, dateKey) {
  return ROTATION_WINDOWS.some((w) => w.out === personId && dateKey >= w.start && dateKey <= w.end);
}

function isRotationWorkday(personId, dateOrKey) {
  const date = typeof dateOrKey === 'string' ? new Date(`${dateOrKey}T12:00:00`) : dateOrKey;
  if (!date || Number.isNaN(date.getTime())) return false;
  const dateKey = typeof dateOrKey === 'string' ? dateOrKey : fmtDate(date);
  return getRotationStatus(personId, dateKey) && isWorkday(date);
}

function canDo(personId, skill) {
  return STAFF_BY_ID[personId]?.skills.includes(skill) || false;
}

function normalizeWhiteEquivalentTypes(rawTypes) {
  const allowed = ['white', 'white_micro', 'festival_molecular'];
  const list = Array.isArray(rawTypes) ? rawTypes : DEFAULT_CONFIG.whiteEquivalentTypes;
  const result = list.filter((item, index) => allowed.includes(item) && list.indexOf(item) === index);
  return result.length ? result : ['white', 'white_micro', 'festival_molecular'];
}

function normalizeSpecialRules(rawRules = {}) {
  const normalizeForbiddenSkills = (raw) => String(raw || '')
    .split(/[，,、\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    allowWhite: rawRules?.allowWhite !== false,
    allowAssist: rawRules?.allowAssist !== false,
    allowMiddle: rawRules?.allowMiddle !== false,
    onlyWorkday: !!rawRules?.onlyWorkday,
    onlyFestival: !!rawRules?.onlyFestival,
    forbiddenSkills: normalizeForbiddenSkills((rawRules?.forbiddenSkills || []).join ? (rawRules?.forbiddenSkills || []).join(' ') : rawRules?.forbiddenSkills),
    maxNight: Math.max(0, Number(rawRules?.maxNight ?? 0)),
    maxWhite: Math.max(0, Number(rawRules?.maxWhite ?? 0)),
    maxAssist: Math.max(0, Number(rawRules?.maxAssist ?? 0)),
    maxMiddle: Math.max(0, Number(rawRules?.maxMiddle ?? 0)),
  };
}

function isDefaultSpecialRules(rules) {
  const normalized = normalizeSpecialRules(rules);
  return normalized.allowWhite
    && normalized.allowAssist
    && normalized.allowMiddle
    && !normalized.onlyWorkday
    && !normalized.onlyFestival
    && !normalized.forbiddenSkills.length
    && !normalized.maxNight
    && !normalized.maxWhite
    && !normalized.maxAssist
    && !normalized.maxMiddle;
}

function formatSpecialRuleSummary(rules) {
  const normalized = normalizeSpecialRules(rules);
  const summary = [];
  if (!normalized.allowWhite) summary.push('禁白班');
  if (!normalized.allowAssist) summary.push('禁副班');
  if (!normalized.allowMiddle) summary.push('禁中班');
  if (normalized.onlyWorkday) summary.push('仅工作日');
  if (normalized.onlyFestival) summary.push('仅节假日');
  if (normalized.forbiddenSkills.length) summary.push(`禁排:${normalized.forbiddenSkills.join('/')}`);
  if (normalized.maxNight) summary.push(`夜≤${normalized.maxNight}`);
  if (normalized.maxWhite) summary.push(`白≤${normalized.maxWhite}`);
  if (normalized.maxAssist) summary.push(`副≤${normalized.maxAssist}`);
  if (normalized.maxMiddle) summary.push(`中≤${normalized.maxMiddle}`);
  return summary.length ? summary.join('｜') : '默认';
}

function getSpecialRules(personId) {
  return normalizeSpecialRules(STAFF_BY_ID[personId]?.specialRules || {});
}

function isShiftAllowed(personId, kind) {
  const rules = getSpecialRules(personId);
  if (kind === 'night') return STAFF_BY_ID[personId]?.canNight !== false;
  if (kind === 'white') return rules.allowWhite !== false;
  if (kind === 'assist') return rules.allowAssist !== false;
  if (kind === 'middle') return rules.allowMiddle !== false;
  return true;
}

function isDateAllowed(personId, dateOrKey) {
  const rules = getSpecialRules(personId);
  const date = typeof dateOrKey === 'string' ? new Date(`${dateOrKey}T12:00:00`) : dateOrKey;
  if (!date || Number.isNaN(date.getTime())) return true;
  if (rules.onlyWorkday && !isWorkday(date)) return false;
  if (rules.onlyFestival && !isFestivalDay(date)) return false;
  return true;
}

function canAssignSkill(personId, skill) {
  const rules = getSpecialRules(personId);
  if (rules.forbiddenSkills.includes(skill)) return false;
  return canDo(personId, skill);
}

function withinShiftLimit(personId, kind, counts) {
  const rules = getSpecialRules(personId);
  const safeCounts = counts && typeof counts === 'object' ? counts : {};
  const current = Number(safeCounts?.[personId] || 0);
  if (kind === 'night') return !rules.maxNight || current < rules.maxNight;
  if (kind === 'white') return !rules.maxWhite || current < rules.maxWhite;
  if (kind === 'assist') return !rules.maxAssist || current < rules.maxAssist;
  if (kind === 'middle') return !rules.maxMiddle || current < rules.maxMiddle;
  return true;
}

function getRestLabel(sourceDateKey) {
  const [, m, d] = sourceDateKey.split("-");
  return `${Number(m)}.${Number(d)}休`;
}

function computeExpectedCounts(order, totalSlots) {
  const counts = Object.fromEntries(STAFF.map((p) => [p.id, 0]));
  if (!Array.isArray(order) || !order.length) return counts;
  for (let i = 0; i < totalSlots; i += 1) {
    const id = order[i % order.length];
    if (counts[id] != null) counts[id] += 1;
  }
  return counts;
}

function ctxFestivalSlotCount(dates, perDay) {
  return (dates || []).filter((date) => isFestivalDay(date)).length * perDay;
}

function normalizeOrder(order, validIds, fallback) {
  const seen = new Set();
  const result = [];
  const source = Array.isArray(order) ? order : fallback;
  source.forEach((id) => {
    if (validIds.includes(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  });
  validIds.forEach((id) => {
    if (!seen.has(id)) result.push(id);
  });
  return result;
}

function rotateToStart(order, startId) {
  if (!Array.isArray(order) || !order.length) return [];
  const index = order.indexOf(startId);
  if (index < 0) return [...order];
  return [...order.slice(index), ...order.slice(0, index)];
}

const deepClone = (obj) => JSON.parse(JSON.stringify(obj));
const DEFAULT_SNAPSHOT = {
  staff: deepClone(STAFF),
  nightOrder: deepClone(NIGHT_ORDER),
  whiteOrder: deepClone(WHITE_ORDER),
  assistOrder: deepClone(ASSIST_ORDER),
  middleOrder: deepClone(MIDDLE_ORDER),
  whiteMicroPool: deepClone(WHITE_MICRO_POOL),
  festivalMolecularOrder: deepClone(FESTIVAL_MOLECULAR_ORDER),
  molecularMonthRotation: deepClone(MOLECULAR_MONTH_ROTATION),
  rotationWindows: deepClone(ROTATION_WINDOWS),
  holidays: Array.from(STATUTORY_HOLIDAYS_2026),
  adjustedWorkdays: Array.from(ADJUSTED_WORKDAYS_2026),
  config: deepClone(DEFAULT_CONFIG),
};


function createEmptyMeta(month) {
  const dates = getMonthDates(month);
  return Object.fromEntries(
    dates.map((date) => [fmtDate(date), {
      night: "",
      white: [],
      whiteMicro: "",
      assist: [],
      middle: [],
      alerts: [],
      pendingAssistCompOff: [],
      pendingWhiteCompOff: [],
      debug: [],
    }])
  );
}

function createEmptySchedule(month) {
  const dates = getMonthDates(month);
  const byPerson = {};
  for (const person of STAFF) {
    byPerson[person.id] = {};
    for (const date of dates) {
      byPerson[person.id][fmtDate(date)] = { am: "", pm: "", note: "", lockAm: false, lockPm: false };
    }
  }
  return { month, byPerson, meta: createEmptyMeta(month) };
}

function normalizeScheduleShape(schedule, month) {
  const normalized = createEmptySchedule(month);
  if (!schedule || typeof schedule !== 'object') return normalized;
  for (const person of STAFF) {
    for (const date of getMonthDates(month)) {
      const key = fmtDate(date);
      const src = schedule.byPerson?.[person.id]?.[key];
      if (!src) continue;
      normalized.byPerson[person.id][key].am = src.am || "";
      normalized.byPerson[person.id][key].pm = src.pm || "";
      normalized.byPerson[person.id][key].note = src.note || "";
      normalized.byPerson[person.id][key].lockAm = !!(src.lockAm ?? src.amLocked ?? src.locks?.am);
      normalized.byPerson[person.id][key].lockPm = !!(src.lockPm ?? src.pmLocked ?? src.locks?.pm);
    }
  }
  return normalized;
}

function cloneSchedule(schedule) {
  return JSON.parse(JSON.stringify(schedule));
}

function extractLockedSeed(schedule) {
  const normalized = normalizeScheduleShape(schedule, schedule?.month || '2026-05');
  const seed = createEmptySchedule(normalized.month);
  for (const person of STAFF) {
    for (const key of Object.keys(normalized.byPerson[person.id])) {
      const src = normalized.byPerson[person.id][key];
      const dst = seed.byPerson[person.id][key];
      if (src.lockAm) {
        dst.lockAm = true;
        dst.am = src.am || "";
      }
      if (src.lockPm) {
        dst.lockPm = true;
        dst.pm = src.pm || "";
      }
      dst.note = src.note || "";
    }
  }
  return seed;
}

function getRow(schedule, personId, dateKey) {
  return schedule.byPerson[personId]?.[dateKey] || null;
}

function getLockKey(part) {
  return part === 'am' ? 'lockAm' : 'lockPm';
}

function isLockedPart(row, part) {
  if (!row) return false;
  return !!row[getLockKey(part)];
}

function setLock(schedule, personId, dateKey, part, locked) {
  const row = getRow(schedule, personId, dateKey);
  if (!row) return;
  row[getLockKey(part)] = !!locked;
}

function setCell(schedule, personId, dateKey, part, value, options = {}) {
  const row = getRow(schedule, personId, dateKey);
  if (!row) return false;
  if (!options.force && isLockedPart(row, part)) return false;
  row[part] = value;
  return true;
}

function isBlank(value) {
  return value === "" || value == null;
}

function hasRestText(value) {
  return typeof value === "string" && value.includes("休");
}

function isOffEquivalentCell(value) {
  return value === "夜班" || value === "夜休" || hasRestText(value);
}

function isOffEquivalentRow(row) {
  return isOffEquivalentCell(row.am) || isOffEquivalentCell(row.pm);
}

function countOffEquivalentPeople(schedule, dateKey) {
  return STAFF.reduce((acc, p) => acc + (isOffEquivalentRow(getRow(schedule, p.id, dateKey)) ? 1 : 0), 0);
}

function isMorningAssignableRow(row) {
  if (!row) return false;
  if (row.lockAm) return false;
  return isBlank(row.am);
}

function isAfternoonAssignableRow(row) {
  if (!row) return false;
  if (row.lockPm) return false;
  if (!isBlank(row.pm)) return false;
  if (isBlank(row.am)) return false;
  if (["夜班", "夜休", "轮转"].includes(row.am)) return false;
  if (hasRestText(row.am)) return false;
  return true;
}

function isWholeDayFree(row) {
  if (!row) return false;
  return isBlank(row.am) && isBlank(row.pm) && !row.lockAm && !row.lockPm;
}

function canTakeWholeDayUnlockedAssignment(row) {
  if (!row) return false;
  if (row.lockAm || row.lockPm) return row.am === '夜班' && row.pm === '夜班';
  return true;
}

function morningCandidates(schedule, dateKey, skill) {
  return STAFF
    .filter((p) => canAssignSkill(p.id, skill))
    .map((p) => p.id)
    .filter((id) => isDateAllowed(id, dateKey))
    .filter((id) => isMorningAssignableRow(getRow(schedule, id, dateKey)));
}

function afternoonCandidates(schedule, dateKey, skill) {
  return STAFF
    .filter((p) => canAssignSkill(p.id, skill))
    .map((p) => p.id)
    .filter((id) => isDateAllowed(id, dateKey))
    .filter((id) => isAfternoonAssignableRow(getRow(schedule, id, dateKey)));
}

function chooseFair(candidates, counts) {
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) => {
    const diff = (counts[a] || 0) - (counts[b] || 0);
    if (diff !== 0) return diff;
    return STAFF_BY_ID[a].name.localeCompare(STAFF_BY_ID[b].name, "zh-Hans-CN");
  })[0];
}

function getOrderDistance(order, startIndex, id) {
  if (!order.length) return 9999;
  const idx = order.indexOf(id);
  if (idx < 0) return 9999;
  return (idx - startIndex + order.length) % order.length;
}

function chooseDeficitCandidate(order, startIndex, eligibleIds, actualCounts, expectedCounts) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  return [...eligible].sort((a, b) => {
    const deficitA = (expectedCounts?.[a] || 0) - (actualCounts?.[a] || 0);
    const deficitB = (expectedCounts?.[b] || 0) - (actualCounts?.[b] || 0);
    if (deficitA !== deficitB) return deficitB - deficitA;
    const distA = getOrderDistance(order, startIndex, a);
    const distB = getOrderDistance(order, startIndex, b);
    if (distA !== distB) return distA - distB;
    const actualA = actualCounts?.[a] || 0;
    const actualB = actualCounts?.[b] || 0;
    if (actualA !== actualB) return actualA - actualB;
    return (STAFF_BY_ID[a]?.name || a).localeCompare(STAFF_BY_ID[b]?.name || b, "zh-Hans-CN");
  })[0];
}

function chooseUnderTargetFirst(order, startIndex, eligibleIds, actualCounts, expectedCounts) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  const underTarget = eligible.filter((id) => (actualCounts?.[id] || 0) < (expectedCounts?.[id] || 0));
  return chooseDeficitCandidate(order, startIndex, underTarget.length ? underTarget : eligible, actualCounts, expectedCounts);
}

function buildDynamicExpectedCounts(order, slotsByDate) {
  const counts = Object.fromEntries(STAFF.map((p) => [p.id, 0]));
  if (!order.length) {
    return { counts, endId: '', nextId: '', totalSlots: 0 };
  }
  let cursor = 0;
  let totalSlots = 0;
  let lastAssigned = '';
  for (const slotInfo of slotsByDate) {
    const eligibleSet = new Set(slotInfo.eligible || []);
    const fixed = slotInfo.fixed || [];
    fixed.forEach((id) => {
      if (!STAFF_BY_ID[id] || !eligibleSet.has(id)) return;
      counts[id] = (counts[id] || 0) + 1;
      totalSlots += 1;
      lastAssigned = id;
      eligibleSet.delete(id);
    });
    let remaining = Math.max(0, (slotInfo.slots || 0) - fixed.length);
    while (remaining > 0) {
      let chosen = null;
      for (let step = 0; step < order.length; step += 1) {
        const candidate = order[(cursor + step) % order.length];
        if (eligibleSet.has(candidate)) {
          chosen = candidate;
          cursor = (cursor + step + 1) % order.length;
          break;
        }
      }
      if (!chosen) break;
      eligibleSet.delete(chosen);
      counts[chosen] = (counts[chosen] || 0) + 1;
      totalSlots += 1;
      lastAssigned = chosen;
      remaining -= 1;
    }
  }
  const nextId = order.length ? order[cursor % order.length] : '';
  return { counts, endId: lastAssigned || order[0] || '', nextId, totalSlots };
}

function buildFestivalWhitePlan(schedule, ctx) {
  if (!window.SchedulerEngine?.planFestivalWhiteAssignments) return null;
  const festivalDays = ctx.dates
    .map((date, index) => ({ date, dateKey: fmtDate(date), index }))
    .filter(({ date }) => isFestivalDay(date));
  const dynamicWhiteMicroPool = (appState?.settings?.whiteMicroPool || WHITE_MICRO_POOL).filter((id) => STAFF_BY_ID[id]);
  const dynamicFestivalMolecularOrder = (appState?.settings?.festivalMolecularOrder || FESTIVAL_MOLECULAR_ORDER).filter((id) => STAFF_BY_ID[id]);
  const specialTargets = appState?.settings?.festivalSpecialTargets || {};
  const monthTeacher = MOLECULAR_MONTH_ROTATION[(festivalDays[0]?.dateKey || '').slice(0, 7)] || 'staff14';
  const buildDefaultSpecialTargetMap = (pool, total, field) => {
    const result = Object.fromEntries(STAFF.map((p) => [p.id, 0]));
    const orderedPool = (pool || []).filter((id) => STAFF_BY_ID[id]);
    if (!orderedPool.length || total <= 0) return result;
    for (let index = 0; index < total; index += 1) {
      const personId = orderedPool[index % orderedPool.length];
      result[personId] = (result[personId] || 0) + 1;
    }
    Object.entries(specialTargets).forEach(([id, target]) => {
      if (Number(target?.[field] || 0) > 0) result[id] = Number(target[field] || 0);
    });
    return result;
  };
  const hasCustomMolecularTargets = Object.values(specialTargets).some((target) => Number(target?.molecular || 0) > 0);
  const hasCustomWhiteMicroTargets = Object.values(specialTargets).some((target) => Number(target?.whiteMicro || 0) > 0);
  const molecularTargets = hasCustomMolecularTargets
    ? Object.fromEntries(STAFF.map((p) => [p.id, Number(specialTargets?.[p.id]?.molecular || 0)]))
    : buildDefaultSpecialTargetMap(Array.from(new Set(['staff05', monthTeacher, ...dynamicFestivalMolecularOrder])), festivalDays.length, 'molecular');
  const whiteMicroTargets = hasCustomWhiteMicroTargets
    ? Object.fromEntries(STAFF.map((p) => [p.id, Number(specialTargets?.[p.id]?.whiteMicro || 0)]))
    : buildDefaultSpecialTargetMap(Array.from(new Set(['staff04', ...dynamicWhiteMicroPool])), festivalDays.length, 'whiteMicro');
  const explainFestivalCandidate = (day, personId, kind) => {
    if (!personId || !STAFF_BY_ID[personId]) return '无此人';
    if (!isShiftAllowed(personId, 'white')) return '白班资格关闭';
    if (!isDateAllowed(personId, day.date)) return '日期规则限制';
    const row = getRow(schedule, personId, day.dateKey);
    if (!row) return '无排班行';
    if (kind === 'molecular') {
      if (!canAssignSkill(personId, '分子')) return '无分子资格';
      if (!isFestivalSpecialSeedCompatible(schedule, personId, day.dateKey, 'molecular')) return '已有内容或锁定占用';
      return '可选';
    }
    if (kind === 'whiteMicro') {
      if (!canAssignSkill(personId, '微生物')) return '无微生物资格';
      if (!isFestivalSpecialSeedCompatible(schedule, personId, day.dateKey, 'whiteMicro')) return '已有内容或锁定占用';
      return '可选';
    }
    return isMorningAssignableRow(row) ? '可选' : '上午已占用';
  };

  const plan = window.SchedulerEngine.planFestivalWhiteAssignments({
    festivalDays,
    whiteCounts: ctx.counts?.white || {},
    whiteTargets: ctx.expected?.white || {},
    molecularCounts: ctx.counts?.molecular || {},
    microCounts: ctx.counts?.micro || {},
    molecularTargets,
    whiteMicroTargets,
    getPreferredMolecularOrder: (day) => {
      return Array.from(new Set(['staff05', monthTeacher, ...dynamicFestivalMolecularOrder])).filter((id) => STAFF_BY_ID[id]);
    },
    getPreferredWhiteMicroOrder: () => Array.from(new Set(['staff04', ...dynamicWhiteMicroPool])).filter((id) => STAFF_BY_ID[id]),
    getPreferredWhiteOrder: () => WHITE_ORDER.filter((id) => STAFF_BY_ID[id]),
    canAssign: (day, personId, kind) => {
      if (!personId || !STAFF_BY_ID[personId]) return false;
      if (!isShiftAllowed(personId, 'white')) return false;
      if (!isDateAllowed(personId, day.date)) return false;
      const row = getRow(schedule, personId, day.dateKey);
      if (!row) return false;
      if (kind === 'molecular') {
        if (!canAssignSkill(personId, '分子')) return false;
        return isFestivalSpecialSeedCompatible(schedule, personId, day.dateKey, 'molecular');
      }
      if (kind === 'whiteMicro') {
        if (!canAssignSkill(personId, '微生物')) return false;
        return isFestivalSpecialSeedCompatible(schedule, personId, day.dateKey, 'whiteMicro');
      }
      return isMorningAssignableRow(row);
    },
  });
  if (plan?.plans) {
    festivalDays.forEach((day) => {
      const row = plan.plans[day.dateKey];
      if (!row) return;
      const molecularPreferred = Array.from(new Set([
        'staff05',
        MOLECULAR_MONTH_ROTATION[day.dateKey.slice(0, 7)] || 'staff14',
        ...dynamicFestivalMolecularOrder,
      ])).filter((id) => STAFF_BY_ID[id]);
      const whiteMicroPreferred = Array.from(new Set(['staff04', ...dynamicWhiteMicroPool])).filter((id) => STAFF_BY_ID[id]);
      row.debug = {
        molecular: molecularPreferred.map((id) => `${STAFF_BY_ID[id]?.name || id}:${explainFestivalCandidate(day, id, 'molecular')}`),
        whiteMicro: whiteMicroPreferred.map((id) => `${STAFF_BY_ID[id]?.name || id}:${explainFestivalCandidate(day, id, 'whiteMicro')}`),
      };
    });
  }
  return plan;
}

function isFestivalSpecialSeedCompatible(schedule, personId, dateKey, specialType) {
  const row = getRow(schedule, personId, dateKey);
  if (!row) return false;
  if (row.lockAm && !isBlank(row.am)) return false;
  if (specialType === 'molecular') {
    if (row.lockPm && !isBlank(row.pm)) return false;
    if (!isBlank(row.am) && row.am !== '分子') return false;
    if (!isBlank(row.pm) && row.pm !== '分子') return false;
    return true;
  }
  if (!isBlank(row.am) && row.am !== '白班微') return false;
  return true;
}

function buildFestivalSpecialReservations(schedule, ctx) {
  const plan = ctx.festivalWhitePlan || buildFestivalWhitePlan(schedule, {
    ...ctx,
    counts: {
      ...ctx.counts,
      white: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      molecular: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      micro: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
    },
  });
  if (!plan?.plans) return {};
  return Object.fromEntries(Object.entries(plan.plans).map(([dateKey, row]) => [dateKey, {
    molecular: row.molecular || '',
    whiteMicro: row.whiteMicro || '',
  }]));
}

function simulateMiddleExpectedPlan(schedule, ctx) {
  const slotsByDate = [];
  for (const date of ctx.dates) {
    if (!isWorkday(date) || isFestivalDay(date)) continue;
    const dateKey = fmtDate(date);
      const eligible = STAFF
        .map((p) => p.id)
        .filter((id) => {
          const row = getRow(schedule, id, dateKey);
          if (!isAfternoonAssignableRow(row)) return false;
          if (row.pm && !String(row.pm).includes('中班')) return false;
          if (!isShiftAllowed(id, 'middle')) return false;
          if (!withinShiftLimit(id, 'middle', ctx.counts?.middle)) return false;
          if (!isDateAllowed(id, date)) return false;
          return true;
        });
    const fixed = [];
    const lockedMiddle = eligible.filter((id) => {
      const pm = getRow(schedule, id, dateKey).pm;
      return String(pm || '').includes('中班');
    });
    lockedMiddle.forEach((id) => {
      if (!fixed.includes(id)) fixed.push(id);
    });
    slotsByDate.push({ dateKey, slots: 5, eligible, fixed });
  }
  return buildDynamicExpectedCounts(MIDDLE_ORDER, slotsByDate);
}

function increment(counts, personId, step = 1) {
  counts[personId] = (counts[personId] || 0) + step;
}

function decrement(counts, personId, step = 1) {
  counts[personId] = Math.max(0, (counts[personId] || 0) - step);
}

function adjustMorningTrackedCount(counts, skill, personId, delta) {
  if (!counts || !personId || !delta) return;
  if (skill === '微生物') {
    if (delta > 0) increment(counts.micro, personId, delta);
    else decrement(counts.micro, personId, Math.abs(delta));
  }
  if (skill === '体液') {
    if (delta > 0) increment(counts.fluid, personId, delta);
    else decrement(counts.fluid, personId, Math.abs(delta));
  }
  if (skill === '前处理') {
    if (delta > 0) increment(counts.pre, personId, delta);
    else decrement(counts.pre, personId, Math.abs(delta));
  }
  if (skill === '分子') {
    if (delta > 0) increment(counts.molecular, personId, delta);
    else decrement(counts.molecular, personId, Math.abs(delta));
  }
}

function chooseMorningBackfillCandidate(schedule, dateKey, skill, counts) {
  const candidates = morningCandidates(schedule, dateKey, skill);
  if (!candidates.length) return null;
  if (skill === '微生物') return chooseFair(candidates, counts.micro);
  if (skill === '体液') return chooseFair(candidates, counts.fluid);
  if (skill === '前处理') return chooseFair(candidates, counts.pre);
  if (skill === '分子') return chooseFair(candidates, counts.molecular);
  return candidates[0] || null;
}

function tryReassignUnlockedMorningForSkill(schedule, ctx, date, dateKey, neededSkill) {
  const movablePeople = STAFF
    .map((p) => p.id)
    .filter((id) => {
      const row = getRow(schedule, id, dateKey);
      if (!row || row.lockAm) return false;
      if (isBlank(row.am)) return false;
      if (['夜班', '夜休', '轮转', '白班', '白班微', '副班'].includes(row.am)) return false;
      if (row.am === neededSkill) return false;
      if (!isDateAllowed(id, date)) return false;
      if (!canAssignSkill(id, neededSkill)) return false;
      if (neededSkill === '分子' && row.lockPm) return false;
      return true;
    });

  for (const personId of movablePeople) {
    const row = getRow(schedule, personId, dateKey);
    const currentSkill = row?.am || '';
    if (!currentSkill || currentSkill === '分子') continue;

    const backfill = chooseMorningBackfillCandidate(schedule, dateKey, currentSkill, ctx.counts);
    if (!backfill) continue;

    setCell(schedule, backfill, dateKey, 'am', currentSkill);
    adjustMorningTrackedCount(ctx.counts, currentSkill, backfill, 1);

    adjustMorningTrackedCount(ctx.counts, currentSkill, personId, -1);

    if (neededSkill === '分子') {
      setCell(schedule, personId, dateKey, 'am', '', { force: true });
      setCell(schedule, personId, dateKey, 'pm', '', { force: true });
      if (!bindMolecularDay(schedule, personId, dateKey, ctx.counts.molecular)) {
        setCell(schedule, backfill, dateKey, 'am', '', { force: true });
        adjustMorningTrackedCount(ctx.counts, currentSkill, backfill, -1);
        setCell(schedule, personId, dateKey, 'am', currentSkill, { force: true });
        adjustMorningTrackedCount(ctx.counts, currentSkill, personId, 1);
        continue;
      }
    } else {
      setCell(schedule, personId, dateKey, 'am', neededSkill, { force: true });
      adjustMorningTrackedCount(ctx.counts, neededSkill, personId, 1);
    }

    logDebug(schedule, dateKey, `上午${neededSkill}改派=${STAFF_BY_ID[personId]?.name || personId}；回补${currentSkill}=${STAFF_BY_ID[backfill]?.name || backfill}`);
    return personId;
  }

  return null;
}

function getPreviousWorkdayKey(date, dates) {
  const index = dates.findIndex((d) => fmtDate(d) === fmtDate(date));
  for (let i = index - 1; i >= 0; i -= 1) {
    if (isWorkday(dates[i])) return fmtDate(dates[i]);
  }
  return "";
}

function getFollowingWorkdayKeys(date, dates, limit = 10) {
  const index = dates.findIndex((d) => fmtDate(d) === fmtDate(date));
  const result = [];
  for (let i = index + 1; i < dates.length && result.length < limit; i += 1) {
    if (isWorkday(dates[i])) result.push(fmtDate(dates[i]));
  }
  return result;
}

function getNearbyWorkdayKeys(date, dates, daySpan = 7) {
  const centerKey = fmtDate(date);
  const result = [];
  for (const candidate of dates) {
    const diffDays = Math.abs(Math.round((candidate - date) / (24 * 60 * 60 * 1000)));
    if (!diffDays || diffDays > daySpan) continue;
    if (!isWorkday(candidate)) continue;
    result.push(fmtDate(candidate));
  }
  return Array.from(new Set(result)).filter((key) => key !== centerKey);
}

function tryReassignUnlockedMiddleForAfternoon(schedule, ctx, date, dateKey, skill, displayLabel, selectedMiddle) {
  const movableMiddle = (selectedMiddle || []).filter((personId) => {
    const row = getRow(schedule, personId, dateKey);
    if (!row || row.lockPm) return false;
    const pm = String(row.pm || '');
    if (!pm.includes('中班')) return false;
    if (pm.includes('微生物') && skill !== '微生物') return false;
    if (!isDateAllowed(personId, date)) return false;
    if (!canAssignSkill(personId, skill)) return false;
    if (skill === '分子') return row.am === '分子';
    return true;
  });

  for (const middlePerson of movableMiddle) {
    const replacementCandidates = STAFF
      .map((p) => p.id)
      .filter((id) => id !== middlePerson)
      .filter((id) => !selectedMiddle.includes(id))
      .filter((id) => isShiftAllowed(id, 'middle'))
      .filter((id) => withinShiftLimit(id, 'middle', ctx.counts?.middle))
      .filter((id) => isDateAllowed(id, date))
      .filter((id) => isAfternoonAssignableRow(getRow(schedule, id, dateKey)));

    let replacement = chooseDeficitCandidate(
      MIDDLE_ORDER,
      ctx.middleOrderCursor % Math.max(MIDDLE_ORDER.length, 1),
      replacementCandidates,
      ctx.counts.middle,
      ctx.expected.middle,
    );
    if (!replacement) replacement = chooseFair(replacementCandidates, ctx.counts.middle);
    if (!replacement) continue;

    const replacementPos = MIDDLE_ORDER.indexOf(replacement);
    if (replacementPos >= 0) ctx.middleOrderCursor = (replacementPos + 1) % MIDDLE_ORDER.length;
    setCell(schedule, replacement, dateKey, 'pm', '中班');
    increment(ctx.counts.middle, replacement);
    selectedMiddle.push(replacement);

    setCell(schedule, middlePerson, dateKey, 'pm', displayLabel, { force: true });
    decrement(ctx.counts.middle, middlePerson);
    const middleIndex = selectedMiddle.indexOf(middlePerson);
    if (middleIndex >= 0) selectedMiddle.splice(middleIndex, 1);
    schedule.meta[dateKey].middle = [...selectedMiddle];
    logDebug(schedule, dateKey, `下午${displayLabel}改派=${STAFF_BY_ID[middlePerson]?.name || middlePerson}；补中班=${STAFF_BY_ID[replacement]?.name || replacement}`);
    return middlePerson;
  }

  return null;
}

function normalizeAfternoonSkillFromPm(value) {
  if (value === '分子') return '分子';
  if (value === '免') return '免疫';
  if (value === '生') return '生化';
  if (value === '血') return '血液';
  if (value === '体') return '体液';
  if (value === '微' || String(value || '').includes('微生物')) return '微生物';
  return '';
}

function chooseAfternoonBackfillCandidate(schedule, dateKey, skill, ctx) {
  if (skill === '分子') {
    const candidates = STAFF
      .map((p) => p.id)
      .filter((id) => getRow(schedule, id, dateKey).am === '分子')
      .filter((id) => isAfternoonAssignableRow(getRow(schedule, id, dateKey)));
    return chooseFair(candidates, ctx.counts.molecular);
  }
  const candidates = afternoonCandidates(schedule, dateKey, skill);
  if (skill === '微生物') return chooseFair(candidates, ctx.counts.micro);
  return candidates[0] || null;
}

function adjustAfternoonTrackedCount(ctx, skill, personId, delta) {
  if (!ctx || !personId || !delta) return;
  if (skill === '微生物') {
    if (delta > 0) increment(ctx.counts.micro, personId, delta);
    else decrement(ctx.counts.micro, personId, Math.abs(delta));
  }
}

function tryReassignUnlockedAfternoonForSkill(schedule, ctx, date, dateKey, neededSkill, displayLabel) {
  const movablePeople = STAFF
    .map((p) => p.id)
    .filter((id) => {
      const row = getRow(schedule, id, dateKey);
      if (!row || row.lockPm) return false;
      const currentSkill = normalizeAfternoonSkillFromPm(row.pm);
      if (!currentSkill || currentSkill === neededSkill) return false;
      if (String(row.pm || '').includes('中班')) return false;
      if (!isDateAllowed(id, date)) return false;
      if (!canAssignSkill(id, neededSkill)) return false;
      if (neededSkill === '分子' && row.am !== '分子') return false;
      return true;
    });

  for (const personId of movablePeople) {
    const row = getRow(schedule, personId, dateKey);
    const currentSkill = normalizeAfternoonSkillFromPm(row.pm);
    if (!currentSkill) continue;
    const backfill = chooseAfternoonBackfillCandidate(schedule, dateKey, currentSkill, ctx);
    if (!backfill || backfill === personId) continue;

    const backfillDisplay = row.pm;
    setCell(schedule, backfill, dateKey, 'pm', backfillDisplay);
    adjustAfternoonTrackedCount(ctx, currentSkill, backfill, 1);
    adjustAfternoonTrackedCount(ctx, currentSkill, personId, -1);

    setCell(schedule, personId, dateKey, 'pm', displayLabel, { force: true });
    adjustAfternoonTrackedCount(ctx, neededSkill, personId, 1);
    logDebug(schedule, dateKey, `下午${displayLabel}改派=${STAFF_BY_ID[personId]?.name || personId}；回补${backfillDisplay}=${STAFF_BY_ID[backfill]?.name || backfill}`);
    return personId;
  }

  return null;
}

function getWhiteCompOffTargets(date, dates, strategy = 'nearest_workday') {
  const aroundWeek = getNearbyWorkdayKeys(date, dates, 7);
  const following = getFollowingWorkdayKeys(date, dates, 15);
  const basePool = Array.from(new Set([...aroundWeek, ...following]));
  if (strategy === 'after_holiday') {
    const sameFestivalBlock = [];
    const index = dates.findIndex((d) => fmtDate(d) === fmtDate(date));
    for (let i = index + 1; i < dates.length; i += 1) {
      if (!isFestivalDay(dates[i])) break;
      sameFestivalBlock.push(fmtDate(dates[i]));
    }
    const afterHoliday = basePool.filter((key) => !sameFestivalBlock.includes(key));
    return [...afterHoliday, ...basePool.filter((key) => sameFestivalBlock.includes(key))];
  }
  if (strategy === 'same_week') {
    const weekKey = getWeekKey(date);
    const sameWeek = basePool.filter((key) => getWeekKey(new Date(`${key}T12:00:00`)) === weekKey);
    const later = basePool.filter((key) => getWeekKey(new Date(`${key}T12:00:00`)) !== weekKey);
    return [...sameWeek, ...later];
  }
  return basePool.sort((a, b) => {
    const da = Math.abs(new Date(`${a}T12:00:00`) - date);
    const db = Math.abs(new Date(`${b}T12:00:00`) - date);
    if (da !== db) return da - db;
    return a.localeCompare(b);
  });
}

function placeFullDayCompOff(schedule, personId, targetDateKey, sourceDateKey, maxOffEquivalentPerDay, compType = '') {
  const row = getRow(schedule, personId, targetDateKey);
  if (!row) return false;
  const label = getRestLabel(sourceDateKey);
  if (row.am === label && row.pm === label) return true;
  if (row.lockAm || row.lockPm) return false;
  if (countOffEquivalentPeople(schedule, targetDateKey) >= maxOffEquivalentPerDay) return false;
  row.am = label;
  row.pm = label;
  if (compType) {
    row.note = [row.note, `${compType}补休(${sourceDateKey})`].filter(Boolean).join(' | ');
  }
  return true;
}

function explainCompOffFailure(schedule, personId, targetDateKey, sourceDateKey, maxOffEquivalentPerDay) {
  const row = getRow(schedule, personId, targetDateKey);
  const label = getRestLabel(sourceDateKey);
  if (!row) return `${targetDateKey}无对应人员行`;
  if (row.am === label && row.pm === label) return `${targetDateKey}已是同一补休`;
  if (row.lockAm || row.lockPm) return `${targetDateKey}已锁定`;
  if (countOffEquivalentPeople(schedule, targetDateKey) >= maxOffEquivalentPerDay) return `${targetDateKey}休息人数已满`;
  return `${targetDateKey}原因未识别`;
}

function pushAlert(schedule, dateKey, message) {
  schedule.meta[dateKey].alerts.push(message);
}

function logDebug(schedule, dateKey, message) {
  schedule.meta[dateKey].debug.push(message);
}

function countMorningSkill(schedule, dateKey, skill) {
  return STAFF.filter((p) => getRow(schedule, p.id, dateKey).am === skill).length;
}

function countAfternoonLabel(schedule, dateKey, label) {
  return STAFF.filter((p) => getRow(schedule, p.id, dateKey).pm === label).length;
}

function clearUnlockedPart(schedule, personId, dateKey, part) {
  const row = getRow(schedule, personId, dateKey);
  if (!row || isLockedPart(row, part)) return false;
  row[part] = '';
  return true;
}

function applyQuickValue(value) {
  const select = document.getElementById('cellValueSelect');
  const custom = document.getElementById('cellCustomInput');
  if (select) select.value = value || '';
  if (custom) custom.value = '';
  renderQuickValueButtons();
  if (selectedCell && currentSchedule) applyValueToSelected({ wholeDay: false });
}

function resetDynamicMeta(schedule) {
  schedule.meta = createEmptyMeta(schedule.month);
}

function bootstrapLockedState(schedule, ctx) {
  for (const date of ctx.dates) {
    const dateKey = fmtDate(date);
    const nightIds = [];
    for (const person of STAFF) {
      const row = getRow(schedule, person.id, dateKey);
      if (!row) continue;

      if (row.am === '夜班' || row.pm === '夜班') {
        nightIds.push(person.id);
        increment(ctx.counts.night, person.id);
      }
      if (row.am === '白班' && !schedule.meta[dateKey].white.includes(person.id)) schedule.meta[dateKey].white.push(person.id);
      if (row.am === '白班微' && !schedule.meta[dateKey].whiteMicro) schedule.meta[dateKey].whiteMicro = person.id;
      if (row.am === '副班' && !schedule.meta[dateKey].assist.includes(person.id)) schedule.meta[dateKey].assist.push(person.id);
      if (String(row.pm || '').includes('中班') && !schedule.meta[dateKey].middle.includes(person.id)) schedule.meta[dateKey].middle.push(person.id);

      if (String(row.pm || '').includes('中班')) increment(ctx.counts.middle, person.id);
      if (isWhiteEquivalentRow(row, new Date(`${dateKey}T12:00:00`))) increment(ctx.counts.white, person.id);
      if (row.am === '副班') increment(ctx.counts.assist, person.id);
      if (row.am === '微生物') increment(ctx.counts.micro, person.id);
      if (row.pm === '微') increment(ctx.counts.micro, person.id);
      if (row.am === '白班微') increment(ctx.counts.micro, person.id);
      if (row.am === '分子' || row.pm === '分子') increment(ctx.counts.molecular, person.id);
      if (row.am === '体液') increment(ctx.counts.fluid, person.id);
      if (row.am === '前处理') increment(ctx.counts.pre, person.id);
    }

    if (nightIds.length > 1) {
      pushAlert(schedule, dateKey, `预锁夜班超过1人：${nightIds.map((id) => STAFF_BY_ID[id].short).join('、')}`);
    }
    if (nightIds[0]) schedule.meta[dateKey].night = nightIds[0];

    if (schedule.meta[dateKey].white.length > 2) {
      pushAlert(schedule, dateKey, `预锁白班超过2人：${schedule.meta[dateKey].white.map((id) => STAFF_BY_ID[id].short).join('、')}`);
      schedule.meta[dateKey].white = schedule.meta[dateKey].white.slice(0, 2);
    }
    if (schedule.meta[dateKey].assist.length > 2) {
      pushAlert(schedule, dateKey, `预锁副班超过2人：${schedule.meta[dateKey].assist.map((id) => STAFF_BY_ID[id].short).join('、')}`);
      schedule.meta[dateKey].assist = schedule.meta[dateKey].assist.slice(0, 2);
    }
  }
}

function applyNightRest(schedule, personId, nextDateKey) {
  const row = getRow(schedule, personId, nextDateKey);
  if (!row) return;
  if (!row.lockAm) {
    row.am = '夜休';
  } else if (!(row.am === '夜休' || hasRestText(row.am))) {
    pushAlert(schedule, nextDateKey, `${STAFF_BY_ID[personId].name} 夜班后上午未留夜休`);
  }
  if (!row.lockPm) {
    row.pm = '夜休';
  } else if (!(row.pm === '夜休' || hasRestText(row.pm))) {
    pushAlert(schedule, nextDateKey, `${STAFF_BY_ID[personId].name} 夜班后下午未留夜休`);
  }
}

function markNight(schedule, ctx) {
  let nightIndex = 0;
  for (let i = 0; i < ctx.dates.length; i += 1) {
    const date = ctx.dates[i];
    const dateKey = fmtDate(date);
    let personId = schedule.meta[dateKey].night || '';

    if (personId) {
      setCell(schedule, personId, dateKey, 'am', '夜班');
      setCell(schedule, personId, dateKey, 'pm', '夜班');
      const pos = NIGHT_ORDER.indexOf(personId);
      if (pos >= 0) nightIndex = (pos + 1) % NIGHT_ORDER.length;
      const nextDate = ctx.dates[i + 1];
      if (nextDate) applyNightRest(schedule, personId, fmtDate(nextDate));
      logDebug(schedule, dateKey, `夜班(预锁)=${STAFF_BY_ID[personId]?.name || personId}`);
      continue;
    }

    let assigned = false;
    for (let tries = 0; tries < NIGHT_ORDER.length; tries += 1) {
      const candidate = NIGHT_ORDER[(nightIndex + tries) % NIGHT_ORDER.length];
      if (!isShiftAllowed(candidate, 'night')) continue;
      if (!withinShiftLimit(candidate, 'night', ctx.counts?.night)) continue;
      if (!isDateAllowed(candidate, date)) continue;
      if (isRotationWorkday(candidate, date)) continue;
      const row = getRow(schedule, candidate, dateKey);
      if (!isWholeDayFree(row)) continue;
      schedule.meta[dateKey].night = candidate;
      setCell(schedule, candidate, dateKey, 'am', '夜班');
      setCell(schedule, candidate, dateKey, 'pm', '夜班');
      setCell(schedule, candidate, dateKey, 'note', '夜班', { force: true });
      increment(ctx.counts.night, candidate);
      assigned = true;
      nightIndex = (nightIndex + tries + 1) % NIGHT_ORDER.length;
      logDebug(schedule, dateKey, `夜班=${STAFF_BY_ID[candidate].name}`);
      const nextDate = ctx.dates[i + 1];
      if (nextDate) applyNightRest(schedule, candidate, fmtDate(nextDate));
      break;
    }

    if (!assigned) pushAlert(schedule, dateKey, '夜班未排出');
  }
}

function placeNightCompOff(schedule, ctx) {
  const { dates, config } = ctx;
  for (let index = 0; index < dates.length; index += 1) {
    const date = dates[index];
    const sourceDateKey = fmtDate(date);
    const personId = schedule.meta[sourceDateKey].night;
    if (!personId) continue;

    const restDate = dates[index + 1];
    const needsCompOff = !!restDate && isFestivalDay(restDate);
    if (!needsCompOff) continue;

    const candidates = getFollowingWorkdayKeys(restDate, dates, 12);

    let placed = false;
    const failedReasons = [];
    for (const targetDateKey of candidates) {
      if (placeFullDayCompOff(schedule, personId, targetDateKey, sourceDateKey, config.maxOffEquivalentPerDay, '夜班')) {
        placed = true;
        break;
      }
      failedReasons.push(explainCompOffFailure(schedule, personId, targetDateKey, sourceDateKey, config.maxOffEquivalentPerDay));
    }

    if (!placed) {
      const detail = failedReasons.length ? `；已尝试：${failedReasons.join('、')}` : '；未找到可尝试日期';
      pushAlert(schedule, sourceDateKey, `${STAFF_BY_ID[personId].name} 夜班补休未落位${detail}`);
    }
  }
}

function markWorkdayRotation(schedule, ctx) {
  for (const date of ctx.dates) {
    if (!isWorkday(date)) continue;
    const dateKey = fmtDate(date);
    for (const person of STAFF) {
      if (!isRotationWorkday(person.id, date)) continue;
      const row = getRow(schedule, person.id, dateKey);
      if (!row) continue;
      if (isBlank(row.am) && !row.lockAm) row.am = '轮转';
      else if (!(row.am === '轮转')) pushAlert(schedule, dateKey, `${person.name} 上午轮转与预锁内容冲突`);
      if (isBlank(row.pm) && !row.lockPm) row.pm = '轮转';
      else if (!(row.pm === '轮转')) pushAlert(schedule, dateKey, `${person.name} 下午轮转与预锁内容冲突`);
      row.note = [row.note, `轮转(${dateKey})`].filter(Boolean).join(' | ');
    }
  }
}

function markFestivalWhite(schedule, ctx) {
  const plan = ctx.festivalWhitePlan || buildFestivalWhitePlan(schedule, ctx);
  if (!plan?.plans) {
    pushAlert(schedule, fmtDate(ctx.dates[0]), '节假日白班引擎未加载');
    return;
  }
  Object.entries(plan.plans).forEach(([dateKey, row]) => {
    const white = [];
    if (row.molecular) {
      const target = getRow(schedule, row.molecular, dateKey);
      if (target && isWholeDayFree(target)) {
        target.am = '分子';
        target.pm = '分子';
        increment(ctx.counts.white, row.molecular);
        increment(ctx.counts.molecular, row.molecular);
      } else {
        pushAlert(schedule, dateKey, '节假日分子预留未成功落位');
      }
    } else {
      pushAlert(schedule, dateKey, '节假日分子未排出');
    }

    if (row.whiteMicro) {
      const target = getRow(schedule, row.whiteMicro, dateKey);
      if (target && isMorningAssignableRow(target)) {
        setCell(schedule, row.whiteMicro, dateKey, 'am', '白班微');
        increment(ctx.counts.white, row.whiteMicro);
        increment(ctx.counts.micro, row.whiteMicro);
      } else {
        pushAlert(schedule, dateKey, '白班微预留未成功落位');
      }
    } else {
      pushAlert(schedule, dateKey, '白班微未排出');
    }

    (row.white || []).forEach((personId, index) => {
      const target = getRow(schedule, personId, dateKey);
      if (target && isMorningAssignableRow(target)) {
        setCell(schedule, personId, dateKey, 'am', '白班');
        increment(ctx.counts.white, personId);
        white.push(personId);
      } else {
        pushAlert(schedule, dateKey, `白班${index + 1}预留未成功落位`);
      }
    });
    if (white.length < 2) pushAlert(schedule, dateKey, `白班缺${2 - white.length}人`);
    schedule.meta[dateKey].white = white;
    schedule.meta[dateKey].whiteMicro = row.whiteMicro || '';
    (row.diagnostics || []).forEach((message) => pushAlert(schedule, dateKey, message));
  });
}

function placeWhiteCompOff(schedule, ctx) {
  for (const date of ctx.dates) {
    const sourceDateKey = fmtDate(date);
    const whiteEquivalentPeople = STAFF
      .map((person) => person.id)
      .filter((personId) => isWhiteEquivalentRow(getRow(schedule, personId, sourceDateKey), date));
    for (const personId of whiteEquivalentPeople) {
      if (!schedule.meta[sourceDateKey].pendingWhiteCompOff.includes(personId)) {
        schedule.meta[sourceDateKey].pendingWhiteCompOff.push(personId);
      }
    }
  }

  for (const date of ctx.dates) {
    const sourceDateKey = fmtDate(date);
    const pending = [...schedule.meta[sourceDateKey].pendingWhiteCompOff];
    for (const personId of pending) {
      const targets = getWhiteCompOffTargets(date, ctx.dates, ctx.config.whiteCompOffStrategy);
      let placed = false;
      const failedReasons = [];
      for (const targetDateKey of targets) {
        if (placeFullDayCompOff(schedule, personId, targetDateKey, sourceDateKey, ctx.config.maxOffEquivalentPerDay, '白班')) {
          placed = true;
          break;
        }
        failedReasons.push(explainCompOffFailure(schedule, personId, targetDateKey, sourceDateKey, ctx.config.maxOffEquivalentPerDay));
      }
      if (!placed) {
        const strategyLabelMap = {
          nearest_workday: '优先最近工作日',
          after_holiday: '优先节后工作日',
          same_week: '优先本周内工作日',
        };
        const detail = failedReasons.length ? `；已尝试：${failedReasons.join('、')}` : '；未找到可尝试日期';
        pushAlert(schedule, sourceDateKey, `${STAFF_BY_ID[personId].name} 白班补休未落位（${strategyLabelMap[ctx.config.whiteCompOffStrategy] || ctx.config.whiteCompOffStrategy}）${detail}`);
      }
    }
  }
}

function clearRotationAssignments(schedule, ctx) {
  for (const date of ctx.dates) {
    const dateKey = fmtDate(date);
    for (const person of STAFF) {
      if (!isRotationWorkday(person.id, date)) continue;
      clearUnlockedPart(schedule, person.id, dateKey, 'am');
      clearUnlockedPart(schedule, person.id, dateKey, 'pm');
    }
  }
}

function markFestivalAssist(schedule, ctx) {
  let assistIndex = 0;
  for (const date of ctx.dates) {
    if (!isFestivalDay(date)) continue;
    const dateKey = fmtDate(date);
    const assist = [...schedule.meta[dateKey].assist];

    while (assist.length < 2) {
      const eligible = ASSIST_ORDER
        .filter((id) => !assist.includes(id))
        .filter((id) => isShiftAllowed(id, 'assist'))
        .filter((id) => withinShiftLimit(id, 'assist', ctx.counts?.assist))
        .filter((id) => isDateAllowed(id, date))
        .filter((id) => isMorningAssignableRow(getRow(schedule, id, dateKey)));
      const personId = chooseDeficitCandidate(
        ASSIST_ORDER,
        assistIndex % Math.max(ASSIST_ORDER.length, 1),
        eligible,
        ctx.counts.assist,
        ctx.expected?.assist,
      );
      if (!personId) {
        pushAlert(schedule, dateKey, `副班缺${2 - assist.length}人`);
        break;
      }
      const pos = ASSIST_ORDER.indexOf(personId);
      if (pos >= 0) assistIndex = (pos + 1) % ASSIST_ORDER.length;
      assist.push(personId);
      setCell(schedule, personId, dateKey, 'am', '副班');
      increment(ctx.counts.assist, personId);
    }

    schedule.meta[dateKey].assist = assist;
    assist.forEach((id) => {
      if (!schedule.meta[dateKey].pendingAssistCompOff.includes(id)) {
        schedule.meta[dateKey].pendingAssistCompOff.push(id);
      }
    });
  }
}

function bindMolecularDay(schedule, personId, dateKey, counts) {
  const row = getRow(schedule, personId, dateKey);
  if (!row) return false;
  if (!canAssignSkill(personId, '分子')) return false;
  if (row.am && row.am !== '分子') return false;
  if (row.pm && row.pm !== '分子') return false;
  if (isBlank(row.am) && row.lockAm) return false;
  if (isBlank(row.pm) && row.lockPm) return false;
  if (isBlank(row.am)) row.am = '分子';
  if (isBlank(row.pm)) row.pm = '分子';
  if (row.am === '分子' && row.pm === '分子') {
    increment(counts, personId);
    return true;
  }
  return false;
}

function fillMorningRoles(schedule, ctx) {
  const monthMolecularTeacher = MOLECULAR_MONTH_ROTATION[ctx.month] || 'staff14';

  for (const date of ctx.dates) {
    if (!isWorkday(date) || isFestivalDay(date)) continue;
    const dateKey = fmtDate(date);
    const isTuesdayOrPreFestival = date.getDay() === 2 || isPreFestivalWorkday(date, ctx.dates);

    if (countMorningSkill(schedule, dateKey, '免疫') < 1) {
      const immunePriority = ['staff06', 'staff17', 'staff12'].find((id) => isMorningAssignableRow(getRow(schedule, id, dateKey)) && canDo(id, '免疫'));
      if (immunePriority) setCell(schedule, immunePriority, dateKey, 'am', '免疫');
    }

    if (countMorningSkill(schedule, dateKey, '生化') < 1) {
      const chemistryPriority = ['staff10', 'staff03', 'staff07'].find((id) => isMorningAssignableRow(getRow(schedule, id, dateKey)) && canDo(id, '生化'));
      if (chemistryPriority) setCell(schedule, chemistryPriority, dateKey, 'am', '生化');
    }

    if (countMorningSkill(schedule, dateKey, '微生物') < 2) {
      const microPriority = ['staff04', 'staff01'].find((id) => isMorningAssignableRow(getRow(schedule, id, dateKey)) && canDo(id, '微生物'));
      if (microPriority) {
        setCell(schedule, microPriority, dateKey, 'am', '微生物');
        increment(ctx.counts.micro, microPriority);
      }
    }

    if (countMorningSkill(schedule, dateKey, '前处理') < 2 && isTuesdayOrPreFestival) {
      const prePriority = ['staff02', 'staff07', 'staff09', 'staff11'].find((id) => morningCandidates(schedule, dateKey, '前处理').includes(id));
      if (prePriority) {
        setCell(schedule, prePriority, dateKey, 'am', '前处理');
        increment(ctx.counts.pre, prePriority);
      }
    }

    if (countMorningSkill(schedule, dateKey, '血液') < 1) {
      const bloodOrder = isTuesdayOrPreFestival ? ['staff11', 'staff15', 'staff16', 'staff02'] : ['staff02', 'staff11', 'staff15', 'staff16'];
      const bloodPriority = bloodOrder.find((id) => isMorningAssignableRow(getRow(schedule, id, dateKey)) && canDo(id, '血液'));
      if (bloodPriority) setCell(schedule, bloodPriority, dateKey, 'am', '血液');
    }

    const fixedMolecularIds = [...new Set(['staff05', monthMolecularTeacher])];
    for (const personId of fixedMolecularIds) {
      if (countMorningSkill(schedule, dateKey, '分子') >= 2) break;
      if (!personId || !canDo(personId, '分子')) continue;
      const row = getRow(schedule, personId, dateKey);
      if (row.am === '分子' && row.pm === '分子') continue;
      bindMolecularDay(schedule, personId, dateKey, ctx.counts.molecular);
    }

    const morningNeeds = [
      ['微生物', 2],
      ['分子', 2],
      ['体液', 3],
      ['免疫', 1],
      ['生化', 1],
      ['血液', 1],
      ['前处理', 2],
    ];

    for (const [skill, required] of morningNeeds) {
      const already = STAFF.filter((p) => getRow(schedule, p.id, dateKey).am === skill).map((p) => p.id);
      let remaining = required - already.length;
      while (remaining > 0) {
        let chosen = null;
        if (skill === '分子') {
          const candidates = STAFF
            .map((p) => p.id)
            .filter((id) => canDo(id, '分子'))
            .filter((id) => {
              const row = getRow(schedule, id, dateKey);
              if (!row) return false;
              if (row.am && row.am !== '分子') return false;
              if (row.pm && row.pm !== '分子') return false;
              if (isBlank(row.am) && row.lockAm) return false;
              if (isBlank(row.pm) && row.lockPm) return false;
              return true;
            });
          chosen = chooseFair(candidates, ctx.counts.molecular);
          if (!chosen || !bindMolecularDay(schedule, chosen, dateKey, ctx.counts.molecular)) {
            pushAlert(schedule, dateKey, `上午分子缺${remaining}人`);
            break;
          }
        } else {
          const candidates = morningCandidates(schedule, dateKey, skill);
          if (skill === '微生物') chosen = chooseFair(candidates, ctx.counts.micro);
          else if (skill === '体液') chosen = chooseFair(candidates, ctx.counts.fluid);
          else if (skill === '前处理') chosen = chooseFair(candidates, ctx.counts.pre);
          else chosen = candidates[0] || null;

          if (!chosen) {
            pushAlert(schedule, dateKey, `上午${skill}缺${remaining}人`);
            break;
          }

          setCell(schedule, chosen, dateKey, 'am', skill);
          if (skill === '微生物') increment(ctx.counts.micro, chosen);
          if (skill === '体液') increment(ctx.counts.fluid, chosen);
          if (skill === '前处理') increment(ctx.counts.pre, chosen);
        }
        remaining -= 1;
      }
    }
  }
}

function buildLinMiddlePlan() {
  return new Set();
}

function placeMiddleShift(schedule, ctx) {
  const middlePlan = simulateMiddleExpectedPlan(schedule, ctx);
  ctx.expected.middle = middlePlan.counts;
  ctx.middlePlanMeta = middlePlan;

  for (const date of ctx.dates) {
    if (!isWorkday(date) || isFestivalDay(date)) continue;
    const dateKey = fmtDate(date);

    const selectedMiddle = STAFF.map((p) => p.id).filter((id) => String(getRow(schedule, id, dateKey).pm || '').includes('中班'));
    if (selectedMiddle.length > 5) pushAlert(schedule, dateKey, `下午中班预锁超过5人：${selectedMiddle.map((id) => STAFF_BY_ID[id].short).join('、')}`);

    while (selectedMiddle.length < 5) {
      const eligible = STAFF
        .map((p) => p.id)
        .filter((id) => isShiftAllowed(id, 'middle'))
        .filter((id) => withinShiftLimit(id, 'middle', ctx.counts?.middle))
        .filter((id) => !selectedMiddle.includes(id))
        .filter((id) => isAfternoonAssignableRow(getRow(schedule, id, dateKey)));
      let chosen = chooseDeficitCandidate(
        MIDDLE_ORDER,
        ctx.middleOrderCursor % Math.max(MIDDLE_ORDER.length, 1),
        eligible,
        ctx.counts.middle,
        ctx.expected.middle,
      );
      if (!chosen) chosen = chooseFair(eligible, ctx.counts.middle);

      if (!chosen) {
        pushAlert(schedule, dateKey, `下午中班缺${5 - selectedMiddle.length}人`);
        break;
      }

      const pos = MIDDLE_ORDER.indexOf(chosen);
      if (pos >= 0) ctx.middleOrderCursor = (pos + 1) % MIDDLE_ORDER.length;
      setCell(schedule, chosen, dateKey, 'pm', '中班');
      selectedMiddle.push(chosen);
      increment(ctx.counts.middle, chosen);
    }

    schedule.meta[dateKey].middle = [...selectedMiddle];
  }
}

function fillAfternoonRoles(schedule, ctx) {
  for (const date of ctx.dates) {
    if (!isWorkday(date) || isFestivalDay(date)) continue;
    const dateKey = fmtDate(date);
    const preFestival = isPreFestivalWorkday(date, ctx.dates);
    const selectedMiddle = STAFF.map((p) => p.id).filter((id) => String(getRow(schedule, id, dateKey).pm || '').includes('中班'));

    let preFestivalMicroCovered = false;
    if (preFestival) {
      const lockedCombined = selectedMiddle.find((id) => String(getRow(schedule, id, dateKey).pm || '').includes('微生物'));
      if (lockedCombined) {
        preFestivalMicroCovered = true;
        increment(ctx.counts.micro, lockedCombined);
      } else {
        const combinedCandidate = chooseFair(
          selectedMiddle.filter((id) => canDo(id, '微生物')),
          ctx.counts.micro,
        );
        if (combinedCandidate) {
          setCell(schedule, combinedCandidate, dateKey, 'pm', '中班+微生物');
          preFestivalMicroCovered = true;
          increment(ctx.counts.micro, combinedCandidate);
        }
      }
    }

    const afternoonNeeds = [
      ['分子', 2],
      ['免疫', 1],
      ['生化', 1],
      ['血液', 1],
      ['体液', 1],
      ...((preFestival && !preFestivalMicroCovered) ? [['微生物', 1]] : []),
    ];

    const pmLabelMap = { 分子: '分子', 免疫: '免', 生化: '生', 血液: '血', 体液: '体', 微生物: '微' };

    for (const [skill, required] of afternoonNeeds) {
      const displayLabel = pmLabelMap[skill] || skill;
      const already = STAFF.filter((p) => {
        const pm = getRow(schedule, p.id, dateKey).pm;
        return pm === displayLabel || pm === skill || (displayLabel === '微' && String(pm || '').includes('微生物'));
      }).length;
      let remaining = required - already;

      while (remaining > 0) {
        let chosen = null;
        if (skill === '分子') {
          const amMolecularCandidates = STAFF
            .map((p) => p.id)
            .filter((id) => getRow(schedule, id, dateKey).am === '分子')
            .filter((id) => isAfternoonAssignableRow(getRow(schedule, id, dateKey)));
          chosen = chooseFair(amMolecularCandidates, ctx.counts.molecular);
        } else {
          const candidates = afternoonCandidates(schedule, dateKey, skill);
          if (skill === '微生物') chosen = chooseFair(candidates, ctx.counts.micro);
          else chosen = candidates[0] || null;
        }

        if (!chosen) {
          chosen = tryReassignUnlockedMiddleForAfternoon(schedule, ctx, date, dateKey, skill, displayLabel, selectedMiddle);
          if (!chosen) {
            chosen = tryReassignUnlockedAfternoonForSkill(schedule, ctx, date, dateKey, skill, displayLabel);
            if (!chosen) {
              pushAlert(schedule, dateKey, `下午${displayLabel}缺${remaining}人`);
              break;
            }
          }
        }

        if (getRow(schedule, chosen, dateKey)?.pm !== displayLabel) {
          setCell(schedule, chosen, dateKey, 'pm', displayLabel);
          if (skill === '微生物') increment(ctx.counts.micro, chosen);
        }
        remaining -= 1;
      }
    }
  }
}

function finalizeAndValidate(schedule, ctx) {
  for (const date of ctx.dates) {
    const dateKey = fmtDate(date);

    for (const person of STAFF) {
      const row = getRow(schedule, person.id, dateKey);
      if (!row) continue;

      if (isBlank(row.am) && !isBlank(row.pm) && !hasRestText(row.pm)) {
        pushAlert(schedule, dateKey, `${person.name} 出现只排下午未排上午`);
      }

      if ((['夜班', '夜休', '轮转'].includes(row.am) || hasRestText(row.am)) && !isBlank(row.pm) && row.pm !== row.am) {
        pushAlert(schedule, dateKey, `${person.name} 上午不可排但下午仍有内容`);
      }

      if (row.am === '夜班' && row.pm !== '夜班') {
        pushAlert(schedule, dateKey, `${person.name} 夜班未占整天`);
      }
      if (row.pm === '夜班' && row.am !== '夜班') {
        pushAlert(schedule, dateKey, `${person.name} 夜班未占整天`);
      }
    }
  }
}

function generateSchedule(month, options = {}) {
  const { seedSchedule = null, ...restOptions } = options;
  const config = { ...DEFAULT_CONFIG, ...restOptions };
  const maxStep = Number(options.maxStep || WORKFLOW_STEPS.length);
  const dates = getMonthDates(month);
  const schedule = seedSchedule ? normalizeScheduleShape(cloneSchedule(seedSchedule), month) : createEmptySchedule(month);
  schedule.month = month;
  resetDynamicMeta(schedule);

  const ctx = {
    month,
    dates,
    config,
    counts: {
      night: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      middle: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      white: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      assist: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      micro: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      molecular: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      fluid: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      pre: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
    },
    expected: {
      white: buildShiftTargetCounts('white'),
      assist: buildShiftTargetCounts('assist'),
      middle: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
    },
    middleOrderCursor: 0,
    linMiddlePlan: new Set(),
    middlePlanMeta: null,
    festivalReservations: {},
    festivalWhitePlan: null,
  };

  bootstrapLockedState(schedule, ctx);
  if (maxStep >= 1) {
    markNight(schedule, ctx);
    placeNightCompOff(schedule, ctx);
  }
  if (maxStep >= 2) {
    ctx.festivalWhitePlan = buildFestivalWhitePlan(schedule, {
      ...ctx,
      counts: {
        ...ctx.counts,
        white: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
        molecular: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
        micro: Object.fromEntries(STAFF.map((p) => [p.id, 0])),
      },
    });
    schedule.debug = {
      ...(schedule.debug || {}),
      festivalWhitePlan: cloneSchedule(ctx.festivalWhitePlan || { plans: {} }),
    };
    ctx.festivalReservations = buildFestivalSpecialReservations(schedule, ctx);
    markWorkdayRotation(schedule, ctx);
    markFestivalWhite(schedule, ctx);
    if (ctx.config.enableWhiteCompOffAutoPlacement) placeWhiteCompOff(schedule, ctx);
  }
  if (maxStep >= 3) markFestivalAssist(schedule, ctx);
  ctx.linMiddlePlan = buildLinMiddlePlan(schedule, ctx);
  if (maxStep >= 4) fillMorningRoles(schedule, ctx);
  if (maxStep >= 5) placeMiddleShift(schedule, ctx);
  if (maxStep >= 6) fillAfternoonRoles(schedule, ctx);
  if (maxStep >= 7) finalizeAndValidate(schedule, ctx);

  return schedule;
}

function summarizeSchedule(schedule) {
  const dates = getMonthDates(schedule.month);
  return STAFF.map((person) => {
    const counters = { name: person.name, night: 0, middle: 0, white: 0, assist: 0, micro: 0, molecular: 0, fluid: 0, pre: 0, locked: 0 };
    for (const date of dates) {
      const row = getRow(schedule, person.id, fmtDate(date));
      if (!row) continue;
      if (row.am === '夜班') counters.night += 1;
      if (String(row.pm || '').includes('中班')) counters.middle += 1;
      if (isWhiteEquivalentRow(row, date)) counters.white += 1;
      if (row.am === '副班') counters.assist += 1;
      if (row.am === '微生物' || row.pm === '微' || row.am === '白班微') counters.micro += 1;
      if (row.am === '分子' || row.pm === '分子') counters.molecular += 1;
      if (row.am === '体液' || row.pm === '体') counters.fluid += 1;
      if (row.am === '前处理') counters.pre += 1;
      if (row.lockAm) counters.locked += 1;
      if (row.lockPm) counters.locked += 1;
    }
    return counters;
  });
}

function scheduleToCsv(schedule) {
  const dates = getMonthDates(schedule.month);
  const lines = [];
  lines.push(['姓名', '时段', ...dates.map((d) => fmtDate(d))].join(','));
  for (const person of STAFF) {
    const am = [person.name, '上午', ...dates.map((d) => getRow(schedule, person.id, fmtDate(d)).am || '')];
    const pm = ['', '下午', ...dates.map((d) => getRow(schedule, person.id, fmtDate(d)).pm || '')];
    lines.push(am.join(','));
    lines.push(pm.join(','));
  }
  return lines.join('\n');
}
function buildEngineNotes() {
  return {
    done: [
      "按手工流程分阶段排班",
      "夜班、夜休、夜班补休先落位",
      "白班与副班和上午下午岗位拆开处理",
      "成员01一周恰好两个中班的计划位",
      "禁止只排下午、不排上午",
      "前处理、体液、微生物、分子做了均衡倾向",
      "分子按月份固定轮转，且默认上午下午绑定",
    ],
    pending: [
      "白班补休的精确规则仍建议单独补充后再自动化",
      "副班半天补休和欠休台账还可以继续接上",
      "轮转表现在是硬编码窗口，适合下一步做成可编辑配置",
      "导出成和现有 Excel 模板完全一致的格式还需要单独一层模板映射",
    ],
  };
}



const APP_STORAGE_KEY = 'generic_scheduler_demo_v1';
const EDITABLE_OPTIONS = [
  '', '夜班', '夜休', '轮转', '白班', '白班微', '副班',
  '微生物', '分子', '体液', '免疫', '生化', '血液', '前处理',
  '中班', '免', '生', '血', '体', '微'
];

let appState = loadAppState();
let currentSchedule = null;
let selectedCell = null;
let popoverOpen = false;

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}

function loadAppState() {
  try {
    const raw = localStorage.getItem(APP_STORAGE_KEY);
    if (!raw) return { currentMonth: '2026-05', workbenchByMonth: {}, settings: null, nightQueueByMonth: {}, workflowByMonth: {} };
    const parsed = JSON.parse(raw);
    return {
      currentMonth: parsed.currentMonth || '2026-05',
      workbenchByMonth: parsed.workbenchByMonth || {},
      settings: parsed.settings || null,
      nightQueueByMonth: parsed.nightQueueByMonth || {},
      workflowByMonth: parsed.workflowByMonth || {},
    };
  } catch {
    return { currentMonth: '2026-05', workbenchByMonth: {}, settings: null, nightQueueByMonth: {}, workflowByMonth: {} };
  }
}

function saveAppState() {
  try {
    localStorage.setItem(APP_STORAGE_KEY, JSON.stringify(appState));
  } catch (error) {
    console.warn('saveAppState failed:', error);
  }
}

function ensureWorkbench(month, autoGenerateIfMissing = true) {
  const existing = appState.workbenchByMonth[month];
  if (existing) {
    appState.workbenchByMonth[month] = normalizeScheduleShape(existing, month);
    return;
  }
  const workflow = getWorkflowState(month);
  appState.workbenchByMonth[month] = autoGenerateIfMissing ? generateSchedule(month, { maxStep: workflow.currentStep }) : createEmptySchedule(month);
}

function createNightQueueState(order = [], startId = '') {
  return {
    order: Array.isArray(order) ? [...order] : [],
    startId: startId || (Array.isArray(order) && order[0] ? order[0] : ''),
    sequence: [],
    customized: false,
  };
}

function getNightQueueState(rangeKey) {
  if (!appState.nightQueueByMonth) appState.nightQueueByMonth = {};
  if (!appState.nightQueueByMonth[rangeKey]) {
    const fallbackOrder = normalizeOrder(appState.settings?.orders?.night, STAFF.map((p) => p.id), DEFAULT_SNAPSHOT.nightOrder);
    const fallbackStart = appState.settings?.startPointers?.night || fallbackOrder[0] || '';
    appState.nightQueueByMonth[rangeKey] = createNightQueueState(fallbackOrder, fallbackStart);
  }
  const state = appState.nightQueueByMonth[rangeKey];
  if (!Array.isArray(state.sequence)) state.sequence = [];
  return state;
}

function getNightBaseOrder(state) {
  const validIds = STAFF.map((p) => p.id);
  const order = normalizeOrder(state?.order, validIds, DEFAULT_SNAPSHOT.nightOrder);
  return order.filter((id) => STAFF_BY_ID[id]?.canNight !== false);
}

function buildNightSequenceFromOrder(order, startId, totalDays) {
  const base = rotateToStart(order, startId || order[0] || '');
  const result = [];
  if (!base.length) return result;
  for (let i = 0; i < totalDays; i += 1) {
    result.push(base[i % base.length]);
  }
  return result;
}

function getNextNightOrderId(order, currentId, startId = '') {
  if (!Array.isArray(order) || !order.length) return '';
  const idx = order.indexOf(currentId);
  if (idx >= 0) return order[(idx + 1) % order.length] || '';
  const rotated = rotateToStart(order, startId || order[0] || '');
  return rotated[0] || order[0] || '';
}

function normalizeNightQueueState(rangeKey) {
  const state = getNightQueueState(rangeKey);
  const dates = getMonthDates(rangeKey);
  const totalDays = dates.length;
  const order = getNightBaseOrder(state);
  state.order = [...order];
  state.startId = order.includes(state.startId) ? state.startId : (order[0] || '');
  if (typeof state.customized !== 'boolean') state.customized = false;
  if (!state.customized) {
    state.sequence = buildNightSequenceFromOrder(order, state.startId, totalDays);
    return state;
  }
  const sequence = Array.isArray(state.sequence)
    ? state.sequence.map((id) => (order.includes(id) ? id : ''))
    : [];
  const normalized = sequence.slice(0, totalDays);
  if (normalized.length < totalDays) {
    const defaults = buildNightSequenceFromOrder(order, state.startId, totalDays);
    for (let i = normalized.length; i < totalDays; i += 1) normalized.push(defaults[i] || '');
  }
  state.sequence = normalized;
  return state;
}

function getNightSequence(rangeKey) {
  return normalizeNightQueueState(rangeKey).sequence;
}

function getWorkflowState(rangeKey) {
  if (!appState.workflowByMonth) appState.workflowByMonth = {};
  if (!appState.workflowByMonth[rangeKey]) appState.workflowByMonth[rangeKey] = { currentStep: 1 };
  const state = appState.workflowByMonth[rangeKey];
  state.currentStep = Math.min(Math.max(Number(state.currentStep || 1), 1), WORKFLOW_STEPS.length);
  return state;
}

function persistCurrentSchedule() {
  if (!currentSchedule) return;
  appState.currentMonth = currentSchedule.month;
  appState.workbenchByMonth[currentSchedule.month] = cloneSchedule(currentSchedule);
  saveAppState();
}

function getSelectedValueInput() {
  const custom = document.getElementById('cellCustomInput').value.trim();
  if (custom) return custom;
  return document.getElementById('cellValueSelect').value;
}

function renderValueOptions() {
  const select = document.getElementById('cellValueSelect');
  select.innerHTML = EDITABLE_OPTIONS.map((value) => {
    const label = value || '（空白）';
    return `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
  }).join('');
}

function renderSummary(schedule) {
  const items = summarizeSchedule(schedule);
  const el = document.getElementById('summary');
  if (!el) return;
  el.innerHTML = items.map(row => `
    <div class="summary-item">
      <div class="name">${escapeHtml(row.name)}</div>
      <div class="muted">夜班 ${row.night} ｜ 中班 ${row.middle} ｜ 白班 ${row.white}</div>
      <div class="muted">副班 ${row.assist} ｜ 微生物 ${row.micro} ｜ 分子 ${row.molecular}</div>
      <div class="muted">体液 ${row.fluid} ｜ 前处理 ${row.pre} ｜ 锁定 ${row.locked}</div>
    </div>
  `).join('');
}

function renderCellButton(schedule, personId, dateKey, part) {
  const row = getRow(schedule, personId, dateKey);
  const value = row[part] || '';
  const locked = isLockedPart(row, part);
  const selected = selectedCell && selectedCell.personId === personId && selectedCell.dateKey === dateKey && selectedCell.part === part;
  const cls = ['cell-btn', locked ? 'locked' : '', selected ? 'selected' : ''].filter(Boolean).join(' ');
  const show = value || '·';
  return `<button type="button" class="${cls}" data-person="${escapeHtml(personId)}" data-date="${escapeHtml(dateKey)}" data-part="${escapeHtml(part)}"><span class="${value ? '' : 'cell-blank'}">${escapeHtml(show)}</span>${locked ? '<span class="lock-badge">🔒</span>' : ''}</button>`;
}

function getDateCellClass(date) {
  return isFestivalDay(date) ? 'festival' : (isWorkday(date) ? 'work' : 'weekend');
}

function getScheduleTableDensity(dayCount) {
  if (dayCount >= 35) return 'ultra';
  if (dayCount >= 28) return 'compact';
  return 'normal';
}

function getScheduleDisplayValue(value, density) {
  if (!value) return '·';
  if (density === 'normal') return value;
  const shortMap = {
    '夜班': '夜',
    '夜休': '休',
    '轮转': '转',
    '白班': '白',
    '白班微': '白微',
    '副班': '副',
    '微生物': '微',
    '分子': '分',
    '体液': '体',
    '免疫': '免',
    '生化': '生',
    '血液': '血',
    '前处理': '前',
    '中班': '中',
  };
  if (shortMap[value]) return shortMap[value];
  if (hasRestText(value)) return '休';
  return value.length > 3 ? value.slice(0, 2) : value;
}

function getScheduleHeaderDateLabel(date, density) {
  if (density === 'normal') return fmtDate(date).slice(5);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function getScheduleWeekdayLabel(date, density) {
  if (density === 'normal') return ['周日','周一','周二','周三','周四','周五','周六'][date.getDay()];
  return ['日','一','二','三','四','五','六'][date.getDay()];
}

function renderScheduleCellButton(schedule, personId, dateKey, part, density) {
  const row = getRow(schedule, personId, dateKey);
  const value = row[part] || '';
  const locked = isLockedPart(row, part);
  const selected = selectedCell && selectedCell.personId === personId && selectedCell.dateKey === dateKey && selectedCell.part === part;
  const cls = ['cell-btn', locked ? 'locked' : '', selected ? 'selected' : ''].filter(Boolean).join(' ');
  const show = getScheduleDisplayValue(value, density);
  const title = value ? ` title="${escapeHtml(value)}"` : '';
  return `<button type="button" class="${cls}" data-person="${escapeHtml(personId)}" data-date="${escapeHtml(dateKey)}" data-part="${escapeHtml(part)}"${title}><span class="${value ? '' : 'cell-blank'}">${escapeHtml(show)}</span>${locked ? '<span class="lock-badge">🔒</span>' : ''}</button>`;
}

function renderTable(schedule) {
  const dates = getMonthDates(schedule.month);
  const density = getScheduleTableDensity(dates.length);
  const tableClass = ['schedule-main-table', density === 'compact' ? 'compact' : '', density === 'ultra' ? 'ultra-compact' : ''].filter(Boolean).join(' ');
  const useCompactLabels = density !== 'normal';
  let html = `<table class="${tableClass}"><thead><tr>`;
  html += '<th class="sticky">姓名</th><th class="sticky2">时段</th>';
  for (const date of dates) {
    const key = fmtDate(date);
    const cls = getDateCellClass(date);
    const night = schedule.meta[key].night ? STAFF_BY_ID[schedule.meta[key].night].short : '-';
    const nightLabel = density === 'normal' ? `夜 ${night}` : night;
    html += `<th class="${cls}"><div>${escapeHtml(getScheduleHeaderDateLabel(date, density))}</div><div class="muted">${escapeHtml(getScheduleWeekdayLabel(date, density))}</div><div class="muted">${escapeHtml(nightLabel)}</div></th>`;
  }
  html += '</tr></thead><tbody>';
  for (const person of STAFF) {
    const personLabel = useCompactLabels ? (person.short || person.name) : person.name;
    const periodAm = useCompactLabels ? '上' : '上午';
    const periodPm = useCompactLabels ? '下' : '下午';
    html += `<tr><td class="sticky"><strong title="${escapeHtml(person.name)}">${escapeHtml(personLabel)}</strong></td><td class="sticky2 muted">${escapeHtml(periodAm)}</td>`;
    for (const date of dates) {
      const key = fmtDate(date);
      const cls = getDateCellClass(date);
      html += `<td class="${cls}">${renderScheduleCellButton(schedule, person.id, key, 'am', density)}</td>`;
    }
    html += '</tr>';
    html += `<tr><td class="sticky"></td><td class="sticky2 muted">${escapeHtml(periodPm)}</td>`;
    for (const date of dates) {
      const key = fmtDate(date);
      const cls = getDateCellClass(date);
      html += `<td class="${cls}">${renderScheduleCellButton(schedule, person.id, key, 'pm', density)}</td>`;
    }
    html += '</tr>';
  }
  html += '</tbody></table>';
  document.getElementById('scheduleTable').innerHTML = html;
}

function getMiddleIdsForDate(schedule, dateKey) {
  const metaList = schedule.meta[dateKey]?.middle || [];
  if (metaList.length) return [...metaList];
  return STAFF.filter((p) => String(getRow(schedule, p.id, dateKey).pm || '').includes('中班')).map((p) => p.id);
}

function countWhere(schedule, dateKey, predicate) {
  return STAFF.reduce((sum, person) => sum + (predicate(getRow(schedule, person.id, dateKey), person.id) ? 1 : 0), 0);
}

function getPersonShort(id) {
  return STAFF_BY_ID[id]?.short || STAFF_BY_ID[id]?.name || id || '-';
}

function isWhiteEquivalentRow(row, date) {
  if (!row) return false;
  const whiteTypes = normalizeWhiteEquivalentTypes(appState?.settings?.config?.whiteEquivalentTypes || DEFAULT_CONFIG.whiteEquivalentTypes);
  if (whiteTypes.includes('white') && row.am === '白班') return true;
  if (whiteTypes.includes('white_micro') && row.am === '白班微') return true;
  if (whiteTypes.includes('festival_molecular') && isFestivalDay(date) && (row.am === '分子' || row.pm === '分子')) return true;
  return false;
}

function buildShiftTargetCounts(kind, staffList = STAFF, fallbackValue = 0) {
  const result = Object.fromEntries((staffList || []).map((person) => [person.id, fallbackValue]));
  const targets = appState?.settings?.shiftTargets || {};
  (staffList || []).forEach((person) => {
    const target = targets[person.id];
    if (!target) return;
    if (kind === 'white') result[person.id] = Math.max(0, Number(target.white ?? fallbackValue));
    if (kind === 'assist') result[person.id] = Math.max(0, Number(target.assist ?? fallbackValue));
    if (kind === 'middle') result[person.id] = Math.max(0, Number(target.middle ?? fallbackValue));
  });
  return result;
}

function isWhiteEquivalentAssigned(schedule, personId, date) {
  const row = getRow(schedule, personId, fmtDate(date));
  return isWhiteEquivalentRow(row, date);
}

function exceedsWhiteConsecutiveLimit(schedule, personId, dates, currentIndex) {
  const limit = Number((appState?.settings?.config?.maxConsecutiveWhiteDays ?? DEFAULT_CONFIG.maxConsecutiveWhiteDays) || 0);
  if (!limit || limit < 1) return false;
  let consecutive = 1;
  for (let i = currentIndex - 1; i >= 0; i -= 1) {
    if (!isWhiteEquivalentAssigned(schedule, personId, dates[i])) break;
    consecutive += 1;
  }
  for (let i = currentIndex + 1; i < dates.length; i += 1) {
    if (!isWhiteEquivalentAssigned(schedule, personId, dates[i])) break;
    consecutive += 1;
  }
  return consecutive > limit;
}

function chooseWhiteOverTargetFallback(eligibleIds, actualCounts, schedule, dates, currentIndex) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  const nonAdjacent = eligible.filter((id) => !exceedsWhiteConsecutiveLimit(schedule, id, dates, currentIndex));
  return chooseFair(nonAdjacent.length ? nonAdjacent : eligible, actualCounts || {});
}

function chooseFestivalWhiteSlotCandidate(slotType, order, startIndex, eligibleIds, whiteCounts, whiteExpected, extraCounts, schedule, dates, currentIndex) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  const nonAdjacent = eligible.filter((id) => !exceedsWhiteConsecutiveLimit(schedule, id, dates, currentIndex));
  const pool = nonAdjacent.length ? nonAdjacent : eligible;
  return [...pool].sort((a, b) => {
    const underA = (whiteCounts?.[a] || 0) < (whiteExpected?.[a] || 0) ? 1 : 0;
    const underB = (whiteCounts?.[b] || 0) < (whiteExpected?.[b] || 0) ? 1 : 0;
    if (underA !== underB) return underB - underA;
    const extraA = extraCounts?.[a] || 0;
    const extraB = extraCounts?.[b] || 0;
    if (extraA !== extraB) return extraA - extraB;
    const whiteA = whiteCounts?.[a] || 0;
    const whiteB = whiteCounts?.[b] || 0;
    if (whiteA !== whiteB) return whiteA - whiteB;
    const distA = getOrderDistance(order, startIndex, a);
    const distB = getOrderDistance(order, startIndex, b);
    if (distA !== distB) return distA - distB;
    if (slotType === 'molecular' || slotType === 'whiteMicro') {
      const skillCountA = STAFF_BY_ID[a]?.skills?.length || 0;
      const skillCountB = STAFF_BY_ID[b]?.skills?.length || 0;
      if (skillCountA !== skillCountB) return skillCountA - skillCountB;
    }
    return (STAFF_BY_ID[a]?.name || a).localeCompare(STAFF_BY_ID[b]?.name || b, "zh-Hans-CN");
  })[0];
}

function chooseFestivalPriorityCandidate(priorityOrder, eligibleIds, extraCounts, schedule, dates, currentIndex) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  const prioritized = (priorityOrder || []).filter((id) => eligible.includes(id));
  if (!prioritized.length) return null;
  return [...prioritized].sort((a, b) => {
    const extraA = extraCounts?.[a] || 0;
    const extraB = extraCounts?.[b] || 0;
    if (extraA !== extraB) return extraA - extraB;
    const idxA = priorityOrder.indexOf(a);
    const idxB = priorityOrder.indexOf(b);
    if (idxA !== idxB) return idxA - idxB;
    return (STAFF_BY_ID[a]?.name || a).localeCompare(STAFF_BY_ID[b]?.name || b, "zh-Hans-CN");
  })[0];
}

function getFestivalMolecularCandidateReasons(schedule, dateKey, date, ctx, assignedToday) {
  return FESTIVAL_MOLECULAR_ORDER.map((candidate) => {
    const name = STAFF_BY_ID[candidate]?.name || candidate;
    if (assignedToday?.has(candidate)) return `${name}：当天已占白班类`;
    if (!isShiftAllowed(candidate, 'white')) return `${name}：未开放白班`;
    if (!withinShiftLimit(candidate, 'white', ctx.counts?.white)) return `${name}：白班上限`;
    if (!isDateAllowed(candidate, date)) return `${name}：日期限制`;
    if (!canAssignSkill(candidate, '分子')) return `${name}：无分子资格`;
    const row = getRow(schedule, candidate, dateKey);
    if (!isWholeDayFree(row)) {
      const tags = [row?.am, row?.pm].filter(Boolean).join('/');
      return `${name}：已有排班${tags ? `(${tags})` : ''}`;
    }
    return `${name}：可选`;
  }).join('；');
}

function chooseWhiteCandidate(order, startIndex, eligibleIds, actualCounts, expectedCounts, schedule, dates, currentIndex) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  const underTarget = eligible.filter((id) => (actualCounts?.[id] || 0) < (expectedCounts?.[id] || 0));
  const underTargetNonAdjacent = underTarget.filter((id) => !exceedsWhiteConsecutiveLimit(schedule, id, dates, currentIndex));
  const eligibleNonAdjacent = eligible.filter((id) => !exceedsWhiteConsecutiveLimit(schedule, id, dates, currentIndex));
  const pool =
    underTargetNonAdjacent.length ? underTargetNonAdjacent :
    underTarget.length ? underTarget :
    eligibleNonAdjacent.length ? eligibleNonAdjacent :
    eligible;
  return chooseDeficitCandidate(order, startIndex, pool, actualCounts, expectedCounts);
}

function chooseWhiteStrictCandidate(order, startIndex, eligibleIds, actualCounts, expectedCounts, schedule, dates, currentIndex) {
  const eligible = (eligibleIds || []).filter((id) => STAFF_BY_ID[id]);
  if (!eligible.length) return null;
  const underTarget = eligible.filter((id) => (actualCounts?.[id] || 0) < (expectedCounts?.[id] || 0));
  if (!underTarget.length) return null;
  const underTargetNonAdjacent = underTarget.filter((id) => !exceedsWhiteConsecutiveLimit(schedule, id, dates, currentIndex));
  const pool = underTargetNonAdjacent.length ? underTargetNonAdjacent : underTarget;
  return chooseDeficitCandidate(order, startIndex, pool, actualCounts, expectedCounts);
}

const DAILY_COUNT_ROWS = [
  { label: '夜班人员', type: 'info', get: (schedule, key) => schedule.meta[key].night ? getPersonShort(schedule.meta[key].night) : '-' },
  { label: '白班人数', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '白班') },
  { label: '白班微人数', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '白班微') },
  { label: '副班人数', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '副班') },
  { label: '中班人数', get: (schedule, key) => countWhere(schedule, key, (row) => String(row.pm || '').includes('中班')) },
  { label: '微生物', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '微生物') },
  { label: '分子', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '分子') },
  { label: '体液', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '体液') },
  { label: '免疫', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '免疫') },
  { label: '生化', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '生化') },
  { label: '血液', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '血液') },
  { label: '前处理', get: (schedule, key) => countWhere(schedule, key, (row) => row.am === '前处理') },
  { label: '下午分子', get: (schedule, key) => countWhere(schedule, key, (row) => row.pm === '分子') },
  { label: '下午免', get: (schedule, key) => countWhere(schedule, key, (row) => row.pm === '免') },
  { label: '下午生', get: (schedule, key) => countWhere(schedule, key, (row) => row.pm === '生') },
  { label: '下午血', get: (schedule, key) => countWhere(schedule, key, (row) => row.pm === '血') },
  { label: '下午体', get: (schedule, key) => countWhere(schedule, key, (row) => row.pm === '体') },
  { label: '下午微', get: (schedule, key) => countWhere(schedule, key, (row) => row.pm === '微' || String(row.pm || '').includes('微生物')) },
];

function renderDailyCounts(schedule) {
  const dates = getMonthDates(schedule.month);
  let html = '<table class="summary-counts-table"><thead><tr>';
  html += '<th class="sticky">项目</th>';
  for (const date of dates) {
    const key = fmtDate(date);
    const cls = getDateCellClass(date);
    html += `<th class="${cls}"><div>${escapeHtml(key.slice(5))}</div><div class="muted">${escapeHtml(['周日','周一','周二','周三','周四','周五','周六'][date.getDay()])}</div></th>`;
  }
  html += '</tr></thead><tbody>';
  for (const rowDef of DAILY_COUNT_ROWS) {
    html += `<tr><td class="sticky"><strong>${escapeHtml(rowDef.label)}</strong></td>`;
    for (const date of dates) {
      const key = fmtDate(date);
      const cls = getDateCellClass(date);
      const value = rowDef.get(schedule, key);
      const display = rowDef.type === 'info' ? value : (value === 0 ? '-' : value);
      html += `<td class="${cls}">${escapeHtml(String(display))}</td>`;
    }
    html += '</tr>';
  }
  html += '</tbody></table>';
  document.getElementById('dailyCounts').innerHTML = html;
}

function getOrderShorts(order) {
  return order.map((id) => STAFF_BY_ID[id]?.short || id).join('→');
}

function getLatestAssignedShort(schedule, kind) {
  const dateKeys = getMonthDates(schedule.month).map((d) => fmtDate(d));
  for (let i = dateKeys.length - 1; i >= 0; i -= 1) {
    const key = dateKeys[i];
    if (kind === 'night' && schedule.meta[key].night) return STAFF_BY_ID[schedule.meta[key].night].short;
    if (kind === 'white' && (schedule.meta[key].white || []).length) {
      const arr = schedule.meta[key].white;
      return STAFF_BY_ID[arr[arr.length - 1]].short;
    }
    if (kind === 'assist' && (schedule.meta[key].assist || []).length) {
      const arr = schedule.meta[key].assist;
      return STAFF_BY_ID[arr[arr.length - 1]].short;
    }
    if (kind === 'middle') {
      const arr = getMiddleIdsForDate(schedule, key);
      if (arr.length) return STAFF_BY_ID[arr[arr.length - 1]].short;
    }
  }
  return '-';
}

function renderSequenceNotes() {}

  function renderAlerts(schedule) {
  const dates = getMonthDates(schedule.month);
  const cards = [];
  const festivalPlan = schedule.debug?.festivalWhitePlan?.plans || null;
  const targetShortfalls = buildTargetShortfallEntries(schedule);
  const whiteOverTarget = buildWhiteOverTargetEntries(schedule);
  if (festivalPlan && Object.keys(festivalPlan).length) {
    const rows = Object.entries(festivalPlan).map(([dateKey, row]) => {
      const molecular = row?.molecular ? (STAFF_BY_ID[row.molecular]?.name || row.molecular) : '未排';
      const whiteMicro = row?.whiteMicro ? (STAFF_BY_ID[row.whiteMicro]?.name || row.whiteMicro) : '未排';
      const white = (row?.white || []).map((id) => STAFF_BY_ID[id]?.name || id).join('、') || '未排';
      const diagnostics = (row?.diagnostics || []).join('、');
      const molecularDebug = (row?.debug?.molecular || []).join('；');
      const whiteMicroDebug = (row?.debug?.whiteMicro || []).join('；');
      return `<div class="badge">${escapeHtml(`${dateKey}：分子=${molecular}；白班微=${whiteMicro}；普通白班=${white}${diagnostics ? `；说明=${diagnostics}` : ''}${molecularDebug ? `；分子候选=${molecularDebug}` : ''}${whiteMicroDebug ? `；白班微候选=${whiteMicroDebug}` : ''}`)}</div>`;
    }).join('');
    cards.push(`
      <div class="alert-card">
        <div><strong>节假日特殊岗周期计划</strong></div>
        <div class="badges">${rows}</div>
      </div>
    `);
  }
  if (targetShortfalls.length) {
    cards.push(`
      <div class="alert-card">
        <div><strong>目标未满足说明</strong></div>
        <div class="badges">${targetShortfalls.map((item) => `<span class="badge">${escapeHtml(item.text)}</span>`).join('')}</div>
      </div>
    `);
  }
  if (whiteOverTarget.length) {
    cards.push(`
      <div class="alert-card">
        <div><strong>白班超排说明</strong></div>
        <div class="badges">${whiteOverTarget.map((item) => `<span class="badge">${escapeHtml(item.text)}</span>`).join('')}</div>
      </div>
    `);
  }
  for (const date of dates) {
    const key = fmtDate(date);
    const alerts = schedule.meta[key].alerts || [];
    if (!alerts.length) continue;
    cards.push(`
      <div class="alert-card">
        <div><strong>${escapeHtml(key)}</strong></div>
        <div class="badges">${alerts.map(a => `<span class="badge">${escapeHtml(a)}</span>`).join('')}</div>
      </div>
    `);
  }
  document.getElementById('alerts').innerHTML = `
    <div class="small-note" style="margin-bottom:8px">这里集中显示补休未落位、岗位缺口、锁定冲突和目标未满足说明，适合作为导出前的第一轮检查。</div>
    ${cards.length ? cards.join('') : '<div class="muted">当前没有缺口或冲突提示。</div>'}
  `;
}

function renderMeta(schedule) {
  const dates = getMonthDates(schedule.month);
  const items = [];
  for (const date of dates) {
    const key = fmtDate(date);
    const meta = schedule.meta[key];
    const night = meta.night ? STAFF_BY_ID[meta.night].name : '-';
    const white = (meta.white || []).map(id => STAFF_BY_ID[id].short).join('、') || '-';
    const whiteMicro = meta.whiteMicro ? STAFF_BY_ID[meta.whiteMicro].short : '-';
    const assist = (meta.assist || []).map(id => STAFF_BY_ID[id].short).join('、') || '-';
    const middle = getMiddleIdsForDate(schedule, key).map((id) => STAFF_BY_ID[id].short).join('、') || '-';
    const pendingWhite = (meta.pendingWhiteCompOff || []).map(id => STAFF_BY_ID[id].short).join('、') || '-';
    const pendingAssist = (meta.pendingAssistCompOff || []).map(id => STAFF_BY_ID[id].short).join('、') || '-';
    items.push(`
      <div class="meta-item">
        <div><strong>${escapeHtml(key)}</strong></div>
        <div class="muted">夜班：${escapeHtml(night)}</div>
        <div class="muted">白班：${escapeHtml(white)}</div>
        <div class="muted">白班微：${escapeHtml(whiteMicro)}</div>
        <div class="muted">副班：${escapeHtml(assist)}</div>
        <div class="muted">中班：${escapeHtml(middle)}</div>
        <div class="muted">待补白班休：${escapeHtml(pendingWhite)}</div>
        <div class="muted">待补副班休：${escapeHtml(pendingAssist)}</div>
      </div>
    `);
  }
  document.getElementById('meta').innerHTML = items.join('');
}

function isAssignedToShiftKind(row, date, kind) {
  if (!row) return false;
  if (kind === 'white') return isWhiteEquivalentRow(row, date);
  if (kind === 'assist') return row.am === '副班';
  if (kind === 'middle') return String(row.pm || '').includes('中班');
  return false;
}

function getShiftKindLimit(kind, rules) {
  if (kind === 'white') return Number(rules.maxWhite || 0);
  if (kind === 'assist') return Number(rules.maxAssist || 0);
  if (kind === 'middle') return Number(rules.maxMiddle || 0);
  return 0;
}

function buildTargetShortfallReason(schedule, kind, personId, target, actual, dates) {
  const rules = getSpecialRules(personId);
  const label = kind === 'white' ? '白班' : (kind === 'assist' ? '副班' : '中班');
  if (!isShiftAllowed(personId, kind)) return `${label}资格已关闭`;
  const pieces = [];
  const limit = getShiftKindLimit(kind, rules);
  if (limit > 0 && target > limit) pieces.push(`${label}上限仅${limit}`);
  if (rules.onlyWorkday) pieces.push('仅工作日可排');
  if (rules.onlyFestival) pieces.push('仅节假日可排');

  const counters = {
    rotation: 0,
    nightRelated: 0,
    lockedOther: 0,
    occupiedOther: 0,
  };

  for (const date of dates) {
    const key = fmtDate(date);
    const row = getRow(schedule, personId, key);
    if (!row) continue;
    if (isAssignedToShiftKind(row, date, kind)) continue;
    if (row.am === '轮转' && row.pm === '轮转') {
      counters.rotation += 1;
      continue;
    }
    if (
      row.am === '夜班' || row.pm === '夜班'
      || row.am === '夜休' || row.pm === '夜休'
      || String(row.am || '').endsWith('休')
      || String(row.pm || '').endsWith('休')
    ) {
      counters.nightRelated += 1;
      continue;
    }
    if ((row.lockAm || row.lockPm) && (!isBlank(row.am) || !isBlank(row.pm))) {
      counters.lockedOther += 1;
      continue;
    }
    if (!isBlank(row.am) || !isBlank(row.pm)) {
      counters.occupiedOther += 1;
    }
  }

  if (counters.rotation) pieces.push(`轮转占用${counters.rotation}天`);
  if (counters.nightRelated) pieces.push(`夜班/补休占用${counters.nightRelated}天`);
  if (counters.lockedOther) pieces.push(`已锁定其他内容${counters.lockedOther}天`);
  if (counters.occupiedOther) pieces.push(`已有其他排班${counters.occupiedOther}天`);
  if (!pieces.length) pieces.push('当前可排日期不足');
  return `目标${target}，实际${actual}，还差${Math.max(0, target - actual)}；原因：${pieces.join('、')}`;
}

function buildTargetShortfallEntries(schedule) {
  const dates = getMonthDates(schedule.month);
  const computeTargetActualCountsEarly = (kind) => {
    const counts = Object.fromEntries(STAFF.map((p) => [p.id, 0]));
    dates.forEach((date) => {
      const key = fmtDate(date);
      if (kind === 'white') {
        STAFF.forEach((person) => {
          const row = getRow(schedule, person.id, key);
          if (isWhiteEquivalentRow(row, date) && counts[person.id] != null) counts[person.id] += 1;
        });
      }
      if (kind === 'assist') {
        (schedule.meta[key]?.assist || []).forEach((id) => {
          if (counts[id] != null) counts[id] += 1;
        });
      }
      if (kind === 'middle') {
        getMiddleIdsForDate(schedule, key).forEach((id) => {
          if (counts[id] != null) counts[id] += 1;
        });
      }
    });
    return counts;
  };
  const definitions = [
    { kind: 'white', label: '白班', actual: computeTargetActualCountsEarly('white'), target: buildShiftTargetCounts('white') },
    { kind: 'assist', label: '副班', actual: computeTargetActualCountsEarly('assist'), target: buildShiftTargetCounts('assist') },
    { kind: 'middle', label: '中班', actual: computeTargetActualCountsEarly('middle'), target: buildShiftTargetCounts('middle') },
  ];
  const entries = [];
  definitions.forEach(({ kind, label, actual, target }) => {
    STAFF.forEach((person) => {
      const expected = Number(target?.[person.id] || 0);
      const done = Number(actual?.[person.id] || 0);
      if (expected <= done) return;
      entries.push({
        kind,
        label,
        personId: person.id,
        short: person.short,
        text: `${person.name}${label}未满足：${buildTargetShortfallReason(schedule, kind, person.id, expected, done, dates)}`,
      });
    });
  });
  return entries;
}

function buildWhiteOverTargetEntries(schedule) {
  const dates = getMonthDates(schedule.month);
  const targets = buildShiftTargetCounts('white');
  const actual = Object.fromEntries(STAFF.map((p) => [p.id, { total: 0, white: 0, whiteMicro: 0, festivalMolecular: 0, dates: [] }]));
  dates.forEach((date) => {
    const key = fmtDate(date);
    STAFF.forEach((person) => {
      const row = getRow(schedule, person.id, key);
      if (!row) return;
      let type = '';
      if (row.am === '白班') type = '白班';
      else if (row.am === '白班微') type = '白班微';
      else if (isFestivalDay(date) && (row.am === '分子' || row.pm === '分子')) type = '周末/节假日分子';
      if (!type) return;
      actual[person.id].total += 1;
      if (type === '白班') actual[person.id].white += 1;
      if (type === '白班微') actual[person.id].whiteMicro += 1;
      if (type === '周末/节假日分子') actual[person.id].festivalMolecular += 1;
      actual[person.id].dates.push(`${key.slice(5)}:${type}`);
    });
  });
  return STAFF
    .filter((person) => actual[person.id].total > Number(targets?.[person.id] || 0))
    .map((person) => {
      const row = actual[person.id];
      const target = Number(targets?.[person.id] || 0);
      const previewDates = row.dates.slice(0, 8).join('、');
      const extra = row.dates.length > 8 ? ` 等${row.dates.length}天` : '';
      return {
        personId: person.id,
        text: `${person.name}白班超排：目标${target}，实际${row.total}；其中白班${row.white}、白班微${row.whiteMicro}、周末/节假日分子${row.festivalMolecular}。日期：${previewDates}${extra}`,
      };
    });
}

function renderSelectedBox() {
  const el = document.getElementById('selectedBox');
  if (!el) return;
  if (!selectedCell || !currentSchedule) {
    el.innerHTML = '<div><strong>当前未选中格子</strong></div><div class="tip">先点排班表中的任意一个格子，再设置值和锁定。</div>';
    return;
  }
  const { personId, dateKey, part } = selectedCell;
  const row = getRow(currentSchedule, personId, dateKey);
  const value = row?.[part] || '（空白）';
  const locked = isLockedPart(row, part) ? '已锁定' : '未锁定';
  el.innerHTML = `
    <div><strong>${escapeHtml(STAFF_BY_ID[personId].name)}｜${escapeHtml(dateKey)}｜${part === 'am' ? '上午' : '下午'}</strong></div>
    <div class="tip">当前内容：${escapeHtml(value)} ｜ ${escapeHtml(locked)}</div>
  `;
}

function getSelectedButtonElement() {
  if (!selectedCell) return null;
  return document.querySelector(`.cell-btn[data-person="${selectedCell.personId}"][data-date="${selectedCell.dateKey}"][data-part="${selectedCell.part}"]`);
}

function positionCellPopover() {
  const pop = document.getElementById('cellPopover');
  if (!pop || pop.classList.contains('hidden') || !selectedCell) return;
  const btn = getSelectedButtonElement();
  if (!btn) return;
  const rect = btn.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  let left = rect.left;
  let top = rect.bottom + 6;
  if (left + popRect.width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - popRect.width - 12);
  if (top + popRect.height > window.innerHeight - 12) top = Math.max(12, rect.top - popRect.height - 6);
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function syncPopoverInputs() {
  if (!selectedCell || !currentSchedule) return;
  const row = getRow(currentSchedule, selectedCell.personId, selectedCell.dateKey);
  const value = row?.[selectedCell.part] || '';
  const select = document.getElementById('cellValueSelect');
  const custom = document.getElementById('cellCustomInput');
  const lock = document.getElementById('cellLockCheckbox');
  if (EDITABLE_OPTIONS.includes(value)) {
    select.value = value;
    custom.value = '';
  } else {
    select.value = '';
    custom.value = value;
  }
  lock.checked = isLockedPart(row, selectedCell.part);
  renderQuickValueButtons();
  renderSelectedBox();
}

function openCellPopover() {
  popoverOpen = true;
  const pop = document.getElementById('cellPopover');
  pop.classList.remove('hidden');
  syncPopoverInputs();
  requestAnimationFrame(positionCellPopover);
}

function closeCellPopover() {
  popoverOpen = false;
  const pop = document.getElementById('cellPopover');
  pop.classList.add('hidden');
}

function renderQuickValueButtons() {
  const el = document.getElementById('quickValueButtons');
  if (!el) return;
  const currentCustom = document.getElementById('cellCustomInput')?.value.trim() || '';
  const currentValue = currentCustom || document.getElementById('cellValueSelect')?.value || '';
  const quickValues = ['', '夜班', '夜休', '白班', '白班微', '副班', '中班', '轮转', '分子', '微生物', '体液', '前处理', '免疫', '生化', '血液', '免', '生', '血', '体', '微'];
  el.innerHTML = quickValues.map((value) => {
    const active = value === currentValue;
    const label = value || '空白';
    return `<button type="button" class="quick-btn ${active ? 'primary' : ''}" data-value="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
  }).join('');
}

function renderAll() {
  if (!currentSchedule) return;
  renderSummary(currentSchedule);
  renderTable(currentSchedule);
  renderDailyCounts(currentSchedule);
  renderSequenceNotes(currentSchedule);
  renderAlerts(currentSchedule);
  renderMeta(currentSchedule);
  renderSelectedBox();
  renderQuickValueButtons();
  if (popoverOpen && selectedCell) {
    document.getElementById('cellPopover').classList.remove('hidden');
    syncPopoverInputs();
    requestAnimationFrame(positionCellPopover);
  } else {
    document.getElementById('cellPopover').classList.add('hidden');
  }
}

function syncMonth(month, { forceGenerateIfMissing = true } = {}) {
  ensureWorkbench(month, forceGenerateIfMissing);
  currentSchedule = cloneSchedule(appState.workbenchByMonth[month]);
  appState.currentMonth = month;
  saveAppState();
  renderAll();
}

function applyValueToSelected({ wholeDay = false } = {}) {
  if (!selectedCell || !currentSchedule) return;
  const value = getSelectedValueInput();
  const shouldLock = !!document.getElementById('cellLockCheckbox').checked;
  const { personId, dateKey, part } = selectedCell;
  if (wholeDay) {
    setCell(currentSchedule, personId, dateKey, 'am', value, { force: true });
    setCell(currentSchedule, personId, dateKey, 'pm', value, { force: true });
    setLock(currentSchedule, personId, dateKey, 'am', shouldLock);
    setLock(currentSchedule, personId, dateKey, 'pm', shouldLock);
  } else {
    setCell(currentSchedule, personId, dateKey, part, value, { force: true });
    setLock(currentSchedule, personId, dateKey, part, shouldLock);
  }
  persistCurrentSchedule();
  renderAll();
}

function clearSelected({ wholeDay = false } = {}) {
  if (!selectedCell || !currentSchedule) return;
  const { personId, dateKey, part } = selectedCell;
  if (wholeDay) {
    setCell(currentSchedule, personId, dateKey, 'am', '', { force: true });
    setCell(currentSchedule, personId, dateKey, 'pm', '', { force: true });
  } else {
    setCell(currentSchedule, personId, dateKey, part, '', { force: true });
  }
  persistCurrentSchedule();
  renderAll();
}

function unlockSelected(wholeDay = false) {
  if (!selectedCell || !currentSchedule) return;
  const { personId, dateKey, part } = selectedCell;
  if (wholeDay) {
    setLock(currentSchedule, personId, dateKey, 'am', false);
    setLock(currentSchedule, personId, dateKey, 'pm', false);
  } else {
    setLock(currentSchedule, personId, dateKey, part, false);
  }
  persistCurrentSchedule();
  renderAll();
}

function clearUnlockedOnly() {
  const month = document.getElementById('monthInput').value || (currentSchedule?.month ?? '2026-05');
  const workbench = appState.workbenchByMonth[month] ? normalizeScheduleShape(appState.workbenchByMonth[month], month) : createEmptySchedule(month);
  currentSchedule = extractLockedSeed(workbench);
  currentSchedule = normalizeScheduleShape(currentSchedule, month);
  appState.workbenchByMonth[month] = cloneSchedule(currentSchedule);
  saveAppState();
  renderAll();
}

function regenerate() {
  const month = document.getElementById('monthInput').value || '2026-05';
  ensureWorkbench(month, false);
  const seed = extractLockedSeed(appState.workbenchByMonth[month] || createEmptySchedule(month));
  currentSchedule = generateSchedule(month, { seedSchedule: seed });
  appState.workbenchByMonth[month] = cloneSchedule(currentSchedule);
  appState.currentMonth = month;
  saveAppState();
  renderAll();
}

function exportCsv() {
  if (!currentSchedule) return;
  const csv = scheduleToCsv(currentSchedule);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `通用排班_${currentSchedule.month}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleTableClick(event) {
  const btn = event.target.closest('.cell-btn');
  if (!btn) return;
  selectedCell = { personId: btn.dataset.person, dateKey: btn.dataset.date, part: btn.dataset.part };
  openCellPopover();
  renderAll();
}

document.getElementById('scheduleTable').addEventListener('click', handleTableClick);
document.getElementById('generateBtn').addEventListener('click', regenerate);
document.getElementById('refreshBtn').addEventListener('click', () => syncMonth(document.getElementById('monthInput').value || '2026-05', { forceGenerateIfMissing: true }));
document.getElementById('exportBtn').addEventListener('click', exportCsv);
document.getElementById('clearUnlockedBtn').addEventListener('click', clearUnlockedOnly);
document.getElementById('monthInput').addEventListener('change', (e) => syncMonth(e.target.value || '2026-05', { forceGenerateIfMissing: true }));

document.getElementById('quickValueButtons').addEventListener('click', (event) => {
  const btn = event.target.closest('.quick-btn');
  if (!btn) return;
  document.getElementById('cellValueSelect').value = btn.dataset.value || '';
  document.getElementById('cellCustomInput').value = '';
  renderQuickValueButtons();
});

document.getElementById('cellValueSelect').addEventListener('change', () => {
  document.getElementById('cellCustomInput').value = '';
  renderQuickValueButtons();
});

document.getElementById('cellCustomInput').addEventListener('input', () => {
  renderQuickValueButtons();
});

document.getElementById('applyCurrentBtn').addEventListener('click', () => applyValueToSelected({ wholeDay: false }));
document.getElementById('applyWholeDayBtn').addEventListener('click', () => applyValueToSelected({ wholeDay: true }));
document.getElementById('clearCurrentBtn').addEventListener('click', () => clearSelected({ wholeDay: false }));
document.getElementById('clearWholeDayBtn').addEventListener('click', () => clearSelected({ wholeDay: true }));
document.getElementById('unlockCurrentBtn').addEventListener('click', () => unlockSelected(false));
document.getElementById('unlockWholeDayBtn').addEventListener('click', () => unlockSelected(true));
document.getElementById('closePopoverBtn').addEventListener('click', closeCellPopover);

document.addEventListener('click', (event) => {
  if (!popoverOpen) return;
  if (event.target.closest('#cellPopover') || event.target.closest('.cell-btn')) return;
  closeCellPopover();
});

window.addEventListener('resize', () => { if (popoverOpen) positionCellPopover(); });
document.querySelectorAll('.scroll').forEach((el) => {
  el.addEventListener('scroll', () => { if (popoverOpen) positionCellPopover(); }, { passive: true });
});

document.querySelectorAll('.tabbtn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabbtn').forEach(x => x.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-alerts').classList.toggle('hidden', btn.dataset.tab !== 'alerts');
    document.getElementById('tab-meta').classList.toggle('hidden', btn.dataset.tab !== 'meta');
    document.getElementById('tab-ledger').classList.toggle('hidden', btn.dataset.tab !== 'ledger');
  });
});

renderValueOptions();
renderQuickValueButtons();
const initialMonth = document.getElementById('monthInput').value || appState.currentMonth || '2026-05';
document.getElementById('monthInput').value = appState.currentMonth || initialMonth;
syncMonth(document.getElementById('monthInput').value || '2026-05', { forceGenerateIfMissing: true });

(function(){
  const deepClone = (obj) => JSON.parse(JSON.stringify(obj));
  const DEFAULT_SNAPSHOT = {
    staff: deepClone(STAFF),
    nightOrder: deepClone(NIGHT_ORDER),
    whiteOrder: deepClone(WHITE_ORDER),
    assistOrder: deepClone(ASSIST_ORDER),
    middleOrder: deepClone(MIDDLE_ORDER),
    whiteMicroPool: deepClone(WHITE_MICRO_POOL),
    festivalMolecularOrder: deepClone(FESTIVAL_MOLECULAR_ORDER),
    molecularMonthRotation: deepClone(MOLECULAR_MONTH_ROTATION),
    rotationWindows: deepClone(ROTATION_WINDOWS),
    holidays: Array.from(STATUTORY_HOLIDAYS_2026),
    adjustedWorkdays: Array.from(ADJUSTED_WORKDAYS_2026),
    config: deepClone(DEFAULT_CONFIG),
  };

  const ORIGINAL_GET_MONTH_DATES = getMonthDates;
  const RANGE_KEY_SEPARATOR = '__';
  let uiFeedbackState = {
    level: 'info',
    title: '已就绪',
    message: '可以开始设置范围、锁定已知安排，或直接生成当前范围排班。',
    action: '等待下一步操作',
  };

  function normalizeDateString(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '';
  }

  function countLockedCells(schedule) {
    if (!schedule) return 0;
    return STAFF.reduce((sum, person) => {
      return sum + getMonthDates(schedule.month).reduce((inner, date) => {
        const row = getRow(schedule, person.id, fmtDate(date));
        return inner + (row?.lockAm ? 1 : 0) + (row?.lockPm ? 1 : 0);
      }, 0);
    }, 0);
  }

  function countAlertItems(schedule) {
    if (!schedule?.meta) return 0;
    return Object.values(schedule.meta).reduce((sum, meta) => sum + ((meta?.alerts || []).length), 0);
  }

  function setUiFeedback(partial) {
    uiFeedbackState = { ...uiFeedbackState, ...partial };
  }

  function renderActionStatus() {
    const root = document.getElementById('actionStatus');
    if (!root) return;
    const schedule = currentSchedule;
    const rangeLabel = schedule ? escapeHtml(getRangeLabel(schedule)) : '尚未载入';
    const workflow = schedule ? getWorkflowState(schedule.month) : null;
    const currentStepTitle = workflow ? escapeHtml(WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '-') : '-';
    const alertCount = schedule ? countAlertItems(schedule) : 0;
    const lockedCount = schedule ? countLockedCells(schedule) : 0;
    const levelClass = uiFeedbackState.level === 'warn'
      ? 'ui-status-card warn'
      : uiFeedbackState.level === 'success'
        ? 'ui-status-card success'
        : 'ui-status-card';
    root.innerHTML = `
      <div class="${levelClass}">
        <div class="ui-status-main">
          <div class="ui-status-title">${escapeHtml(uiFeedbackState.title || '已就绪')}</div>
          <div class="small-note">${escapeHtml(uiFeedbackState.message || '')}</div>
        </div>
        <div class="ui-status-meta">
          <span class="badge">当前范围：${rangeLabel}</span>
          <span class="badge">当前步骤：${currentStepTitle}</span>
          <span class="badge">${alertCount > 0 ? `待检查 ${alertCount} 项` : '当前无冲突提示'}</span>
          <span class="badge">已锁定 ${lockedCount} 格</span>
          <span class="badge">${escapeHtml(uiFeedbackState.action || '等待下一步操作')}</span>
        </div>
      </div>
    `;
  }

  function makeRangeKey(startDate, endDate) {
    return `${startDate}${RANGE_KEY_SEPARATOR}${endDate}`;
  }

  function getEndOfMonth(monthStr) {
    const dates = ORIGINAL_GET_MONTH_DATES(monthStr);
    return dates.length ? fmtDate(dates[dates.length - 1]) : `${monthStr}-01`;
  }

  function parseRangeKey(rangeKey) {
    const raw = String(rangeKey || '').trim();
    if (/^\d{4}-\d{2}$/.test(raw)) {
      return {
        startDate: `${raw}-01`,
        endDate: getEndOfMonth(raw),
        key: makeRangeKey(`${raw}-01`, getEndOfMonth(raw)),
      };
    }
    if (raw.includes(RANGE_KEY_SEPARATOR)) {
      const [startDate, endDate] = raw.split(RANGE_KEY_SEPARATOR);
      const start = normalizeDateString(startDate);
      const end = normalizeDateString(endDate);
      if (start && end) {
        const s = start <= end ? start : end;
        const e = start <= end ? end : start;
        return { startDate: s, endDate: e, key: makeRangeKey(s, e) };
      }
    }
    return {
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      key: makeRangeKey('2026-05-01', '2026-05-31'),
    };
  }

  function getDatesForRange(startDate, endDate) {
    const dates = [];
    if (!startDate || !endDate) return dates;
    const cursor = new Date(startDate + 'T12:00:00');
    const end = new Date(endDate + 'T12:00:00');
    while (cursor <= end) {
      dates.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return dates;
  }

  getMonthDates = function(rangeOrMonthKey) {
    const parsed = parseRangeKey(rangeOrMonthKey);
    return getDatesForRange(parsed.startDate, parsed.endDate);
  };

  function getRangeLabel(schedule) {
    const parsed = parseRangeKey(schedule?.month || appState.currentMonth);
    return `${parsed.startDate} 至 ${parsed.endDate}`;
  }

  function slugifyId(name, shortValue) {
    const base = String(shortValue || name || '').trim();
    const ascii = base
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const seed = ascii || `p-${Date.now()}`;
    return `u_${seed}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function normalizeSkillList(raw) {
    return Array.from(new Set(String(raw || '')
      .split(/[，,、\s]+/)
      .map((x) => x.trim())
      .filter(Boolean)));
  }

  function normalizeDateList(raw) {
    return Array.from(new Set(String(raw || '')
      .split(/[，,\s]+/)
      .map((x) => x.trim())
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))));
  }

function formatRotationWindowsText(list) {
  return (list || []).map((item) => {
    const name = STAFF_BY_ID[item.out]?.name || item.out;
    return `${name} ${item.start} ${item.end}`;
  }).join('\n');
}

function buildDefaultShiftTargets(staffList) {
  const people = Array.isArray(staffList) && staffList.length ? staffList : STAFF;
  const whiteBase = [1, 2, 2, 1, 2, 1];
  const assistBase = [1, 1, 2, 1, 1, 2];
  const middleBase = [2, 2, 1, 2, 1, 2];
  const result = {};
  people.forEach((person, index) => {
    result[person.id] = {
      white: whiteBase[index % whiteBase.length],
      assist: assistBase[index % assistBase.length],
      middle: middleBase[index % middleBase.length],
    };
  });
  return result;
}

function normalizeShiftTargets(rawTargets, staffList) {
  const defaults = buildDefaultShiftTargets(staffList);
  const result = {};
  (staffList || []).forEach((person) => {
    const raw = rawTargets?.[person.id] || {};
    result[person.id] = {
      white: Math.max(0, Number(raw.white ?? defaults[person.id]?.white ?? 0)),
      assist: Math.max(0, Number(raw.assist ?? defaults[person.id]?.assist ?? 0)),
      middle: Math.max(0, Number(raw.middle ?? defaults[person.id]?.middle ?? 0)),
    };
  });
  return result;
}

function buildDefaultFestivalSpecialTargets(staffList) {
  const people = Array.isArray(staffList) && staffList.length ? staffList : STAFF;
  return Object.fromEntries(people.map((person) => [person.id, {
    molecular: 0,
    whiteMicro: 0,
  }]));
}

function normalizeFestivalSpecialTargets(rawTargets, staffList) {
  const defaults = buildDefaultFestivalSpecialTargets(staffList);
  const result = {};
  (staffList || []).forEach((person) => {
    const raw = rawTargets?.[person.id] || {};
    result[person.id] = {
      molecular: Math.max(0, Number(raw.molecular ?? defaults[person.id]?.molecular ?? 0)),
      whiteMicro: Math.max(0, Number(raw.whiteMicro ?? defaults[person.id]?.whiteMicro ?? 0)),
    };
  });
  return result;
}

  function parseRotationWindowText(raw, validIds) {
    const byName = Object.fromEntries(STAFF.map((p) => [p.name, p.id]));
    const byShort = Object.fromEntries(STAFF.map((p) => [p.short, p.id]));
    const result = String(raw || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^(\S+)\s+(\d{4}-\d{2}-\d{2})\s+(\d{4}-\d{2}-\d{2})$/);
        if (!match) return null;
        const token = match[1];
        const out = validIds.includes(token) ? token : (byName[token] || byShort[token] || '');
        if (!out) return null;
        return { out, start: match[2], end: match[3] };
      })
      .filter(Boolean);
    return normalizeRotationWindows(result, validIds);
  }

  function normalizeRotationWindows(list, validIds) {
    return Array.isArray(list) ? list
      .filter((x) => x && validIds.includes(x.out) && /^\d{4}-\d{2}-\d{2}$/.test(x.start) && /^\d{4}-\d{2}-\d{2}$/.test(x.end))
      .map((x) => ({ start: x.start, end: x.end, out: x.out })) : deepClone(DEFAULT_SNAPSHOT.rotationWindows);
  }

  function normalizeOrder(order, validIds, fallback) {
    const seen = new Set();
    const result = [];
    const src = Array.isArray(order) ? order : fallback;
    src.forEach((id) => {
      if (validIds.includes(id) && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    });
    validIds.forEach((id) => {
      if (!seen.has(id)) result.push(id);
    });
    return result;
  }

  function rotateToStart(order, startId) {
    if (!order.length) return [];
    const idx = order.indexOf(startId);
    if (idx < 0) return [...order];
    return [...order.slice(idx), ...order.slice(0, idx)];
  }

  function getDefaultSettings() {
    return {
      staff: deepClone(DEFAULT_SNAPSHOT.staff),
      orders: {
        night: deepClone(DEFAULT_SNAPSHOT.nightOrder),
        white: deepClone(DEFAULT_SNAPSHOT.whiteOrder),
        assist: deepClone(DEFAULT_SNAPSHOT.assistOrder),
        middle: deepClone(DEFAULT_SNAPSHOT.middleOrder),
      },
      startPointers: {
        night: DEFAULT_SNAPSHOT.nightOrder[0],
        white: DEFAULT_SNAPSHOT.whiteOrder[0],
        assist: DEFAULT_SNAPSHOT.assistOrder[0],
        middle: DEFAULT_SNAPSHOT.middleOrder[0],
      },
      whiteMicroPool: deepClone(DEFAULT_SNAPSHOT.whiteMicroPool),
      festivalMolecularOrder: deepClone(DEFAULT_SNAPSHOT.festivalMolecularOrder),
      molecularMonthRotation: deepClone(DEFAULT_SNAPSHOT.molecularMonthRotation),
      rotationWindows: deepClone(DEFAULT_SNAPSHOT.rotationWindows),
      holidays: deepClone(DEFAULT_SNAPSHOT.holidays),
      adjustedWorkdays: deepClone(DEFAULT_SNAPSHOT.adjustedWorkdays),
      config: deepClone(DEFAULT_SNAPSHOT.config),
      shiftTargets: normalizeShiftTargets({}, DEFAULT_SNAPSHOT.staff),
      festivalSpecialTargets: normalizeFestivalSpecialTargets({}, DEFAULT_SNAPSHOT.staff),
      advancedRulesJson: '',
    };
  }

  function normalizeSettings(raw) {
    const settings = raw && typeof raw === 'object' ? deepClone(raw) : getDefaultSettings();
    const staff = Array.isArray(settings.staff) ? settings.staff : [];
    const normalizedStaff = [];
    const seenIds = new Set();
    staff.forEach((person, idx) => {
      const name = String(person?.name || '').trim();
      const shortValue = String(person?.short || name.slice(0, 1) || '').trim();
      if (!name) return;
      let id = String(person?.id || '').trim();
      if (!id) id = slugifyId(name, shortValue || `p${idx + 1}`);
      if (seenIds.has(id)) id = `${id}_${idx + 1}`;
      seenIds.add(id);
      normalizedStaff.push({
        id,
        name,
        short: shortValue || name.slice(0, 1),
        skills: normalizeSkillList((person.skills || []).join ? (person.skills || []).join(' ') : person.skills),
        canNight: person?.canNight !== false,
        specialRules: normalizeSpecialRules(person?.specialRules),
      });
    });
    if (!normalizedStaff.length) return getDefaultSettings();

    const validIds = normalizedStaff.map((p) => p.id);
    const orders = settings.orders || {};
    const normalized = {
      staff: normalizedStaff,
      orders: {
        night: normalizeOrder(orders.night, validIds, DEFAULT_SNAPSHOT.nightOrder),
        white: normalizeOrder(orders.white, validIds, DEFAULT_SNAPSHOT.whiteOrder),
        assist: normalizeOrder(orders.assist, validIds, DEFAULT_SNAPSHOT.assistOrder),
        middle: normalizeOrder(orders.middle, validIds, DEFAULT_SNAPSHOT.middleOrder),
      },
      startPointers: {
        night: validIds.includes(settings.startPointers?.night) ? settings.startPointers.night : normalizeOrder(orders.night, validIds, DEFAULT_SNAPSHOT.nightOrder)[0],
        white: validIds.includes(settings.startPointers?.white) ? settings.startPointers.white : normalizeOrder(orders.white, validIds, DEFAULT_SNAPSHOT.whiteOrder)[0],
        assist: validIds.includes(settings.startPointers?.assist) ? settings.startPointers.assist : normalizeOrder(orders.assist, validIds, DEFAULT_SNAPSHOT.assistOrder)[0],
        middle: validIds.includes(settings.startPointers?.middle) ? settings.startPointers.middle : normalizeOrder(orders.middle, validIds, DEFAULT_SNAPSHOT.middleOrder)[0],
      },
      whiteMicroPool: (Array.isArray(settings.whiteMicroPool) ? settings.whiteMicroPool : DEFAULT_SNAPSHOT.whiteMicroPool).filter((id) => validIds.includes(id)),
      festivalMolecularOrder: (Array.isArray(settings.festivalMolecularOrder) ? settings.festivalMolecularOrder : DEFAULT_SNAPSHOT.festivalMolecularOrder).filter((id) => validIds.includes(id)),
      molecularMonthRotation: typeof settings.molecularMonthRotation === 'object' && settings.molecularMonthRotation ? settings.molecularMonthRotation : deepClone(DEFAULT_SNAPSHOT.molecularMonthRotation),
      rotationWindows: normalizeRotationWindows(settings.rotationWindows, validIds),
      holidays: normalizeDateList((Array.isArray(settings.holidays) ? settings.holidays : DEFAULT_SNAPSHOT.holidays).join(',')),
      adjustedWorkdays: normalizeDateList((Array.isArray(settings.adjustedWorkdays) ? settings.adjustedWorkdays : DEFAULT_SNAPSHOT.adjustedWorkdays).join(',')),
      config: {
        maxOffEquivalentPerDay: Number(settings.config?.maxOffEquivalentPerDay || DEFAULT_SNAPSHOT.config.maxOffEquivalentPerDay || 6),
        enableWhiteCompOffAutoPlacement: settings.config?.enableWhiteCompOffAutoPlacement !== false,
        whiteCompOffStrategy: ['nearest_workday', 'after_holiday', 'same_week'].includes(settings.config?.whiteCompOffStrategy) ? settings.config.whiteCompOffStrategy : 'nearest_workday',
        whiteEquivalentTypes: normalizeWhiteEquivalentTypes(settings.config?.whiteEquivalentTypes),
        enableFestivalMolecularSlot: !!settings.config?.enableFestivalMolecularSlot,
        strictWhiteTargetEnforcement: settings.config?.strictWhiteTargetEnforcement !== false,
        maxConsecutiveWhiteDays: Math.max(0, Number(settings.config?.maxConsecutiveWhiteDays ?? DEFAULT_SNAPSHOT.config.maxConsecutiveWhiteDays ?? 2)),
      },
      shiftTargets: normalizeShiftTargets(settings.shiftTargets, normalizedStaff),
      festivalSpecialTargets: normalizeFestivalSpecialTargets(settings.festivalSpecialTargets, normalizedStaff),
      advancedRulesJson: String(settings.advancedRulesJson || ''),
    };
    if (!normalized.whiteMicroPool.length) normalized.whiteMicroPool = normalized.staff.filter((p) => p.skills.includes('微生物')).map((p) => p.id).slice(0, 5);
    if (!normalized.festivalMolecularOrder.length) normalized.festivalMolecularOrder = normalized.staff.filter((p) => p.skills.includes('分子')).map((p) => p.id);
    return normalized;
  }

  function mergeAdvancedRules(settings) {
    const text = String(settings.advancedRulesJson || '').trim();
    if (!text) return settings;
    try {
      const parsed = JSON.parse(text);
      const merged = deepClone(settings);
      if (parsed.orders && typeof parsed.orders === 'object') merged.orders = { ...merged.orders, ...parsed.orders };
      if (parsed.startPointers && typeof parsed.startPointers === 'object') merged.startPointers = { ...merged.startPointers, ...parsed.startPointers };
      if (parsed.whiteMicroPool) merged.whiteMicroPool = parsed.whiteMicroPool;
      if (parsed.festivalMolecularOrder) merged.festivalMolecularOrder = parsed.festivalMolecularOrder;
      if (parsed.molecularMonthRotation) merged.molecularMonthRotation = parsed.molecularMonthRotation;
      if (parsed.rotationWindows) merged.rotationWindows = parsed.rotationWindows;
      if (parsed.holidays) merged.holidays = parsed.holidays;
      if (parsed.adjustedWorkdays) merged.adjustedWorkdays = parsed.adjustedWorkdays;
      if (parsed.config) merged.config = { ...merged.config, ...parsed.config };
      return normalizeSettings(merged);
    } catch (error) {
      alert('高级规则 JSON 解析失败：' + error.message);
      throw error;
    }
  }

  function mutateArray(target, values) {
    target.splice(0, target.length, ...values);
  }

  function replaceObjectContent(target, nextValues) {
    Object.keys(target).forEach((key) => delete target[key]);
    Object.entries(nextValues).forEach(([key, value]) => { target[key] = value; });
  }

  function applyRuntimeSettings(rawSettings) {
    const settings = mergeAdvancedRules(normalizeSettings(rawSettings));
    appState.settings = settings;
    if (!appState.nightQueueByMonth) appState.nightQueueByMonth = {};
    const validIds = settings.staff.map((p) => p.id);

    mutateArray(STAFF, settings.staff.map((person) => ({
      id: person.id,
      name: person.name,
      short: person.short,
      skills: [...person.skills],
      canNight: person.canNight !== false,
      specialRules: normalizeSpecialRules(person.specialRules),
    })));

    Object.keys(STAFF_BY_ID).forEach((key) => delete STAFF_BY_ID[key]);
    STAFF.forEach((person) => { STAFF_BY_ID[person.id] = person; });

    mutateArray(NIGHT_ORDER, rotateToStart(normalizeOrder(settings.orders.night, validIds, DEFAULT_SNAPSHOT.nightOrder), settings.startPointers.night));
    mutateArray(WHITE_ORDER, rotateToStart(normalizeOrder(settings.orders.white, validIds, DEFAULT_SNAPSHOT.whiteOrder), settings.startPointers.white));
    mutateArray(ASSIST_ORDER, rotateToStart(normalizeOrder(settings.orders.assist, validIds, DEFAULT_SNAPSHOT.assistOrder), settings.startPointers.assist));
    mutateArray(MIDDLE_ORDER, rotateToStart(normalizeOrder(settings.orders.middle, validIds, DEFAULT_SNAPSHOT.middleOrder), settings.startPointers.middle));
    mutateArray(WHITE_MICRO_POOL, settings.whiteMicroPool.filter((id) => validIds.includes(id)));
    mutateArray(FESTIVAL_MOLECULAR_ORDER, settings.festivalMolecularOrder.filter((id) => validIds.includes(id)));
    replaceObjectContent(MOLECULAR_MONTH_ROTATION, settings.molecularMonthRotation || {});
    mutateArray(ROTATION_WINDOWS, normalizeRotationWindows(settings.rotationWindows, validIds));
    STATUTORY_HOLIDAYS_2026.clear();
    settings.holidays.forEach((dateKey) => STATUTORY_HOLIDAYS_2026.add(dateKey));
    ADJUSTED_WORKDAYS_2026.clear();
    settings.adjustedWorkdays.forEach((dateKey) => ADJUSTED_WORKDAYS_2026.add(dateKey));
    DEFAULT_CONFIG.maxOffEquivalentPerDay = Number(settings.config.maxOffEquivalentPerDay || 6);
    DEFAULT_CONFIG.enableWhiteCompOffAutoPlacement = !!settings.config.enableWhiteCompOffAutoPlacement;
    DEFAULT_CONFIG.whiteCompOffStrategy = ['nearest_workday', 'after_holiday', 'same_week'].includes(settings.config.whiteCompOffStrategy) ? settings.config.whiteCompOffStrategy : 'nearest_workday';
    DEFAULT_CONFIG.whiteEquivalentTypes = normalizeWhiteEquivalentTypes(settings.config.whiteEquivalentTypes);
    DEFAULT_CONFIG.enableFestivalMolecularSlot = !!settings.config.enableFestivalMolecularSlot;
    DEFAULT_CONFIG.strictWhiteTargetEnforcement = settings.config.strictWhiteTargetEnforcement !== false;
    DEFAULT_CONFIG.maxConsecutiveWhiteDays = Math.max(0, Number(settings.config.maxConsecutiveWhiteDays ?? 2));
    Object.keys(appState.nightQueueByMonth).forEach((rangeKey) => normalizeNightQueueState(rangeKey));
    saveAppState();
  }

  function ensureEnhancedState() {
    if (!appState || typeof appState !== 'object') appState = { currentMonth: '2026-05', workbenchByMonth: {}, settings: getDefaultSettings(), nightQueueByMonth: {}, workflowByMonth: {} };
    if (!appState.workbenchByMonth) appState.workbenchByMonth = {};
    if (!appState.nightQueueByMonth) appState.nightQueueByMonth = {};
    if (!appState.workflowByMonth) appState.workflowByMonth = {};
    if (!appState.settingsUi) appState.settingsUi = {};
    if (!appState.settings) appState.settings = getDefaultSettings();
    if (!appState.settings.config) appState.settings.config = {};
    if (appState.settings.config.enableWhiteCompOffAutoPlacement !== true) {
      appState.settings.config.enableWhiteCompOffAutoPlacement = true;
    }
    if (appState.settings.config.enableFestivalMolecularSlot !== true) {
      appState.settings.config.enableFestivalMolecularSlot = true;
    }
    const parsed = parseRangeKey(appState.currentMonth || '2026-05');
    appState.currentMonth = parsed.key;
    saveAppState();
    applyRuntimeSettings(appState.settings);
  }

  function buildDynamicEditableOptions() {
    const skills = Array.from(new Set(STAFF.flatMap((p) => p.skills))).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
    return Array.from(new Set(['', '夜班', '夜休', '轮转', '白班', '白班微', '副班', ...skills, '中班', '免', '生', '血', '体', '微']));
  }

  renderValueOptions = function() {
    const select = document.getElementById('cellValueSelect');
    if (!select) return;
    const options = buildDynamicEditableOptions();
    select.innerHTML = options.map((value) => {
      const label = value || '（空白）';
      return `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
    }).join('');
  };

  renderQuickValueButtons = function() {
    const el = document.getElementById('quickValueButtons');
    if (!el) return;
    const currentCustom = document.getElementById('cellCustomInput')?.value.trim() || '';
    const currentValue = currentCustom || document.getElementById('cellValueSelect')?.value || '';
    const quickValues = buildDynamicEditableOptions().slice(0, 24);
    el.innerHTML = quickValues.map((value) => {
      const active = value === currentValue;
      const label = value || '空白';
      return `<button type="button" class="quick-btn ${active ? 'primary' : ''}" data-value="${escapeHtml(value)}" onclick="applyQuickValue(${JSON.stringify(value).replace(/"/g, '&quot;')})">${escapeHtml(label)}</button>`;
    }).join('');
  };

  markNight = function(schedule, ctx) {
    const rangeKey = schedule.month || ctx.month;
    const state = normalizeNightQueueState(rangeKey);
    const sequence = getNightSequence(rangeKey);
    const order = (state.order && state.order.length ? state.order : NIGHT_ORDER).filter((id) => STAFF_BY_ID[id]);
    for (let i = 0; i < ctx.dates.length; i += 1) {
      const date = ctx.dates[i];
      const dateKey = fmtDate(date);
      const lockedNightId = schedule.meta[dateKey].night || '';
      const preferredId = lockedNightId || sequence[i] || '';
      const rotatedOrder = preferredId && order.includes(preferredId)
        ? rotateToStart(order, preferredId)
        : (preferredId ? [preferredId, ...order.filter((id) => id !== preferredId)] : [...order]);

      let personId = '';
      for (const candidate of rotatedOrder) {
        if (!candidate) continue;
        if (!STAFF_BY_ID[candidate] || STAFF_BY_ID[candidate].canNight === false) continue;
        if (!isDateAllowed(candidate, date)) continue;
        const row = getRow(schedule, candidate, dateKey);
        const alreadyNight = row?.am === '夜班' && row?.pm === '夜班';
        const alreadyCounted = alreadyNight && schedule.meta[dateKey].night === candidate;
        if (!alreadyCounted && !withinShiftLimit(candidate, 'night', ctx.counts?.night)) continue;
        if (!canTakeWholeDayUnlockedAssignment(row)) continue;
        personId = candidate;
        break;
      }

      if (!personId) {
        pushAlert(schedule, dateKey, '夜班未排出');
        continue;
      }

      schedule.meta[dateKey].night = personId;
      const row = getRow(schedule, personId, dateKey);
      const alreadyNight = row?.am === '夜班' && row?.pm === '夜班';
      if (!alreadyNight) {
        setCell(schedule, personId, dateKey, 'am', '夜班', { force: true });
        setCell(schedule, personId, dateKey, 'pm', '夜班', { force: true });
        setCell(schedule, personId, dateKey, 'note', '夜班', { force: true });
        increment(ctx.counts.night, personId);
      }
      if (preferredId && personId !== preferredId) {
        logDebug(schedule, dateKey, `夜班改派=${STAFF_BY_ID[preferredId]?.name || preferredId}->${STAFF_BY_ID[personId]?.name || personId}`);
      } else {
        logDebug(schedule, dateKey, `夜班(队列)=${STAFF_BY_ID[personId]?.name || personId}`);
      }
      const nextDate = ctx.dates[i + 1];
      if (nextDate) applyNightRest(schedule, personId, fmtDate(nextDate));
    }
  };

  fillMorningRoles = function(schedule, ctx) {
    for (const date of ctx.dates) {
      if (!isWorkday(date) || isFestivalDay(date)) continue;
      const dateKey = fmtDate(date);
      const monthKey = dateKey.slice(0, 7);
      const monthMolecularTeacher = MOLECULAR_MONTH_ROTATION[monthKey] || 'staff14';
      const isTuesdayOrPreFestival = date.getDay() === 2 || isPreFestivalWorkday(date, ctx.dates);

      if (countMorningSkill(schedule, dateKey, '免疫') < 1) {
        const immunePriority = ['staff06', 'staff17', 'staff12'].find((id) => STAFF_BY_ID[id] && isDateAllowed(id, date) && isMorningAssignableRow(getRow(schedule, id, dateKey)) && canAssignSkill(id, '免疫'));
        if (immunePriority) setCell(schedule, immunePriority, dateKey, 'am', '免疫');
      }
      if (countMorningSkill(schedule, dateKey, '生化') < 1) {
        const chemistryPriority = ['staff10', 'staff03', 'staff07'].find((id) => STAFF_BY_ID[id] && isDateAllowed(id, date) && isMorningAssignableRow(getRow(schedule, id, dateKey)) && canAssignSkill(id, '生化'));
        if (chemistryPriority) setCell(schedule, chemistryPriority, dateKey, 'am', '生化');
      }
      if (countMorningSkill(schedule, dateKey, '微生物') < 2) {
        const microPriority = ['staff04', 'staff01'].find((id) => STAFF_BY_ID[id] && isDateAllowed(id, date) && isMorningAssignableRow(getRow(schedule, id, dateKey)) && canAssignSkill(id, '微生物'));
        if (microPriority) {
          setCell(schedule, microPriority, dateKey, 'am', '微生物');
          increment(ctx.counts.micro, microPriority);
        }
      }
      if (countMorningSkill(schedule, dateKey, '前处理') < 2 && isTuesdayOrPreFestival) {
        const prePriority = ['staff02', 'staff07', 'staff09', 'staff11'].find((id) => STAFF_BY_ID[id] && morningCandidates(schedule, dateKey, '前处理').includes(id));
        if (prePriority) {
          setCell(schedule, prePriority, dateKey, 'am', '前处理');
          increment(ctx.counts.pre, prePriority);
        }
      }
      if (countMorningSkill(schedule, dateKey, '血液') < 1) {
        const bloodOrder = isTuesdayOrPreFestival ? ['staff11', 'staff15', 'staff16', 'staff02'] : ['staff02', 'staff11', 'staff15', 'staff16'];
        const bloodPriority = bloodOrder.find((id) => STAFF_BY_ID[id] && isDateAllowed(id, date) && isMorningAssignableRow(getRow(schedule, id, dateKey)) && canAssignSkill(id, '血液'));
        if (bloodPriority) setCell(schedule, bloodPriority, dateKey, 'am', '血液');
      }

      const fixedMolecularIds = [...new Set(['staff05', monthMolecularTeacher])].filter((id) => STAFF_BY_ID[id]);
      for (const personId of fixedMolecularIds) {
        if (countMorningSkill(schedule, dateKey, '分子') >= 2) break;
        if (!isDateAllowed(personId, date) || !canAssignSkill(personId, '分子')) continue;
        const row = getRow(schedule, personId, dateKey);
        if (row.am === '分子' && row.pm === '分子') continue;
        bindMolecularDay(schedule, personId, dateKey, ctx.counts.molecular);
      }
      const morningNeeds = [
        ['微生物', 2],
        ['分子', 2],
        ['体液', 3],
        ['免疫', 1],
        ['生化', 1],
        ['血液', 1],
        ['前处理', 2],
      ];
      for (const [skill, required] of morningNeeds) {
        const already = STAFF.filter((p) => getRow(schedule, p.id, dateKey).am === skill).map((p) => p.id);
        let remaining = required - already.length;
        while (remaining > 0) {
          let chosen = null;
          if (skill === '分子') {
            const candidates = STAFF.map((p) => p.id)
              .filter((id) => canAssignSkill(id, '分子'))
              .filter((id) => isDateAllowed(id, date))
              .filter((id) => {
                const row = getRow(schedule, id, dateKey);
                if (!row) return false;
                if (row.am && row.am !== '分子') return false;
                if (row.pm && row.pm !== '分子') return false;
                if (isBlank(row.am) && row.lockAm) return false;
                if (isBlank(row.pm) && row.lockPm) return false;
                return true;
              });
            chosen = chooseFair(candidates, ctx.counts.molecular);
            if (!chosen || !bindMolecularDay(schedule, chosen, dateKey, ctx.counts.molecular)) {
              chosen = tryReassignUnlockedMorningForSkill(schedule, ctx, date, dateKey, skill);
              if (!chosen) {
                pushAlert(schedule, dateKey, `上午分子缺${remaining}人`);
                break;
              }
            }
          } else {
            const candidates = morningCandidates(schedule, dateKey, skill);
            if (skill === '微生物') chosen = chooseFair(candidates, ctx.counts.micro);
            else if (skill === '体液') chosen = chooseFair(candidates, ctx.counts.fluid);
            else if (skill === '前处理') chosen = chooseFair(candidates, ctx.counts.pre);
            else chosen = candidates[0] || null;
            if (!chosen) {
              chosen = tryReassignUnlockedMorningForSkill(schedule, ctx, date, dateKey, skill);
              if (!chosen) {
                pushAlert(schedule, dateKey, `上午${skill}缺${remaining}人`);
                break;
              }
            }
            if (getRow(schedule, chosen, dateKey)?.am !== skill) {
              setCell(schedule, chosen, dateKey, 'am', skill);
              if (skill === '微生物') increment(ctx.counts.micro, chosen);
              if (skill === '体液') increment(ctx.counts.fluid, chosen);
              if (skill === '前处理') increment(ctx.counts.pre, chosen);
            }
          }
          remaining -= 1;
        }
      }
    }
  };

  function buildSupportedRulesHint() {
    return `支持键：orders, startPointers, whiteMicroPool, festivalMolecularOrder, molecularMonthRotation, rotationWindows, holidays, adjustedWorkdays, config, shiftTargets, festivalSpecialTargets`;
  }

  function renderSettingsPanel() {
    const root = document.getElementById('settingsPanel');
    if (!root) return;
    const settings = appState.settings;
    const staffRows = settings.staff.map((person, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><input class="staff-input" data-index="${idx}" data-field="name" value="${escapeHtml(person.name)}" /></td>
        <td><input class="staff-input" data-index="${idx}" data-field="short" value="${escapeHtml(person.short)}" style="width:72px" /></td>
        <td><input class="staff-input" data-index="${idx}" data-field="skills" value="${escapeHtml((person.skills || []).join('、'))}" /></td>
        <td><label><input type="checkbox" class="staff-check" data-index="${idx}" data-field="canNight" ${person.canNight ? 'checked' : ''}/> 夜班</label></td>
        <td><button type="button" class="remove-staff-btn" data-index="${idx}">删除</button></td>
      </tr>
    `).join('');

    const targetRows = settings.staff.map((person, idx) => {
      const target = settings.shiftTargets?.[person.id] || { white: 0, assist: 0, middle: 0 };
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(person.name)}</td>
          <td>${escapeHtml(person.short)}</td>
          <td><input class="target-input" data-person-id="${person.id}" data-target-field="white" type="number" min="0" value="${target.white}" /></td>
          <td><input class="target-input" data-person-id="${person.id}" data-target-field="assist" type="number" min="0" value="${target.assist}" /></td>
          <td><input class="target-input" data-person-id="${person.id}" data-target-field="middle" type="number" min="0" value="${target.middle}" /></td>
        </tr>
      `;
    }).join('');

    const bulkWhite = Number(appState.settingsUi?.bulkTargetDraft?.white ?? 3);
    const bulkAssist = Number(appState.settingsUi?.bulkTargetDraft?.assist ?? 1);
    const bulkMiddle = Number(appState.settingsUi?.bulkTargetDraft?.middle ?? 2);
    const bulkFestivalMolecular = Number(appState.settingsUi?.bulkFestivalSpecialDraft?.molecular ?? 0);
    const bulkFestivalWhiteMicro = Number(appState.settingsUi?.bulkFestivalSpecialDraft?.whiteMicro ?? 0);
    const molecularRotationCount = Object.keys(settings.molecularMonthRotation || {}).length;
    const rotationWindowCount = Array.isArray(settings.rotationWindows) ? settings.rotationWindows.length : 0;

    const onlyCustomized = !!appState.settingsUi?.specialRulesOnlyCustomized;
    const visibleStaff = settings.staff.filter((person) => !onlyCustomized || !isDefaultSpecialRules(person.specialRules));
    const specialRuleRows = visibleStaff.map((person, idx) => {
      const rules = normalizeSpecialRules(person.specialRules);
      const summary = formatSpecialRuleSummary(rules);
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(person.name)}</td>
          <td>${escapeHtml(person.short)}</td>
          <td title="${escapeHtml(summary)}">${escapeHtml(summary)}</td>
          <td><label><input class="special-rule-check" data-person-id="${person.id}" data-rule-field="allowWhite" type="checkbox" ${rules.allowWhite ? 'checked' : ''} /> 白班</label></td>
          <td><label><input class="special-rule-check" data-person-id="${person.id}" data-rule-field="allowAssist" type="checkbox" ${rules.allowAssist ? 'checked' : ''} /> 副班</label></td>
          <td><label><input class="special-rule-check" data-person-id="${person.id}" data-rule-field="allowMiddle" type="checkbox" ${rules.allowMiddle ? 'checked' : ''} /> 中班</label></td>
          <td><label><input class="special-rule-check" data-person-id="${person.id}" data-rule-field="onlyWorkday" type="checkbox" ${rules.onlyWorkday ? 'checked' : ''} /> 工作日</label></td>
          <td><label><input class="special-rule-check" data-person-id="${person.id}" data-rule-field="onlyFestival" type="checkbox" ${rules.onlyFestival ? 'checked' : ''} /> 节假日</label></td>
          <td><input class="special-rule-text" data-person-id="${person.id}" data-rule-field="forbiddenSkills" value="${escapeHtml((rules.forbiddenSkills || []).join('、'))}" placeholder="禁排岗位" /></td>
          <td><input class="special-rule-input" data-person-id="${person.id}" data-rule-field="maxNight" type="number" min="0" value="${rules.maxNight}" /></td>
          <td><input class="special-rule-input" data-person-id="${person.id}" data-rule-field="maxWhite" type="number" min="0" value="${rules.maxWhite}" /></td>
          <td><input class="special-rule-input" data-person-id="${person.id}" data-rule-field="maxAssist" type="number" min="0" value="${rules.maxAssist}" /></td>
          <td><input class="special-rule-input" data-person-id="${person.id}" data-rule-field="maxMiddle" type="number" min="0" value="${rules.maxMiddle}" /></td>
          <td><button type="button" class="reset-special-rule-btn" data-person-id="${person.id}">恢复默认</button></td>
        </tr>
      `;
    }).join('');

    const festivalSpecialRows = settings.staff.map((person, idx) => {
      const target = settings.festivalSpecialTargets?.[person.id] || { molecular: 0, whiteMicro: 0 };
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(person.name)}</td>
          <td>${escapeHtml(person.short)}</td>
          <td><input class="festival-special-target-input" data-person-id="${person.id}" data-special-target-field="molecular" type="number" min="0" value="${target.molecular}" /></td>
          <td><input class="festival-special-target-input" data-person-id="${person.id}" data-special-target-field="whiteMicro" type="number" min="0" value="${target.whiteMicro}" /></td>
        </tr>
      `;
    }).join('');

    root.innerHTML = `
      <h3 style="margin-top:0">1. 排班参数准备</h3>
      <p class="note">先确认人员、目标数、特殊规则和轮转参数，再进入夜班顺序和自动排班步骤。</p>
      <div class="subtabs" data-subtab-group="settings">
        <button type="button" class="subtabbtn active" data-subtab-group="settings" data-subtab="staff">人员</button>
        <button type="button" class="subtabbtn" data-subtab-group="settings" data-subtab="targets">目标数</button>
        <button type="button" class="subtabbtn" data-subtab-group="settings" data-subtab="special">特殊规则</button>
        <button type="button" class="subtabbtn" data-subtab-group="settings" data-subtab="festival">节假日配额</button>
        <button type="button" class="subtabbtn" data-subtab-group="settings" data-subtab="rules">规则与轮转</button>
      </div>

      <div class="subtab-panel" data-subtab-group="settings" data-subtab-panel="staff">
        <h4 style="margin:0 0 8px">人员与职责</h4>
        <p class="note">可直接增减人员、修改代号、技能职责和能否值夜班。</p>
        <div class="scroll settings-scroll">
          <table class="settings-table">
            <thead><tr><th>#</th><th>姓名</th><th>代号</th><th>职责/可上岗位</th><th>夜班</th><th>操作</th></tr></thead>
            <tbody>${staffRows}</tbody>
          </table>
        </div>
        <div class="add-person-box">
          <h4 style="margin:0 0 8px">新增人员</h4>
          <div class="add-person-grid">
            <input id="newPersonName" placeholder="姓名" />
            <input id="newPersonShort" placeholder="代号" />
            <input id="newPersonSkills" placeholder="技能，如：分子、体液" />
            <label class="checkbox-line"><input id="newPersonCanNight" type="checkbox" checked /> 可值夜班</label>
          </div>
          <div style="margin-top:10px"><button id="addPersonBtn" type="button">添加人员</button></div>
        </div>
      </div>

      <div class="subtab-panel hidden" data-subtab-group="settings" data-subtab-panel="targets">
        <h4 style="margin:0 0 8px">本周期轮次目标数</h4>
        <p class="small-note">系统先给默认值，你只需要改特殊人员。白班/副班/中班会优先按这里的目标数去排。</p>
        <div class="settings-grid-2" style="margin-bottom:10px">
          <div class="field"><label>批量设白班目标</label><div class="night-inline-actions"><input id="bulkWhiteTargetInput" type="number" min="0" value="${bulkWhite}" /><button id="applyBulkWhiteTargetBtn" type="button">全部设为这个数</button></div></div>
          <div class="field"><label>批量设副班目标</label><div class="night-inline-actions"><input id="bulkAssistTargetInput" type="number" min="0" value="${bulkAssist}" /><button id="applyBulkAssistTargetBtn" type="button">全部设为这个数</button></div></div>
          <div class="field"><label>批量设中班目标</label><div class="night-inline-actions"><input id="bulkMiddleTargetInput" type="number" min="0" value="${bulkMiddle}" /><button id="applyBulkMiddleTargetBtn" type="button">全部设为这个数</button></div></div>
          <div class="field"><label>快捷说明</label><div class="small-note">先批量设一个默认值，再改少数特殊人，会比逐个输入快很多。</div></div>
        </div>
        <div class="scroll settings-scroll">
          <table class="settings-table">
            <thead><tr><th>#</th><th>姓名</th><th>代号</th><th>白班目标</th><th>副班目标</th><th>中班目标</th></tr></thead>
            <tbody>${targetRows}</tbody>
          </table>
        </div>
      </div>

      <div class="subtab-panel hidden" data-subtab-group="settings" data-subtab-panel="special">
        <h4 style="margin:0 0 8px">特殊人员规则</h4>
        <div class="settings-actions-row" style="margin-bottom:8px">
          <label class="checkbox-line"><input id="specialRulesOnlyCustomizedInput" type="checkbox" ${onlyCustomized ? 'checked' : ''} /> 只看已设置特殊规则的人</label>
        </div>
        <p class="small-note">勾选或取消某类班次资格，或设置本周期上限。0 表示不限制。</p>
        <div class="scroll settings-scroll">
          <table class="settings-table">
            <thead><tr><th>#</th><th>姓名</th><th>代号</th><th>规则摘要</th><th>可白班</th><th>可副班</th><th>可中班</th><th>仅工作日</th><th>仅节假日</th><th>禁排岗位</th><th>夜班上限</th><th>白班上限</th><th>副班上限</th><th>中班上限</th><th>操作</th></tr></thead>
            <tbody>${specialRuleRows || '<tr><td colspan="15" class="muted">当前没有已设置特殊规则的人员</td></tr>'}</tbody>
          </table>
        </div>
      </div>

      <div class="subtab-panel hidden" data-subtab-group="settings" data-subtab-panel="festival">
        <h4 style="margin:0 0 8px">节假日特殊岗配额</h4>
        <p class="small-note">先定整轮节假日分子和白班微各人要上几个。后面引擎会先按这些配额做整周期规划。</p>
        <div class="settings-grid-2" style="margin-bottom:10px">
          <div class="field"><label>批量设节假日分子配额</label><div class="night-inline-actions"><input id="bulkFestivalMolecularInput" type="number" min="0" value="${bulkFestivalMolecular}" /><button id="applyBulkFestivalMolecularBtn" type="button">全部设为这个数</button></div></div>
          <div class="field"><label>批量设白班微配额</label><div class="night-inline-actions"><input id="bulkFestivalWhiteMicroInput" type="number" min="0" value="${bulkFestivalWhiteMicro}" /><button id="applyBulkFestivalWhiteMicroBtn" type="button">全部设为这个数</button></div></div>
        </div>
        <div class="scroll settings-scroll">
          <table class="settings-table">
            <thead><tr><th>#</th><th>姓名</th><th>代号</th><th>节假日分子配额</th><th>白班微配额</th></tr></thead>
            <tbody>${festivalSpecialRows}</tbody>
          </table>
        </div>
      </div>

      <div class="subtab-panel hidden" data-subtab-group="settings" data-subtab-panel="rules">
        <h4 style="margin:0 0 8px">规则与轮转</h4>
        <div class="field"><label>日期范围</label><div class="small-note">现在支持跨月排班，例如 2026-04-27 到 2026-05-31。</div></div>
        <div class="settings-grid-2">
          <div class="field"><label>同日休息相关人数上限</label><input id="maxOffInput" type="number" min="1" max="20" value="${escapeHtml(settings.config.maxOffEquivalentPerDay)}" /></div>
          <div class="field"><label>白班补休落位策略</label><select id="whiteCompOffStrategyInput"><option value="nearest_workday" ${settings.config.whiteCompOffStrategy === 'nearest_workday' ? 'selected' : ''}>优先最近工作日</option><option value="after_holiday" ${settings.config.whiteCompOffStrategy === 'after_holiday' ? 'selected' : ''}>优先节后工作日</option><option value="same_week" ${settings.config.whiteCompOffStrategy === 'same_week' ? 'selected' : ''}>优先本周内工作日</option></select></div>
          <div class="field"><label>算作白班的班次</label><div class="settings-grid-2"><label class="checkbox-line"><input id="whiteEquivalentWhiteInput" type="checkbox" ${settings.config.whiteEquivalentTypes?.includes('white') ? 'checked' : ''} /> 白班</label><label class="checkbox-line"><input id="whiteEquivalentWhiteMicroInput" type="checkbox" ${settings.config.whiteEquivalentTypes?.includes('white_micro') ? 'checked' : ''} /> 白班微</label><label class="checkbox-line"><input id="whiteEquivalentFestivalMolecularInput" type="checkbox" ${settings.config.whiteEquivalentTypes?.includes('festival_molecular') ? 'checked' : ''} /> 周末/节假日分子</label></div></div>
          <div class="field"><label>白班连续天数上限（0=不限制）</label><input id="maxConsecutiveWhiteInput" type="number" min="0" max="31" value="${escapeHtml(settings.config.maxConsecutiveWhiteDays)}" /></div>
          <div class="field"><label>白班微可选人员（姓名/代号/ID，逗号分隔）</label><input id="whiteMicroPoolInput" value="${escapeHtml((settings.whiteMicroPool || []).map((id) => STAFF_BY_ID[id]?.name || id).join('、'))}" /></div>
          <div class="field"><label>节假日分子可选人员（姓名/代号/ID，逗号分隔）</label><input id="festivalMolecularOrderInput" value="${escapeHtml((settings.festivalMolecularOrder || []).map((id) => STAFF_BY_ID[id]?.name || id).join('、'))}" /></div>
        </div>
        <div class="add-person-box">
          <h4 style="margin:0 0 8px">规则开关中心</h4>
          <div class="settings-grid-2">
            <label class="checkbox-line"><input id="enableWhiteCompOffAutoPlacementInput" type="checkbox" ${settings.config.enableWhiteCompOffAutoPlacement ? 'checked' : ''} /> 白班补休自动落位</label>
            <label class="checkbox-line"><input id="enableFestivalMolecularSlotInput" type="checkbox" ${settings.config.enableFestivalMolecularSlot ? 'checked' : ''} /> 周末/节假日启用全天分子岗</label>
            <label class="checkbox-line"><input id="strictWhiteTargetEnforcementInput" type="checkbox" ${settings.config.strictWhiteTargetEnforcement !== false ? 'checked' : ''} /> 白班严格遵守目标数</label>
          </div>
        </div>
        <div class="config-editor-grid">
          <div class="config-editor-card">
            <div class="config-editor-head">
              <div>
                <div class="config-editor-title">月份分子轮转</div>
                <div class="small-note">按 <code>YYYY-MM</code> 对应负责人，适合维护每月固定轮转安排。</div>
              </div>
              <div class="badges">
                <span class="badge status-accent">JSON</span>
                <span class="badge">${molecularRotationCount} 个配置月</span>
              </div>
            </div>
            <div class="config-editor-help">示例：<code>"2026-05": "staff16"</code></div>
            <textarea id="molecularRotationInput" class="config-editor-input config-editor-code" rows="7">${escapeHtml(JSON.stringify(settings.molecularMonthRotation, null, 2))}</textarea>
          </div>
          <div class="config-editor-card">
            <div class="config-editor-head">
              <div>
                <div class="config-editor-title">轮转窗口</div>
                <div class="small-note">每行一条，格式为“姓名 开始日期 结束日期”，适合批量维护轮转时段。</div>
              </div>
              <div class="badges">
                <span class="badge">文本清单</span>
                <span class="badge">${rotationWindowCount} 条窗口</span>
              </div>
            </div>
            <div class="config-editor-help">示例：<code>成员13 2026-04-13 2026-05-10</code></div>
            <textarea id="rotationWindowsInput" class="config-editor-input config-editor-list" rows="7" placeholder="例如：成员13 2026-05-01 2026-05-11">${escapeHtml(formatRotationWindowsText(settings.rotationWindows || []))}</textarea>
          </div>
        </div>
        <div class="add-person-box">
          <h4 style="margin:0 0 8px">快速添加轮转</h4>
          <div class="add-person-grid">
            <input id="rotationPersonInput" placeholder="姓名/代号" />
            <input id="rotationStartInput" type="date" />
            <input id="rotationEndInput" type="date" />
            <button id="addRotationBtn" type="button">添加轮转</button>
          </div>
        </div>
        <div class="field"><label>法定节假日（逗号分隔）</label><textarea id="holidaysInput" rows="3">${escapeHtml((settings.holidays || []).join(','))}</textarea></div>
        <div class="field"><label>调休上班日（逗号分隔）</label><textarea id="adjustedWorkdaysInput" rows="2">${escapeHtml((settings.adjustedWorkdays || []).join(','))}</textarea></div>
        <div class="config-editor-card" style="margin-top:12px">
          <div class="config-editor-head">
            <div>
              <div class="config-editor-title">高级规则 JSON</div>
              <div class="small-note">可选。只有在需要一次性导入复杂规则时再编辑这里，平时可以保持为空。</div>
            </div>
            <div class="badges">
              <span class="badge">可选</span>
            </div>
          </div>
          <div class="config-editor-help">${escapeHtml(buildSupportedRulesHint())}</div>
          <textarea id="advancedRulesInput" class="config-editor-input config-editor-code" rows="5" placeholder="${escapeHtml(buildSupportedRulesHint())}">${escapeHtml(settings.advancedRulesJson || '')}</textarea>
        </div>
      </div>

      <div class="settings-actions-row" style="margin-top:14px">
        <button id="applySettingsBtn" type="button" class="primary">保存设置并应用</button>
        <button id="resetSettingsBtn" type="button">恢复默认设置</button>
        <button id="exportSettingsBtn" type="button">导出配置</button>
        <button id="importSettingsBtn" type="button">导入配置</button>
        <input id="importSettingsFile" type="file" accept=".json,application/json" style="display:none" />
      </div>
      <p class="small-note">${escapeHtml(buildSupportedRulesHint())}</p>
    `;

  }

  function mapPersonTokensToIds(raw) {
    const tokens = String(raw || '').split(/[，,、\s]+/).map((x) => x.trim()).filter(Boolean);
    const byName = Object.fromEntries(STAFF.map((p) => [p.name, p.id]));
    const byShort = Object.fromEntries(STAFF.map((p) => [p.short, p.id]));
    return Array.from(new Set(tokens.map((token) => STAFF_BY_ID[token] ? token : (byName[token] || byShort[token] || '')).filter(Boolean)));
  }

  function collectSettingsFromPanel() {
    const rows = Array.from(document.querySelectorAll('#settingsPanel .settings-table tbody tr')).filter((row) => row.querySelector('[data-field="name"]'));
    const staff = rows.map((row, idx) => {
      const name = row.querySelector('[data-field="name"]').value.trim();
      const shortValue = row.querySelector('[data-field="short"]').value.trim();
      const skills = normalizeSkillList(row.querySelector('[data-field="skills"]').value);
      const canNight = row.querySelector('[data-field="canNight"]').checked;
      const existing = appState.settings.staff[idx];
      const personId = existing?.id || slugifyId(name, shortValue);
      const specialRules = normalizeSpecialRules({
        allowWhite: !!document.querySelector(`.special-rule-check[data-person-id="${personId}"][data-rule-field="allowWhite"]`)?.checked,
        allowAssist: !!document.querySelector(`.special-rule-check[data-person-id="${personId}"][data-rule-field="allowAssist"]`)?.checked,
        allowMiddle: !!document.querySelector(`.special-rule-check[data-person-id="${personId}"][data-rule-field="allowMiddle"]`)?.checked,
        onlyWorkday: !!document.querySelector(`.special-rule-check[data-person-id="${personId}"][data-rule-field="onlyWorkday"]`)?.checked,
        onlyFestival: !!document.querySelector(`.special-rule-check[data-person-id="${personId}"][data-rule-field="onlyFestival"]`)?.checked,
        forbiddenSkills: document.querySelector(`.special-rule-text[data-person-id="${personId}"][data-rule-field="forbiddenSkills"]`)?.value || '',
        maxNight: Number(document.querySelector(`.special-rule-input[data-person-id="${personId}"][data-rule-field="maxNight"]`)?.value || 0),
        maxWhite: Number(document.querySelector(`.special-rule-input[data-person-id="${personId}"][data-rule-field="maxWhite"]`)?.value || 0),
        maxAssist: Number(document.querySelector(`.special-rule-input[data-person-id="${personId}"][data-rule-field="maxAssist"]`)?.value || 0),
        maxMiddle: Number(document.querySelector(`.special-rule-input[data-person-id="${personId}"][data-rule-field="maxMiddle"]`)?.value || 0),
      });
      return { id: personId, name, short: shortValue || name.slice(0, 1), skills, canNight, specialRules };
    }).filter((p) => p.name);

    const settings = {
      staff,
      orders: deepClone(appState.settings.orders),
      startPointers: deepClone(appState.settings.startPointers),
      whiteMicroPool: mapPersonTokensToIds(document.getElementById('whiteMicroPoolInput').value),
      festivalMolecularOrder: mapPersonTokensToIds(document.getElementById('festivalMolecularOrderInput').value),
      molecularMonthRotation: JSON.parse(document.getElementById('molecularRotationInput').value || '{}'),
      rotationWindows: parseRotationWindowText(document.getElementById('rotationWindowsInput').value || '', staff.map((p) => p.id)),
      holidays: normalizeDateList(document.getElementById('holidaysInput').value),
      adjustedWorkdays: normalizeDateList(document.getElementById('adjustedWorkdaysInput').value),
      config: {
        maxOffEquivalentPerDay: Number(document.getElementById('maxOffInput').value || 6),
        enableWhiteCompOffAutoPlacement: !!document.getElementById('enableWhiteCompOffAutoPlacementInput')?.checked,
        whiteCompOffStrategy: document.getElementById('whiteCompOffStrategyInput')?.value || 'nearest_workday',
        whiteEquivalentTypes: normalizeWhiteEquivalentTypes([
          document.getElementById('whiteEquivalentWhiteInput')?.checked ? 'white' : '',
          document.getElementById('whiteEquivalentWhiteMicroInput')?.checked ? 'white_micro' : '',
          document.getElementById('whiteEquivalentFestivalMolecularInput')?.checked ? 'festival_molecular' : '',
        ].filter(Boolean)),
        enableFestivalMolecularSlot: !!document.getElementById('enableFestivalMolecularSlotInput')?.checked,
        strictWhiteTargetEnforcement: !!document.getElementById('strictWhiteTargetEnforcementInput')?.checked,
        maxConsecutiveWhiteDays: Math.max(0, Number(document.getElementById('maxConsecutiveWhiteInput').value || 0)),
      },
      shiftTargets: Object.fromEntries(staff.map((person) => {
        const inputs = Array.from(document.querySelectorAll(`.target-input[data-person-id="${person.id}"]`));
        const target = {};
        inputs.forEach((input) => {
          target[input.dataset.targetField] = Math.max(0, Number(input.value || 0));
        });
        return [person.id, {
          white: Number(target.white || 0),
          assist: Number(target.assist || 0),
          middle: Number(target.middle || 0),
        }];
      })),
      festivalSpecialTargets: Object.fromEntries(staff.map((person) => {
        const inputs = Array.from(document.querySelectorAll(`.festival-special-target-input[data-person-id="${person.id}"]`));
        const target = {};
        inputs.forEach((input) => {
          target[input.dataset.specialTargetField] = Math.max(0, Number(input.value || 0));
        });
        return [person.id, {
          molecular: Number(target.molecular || 0),
          whiteMicro: Number(target.whiteMicro || 0),
        }];
      })),
      advancedRulesJson: document.getElementById('advancedRulesInput').value || '',
    };
    return normalizeSettings(settings);
  }

  function renderFairnessLedger(schedule) {
    const container = document.getElementById('fairnessLedger');
    if (!container || !schedule) return;
    const ledgers = computeAllLedgers(schedule);
    const sections = [
      { key: 'white', title: '白班均匀账本' },
      { key: 'assist', title: '副班均匀账本' },
      { key: 'middle', title: '中班均匀账本' },
    ].map(({ key, title }) => {
      const ledger = ledgers[key];
      const rows = ledger.rows.map((row) => `
        <tr>
          <td>${escapeHtml(row.short)}</td>
          <td>${row.expected}</td>
          <td>${row.actual}</td>
          <td>${row.under}</td>
          <td>${row.over}</td>
        </tr>
      `).join('');
      return `
        <div class="ledger-card">
          <h4 style="margin:0 0 8px">${escapeHtml(title)}</h4>
          <div class="small-note">本期起点：${escapeHtml(ledger.startShort)} ｜ 本期总槽位：${ledger.totalSlots} ｜ 本期排到：${escapeHtml(ledger.endShort)} ｜ 下期建议起点：${escapeHtml(ledger.nextShort)}</div>
          <div class="scroll settings-scroll" style="margin-top:8px">
            <table class="settings-table ledger-table">
              <thead><tr><th>人员</th><th>理论应得</th><th>实际已排</th><th>少排</th><th>多排</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');
    container.innerHTML = `
      <div class="small-note" style="margin-bottom:8px">这里核对白班、副班、中班在本期范围内是否均衡，方便判断有没有人明显多排或少排。</div>
      ${sections}
    `;
  }

  function exportSettingsToFile() {
    const settings = normalizeSettings(appState.settings);
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `排班配置_${fmtDate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importSettingsFromText(text) {
    const parsed = JSON.parse(String(text || '').trim());
    const rawSettings = parsed?.settings && typeof parsed.settings === 'object' ? parsed.settings : parsed;
    const normalized = normalizeSettings(rawSettings);
    appState.settings = normalized;
    applyRuntimeSettings(appState.settings);
    const rangeKey = renderRangeIntoHiddenInput();
    if (appState.workbenchByMonth[rangeKey]) {
      const existing = normalizeScheduleShape(appState.workbenchByMonth[rangeKey], rangeKey);
      appState.workbenchByMonth[rangeKey] = extractLockedSeed(existing);
      currentSchedule = cloneSchedule(appState.workbenchByMonth[rangeKey]);
    }
    saveAppState();
    renderAll();
  }

  function applyBulkShiftTarget(field, value) {
    const amount = Math.max(0, Number(value || 0));
    if (!appState.settings.shiftTargets) {
      appState.settings.shiftTargets = normalizeShiftTargets({}, appState.settings.staff || []);
    }
    for (const person of appState.settings.staff || []) {
      if (!appState.settings.shiftTargets[person.id]) {
        appState.settings.shiftTargets[person.id] = { white: 0, assist: 0, middle: 0 };
      }
      appState.settings.shiftTargets[person.id][field] = amount;
    }
    if (!appState.settingsUi) appState.settingsUi = {};
    if (!appState.settingsUi.bulkTargetDraft) appState.settingsUi.bulkTargetDraft = {};
    appState.settingsUi.bulkTargetDraft[field] = amount;
    saveAppState();
    renderSettingsPanel();
  }

  function applyBulkFestivalSpecialTarget(field, value) {
    const amount = Math.max(0, Number(value || 0));
    if (!appState.settings.festivalSpecialTargets) {
      appState.settings.festivalSpecialTargets = normalizeFestivalSpecialTargets({}, appState.settings.staff || []);
    }
    for (const person of appState.settings.staff || []) {
      if (!appState.settings.festivalSpecialTargets[person.id]) {
        appState.settings.festivalSpecialTargets[person.id] = { molecular: 0, whiteMicro: 0 };
      }
      appState.settings.festivalSpecialTargets[person.id][field] = amount;
    }
    if (!appState.settingsUi) appState.settingsUi = {};
    if (!appState.settingsUi.bulkFestivalSpecialDraft) appState.settingsUi.bulkFestivalSpecialDraft = {};
    appState.settingsUi.bulkFestivalSpecialDraft[field] = amount;
    saveAppState();
    renderSettingsPanel();
  }

  function computeExpectedCounts(order, totalSlots) {
    const counts = Object.fromEntries(STAFF.map((p) => [p.id, 0]));
    if (!order.length) return counts;
    for (let i = 0; i < totalSlots; i += 1) {
      const id = order[i % order.length];
      if (counts[id] != null) counts[id] += 1;
    }
    return counts;
  }

  function ctxFestivalSlotCount(dates, perDay) {
    return (dates || []).filter((date) => isFestivalDay(date)).length * perDay;
  }

  function computeActualCounts(schedule, kind) {
    const counts = Object.fromEntries(STAFF.map((p) => [p.id, 0]));
    const dates = getMonthDates(schedule.month);
    dates.forEach((date) => {
      const key = fmtDate(date);
      if (kind === 'white') {
        STAFF.forEach((person) => {
          const row = getRow(schedule, person.id, key);
          if (isWhiteEquivalentRow(row, date) && counts[person.id] != null) counts[person.id] += 1;
        });
      }
      if (kind === 'assist') (schedule.meta[key]?.assist || []).forEach((id) => { if (counts[id] != null) counts[id] += 1; });
      if (kind === 'middle') getMiddleIdsForDate(schedule, key).forEach((id) => { if (counts[id] != null) counts[id] += 1; });
    });
    return counts;
  }

  function buildLedger(order, actualCounts, totalSlots, expectedCountsOverride = null, metaOverride = null) {
    const expectedCounts = expectedCountsOverride || computeExpectedCounts(order, totalSlots);
    const rows = order.map((id) => ({
      id,
      short: STAFF_BY_ID[id]?.short || STAFF_BY_ID[id]?.name || id,
      expected: expectedCounts[id] || 0,
      actual: actualCounts[id] || 0,
      under: Math.max(0, (expectedCounts[id] || 0) - (actualCounts[id] || 0)),
      over: Math.max(0, (actualCounts[id] || 0) - (expectedCounts[id] || 0)),
    }));
    const startId = order[0] || '';
    const endId = metaOverride?.endId || (totalSlots > 0 && order.length ? order[(totalSlots - 1) % order.length] : startId);
    const nextId = metaOverride?.nextId || (order.length ? order[totalSlots % order.length] : '');
    return {
      totalSlots,
      startId,
      endId,
      nextId,
      startShort: STAFF_BY_ID[startId]?.short || '-',
      endShort: STAFF_BY_ID[endId]?.short || '-',
      nextShort: STAFF_BY_ID[nextId]?.short || '-',
      rows,
    };
  }

  function summarizeDeviationRows(rows) {
    const under = rows.filter((x) => x.under > 0).map((x) => `${x.short}-${x.under}`);
    const over = rows.filter((x) => x.over > 0).map((x) => `${x.short}+${x.over}`);
    return {
      underText: under.length ? under.join('、') : '无',
      overText: over.length ? over.join('、') : '无',
    };
  }

  function computeAllLedgers(schedule) {
    const whiteSlots = getMonthDates(schedule.month).reduce((sum, date) => {
      const key = fmtDate(date);
      return sum + countWhere(schedule, key, (row) => isWhiteEquivalentRow(row, date));
    }, 0);
    const assistSlots = Object.values(schedule.meta).reduce((sum, meta) => sum + (meta.assist || []).length, 0);
    const dates = getMonthDates(schedule.month);
    const middlePlan = simulateMiddleExpectedPlan(schedule, { dates, linMiddlePlan: buildLinMiddlePlan(schedule, { dates, silent: true }) });
    return {
      white: buildLedger(WHITE_ORDER, computeActualCounts(schedule, 'white'), whiteSlots, buildShiftTargetCounts('white')),
      assist: buildLedger(ASSIST_ORDER, computeActualCounts(schedule, 'assist'), assistSlots, buildShiftTargetCounts('assist')),
      middle: buildLedger(MIDDLE_ORDER, computeActualCounts(schedule, 'middle'), middlePlan.totalSlots, middlePlan.counts, { endId: middlePlan.endId, nextId: middlePlan.nextId }),
    };
  }

  renderSequenceNotes = function() {};

  function resetButton(id) {
    const oldEl = document.getElementById(id);
    if (!oldEl || !oldEl.parentNode) return oldEl;
    const newEl = oldEl.cloneNode(true);
    oldEl.parentNode.replaceChild(newEl, oldEl);
    return newEl;
  }

  function injectEnhancedStyles() {
    const style = document.createElement('style');
    style.textContent = `
      .range-box{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
      .range-box input[type=date]{height:46px;border:1px solid var(--line);border-radius:14px;padding:0 14px;background:#fff;font-size:14px}
      .top-status-wrap{width:100%;margin-top:14px}
      .ui-status-card{display:grid;gap:10px;padding:14px 16px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(180deg,#ffffff 0%,#f8fbff 100%)}
      .ui-status-card.warn{border-color:#fdba74;background:linear-gradient(180deg,#fffaf3 0%,#fff7ed 100%)}
      .ui-status-card.success{border-color:#86efac;background:linear-gradient(180deg,#f0fdf4 0%,#ecfdf5 100%)}
      .ui-status-main{display:grid;gap:4px}
      .ui-status-title{font-size:15px;font-weight:800;color:var(--text)}
      .ui-status-meta{display:flex;gap:10px;flex-wrap:wrap}
      #monthInput{display:none}
      .settings-layout{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(360px,.92fr);gap:20px;align-items:start}
      .settings-scroll{max-height:420px}
      .settings-table{width:100%;min-width:760px;border-collapse:collapse}
      .settings-table th,.settings-table td{border-bottom:1px solid var(--line);padding:10px 12px;vertical-align:middle}
      .settings-table input,.settings-table textarea,.settings-table select{width:100%;min-height:42px;border:1px solid var(--line);border-radius:12px;padding:8px 12px;background:#fff;font-size:14px}
      .settings-grid-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
      .settings-actions-row{display:flex;gap:10px;flex-wrap:wrap}
      .add-person-box{margin-top:14px;padding:16px;border:1px solid var(--line);border-radius:18px;background:linear-gradient(180deg,#ffffff 0%,#fbfdff 100%);box-shadow:0 6px 20px rgba(15,23,42,.04)}
      .add-person-grid{display:grid;grid-template-columns:1fr 110px 1.2fr auto;gap:10px;align-items:center}
      .ledger-wrap{display:grid;gap:12px}
      .ledger-card{border:1px solid var(--line);border-radius:20px;padding:16px;background:#fff}
      .ledger-table th,.ledger-table td{text-align:center}
      .subtabs{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 14px}
      .subtabbtn{background:#fff}
      .subtabbtn.active{background:var(--primary);color:#fff;border-color:var(--primary)}
      .subtab-panel.hidden{display:none}
      .night-queue-layout{display:grid;grid-template-columns:minmax(320px,.92fr) minmax(0,1.08fr);gap:18px}
      .night-order-list{display:grid;gap:10px}
      .night-order-item{display:grid;grid-template-columns:42px 1fr auto;gap:10px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:16px;background:#fff}
      .night-order-actions{display:flex;gap:6px;flex-wrap:wrap}
      .night-preview-table th,.night-preview-table td{text-align:center}
      .night-inline-actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:12px}
      .night-inline-actions .field{margin-bottom:0;min-width:180px;flex:1 1 180px}
      #workflowCard .badge,#tab-alerts .badge,#tab-meta .badge,#tab-ledger .badge{padding:8px 12px}
      #workflowCard .small-note,#settingsCard .small-note,#nightQueueCard .small-note{line-height:1.6}
      @media (max-width:1100px){.settings-layout{grid-template-columns:1fr}.settings-grid-2{grid-template-columns:1fr}.add-person-grid{grid-template-columns:1fr}}
      @media (max-width:1100px){.night-queue-layout{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  function enhanceTopBar() {
    const actions = document.querySelector('.actions');
    if (!actions) return;
    const rangeInfo = parseRangeKey(appState.currentMonth);
    if (!document.getElementById('startDateInput')) {
      const rangeBox = document.createElement('div');
      rangeBox.className = 'range-box';
      rangeBox.innerHTML = `
        <label class="small-note">开始 <input id="startDateInput" type="date" value="${rangeInfo.startDate}" /></label>
        <label class="small-note">结束 <input id="endDateInput" type="date" value="${rangeInfo.endDate}" /></label>
      `;
      actions.insertBefore(rangeBox, actions.firstChild);
    } else {
      const startInput = document.getElementById('startDateInput');
      const endInput = document.getElementById('endDateInput');
      if (startInput) startInput.value = rangeInfo.startDate;
      if (endInput) endInput.value = rangeInfo.endDate;
    }
    if (!document.getElementById('unlockAllBtn')) {
      const unlockBtn = document.createElement('button');
      unlockBtn.id = 'unlockAllBtn';
      unlockBtn.type = 'button';
      unlockBtn.textContent = '全部解锁';
      actions.appendChild(unlockBtn);
    }
    const topCard = document.querySelector('.card.top');
    if (topCard && !document.getElementById('actionStatus')) {
      const statusWrap = document.createElement('div');
      statusWrap.className = 'top-status-wrap';
      statusWrap.id = 'actionStatus';
      topCard.appendChild(statusWrap);
    }
    const heroStatus = document.getElementById('heroStatus');
    if (heroStatus) {
      const desktopMode = !!window.desktopApp;
      const platformLabel = desktopMode
        ? `Electron ${window.desktopApp?.versions?.electron || ''}`.trim()
        : 'HTML 预览模式';
      heroStatus.innerHTML = `
        <span class="badge status-accent">${desktopMode ? '桌面版已连接' : '浏览器预览'}</span>
        <span class="badge">当前范围：${rangeInfo.startDate} 至 ${rangeInfo.endDate}</span>
        <span class="badge">${escapeHtml(platformLabel)}</span>
        <span class="badge">排班方式：锁定优先 + 分步骤补全</span>
      `;
    }
    const noteCard = document.querySelector('.card .note');
    if (noteCard) noteCard.textContent = '当前主流程已经统一为按范围排班：先设定日期，再锁定已知安排，再按步骤补齐。';
    const howto = document.querySelectorAll('.card p');
    howto.forEach((p) => {
      if (p.textContent.trim() === '2. 选择月份。') p.textContent = '2. 选择开始和结束日期（支持跨月）。';
    });
    renderActionStatus();
  }

  function insertSettingsAndLedgerCards() {
    const scheduleCard = Array.from(document.querySelectorAll('.card')).find((el) => el.querySelector('#scheduleTable'));
    const dailyCard = Array.from(document.querySelectorAll('.card')).find((el) => el.querySelector('#dailyCounts'));
    if (!document.getElementById('workflowCard')) {
      const card = document.createElement('div');
      card.className = 'card';
      card.id = 'workflowCard';
      card.style.marginTop = '16px';
      card.innerHTML = '<div id="workflowPanel"></div>';
      if (scheduleCard && scheduleCard.parentNode) scheduleCard.parentNode.insertBefore(card, scheduleCard.nextSibling);
    }
    if (!document.getElementById('settingsCard')) {
      const card = document.createElement('div');
      card.className = 'card';
      card.id = 'settingsCard';
      card.style.marginTop = '16px';
      card.innerHTML = '<div id="settingsPanel"></div>';
      if (scheduleCard && scheduleCard.parentNode) scheduleCard.parentNode.insertBefore(card, scheduleCard);
    }
    if (!document.getElementById('nightQueueCard')) {
      const card = document.createElement('div');
      card.className = 'card';
      card.id = 'nightQueueCard';
      card.style.marginTop = '16px';
      card.innerHTML = '<div id="nightQueuePanel"></div>';
      if (scheduleCard && scheduleCard.parentNode) scheduleCard.parentNode.insertBefore(card, scheduleCard);
    }
  }

  function renderRangeIntoHiddenInput() {
    const start = document.getElementById('startDateInput')?.value || parseRangeKey(appState.currentMonth).startDate;
    const end = document.getElementById('endDateInput')?.value || parseRangeKey(appState.currentMonth).endDate;
    const key = makeRangeKey(start <= end ? start : end, start <= end ? end : start);
    document.getElementById('monthInput').value = key;
    return key;
  }

  function syncRange({ forceGenerateIfMissing = true } = {}) {
    const rangeKey = renderRangeIntoHiddenInput();
    normalizeNightQueueState(rangeKey);
    ensureWorkbench(rangeKey, forceGenerateIfMissing);
    currentSchedule = cloneSchedule(appState.workbenchByMonth[rangeKey]);
    appState.currentMonth = rangeKey;
    saveAppState();
    setUiFeedback({
      level: countAlertItems(currentSchedule) > 0 ? 'warn' : 'info',
      title: '已载入当前范围',
      message: '已同步当前日期范围与本地保存数据，可以继续锁定、调整或生成。',
      action: `范围已切换到 ${getRangeLabel(currentSchedule)}`,
    });
    renderAll();
  }

  regenerate = function() {
    applyRuntimeSettings(appState.settings);
    const rangeKey = renderRangeIntoHiddenInput();
    normalizeNightQueueState(rangeKey);
    const workflow = getWorkflowState(rangeKey);
    ensureWorkbench(rangeKey, false);
    const seed = extractLockedSeed(appState.workbenchByMonth[rangeKey] || createEmptySchedule(rangeKey));
    currentSchedule = generateSchedule(rangeKey, { seedSchedule: seed, maxStep: workflow.currentStep });
    appState.workbenchByMonth[rangeKey] = cloneSchedule(currentSchedule);
    appState.currentMonth = rangeKey;
    saveAppState();
    setUiFeedback({
      level: countAlertItems(currentSchedule) > 0 ? 'warn' : 'success',
      title: '排班已生成',
      message: countAlertItems(currentSchedule) > 0 ? '当前步骤已经生成，请先查看复核区里的冲突与缺口。' : '当前步骤已经生成，暂未发现冲突提示，可以继续锁定或进入下一步。',
      action: `已完成 ${WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '当前步骤'} 的生成`,
    });
    renderAll();
  };

  clearUnlockedOnly = function() {
    const rangeKey = renderRangeIntoHiddenInput();
    normalizeNightQueueState(rangeKey);
    const workbench = appState.workbenchByMonth[rangeKey] ? normalizeScheduleShape(appState.workbenchByMonth[rangeKey], rangeKey) : createEmptySchedule(rangeKey);
    currentSchedule = extractLockedSeed(workbench);
    currentSchedule = normalizeScheduleShape(currentSchedule, rangeKey);
    appState.workbenchByMonth[rangeKey] = cloneSchedule(currentSchedule);
    appState.currentMonth = rangeKey;
    saveAppState();
    setUiFeedback({
      level: 'info',
      title: '未锁定内容已清空',
      message: '当前只保留已锁定的班次和备注，适合重新生成本期排班。',
      action: '已回到锁定种子状态',
    });
    renderAll();
  };

  function unlockAllForCurrentRange() {
    const rangeKey = renderRangeIntoHiddenInput();
    const workbench = appState.workbenchByMonth[rangeKey] ? normalizeScheduleShape(appState.workbenchByMonth[rangeKey], rangeKey) : createEmptySchedule(rangeKey);
    for (const person of STAFF) {
      for (const date of getMonthDates(rangeKey)) {
        const key = fmtDate(date);
        setLock(workbench, person.id, key, 'am', false);
        setLock(workbench, person.id, key, 'pm', false);
      }
    }
    currentSchedule = cloneSchedule(workbench);
    appState.workbenchByMonth[rangeKey] = cloneSchedule(workbench);
    appState.currentMonth = rangeKey;
    saveAppState();
    setUiFeedback({
      level: 'warn',
      title: '当前范围已全部解锁',
      message: '所有上午和下午锁定都已解除，后续自动生成会重新覆盖这些格子。',
      action: '请确认是否重新生成当前范围排班',
    });
    renderAll();
  }

  exportCsv = function() {
    if (!currentSchedule) return;
    const csv = scheduleToCsv(currentSchedule);
    const parsed = parseRangeKey(currentSchedule.month);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `通用排班_${parsed.startDate}_到_${parsed.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setUiFeedback({
      level: 'success',
      title: 'CSV 已导出',
      message: '当前范围的排班表已经导出，可继续调整后再次导出。',
      action: `已导出 ${parsed.startDate} 到 ${parsed.endDate}`,
    });
    renderActionStatus();
  };

  renderSummary = function(schedule) {
    const items = summarizeSchedule(schedule);
    const el = document.getElementById('summary');
    if (!el) return;
    el.innerHTML = `<div class="summary-item" style="grid-column:1/-1"><div class="name">当前排班范围</div><div class="muted">${escapeHtml(getRangeLabel(schedule))}</div></div>` + items.map(row => `
      <div class="summary-item">
        <div class="name">${escapeHtml(row.name)}</div>
        <div class="muted">夜班 ${row.night} ｜ 中班 ${row.middle} ｜ 白班 ${row.white}</div>
        <div class="muted">副班 ${row.assist} ｜ 微生物 ${row.micro} ｜ 分子 ${row.molecular}</div>
        <div class="muted">体液 ${row.fluid} ｜ 前处理 ${row.pre} ｜ 锁定 ${row.locked}</div>
      </div>
    `).join('');
  };

  function rebuildNightSequence(rangeKey) {
    const state = normalizeNightQueueState(rangeKey);
    state.sequence = buildNightSequenceFromOrder(state.order, state.startId, getMonthDates(rangeKey).length);
    state.customized = false;
    saveAppState();
  }

  function moveNightOrderItem(rangeKey, index, direction) {
    const state = normalizeNightQueueState(rangeKey);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= state.order.length) return;
    const temp = state.order[index];
    state.order[index] = state.order[nextIndex];
    state.order[nextIndex] = temp;
    rebuildNightSequence(rangeKey);
  }

  function insertNightSequenceAt(rangeKey, index, personId) {
    if (!personId) return;
    const state = normalizeNightQueueState(rangeKey);
    state.sequence.splice(index, 0, personId);
    state.sequence = state.sequence.slice(0, getMonthDates(rangeKey).length);
    state.customized = true;
    normalizeNightQueueState(rangeKey);
    saveAppState();
  }

  function applyNightOrderText(rangeKey, rawText) {
    const state = normalizeNightQueueState(rangeKey);
    const validIds = STAFF.filter((person) => person.canNight !== false).map((person) => person.id);
    const parsedIds = mapPersonTokensToIds(rawText).filter((id) => validIds.includes(id));
    if (!parsedIds.length) return false;
    state.order = normalizeOrder(parsedIds, validIds, state.order || validIds);
    if (!state.order.includes(state.startId)) state.startId = state.order[0] || '';
    rebuildNightSequence(rangeKey);
    return true;
  }

  function deleteNightSequenceAt(rangeKey, index) {
    const state = normalizeNightQueueState(rangeKey);
    if (index < 0 || index >= state.sequence.length) return;
    state.sequence.splice(index, 1);
    const lastAssigned = [...state.sequence].reverse().find(Boolean) || '';
    const nextId = getNextNightOrderId(state.order, lastAssigned, state.startId);
    state.sequence.push(nextId || '');
    state.sequence = state.sequence.slice(0, getMonthDates(rangeKey).length);
    state.customized = true;
    normalizeNightQueueState(rangeKey);
    saveAppState();
  }

  function renderNightQueuePanel() {
    const root = document.getElementById('nightQueuePanel');
    if (!root) return;
    const rangeKey = currentSchedule?.month || appState.currentMonth;
    const state = normalizeNightQueueState(rangeKey);
    const dates = getMonthDates(rangeKey);
    const canNightStaff = STAFF.filter((person) => person.canNight !== false);
    const optionHtml = canNightStaff.map((person) => `<option value="${escapeHtml(person.id)}">${escapeHtml(person.name)}（${escapeHtml(person.short)}）</option>`).join('');
    const orderText = state.order.map((id) => STAFF_BY_ID[id]?.short || STAFF_BY_ID[id]?.name || id).join(' ');
    const orderRows = state.order.map((id, index) => `
      <div class="night-order-item">
        <div class="mono">${index + 1}</div>
        <div>${escapeHtml(STAFF_BY_ID[id]?.name || id)}（${escapeHtml(STAFF_BY_ID[id]?.short || id)}）</div>
        <div class="night-order-actions">
          <button type="button" data-night-action="move-up" data-index="${index}">上移</button>
          <button type="button" data-night-action="move-down" data-index="${index}">下移</button>
        </div>
      </div>
    `).join('');
    const previewRows = dates.map((date, index) => {
      const key = fmtDate(date);
      const id = state.sequence[index] || '';
      const label = id ? `${STAFF_BY_ID[id]?.name || id}（${STAFF_BY_ID[id]?.short || id}）` : '未排';
      return `
        <tr>
          <td>${escapeHtml(key)}</td>
          <td>${escapeHtml(label)}</td>
          <td><button type="button" data-night-action="delete-day" data-index="${index}">删除当天</button></td>
        </tr>
      `;
    }).join('');

    root.innerHTML = `
      <h3 style="margin-top:0">2. 夜班顺序准备</h3>
      <p class="note">先定基础顺序，再选本轮起点。中途需要微调时，可以把某人插到某天前，或删除某天夜班，后面队列会自动顺延或前移。</p>
      <div class="subtabs" data-subtab-group="night">
        <button type="button" class="subtabbtn active" data-subtab-group="night" data-subtab="order">基础顺序</button>
        <button type="button" class="subtabbtn" data-subtab-group="night" data-subtab="preview">本期预览</button>
      </div>
      <div class="subtab-panel" data-subtab-group="night" data-subtab-panel="order">
        <div>
          <div class="field">
            <label>本轮起点</label>
            <select id="nightQueueStartSelect">${optionHtml}</select>
          </div>
          <div class="field">
            <label>基础顺序快速编辑</label>
            <textarea id="nightOrderTextInput" rows="3" placeholder="可直接输入姓名、代号或ID，用空格/逗号分隔">${escapeHtml(orderText)}</textarea>
            <div class="small-note">推荐直接填代号，例如：吴 肖 超 税 张 梁 苗 佳 磊 姚 刘 晓 念 欢 钟 婷</div>
          </div>
          <div class="night-inline-actions">
            <button type="button" id="applyNightOrderTextBtn" class="primary">应用顺序文本</button>
            <button type="button" id="resetNightQueueBtn">按基础顺序重置本轮夜班</button>
          </div>
          <h4 style="margin:16px 0 8px">基础顺序</h4>
          <div class="night-order-list">${orderRows}</div>
        </div>
      </div>
      <div class="subtab-panel hidden" data-subtab-group="night" data-subtab-panel="preview">
        <div>
          <div class="night-inline-actions">
            <div class="field">
              <label>插入到这一天前</label>
              <select id="nightInsertDateSelect">${dates.map((date, index) => `<option value="${index}">${escapeHtml(fmtDate(date))}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label>插入人员</label>
              <select id="nightInsertPersonSelect">${optionHtml}</select>
            </div>
            <div class="field">
              <label>&nbsp;</label>
              <button type="button" id="insertNightQueueBtn" class="primary">插入</button>
            </div>
          </div>
          <div class="scroll" style="margin-top:10px">
            <table class="settings-table night-preview-table">
              <thead><tr><th>日期</th><th>夜班</th><th>操作</th></tr></thead>
              <tbody>${previewRows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    const startSelect = document.getElementById('nightQueueStartSelect');
    if (startSelect) startSelect.value = state.startId;
  }

  function belongsToStep(row, part, value, stepIndex) {
    if (!value) return false;
    const stepId = WORKFLOW_STEPS[stepIndex - 1]?.id;
    const note = String(row?.note || '');
    if (stepId === 'night') return value === '夜班' || value === '夜休' || note.includes('夜班补休');
    if (stepId === 'white') return value === '轮转' || (part === 'am' && (value === '白班' || value === '白班微')) || note.includes('白班补休');
    if (stepId === 'assist') return part === 'am' && value === '副班';
    if (stepId === 'morning') {
      if (part === 'am') return !['夜班', '夜休', '白班', '白班微', '副班', '轮转'].includes(value) && !hasRestText(value);
      if (part === 'pm') return value === '分子' && row?.am === '分子';
      return false;
    }
    if (stepId === 'afternoon') return part === 'pm' && !String(value).includes('中班');
    if (stepId === 'middle') return part === 'pm' && String(value).includes('中班');
    return false;
  }

  function lockCurrentStep() {
    if (!currentSchedule) return;
    const workflow = getWorkflowState(currentSchedule.month);
    for (const person of STAFF) {
      for (const date of getMonthDates(currentSchedule.month)) {
        const key = fmtDate(date);
        const row = getRow(currentSchedule, person.id, key);
        if (!row) continue;
        if (belongsToStep(row, 'am', row.am, workflow.currentStep)) setLock(currentSchedule, person.id, key, 'am', true);
        if (belongsToStep(row, 'pm', row.pm, workflow.currentStep)) setLock(currentSchedule, person.id, key, 'pm', true);
      }
    }
    persistCurrentSchedule();
    renderAll();
  }

  function unlockCurrentStep() {
    if (!currentSchedule) return;
    const workflow = getWorkflowState(currentSchedule.month);
    for (const person of STAFF) {
      for (const date of getMonthDates(currentSchedule.month)) {
        const key = fmtDate(date);
        const row = getRow(currentSchedule, person.id, key);
        if (!row) continue;
        if (belongsToStep(row, 'am', row.am, workflow.currentStep)) setLock(currentSchedule, person.id, key, 'am', false);
        if (belongsToStep(row, 'pm', row.pm, workflow.currentStep)) setLock(currentSchedule, person.id, key, 'pm', false);
      }
    }
    persistCurrentSchedule();
    renderAll();
  }

  function renderWorkflowPanel() {
    const root = document.getElementById('workflowPanel');
    if (!root || !currentSchedule) return;
    const workflow = getWorkflowState(currentSchedule.month);
    const badges = WORKFLOW_STEPS.map((step, idx) => {
      const active = idx + 1 === workflow.currentStep;
      return `<span class="badge" style="${active ? 'background:#0f172a;color:#fff;border-color:#0f172a' : ''}">${escapeHtml(step.title)}</span>`;
    }).join('');
    root.innerHTML = `
      <h3 style="margin-top:0">3. 分步骤排班</h3>
      <p class="note">按当前步骤逐段生成，检查冲突后再锁定；需要回退时可以解除当前步骤锁定，再继续调整。</p>
      <div class="badges">${badges}</div>
      <div class="night-inline-actions">
        <button type="button" id="generateCurrentStepBtn" class="primary">生成当前步骤</button>
        <button type="button" id="lockCurrentStepBtn">锁定当前步骤</button>
        <button type="button" id="unlockCurrentStepBtn">解除当前步骤锁定</button>
        <button type="button" id="prevWorkflowStepBtn" ${workflow.currentStep <= 1 ? 'disabled' : ''}>上一步</button>
        <button type="button" id="nextWorkflowStepBtn" ${workflow.currentStep >= WORKFLOW_STEPS.length ? 'disabled' : ''}>下一步</button>
      </div>
      <p class="small-note">当前步骤：${escapeHtml(WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '-')}</p>
    `;
  }

  renderAll = function() {
    if (!currentSchedule) return;
    renderValueOptions();
    enhanceTopBar();
    renderSummary(currentSchedule);
    renderTable(currentSchedule);
    renderDailyCounts(currentSchedule);
    renderSequenceNotes(currentSchedule);
    renderAlerts(currentSchedule);
    renderMeta(currentSchedule);
    renderFairnessLedger(currentSchedule);
    renderWorkflowPanel();
    renderNightQueuePanel();
    renderSettingsPanel();
    renderSelectedBox();
    renderQuickValueButtons();
    renderActionStatus();
    if (popoverOpen && selectedCell) {
      document.getElementById('cellPopover').classList.remove('hidden');
      syncPopoverInputs();
      requestAnimationFrame(positionCellPopover);
    } else {
      document.getElementById('cellPopover').classList.add('hidden');
    }
  };

  function bindEnhancedEvents() {
    const generateBtn = resetButton('generateBtn');
    const refreshBtn = resetButton('refreshBtn');
    const exportBtn = resetButton('exportBtn');
    const clearUnlockedBtn = resetButton('clearUnlockedBtn');
    const unlockAllBtn = resetButton('unlockAllBtn');
    const scheduleTable = resetButton('scheduleTable');
    const nightQueueCard = document.getElementById('nightQueueCard');
    const workflowCard = document.getElementById('workflowCard');

    scheduleTable.addEventListener('click', handleTableClick);
    generateBtn.addEventListener('click', regenerate);
    refreshBtn.addEventListener('click', () => syncRange({ forceGenerateIfMissing: true }));
    exportBtn.addEventListener('click', exportCsv);
    clearUnlockedBtn.addEventListener('click', clearUnlockedOnly);
    if (unlockAllBtn) unlockAllBtn.addEventListener('click', unlockAllForCurrentRange);

    document.getElementById('startDateInput').addEventListener('change', () => syncRange({ forceGenerateIfMissing: true }));
    document.getElementById('endDateInput').addEventListener('change', () => syncRange({ forceGenerateIfMissing: true }));

    if (workflowCard) {
      workflowCard.addEventListener('click', (event) => {
        const rangeKey = currentSchedule?.month || appState.currentMonth;
        const workflow = getWorkflowState(rangeKey);
        if (event.target.id === 'generateCurrentStepBtn') {
          regenerate();
          return;
        }
        if (event.target.id === 'lockCurrentStepBtn') {
          const stepTitle = WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '当前步骤';
          lockCurrentStep();
          setUiFeedback({
            level: 'success',
            title: '当前步骤已锁定',
            message: '这一阶段生成的格子已锁定，后续自动排班不会再覆盖这些内容。',
            action: `已锁定 ${stepTitle}`,
          });
          renderActionStatus();
          return;
        }
        if (event.target.id === 'unlockCurrentStepBtn') {
          const stepTitle = WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '当前步骤';
          unlockCurrentStep();
          setUiFeedback({
            level: 'warn',
            title: '当前步骤已解除锁定',
            message: '这一阶段的锁定已解除，后续重新生成可能会覆盖这些内容。',
            action: `已解除 ${stepTitle} 的锁定`,
          });
          renderActionStatus();
          return;
        }
        if (event.target.id === 'prevWorkflowStepBtn') {
          workflow.currentStep = Math.max(1, workflow.currentStep - 1);
          saveAppState();
          setUiFeedback({
            level: 'info',
            title: '已切换到上一步',
            message: '你现在可以回看上一阶段的结果，必要时重新生成或重新锁定。',
            action: `当前步骤：${WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '-'}`,
          });
          renderAll();
          return;
        }
        if (event.target.id === 'nextWorkflowStepBtn') {
          workflow.currentStep = Math.min(WORKFLOW_STEPS.length, workflow.currentStep + 1);
          saveAppState();
          setUiFeedback({
            level: 'info',
            title: '已切换到下一步',
            message: '可以继续生成下一阶段，并在复核区检查新的缺口与冲突。',
            action: `当前步骤：${WORKFLOW_STEPS[workflow.currentStep - 1]?.title || '-'}`,
          });
          renderAll();
        }
      });
    }

    if (nightQueueCard) {
      nightQueueCard.addEventListener('click', (event) => {
        const subtabBtn = event.target.closest('.subtabbtn[data-subtab-group]');
        if (subtabBtn) {
          const group = subtabBtn.dataset.subtabGroup;
          const value = subtabBtn.dataset.subtab;
          nightQueueCard.querySelectorAll(`.subtabbtn[data-subtab-group="${group}"]`).forEach((btn) => btn.classList.toggle('active', btn === subtabBtn));
          nightQueueCard.querySelectorAll(`.subtab-panel[data-subtab-group="${group}"]`).forEach((panel) => {
            panel.classList.toggle('hidden', panel.dataset.subtabPanel !== value);
          });
          return;
        }
        const rangeKey = currentSchedule?.month || appState.currentMonth;
        const moveBtn = event.target.closest('[data-night-action="move-up"], [data-night-action="move-down"]');
        if (moveBtn) {
          const index = Number(moveBtn.dataset.index);
          moveNightOrderItem(rangeKey, index, moveBtn.dataset.nightAction === 'move-up' ? -1 : 1);
          regenerate();
          return;
        }
        const deleteBtn = event.target.closest('[data-night-action="delete-day"]');
        if (deleteBtn) {
          deleteNightSequenceAt(rangeKey, Number(deleteBtn.dataset.index));
          regenerate();
          return;
        }
        if (event.target.id === 'insertNightQueueBtn') {
          const index = Number(document.getElementById('nightInsertDateSelect')?.value || 0);
          const personId = document.getElementById('nightInsertPersonSelect')?.value || '';
          insertNightSequenceAt(rangeKey, index, personId);
          regenerate();
          return;
        }
        if (event.target.id === 'resetNightQueueBtn') {
          rebuildNightSequence(rangeKey);
          regenerate();
          return;
        }
        if (event.target.id === 'applyNightOrderTextBtn') {
          const rawText = document.getElementById('nightOrderTextInput')?.value || '';
          const ok = applyNightOrderText(rangeKey, rawText);
          if (!ok) {
            alert('夜班顺序文本没有识别到有效人员，请用姓名、代号或ID，并用空格/逗号分隔。');
            return;
          }
          regenerate();
        }
      });

      nightQueueCard.addEventListener('change', (event) => {
        const rangeKey = currentSchedule?.month || appState.currentMonth;
        if (event.target.id === 'nightQueueStartSelect') {
          const state = normalizeNightQueueState(rangeKey);
          state.startId = event.target.value;
          rebuildNightSequence(rangeKey);
          regenerate();
        }
      });
    }

    const quickButtons = document.getElementById('quickValueButtons');
    if (quickButtons) {
      quickButtons.addEventListener('click', (event) => {
        const btn = event.target.closest('.quick-btn');
        if (!btn) return;
        const select = document.getElementById('cellValueSelect');
        const custom = document.getElementById('cellCustomInput');
        if (select) select.value = btn.dataset.value || '';
        if (custom) custom.value = '';
        renderQuickValueButtons();
        if (selectedCell && currentSchedule) applyValueToSelected({ wholeDay: false });
      });
    }

    document.getElementById('settingsCard').addEventListener('click', (event) => {
      const subtabBtn = event.target.closest('.subtabbtn[data-subtab-group]');
      if (subtabBtn) {
        const group = subtabBtn.dataset.subtabGroup;
        const value = subtabBtn.dataset.subtab;
        document.getElementById('settingsCard').querySelectorAll(`.subtabbtn[data-subtab-group="${group}"]`).forEach((btn) => btn.classList.toggle('active', btn === subtabBtn));
        document.getElementById('settingsCard').querySelectorAll(`.subtab-panel[data-subtab-group="${group}"]`).forEach((panel) => {
          panel.classList.toggle('hidden', panel.dataset.subtabPanel !== value);
        });
        return;
      }
      if (event.target.id === 'applyBulkWhiteTargetBtn') {
        applyBulkShiftTarget('white', document.getElementById('bulkWhiteTargetInput')?.value);
        return;
      }
      if (event.target.id === 'applyBulkAssistTargetBtn') {
        applyBulkShiftTarget('assist', document.getElementById('bulkAssistTargetInput')?.value);
        return;
      }
      if (event.target.id === 'applyBulkMiddleTargetBtn') {
        applyBulkShiftTarget('middle', document.getElementById('bulkMiddleTargetInput')?.value);
        return;
      }
      if (event.target.id === 'applyBulkFestivalMolecularBtn') {
        applyBulkFestivalSpecialTarget('molecular', document.getElementById('bulkFestivalMolecularInput')?.value);
        return;
      }
      if (event.target.id === 'applyBulkFestivalWhiteMicroBtn') {
        applyBulkFestivalSpecialTarget('whiteMicro', document.getElementById('bulkFestivalWhiteMicroInput')?.value);
        return;
      }
      const removeBtn = event.target.closest('.remove-staff-btn');
      if (removeBtn) {
        const idx = Number(removeBtn.dataset.index);
        appState.settings.staff.splice(idx, 1);
        applyRuntimeSettings(appState.settings);
        renderAll();
        return;
      }
      const resetSpecialBtn = event.target.closest('.reset-special-rule-btn');
      if (resetSpecialBtn) {
        const personId = resetSpecialBtn.dataset.personId;
        const person = appState.settings.staff.find((item) => item.id === personId);
        if (!person) return;
        person.specialRules = normalizeSpecialRules();
        saveAppState();
        renderAll();
        return;
      }
      if (event.target.id === 'addPersonBtn') {
        const name = document.getElementById('newPersonName').value.trim();
        if (!name) return;
        const shortValue = document.getElementById('newPersonShort').value.trim() || name.slice(0, 1);
        const skills = normalizeSkillList(document.getElementById('newPersonSkills').value);
      const canNight = document.getElementById('newPersonCanNight').checked;
      appState.settings.staff.push({ id: slugifyId(name, shortValue), name, short: shortValue, skills, canNight, specialRules: normalizeSpecialRules() });
      applyRuntimeSettings(appState.settings);
      renderAll();
      return;
      }
      if (event.target.id === 'addRotationBtn') {
        const personToken = document.getElementById('rotationPersonInput').value.trim();
        const start = document.getElementById('rotationStartInput').value;
        const end = document.getElementById('rotationEndInput').value;
        const personId = mapPersonTokensToIds(personToken)[0] || '';
        if (!personId || !start || !end) return;
        const textarea = document.getElementById('rotationWindowsInput');
        const lines = textarea.value.trim() ? textarea.value.trim().split(/\r?\n/) : [];
        lines.push(`${STAFF_BY_ID[personId]?.name || personId} ${start} ${end}`);
        textarea.value = lines.join('\n');
        document.getElementById('rotationPersonInput').value = '';
        document.getElementById('rotationStartInput').value = '';
        document.getElementById('rotationEndInput').value = '';
        return;
      }
      if (event.target.id === 'applySettingsBtn') {
        try {
          appState.settings = collectSettingsFromPanel();
          applyRuntimeSettings(appState.settings);
          const rangeKey = renderRangeIntoHiddenInput();
          const existing = appState.workbenchByMonth[rangeKey] ? normalizeScheduleShape(appState.workbenchByMonth[rangeKey], rangeKey) : createEmptySchedule(rangeKey);
          clearRotationAssignments(existing, { dates: getMonthDates(rangeKey) });
          appState.workbenchByMonth[rangeKey] = existing;
          currentSchedule = cloneSchedule(existing);
          saveAppState();
          renderAll();
        } catch (error) {
          alert('保存设置失败：' + error.message);
        }
        return;
      }
      if (event.target.id === 'resetSettingsBtn') {
        appState.settings = getDefaultSettings();
        applyRuntimeSettings(appState.settings);
        renderAll();
        return;
      }
      if (event.target.id === 'exportSettingsBtn') {
        exportSettingsToFile();
        return;
      }
      if (event.target.id === 'importSettingsBtn') {
        document.getElementById('importSettingsFile')?.click();
      }
    });

    document.getElementById('settingsCard').addEventListener('change', (event) => {
      if (event.target.id === 'specialRulesOnlyCustomizedInput') {
        if (!appState.settingsUi) appState.settingsUi = {};
        appState.settingsUi.specialRulesOnlyCustomized = !!event.target.checked;
        saveAppState();
        renderAll();
        return;
      }
      if (event.target.id !== 'importSettingsFile') return;
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          importSettingsFromText(reader.result);
        } catch (error) {
          alert('导入配置失败：' + error.message);
        } finally {
          event.target.value = '';
        }
      };
      reader.onerror = () => {
        alert('导入配置失败：文件读取错误');
        event.target.value = '';
      };
      reader.readAsText(file, 'utf-8');
    });

    document.getElementById('settingsCard').addEventListener('input', (event) => {
      const input = event.target;
      if (input.id === 'bulkWhiteTargetInput' || input.id === 'bulkAssistTargetInput' || input.id === 'bulkMiddleTargetInput') {
        if (!appState.settingsUi) appState.settingsUi = {};
        if (!appState.settingsUi.bulkTargetDraft) appState.settingsUi.bulkTargetDraft = {};
        if (input.id === 'bulkWhiteTargetInput') appState.settingsUi.bulkTargetDraft.white = Math.max(0, Number(input.value || 0));
        if (input.id === 'bulkAssistTargetInput') appState.settingsUi.bulkTargetDraft.assist = Math.max(0, Number(input.value || 0));
        if (input.id === 'bulkMiddleTargetInput') appState.settingsUi.bulkTargetDraft.middle = Math.max(0, Number(input.value || 0));
        saveAppState();
        return;
      }
      if (input.classList.contains('target-input')) {
        const personId = input.dataset.personId;
        const field = input.dataset.targetField;
        if (!appState.settings.shiftTargets) appState.settings.shiftTargets = normalizeShiftTargets({}, appState.settings.staff || []);
        if (!appState.settings.shiftTargets[personId]) appState.settings.shiftTargets[personId] = { white: 0, assist: 0, middle: 0 };
        appState.settings.shiftTargets[personId][field] = Math.max(0, Number(input.value || 0));
        saveAppState();
        return;
      }
      if (input.classList.contains('festival-special-target-input')) {
        const personId = input.dataset.personId;
        const field = input.dataset.specialTargetField;
        if (!appState.settings.festivalSpecialTargets) appState.settings.festivalSpecialTargets = normalizeFestivalSpecialTargets({}, appState.settings.staff || []);
        if (!appState.settings.festivalSpecialTargets[personId]) appState.settings.festivalSpecialTargets[personId] = { molecular: 0, whiteMicro: 0 };
        appState.settings.festivalSpecialTargets[personId][field] = Math.max(0, Number(input.value || 0));
        saveAppState();
        return;
      }
      if (input.classList.contains('special-rule-input')) {
        const personId = input.dataset.personId;
        const field = input.dataset.ruleField;
        const person = appState.settings.staff.find((item) => item.id === personId);
        if (!person) return;
        person.specialRules = normalizeSpecialRules({ ...(person.specialRules || {}), [field]: Math.max(0, Number(input.value || 0)) });
        saveAppState();
        renderSettingsPanel();
        return;
      }
      if (input.classList.contains('special-rule-text')) {
        const personId = input.dataset.personId;
        const field = input.dataset.ruleField;
        const person = appState.settings.staff.find((item) => item.id === personId);
        if (!person) return;
        person.specialRules = normalizeSpecialRules({ ...(person.specialRules || {}), [field]: input.value || '' });
        saveAppState();
        renderSettingsPanel();
        return;
      }
      if (!input.classList.contains('staff-input') && !input.classList.contains('staff-check')) return;
      const idx = Number(input.dataset.index);
      const field = input.dataset.field;
      if (!appState.settings.staff[idx]) return;
      if (field === 'canNight') appState.settings.staff[idx][field] = input.checked;
      else if (field === 'skills') appState.settings.staff[idx][field] = normalizeSkillList(input.value);
      else appState.settings.staff[idx][field] = input.value;
      saveAppState();
    });

    document.getElementById('settingsCard').addEventListener('change', (event) => {
      const input = event.target;
      if (!input.classList.contains('special-rule-check')) return;
      const personId = input.dataset.personId;
      const field = input.dataset.ruleField;
      const person = appState.settings.staff.find((item) => item.id === personId);
      if (!person) return;
      person.specialRules = normalizeSpecialRules({ ...(person.specialRules || {}), [field]: !!input.checked });
      saveAppState();
      renderSettingsPanel();
    });
  }

  ensureEnhancedState();
  injectEnhancedStyles();
  enhanceTopBar();
  insertSettingsAndLedgerCards();
  bindEnhancedEvents();
  renderValueOptions();
  renderQuickValueButtons();
  const parsedRange = parseRangeKey(appState.currentMonth);
  if (document.getElementById('startDateInput')) document.getElementById('startDateInput').value = parsedRange.startDate;
  if (document.getElementById('endDateInput')) document.getElementById('endDateInput').value = parsedRange.endDate;
  syncRange({ forceGenerateIfMissing: true });
})();



