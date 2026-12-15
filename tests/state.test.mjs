import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  state,
  MONTHS,
  ORG_DEFINITIONS,
  LOOKAHEAD_MONTHS,
  parsePeriod,
  getCurrentPeriodKey,
  isPeriodPast,
  isPeriodCurrent,
  hasMultipleYears,
  formatPeriodLabel,
  hasStaticScheduleTemplate,
  rebuildPeriods,
  validateScheduleData,
  getOrgKeyForName,
  getOrgDefinitions,
  getWardInfo,
  getWardTime,
  parseTimeToMinutes,
  escapeHTML,
  getEffectiveAssignment,
  resolveCompanionOverride,
  saveCachedSheetData,
  loadCachedSheetData,
  loadSavedState
} from '../js/state.js';

function resetState() {
  state.highCouncil = [];
  state.wards = [];
  state.companionRoles = {};
  state.companionRoleOrder = [];
  state.orgDefinitions = {};
  state.themes = {};
  state.hcScheduleGrid = {};
  state.compScheduleGrid = {};
  state.overrides = [];
  state.periods = [];
  state.isDataLoaded = false;
  state.currentTab = 'highCouncil';
  state.currentSelection = '';
  state.savedSelections = { highCouncil: '', companion: '', ward: '', month: '' };
  state.showPastMonths = false;
  state.showOffMonths = false;
  state.isSyncing = false;
  state.lastSyncError = false;
  state.dataWarnings = [];
}

beforeEach(() => {
  resetState();
});

test('parsePeriod handles canonical, month+year, abbreviated, embedded year, and invalid inputs', () => {
  assert.deepEqual(parsePeriod('2026-01'), {
    key: '2026-01',
    year: 2026,
    month: 'January',
    monthIndex: 0
  });
  assert.deepEqual(parsePeriod('December', '2026'), {
    key: '2026-12',
    year: 2026,
    month: 'December',
    monthIndex: 11
  });
  assert.deepEqual(parsePeriod('Jan', 2027), {
    key: '2027-01',
    year: 2027,
    month: 'January',
    monthIndex: 0
  });
  assert.deepEqual(parsePeriod('February 2027'), {
    key: '2027-02',
    year: 2027,
    month: 'February',
    monthIndex: 1
  });
  assert.equal(parsePeriod(''), null);
  assert.equal(parsePeriod('NotAMonth', 2026), null);
  assert.equal(parsePeriod('2026-13'), null);
  assert.equal(parsePeriod('2026-00'), null);
});

test('isPeriodPast and isPeriodCurrent compare accurately against today', () => {
  const now = new Date();
  const curKey = getCurrentPeriodKey();
  const pastYearKey = `${now.getFullYear() - 1}-06`;
  const futureYearKey = `${now.getFullYear() + 1}-06`;

  assert.equal(isPeriodCurrent(curKey), true);
  assert.equal(isPeriodPast(curKey), false);

  assert.equal(isPeriodPast(pastYearKey), true);
  assert.equal(isPeriodCurrent(pastYearKey), false);

  assert.equal(isPeriodPast(futureYearKey), false);
  assert.equal(isPeriodCurrent(futureYearKey), false);
});

test('rebuildPeriods sorts cross-year periods, skips blanks, and ignores static month-name grid keys when lookahead is 0', () => {
  state.themes = {
    '2027-01': { theme: 'Faith in Christ', talks: [] },
    '2026-12': { theme: 'Birth of the Savior', talks: [] },
    '2027-02': { theme: '   ', talks: [] }, // empty theme & no talks -> ignored
    '2027-03': { theme: '', talks: [{ speaker: 'Elder X', title: 'Hope', url: '' }] }
  };
  state.overrides = [
    { periodKey: '2026-11', year: 2026, month: 'November', ward: 'Sandy 2nd', roleType: 'HC', replacement: 'Alice', note: '' }
  ];
  // Static 12-month keys should NOT add bogus periods directly
  state.hcScheduleGrid = {
    'Sandy 2nd': { January: 'Bob', February: 'Carol', '2027-04': 'Dave' }
  };

  rebuildPeriods({ lookaheadMonths: 0 });

  assert.deepEqual(
    state.periods.map(p => p.key),
    ['2026-11', '2026-12', '2027-01', '2027-03', '2027-04']
  );
  assert.equal(hasMultipleYears(), true);
  assert.equal(formatPeriodLabel('2026-12'), 'December 2026');
  assert.equal(formatPeriodLabel('2027-01'), 'January 2027');
});

