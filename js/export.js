import {
  state,
  getOrgDefinitions,
  getWardInfo,
  getWardTime,
  parseTimeToMinutes,
  isPeriodPast,
  formatPeriodLabel,
  getEffectiveAssignment,
  syncUrlParams
} from './state.js';

// -------------------------------------------------------------
// Clipboard & Native Share Helpers
// -------------------------------------------------------------
async function copyToClipboardText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // Fall back to execCommand below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (err) {
    console.error('Copy failed', err);
  }
  document.body.removeChild(ta);
  return ok;
}

export async function copyScheduleToClipboard(showToast) {
  const lines = [];
  const timestamp = new Date().toLocaleDateString();

  if (state.currentTab === 'highCouncil') {
    const hc = state.currentSelection;
    lines.push(`Speaking Schedule for ${hc} (Generated ${timestamp})`);
    lines.push('----------------------------------------');
    state.periods.forEach(period => {
      const isPast = isPeriodPast(period);
      if (isPast && !state.showPastMonths) return;
      const label = formatPeriodLabel(period);

      const matches = [];
      Object.keys(state.hcScheduleGrid).forEach(wName => {
        const eff = getEffectiveAssignment(wName, period.key);
        if (eff.hc.toLowerCase() === hc.toLowerCase()) {
          matches.push({ wardName: wName, effective: eff });
        }
      });

      if (matches.length === 0) {
        if (state.showOffMonths) lines.push(`${label}: Off Month ${isPast ? '[Past]' : ''}`);
        return;
      }

      matches.sort((a, b) => {
        const ma = parseTimeToMinutes(getWardTime(getWardInfo(a.wardName), period)) ?? Infinity;
        const mb = parseTimeToMinutes(getWardTime(getWardInfo(b.wardName), period)) ?? Infinity;
        return ma - mb || a.wardName.localeCompare(b.wardName);
      });

      const theme = state.themes[period.key] ? state.themes[period.key].theme : '';
      matches.forEach(({ wardName: assignedWard, effective }) => {
        const ward = getWardInfo(assignedWard);
        const wardTime = getWardTime(ward, period);

        lines.push(`${label}${isPast ? ' [Past]' : ''}: ${ward.name} (${wardTime})${effective.hcOverridden ? ` [Sub for ${effective.origHC}]` : ''}`);
        lines.push(`  Building: ${ward.building} (${ward.address})`);
        lines.push(`  Speaking With: ${effective.compName || 'None'}${effective.compRole && effective.compRole !== effective.compName ? ` [${effective.compRole}]` : ''}`);
        if (theme) lines.push(`  Theme: "${theme}"`);
        lines.push('');
      });
    });
  } else if (state.currentTab === 'companion') {
    if (state.currentSelection.startsWith('ORG_')) {
      const orgMeta = getOrgDefinitions()[state.currentSelection];
      if (!orgMeta) return;
      lines.push(`${orgMeta.name} Presidency Schedule (Generated ${timestamp})`);
      lines.push('----------------------------------------');
      state.periods.forEach(period => {
        const isPast = isPeriodPast(period);
        if (isPast && !state.showPastMonths) return;
        const label = formatPeriodLabel(period);
        const entries = [];
        Object.keys(state.compScheduleGrid).forEach(wName => {
          const eff = getEffectiveAssignment(wName, period.key);
          if (orgMeta.roles.includes(eff.compRole) || orgMeta.roles.includes(eff.origCompRole)) {
            const ward = getWardInfo(wName);
            const swapTag = eff.compOverridden ? ` [Sub for ${eff.origCompName || eff.origCompRole}]` : '';
            entries.push(`  • ${eff.compRole} (${eff.compName || eff.compRole})${swapTag} -> ${ward.name} at ${getWardTime(ward, period)} (with ${eff.hc || 'Unassigned'})`);
          }
        });
        if (entries.length > 0) {
          lines.push(`${label}${isPast ? ' [Past]' : ''}:`);
          lines.push(...entries);
          lines.push('');
        }
      });
    } else {
      const role = state.currentSelection;
      const name = state.companionRoles[role] || role;
      lines.push(`Speaking Schedule for ${role} - ${name} (Generated ${timestamp})`);
      lines.push('----------------------------------------');
      state.periods.forEach(period => {
        const isPast = isPeriodPast(period);
        if (isPast && !state.showPastMonths) return;
        const label = formatPeriodLabel(period);

        const matches = [];
        Object.keys(state.compScheduleGrid).forEach(wName => {
          const eff = getEffectiveAssignment(wName, period.key);
          if (eff.compRole.toLowerCase() === role.toLowerCase()) {
            matches.push({ wardName: wName, effective: eff });
          }
        });

        if (matches.length === 0) {
          if (state.showOffMonths) lines.push(`${label}: Off Month ${isPast ? '[Past]' : ''}`);
          return;
        }

        matches.sort((a, b) => {
          const ma = parseTimeToMinutes(getWardTime(getWardInfo(a.wardName), period)) ?? Infinity;
          const mb = parseTimeToMinutes(getWardTime(getWardInfo(b.wardName), period)) ?? Infinity;
          return ma - mb || a.wardName.localeCompare(b.wardName);
        });

        matches.forEach(({ wardName: assignedWard, effective }) => {
          const ward = getWardInfo(assignedWard);
          const wardTime = getWardTime(ward, period);

          lines.push(`${label}${isPast ? ' [Past]' : ''}: ${ward.name} (${wardTime})${effective.compOverridden ? ` [Sub for ${effective.origCompName}]` : ''}`);
          lines.push(`  Building: ${ward.building} (${ward.address})`);
          lines.push(`  Speaking With: ${effective.hc || 'None'} (High Council)`);
          lines.push('');
        });
      });
    }
  } else if (state.currentTab === 'ward') {
    const wardName = state.currentSelection;
    const ward = getWardInfo(wardName);
    lines.push(`Sacrament Meeting Speaking Schedule: ${ward.name} (Generated ${timestamp})`);
    lines.push(`Building: ${ward.building} (${ward.address})`);
    lines.push('----------------------------------------');
    state.periods.forEach(period => {
      const isPast = isPeriodPast(period);
      if (isPast && !state.showPastMonths) return;
      const label = formatPeriodLabel(period);
      const eff = getEffectiveAssignment(wardName, period.key);
      const theme = state.themes[period.key] ? state.themes[period.key].theme : '';

      lines.push(`${label}${isPast ? ' [Past]' : ''} (${getWardTime(ward, period)}):`);
      lines.push(`  High Council: ${eff.hc || 'None'}${eff.hcOverridden ? ` (Replaced ${eff.origHC})` : ''}`);
      lines.push(`  Companion: ${eff.compName || 'None'}${eff.compRole && eff.compRole !== eff.compName ? ` (${eff.compRole})` : ''}${eff.compOverridden ? ` (Replaced ${eff.origCompName})` : ''}`);
      if (theme) lines.push(`  Theme: "${theme}"`);
      lines.push('');
    });
  } else if (state.currentTab === 'month') {
    const key = state.currentSelection;
    const isPast = isPeriodPast(key);
    const label = formatPeriodLabel(key, { forceYear: true });
    const theme = state.themes[key] ? state.themes[key].theme : '';
    lines.push(`Stake Speaking Itinerary: ${label} ${isPast ? '[Past Month]' : ''} (Generated ${timestamp})`);
    if (theme) lines.push(`Monthly Theme: "${theme}"`);
    lines.push('----------------------------------------');
    const sortedWards = [...state.wards].sort((a, b) => {
      const ma = parseTimeToMinutes(getWardTime(a, key)) ?? Infinity;
      const mb = parseTimeToMinutes(getWardTime(b, key)) ?? Infinity;
      return ma - mb || a.name.localeCompare(b.name);
    });
    sortedWards.forEach(w => {
      const eff = getEffectiveAssignment(w.name, key);
      lines.push(`${w.name} (${getWardTime(w, key)}) [${w.building}]:`);
      lines.push(`  High Council: ${eff.hc || 'None'}${eff.hcOverridden ? ` (Sub for ${eff.origHC})` : ''} | Companion: ${eff.compName || 'None'}${eff.compOverridden ? ` (Sub for ${eff.origCompName})` : ''}`);
    });
  }

  await copyToClipboardText(lines.join('\n'));
  if (showToast) showToast('Schedule text copied to clipboard!');
}

export async function shareCurrentView(showToast) {
  syncUrlParams();
  const shareUrl = window.location.href;
  const select = document.getElementById('itemSelect');
  const selectedLabel = select && select.selectedOptions && select.selectedOptions[0]
    ? select.selectedOptions[0].textContent
    : state.currentSelection;
  const shareTitle = selectedLabel
    ? `Stake Speaking Schedule — ${selectedLabel}`
    : 'Stake Speaking Schedule';

  if (navigator.share) {
    try {
      await navigator.share({ title: shareTitle, url: shareUrl });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  await copyToClipboardText(shareUrl);
  if (showToast) showToast('Share link copied to clipboard!');
}
