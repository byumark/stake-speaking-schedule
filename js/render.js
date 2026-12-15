import {
  state,
  getOrgDefinitions,
  getWardInfo,
  getWardTime,
  parseTimeToMinutes,
  isPeriodPast,
  isPeriodCurrent,
  formatPeriodLabel,
  getEffectiveAssignment,
  hasAnyScheduleData,
  escapeHTML
} from './state.js';

const MAP_PIN_SVG = '<svg class="w-3.5 h-3.5 text-rose-500/80 dark:text-rose-400/80 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>';
const MAP_PIN_HERO_SVG = '<svg class="w-3.5 h-3.5 text-rose-400/90 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>';

// -------------------------------------------------------------
// Shared Card & Drawer Helpers
// -------------------------------------------------------------
function renderTalkLinks(talks, isHeroDark = false) {
  if (!talks || talks.length === 0) {
    return `<p class="text-xs ${isHeroDark ? 'text-sky-200/60' : 'text-slate-400 dark:text-slate-500'} italic">Conference talks to be announced.</p>`;
  }

  const titleColor = isHeroDark
    ? 'text-sky-300 group-hover:text-white'
    : 'text-indigo-600 group-hover:text-indigo-800 dark:text-sky-300 dark:group-hover:text-white';
  const speakerColor = isHeroDark
    ? 'text-slate-300/90'
    : 'text-slate-500 dark:text-slate-400';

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
          <span class="font-medium ${isHeroDark ? 'text-slate-200' : 'text-slate-700 dark:text-slate-200'}">${escapeHTML(talk.title)}</span>
          ${talk.speaker ? `<span class="${speakerColor}"> — ${escapeHTML(talk.speaker)}</span>` : ''}
        </div>`;
    }
  });
  html += '</div>';
  return html;
}

function renderEntityLink(label, tabKey, targetValue, extraClasses = '', isHeroDark = false) {
  if (!label) return '';
  if (!targetValue) return `<span class="${extraClasses}">${escapeHTML(label)}</span>`;
  const hoverClasses = isHeroDark
    ? 'hover:text-[#f0c975] dark:hover:text-sky-300 hover:underline decoration-[#f0c975]/70 dark:decoration-sky-400/60'
    : 'hover:text-indigo-600 dark:hover:text-sky-300 hover:underline decoration-indigo-300 dark:decoration-sky-400/50';
  return `<button type="button" data-nav-tab="${escapeHTML(tabKey)}" data-nav-value="${escapeHTML(targetValue)}" class="text-left ${hoverClasses} underline-offset-2 transition-colors cursor-pointer ${extraClasses}">${escapeHTML(label)}</button>`;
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
  strip.className = 'flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400';
  strip.innerHTML = `
    <span class="font-semibold text-slate-700 dark:text-slate-300">${escapeHTML(primaryText)}</span>
    ${secondaryText ? `<span class="text-slate-500 dark:text-slate-400 font-medium">${escapeHTML(secondaryText)}</span>` : ''}
  `;
  container.appendChild(strip);
}

function renderBuildingLink(wardInfo, isHeroDark = false) {
  if (!wardInfo) return '';
  const label = wardInfo.building || wardInfo.address || '';
  if (!label) return '';
  const linkHover = isHeroDark
    ? 'hover:text-white'
    : 'hover:text-indigo-600 dark:hover:text-sky-300';
  const content = wardInfo.address
    ? `<a href="https://maps.google.com/?q=${encodeURIComponent(wardInfo.address)}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHTML(wardInfo.address)} in Google Maps" class="${linkHover} hover:underline underline-offset-2 transition-colors">${escapeHTML(label)}</a>`
    : `<span>${escapeHTML(label)}</span>`;
  return `
    <div class="inline-flex items-center gap-1 text-xs ${isHeroDark ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}">
      ${isHeroDark ? MAP_PIN_HERO_SVG : MAP_PIN_SVG}
      <span>${content}</span>
    </div>`;
}

function getMonthCardClass(isPast, isCurrent, isRelieved = false, isOff = false) {
  if (isPast) return 'rounded-2xl p-5 shadow-sm border transition-all opacity-65 bg-[#f9f6ef] border-dashed border-[#d9ceb8] dark:opacity-60 dark:bg-[#0a1022]/75 dark:border-indigo-300/20';
  if (isCurrent && !isRelieved && !isOff) {
    return 'bg-gradient-to-br from-[#0b1430] via-[#13224a] to-[#1c2e61] dark:from-indigo-950 dark:via-[#111a36] dark:to-indigo-900 text-white rounded-2xl p-5 shadow-xl shadow-[#0b1430]/20 dark:shadow-indigo-950/60 border border-[#c89b3c]/45 dark:border-indigo-400/45 ring-1 ring-[#e5c171]/20 dark:ring-indigo-400/25 transition-all';
  }
  if (isRelieved) return 'rounded-2xl p-5 shadow-sm border transition-all opacity-75 bg-[#faf7f0] border-[#e5dcc9] dark:bg-[#0b1124]/70 dark:border-slate-800';
  if (isCurrent) return 'bg-[#fffdf9] rounded-2xl p-5 shadow-sm shadow-[#101d3e]/5 border border-[#c89b3c]/55 dark:bg-[#0e152b]/90 dark:shadow-lg dark:shadow-slate-950/50 dark:border-indigo-400/35 transition-all';
  return 'bg-[#fffdf9] rounded-2xl p-5 shadow-sm shadow-[#101d3e]/5 border border-[#e5dcc9] hover:border-[#c89b3c]/60 dark:bg-[#0e152b]/90 dark:shadow-lg dark:shadow-slate-950/50 dark:border-indigo-300/15 dark:hover:border-indigo-400/35 transition-all';
}

function renderTimeText(wardTime, { sizeClass = 'text-sm font-semibold', isHeroDark = false } = {}) {
  if (!wardTime || wardTime === 'Time TBD') {
    return `<span class="text-xs font-medium italic ${isHeroDark ? 'text-slate-300/75' : 'text-slate-400 dark:text-slate-500'} whitespace-nowrap">Time TBD</span>`;
  }
  return `<span class="${sizeClass} ${isHeroDark ? 'text-[#f0c975] dark:text-sky-200' : 'text-slate-900 dark:text-white'} whitespace-nowrap">${escapeHTML(wardTime)}</span>`;
}

function renderThemeDrawer(periodKey, { defaultOpen = false, isHeroDark = false } = {}) {
  const themeData = state.themes[periodKey] || { theme: '', talks: [] };
  const talks = themeData.talks || [];

  const themeHeading = themeData.theme
    ? `<span class="font-semibold ${isHeroDark ? 'text-white' : 'text-slate-900 dark:text-slate-100'} text-sm leading-snug">${escapeHTML(themeData.theme)}</span>`
    : `<span class="font-medium ${isHeroDark ? 'text-slate-300/75' : 'text-slate-400 dark:text-slate-500'} italic text-xs">Theme to be announced</span>`;

  const borderClass = isHeroDark ? 'border-white/15' : 'border-slate-100 dark:border-white/10';
  const toggleColor = isHeroDark
    ? 'text-[#f0c975] group-hover:text-white dark:text-sky-300 dark:group-hover:text-white'
    : 'text-indigo-600 group-hover:text-indigo-800 dark:text-sky-300/90 dark:group-hover:text-sky-200';

  if (talks.length > 0) {
    return `
      <div class="pt-3 mt-3.5 border-t ${borderClass}">
        <details class="talks-drawer" ${defaultOpen ? 'open' : ''}>
          <summary class="group cursor-pointer flex items-center justify-between gap-3 select-none">
            ${themeHeading}
            <span class="inline-flex items-center gap-1 text-xs font-medium ${toggleColor} shrink-0 transition-colors">
              <span>${talks.length} ${talks.length === 1 ? 'talk' : 'talks'}</span>
              <svg class="talks-chevron w-3.5 h-3.5 transition-transform duration-150" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </span>
          </summary>
          <div class="pt-3">
            ${renderTalkLinks(talks, isHeroDark)}
          </div>
        </details>
      </div>
    `;
  }

  return `
    <div class="pt-3 mt-3.5 border-t ${borderClass} flex flex-wrap items-baseline justify-between gap-2">
      ${themeHeading}
      <span class="text-xs ${isHeroDark ? 'text-slate-300/75' : 'text-slate-400 dark:text-slate-500'} italic">Conference talks to be announced.</span>
    </div>
  `;
}

function renderEmptyState(container, msg) {
  container.innerHTML = `
    <div class="bg-white dark:bg-slate-900/70 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 space-y-2">
      <svg class="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
      <p class="text-sm font-semibold text-slate-700 dark:text-slate-200">No speaking assignments to show</p>
      <p class="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">${msg}</p>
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
          <div class="bg-white dark:bg-slate-900/70 rounded-2xl p-6 shadow-sm dark:shadow-md border border-slate-200/80 dark:border-slate-800 animate-pulse space-y-4">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-3">
                <div class="h-5 w-24 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
                <div class="h-5 w-16 bg-indigo-100 dark:bg-indigo-500/20 rounded-full"></div>
              </div>
              <div class="h-4 w-28 bg-slate-200 dark:bg-slate-800 rounded-lg"></div>
            </div>
            <div class="h-4 w-48 bg-slate-100 dark:bg-slate-800/80 rounded-lg"></div>
            <div class="pt-3 border-t border-slate-100 dark:border-white/10 space-y-2">
              <div class="h-3.5 w-64 bg-slate-100 dark:bg-slate-800/80 rounded-lg"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div class="h-3.5 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg"></div>
                <div class="h-3.5 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg"></div>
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
      <div class="bg-white dark:bg-slate-900/80 rounded-2xl p-10 text-center border border-rose-200 dark:border-rose-500/30 text-slate-600 dark:text-slate-300 space-y-3 shadow-sm dark:shadow-lg">
        <svg class="w-10 h-10 mx-auto text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <p class="text-sm font-bold text-slate-800 dark:text-white">Unable to load schedule from Google Sheets</p>
        <p class="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Check your internet connection and try again.</p>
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

    const matches = [];

    Object.keys(state.hcScheduleGrid).forEach(wName => {
      const eff = getEffectiveAssignment(wName, period.key);
      if (eff.hc.toLowerCase() === speakerName.toLowerCase()) {
        matches.push({ wardName: wName, effective: eff, isRelieved: false });
      } else if (eff.origHC.toLowerCase() === speakerName.toLowerCase()) {
        matches.push({ wardName: wName, effective: eff, isRelieved: true });
      }
    });

    if (matches.length === 0) {
      if (!state.showOffMonths) return;
      renderedCount++;
      const card = document.createElement('div');
      card.className = getMonthCardClass(isPast, isCurrent, false, true);
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center flex-wrap gap-2.5">
            <span class="text-base font-bold text-slate-700 dark:text-slate-200">${escapeHTML(label)}</span>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700/80">Off Month</span>
          </div>
          ${isPast ? '<span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">PAST</span>' : ''}
        </div>`;
      fragment.appendChild(card);
      return;
    }

    matches.sort((a, b) => {
      if (a.isRelieved !== b.isRelieved) return a.isRelieved ? 1 : -1;
      const ma = parseTimeToMinutes(getWardTime(getWardInfo(a.wardName), period)) ?? Infinity;
      const mb = parseTimeToMinutes(getWardTime(getWardInfo(b.wardName), period)) ?? Infinity;
      return ma - mb || a.wardName.localeCompare(b.wardName);
    });

    const activeMatches = matches.filter(m => !m.isRelieved);
    const allRelieved = activeMatches.length === 0;
    const isHero = isCurrent && !allRelieved;

    renderedCount++;
    matches.forEach(({ wardName: matchedWard, isRelieved }) => {
      if (!isRelieved) {
        const wardInfo = getWardInfo(matchedWard);
        const wardTime = getWardTime(wardInfo, period);
        activeCount++;
        if (!isPast && !nextAssignment) {
          nextAssignment = { label, wardName: wardInfo.name, time: wardTime };
        }
      }
    });

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent, allRelieved, false);

    const primaryText = isHero ? 'text-white' : 'text-slate-900 dark:text-white';
    const secondaryText = isHero ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400';
    const mutedText = isHero ? 'text-slate-400' : 'text-slate-400 dark:text-slate-500';
    const dotColor = isHero ? 'text-white/30' : 'text-slate-300 dark:text-slate-600';
    const subBadgeClass = isHero
      ? 'text-amber-100 bg-amber-400/20 border border-amber-300/35'
      : 'text-amber-800 bg-amber-50 border border-amber-200 dark:text-amber-200 dark:bg-amber-500/15 dark:border-amber-400/30';
    const coveredBadgeClass = isHero
      ? 'text-slate-200 bg-white/10 border border-white/20'
      : 'text-slate-600 bg-slate-100 border border-slate-200/90 dark:text-slate-300 dark:bg-slate-800/90 dark:border-slate-700';

    const renderHcWardParts = ({ wardName: matchedWard, effective, isRelieved }) => {
      const wardInfo = getWardInfo(matchedWard);
      const wardTime = getWardTime(wardInfo, period);
      const compNavRole = canNavigateToCompanionRole(effective.compRole) ? effective.compRole : '';

      const companionCol = effective.compOverridden
        ? `
          <div class="text-right space-y-0.5">
            <div class="flex items-baseline justify-end gap-1.5">
              <span class="text-[10px] font-bold ${subBadgeClass} px-1.5 py-0.5 rounded">Sub</span>
              ${renderEntityLink(effective.compName || effective.compRole, 'companion', compNavRole, `font-semibold ${primaryText} text-sm text-right`, isHero)}
            </div>
            <div class="text-xs ${secondaryText}">Companion${effective.compRole && effective.compRole !== effective.compName ? ` <span class="${dotColor}">·</span> ${escapeHTML(effective.compRole)}` : ''}</div>
            <div class="text-xs ${mutedText} line-through">${escapeHTML(effective.origCompName || effective.origCompRole || 'None')}</div>
          </div>`
        : (effective.compRole ? `
          <div class="text-right space-y-0.5">
            <div class="flex items-baseline justify-end">${renderEntityLink(effective.compName || effective.compRole, 'companion', compNavRole, `font-semibold ${primaryText} text-sm text-right`, isHero)}</div>
            <div class="text-xs ${secondaryText}">Companion${effective.compRole && effective.compRole !== effective.compName ? ` <span class="${dotColor}">·</span> ${escapeHTML(effective.compRole)}` : ''}</div>
          </div>
        ` : `
          <div class="text-right text-xs leading-5 ${mutedText} italic">No companion</div>
        `);

      const statusBadge = isRelieved
        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${coveredBadgeClass}">Covered by ${escapeHTML(effective.hc)}</span>`
        : (effective.hcOverridden
          ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${subBadgeClass}">Covering for ${escapeHTML(effective.origHC || 'Unassigned')}</span>`
          : '');

      const wardRowHtml = `
        <div class="flex items-start justify-between gap-4">
          <div class="space-y-0.5 min-w-0">
            <div class="flex items-baseline flex-wrap gap-x-1.5">
              ${renderEntityLink(wardInfo.name, 'ward', canNavigateToWard(wardInfo.name) ? wardInfo.name : '', `font-semibold ${primaryText} text-sm`, isHero)}
              <span class="${dotColor} text-xs">·</span>
              ${renderTimeText(wardTime, { isHeroDark: isHero })}
            </div>
            ${renderBuildingLink(wardInfo, isHero)}
          </div>

          <div class="shrink-0">
            ${companionCol}
          </div>
        </div>`;

      return { statusBadge, wardRowHtml, isHighlighted: effective.hcOverridden && !isRelieved };
    };

    if (matches.length === 1) {
      const { statusBadge, wardRowHtml } = renderHcWardParts(matches[0]);
      card.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center flex-wrap gap-x-2.5 gap-y-1">
            <span class="text-base font-extrabold ${primaryText}">${escapeHTML(label)}</span>
            ${statusBadge}
            ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">PAST</span>' : ''}
          </div>
          ${wardRowHtml}
        </div>

        ${allRelieved ? '' : renderThemeDrawer(period.key, { defaultOpen: isCurrent, isHeroDark: isHero })}
      `;
    } else {
      const subCardNormal = isHero
        ? 'border-white/15 bg-white/10'
        : 'border-[#e5dcc9] bg-[#faf6ee]/70 dark:border-white/10 dark:bg-slate-950/50';
      const subCardHighlighted = isHero
        ? 'border-amber-300/40 bg-amber-400/15'
        : 'border-amber-300/80 bg-amber-50/50 dark:border-amber-400/35 dark:bg-amber-500/10';
      const countPillClass = isHero
        ? 'text-[#f0c975] dark:text-sky-300'
        : 'text-[#8a6d32] dark:text-sky-300';

      const subCardsHtml = matches.map(m => {
        const { statusBadge, wardRowHtml, isHighlighted } = renderHcWardParts(m);
        return `
          <div class="rounded-xl p-3.5 border ${isHighlighted ? subCardHighlighted : subCardNormal} flex flex-col justify-between gap-2.5">
            ${wardRowHtml}
            ${statusBadge ? `<div>${statusBadge}</div>` : ''}
          </div>`;
      }).join('');

      card.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center flex-wrap gap-x-2.5 gap-y-1">
              <span class="text-base font-extrabold ${primaryText}">${escapeHTML(label)}</span>
              ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">PAST</span>' : ''}
            </div>
            ${activeMatches.length > 1 ? `<span class="text-xs font-semibold ${countPillClass}">${activeMatches.length} wards</span>` : ''}
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${subCardsHtml}
          </div>
        </div>

        ${renderThemeDrawer(period.key, { defaultOpen: isCurrent, isHeroDark: isHero })}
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

    const matches = [];

    Object.keys(state.compScheduleGrid).forEach(wName => {
      const eff = getEffectiveAssignment(wName, period.key);
      const matchesActive = eff.compRole.toLowerCase() === roleKey.toLowerCase() ||
                            (personName && eff.compRole.toLowerCase().includes(personName.toLowerCase()));
      const matchesOrig = eff.origCompRole.toLowerCase() === roleKey.toLowerCase();

      if (matchesActive) {
        matches.push({ wardName: wName, effective: eff, isRelieved: false });
      } else if (matchesOrig) {
        matches.push({ wardName: wName, effective: eff, isRelieved: true });
      }
    });

    if (matches.length === 0) {
      if (!state.showOffMonths) return;
      renderedCount++;
      const card = document.createElement('div');
      card.className = getMonthCardClass(isPast, isCurrent, false, true);
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center flex-wrap gap-2.5">
            <span class="text-base font-bold text-slate-700 dark:text-slate-200">${escapeHTML(label)}</span>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700/80">Off Month</span>
          </div>
          ${isPast ? '<span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">PAST</span>' : ''}
        </div>`;
      fragment.appendChild(card);
      return;
    }

    matches.sort((a, b) => {
      if (a.isRelieved !== b.isRelieved) return a.isRelieved ? 1 : -1;
      const ma = parseTimeToMinutes(getWardTime(getWardInfo(a.wardName), period)) ?? Infinity;
      const mb = parseTimeToMinutes(getWardTime(getWardInfo(b.wardName), period)) ?? Infinity;
      return ma - mb || a.wardName.localeCompare(b.wardName);
    });

    const activeMatches = matches.filter(m => !m.isRelieved);
    const allRelieved = activeMatches.length === 0;
    const isHero = isCurrent && !allRelieved;

    renderedCount++;
    matches.forEach(({ wardName: matchedWard, isRelieved }) => {
      if (!isRelieved) {
        const wardInfo = getWardInfo(matchedWard);
        const wardTime = getWardTime(wardInfo, period);
        activeCount++;
        if (!isPast && !nextAssignment) {
          nextAssignment = { label, wardName: wardInfo.name, time: wardTime };
        }
      }
    });

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent, allRelieved, false);

    const primaryText = isHero ? 'text-white' : 'text-slate-900 dark:text-white';
    const secondaryText = isHero ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400';
    const mutedText = isHero ? 'text-slate-400' : 'text-slate-400 dark:text-slate-500';
    const dotColor = isHero ? 'text-white/30' : 'text-slate-300 dark:text-slate-600';
    const subBadgeClass = isHero
      ? 'text-amber-100 bg-amber-400/20 border border-amber-300/35'
      : 'text-amber-800 bg-amber-50 border border-amber-200 dark:text-amber-200 dark:bg-amber-500/15 dark:border-amber-400/30';
    const coveredBadgeClass = isHero
      ? 'text-slate-200 bg-white/10 border border-white/20'
      : 'text-slate-600 bg-slate-100 border border-slate-200/90 dark:text-slate-300 dark:bg-slate-800/90 dark:border-slate-700';

    const renderCompWardParts = ({ wardName: matchedWard, effective, isRelieved }) => {
      const wardInfo = getWardInfo(matchedWard);
      const wardTime = getWardTime(wardInfo, period);
      const hcNav = canNavigateToHighCouncil(effective.hc) ? effective.hc : '';

      const hcCol = effective.hcOverridden
        ? `
          <div class="text-right space-y-0.5">
            <div class="flex items-baseline justify-end gap-1.5">
              <span class="text-[10px] font-bold ${subBadgeClass} px-1.5 py-0.5 rounded">Sub</span>
              ${renderEntityLink(effective.hc, 'highCouncil', hcNav, `font-semibold ${primaryText} text-sm text-right`, isHero)}
            </div>
            <div class="text-xs ${secondaryText}">High Council</div>
            <div class="text-xs ${mutedText} line-through">${escapeHTML(effective.origHC || 'Unassigned')}</div>
          </div>`
        : (effective.hc ? `
          <div class="text-right space-y-0.5">
            <div class="flex items-baseline justify-end">${renderEntityLink(effective.hc, 'highCouncil', hcNav, `font-semibold ${primaryText} text-sm text-right`, isHero)}</div>
            <div class="text-xs ${secondaryText}">High Council</div>
          </div>
        ` : `
          <div class="text-right text-xs leading-5 ${mutedText} italic">Unassigned HC</div>
        `);

      const statusBadge = isRelieved
        ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${coveredBadgeClass}">Covered by ${escapeHTML(effective.compName)}</span>`
        : (effective.compOverridden
          ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${subBadgeClass}">Covering for ${escapeHTML(effective.origCompName || effective.origCompRole)}</span>`
          : '');

      const wardRowHtml = `
        <div class="flex items-start justify-between gap-4">
          <div class="space-y-0.5 min-w-0">
            <div class="flex items-baseline flex-wrap gap-x-1.5">
              ${renderEntityLink(wardInfo.name, 'ward', canNavigateToWard(wardInfo.name) ? wardInfo.name : '', `font-semibold ${primaryText} text-sm`, isHero)}
              <span class="${dotColor} text-xs">·</span>
              ${renderTimeText(wardTime, { isHeroDark: isHero })}
            </div>
            ${renderBuildingLink(wardInfo, isHero)}
          </div>

          <div class="shrink-0">
            ${hcCol}
          </div>
        </div>`;

      return { statusBadge, wardRowHtml, isHighlighted: effective.compOverridden && !isRelieved };
    };

    if (matches.length === 1) {
      const { statusBadge, wardRowHtml } = renderCompWardParts(matches[0]);
      card.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center flex-wrap gap-x-2.5 gap-y-1">
            <span class="text-base font-extrabold ${primaryText}">${escapeHTML(label)}</span>
            ${statusBadge}
            ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">PAST</span>' : ''}
          </div>
          ${wardRowHtml}
        </div>
      `;
    } else {
      const subCardNormal = isHero
        ? 'border-white/15 bg-white/10'
        : 'border-[#e5dcc9] bg-[#faf6ee]/70 dark:border-white/10 dark:bg-slate-950/50';
      const subCardHighlighted = isHero
        ? 'border-amber-300/40 bg-amber-400/15'
        : 'border-amber-300/80 bg-amber-50/50 dark:border-amber-400/35 dark:bg-amber-500/10';
      const countPillClass = isHero
        ? 'text-[#f0c975] dark:text-sky-300'
        : 'text-[#8a6d32] dark:text-sky-300';

      const subCardsHtml = matches.map(m => {
        const { statusBadge, wardRowHtml, isHighlighted } = renderCompWardParts(m);
        return `
          <div class="rounded-xl p-3.5 border ${isHighlighted ? subCardHighlighted : subCardNormal} flex flex-col justify-between gap-2.5">
            ${wardRowHtml}
            ${statusBadge ? `<div>${statusBadge}</div>` : ''}
          </div>`;
      }).join('');

      card.innerHTML = `
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center flex-wrap gap-x-2.5 gap-y-1">
              <span class="text-base font-extrabold ${primaryText}">${escapeHTML(label)}</span>
              ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">PAST</span>' : ''}
            </div>
            ${activeMatches.length > 1 ? `<span class="text-xs font-semibold ${countPillClass}">${activeMatches.length} wards</span>` : ''}
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${subCardsHtml}
          </div>
        </div>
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
          hcSpeaker: eff.hc,
          hcOverridden: eff.hcOverridden,
          origHC: eff.origHC
        });
      }
    });

    if (assignments.length === 0 && !state.showOffMonths) return;
    renderedCount++;
    totalSpeakers += assignments.length;

    const isOff = assignments.length === 0;
    const isHero = isCurrent && !isOff;
    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent, false, isOff);

    let assignmentsHtml = '';
    if (isOff) {
      assignmentsHtml = `
        <div class="pt-2 text-xs text-slate-400 dark:text-slate-500 italic">No organization members scheduled this month.</div>`;
    } else {
      const subCardNormal = isHero
        ? 'border-white/15 bg-white/10'
        : 'border-slate-200/80 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950/50';
      const subCardOverridden = isHero
        ? 'border-amber-300/40 bg-amber-400/15'
        : 'border-amber-300 bg-amber-50/50 dark:border-amber-400/35 dark:bg-amber-500/10';
      const roleClass = isHero ? 'text-[#f0c975] dark:text-sky-300' : 'text-indigo-600 dark:text-sky-300';
      const nameClass = isHero ? 'text-white' : 'text-slate-900 dark:text-white';
      const wardClass = isHero ? 'text-slate-200' : 'text-slate-700 dark:text-slate-200';
      const metaClass = isHero ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400';
      const hcNameClass = isHero ? 'text-white' : 'text-slate-800 dark:text-slate-200';
      const swapPillClass = isHero
        ? 'bg-amber-400/20 text-amber-100 border border-amber-300/35'
        : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200 dark:border dark:border-amber-400/30';

      assignmentsHtml = `
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3">
          ${assignments.map(a => `
            <div class="rounded-xl p-3.5 border ${a.isOverridden ? subCardOverridden : subCardNormal} space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold ${roleClass}">${escapeHTML(a.role)}</span>
                ${renderTimeText(getWardTime(a.wardInfo, period), { sizeClass: 'text-xs font-semibold', isHeroDark: isHero })}
              </div>
              ${a.isOverridden ? `
                <div class="font-bold text-sm ${nameClass} flex items-center gap-1.5">
                  ${renderEntityLink(a.name, 'companion', canNavigateToCompanionRole(a.role) ? a.role : '', `font-bold text-sm ${nameClass}`, isHero)}
                  <span class="text-[10px] font-bold ${swapPillClass} px-1.5 py-0.5 rounded">Swapped</span>
                </div>
                <div class="text-xs text-slate-400 dark:text-slate-500 line-through">${escapeHTML(a.origName)} (${escapeHTML(a.origRole)})</div>
              ` : `
                <div>${renderEntityLink(a.name, 'companion', canNavigateToCompanionRole(a.role) ? a.role : '', `font-bold text-sm ${nameClass}`, isHero)}</div>
              `}
              <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${metaClass}">
                ${renderEntityLink(a.wardInfo.name, 'ward', canNavigateToWard(a.wardInfo.name) ? a.wardInfo.name : '', `font-medium ${wardClass}`, isHero)}
                ${renderBuildingLink(a.wardInfo, isHero)}
              </div>
              <div class="text-xs ${metaClass} pt-1 flex flex-wrap items-center gap-1.5">
                <span>With</span>
                ${a.hcOverridden ? `<span class="text-[10px] font-bold ${swapPillClass} px-1.5 py-0.5 rounded">Sub</span>` : ''}
                ${a.hcSpeaker ? renderEntityLink(a.hcSpeaker, 'highCouncil', canNavigateToHighCouncil(a.hcSpeaker) ? a.hcSpeaker : '', `font-medium ${hcNameClass}`, isHero) : `<span class="${isHero ? 'text-slate-400' : 'text-slate-400 dark:text-slate-500'}">Unassigned</span>`}
                ${a.hcOverridden && a.origHC ? `<span class="text-[11px] text-slate-400 dark:text-slate-500 line-through">${escapeHTML(a.origHC)}</span>` : ''}
              </div>
            </div>
          `).join('')}
        </div>`;
    }

    card.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-base font-extrabold ${isHero ? 'text-white' : 'text-slate-900 dark:text-white'}">${escapeHTML(label)}</span>
        <div class="flex items-center gap-2">
          ${assignments.length > 0 ? `<span class="text-xs font-medium ${isHero ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-300/90'}">${assignments.length} speaking</span>` : ''}
          ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">PAST</span>' : ''}
        </div>
      </div>
      ${assignmentsHtml}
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

    const isHero = isCurrent;
    const primaryText = isHero ? 'text-white' : 'text-slate-900 dark:text-white';
    const eyebrowText = isHero ? 'text-[#f0c975]/90 dark:text-sky-300/80' : 'text-slate-400';
    const secondaryText = isHero ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400';
    const dotColor = isHero ? 'text-white/30' : 'text-slate-300 dark:text-slate-600';
    const updatedBadgeClass = isHero
      ? 'bg-amber-400/20 text-amber-100 border border-amber-300/35'
      : 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/30';

    const card = document.createElement('div');
    card.className = getMonthCardClass(isPast, isCurrent);

    card.innerHTML = `
      <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3.5">
        <div class="space-y-0.5 min-w-0">
          <div class="flex items-baseline flex-wrap gap-x-2 gap-y-1">
            <span class="text-base font-extrabold ${primaryText}">${escapeHTML(label)}</span>
            <span class="${dotColor} text-xs">·</span>
            ${renderTimeText(wardTime, { sizeClass: 'text-sm font-semibold', isHeroDark: isHero })}
            ${(eff.hcOverridden || eff.compOverridden) ? `<span class="px-2 py-0.5 rounded text-[10px] font-bold ${updatedBadgeClass}">Updated</span>` : ''}
            ${isPast ? '<span class="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-slate-100 text-slate-500 border border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">PAST</span>' : ''}
          </div>
          ${renderBuildingLink(wardInfo, isHero)}
        </div>

        <div class="grid grid-cols-2 items-start gap-4 text-left sm:flex sm:items-start sm:gap-8 sm:text-right shrink-0">
          <div class="sm:min-w-[125px]">
            <span class="text-[10px] font-bold uppercase tracking-wider ${eyebrowText} block">HIGH COUNCIL</span>
            ${eff.hc ? renderEntityLink(eff.hc, 'highCouncil', canNavigateToHighCouncil(eff.hc) ? eff.hc : '', `font-bold ${primaryText} text-sm sm:text-right`, isHero) : `<span class="font-bold ${isHero ? 'text-slate-400' : 'text-slate-400 dark:text-slate-300'} text-sm block">None</span>`}
            ${eff.hcOverridden ? `<span class="text-xs text-slate-400 dark:text-slate-500 line-through block">${escapeHTML(eff.origHC || 'None')}</span>` : ''}
          </div>
          <div class="sm:min-w-[140px]">
            <span class="text-[10px] font-bold uppercase tracking-wider ${eyebrowText} block">COMPANION</span>
            ${eff.compName ? renderEntityLink(eff.compName, 'companion', canNavigateToCompanionRole(eff.compRole) ? eff.compRole : '', `font-bold ${primaryText} text-sm sm:text-right`, isHero) : `<span class="font-bold ${isHero ? 'text-slate-400' : 'text-slate-400 dark:text-slate-300'} text-sm block">None</span>`}
            ${eff.compRole && eff.compRole !== eff.compName ? `<div class="text-xs ${secondaryText} font-medium">${escapeHTML(eff.compRole)}</div>` : ''}
            ${eff.compOverridden ? `<span class="text-xs text-slate-400 dark:text-slate-500 line-through block">${escapeHTML(eff.origCompName || 'None')}</span>` : ''}
          </div>
        </div>
      </div>

      ${renderThemeDrawer(period.key, { defaultOpen: isCurrent, isHeroDark: isHero })}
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
  const label = formatPeriodLabel(selectedKey);

  // Hero Theme Banner: Cathedral Navy & Gold in Light, Midnight Indigo in Dark
  const themeBanner = document.createElement('div');
  themeBanner.className = 'bg-gradient-to-br from-[#0b1430] via-[#13224a] to-[#1c2e61] dark:from-indigo-950 dark:via-slate-900 dark:to-indigo-900 text-white rounded-2xl p-6 shadow-xl shadow-[#0b1430]/20 dark:shadow-indigo-950/50 border border-[#c89b3c]/35 dark:border-indigo-400/25 space-y-4';
  themeBanner.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-2">
      <span class="text-xs font-extrabold tracking-wider uppercase text-[#f0c975] dark:text-sky-300">MONTHLY THEME & STUDY MATERIALS</span>
      ${isPast ? '<span class="px-2.5 py-0.5 rounded text-[10px] font-extrabold tracking-wider bg-white/10 text-amber-100 dark:text-sky-200 border border-white/20">PAST MONTH</span>' : ''}
    </div>
    <h2 class="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight leading-snug drop-shadow-sm">
      ${escapeHTML(themeData.theme || 'Theme to be announced')}
    </h2>
    <div class="pt-3 border-t border-white/15">
      <div class="text-[11px] font-bold uppercase tracking-wider text-[#f0c975]/90 dark:text-sky-300/90 mb-2">Conference Talks</div>
      ${renderTalkLinks(themeData.talks, true)}
    </div>
  `;
  container.appendChild(themeBanner);

  renderSummaryStrip(container, `${state.wards.length} unit${state.wards.length === 1 ? '' : 's'} scheduled for ${label}`, 'Tap any ward or speaker to view their full schedule');

  const unitsGrid = document.createElement('div');
  unitsGrid.className = 'space-y-3';

  const sortedWards = [...state.wards].sort((a, b) => {
    const ma = parseTimeToMinutes(getWardTime(a, selectedKey)) ?? Infinity;
    const mb = parseTimeToMinutes(getWardTime(b, selectedKey)) ?? Infinity;
    return ma - mb || a.name.localeCompare(b.name);
  });

  sortedWards.forEach(w => {
    const eff = getEffectiveAssignment(w.name, selectedKey);

    const item = document.createElement('div');
    item.className = 'bg-[#fffdf9] rounded-2xl p-4 sm:p-5 shadow-sm shadow-[#101d3e]/5 border border-[#e5dcc9] hover:border-[#c89b3c]/60 dark:bg-[#0e152b]/90 dark:shadow-lg dark:shadow-slate-950/50 dark:border-indigo-300/15 dark:hover:border-indigo-400/35 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3.5';
    item.innerHTML = `
      <div class="space-y-1 flex-1 min-w-0">
        <div class="flex items-baseline gap-2 flex-wrap">
          ${renderEntityLink(w.name, 'ward', canNavigateToWard(w.name) ? w.name : '', 'font-extrabold text-base text-slate-900 dark:text-white')}
          <span class="text-slate-300 dark:text-slate-600 text-xs">·</span>
          ${renderTimeText(getWardTime(w, selectedKey), { sizeClass: 'text-sm font-semibold' })}
          ${(eff.hcOverridden || eff.compOverridden) ? '<span class="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/30">Updated</span>' : ''}
        </div>
        ${renderBuildingLink(w)}
      </div>

      <div class="grid grid-cols-2 items-start gap-4 sm:flex sm:items-start sm:gap-6 sm:text-right pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-white/10">
        <div class="sm:min-w-[125px]">
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">HIGH COUNCIL</span>
          ${eff.hc ? renderEntityLink(eff.hc, 'highCouncil', canNavigateToHighCouncil(eff.hc) ? eff.hc : '', 'font-bold text-slate-900 dark:text-white text-sm') : '<span class="font-bold text-slate-400 dark:text-slate-300 text-sm block">Unassigned</span>'}
          ${eff.hcOverridden ? `<span class="text-xs text-slate-400 dark:text-slate-500 line-through block">${escapeHTML(eff.origHC || 'None')}</span>` : ''}
        </div>
        <div class="sm:min-w-[140px]">
          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">COMPANION</span>
          ${eff.compName ? renderEntityLink(eff.compName, 'companion', canNavigateToCompanionRole(eff.compRole) ? eff.compRole : '', 'font-bold text-slate-900 dark:text-white text-sm') : '<span class="font-bold text-slate-400 dark:text-slate-300 text-sm block">None</span>'}
          ${eff.compRole && eff.compRole !== eff.compName ? `<div class="text-xs text-slate-500 dark:text-slate-400 font-medium">${escapeHTML(eff.compRole)}</div>` : ''}
          ${eff.compOverridden ? `<span class="text-xs text-slate-400 dark:text-slate-500 line-through block">${escapeHTML(eff.origCompName || 'None')}</span>` : ''}
        </div>
      </div>
    `;
    unitsGrid.appendChild(item);
  });

  container.appendChild(unitsGrid);
}