test('rebuildPeriods projects a rolling 12-month lookahead when a static template exists', () => {
  state.hcScheduleGrid = {
    'Sandy 2nd': { January: 'Bob', July: 'Carol', December: 'Dave' }
  };
  state.themes = {
    '2026-10': { theme: 'Past Theme', talks: [] },
    '2026-12': { theme: 'Current Theme', talks: [] },
    '2028-02': { theme: 'Far Future Theme', talks: [] }
  };

  assert.equal(hasStaticScheduleTemplate(), true);
  assert.equal(LOOKAHEAD_MONTHS, 12);

  // Anchor at December 2026 -> rolling 12 months covers 2026-12 through 2027-11
  rebuildPeriods({ now: new Date(2026, 11, 2) });

  assert.deepEqual(
    state.periods.map(p => p.key),
    [
      '2026-10',
      '2026-12',
      '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06',
      '2027-07', '2027-08', '2027-09', '2027-10', '2027-11',
      '2028-02'
    ]
  );
});

test('rebuildPeriods falls back to 12 months of current year when no year-specific data exists', () => {
  rebuildPeriods();
  assert.equal(state.periods.length, 12);
  assert.equal(state.periods[0].month, MONTHS[0]);
  assert.equal(state.periods[11].month, MONTHS[11]);
  assert.equal(hasMultipleYears(), false);
  assert.equal(formatPeriodLabel(state.periods[0]), 'January');
  assert.equal(formatPeriodLabel(state.periods[0], { forceYear: true }), `January ${new Date().getFullYear()}`);
});

test('getWardTime resolves per-year meeting times and falls back cleanly', () => {
  state.wards = [
    {
      id: 1,
      name: 'Sandy 2nd',
      building: 'Stake Center',
      address: '123 Main St',
      time: '9:00 AM',
      timesByYear: { 2026: '9:00 AM', 2027: '10:30 AM' }
    },
    {
      id: 2,
      name: 'Mingo Branch',
      building: 'Mingo Chapel',
      address: '456 Oak Ave',
      time: '10:15 AM',
      timesByYear: { 2026: '10:15 AM' }
    }
  ];

  assert.equal(getWardTime('Sandy 2nd', '2026-12'), '9:00 AM');
  assert.equal(getWardTime('Sandy 2nd', '2027-01'), '10:30 AM');
  assert.equal(getWardTime('sandy 2nd', parsePeriod('2027-06')), '10:30 AM');

  // Blank 2027 time does NOT fall back to 2026 time — returns Time TBD
  assert.equal(getWardTime('Mingo Branch', '2027-01'), 'Time TBD');

  // Unknown ward falls back to 10:00 AM
  assert.equal(getWardTime('Unknown Ward', '2026-12'), '10:00 AM');
  assert.equal(getWardInfo('Unknown Ward').time, '10:00 AM');
});

