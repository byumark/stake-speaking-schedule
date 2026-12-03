import {
  state,
  parsePeriod,
  rebuildPeriods,
  validateScheduleData,
  hasAnyScheduleData,
  saveCachedSheetData,
  getOrgKeyForName
} from './state.js';

// -------------------------------------------------------------
// Published Google Sheet CSV Dynamic Synchronization
// -------------------------------------------------------------
const PUBLISHED_BASE_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vSQbVCgfwkh_-m3O1YW8uxwwmLcqaJT99RanTRLNIIWSMaD6S7NgaALYB5VXC-QIfRPRRJ0DdDGOMVu/pub?output=csv';
const WEB_SOURCE_SHEET_ID = '1qSdJqlsYkEYSQduHuq1apx4bG8ztS3l3yxXjRByT2MQ';

const TAB_GIDS = {
  HC_ROSTER: '2002153882',
  WARDS: '1',
  COMPANION_ROLES: '2014075500',
  THEMES: '2',
  TALKS: '3',
  HC_SCHEDULE: '1849874196',
  COMP_SCHEDULE: '2009813730'
};

function parseCSV(text) {
  if (!text) return [];
  const lines = text.trim().split(/\r?\n/);
  return lines.map(line => {
    const row = [];
    let inQuotes = false;
    let token = '';
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          token += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        row.push(token);
        token = '';
      } else {
        token += char;
      }
    }
    row.push(token);
    return row;
  });
}

