import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const jsDir = path.resolve(rootDir, 'js');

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

test('index.html and speaking/index.html maintain clean paths, no inline JS, and no mailto PII', () => {
  const homeHtml = readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const speakingHtml = readFileSync(path.join(rootDir, 'speaking/index.html'), 'utf8');

  assert.match(homeHtml, /href="speaking\/"/, 'Homepage should link to speaking/');
  assert.match(homeHtml, /<meta name="robots" content="noindex, nofollow"/i, 'Homepage should opt out of search indexing');
  assert.match(homeHtml, /src="js\/theme\.js/, 'Homepage should load js/theme.js');
  assert.match(homeHtml, /id="themeToggleBtn"/, 'Homepage should include theme toggle button');
  assert.doesNotMatch(homeHtml, /mailto:/i, 'Homepage must not expose personal emails');
  assert.doesNotMatch(homeHtml, /\son(click|change|submit)=/i, 'Homepage must not use inline JS handlers');

  assert.match(speakingHtml, /href="\.\.\/"/, 'Speaking page should link back to stake homepage');
  assert.match(speakingHtml, /<meta name="robots" content="noindex, nofollow"/i, 'Speaking page should opt out of search indexing');
  assert.match(speakingHtml, /href="\.\.\/styles\.css/, 'Speaking page should load ../styles.css');
  assert.match(speakingHtml, /src="\.\.\/js\/theme\.js/, 'Speaking page should load ../js/theme.js');
  assert.match(speakingHtml, /id="themeToggleBtn"/, 'Speaking page should include theme toggle button');
  assert.match(speakingHtml, /src="\.\.\/js\/app\.js/, 'Speaking page should load ../js/app.js');
  assert.doesNotMatch(speakingHtml, /\son(click|change|submit)=/i, 'Speaking page must not use inline JS handlers');
});
