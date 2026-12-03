import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { state, getWardTime, getEffectiveAssignment, getOrgDefinitions } from '../js/state.js';
import { syncGoogleSheetData } from '../js/sheets.js';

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
  state.isSyncing = false;
  state.lastSyncError = false;
  state.dataWarnings = [];
}

const FIXTURES = {
  gid2002153882: [
    '#,Name',
    '1,Brother Alpha',
    '2,Brother Beta',
    '3,Note about speaking schedule'
  ].join('\n'),
  gid1: [
    '#,Ward,Building,Address,2026 Time,2027 Time',
    '1,Sandy 2nd,Stake Center,"123 Main St, Sandy, UT",9:00 AM,10:30 AM',
    '2,Mingo Branch,Mingo Chapel,"456 Oak Ave, Sandy, UT",10:15 AM,10:15 AM'
  ].join('\n'),
  gid2014075500: [
    'Role,Name,Organization',
    'RS Pres,Jane Doe,Relief Society',
    'YW Pres,Mary Smith,Young Women',
    'YM Pres,John Taylor,Young Men',
    'Prep Lead,Sam Lee,Missionary Prep'
  ].join('\n'),
  gid2: [
    'Year,Month,Theme',
    '2026,December,"Peace, ""Goodwill"", and Joy"',
    '2027,January,Following the Savior'
  ].join('\n'),
  gid3: [
    'Year,Month,Speaker,Title,URL',
    '2026,December,Russell M. Nelson,"The Lord Jesus Christ Will Come Again",https://example.com/talk1',
    '2027,January,Dallin H. Oaks,"Following Christ, Always",https://example.com/talk2'
  ].join('\n'),
  gid1849874196: [
    'Month,Sandy 2nd,Mingo Branch',
    'December,Brother Alpha,Brother Beta',
    'January,Brother Beta,Brother Alpha'
  ].join('\n'),
  gid2009813730: [
    'Month,Sandy 2nd,Mingo Branch',
    'December,RS Pres,Prep Lead',
    'January,YW Pres,YM Pres'
  ].join('\n'),
  overrides: [
    'Year,Month,Ward,Role,Replacement,Note,Hide Swap Badge',
    '2026,December,Sandy 2nd,High Council,Brother Sub,"Covering, travel",FALSE',
    '2026,December,Mingo Branch,Companion,YM Pres,Preserved original assignment,TRUE'
  ].join('\n')
};

function makeFetchMock(handler) {
  return async (url) => {
    const result = handler(String(url));
    if (result === null || result === undefined) {
      return { ok: false, status: 404, text: async () => '' };
    }
    if (result instanceof Error) {
      throw result;
    }
    return { ok: true, status: 200, text: async () => result };
  };
}

beforeEach(() => {
  resetState();
});