test('getEffectiveAssignment pairs 12-month template across years and isolates overrides by year', () => {
  state.companionRoles = {
    'RS Pres': 'Jane Doe',
    'YW Pres': 'Mary Smith'
  };
  state.hcScheduleGrid = {
    'Sandy 2nd': {
      January: 'Brother Alpha',
      February: 'Brother Beta',
      '2027-02': 'Brother Explicit'
    }
  };
  state.compScheduleGrid = {
    'Sandy 2nd': {
      January: 'RS Pres',
      February: 'YW Pres'
    }
  };
  state.overrides = [
    {
      periodKey: '2026-01',
      year: 2026,
      month: 'January',
      ward: 'sandy 2nd',
      roleType: 'High Council',
      replacement: 'Brother Sub',
      note: 'Out of town'
    },
    {
      periodKey: '2026-01',
      year: 2026,
      month: 'January',
      ward: 'Sandy 2nd',
      roleType: 'Companion',
      replacement: 'YW Pres',
      note: 'Swapped'
    },
    {
      periodKey: '2026-01',
      year: 2026,
      month: 'January',
      ward: 'Sandy 2nd',
      roleType: 'General',
      replacement: '',
      note: 'Ward Conference moved'
    }
  ];

  // 2026-01 gets overrides
  const jan2026 = getEffectiveAssignment('Sandy 2nd', '2026-01');
  assert.equal(jan2026.origHC, 'Brother Alpha');
  assert.equal(jan2026.hc, 'Brother Sub');
  assert.equal(jan2026.hcOverridden, true);
  assert.equal(jan2026.hcNote, 'Out of town');
  assert.equal(jan2026.origCompRole, 'RS Pres');
  assert.equal(jan2026.origCompName, 'Jane Doe');
  assert.equal(jan2026.compRole, 'YW Pres');
  assert.equal(jan2026.compName, 'Mary Smith');
  assert.equal(jan2026.compOverridden, true);
  assert.equal(jan2026.compNote, 'Swapped');
  assert.deepEqual(jan2026.generalNotes, ['Ward Conference moved']);

  // 2027-01 uses the exact same 12-month template WITHOUT 2026 overrides bleeding over
  const jan2027 = getEffectiveAssignment('Sandy 2nd', '2027-01');
  assert.equal(jan2027.hc, 'Brother Alpha');
  assert.equal(jan2027.hcOverridden, false);
  assert.equal(jan2027.compRole, 'RS Pres');
  assert.equal(jan2027.compName, 'Jane Doe');
  assert.equal(jan2027.compOverridden, false);
  assert.deepEqual(jan2027.generalNotes, []);

  // Explicit YYYY-MM grid cell takes precedence over static month template
  const feb2027 = getEffectiveAssignment('Sandy 2nd', '2027-02');
  assert.equal(feb2027.hc, 'Brother Explicit');

  // Silent override (hideSwap: true) replaces speaker cleanly with no swap badge, strike-through, or note
  state.overrides.push({
    periodKey: '2027-01',
    year: 2027,
    month: 'January',
    ward: 'Sandy 2nd',
    roleType: 'Companion',
    replacement: 'YW Pres',
    note: 'Internal clerk note',
    hideSwap: true
  });
  const silentJan2027 = getEffectiveAssignment('Sandy 2nd', '2027-01');
  assert.equal(silentJan2027.compRole, 'YW Pres');
  assert.equal(silentJan2027.compName, 'Mary Smith');
  assert.equal(silentJan2027.origCompRole, 'YW Pres');
  assert.equal(silentJan2027.origCompName, 'Mary Smith');
  assert.equal(silentJan2027.compOverridden, false);
  assert.equal(silentJan2027.compNote, '');

  // resolveCompanionOverride handles "Name (Role)", "Role (Name)", plain role, plain name, and guest/RM fallback
  assert.deepEqual(resolveCompanionOverride('Mary Smith (YW Pres)'), { role: 'YW Pres', name: 'Mary Smith' });
  assert.deepEqual(resolveCompanionOverride('YW Pres (Mary Smith)'), { role: 'YW Pres', name: 'Mary Smith' });
  assert.deepEqual(resolveCompanionOverride('RS Pres'), { role: 'RS Pres', name: 'Jane Doe' });
  assert.deepEqual(resolveCompanionOverride('Jane Doe'), { role: 'RS Pres', name: 'Jane Doe' });
  assert.deepEqual(resolveCompanionOverride('Former Leader (RS Pres)'), { role: 'RS Pres', name: 'Former Leader' });
  assert.deepEqual(resolveCompanionOverride('Elder Smith (RM)'), { role: 'Elder Smith (RM)', name: 'Elder Smith (RM)' });

  // Override formatted as "Name (Role)" resolves cleanly into canonical compRole & compName
  state.overrides.push({
    periodKey: '2028-01',
    year: 2028,
    month: 'January',
    ward: 'Sandy 2nd',
    roleType: 'Companion',
    replacement: 'Mary Smith (YW Pres)',
    note: '',
    hideSwap: false
  });
  const formattedJan2028 = getEffectiveAssignment('Sandy 2nd', '2028-01');
  assert.equal(formattedJan2028.compRole, 'YW Pres');
  assert.equal(formattedJan2028.compName, 'Mary Smith');
  assert.equal(formattedJan2028.compOverridden, true);
});

test('escapeHTML sanitizes all special HTML characters', () => {
  assert.equal(
    escapeHTML(`<script>alert("x" & 'y')</script>`),
    '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
  );
  assert.equal(escapeHTML(''), '');
  assert.equal(escapeHTML(null), '');
});

test('getOrgKeyForName and getOrgDefinitions map known/custom orgs and fall back cleanly', () => {
  assert.equal(getOrgKeyForName('Relief Society'), 'ORG_RS');
  assert.equal(getOrgKeyForName('Young Women'), 'ORG_YW');
  assert.equal(getOrgKeyForName('Stake Clerks & Sec'), 'ORG_CLERKS');
  assert.equal(getOrgKeyForName('Missionary Prep'), 'ORG_MISSIONARY_PREP');
  assert.equal(getOrgKeyForName(''), '');

  // Empty state.orgDefinitions falls back to default ORG_DEFINITIONS
  assert.equal(getOrgDefinitions(), ORG_DEFINITIONS);

  // Sheet-driven orgDefinitions takes precedence when populated
  const custom = { ORG_MISSIONARY_PREP: { name: 'Missionary Prep', roles: ['Prep Lead'] } };
  state.orgDefinitions = custom;
  assert.equal(getOrgDefinitions(), custom);
});

