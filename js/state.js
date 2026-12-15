// -------------------------------------------------------------
// App Build Info & Constants
// -------------------------------------------------------------
export const APP_VERSION = '3.0.10';
export const APP_UPDATED = 'Dec 15, 2026';

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const ORG_DEFINITIONS = {
  'ORG_RS': { name: 'Relief Society', roles: ['RS Pres', 'RS 1st', 'RS 2nd', 'RS Sec'] },
  'ORG_YW': { name: 'Young Women', roles: ['YW Pres', 'YW 1st', 'YW 2nd', 'YW Sec'] },
  'ORG_PRIMARY': { name: 'Primary', roles: ['Primary Pres', 'Primary 1st', 'Primary 2nd', 'Primary Sec'] },
  'ORG_YM': { name: 'Young Men', roles: ['YM 1st', 'YM 2nd', 'YM Sec'] },
  'ORG_SS': { name: 'Sunday School', roles: ['SS 1st', 'SS 2nd'] },
  'ORG_CLERKS': { name: 'Stake Clerks & Sec', roles: ['Stake Exec Sec', 'Stake Clerk', 'Stake Asst Clerk'] }
};

export const VALID_TABS = ['highCouncil', 'companion', 'ward', 'month'];
export const LOOKAHEAD_MONTHS = 12;

const STORAGE_KEY = 'stakeScheduleState_v1';
const DATA_CACHE_KEY = 'stakeScheduleDataCache_v5';

const KNOWN_ORG_KEYS = {
  'relief society': 'ORG_RS',
  'young women': 'ORG_YW',
  'primary': 'ORG_PRIMARY',
  'young men': 'ORG_YM',
  'sunday school': 'ORG_SS',
  'stake clerks & sec': 'ORG_CLERKS',
  'stake clerks': 'ORG_CLERKS'
};

export function getOrgKeyForName(orgName) {
  const clean = String(orgName || '').trim();
  if (!clean) return '';
  const known = KNOWN_ORG_KEYS[clean.toLowerCase()];
  if (known) return known;
  const slug = clean.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return slug ? `ORG_${slug}` : '';
}

export function getOrgDefinitions() {
  if (state.orgDefinitions && Object.keys(state.orgDefinitions).length > 0) {
    return state.orgDefinitions;
  }
  return ORG_DEFINITIONS;
}

// -------------------------------------------------------------
// Shared Dynamic Store & UI State
// -------------------------------------------------------------
export const state = {
  highCouncil: [],
  wards: [],
  companionRoles: {},
  companionRoleOrder: [],
  orgDefinitions: {},
  themes: {},
  hcScheduleGrid: {},
  compScheduleGrid: {},
  overrides: [],
  periods: [],
  isDataLoaded: false,
  currentTab: 'highCouncil',
  currentSelection: '',
  savedSelections: { highCouncil: '', companion: '', ward: '', month: '' },
  showPastMonths: false,
  showOffMonths: false,
  isSyncing: false,
  lastSyncError: false,
  dataWarnings: []
};