test('syncGoogleSheetData parses all tabs, quoted CSV, per-year ward times, static 12-month grid, and overrides', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = makeFetchMock((url) => {
    if (url.includes('sheet=Overrides')) return FIXTURES.overrides;
    const match = url.match(/gid=(\d+)/);
    return match ? FIXTURES[`gid${match[1]}`] : null;
  });

  const badges = [];
  let readyCalled = false;

  try {
    await syncGoogleSheetData({
      setStatusBadge: (type, text) => badges.push({ type, text }),
      onDataReady: () => { readyCalled = true; }
    });

    assert.equal(readyCalled, true);
    assert.equal(state.isDataLoaded, true);
    assert.equal(state.lastSyncError, false);
    assert.equal(badges.at(-1).type, 'live');

    // Roster ignores "speaking" note row
    assert.deepEqual(state.highCouncil.map(h => h.name), ['Brother Alpha', 'Brother Beta']);

    // Wards parse quoted addresses and per-year times
    assert.equal(state.wards.length, 2);
    assert.equal(state.wards[0].address, '123 Main St, Sandy, UT');
    assert.equal(getWardTime('Sandy 2nd', '2026-12'), '9:00 AM');
    assert.equal(getWardTime('Sandy 2nd', '2027-01'), '10:30 AM');
    assert.equal(getWardTime('Mingo Branch', '2026-12'), '10:15 AM');
    assert.equal(getWardTime('Mingo Branch', '2027-01'), '10:15 AM');
    // Unpopulated future year returns Time TBD instead of leaking prior year's time
    assert.equal(getWardTime('Sandy 2nd', '2028-01'), 'Time TBD');

    // Companion Speakers parses Organization column into dynamic orgDefinitions and preserves order
    assert.deepEqual(state.companionRoleOrder, ['RS Pres', 'YW Pres', 'YM Pres', 'Prep Lead']);
    const orgs = getOrgDefinitions();
    assert.deepEqual(orgs.ORG_RS, { name: 'Relief Society', roles: ['RS Pres'] });
    assert.deepEqual(orgs.ORG_YM, { name: 'Young Men', roles: ['YM Pres'] });
    assert.deepEqual(orgs.ORG_MISSIONARY_PREP, { name: 'Missionary Prep', roles: ['Prep Lead'] });

    // Themes & talks handle escaped quotes and commas
    assert.equal(state.themes['2026-12'].theme, 'Peace, "Goodwill", and Joy');
    assert.equal(state.themes['2026-12'].talks[0].title, 'The Lord Jesus Christ Will Come Again');
    assert.equal(state.themes['2027-01'].talks[0].title, 'Following Christ, Always');

    // Periods include populated 2026/2027 themes plus rolling 12-month lookahead from static template
    const periodKeys = state.periods.map(p => p.key);
    assert.ok(periodKeys.includes('2026-12'));
    assert.ok(periodKeys.includes('2027-01'));
    assert.ok(periodKeys.indexOf('2026-12') < periodKeys.indexOf('2027-01'));
    assert.ok(periodKeys.length >= 12, 'Expected rolling 12-month lookahead periods');

    // Static 12-month grid pairs with 2026-12 and 2027-01; override applies only to 2026-12
    const dec2026 = getEffectiveAssignment('Sandy 2nd', '2026-12');
    assert.equal(dec2026.hc, 'Brother Sub');
    assert.equal(dec2026.hcOverridden, true);
    assert.equal(dec2026.hcNote, 'Covering, travel');
    assert.equal(dec2026.compName, 'Jane Doe');

    // Silent override (Hide Swap Badge = TRUE) applies replacement without swap indicator or note
    const mingoDec2026 = getEffectiveAssignment('Mingo Branch', '2026-12');
    assert.equal(mingoDec2026.compRole, 'YM Pres');
    assert.equal(mingoDec2026.compName, 'John Taylor');
    assert.equal(mingoDec2026.compOverridden, false);
    assert.equal(mingoDec2026.compNote, '');

    const jan2027 = getEffectiveAssignment('Sandy 2nd', '2027-01');
    assert.equal(jan2027.hc, 'Brother Beta');
    assert.equal(jan2027.hcOverridden, false);
    assert.equal(jan2027.compName, 'Mary Smith');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('syncGoogleSheetData falls back to gviz endpoint when published CSV fails', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = makeFetchMock((url) => {
    if (url.includes('/pub?')) return null; // force gviz fallback
    if (url.includes('sheet=High%20Council')) return FIXTURES.gid2002153882;
    if (url.includes('sheet=Wards')) return FIXTURES.gid1;
    if (url.includes('sheet=Companion%20Speakers')) return FIXTURES.gid2014075500;
    if (url.includes('sheet=Themes')) return FIXTURES.gid2;
    if (url.includes('sheet=Talks')) return FIXTURES.gid3;
    if (url.includes('sheet=Schedule')) return FIXTURES.gid1849874196;
    if (url.includes('sheet=Companion%20Schedule')) return FIXTURES.gid2009813730;
    if (url.includes('sheet=Overrides')) return FIXTURES.overrides;
    return null;
  });

  const badges = [];
  try {
    await syncGoogleSheetData({
      setStatusBadge: (type, text) => badges.push({ type, text })
    });
    assert.equal(badges.at(-1).type, 'live');
    assert.equal(state.wards.length, 2);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('syncGoogleSheetData supports legacy single Time column and explicit multi-year schedule rows', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = makeFetchMock((url) => {
    if (url.includes('sheet=Overrides')) return 'Year,Month,Ward,Role,Replacement,Note';
    const match = url.match(/gid=(\d+)/);
    if (!match) return null;
    if (match[1] === '1') {
      return [
        '#,Ward,Building,Address,Time',
        '1,Sandy 2nd,Stake Center,123 Main St,9:30 AM'
      ].join('\n');
    }
    if (match[1] === '1849874196') {
      return [
        'Year,Month,Sandy 2nd',
        '2026,December,Brother Alpha',
        '2027,January,Brother Beta'
      ].join('\n');
    }
    if (match[1] === '2014075500') {
      return [
        'Role,Name',
        'RS Pres,Jane Doe',
        'YW Pres,Mary Smith'
      ].join('\n');
    }
    return FIXTURES[`gid${match[1]}`] || null;
  });

  try {
    await syncGoogleSheetData();
    assert.equal(getWardTime('Sandy 2nd', '2026-12'), '9:30 AM');
    assert.equal(getWardTime('Sandy 2nd', '2027-01'), '9:30 AM');
    assert.equal(getEffectiveAssignment('Sandy 2nd', '2026-12').hc, 'Brother Alpha');
    assert.equal(getEffectiveAssignment('Sandy 2nd', '2027-01').hc, 'Brother Beta');
    // Without Organization column, falls back to default ORG_DEFINITIONS
    assert.deepEqual(state.orgDefinitions, {});
    assert.ok(getOrgDefinitions().ORG_RS.roles.includes('RS Pres'));
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('syncGoogleSheetData sets warn status badge when sheet has integrity issues like double-booking', async () => {
  const prevFetch = globalThis.fetch;
  const prevWarn = console.warn;
  console.warn = () => {};
  globalThis.fetch = makeFetchMock((url) => {
    if (url.includes('sheet=Overrides')) return 'Year,Month,Ward,Role,Replacement,Note';
    const match = url.match(/gid=(\d+)/);
    if (!match) return null;
    if (match[1] === '1849874196') {
      // Both wards assigned Brother Alpha in January -> double-booking
      return [
        'Month,Sandy 2nd,Mingo Branch',
        'December,Brother Alpha,Brother Beta',
        'January,Brother Alpha,Brother Alpha'
      ].join('\n');
    }
    return FIXTURES[`gid${match[1]}`] || null;
  });

  const badges = [];
  try {
    await syncGoogleSheetData({
      setStatusBadge: (type, text) => badges.push({ type, text })
    });
    assert.ok(state.dataWarnings.some(w => w.includes('Double-booked High Councilor: Brother Alpha')));
    assert.equal(badges.at(-1).type, 'warn');
    assert.match(badges.at(-1).text, /Sheet Check:/);
  } finally {
    globalThis.fetch = prevFetch;
    console.warn = prevWarn;
  }
});

test('syncGoogleSheetData sets error badge offline without cache and warn badge offline with cache', async () => {
  const prevFetch = globalThis.fetch;
  const prevWarn = console.warn;
  globalThis.fetch = makeFetchMock(() => new Error('Network offline'));
  console.warn = () => {};

  const badges1 = [];
  try {
    await syncGoogleSheetData({
      setStatusBadge: (type, text) => badges1.push({ type, text })
    });
    assert.equal(state.lastSyncError, true);
    assert.equal(badges1.at(-1).type, 'error');

    // Now seed cached data and retry offline
    state.wards = [{ id: 1, name: 'Sandy 2nd', time: '9:00 AM', timesByYear: { 2026: '9:00 AM' } }];
    const badges2 = [];
    await syncGoogleSheetData({
      setStatusBadge: (type, text) => badges2.push({ type, text })
    });
    assert.equal(state.lastSyncError, true);
    assert.equal(badges2.at(-1).type, 'warn');
  } finally {
    globalThis.fetch = prevFetch;
    console.warn = prevWarn;
  }
});