test('validateScheduleData passes on clean data and catches missing wards, typos, double-bookings, and time collisions', () => {
  const futureYear = new Date().getFullYear() + 1;
  state.wards = [
    { id: 1, name: 'Sandy 2nd', building: 'East Building', time: '9:00 AM', timesByYear: { [futureYear]: '9:00 AM' } },
    { id: 2, name: 'Hidden Creek', building: 'East Building', time: '10:30 AM', timesByYear: { [futureYear]: '10:30 AM' } }
  ];
  state.companionRoles = { 'RS Pres': 'Jane Doe', 'YW Pres': 'Mary Smith' };
  state.hcScheduleGrid = {
    'Sandy 2nd': { January: 'Brother Alpha' },
    'Hidden Creek': { January: 'Brother Beta' }
  };
  state.compScheduleGrid = {
    'Sandy 2nd': { January: 'RS Pres' },
    'Hidden Creek': { January: 'YW Pres' }
  };
  state.themes = { [`${futureYear}-01`]: { theme: 'Faith', talks: [] } };
  rebuildPeriods({ lookaheadMonths: 0 });

  assert.deepEqual(validateScheduleData(), []);

  // Introduce 5 distinct data issues
  state.wards.push({ id: 3, name: 'Fairoaks', building: 'East Building', time: '9:00 AM', timesByYear: { [futureYear]: '9:00 AM' } }); // missing from hcScheduleGrid + collides with Sandy 2nd at 9:00 AM
  state.hcScheduleGrid['Hidden Creek'].January = 'Brother Alpha'; // HC double-booked
  state.compScheduleGrid['Hidden Creek'].January = 'RS Pres'; // Companion double-booked
  state.compScheduleGrid['Sandy 2nd'].February = 'RS President'; // Unknown role typo
  state.overrides = [
    { periodKey: `${futureYear}-01`, year: futureYear, month: 'January', ward: 'Sandy 2nd Ward', roleType: 'HC', replacement: 'Sub', note: '' }
  ]; // Unknown ward typo

  const warnings = validateScheduleData();
  assert.ok(warnings.some(w => w.includes('Fairoaks') && w.includes('missing')), 'Should catch missing ward');
  assert.ok(warnings.some(w => w.includes('Unknown companion role "RS President"')), 'Should catch unknown companion role');
  assert.ok(warnings.some(w => w.includes('unknown ward "Sandy 2nd Ward"')), 'Should catch unknown override ward');
  assert.ok(warnings.some(w => w.includes('Double-booked High Councilor: Brother Alpha')), 'Should catch HC double-booking');
  assert.ok(warnings.some(w => w.includes('Double-booked Companion: RS Pres')), 'Should catch Companion double-booking');
  assert.ok(warnings.some(w => w.includes('Building time collision') && w.includes('East Building')), 'Should catch building time collision');

  // Ward time completeness: partial future year warns, all-TBD future year does NOT warn
  state.wards = [
    { id: 1, name: 'Sandy 2nd', building: 'East Building', time: '9:00 AM', hasYearTimes: true, timesByYear: { [new Date().getFullYear()]: '9:00 AM', [futureYear]: '10:30 AM' } },
    { id: 2, name: 'Hidden Creek', building: 'East Building', time: '10:30 AM', hasYearTimes: true, timesByYear: { [new Date().getFullYear()]: '10:30 AM' } }
  ];
  state.hcScheduleGrid = { 'Sandy 2nd': { January: 'Brother Alpha' }, 'Hidden Creek': { January: 'Brother Beta' } };
  state.compScheduleGrid = { 'Sandy 2nd': { January: 'RS Pres' }, 'Hidden Creek': { January: 'YW Pres' } };
  state.overrides = [];
  const partialWarnings = validateScheduleData();
  assert.ok(partialWarnings.some(w => w.includes(`Incomplete ${futureYear} meeting times`) && w.includes('Hidden Creek')));

  // When ALL wards are TBD for futureYear, no incomplete warning and no false Time TBD collision
  delete state.wards[0].timesByYear[futureYear];
  assert.deepEqual(validateScheduleData(), []);

  // Repeat ward in annual 12-month template (HC and Companion)
  state.hcScheduleGrid['Sandy 2nd'].February = 'Brother Alpha';
  state.compScheduleGrid['Hidden Creek'].February = 'YW Pres';
  const repeatWardWarnings = validateScheduleData();
  assert.ok(repeatWardWarnings.some(w => w.includes('Repeat ward') && w.includes('Brother Alpha') && w.includes('Sandy 2nd')));
  assert.ok(repeatWardWarnings.some(w => w.includes('Repeat ward') && w.includes('YW Pres') && w.includes('Hidden Creek')));

  // Repeat HC + Companion pairing in annual 12-month template (even in different wards/months)
  state.hcScheduleGrid = {
    'Sandy 2nd': { January: 'Brother Alpha', February: 'Brother Beta' },
    'Hidden Creek': { January: 'Brother Beta', February: 'Brother Alpha' }
  };
  state.compScheduleGrid = {
    'Sandy 2nd': { January: 'RS Pres', February: 'YW Pres' },
    'Hidden Creek': { January: 'YW Pres', February: 'RS Pres' }
  };
  const repeatPairWarnings = validateScheduleData();
  assert.ok(repeatPairWarnings.some(w => w.includes('Repeat High Council + Companion pairing') && w.includes('Brother Alpha') && w.includes('RS Pres')));
  assert.ok(repeatPairWarnings.some(w => w.includes('Repeat High Council + Companion pairing') && w.includes('Brother Beta') && w.includes('YW Pres')));

  // parseTimeToMinutes & override double-duty rules
  assert.equal(parseTimeToMinutes('9:00 AM'), 540);
  assert.equal(parseTimeToMinutes('10:15 AM'), 615);
  assert.equal(parseTimeToMinutes('12:00 PM'), 720);
  assert.equal(parseTimeToMinutes('1:30 PM'), 810);
  assert.equal(parseTimeToMinutes('Time TBD'), null);

  state.wards = [
    { id: 1, name: 'Fairoaks', building: 'East Building', time: '9:00 AM', timesByYear: { [futureYear]: '9:00 AM' } },
    { id: 2, name: 'Riverbend', building: 'Stake Center', time: '12:00 PM', timesByYear: { [futureYear]: '12:00 PM' } },
    { id: 3, name: 'Mingo Branch', building: 'Mingo Building', time: '10:15 AM', timesByYear: { [futureYear]: '10:15 AM' } },
    { id: 4, name: 'Sandy 2nd', building: 'East Building', time: '10:30 AM', timesByYear: { [futureYear]: '10:30 AM' } }
  ];
  state.hcScheduleGrid = {
    Fairoaks: { January: 'Brother Alpha' },
    Riverbend: { January: 'Brother Beta' },
    'Mingo Branch': { January: 'Brother Gamma' },
    'Sandy 2nd': { January: 'Brother Delta' }
  };
  state.compScheduleGrid = {};

  // Non-overlapping override double-duty (9:00 AM + 12:00 PM = 180 min apart) is allowed
  state.overrides = [
    { periodKey: `${futureYear}-01`, year: futureYear, month: 'January', ward: 'Fairoaks', roleType: 'High Council', replacement: 'Brother Beta', note: 'Switch', hideSwap: false }
  ];
  assert.deepEqual(validateScheduleData(), []);

  // Overlapping override double-duty (10:15 AM + 10:30 AM = 15 min apart) IS flagged
  state.overrides = [
    { periodKey: `${futureYear}-01`, year: futureYear, month: 'January', ward: 'Mingo Branch', roleType: 'High Council', replacement: 'Brother Delta', note: 'Conflict', hideSwap: false }
  ];
  const overlapWarnings = validateScheduleData();
  assert.ok(overlapWarnings.some(w => w.includes('Double-booked High Councilor: Brother Delta')));
});

test('cache persistence and loadSavedState work with localStorage and URL params', () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  const prevWindow = globalThis.window;

  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };
  globalThis.window = {
    location: { search: '?tab=ward&select=Sandy%202nd' }
  };

  try {
    state.wards = [{ id: 1, name: 'Sandy 2nd', time: '9:00 AM', timesByYear: { 2026: '9:00 AM', 2027: '10:30 AM' } }];
    state.themes = { '2026-12': { theme: 'Christmas', talks: [] } };
    saveCachedSheetData();

    resetState();
    const loaded = loadCachedSheetData();
    assert.equal(loaded, true);
    assert.equal(state.wards.length, 1);
    assert.equal(getWardTime('Sandy 2nd', '2027-01'), '10:30 AM');
    assert.deepEqual(state.periods.map(p => p.key), ['2026-12']);

    loadSavedState();
    assert.equal(state.currentTab, 'ward');
    assert.equal(state.currentSelection, 'Sandy 2nd');
  } finally {
    globalThis.localStorage = prevStorage;
    globalThis.window = prevWindow;
  }
});
