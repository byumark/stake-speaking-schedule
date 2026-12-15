import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { state, rebuildPeriods } from '../js/state.js';
import { renderCards } from '../js/render.js';
import { copyScheduleToClipboard } from '../js/export.js';

// Minimal DOM stub for zero-dependency render/export smoke tests
function createFakeElement(tag = 'div') {
  let _innerHTML = '';
  return {
    tagName: tag.toUpperCase(),
    className: '',
    children: [],
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(val) {
      _innerHTML = String(val);
      this.children = [];
    },
    appendChild(node) {
      if (node && node.isFragment) {
        this.children.push(...node.children);
      } else {
        this.children.push(node);
      }
      return node;
    },
    toHTML() {
      return _innerHTML + this.children.map(c => c.toHTML()).join('');
    }
  };
}

let feedEl;
let prevDocument;
let prevNavigator;
let prevWindow;
let copiedText;

function seedTestData() {
  const yearNow = new Date().getFullYear();
  const nextYear = yearNow + 1;

  state.highCouncil = [
    { id: 1, name: 'Brother Alpha' },
    { id: 2, name: 'Brother Beta' }
  ];
  state.wards = [
    {
      id: 1,
      name: 'Sandy 2nd',
      building: 'Stake Center',
      address: '123 Main St',
      time: '9:00 AM',
      timesByYear: { [yearNow]: '9:00 AM', [nextYear]: '10:30 AM' }
    },
    {
      id: 2,
      name: 'Mingo Branch',
      building: 'Mingo Chapel',
      address: '456 Oak Ave',
      time: '10:15 AM',
      timesByYear: { [yearNow]: '10:15 AM' }
    }
  ];
  state.companionRoles = {
    'RS Pres': 'Jane Doe',
    'YW Pres': 'Mary Smith',
    'Prep Lead': 'Sam Lee'
  };
  state.orgDefinitions = {
    ORG_RS: { name: 'Relief Society', roles: ['RS Pres'] },
    ORG_YW: { name: 'Young Women', roles: ['YW Pres'] },
    ORG_MISSIONARY_PREP: { name: 'Missionary Prep', roles: ['Prep Lead'] }
  };
  state.themes = {
    [`${yearNow}-12`]: {
      theme: 'Peace & <Joy>',
      talks: [{ speaker: 'Elder X', title: 'Test Talk', url: 'https://example.com' }]
    },
    [`${nextYear}-01`]: {
      theme: 'New Year Theme',
      talks: []
    }
  };
  state.hcScheduleGrid = {
    'Sandy 2nd': { December: 'Brother Alpha', January: 'Brother Alpha' },
    'Mingo Branch': { December: 'Brother Beta', January: 'Brother Beta' }
  };
  state.compScheduleGrid = {
    'Sandy 2nd': { December: 'RS Pres', January: 'RS Pres' },
    'Mingo Branch': { December: 'YW Pres', January: 'YW Pres' }
  };
  state.overrides = [
    {
      periodKey: `${yearNow}-12`,
      year: yearNow,
      month: 'December',
      ward: 'Sandy 2nd',
      roleType: 'Companion',
      replacement: 'YW Pres',
      note: 'Swapped for travel'
    }
  ];
  state.isDataLoaded = true;
  state.lastSyncError = false;
  state.showPastMonths = true;
  state.showOffMonths = false;
  rebuildPeriods();

  return { yearNow, nextYear };
}

beforeEach(() => {
  copiedText = '';
  feedEl = createFakeElement('div');
  prevDocument = globalThis.document;
  prevNavigator = globalThis.navigator;
  prevWindow = globalThis.window;

  globalThis.document = {
    getElementById: (id) => (id === 'scheduleFeed' ? feedEl : null),
    createElement: (tag) => createFakeElement(tag),
    createDocumentFragment: () => ({
      isFragment: true,
      children: [],
      appendChild(node) { this.children.push(node); }
    })
  };
  globalThis.window = { isSecureContext: true };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (text) => { copiedText = text; }
      }
    }
  });
});