async function fetchPublishedTab(gid, sheetNames = []) {
  // 1. Try published CSV URL with GID first
  try {
    const url = `${PUBLISHED_BASE_URL}&gid=${gid}`;
    const res = await fetch(url);
    if (res.ok) {
      return await res.text();
    }
  } catch (e) {
    // Continue to sheet name fallback
  }

  // 2. Fallback: Query by tab name using Google Visualization endpoint on Web Source sheet
  for (const name of sheetNames) {
    try {
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${WEB_SOURCE_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(name)}`;
      const res = await fetch(gvizUrl);
      if (res.ok) {
        return await res.text();
      }
    } catch (e) {
      // Try next alias
    }
  }

  throw new Error(`Unable to fetch tab (GID: ${gid})`);
}

async function fetchOverridesTab() {
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${WEB_SOURCE_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('Overrides')}`;
  const res = await fetch(gvizUrl);
  if (!res.ok) throw new Error('Overrides tab unavailable');
  return await res.text();
}

/**
 * Parses either:
 *  - Multi-year row-based schedule: Year | Month | Ward 1 | Ward 2 | ...
 *  - Legacy horizontal schedule:    Building | Ward | January | February | ...
 */
function parseScheduleTab(rows, { captureCompanionSummary = false } = {}) {
  if (!rows || rows.length < 2) return {};
  const header = rows[0].map(h => h.trim());
  const lowerHeader = header.map(h => h.toLowerCase());

  const monthColIdx = lowerHeader.findIndex(h => h === 'month');
  const yearColIdx = lowerHeader.findIndex(h => h === 'year');

  // Optional right-side companion Role -> Name summary columns
  const roleColIdx = lowerHeader.findIndex(h => h === 'role');
  const nameColIdx = lowerHeader.findIndex(h => h === 'name');

  const grid = {};

  if (monthColIdx !== -1) {
    // Row-based multi-year layout: rows are (Year, Month), columns are Wards
    const wardCols = [];
    header.forEach((colName, colIdx) => {
      if (colIdx === yearColIdx || colIdx === monthColIdx || !colName) return;
      const matchedWard = state.wards.find(w => w.name.toLowerCase() === colName.toLowerCase());
      if (matchedWard) {
        wardCols.push({ colIdx, wardName: matchedWard.name });
      }
    });

    rows.slice(1).forEach(r => {
      const yearVal = yearColIdx !== -1 ? (r[yearColIdx] || '').trim() : '';
      const monthVal = (r[monthColIdx] || '').trim();
      const hasExplicitYear = Boolean(yearVal) || /\b20\d{2}\b/.test(monthVal);
      const period = parsePeriod(monthVal, yearVal);

      if (period) {
        // Static 12-month template (no Year column) stores by month name; multi-year rows store by "YYYY-MM"
        const slotKey = hasExplicitYear ? period.key : period.month;
        wardCols.forEach(({ colIdx, wardName }) => {
          const val = (r[colIdx] || '').trim();
          if (val) {
            if (!grid[wardName]) grid[wardName] = {};
            grid[wardName][slotKey] = val;
          }
        });
      }

      if (captureCompanionSummary && roleColIdx !== -1 && nameColIdx !== -1 && r[roleColIdx] && r[nameColIdx]) {
        const rKey = r[roleColIdx].trim();
        const rName = r[nameColIdx].trim();
        if (rKey && rName && rKey.toUpperCase() !== 'TOTAL' && !state.companionRoles[rKey]) {
          state.companionRoles[rKey] = rName;
        }
      }
    });

    return grid;
  }

  // Legacy horizontal fallback: rows are Wards, columns are Months
  const periodCols = [];
  header.forEach((colName, colIdx) => {
    const period = parsePeriod(colName);
    if (period) periodCols.push({ colIdx, periodKey: period.key });
  });

  rows.slice(1).forEach(r => {
    const rawWard = r[1] ? r[1].trim() : (r[0] ? r[0].trim() : '');
    const matchedWard = state.wards.find(w => w.name.toLowerCase() === rawWard.toLowerCase());
    const wardName = matchedWard ? matchedWard.name : rawWard;

    if (wardName && (!captureCompanionSummary || matchedWard)) {
      periodCols.forEach(({ colIdx, periodKey }) => {
        const val = (r[colIdx] || '').trim();
        if (val) {
          if (!grid[wardName]) grid[wardName] = {};
          grid[wardName][periodKey] = val;
        }
      });
    }

    if (captureCompanionSummary && roleColIdx !== -1 && nameColIdx !== -1 && r[roleColIdx] && r[nameColIdx]) {
      const rKey = r[roleColIdx].trim();
      const rName = r[nameColIdx].trim();
      if (rKey && rName && rKey.toUpperCase() !== 'TOTAL' && !state.companionRoles[rKey]) {
        state.companionRoles[rKey] = rName;
      }
    }
  });

  return grid;
}

export async function syncGoogleSheetData({ manual = false, setStatusBadge, showToast, onDataReady } = {}) {
  if (state.isSyncing) return;
  state.isSyncing = true;

  const hadExistingData = hasAnyScheduleData();
  if (setStatusBadge) {
    setStatusBadge('loading', hadExistingData ? 'Refreshing Schedule...' : 'Syncing Google Sheets...');
  }

  try {
    const [
      hcRosterRes,
      wardsRes,
      compRolesRes,
      themesRes,
      talksRes,
      hcScheduleRes,
      compScheduleRes,
      overridesRes
    ] = await Promise.allSettled([
      fetchPublishedTab(TAB_GIDS.HC_ROSTER, ['High Council']),
      fetchPublishedTab(TAB_GIDS.WARDS, ['Wards']),
      fetchPublishedTab(TAB_GIDS.COMPANION_ROLES, ['Companion Speakers', 'Companion Roles']),
      fetchPublishedTab(TAB_GIDS.THEMES, ['Themes']),
      fetchPublishedTab(TAB_GIDS.TALKS, ['Talks']),
      fetchPublishedTab(TAB_GIDS.HC_SCHEDULE, ['Schedule', 'High Council Schedule']),
      fetchPublishedTab(TAB_GIDS.COMP_SCHEDULE, ['Companion Schedule']),
      fetchOverridesTab()
    ]);

    let coreSuccessCount = 0;
    const coreTotal = 7;

    // 1. Parse High Council Roster
    if (hcRosterRes.status === 'fulfilled') {
      const rows = parseCSV(hcRosterRes.value).slice(1);
      const list = [];
      rows.forEach((r, idx) => {
        const name = r[1] ? r[1].trim() : (r[0] ? r[0].trim() : '');
        if (name && name.length < 35 && !name.toLowerCase().includes('speaking')) {
          list.push({ id: idx + 1, name });
        }
      });
      if (list.length > 0) {
        state.highCouncil = list;
        coreSuccessCount++;
      }
    } else {
      console.warn('High Council roster warning:', hcRosterRes.reason);
    }

    // 2. Parse Wards directory (supports both plain "Time" and year columns like "2026 Time", "2027 Time")
    if (wardsRes.status === 'fulfilled') {
      const allRows = parseCSV(wardsRes.value);
      if (allRows.length > 1) {
        const header = allRows[0].map(h => h.trim());
        const lowerHeader = header.map(h => h.toLowerCase());
        const wardIdx = lowerHeader.findIndex(h => h === 'ward' || h === 'unit');
        const buildingIdx = lowerHeader.findIndex(h => h.includes('building'));
        const addressIdx = lowerHeader.findIndex(h => h.includes('address'));
        const plainTimeIdx = lowerHeader.findIndex(h => h === 'time');

        const yearTimeCols = [];
        header.forEach((h, colIdx) => {
          const m = h.match(/\b(20\d{2})\b/);
          if (m) yearTimeCols.push({ year: parseInt(m[1], 10), colIdx });
        });
        yearTimeCols.sort((a, b) => a.year - b.year);

        const curYear = new Date().getFullYear();
        const list = [];
        allRows.slice(1).forEach((r, idx) => {
          const name = (wardIdx !== -1 ? r[wardIdx] : (r[1] || r[0]) || '').trim();
          if (!name) return;

          const timesByYear = {};
          yearTimeCols.forEach(({ year, colIdx }) => {
            const val = (r[colIdx] || '').trim();
            if (val) timesByYear[year] = val;
          });

          const plainTime = plainTimeIdx !== -1
            ? (r[plainTimeIdx] || '').trim()
            : (yearTimeCols.length === 0 && r[4] ? r[4].trim() : '');

          const populatedYears = Object.keys(timesByYear).map(Number).sort((a, b) => a - b);
          const defaultTime =
            timesByYear[curYear] ||
            (populatedYears.length > 0 ? timesByYear[populatedYears[populatedYears.length - 1]] : '') ||
            plainTime ||
            '10:00 AM';

          list.push({
            id: idx + 1,
            name,
            building: (buildingIdx !== -1 ? r[buildingIdx] : r[2] || '').trim(),
            address: (addressIdx !== -1 ? r[addressIdx] : r[3] || '').trim(),
            time: defaultTime,
            timesByYear
          });
        });
        if (list.length > 0) {
          state.wards = list;
          coreSuccessCount++;
        }
      }
    } else {
      console.warn('Wards directory warning:', wardsRes.reason);
    }

    // 3. Parse Companion Roles (supports optional Organization column: Role | Name | Organization)
    if (compRolesRes.status === 'fulfilled') {
      const allRows = parseCSV(compRolesRes.value);
      if (allRows.length > 1) {
        const header = allRows[0].map(h => h.trim().toLowerCase());
        const roleIdx = header.findIndex(h => h === 'role' || h.includes('calling'));
        const nameIdx = header.findIndex(h => h === 'name' || h.includes('speaker'));
        const orgIdx = header.findIndex(h => h === 'org' || h.includes('organization'));

        const rCol = roleIdx !== -1 ? roleIdx : 0;
        const nCol = nameIdx !== -1 ? nameIdx : 1;

        const dict = {};
        const roleOrder = [];
        const orgDefs = {};

        allRows.slice(1).forEach(r => {
          const role = (r[rCol] || '').trim();
          const name = (r[nCol] || '').trim();
          const orgName = orgIdx !== -1 ? (r[orgIdx] || '').trim() : '';
          if (!role) return;

          dict[role] = name;
          roleOrder.push(role);

          if (orgName) {
            const orgKey = getOrgKeyForName(orgName);
            if (orgKey) {
              if (!orgDefs[orgKey]) orgDefs[orgKey] = { name: orgName, roles: [] };
              if (!orgDefs[orgKey].roles.includes(role)) {
                orgDefs[orgKey].roles.push(role);
              }
            }
          }
        });

        if (Object.keys(dict).length > 0) {
          state.companionRoles = dict;
          state.companionRoleOrder = roleOrder;
          state.orgDefinitions = Object.keys(orgDefs).length > 0 ? orgDefs : {};
          coreSuccessCount++;
        }
      }
    } else {
      console.warn('Companion Roles tab warning:', compRolesRes.reason);
    }

    // 4. Parse Themes & Talks (supports both "Year | Month | ..." and legacy "Month | ...")
    const nextThemes = {};

    if (themesRes.status === 'fulfilled') {
      const rows = parseCSV(themesRes.value);
      if (rows.length > 1) {
        const header = rows[0].map(h => h.trim().toLowerCase());
        const yIdx = header.findIndex(h => h === 'year');
        const mIdx = header.findIndex(h => h === 'month');
        const tIdx = header.findIndex(h => h.includes('theme'));

        rows.slice(1).forEach(r => {
          const yVal = yIdx !== -1 ? (r[yIdx] || '').trim() : '';
          const mVal = (r[mIdx !== -1 ? mIdx : 0] || '').trim();
          const tVal = (r[tIdx !== -1 ? tIdx : (yIdx !== -1 ? 2 : 1)] || '').trim();
          const period = parsePeriod(mVal, yVal);
          if (period && tVal) {
            if (!nextThemes[period.key]) nextThemes[period.key] = { theme: '', talks: [] };
            nextThemes[period.key].theme = tVal;
          }
        });
      }
      coreSuccessCount++;
    } else {
      console.warn('Themes fetch warning:', themesRes.reason);
    }

    if (talksRes.status === 'fulfilled') {
      const rows = parseCSV(talksRes.value);
      if (rows.length > 1) {
        const header = rows[0].map(h => h.trim().toLowerCase());
        const yIdx = header.findIndex(h => h === 'year');
        const mIdx = header.findIndex(h => h === 'month');
        const sIdx = header.findIndex(h => h.includes('speaker'));
        const titleIdx = header.findIndex(h => h.includes('title'));
        const urlIdx = header.findIndex(h => h.includes('url') || h.includes('link'));

        const offset = yIdx !== -1 ? 1 : 0;
        rows.slice(1).forEach(r => {
          const yVal = yIdx !== -1 ? (r[yIdx] || '').trim() : '';
          const mVal = (r[mIdx !== -1 ? mIdx : offset] || '').trim();
          const speaker = (r[sIdx !== -1 ? sIdx : offset + 1] || '').trim();
          const title = (r[titleIdx !== -1 ? titleIdx : offset + 2] || '').trim();
          const url = (r[urlIdx !== -1 ? urlIdx : offset + 3] || '').trim();
          const period = parsePeriod(mVal, yVal);
          if (period && title) {
            if (!nextThemes[period.key]) nextThemes[period.key] = { theme: '', talks: [] };
            nextThemes[period.key].talks.push({ speaker, title, url });
          }
        });
      }
      coreSuccessCount++;
    } else {
      console.warn('Talks fetch warning:', talksRes.reason);
    }

    if (Object.keys(nextThemes).length > 0) {
      state.themes = nextThemes;
    }

    // 5. Parse High Council Schedule Grid
    if (hcScheduleRes.status === 'fulfilled') {
      const rows = parseCSV(hcScheduleRes.value);
      const newGrid = parseScheduleTab(rows);
      if (Object.keys(newGrid).length > 0) {
        state.hcScheduleGrid = newGrid;
        coreSuccessCount++;
      }
    } else {
      console.warn('High Council schedule grid warning:', hcScheduleRes.reason);
    }

    // 6. Parse Companion Schedule Grid
    if (compScheduleRes.status === 'fulfilled') {
      const rows = parseCSV(compScheduleRes.value);
      const newGrid = parseScheduleTab(rows, { captureCompanionSummary: true });
      if (Object.keys(newGrid).length > 0) {
        state.compScheduleGrid = newGrid;
        coreSuccessCount++;
      }
    } else {
      console.warn('Companion schedule grid warning:', compScheduleRes.reason);
    }

    // 7. Parse Overrides Tab (Optional; supports optional Year column)
    if (overridesRes.status === 'fulfilled') {
      const rows = parseCSV(overridesRes.value);
      if (rows.length > 1) {
        const header = rows[0].map(h => h.trim().toLowerCase());
        const yIdx = header.findIndex(h => h === 'year');
        const mIdx = header.findIndex(h => h.includes('month'));
        const wIdx = header.findIndex(h => h.includes('ward') || h.includes('unit'));
        const tIdx = header.findIndex(h => h.includes('role') || h.includes('type'));
        const rIdx = header.findIndex(h => h.includes('replacement') || h.includes('speaker') || h.includes('sub'));
        const nIdx = header.findIndex(h => h.includes('note') || h.includes('reason'));
        const hIdx = header.findIndex(h => h.includes('hide') || h.includes('silent') || h.includes('quiet'));

        if (mIdx !== -1 && wIdx !== -1) {
          const parsedOverrides = [];
          rows.slice(1).forEach(r => {
            const yVal = yIdx !== -1 ? (r[yIdx] || '').trim() : '';
            const mVal = (r[mIdx] || '').trim();
            const wVal = (r[wIdx] || '').trim();
            const period = parsePeriod(mVal, yVal);
            if (period && wVal) {
              const rawHide = hIdx !== -1 ? (r[hIdx] || '').trim().toLowerCase() : '';
              const hideSwap = ['true', 'yes', 'y', '1', 'hide', 'silent'].includes(rawHide);
              parsedOverrides.push({
                periodKey: period.key,
                year: period.year,
                month: period.month,
                ward: wVal,
                roleType: tIdx !== -1 ? (r[tIdx] || '').trim() : 'Companion',
                replacement: rIdx !== -1 ? (r[rIdx] || '').trim() : '',
                note: nIdx !== -1 ? (r[nIdx] || '').trim() : '',
                hideSwap
              });
            }
          });
          state.overrides = parsedOverrides;
        }
      }
    }

    rebuildPeriods();
    const warnings = validateScheduleData();
    if (warnings.length > 0) {
      console.warn('Schedule data integrity warnings:', warnings);
    }
    state.isDataLoaded = true;

    if (coreSuccessCount === 0) {
      state.lastSyncError = true;
      if (hasAnyScheduleData()) {
        if (setStatusBadge) setStatusBadge('warn', 'Offline · Showing Cached Schedule');
        if (manual && showToast) showToast('Offline — showing cached schedule');
      } else if (setStatusBadge) {
        setStatusBadge('error', 'Connection Error · Tap to Retry');
      }
    } else {
      state.lastSyncError = false;
      saveCachedSheetData();
      if (setStatusBadge) {
        if (coreSuccessCount === coreTotal && warnings.length === 0) {
          setStatusBadge('live', 'Live Google Sheet Connected');
        } else if (warnings.length > 0) {
          setStatusBadge('warn', `Sheet Check: ${warnings.length} issue${warnings.length === 1 ? '' : 's'} · Tap to Refresh`);
        } else {
          setStatusBadge('warn', 'Partially Synced · Tap to Refresh');
        }
      }
      if (manual && showToast) showToast('Schedule refreshed from Google Sheets');
    }

    if (onDataReady) onDataReady();
  } catch (err) {
    console.error('Google Sheet sync error:', err);
    rebuildPeriods();
    state.isDataLoaded = true;
    state.lastSyncError = true;
    if (setStatusBadge) {
      if (hasAnyScheduleData()) {
        setStatusBadge('warn', 'Offline · Showing Cached Schedule');
      } else {
        setStatusBadge('error', 'Connection Error · Tap to Retry');
      }
    }
    if (onDataReady) onDataReady({ errorOnly: true });
  } finally {
    state.isSyncing = false;
  }
}
