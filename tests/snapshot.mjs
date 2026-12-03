import { MONTHS, getOrgDefinitions } from '../js/state.js';

function sortScheduleSlots(slotsObj) {
  const monthRank = new Map(MONTHS.map((m, i) => [m, i]));
  const sorted = {};
  const keys = Object.keys(slotsObj || {}).sort((a, b) => {
    const ra = monthRank.has(a) ? monthRank.get(a) : 100;
    const rb = monthRank.has(b) ? monthRank.get(b) : 100;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
  for (const k of keys) {
    if (slotsObj[k]) sorted[k] = slotsObj[k];
  }
  return sorted;
}

function sortGrid(grid) {
  const sorted = {};
  for (const ward of Object.keys(grid || {}).sort((a, b) => a.localeCompare(b))) {
    const slots = sortScheduleSlots(grid[ward]);
    if (Object.keys(slots).length > 0) sorted[ward] = slots;
  }
  return sorted;
}

export function buildScheduleSnapshot(stateObj) {
  const orgDefs = getOrgDefinitions();
  const roleToOrg = {};
  Object.values(orgDefs).forEach(meta => {
    (meta.roles || []).forEach(r => {
      roleToOrg[r] = meta.name;
    });
  });

  const wards = [...(stateObj.wards || [])]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(w => {
      const timesByYear = {};
      Object.keys(w.timesByYear || {})
        .sort((a, b) => Number(a) - Number(b))
        .forEach(yr => {
          timesByYear[yr] = w.timesByYear[yr];
        });
      return {
        name: w.name,
        building: w.building || '',
        address: w.address || '',
        timesByYear
      };
    });

  const highCouncil = [...(stateObj.highCouncil || [])]
    .map(h => h.name)
    .sort((a, b) => a.localeCompare(b));

  const companionSpeakers = Object.keys(stateObj.companionRoles || {})
    .sort((a, b) => a.localeCompare(b))
    .map(role => ({
      role,
      name: stateObj.companionRoles[role] || '',
      organization: roleToOrg[role] || ''
    }));

  const themes = {};
  Object.keys(stateObj.themes || {})
    .sort((a, b) => a.localeCompare(b))
    .forEach(periodKey => {
      const entry = stateObj.themes[periodKey];
      if (!entry) return;
      themes[periodKey] = {
        theme: entry.theme || '',
        talks: (entry.talks || []).map(t => ({
          speaker: t.speaker || '',
          title: t.title || '',
          url: t.url || ''
        }))
      };
    });

  const overrides = [...(stateObj.overrides || [])]
    .map(ov => ({
      periodKey: ov.periodKey || '',
      ward: ov.ward || '',
      roleType: ov.roleType || '',
      replacement: ov.replacement || '',
      note: ov.note || '',
      hideSwap: Boolean(ov.hideSwap)
    }))
    .sort((a, b) =>
      `${a.periodKey}|${a.ward}|${a.roleType}|${a.replacement}`.localeCompare(
        `${b.periodKey}|${b.ward}|${b.roleType}|${b.replacement}`
      )
    );

  return {
    wards,
    highCouncil,
    companionSpeakers,
    hcScheduleGrid: sortGrid(stateObj.hcScheduleGrid),
    compScheduleGrid: sortGrid(stateObj.compScheduleGrid),
    themes,
    overrides
  };
}

export function diffSnapshots(expected, actual) {
  const diffs = [];

  // 1. Wards
  const expWards = new Map((expected.wards || []).map(w => [w.name, w]));
  const actWards = new Map((actual.wards || []).map(w => [w.name, w]));
  const allWardNames = Array.from(new Set([...expWards.keys(), ...actWards.keys()])).sort();
  for (const name of allWardNames) {
    const ew = expWards.get(name);
    const aw = actWards.get(name);
    if (!ew) {
      diffs.push(`Ward added: "${name}"`);
    } else if (!aw) {
      diffs.push(`Ward removed: "${name}"`);
    } else {
      if (ew.building !== aw.building) diffs.push(`Ward "${name}" building: "${ew.building}" -> "${aw.building}"`);
      if (ew.address !== aw.address) diffs.push(`Ward "${name}" address: "${ew.address}" -> "${aw.address}"`);
      const years = Array.from(new Set([...Object.keys(ew.timesByYear || {}), ...Object.keys(aw.timesByYear || {})])).sort();
      for (const yr of years) {
        const et = (ew.timesByYear || {})[yr] || '';
        const at = (aw.timesByYear || {})[yr] || '';
        if (et !== at) diffs.push(`Ward "${name}" ${yr} Time: "${et || '(blank)'}" -> "${at || '(blank)'}"`);
      }
    }
  }

  // 2. High Council roster
  const expHC = new Set(expected.highCouncil || []);
  const actHC = new Set(actual.highCouncil || []);
  for (const name of [...expHC].sort()) {
    if (!actHC.has(name)) diffs.push(`High Council removed: "${name}"`);
  }
  for (const name of [...actHC].sort()) {
    if (!expHC.has(name)) diffs.push(`High Council added: "${name}"`);
  }

  // 3. Companion Speakers roster
  const expComp = new Map((expected.companionSpeakers || []).map(c => [c.role, c]));
  const actComp = new Map((actual.companionSpeakers || []).map(c => [c.role, c]));
  for (const role of Array.from(new Set([...expComp.keys(), ...actComp.keys()])).sort()) {
    const ec = expComp.get(role);
    const ac = actComp.get(role);
    if (!ec) {
      diffs.push(`Companion speaker added: "${role}" (${ac.name}, ${ac.organization})`);
    } else if (!ac) {
      diffs.push(`Companion speaker removed: "${role}" (${ec.name})`);
    } else {
      if (ec.name !== ac.name) diffs.push(`Companion "${role}" name: "${ec.name}" -> "${ac.name}"`);
      if (ec.organization !== ac.organization) diffs.push(`Companion "${role}" org: "${ec.organization}" -> "${ac.organization}"`);
    }
  }

  // 4. Schedule grids
  const diffGrid = (label, expGrid, actGrid) => {
    const wards = Array.from(new Set([...Object.keys(expGrid || {}), ...Object.keys(actGrid || {})])).sort();
    for (const w of wards) {
      const ew = (expGrid || {})[w] || {};
      const aw = (actGrid || {})[w] || {};
      const slots = Array.from(new Set([...Object.keys(ew), ...Object.keys(aw)]));
      for (const slot of slots) {
        const ev = ew[slot] || '';
        const av = aw[slot] || '';
        if (ev !== av) diffs.push(`${label} · ${slot} · ${w}: "${ev || '(blank)'}" -> "${av || '(blank)'}"`);
      }
    }
  };
  diffGrid('HC Schedule', expected.hcScheduleGrid, actual.hcScheduleGrid);
  diffGrid('Companion Schedule', expected.compScheduleGrid, actual.compScheduleGrid);

  // 5. Themes & Talks
  const expThemes = expected.themes || {};
  const actThemes = actual.themes || {};
  for (const periodKey of Array.from(new Set([...Object.keys(expThemes), ...Object.keys(actThemes)])).sort()) {
    const et = expThemes[periodKey];
    const at = actThemes[periodKey];
    if (!et) {
      diffs.push(`Theme/Talks added for ${periodKey}: "${at.theme}" (${(at.talks || []).length} talks)`);
    } else if (!at) {
      diffs.push(`Theme/Talks removed for ${periodKey}: "${et.theme}"`);
    } else {
      if ((et.theme || '') !== (at.theme || '')) {
        diffs.push(`Theme ${periodKey}: "${et.theme}" -> "${at.theme}"`);
      }
      const expTalksJson = JSON.stringify(et.talks || []);
      const actTalksJson = JSON.stringify(at.talks || []);
      if (expTalksJson !== actTalksJson) {
        diffs.push(`Talks changed for ${periodKey} (${(et.talks || []).length} -> ${(at.talks || []).length} talks)`);
      }
    }
  }

  // 6. Overrides
  const fmtOv = ov => `${ov.periodKey} | ${ov.ward} | ${ov.roleType} -> ${ov.replacement}${ov.hideSwap ? ' [silent]' : ''}${ov.note ? ` (${ov.note})` : ''}`;
  const expOvs = new Set((expected.overrides || []).map(fmtOv));
  const actOvs = new Set((actual.overrides || []).map(fmtOv));
  for (const s of [...expOvs].sort()) {
    if (!actOvs.has(s)) diffs.push(`Override removed: ${s}`);
  }
  for (const s of [...actOvs].sort()) {
    if (!expOvs.has(s)) diffs.push(`Override added: ${s}`);
  }

  return diffs;
}