// -------------------------------------------------------------
// Multi-Year Period Helpers (Canonical key: "YYYY-MM")
// -------------------------------------------------------------
export function parsePeriod(monthInput, yearInput = null) {
  const rawMonth = String(monthInput || '').trim();
  if (!rawMonth) return null;

  // Support already-canonical "YYYY-MM"
  const canonicalMatch = rawMonth.match(/^(\d{4})-(\d{2})$/);
  if (canonicalMatch) {
    const year = parseInt(canonicalMatch[1], 10);
    const monthIndex = parseInt(canonicalMatch[2], 10) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      return { key: rawMonth, year, month: MONTHS[monthIndex], monthIndex };
    }
    return null;
  }

  // Extract optional year embedded in month string (e.g. "January 2027" or "Jan 2027")
  let embeddedYear = null;
  const yearInMonth = rawMonth.match(/\b(20\d{2})\b/);
  if (yearInMonth) {
    embeddedYear = parseInt(yearInMonth[1], 10);
  }

  const cleanedMonth = rawMonth.replace(/\b20\d{2}\b/, '').trim().toLowerCase();
  const monthIndex = MONTHS.findIndex(m => {
    const ml = m.toLowerCase();
    return ml === cleanedMonth || ml.slice(0, 3) === cleanedMonth;
  });
  if (monthIndex === -1) return null;

  let year = embeddedYear;
  if (year === null && yearInput !== null && yearInput !== undefined && String(yearInput).trim() !== '') {
    const parsedYear = parseInt(String(yearInput).trim(), 10);
    if (!Number.isNaN(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100) {
      year = parsedYear;
    }
  }
  if (year === null) {
    year = new Date().getFullYear();
  }

  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  return { key, year, month: MONTHS[monthIndex], monthIndex };
}

export function getCurrentPeriodKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function isPeriodPast(periodOrKey) {
  const p = typeof periodOrKey === 'string' ? parsePeriod(periodOrKey) : periodOrKey;
  if (!p) return false;
  const now = new Date();
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();
  return p.year < nowYear || (p.year === nowYear && p.monthIndex < nowMonth);
}

export function isPeriodCurrent(periodOrKey) {
  const p = typeof periodOrKey === 'string' ? parsePeriod(periodOrKey) : periodOrKey;
  if (!p) return false;
  const now = new Date();
  return p.year === now.getFullYear() && p.monthIndex === now.getMonth();
}

export function hasMultipleYears() {
  const years = new Set(state.periods.map(p => p.year));
  return years.size > 1;
}

export function formatPeriodLabel(periodOrKey, { forceYear = false } = {}) {
  const p = typeof periodOrKey === 'string' ? parsePeriod(periodOrKey) : periodOrKey;
  if (!p) return String(periodOrKey || '');
  const nowYear = new Date().getFullYear();
  if (forceYear || hasMultipleYears() || p.year !== nowYear) {
    return `${p.month} ${p.year}`;
  }
  return p.month;
}

export function hasStaticScheduleTemplate() {
  const monthSet = new Set(MONTHS);
  const checkGrid = (grid) =>
    Object.values(grid || {}).some(wardMap =>
      Object.entries(wardMap || {}).some(([k, val]) => Boolean(val) && monthSet.has(k))
    );
  return checkGrid(state.hcScheduleGrid) || checkGrid(state.compScheduleGrid);
}

export function rebuildPeriods({ now = new Date(), lookaheadMonths = LOOKAHEAD_MONTHS } = {}) {
  const periodMap = new Map();
  const addYearMonthKey = (key) => {
    if (!key || !/^\d{4}-\d{2}$/.test(key) || periodMap.has(key)) return;
    const parsed = parsePeriod(key);
    if (parsed) periodMap.set(parsed.key, parsed);
  };

  Object.entries(state.themes).forEach(([k, data]) => {
    if (data && ((data.theme && data.theme.trim()) || (data.talks && data.talks.length > 0))) {
      addYearMonthKey(k);
    }
  });

  state.overrides.forEach(ov => {
    if (ov.periodKey) addYearMonthKey(ov.periodKey);
  });

  Object.values(state.hcScheduleGrid).forEach(wardMap => {
    Object.entries(wardMap || {}).forEach(([k, val]) => {
      if (val) addYearMonthKey(k);
    });
  });

  Object.values(state.compScheduleGrid).forEach(wardMap => {
    Object.entries(wardMap || {}).forEach(([k, val]) => {
      if (val) addYearMonthKey(k);
    });
  });

  // Always project a rolling lookahead window when a static 12-month rotation template exists
  // so speakers can view upcoming assignments even before future themes/talks are finalized.
  if (lookaheadMonths > 0 && hasStaticScheduleTemplate()) {
    const startYear = now.getFullYear();
    const startMonthIdx = now.getMonth();
    for (let i = 0; i < lookaheadMonths; i++) {
      const totalMonths = startYear * 12 + startMonthIdx + i;
      const y = Math.floor(totalMonths / 12);
      const mIdx = totalMonths % 12;
      addYearMonthKey(`${y}-${String(mIdx + 1).padStart(2, '0')}`);
    }
  }

  // Fallback if no year-specific themes/overrides/rows or template exist yet
  if (periodMap.size === 0) {
    const year = now.getFullYear();
    MONTHS.forEach(m => {
      const p = parsePeriod(m, year);
      if (p) periodMap.set(p.key, p);
    });
  }

  state.periods = Array.from(periodMap.values()).sort((a, b) => a.key.localeCompare(b.key));
}

