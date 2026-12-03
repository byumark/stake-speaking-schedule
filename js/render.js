import {
  state,
  getOrgDefinitions,
  getWardInfo,
  getWardTime,
  isPeriodPast,
  isPeriodCurrent,
  formatPeriodLabel,
  getEffectiveAssignment,
  hasAnyScheduleData,
  escapeHTML
} from './state.js';

const MAP_PIN_SVG = '<svg class="w-3.5 h-3.5 text-rose-400/80 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>';

// -------------------------------------------------------------
// Shared Card & Drawer Helpers
// -------------------------------------------------------------
function renderOverrideBanner(notes = []) {
  const cleanNotes = notes.filter(Boolean);
  if (cleanNotes.length === 0) return '';
  return `
    <div class="mt-2.5 flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/30 text-xs text-amber-200">
      <svg class="w-4 h-4 text-amber-400 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"/></svg>
      <div class="space-y-0.5">
        ${cleanNotes.map(n => `<div class="font-medium">${escapeHTML(n)}</div>`).join('')}
      </div>
    </div>`;
}

function renderTalkLinks(talks, isDark = true) {
  if (!talks || talks.length === 0) {
    return `<p class="text-xs ${isDark ? 'text-sky-200/60' : 'text-slate-500'} italic">Conference talks to be announced.</p>`;
  }

  const titleColor = 'text-sky-300 group-hover:text-white';
  const speakerColor = isDark ? 'text-slate-300/90' : 'text-slate-400';

  let html = '<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">';
  talks.forEach(talk => {
    if (talk.url) {
      html += `
        <a href="${talk.url}" target="_blank" rel="noopener noreferrer"
           class="group block min-w-0 truncate transition-colors">
          <span class="font-medium group-hover:underline underline-offset-2 ${titleColor}">${escapeHTML(talk.title)}</span>
          ${talk.speaker ? `<span class="${speakerColor}"> — ${escapeHTML(talk.speaker)}</span>` : ''}
        </a>`;
    } else {
      html += `
        <div class="min-w-0 truncate">
          <span class="font-medium text-slate-200">${escapeHTML(talk.title)}</span>
          ${talk.speaker ? `<span class="text-slate-400"> — ${escapeHTML(talk.speaker)}</span>` : ''}
        </div>`;
    }
  });
  html += '</div>';
  return html;
}

function renderEntityLink(label, tabKey, targetValue, extraClasses = '') {
  if (!label) return '';
  if (!targetValue) return `<span class="${extraClasses}">${escapeHTML(label)}</span>`;
  return `<button type="button" data-nav-tab="${escapeHTML(tabKey)}" data-nav-value="${escapeHTML(targetValue)}" class="text-left hover:text-sky-300 hover:underline decoration-sky-400/50 underline-offset-2 transition-colors cursor-pointer ${extraClasses}">${escapeHTML(label)}</button>`;
}

function canNavigateToHighCouncil(name) {
  if (!name) return false;
  return state.highCouncil.some(hc => hc.name.toLowerCase() === name.toLowerCase());
}

function canNavigateToCompanionRole(role) {
  if (!role) return false;
  return Object.keys(state.companionRoles).some(r => r.toLowerCase() === role.toLowerCase());
}

function canNavigateToWard(wardName) {
  if (!wardName) return false;
  return state.wards.some(w => w.name.toLowerCase() === wardName.toLowerCase());
}

function renderSummaryStrip(container, primaryText, secondaryText = '') {
  const strip = document.createElement('div');
  strip.className = 'flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-400';
  strip.innerHTML = `
    <span class="font-semibold text-slate-300">${escapeHTML(primaryText)}</span>
    ${secondaryText ? `<span class="text-slate-400 font-medium">${escapeHTML(secondaryText)}</span>` : ''}
  `;
  container.appendChild(strip);
}

function renderBuildingLink(wardInfo) {
  if (!wardInfo) return '';
  const label = wardInfo.building || wardInfo.address || '';
  if (!label) return '';
  const content = wardInfo.address
    ? `<a href="https://maps.google.com/?q=${encodeURIComponent(wardInfo.address)}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHTML(wardInfo.address)} in Google Maps" class="hover:text-sky-300 hover:underline underline-offset-2 transition-colors">${escapeHTML(label)}</a>`
    : `<span>${escapeHTML(label)}</span>`;
  return `
    <div class="inline-flex items-center gap-1 text-xs text-slate-400">
      ${MAP_PIN_SVG}
      <span>${content}</span>
    </div>`;
}

