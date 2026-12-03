#!/usr/bin/env node
/**
 * Live Google Sheet Integrity & Snapshot Drift Check
 *
 * Fetches the live published Google Sheet CSVs through the real app parser,
 * verifies schedule invariants, and compares against tests/schedule-snapshot.json.
 *
 * Usage:
 *   node tests/verify-live-sheet.mjs                  # integrity check + print any snapshot diff
 *   node tests/verify-live-sheet.mjs --fail-on-drift  # also exit 1 if live sheet drifted from snapshot
 *   node tests/verify-live-sheet.mjs --save-snapshot  # save current verified live sheet as new baseline
 */
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { state, validateScheduleData, getOrgDefinitions } from '../js/state.js';
import { syncGoogleSheetData } from '../js/sheets.js';
import { buildScheduleSnapshot, diffSnapshots } from './snapshot.mjs';

const args = new Set(process.argv.slice(2));
const saveSnapshot = args.has('--save-snapshot');
const failOnDrift = args.has('--fail-on-drift');
const forceSave = args.has('--force');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const snapshotPath = path.join(__dirname, 'schedule-snapshot.json');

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

const currentSnapshot = buildScheduleSnapshot(state);
let diffs = [];
let hasBaseline = false;

if (existsSync(snapshotPath)) {
  hasBaseline = true;
  const baseline = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  diffs = diffSnapshots(baseline, currentSnapshot);
}

console.log('=== Live Google Sheet Verification ===');
console.log(`Status badge:       ${finalBadge ? `${finalBadge.variant} (${finalBadge.text})` : 'none'}`);
console.log(`Wards:              ${state.wards.length}`);
console.log(`High Councilors:    ${state.highCouncil.length}`);
console.log(`Companion Speakers: ${Object.keys(state.companionRoles).length} across ${Object.keys(getOrgDefinitions()).length} organizations`);
console.log(`Active Periods:     ${state.periods.length} (${state.periods[0]?.key || 'n/a'} .. ${state.periods.at(-1)?.key || 'n/a'})`);
console.log(`Overrides:          ${state.overrides.length}`);

const summaryLines = [
  '## Live Google Sheet Check',
  `- **Status:** ${finalBadge ? `${finalBadge.variant} (${finalBadge.text})` : 'none'}`,
  `- **Counts:** ${state.wards.length} wards · ${state.highCouncil.length} High Council · ${Object.keys(state.companionRoles).length} companion speakers · ${state.periods.length} periods · ${state.overrides.length} overrides`
];

if (failures.length > 0) {
  console.error('\nINTEGRITY FAILURES DETECTED:');
  summaryLines.push('', '### Integrity Failures');
  for (const msg of failures) {
    console.error(`  - ${msg}`);
    summaryLines.push(`- ${msg}`);
  }
}

if (saveSnapshot) {
  if (failures.length > 0 && !forceSave) {
    console.error('\nRefusing to save snapshot while integrity checks fail (pass --force to override).');
    writeStepSummary(summaryLines);
    process.exit(1);
  }
  writeFileSync(snapshotPath, `${JSON.stringify(currentSnapshot, null, 2)}\n`, 'utf8');
  console.log(`\nSaved verified baseline snapshot to ${snapshotPath} (${diffs.length} change(s) from prior snapshot).`);
  summaryLines.push('', `Updated baseline snapshot (${diffs.length} change(s) from prior snapshot).`);
  writeStepSummary(summaryLines);
  process.exit(0);
}

if (hasBaseline) {
  if (diffs.length === 0) {
    console.log('Snapshot diff:      0 changes (matches saved baseline)');
    summaryLines.push('- **Snapshot Drift:** None (matches saved baseline)');
  } else {
    console.log(`\nSNAPSHOT DRIFT DETECTED (${diffs.length} change${diffs.length === 1 ? '' : 's'}):`);
    summaryLines.push('', `### Snapshot Drift (${diffs.length} change${diffs.length === 1 ? '' : 's'})`);
    for (const d of diffs) {
      console.log(`  - ${d}`);
      summaryLines.push(`- ${d}`);
    }
    summaryLines.push(
      '',
      '> If these Google Sheet changes were intentional, refresh the baseline via **Actions → Verify Schedule & Live Sheet → Run workflow → check `update_snapshot`** (or run `node tests/verify-live-sheet.mjs --save-snapshot` locally).'
    );
  }
} else {
  console.log('Snapshot diff:      No baseline yet (run with --save-snapshot to create one)');
}

writeStepSummary(summaryLines);

if (failures.length > 0) {
  process.exit(1);
}
if (failOnDrift && hasBaseline && diffs.length > 0) {
  console.error('\nExiting with failure because --fail-on-drift is enabled.');
  process.exit(1);
}

console.log('\nALL LIVE SHEET CHECKS PASSED');

function writeStepSummary(lines) {
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    appendFileSync(summaryFile, `${lines.join('\n')}\n`, 'utf8');
  }
}
