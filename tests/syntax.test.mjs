import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.resolve(__dirname, '../js');

test('all js/*.js modules pass Node syntax check', () => {
  const files = readdirSync(jsDir).filter(f => f.endsWith('.js')).sort();
  assert.ok(files.length > 0, 'Expected at least one JS module in js/');

  for (const file of files) {
    const fullPath = path.join(jsDir, file);
    assert.doesNotThrow(
      () => execFileSync(process.execPath, ['--check', fullPath], { stdio: 'pipe' }),
      `Syntax error in js/${file}`
    );
  }
});