// -------------------------------------------------------------
// Offline Cache Persistence
// -------------------------------------------------------------
export function hasAnyScheduleData() {
  return (
    state.highCouncil.length > 0 ||
    state.wards.length > 0 ||
    Object.keys(state.companionRoles).length > 0
  );
}

export function loadCachedSheetData() {
  try {
    const raw = localStorage.getItem(DATA_CACHE_KEY);
    if (!raw) return false;
    const cached = JSON.parse(raw);
    if (!cached || typeof cached !== 'object') return false;
    if (Array.isArray(cached.HIGH_COUNCIL)) state.highCouncil = cached.HIGH_COUNCIL;
    if (Array.isArray(cached.WARDS)) state.wards = cached.WARDS;
    if (cached.COMPANION_ROLES && typeof cached.COMPANION_ROLES === 'object') state.companionRoles = cached.COMPANION_ROLES;
    if (Array.isArray(cached.COMPANION_ROLE_ORDER)) state.companionRoleOrder = cached.COMPANION_ROLE_ORDER;
    if (cached.ORG_DEFINITIONS && typeof cached.ORG_DEFINITIONS === 'object') state.orgDefinitions = cached.ORG_DEFINITIONS;
    if (cached.THEMES && typeof cached.THEMES === 'object') state.themes = cached.THEMES;
    if (cached.HC_SCHEDULE_GRID && typeof cached.HC_SCHEDULE_GRID === 'object') state.hcScheduleGrid = cached.HC_SCHEDULE_GRID;
    if (cached.COMP_SCHEDULE_GRID && typeof cached.COMP_SCHEDULE_GRID === 'object') state.compScheduleGrid = cached.COMP_SCHEDULE_GRID;
    if (Array.isArray(cached.OVERRIDES)) state.overrides = cached.OVERRIDES;
    rebuildPeriods();
    validateScheduleData();
    return hasAnyScheduleData();
  } catch (e) {
    return false;
  }
}

export function saveCachedSheetData() {
  try {
    localStorage.setItem(DATA_CACHE_KEY, JSON.stringify({
      savedAt: Date.now(),
      HIGH_COUNCIL: state.highCouncil,
      WARDS: state.wards,
      COMPANION_ROLES: state.companionRoles,
      COMPANION_ROLE_ORDER: state.companionRoleOrder,
      ORG_DEFINITIONS: state.orgDefinitions,
      THEMES: state.themes,
      HC_SCHEDULE_GRID: state.hcScheduleGrid,
      COMP_SCHEDULE_GRID: state.compScheduleGrid,
      OVERRIDES: state.overrides
    }));
  } catch (e) {
    // Ignore storage quota/private mode errors
  }
}

// -------------------------------------------------------------
// Ward & Escaping Helpers
// -------------------------------------------------------------
export function getWardInfo(wardName) {
  const found = state.wards.find(w => w.name.trim().toLowerCase() === (wardName || '').trim().toLowerCase());
  return found || { name: wardName || 'Unknown Ward', building: '', address: '', time: '10:00 AM', timesByYear: {} };
}