afterEach(() => {
  globalThis.document = prevDocument;
  globalThis.window = prevWindow;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: prevNavigator
  });
});

test('renderCards renders Ward view with multi-year ward times, escaped HTML, and isolated overrides', () => {
  const { yearNow, nextYear } = seedTestData();
  state.currentTab = 'ward';
  state.currentSelection = 'Sandy 2nd';

  renderCards();
  const html = feedEl.toHTML();

  // Summary strip lists both years' times
  assert.match(html, new RegExp(`${yearNow}: 9:00 AM · ${nextYear}: 10:30 AM`));
  // Both times appear in cards
  assert.match(html, /9:00 AM/);
  assert.match(html, /10:30 AM/);
  // Theme HTML is escaped
  assert.match(html, /Peace &amp; &lt;Joy&gt;/);
  // Override applies only to yearNow-12 (Updated badge shown once), while internal override note is never displayed
  assert.equal((html.match(/>Updated</g) || []).length, 1);
  assert.doesNotMatch(html, /Swapped for travel/);
  // Lookahead months without approved themes/talks render "Theme to be announced"
  assert.match(html, /Theme to be announced/);
  assert.match(html, /Conference talks to be announced\./);
  // Building name links to Google Maps address instead of duplicating address text
  assert.match(html, /href="https:\/\/maps\.google\.com\/\?q=123%20Main%20St"[^>]*>Stake Center<\/a>/);
  // Companion position sits below companion's name, not inline with COMPANION header
  assert.match(html, /COMPANION<\/span>[\s\S]*?Jane Doe<\/button>\s*<div[^>]*>RS Pres<\/div>/);
  // Keep Tailwind `group` on <summary>, not <details>, so hovering the drawer doesn't underline all talk links
  assert.doesNotMatch(html, /<details[^>]*\bgroup\b/);
});

test('renderCards renders High Council, Companion Individual, Companion Org, and Month views cleanly', () => {
  const { yearNow, nextYear } = seedTestData();

  const cases = [
    { tab: 'highCouncil', selection: 'Brother Alpha', expect: [/9:00 AM/, /10:30 AM/, /Sandy 2nd/, /Test Talk/], forbid: [/Swapped for travel/] },
    { tab: 'companion', selection: 'RS Pres', expect: [/Covered by Mary Smith/, /10:30 AM/], forbid: [/Test Talk/, /New Year Theme/, /talks-drawer/, /Swapped for travel/] },
    { tab: 'companion', selection: 'ORG_RS', expect: [/Swapped/, /Mary Smith/, /Jane Doe/], forbid: [/Test Talk/, /New Year Theme/, /talks-drawer/, /Swapped for travel/] },
    { tab: 'month', selection: `${nextYear}-01`, expect: [/New Year Theme/, /10:30 AM/, /Time TBD/, /COMPANION<\/span>[\s\S]*?Jane Doe<\/button>\s*<div[^>]*>RS Pres<\/div>/], forbid: [/Swapped for travel/] },
    { tab: 'month', selection: `${yearNow}-12`, expect: [/9:00 AM/, />Updated</], forbid: [/Swapped for travel/] }
  ];

  for (const c of cases) {
    state.currentTab = c.tab;
    state.currentSelection = c.selection;
    renderCards();
    const html = feedEl.toHTML();
    for (const re of c.expect) {
      assert.match(html, re, `Expected ${re} in ${c.tab}/${c.selection}`);
    }
    for (const re of c.forbid) {
      assert.doesNotMatch(html, re, `Did not expect ${re} in ${c.tab}/${c.selection}`);
    }
  }
});

test('renderCards renders loading skeleton and offline error state', () => {
  state.isDataLoaded = false;
  renderCards();
  assert.match(feedEl.toHTML(), /animate-pulse/);

  state.isDataLoaded = true;
  state.lastSyncError = true;
  state.highCouncil = [];
  state.wards = [];
  state.companionRoles = {};
  renderCards();
  assert.match(feedEl.toHTML(), /Unable to load schedule from Google Sheets/);
});

