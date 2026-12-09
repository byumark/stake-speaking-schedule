import test from 'node:test';
import assert from 'node:assert/strict';

import { state } from '../js/state.js';
import { buildScheduleSnapshot, diffSnapshots } from './snapshot.mjs';

test('buildScheduleSnapshot creates deterministic output and diffSnapshots detects every drift type', () => {
  state.orgDefinitions = {
    ORG_RS: { name: 'Relief Society', roles: ['RS Pres'] }
  };

  const baseState = {
    wards: [
      { name: 'Sandy 2nd', building: 'East Building', address: '586 E 8400 S', timesByYear: { 2026: '9:00 AM' } }
    ],
    highCouncil: [{ name: 'Brother Beta' }, { name: 'Brother Alpha' }],
    companionRoles: { 'RS Pres': 'Jane Doe' },
    hcScheduleGrid: { 'Sandy 2nd': { February: 'Brother Beta', January: 'Brother Alpha' } },
    compScheduleGrid: { 'Sandy 2nd': { January: 'RS Pres' } },
    themes: {
      '2027-01': {
        theme: 'Faith in Christ',
        talks: [{ speaker: 'Dallin H. Oaks', title: 'Talk 1', url: 'https://example.com/1' }]
      }
    },
    overrides: [
      { periodKey: '2026-12', ward: 'Sandy 2nd', roleType: 'Companion', replacement: 'RS Pres', note: 'Original', hideSwap: true }
    ]
  };

  const snap1 = buildScheduleSnapshot(baseState);
  const snap2 = buildScheduleSnapshot(structuredClone(baseState));
  assert.deepEqual(diffSnapshots(snap1, snap2), []);
  // Months sorted canonically (January before February)
  assert.deepEqual(Object.keys(snap1.hcScheduleGrid['Sandy 2nd']), ['January', 'February']);

  // Routine override changes do NOT trigger snapshot drift (validated by validateScheduleData instead)
  const withExtraOverride = structuredClone(baseState);
  withExtraOverride.overrides.push({
    periodKey: '2027-01',
    ward: 'Sandy 2nd',
    roleType: 'Companion',
    replacement: 'YW Pres',
    note: 'Out of town',
    hideSwap: false
  });
  assert.deepEqual(diffSnapshots(snap1, buildScheduleSnapshot(withExtraOverride)), []);

  // Mutate snapshot to verify drift detection across every structural section
  const mutated = structuredClone(snap1);
  mutated.wards[0].timesByYear['2027'] = '10:30 AM';
  mutated.highCouncil.push('Brother Gamma');
  mutated.companionSpeakers[0].name = 'Janet Doe';
  mutated.hcScheduleGrid['Sandy 2nd'].January = 'Brother Gamma';
  mutated.compScheduleGrid['Sandy 2nd'].January = 'YW Pres';
  mutated.themes['2027-01'].theme = 'Updated Theme';

  const diffs = diffSnapshots(snap1, mutated);
  assert.ok(diffs.some(d => d.includes('Ward "Sandy 2nd" 2027 Time')));
  assert.ok(diffs.some(d => d.includes('High Council added: "Brother Gamma"')));
  assert.ok(diffs.some(d => d.includes('Companion "RS Pres" name')));
  assert.ok(diffs.some(d => d.includes('HC Schedule · January · Sandy 2nd')));
  assert.ok(diffs.some(d => d.includes('Companion Schedule · January · Sandy 2nd')));
  assert.ok(diffs.some(d => d.includes('Theme 2027-01')));
});