export function getWardTime(wardOrName, periodOrKey = null) {
  const ward = typeof wardOrName === 'string' ? getWardInfo(wardOrName) : (wardOrName || {});
  const parsed = periodOrKey
    ? (typeof periodOrKey === 'string' ? parsePeriod(periodOrKey) : periodOrKey)
    : null;
  const targetYear = parsed ? parsed.year : new Date().getFullYear();

  const hasYearTimes = Boolean(ward.hasYearTimes) || (ward.timesByYear && Object.keys(ward.timesByYear).length > 0);
  if (hasYearTimes) {
    return (ward.timesByYear && ward.timesByYear[targetYear]) || 'Time TBD';
  }
  return ward.time || '10:00 AM';
}

export function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const match = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const meridiem = match[3].toUpperCase();
  if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null;
  if (meridiem === 'AM') {
    if (hours === 12) hours = 0;
  } else if (hours !== 12) {
    hours += 12;
  }
  return hours * 60 + mins;
}

export function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// -------------------------------------------------------------
// View State Persistence & URL Sync
// -------------------------------------------------------------
export function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && VALID_TABS.includes(parsed.tab)) {
        state.currentTab = parsed.tab;
      }
      if (parsed && parsed.selections && typeof parsed.selections === 'object') {
        VALID_TABS.forEach(t => {
          if (typeof parsed.selections[t] === 'string') {
            state.savedSelections[t] = parsed.selections[t];
          }
        });
      }
      if (typeof parsed.showPastMonths === 'boolean') state.showPastMonths = parsed.showPastMonths;
      if (typeof parsed.showOffMonths === 'boolean') state.showOffMonths = parsed.showOffMonths;
    }
  } catch (e) {
    // Ignore storage errors in private browsing or restricted environments
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab');
    const urlSelect = params.get('select');
    if (urlTab && VALID_TABS.includes(urlTab)) {
      state.currentTab = urlTab;
    }
    if (urlSelect) {
      state.savedSelections[state.currentTab] = urlSelect;
    }
  } catch (e) {
    // Ignore URL parsing errors
  }

  state.currentSelection = state.savedSelections[state.currentTab] || '';
}

export function syncUrlParams() {
  if (!state.isDataLoaded || !state.currentSelection) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', state.currentTab);
    url.searchParams.set('select', state.currentSelection);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch (e) {
    // Ignore history API errors
  }
}

export function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      tab: state.currentTab,
      selections: state.savedSelections,
      showPastMonths: state.showPastMonths,
      showOffMonths: state.showOffMonths
    }));
  } catch (e) {
    // Ignore storage quota/private mode errors
  }
  syncUrlParams();
}

// -------------------------------------------------------------
// Schedule Resolution with Overrides Support
// -------------------------------------------------------------
export function resolveCompanionOverride(rawValue) {
  const val = String(rawValue || '').trim();
  if (!val) return { role: '', name: '' };

  const roleEntries = Object.entries(state.companionRoles || {});
  const findCanonicalRole = (candidate) => {
    const target = candidate.trim().toLowerCase();
    const found = roleEntries.find(([r]) => r.toLowerCase() === target);
    return found ? { role: found[0], name: found[1] || found[0] } : null;
  };

  // 1. Exact role key match (e.g. "RS Pres")
  const direct = findCanonicalRole(val);
  if (direct) return direct;

  // 2. "Name (Role)" (e.g. "Jennifer Wright (RS Pres)") or "Role (Name)"
  const parenMatch = val.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (parenMatch) {
    const outer = parenMatch[1].trim();
    const inner = parenMatch[2].trim();
    const roleFromInner = findCanonicalRole(inner);
    if (roleFromInner) return { role: roleFromInner.role, name: outer || roleFromInner.name };
    const roleFromOuter = findCanonicalRole(outer);
    if (roleFromOuter) return { role: roleFromOuter.role, name: inner || roleFromOuter.name };
  }

  // 3. Exact companion person name match (e.g. "Jennifer Wright")
  const byName = roleEntries.find(([, person]) => person && person.trim().toLowerCase() === val.toLowerCase());
  if (byName) return { role: byName[0], name: byName[1] };

  // 4. Guest speaker / Returned Missionary fallback
  return { role: val, name: val };
}