test('copyScheduleToClipboard outputs accurate per-year ward times and overrides across all views', async () => {
  const { yearNow, nextYear } = seedTestData();
  let toastMsg = '';
  const showToast = (m) => { toastMsg = m; };

  // Ward export
  state.currentTab = 'ward';
  state.currentSelection = 'Sandy 2nd';
  await copyScheduleToClipboard(showToast);
  assert.equal(toastMsg, 'Schedule text copied to clipboard!');
  assert.match(copiedText, new RegExp(`December ${yearNow}.*\\(9:00 AM\\)`));
  assert.match(copiedText, new RegExp(`January ${nextYear}.*\\(10:30 AM\\)`));
  assert.match(copiedText, /Replaced Jane Doe/);

  // Companion Org export includes override sub tag
  state.currentTab = 'companion';
  state.currentSelection = 'ORG_RS';
  await copyScheduleToClipboard(showToast);
  assert.match(copiedText, /\[Sub for Jane Doe\]/);
  assert.match(copiedText, /Sandy 2nd at 9:00 AM/);
  assert.match(copiedText, /Sandy 2nd at 10:30 AM/);

  // Month export for next year uses 2027 time for Sandy 2nd and Time TBD for Mingo Branch (unset in nextYear)
  state.currentTab = 'month';
  state.currentSelection = `${nextYear}-01`;
  await copyScheduleToClipboard(showToast);
  assert.match(copiedText, /Sandy 2nd \(10:30 AM\)/);
  assert.match(copiedText, /Mingo Branch \(Time TBD\)/);

  // Sheet-driven custom organization view renders and exports cleanly
  state.compScheduleGrid['Mingo Branch'].January = 'Prep Lead';
  state.currentTab = 'companion';
  state.currentSelection = 'ORG_MISSIONARY_PREP';
  renderCards();
  assert.match(feedEl.toHTML(), /Sam Lee/);
  assert.match(feedEl.toHTML(), /Missionary Prep/);
  await copyScheduleToClipboard(showToast);
  assert.match(copiedText, /Missionary Prep Presidency Schedule/);
  assert.match(copiedText, /Prep Lead \(Sam Lee\)/);

  // Silent override (hideSwap: true) renders without Updated/Swapped/Covered badges or notes
  state.overrides = [
    {
      periodKey: `${yearNow}-12`,
      year: yearNow,
      month: 'December',
      ward: 'Sandy 2nd',
      roleType: 'Companion',
      replacement: 'YW Pres',
      note: 'Internal note',
      hideSwap: true
    }
  ];
  state.currentTab = 'ward';
  state.currentSelection = 'Sandy 2nd';
  renderCards();
  const wardHtml = feedEl.toHTML();
  assert.match(wardHtml, /Mary Smith/);
  assert.doesNotMatch(wardHtml, />Updated</);
  assert.doesNotMatch(wardHtml, /Internal note/);

  // Original speaker (RS Pres) does NOT get a "Covered by" ghost card for a silent override
  state.currentTab = 'companion';
  state.currentSelection = 'RS Pres';
  renderCards();
  assert.doesNotMatch(feedEl.toHTML(), /Covered by Mary Smith/);

  // Same-month override double-duty groups BOTH wards into ONE month card (side-by-side on desktop)
  // in chronological meeting-time order, with a single theme drawer and "Covering for ..." badge
  state.wards[0].timesByYear[nextYear] = '12:00 PM';
  state.wards[1].timesByYear[nextYear] = '9:00 AM';
  state.overrides = [
    {
      periodKey: `${nextYear}-01`,
      year: nextYear,
      month: 'January',
      ward: 'Mingo Branch',
      roleType: 'High Council',
      replacement: 'Brother Alpha',
      note: 'Switch',
      hideSwap: false
    }
  ];
  state.currentTab = 'highCouncil';
  state.currentSelection = 'Brother Alpha';
  renderCards();
  const hcHtml = feedEl.toHTML();
  assert.match(hcHtml, /2 wards/);
  assert.match(hcHtml, /md:grid-cols-2/);
  assert.match(hcHtml, /Covering for Brother Beta/);
  assert.match(hcHtml, /Mingo Branch[\s\S]*?9:00 AM[\s\S]*?Sandy 2nd[\s\S]*?12:00 PM/);
  assert.equal((hcHtml.match(/New Year Theme/g) || []).length, 1, 'Grouped multi-ward month should show one shared theme');
  await copyScheduleToClipboard(showToast);
  assert.match(copiedText, /Mingo Branch \(9:00 AM\) \[Sub for Brother Beta\][\s\S]*Sandy 2nd \(12:00 PM\)/);

  // Relieved High Council card ("Covered by ...") omits theme drawer since speaker is off
  state.currentTab = 'highCouncil';
  state.currentSelection = 'Brother Beta';
  renderCards();
  const relievedHtml = feedEl.toHTML();
  assert.match(relievedHtml, /Covered by Brother Alpha/);
  assert.doesNotMatch(relievedHtml, /New Year Theme/);

  // Companion Organization view shows Sub badge + struck-through original HC on High Council swaps
  state.currentTab = 'companion';
  state.currentSelection = 'ORG_MISSIONARY_PREP';
  renderCards();
  const orgHcSwapHtml = feedEl.toHTML();
  assert.match(orgHcSwapHtml, />Sub<[\s\S]*?Brother Alpha[\s\S]*?line-through[^>]*>Brother Beta</);

  // Month view and export sort wards chronologically by start time for the selected year
  state.currentTab = 'month';
  state.currentSelection = `${nextYear}-01`;
  renderCards();
  assert.match(feedEl.toHTML(), /Mingo Branch[\s\S]*?9:00 AM[\s\S]*?Sandy 2nd[\s\S]*?12:00 PM/);
  await copyScheduleToClipboard(showToast);
  assert.match(copiedText, /Mingo Branch \(9:00 AM\)[\s\S]*Sandy 2nd \(12:00 PM\)/);
});