function getMonthCardClass(isPast, isCurrent, isRelieved = false) {
  if (isPast) return 'rounded-2xl p-5 shadow-sm border transition-all opacity-60 bg-[#0a1022]/75 border-dashed border-indigo-300/20';
  if (isCurrent) return 'bg-gradient-to-br from-[#131c3a] via-[#0f172e] to-[#172042] rounded-2xl p-5 shadow-xl shadow-indigo-950/60 border border-indigo-400/45 ring-1 ring-indigo-400/25 transition-all';
  if (isRelieved) return 'rounded-2xl p-5 shadow-sm border transition-all bg-[#0b1124]/70 border-slate-800';
  return 'bg-[#0e152b]/90 rounded-2xl p-5 shadow-lg shadow-slate-950/50 border border-indigo-300/15 hover:border-indigo-400/35 transition-all';
}

function renderTimeText(wardTime, { sizeClass = 'text-sm font-semibold' } = {}) {
  if (!wardTime || wardTime === 'Time TBD') {
    return `<span class="text-xs font-medium italic text-slate-500 whitespace-nowrap">Time TBD</span>`;
  }
  return `<span class="${sizeClass} text-white whitespace-nowrap">${escapeHTML(wardTime)}</span>`;
}

function renderThemeDrawer(periodKey, { defaultOpen = false } = {}) {
  const themeData = state.themes[periodKey] || { theme: '', talks: [] };
  const talks = themeData.talks || [];

  const themeHeading = themeData.theme
    ? `<span class="font-semibold text-slate-100 text-sm leading-snug">${escapeHTML(themeData.theme)}</span>`
    : `<span class="font-medium text-slate-500 italic text-xs">Theme to be announced</span>`;

  if (talks.length > 0) {
    return `
      <div class="pt-3 mt-3.5 border-t border-white/10">
        <details class="talks-drawer group" ${defaultOpen ? 'open' : ''}>
          <summary class="cursor-pointer flex items-center justify-between gap-3 select-none">
            ${themeHeading}
            <span class="inline-flex items-center gap-1 text-xs font-medium text-sky-300/90 group-hover:text-sky-200 shrink-0 transition-colors">
              <span>${talks.length} ${talks.length === 1 ? 'talk' : 'talks'}</span>
              <svg class="talks-chevron w-3.5 h-3.5 transition-transform duration-150" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </span>
          </summary>
          <div class="pt-3">
            ${renderTalkLinks(talks, false)}
          </div>
        </details>
      </div>
    `;
  }

  return `
    <div class="pt-3 mt-3.5 border-t border-white/10 flex flex-wrap items-baseline justify-between gap-2">
      ${themeHeading}
      <span class="text-xs text-slate-500 italic">Conference talks to be announced.</span>
    </div>
  `;
}

function renderEmptyState(container, msg) {
  container.innerHTML = `
    <div class="bg-slate-900/70 rounded-2xl p-10 text-center border border-slate-800 text-slate-400 space-y-2">
      <svg class="w-10 h-10 mx-auto text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
      <p class="text-sm font-semibold text-slate-200">No speaking assignments to show</p>
      <p class="text-xs text-slate-400 max-w-sm mx-auto">${msg}</p>
    </div>`;
}