export function getEffectiveAssignment(wardName, periodKey) {
  const period = parsePeriod(periodKey);
  const monthName = period ? period.month : '';
  const hcWard = state.hcScheduleGrid[wardName] || {};
  const compWard = state.compScheduleGrid[wardName] || {};

  // Prefer year-specific override/grid cell if present, otherwise use the static 12-month template
  let origHC = hcWard[periodKey] || (monthName && hcWard[monthName]) || '';
  let origCompRole = compWard[periodKey] || (monthName && compWard[monthName]) || '';
  let origCompName = origCompRole ? (state.companionRoles[origCompRole] || origCompRole) : '';

  let hc = origHC;
  let hcOverridden = false;
  let hcFromOverride = false;
  let hcNote = '';

  let compRole = origCompRole;
  let compName = origCompName;
  let compOverridden = false;
  let compFromOverride = false;
  let compNote = '';

  const generalNotes = [];

  state.overrides.forEach(ov => {
    if (ov.periodKey === periodKey && ov.ward.toLowerCase() === wardName.toLowerCase()) {
      const type = ov.roleType.toLowerCase();
      const isSilent = Boolean(ov.hideSwap);
      if (type.includes('high council') || type === 'hc') {
        if (ov.replacement) {
          hc = ov.replacement;
          hcFromOverride = true;
          if (isSilent) {
            origHC = hc;
            hcOverridden = false;
          } else {
            hcOverridden = (hc.toLowerCase() !== origHC.toLowerCase());
          }
        }
        if (ov.note && !isSilent) hcNote = ov.note;
      } else if (type.includes('companion') || type === 'comp') {
        if (ov.replacement) {
          const resolved = resolveCompanionOverride(ov.replacement);
          compRole = resolved.role;
          compName = resolved.name;
          compFromOverride = true;
          if (isSilent) {
            origCompRole = compRole;
            origCompName = compName;
            compOverridden = false;
          } else {
            compOverridden = (compRole.toLowerCase() !== origCompRole.toLowerCase());
          }
        }
        if (ov.note && !isSilent) compNote = ov.note;
      } else if (!isSilent) {
        const msg = [ov.replacement, ov.note].filter(Boolean).join(' — ');
        if (msg) generalNotes.push(msg);
      }
    }
  });

  return {
    origHC,
    hc,
    hcOverridden,
    hcFromOverride,
    hcNote,
    origCompRole,
    origCompName,
    compRole,
    compName,
    compOverridden,
    compFromOverride,
    compNote,
    generalNotes
  };
}

