#!/usr/bin/env node
/**
 * Live Google Sheet Integrity Check
 *
 * Fetches the live published Google Sheet CSVs through the real app parser
 * and verifies schedule invariants (no missing wards, no double-bookings,
 * no unknown roles, no override ward typos, no building/time collisions).
 *
 * Usage:
 *   node tests/verify-live-sheet.mjs
 */
import { state, validateScheduleData, getOrgDefinitions } from '../js/state.js';
import { syncGoogleSheetData } from '../js/sheets.js';

let finalBadge = null;

await syncGoogleSheetData({
  setStatusBadge: (variant, text) => {
    finalBadge = { variant, text };
  }
});

const failures = [];

if (state.lastSyncError) {
  failures.push('Sync failed (unable to reach Google Sheets)');
}
if (state.wards.length < 7) {
  failures.push(`Expected at least 7 wards, got ${state.wards.length}`);
}
if (state.highCouncil.length < 12) {
  failures.push(`Expected at least 12 High Councilors, got ${state.highCouncil.length}`);
}
if (Object.keys(state.companionRoles).length < 15) {
  failures.push(`Expected at least 15 companion speakers, got ${Object.keys(state.companionRoles).length}`);
}
if (state.periods.length < 12) {
  failures.push(`Expected at least 12 periods (rolling lookahead), got ${state.periods.length}`);
}

const warnings = validateScheduleData();
failures.push(...warnings);

console.log('=== Live Google Sheet Verification ===');
console.log(`Status badge:       ${finalBadge ? `${finalBadge.variant} (${finalBadge.text})` : 'none'}`);
console.log(`Wards:              ${state.wards.length}`);
console.log(`High Councilors:    ${state.highCouncil.length}`);
console.log(`Companion Speakers: ${Object.keys(state.companionRoles).length} across ${Object.keys(getOrgDefinitions()).length} organizations`);
console.log(`Active Periods:     ${state.periods.length} (${state.periods[0]?.key || 'n/a'} .. ${state.periods.at(-1)?.key || 'n/a'})`);
console.log(`Overrides:          ${state.overrides.length}`);

if (failures.length > 0) {
  console.error('\nFAILURES DETECTED:');
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  process.exit(1);
}

console.log('\nALL LIVE SHEET CHECKS PASSED');