// -------------------------------------------------------------
// Main View Dispatcher & Loading Skeleton
// -------------------------------------------------------------
export function renderCards() {
  const container = document.getElementById('scheduleFeed');
  if (!container) return;

  if (!state.isDataLoaded) {
    container.innerHTML = `
      <div class="space-y-4">
        ${[1, 2, 3].map(() => `
          <div class="bg-slate-900/70 rounded-2xl p-6 shadow-md border border-slate-800 animate-pulse space-y-4">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-3">
                <div class="h-5 w-24 bg-slate-800 rounded-lg"></div>
                <div class="h-5 w-16 bg-indigo-500/20 rounded-full"></div>
              </div>
              <div class="h-4 w-28 bg-slate-800 rounded-lg"></div>
            </div>
            <div class="h-4 w-48 bg-slate-800/80 rounded-lg"></div>
            <div class="pt-3 border-t border-white/10 space-y-2">
              <div class="h-3.5 w-64 bg-slate-800/80 rounded-lg"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div class="h-3.5 w-full bg-slate-800/60 rounded-lg"></div>
                <div class="h-3.5 w-full bg-slate-800/60 rounded-lg"></div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>`;
    return;
  }

  container.innerHTML = '';

  if (state.lastSyncError && !hasAnyScheduleData()) {
    container.innerHTML = `
      <div class="bg-slate-900/80 rounded-2xl p-10 text-center border border-rose-500/30 text-slate-300 space-y-3 shadow-lg">
        <svg class="w-10 h-10 mx-auto text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <p class="text-sm font-bold text-white">Unable to load schedule from Google Sheets</p>
        <p class="text-xs text-slate-400 max-w-sm mx-auto">Check your internet connection and try again.</p>
        <button type="button" data-action="retry-sync" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition-all shadow-sm active:scale-95">
          Try Again
        </button>
      </div>`;
    return;
  }

  if (state.currentTab === 'highCouncil') {
    renderHighCouncilView(container);
  } else if (state.currentTab === 'companion') {
    if (state.currentSelection && state.currentSelection.startsWith('ORG_')) {
      renderCompanionOrgView(container);
    } else {
      renderCompanionIndividualView(container);
    }
  } else if (state.currentTab === 'ward') {
    renderWardView(container);
  } else if (state.currentTab === 'month') {
    renderMonthView(container);
  }
}

// -------------------------------------------------------------
// View Renderers
// -------------------------------------------------------------
function renderHighCouncilView(container) {
  const speakerName = state.currentSelection;
  let renderedCount = 0;
  let activeCount = 0;
  let nextAssignment = null;
  const fragment = document.createDocumentFragment();

  state.periods.forEach(period => {
    const isPast = isPeriodPast(period);
    const isCurrent = isPeriodCurrent(period);
    if (isPast && !state.showPastMonths) return;

    const label = formatPeriodLabel(period);

    let matchedWard = null;
    let effective = null;
    let isRelieved = false;

    Object.keys(state.hcScheduleGrid).forEach(wName => {
      const eff = getEffectiveAssignment(wName, period.key);
      if (eff.hc.toLowerCase() === speakerName.toLowerCase()) {
        matchedWard = wName;
        effective = eff;
        isRelieved = false;
      } else if (!matchedWard && eff.origHC.toLowerCase() === speakerName.toLowerCase()) {
        matchedWard = wName;
        effective = eff;
        isRelieved = true;
      }
    });

    const isOff = !matchedWard;
    if (isOff && !state.showOffMonths) return;
    renderedCount++;

    const wardInfo = matchedWard ? getWardInfo(matchedWard) : null;
    const wardTime = wardInfo ? getWardTime(wardInfo, period) : '';
    if (!isOff && !isRelieved) {
      activeCount++;
      if (!isPast && !nextAssignment) {
        nextAssignment = { label, wardName: wardInfo.name, time: wardTime };
      }
    }

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent, isRelieved);

    if (isOff) {
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center flex-wrap gap-2.5">
            <span class="text-base font-bold text-slate-200">${escapeHTML(label)}</span>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700/80">Off Month</span>
          </div>
          ${isPast ? '<span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">PAST</span>' : ''}
        </div>`;
    } else {
      const compNavRole = canNavigateToCompanionRole(effective.compRole) ? effective.compRole : '';
      const companionCol = effective.compOverridden
        ? `
          <div class="text-right space-y-0.5">
            <div class="text-xs text-slate-500 line-through">${escapeHTML(effective.origCompName || effective.origCompRole || 'None')}</div>
            <div class="flex items-center justify-end gap-1.5">
              <span class="text-[10px] font-bold text-amber-200 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded">Sub</span>
              ${renderEntityLink(effective.compName || effective.compRole, 'companion', compNavRole, 'font-semibold text-white text-sm text-right')}
            </div>
            <div class="text-xs text-slate-400">Companion${effective.compRole && effective.compRole !== effective.compName ? ` <span class="text-slate-600">·</span> ${escapeHTML(effective.compRole)}` : ''}</div>
          </div>`
        : (effective.compRole ? `
          <div class="text-right space-y-0.5">
            <div>${renderEntityLink(effective.compName || effective.compRole, 'companion', compNavRole, 'font-semibold text-white text-sm text-right')}</div>
            <div class="text-xs text-slate-400">Companion <span class="text-slate-600">·</span> ${escapeHTML(effective.compRole)}</div>
          </div>
        ` : `
          <div class="text-right text-xs text-slate-500 italic">No companion</div>
        `);

      const statusBadge = isRelieved
        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/30">Covered by ${escapeHTML(effective.hc)}</span>`
        : (effective.hcOverridden
          ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/30">Sub / Swapped (Orig: <span class="line-through">${escapeHTML(effective.origHC || 'Unassigned')}</span>)</span>`
          : '');

      const notesList = [
        effective.hcNote ? `High Council Change: ${effective.hcNote}` : '',
        effective.compNote ? `Companion Change: ${effective.compNote}` : '',
        ...effective.generalNotes
      ];

      card.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center flex-wrap gap-x-2.5 gap-y-1">
            <span class="text-base font-extrabold text-white">${escapeHTML(label)}</span>
            ${statusBadge}
            ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-800 text-slate-400 border border-slate-700">PAST</span>' : ''}
          </div>

          <div class="flex items-start justify-between gap-4">
            <div class="space-y-0.5 min-w-0">
              <div class="flex items-baseline flex-wrap gap-x-1.5">
                ${renderEntityLink(wardInfo.name, 'ward', canNavigateToWard(wardInfo.name) ? wardInfo.name : '', 'font-semibold text-white text-sm')}
                <span class="text-slate-600 text-xs">·</span>
                ${renderTimeText(wardTime)}
              </div>
              ${renderBuildingLink(wardInfo)}
            </div>

            <div class="shrink-0">
              ${companionCol}
            </div>
          </div>

          ${renderOverrideBanner(notesList)}
        </div>

        ${renderThemeDrawer(period.key, { defaultOpen: isCurrent })}
      `;
    }

    fragment.appendChild(card);
  });

  if (renderedCount === 0) {
    renderEmptyState(container, 'No assignments found matching the current filters. Try enabling "Past Months" or "Off Months".');
    return;
  }

  const countLabel = `${activeCount} ${state.showPastMonths ? 'total' : 'upcoming'} assignment${activeCount === 1 ? '' : 's'}`;
  const nextLabel = nextAssignment ? `Next: ${nextAssignment.label} — ${nextAssignment.wardName} (${nextAssignment.time})` : '';
  renderSummaryStrip(container, countLabel, nextLabel);
  container.appendChild(fragment);
}

function renderCompanionIndividualView(container) {
  const roleKey = state.currentSelection;
  const personName = state.companionRoles[roleKey] || '';
  let renderedCount = 0;
  let activeCount = 0;
  let nextAssignment = null;
  const fragment = document.createDocumentFragment();

  state.periods.forEach(period => {
    const isPast = isPeriodPast(period);
    const isCurrent = isPeriodCurrent(period);
    if (isPast && !state.showPastMonths) return;

    const label = formatPeriodLabel(period);

    let matchedWard = null;
    let effective = null;
    let isRelieved = false;

    Object.keys(state.compScheduleGrid).forEach(wName => {
      const eff = getEffectiveAssignment(wName, period.key);
      const matchesActive = eff.compRole.toLowerCase() === roleKey.toLowerCase() ||
                            (personName && eff.compRole.toLowerCase().includes(personName.toLowerCase()));
      const matchesOrig = eff.origCompRole.toLowerCase() === roleKey.toLowerCase();

      if (matchesActive) {
        matchedWard = wName;
        effective = eff;
        isRelieved = false;
      } else if (!matchedWard && matchesOrig) {
        matchedWard = wName;
        effective = eff;
        isRelieved = true;
      }
    });

    const isOff = !matchedWard;
    if (isOff && !state.showOffMonths) return;
    renderedCount++;

    const wardInfo = matchedWard ? getWardInfo(matchedWard) : null;
    const wardTime = wardInfo ? getWardTime(wardInfo, period) : '';
    if (!isOff && !isRelieved) {
      activeCount++;
      if (!isPast && !nextAssignment) {
        nextAssignment = { label, wardName: wardInfo.name, time: wardTime };
      }
    }

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent, isRelieved);

    if (isOff) {
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center flex-wrap gap-2.5">
            <span class="text-base font-bold text-slate-200">${escapeHTML(label)}</span>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700/80">Off Month</span>
          </div>
          ${isPast ? '<span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">PAST</span>' : ''}
        </div>`;
    } else {
      const hcNav = canNavigateToHighCouncil(effective.hc) ? effective.hc : '';
      const hcCol = effective.hcOverridden
        ? `
          <div class="text-right space-y-0.5">
            <div class="text-xs text-slate-500 line-through">${escapeHTML(effective.origHC || 'Unassigned')}</div>
            <div class="flex items-center justify-end gap-1.5">
              <span class="text-[10px] font-bold text-amber-200 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded">Sub</span>
              ${renderEntityLink(effective.hc, 'highCouncil', hcNav, 'font-semibold text-white text-sm text-right')}
            </div>
            <div class="text-xs text-slate-400">High Council</div>
          </div>`
        : (effective.hc ? `
          <div class="text-right space-y-0.5">
            <div>${renderEntityLink(effective.hc, 'highCouncil', hcNav, 'font-semibold text-white text-sm text-right')}</div>
            <div class="text-xs text-slate-400">High Council</div>
          </div>
        ` : `
          <div class="text-right text-xs text-slate-500 italic">Unassigned HC</div>
        `);

      const statusBadge = isRelieved
        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/30">Covered by ${escapeHTML(effective.compName)}</span>`
        : (effective.compOverridden
          ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/30">Sub / Swapped (Orig: <span class="line-through">${escapeHTML(effective.origCompName || effective.origCompRole)}</span>)</span>`
          : '');

      const notesList = [
        effective.compNote ? `Companion Change: ${effective.compNote}` : '',
        effective.hcNote ? `High Council Change: ${effective.hcNote}` : '',
        ...effective.generalNotes
      ];

      card.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center flex-wrap gap-x-2.5 gap-y-1">
            <span class="text-base font-extrabold text-white">${escapeHTML(label)}</span>
            ${statusBadge}
            ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-800 text-slate-400 border border-slate-700">PAST</span>' : ''}
          </div>

          <div class="flex items-start justify-between gap-4">
            <div class="space-y-0.5 min-w-0">
              <div class="flex items-baseline flex-wrap gap-x-1.5">
                ${renderEntityLink(wardInfo.name, 'ward', canNavigateToWard(wardInfo.name) ? wardInfo.name : '', 'font-semibold text-white text-sm')}
                <span class="text-slate-600 text-xs">·</span>
                ${renderTimeText(wardTime)}
              </div>
              ${renderBuildingLink(wardInfo)}
            </div>

            <div class="shrink-0">
              ${hcCol}
            </div>
          </div>

          ${renderOverrideBanner(notesList)}
        </div>

        ${renderThemeDrawer(period.key, { defaultOpen: isCurrent })}
      `;
    }

    fragment.appendChild(card);
  });

  if (renderedCount === 0) {
    renderEmptyState(container, 'No assignments found matching the current filters. Try enabling "Past Months" or "Off Months".');
    return;
  }

  const countLabel = `${activeCount} ${state.showPastMonths ? 'total' : 'upcoming'} assignment${activeCount === 1 ? '' : 's'}`;
  const nextLabel = nextAssignment ? `Next: ${nextAssignment.label} — ${nextAssignment.wardName} (${nextAssignment.time})` : '';
  renderSummaryStrip(container, countLabel, nextLabel);
  container.appendChild(fragment);
}

function renderCompanionOrgView(container) {
  const orgMeta = getOrgDefinitions()[state.currentSelection];
  if (!orgMeta) return;

  let renderedCount = 0;
  let totalSpeakers = 0;
  const fragment = document.createDocumentFragment();

  state.periods.forEach(period => {
    const isPast = isPeriodPast(period);
    const isCurrent = isPeriodCurrent(period);
    if (isPast && !state.showPastMonths) return;

    const label = formatPeriodLabel(period);

    const assignments = [];
    Object.keys(state.compScheduleGrid).forEach(wName => {
      const eff = getEffectiveAssignment(wName, period.key);
      const isOrigInOrg = orgMeta.roles.includes(eff.origCompRole);
      const isNewInOrg = orgMeta.roles.includes(eff.compRole);

      if (isNewInOrg || isOrigInOrg) {
        const wardInfo = getWardInfo(wName);
        assignments.push({
          role: eff.compRole,
          name: eff.compName,
          origRole: eff.origCompRole,
          origName: eff.origCompName,
          isOverridden: eff.compOverridden,
          isRelievedFromOrg: isOrigInOrg && !isNewInOrg,
          note: eff.compNote,
          wardInfo,
          hcSpeaker: eff.hc
        });
      }
    });

    if (assignments.length === 0 && !state.showOffMonths) return;
    renderedCount++;
    totalSpeakers += assignments.length;

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent);

    let assignmentsHtml = '';
    if (assignments.length === 0) {
      assignmentsHtml = `
        <div class="pt-2 text-xs text-slate-500 italic">No organization members scheduled this month.</div>`;
    } else {
      assignmentsHtml = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3">
          ${assignments.map(a => `
            <div class="bg-slate-950/50 rounded-xl p-3.5 border ${a.isOverridden ? 'border-amber-400/35 bg-amber-500/10' : 'border-white/10'} space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-sky-300">${escapeHTML(a.role)}</span>
                ${renderTimeText(getWardTime(a.wardInfo, period), { sizeClass: 'text-xs font-semibold' })}
              </div>
              ${a.isOverridden ? `
                <div class="text-xs text-slate-500 line-through">${escapeHTML(a.origName)} (${escapeHTML(a.origRole)})</div>
                <div class="font-bold text-sm text-white flex items-center gap-1.5">
                  ${renderEntityLink(a.name, 'companion', canNavigateToCompanionRole(a.role) ? a.role : '', 'font-bold text-sm text-white')}
                  <span class="text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30 px-1.5 py-0.5 rounded">Swapped</span>
                </div>
              ` : `
                <div>${renderEntityLink(a.name, 'companion', canNavigateToCompanionRole(a.role) ? a.role : '', 'font-bold text-sm text-white')}</div>
              `}
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-300">
                ${renderEntityLink(a.wardInfo.name, 'ward', canNavigateToWard(a.wardInfo.name) ? a.wardInfo.name : '', 'font-medium text-slate-200')}
                ${renderBuildingLink(a.wardInfo)}
              </div>
              ${a.note ? `<div class="text-[11px] text-amber-200 font-medium">Note: ${escapeHTML(a.note)}</div>` : ''}
              <div class="text-xs text-slate-400 pt-1">
                With ${a.hcSpeaker ? renderEntityLink(a.hcSpeaker, 'highCouncil', canNavigateToHighCouncil(a.hcSpeaker) ? a.hcSpeaker : '', 'font-medium text-slate-200') : '<span class="text-slate-500">Unassigned</span>'}
              </div>
            </div>
          `).join('')}
        </div>`;
    }

    card.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-base font-extrabold text-white">${escapeHTML(label)}</span>
        <div class="flex items-center gap-2">
          ${assignments.length > 0 ? `<span class="text-xs font-medium text-emerald-300/90">${assignments.length} speaking</span>` : ''}
          ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-800 text-slate-400 border border-slate-700">PAST</span>' : ''}
        </div>
      </div>
      ${assignmentsHtml}
      ${assignments.length > 0 ? renderThemeDrawer(period.key, { defaultOpen: false }) : ''}
    `;

    fragment.appendChild(card);
  });

  if (renderedCount === 0) {
    renderEmptyState(container, 'No organization assignments in this range. Try enabling "Past Months".');
    return;
  }

  renderSummaryStrip(container, `${totalSpeakers} ${state.showPastMonths ? 'total' : 'upcoming'} speaking assignment${totalSpeakers === 1 ? '' : 's'} across ${orgMeta.name}`);
  container.appendChild(fragment);
}

function renderWardView(container) {
  const wardName = state.currentSelection;
  const wardInfo = getWardInfo(wardName);
  let renderedCount = 0;
  const yearTimesShown = new Map();
  const fragment = document.createDocumentFragment();

  state.periods.forEach(period => {
    const isPast = isPeriodPast(period);
    const isCurrent = isPeriodCurrent(period);
    if (isPast && !state.showPastMonths) return;
    renderedCount++;

    const label = formatPeriodLabel(period);
    const wardTime = getWardTime(wardInfo, period);
    yearTimesShown.set(period.year, wardTime);
    const eff = getEffectiveAssignment(wardName, period.key);
    const notesList = [
      eff.hcNote ? `High Council Change: ${eff.hcNote}` : '',
      eff.compNote ? `Companion Change: ${eff.compNote}` : '',
      ...eff.generalNotes
    ];

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent);

    card.innerHTML = `
      <div class="space-y-3">
        <div class="space-y-0.5">
          <div class="flex items-baseline flex-wrap gap-x-2 gap-y-1">
            <span class="text-base font-extrabold text-white">${escapeHTML(label)}</span>
            <span class="text-slate-600 text-xs">·</span>
            ${renderTimeText(wardTime, { sizeClass: 'text-sm font-semibold' })}
            ${(eff.hcOverridden || eff.compOverridden || eff.generalNotes.length > 0) ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/30">Updated</span>' : ''}
            ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-800 text-slate-400 border border-slate-700">PAST</span>' : ''}
          </div>
          ${renderBuildingLink(wardInfo)}
        </div>

        <div class="grid grid-cols-2 items-start gap-4 text-left sm:flex sm:items-start sm:gap-8">
          <div>
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">HIGH COUNCIL</span>
            ${eff.hcOverridden ? `<span class="text-xs text-slate-500 line-through block">${escapeHTML(eff.origHC || 'None')}</span>` : ''}
            ${eff.hc ? renderEntityLink(eff.hc, 'highCouncil', canNavigateToHighCouncil(eff.hc) ? eff.hc : '', 'font-bold text-white text-sm') : '<span class="font-bold text-slate-300 text-sm block">None</span>'}
          </div>
          <div>
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">COMPANION</span>
            ${eff.compOverridden ? `<span class="text-xs text-slate-500 line-through block">${escapeHTML(eff.origCompName || 'None')}</span>` : ''}
            ${eff.compName ? renderEntityLink(eff.compName, 'companion', canNavigateToCompanionRole(eff.compRole) ? eff.compRole : '', 'font-bold text-white text-sm') : '<span class="font-bold text-slate-300 text-sm block">None</span>'}
            ${eff.compRole && eff.compRole !== eff.compName ? `<div class="text-xs text-slate-400 font-medium">${escapeHTML(eff.compRole)}</div>` : ''}
          </div>
        </div>

        ${renderOverrideBanner(notesList)}
      </div>

      ${renderThemeDrawer(period.key, { defaultOpen: isCurrent })}
    `;

    fragment.appendChild(card);
  });

  if (renderedCount === 0) {
    renderEmptyState(container, 'All months for this ward are in the past. Enable "Past Months" to view them.');
    return;
  }

  const distinctTimes = new Set(yearTimesShown.values());
  const timeSummary = distinctTimes.size > 1
    ? Array.from(yearTimesShown.entries()).map(([yr, t]) => `${yr}: ${t}`).join(' · ')
    : (wardInfo.time ? `Sacrament Meeting: ${Array.from(distinctTimes)[0] || wardInfo.time}` : '');
  renderSummaryStrip(container, `${renderedCount} ${state.showPastMonths ? 'total' : 'upcoming'} month${renderedCount === 1 ? '' : 's'} for ${wardInfo.name}`, timeSummary);
  container.appendChild(fragment);
}

function renderMonthView(container) {
  const selectedKey = state.currentSelection;
  const themeData = state.themes[selectedKey] || { theme: '', talks: [] };
  const isPast = isPeriodPast(selectedKey);
  const isCurrent = isPeriodCurrent(selectedKey);
  const label = formatPeriodLabel(selectedKey);

  const themeBanner = document.createElement('div');
  themeBanner.className = 'bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white rounded-2xl p-6 shadow-xl shadow-indigo-950/50 border border-indigo-400/30 space-y-4';
  themeBanner.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-2">
      <span class="text-xs font-extrabold tracking-wider uppercase text-sky-300">MONTHLY THEME & STUDY MATERIALS</span>
      ${isPast ? '<span class="px-2.5 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-white/10 text-sky-200 border border-white/20">PAST MONTH</span>' : ''}
    </div>
    <h2 class="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug drop-shadow-sm">
      ${escapeHTML(themeData.theme || 'Theme to be announced')}
    </h2>
    <div class="pt-3 border-t border-white/15">
      <div class="text-[11px] font-bold uppercase tracking-wider text-sky-300/90 mb-2">Conference Talks</div>
      ${renderTalkLinks(themeData.talks, true)}
    </div>
  `;
  container.appendChild(themeBanner);

  renderSummaryStrip(container, `${state.wards.length} unit${state.wards.length === 1 ? '' : 's'} scheduled for ${label}`, 'Tap any ward or speaker to view their full schedule');

  const unitsGrid = document.createElement('div');
  unitsGrid.className = 'space-y-3';

  state.wards.forEach(w => {
    const eff = getEffectiveAssignment(w.name, selectedKey);
    const notesList = [
      eff.hcNote ? `HC: ${eff.hcNote}` : '',
      eff.compNote ? `Comp: ${eff.compNote}` : '',
      ...eff.generalNotes
    ];

    const item = document.createElement('div');
    item.className = 'bg-[#0e152b]/90 rounded-2xl p-4 sm:p-5 shadow-lg shadow-slate-950/50 border border-indigo-300/15 hover:border-indigo-400/35 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3.5';
    item.innerHTML = `
      <div class="space-y-1 flex-1 min-w-0">
        <div class="flex items-baseline gap-2 flex-wrap">
          ${renderEntityLink(w.name, 'ward', canNavigateToWard(w.name) ? w.name : '', 'font-extrabold text-base text-white')}
          <span class="text-slate-600 text-xs">·</span>
          ${renderTimeText(getWardTime(w, selectedKey), { sizeClass: 'text-sm font-semibold' })}
          ${(eff.hcOverridden || eff.compOverridden || eff.generalNotes.length > 0) ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-200 border border-amber-400/30">Swapped / Updated</span>' : ''}
        </div>
        ${renderBuildingLink(w)}
        ${renderOverrideBanner(notesList)}
      </div>

      <div class="grid grid-cols-2 items-start gap-4 sm:flex sm:items-start sm:gap-6 sm:text-right pt-2 sm:pt-0 border-t sm:border-t-0 border-white/10">
        <div class="sm:min-w-[125px]">
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">HIGH COUNCIL</span>
          ${eff.hcOverridden ? `<span class="text-xs text-slate-500 line-through block">${escapeHTML(eff.origHC || 'None')}</span>` : ''}
          ${eff.hc ? renderEntityLink(eff.hc, 'highCouncil', canNavigateToHighCouncil(eff.hc) ? eff.hc : '', 'font-bold text-white text-sm') : '<span class="font-bold text-slate-300 text-sm block">Unassigned</span>'}
        </div>
        <div class="sm:min-w-[140px]">
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">COMPANION</span>
          ${eff.compOverridden ? `<span class="text-xs text-slate-500 line-through block">${escapeHTML(eff.origCompName || 'None')}</span>` : ''}
          ${eff.compName ? renderEntityLink(eff.compName, 'companion', canNavigateToCompanionRole(eff.compRole) ? eff.compRole : '', 'font-bold text-white text-sm') : '<span class="font-bold text-slate-300 text-sm block">None</span>'}
          ${eff.compRole && eff.compRole !== eff.compName ? `<div class="text-xs text-slate-400 font-medium">${escapeHTML(eff.compRole)}</div>` : ''}
        </div>
      </div>
    `;
    unitsGrid.appendChild(item);
  });

  container.appendChild(unitsGrid);
}