// -------------------------------------------------------------
// Schedule Data Integrity Validation
// -------------------------------------------------------------
export function validateScheduleData() {
  const warnings = [];
  const wardNamesLower = new Set(state.wards.map(w => w.name.trim().toLowerCase()));
  const hasHcGrid = Object.keys(state.hcScheduleGrid).length > 0;
  const hasCompRoles = Object.keys(state.companionRoles).length > 0;

  // 1. Every ward should have High Council schedule entries (catches renamed ward headers)
  if (hasHcGrid) {
    state.wards.forEach(w => {
      const wardGrid = state.hcScheduleGrid[w.name];
      if (!wardGrid || Object.keys(wardGrid).length === 0) {
        warnings.push(`Ward "${w.name}" is missing from the High Council schedule`);
      }
    });
  }

  // 2. Every role in Companion Schedule should exist in Companion Speakers (catches typos)
  if (hasCompRoles) {
    const validRoles = new Set(Object.keys(state.companionRoles));
    const seenUnknown = new Set();
    Object.entries(state.compScheduleGrid).forEach(([wardName, slots]) => {
      Object.entries(slots || {}).forEach(([slot, role]) => {
        if (role && !validRoles.has(role)) {
          const sig = `${wardName}|${slot}|${role}`;
          if (!seenUnknown.has(sig)) {
            seenUnknown.add(sig);
            warnings.push(`Unknown companion role "${role}" in ${wardName} (${slot})`);
          }
        }
      });
    });
  }

  // 3. Every Override ward should match a real ward (catches silent override misses)
  if (wardNamesLower.size > 0) {
    state.overrides.forEach(ov => {
      if (ov.ward && !wardNamesLower.has(ov.ward.trim().toLowerCase())) {
        warnings.push(`Override references unknown ward "${ov.ward}" (${ov.periodKey})`);
      }
    });
  }

  // 4. No High Councilor or Companion double-booked in the same upcoming period.
  //    Base-template double-bookings are always flagged; intentional override
  //    double-duty is allowed as long as meeting times do not overlap (< 60 min apart).
  const hasDoubleBookConflict = (assignments) => {
    for (let i = 0; i < assignments.length; i++) {
      for (let j = i + 1; j < assignments.length; j++) {
        const a = assignments[i];
        const b = assignments[j];
        if (!a.fromOverride && !b.fromOverride) return true;
        if (a.minutes !== null && b.minutes !== null && Math.abs(a.minutes - b.minutes) < 60) {
          return true;
        }
      }
    }
    return false;
  };

  state.periods.forEach(period => {
    if (isPeriodPast(period)) return;
    const hcBySpeaker = new Map();
    const compByRole = new Map();

    state.wards.forEach(w => {
      const eff = getEffectiveAssignment(w.name, period.key);
      const time = getWardTime(w, period);
      const minutes = parseTimeToMinutes(time);
      if (eff.hc) {
        const key = eff.hc.toLowerCase();
        if (!hcBySpeaker.has(key)) hcBySpeaker.set(key, { name: eff.hc, assignments: [] });
        hcBySpeaker.get(key).assignments.push({ ward: w.name, time, minutes, fromOverride: eff.hcFromOverride });
      }
      if (eff.compRole) {
        const key = eff.compRole.toLowerCase();
        if (!compByRole.has(key)) compByRole.set(key, { role: eff.compRole, assignments: [] });
        compByRole.get(key).assignments.push({ ward: w.name, time, minutes, fromOverride: eff.compFromOverride });
      }
    });

    const label = formatPeriodLabel(period, { forceYear: true });
    hcBySpeaker.forEach(({ name, assignments }) => {
      if (assignments.length > 1 && hasDoubleBookConflict(assignments)) {
        warnings.push(`Double-booked High Councilor: ${name} in ${label} (${assignments.map(a => a.ward).join(', ')})`);
      }
    });
    compByRole.forEach(({ role, assignments }) => {
      if (assignments.length > 1 && hasDoubleBookConflict(assignments)) {
        warnings.push(`Double-booked Companion: ${role} in ${label} (${assignments.map(a => a.ward).join(', ')})`);
      }
    });
  });

  // 5. No same-building/same-time collisions on Wards for active years (skip Time TBD)
  const activeYears = Array.from(new Set(state.periods.filter(p => !isPeriodPast(p)).map(p => p.year)));
  activeYears.forEach(year => {
    const bySlot = new Map();
    state.wards.forEach(w => {
      if (!w.building) return;
      const time = getWardTime(w, `${year}-01`);
      if (!time || time === 'Time TBD') return;
      const slotKey = `${w.building.trim().toLowerCase()}|${time.trim().toLowerCase()}`;
      if (!bySlot.has(slotKey)) bySlot.set(slotKey, { building: w.building, time, wards: [] });
      bySlot.get(slotKey).wards.push(w.name);
    });
    bySlot.forEach(({ building, time, wards }) => {
      if (wards.length > 1) {
        warnings.push(`Building time collision in ${year}: ${building} at ${time} (${wards.join(', ')})`);
      }
    });
  });

  // 6. Ward meeting time completeness (current year required; no partial future years)
  const yearModeWards = state.wards.filter(w => Boolean(w.hasYearTimes) || (w.timesByYear && Object.keys(w.timesByYear).length > 0));
  if (yearModeWards.length > 0 && state.wards.length > 0) {
    const curYear = new Date().getFullYear();
    const missingCurYear = state.wards
      .filter(w => !(w.timesByYear && w.timesByYear[curYear]))
      .map(w => w.name);
    if (missingCurYear.length > 0 && activeYears.includes(curYear)) {
      warnings.push(`Missing ${curYear} meeting time for ${missingCurYear.join(', ')}`);
    }

    const populatedYears = new Set();
    state.wards.forEach(w => {
      Object.keys(w.timesByYear || {}).forEach(yr => populatedYears.add(Number(yr)));
    });
    [...populatedYears].sort((a, b) => a - b).forEach(yr => {
      if (yr === curYear) return;
      const missing = state.wards
        .filter(w => !(w.timesByYear && w.timesByYear[yr]))
        .map(w => w.name);
      if (missing.length > 0 && missing.length < state.wards.length) {
        warnings.push(`Incomplete ${yr} meeting times — missing for ${missing.join(', ')}`);
      }
    });
  }

  // 7. No High Councilor or Companion repeats the same ward in the 12-month template
  Object.entries(state.hcScheduleGrid).forEach(([wardName, slots]) => {
    const bySpeaker = new Map();
    MONTHS.forEach(m => {
      const speaker = slots && slots[m];
      if (!speaker) return;
      const key = speaker.toLowerCase();
      if (!bySpeaker.has(key)) bySpeaker.set(key, { name: speaker, months: [] });
      bySpeaker.get(key).months.push(m);
    });
    bySpeaker.forEach(({ name, months }) => {
      if (months.length > 1) {
        warnings.push(`Repeat ward in annual schedule: High Councilor ${name} in ${wardName} (${months.join(', ')})`);
      }
    });
  });

  Object.entries(state.compScheduleGrid).forEach(([wardName, slots]) => {
    const byRole = new Map();
    MONTHS.forEach(m => {
      const role = slots && slots[m];
      if (!role) return;
      const key = role.toLowerCase();
      if (!byRole.has(key)) byRole.set(key, { role, months: [] });
      byRole.get(key).months.push(m);
    });
    byRole.forEach(({ role, months }) => {
      if (months.length > 1) {
        warnings.push(`Repeat ward in annual schedule: Companion ${role} in ${wardName} (${months.join(', ')})`);
      }
    });
  });

  // 8. No High Councilor + Companion role is paired more than once in the 12-month template
  const hcCompPairs = new Map();
  Object.entries(state.compScheduleGrid).forEach(([wardName, compSlots]) => {
    const hcSlots = state.hcScheduleGrid[wardName];
    if (!hcSlots || !compSlots) return;
    MONTHS.forEach(m => {
      const hc = hcSlots[m];
      const compRole = compSlots[m];
      if (!hc || !compRole) return;
      const pairKey = `${hc.toLowerCase()}|${compRole.toLowerCase()}`;
      if (!hcCompPairs.has(pairKey)) hcCompPairs.set(pairKey, { hc, compRole, slots: [] });
      hcCompPairs.get(pairKey).slots.push(`${m} (${wardName})`);
    });
  });
  hcCompPairs.forEach(({ hc, compRole, slots }) => {
    if (slots.length > 1) {
      warnings.push(`Repeat High Council + Companion pairing in annual schedule: ${hc} & ${compRole} (${slots.join(', ')})`);
    }
  });

  state.dataWarnings = warnings;
  return warnings;
}