test('renderCards formats silent Name (Role) and guest companion overrides cleanly without duplication', () => {
  const { yearNow } = seedTestData();
  state.companionRoles['RS Pres'] = 'New RS Pres';
  state.overrides = [
    {
      periodKey: `${yearNow}-12`,
      year: yearNow,
      month: 'December',
      ward: 'Sandy 2nd',
      roleType: 'Companion',
      replacement: 'Former RS Pres (RS Pres)',
      note: 'Historical',
      hideSwap: true
    },
    {
      periodKey: `${yearNow}-12`,
      year: yearNow,
      month: 'December',
      ward: 'Mingo Branch',
      roleType: 'Companion',
      replacement: 'Elder Guest (RM)',
      note: 'RM',
      hideSwap: true
    }
  ];

  // Silent Name (Role) override keeps historical name + clean role subtitle even if role holder changed
  state.currentTab = 'highCouncil';
  state.currentSelection = 'Brother Alpha';
  renderCards();
  const alphaHtml = feedEl.toHTML();
  assert.match(alphaHtml, />Former RS Pres</);
  assert.match(alphaHtml, /Companion[\s\S]*?·[\s\S]*?RS Pres/);
  assert.doesNotMatch(alphaHtml, /Former RS Pres \(RS Pres\)/);

  // Silent guest/RM override does not duplicate the guest name in the Companion subtitle
  state.currentSelection = 'Brother Beta';
  renderCards();
  const betaHtml = feedEl.toHTML();
  assert.match(betaHtml, />Elder Guest \(RM\)</);
  assert.doesNotMatch(betaHtml, /Companion[\s\S]*?Elder Guest \(RM\)/);
});
