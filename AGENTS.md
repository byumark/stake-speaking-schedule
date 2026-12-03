# AGENTS.md

Static web app for **Sandy Utah West Stake** (`sandywest.org`) and its **Stake Speaking Schedule** (`/speaking/`), backed by a public Google Sheet.

## Tech Stack & Constraints
- **Zero build step, zero `package.json`, zero npm dependencies.** Do not add bundlers, frameworks, or `node_modules` unless explicitly requested.
- **Frontend:** Vanilla HTML (`index.html`), Tailwind CSS via CDN, minimal custom CSS (`styles.css`), native ES Modules (`<script type="module" src="js/app.js">`).
- **Tests:** Built-in Node test runner (`node:test` + `node:assert/strict`, tested on Node v24).
- **Privacy:** Both the repo and backing Google Sheet are public — **never store emails, phone numbers, or other PII** in code or sheet tabs.

## Project Layout
- `index.html` — Sandy Utah West Stake homepage (`/`) with resource links (pointing `Stake Speaking Schedule` to `speaking/`).
- `speaking/index.html` — Stake Speaking Schedule page shell (`/speaking/`), Tailwind CDN, mobile fixed bottom nav / desktop pill tabs, Guidelines modal (`#guidelinesModal`), toast, version footer (`#appVersionText`).
- `styles.css` — Shared Light (**Cathedral Navy & Gold**) and Dark (**Midnight Sanctuary**) styling, Inter & Newsreader fonts, `<details class="talks-drawer">` chevron toggle, `@media print` rules.
- `js/theme.js` — Synchronous Light/Dark theme controller (`sandyWestTheme_v1`, defaults to OS `prefers-color-scheme`, toggles `html.dark`, updates `#themeToggleBtn` and `<meta name="theme-color">`).
- `js/state.js` — App version (`APP_VERSION`, `APP_UPDATED`), constants (`MONTHS`, `ORG_DEFINITIONS`, `VALID_TABS`, `LOOKAHEAD_MONTHS`), shared `state`, multi-year period helpers (`YYYY-MM`), `getWardTime`, `getEffectiveAssignment`, `validateScheduleData`, `escapeHTML`, `localStorage` cache/state + URL sync.
- `js/sheets.js` — Parallel `Promise.allSettled` Google Sheet CSV sync (published CSV by `gid` with `gviz` fallback), CSV parser, tab parsers.
- `js/render.js` — Card renderers for all 5 views (`highCouncil`, `companion` individual, `companion` org `ORG_*`, `ward`, `month`), loading skeleton, empty/error states.
- `js/export.js` — Plain-text clipboard export (`copyScheduleToClipboard`) and Web Share API / share-link copy (`shareCurrentView`).
- `js/app.js` — `DOMContentLoaded` bootstrap, cache hydration, dropdown population, event wiring/delegation, Guidelines modal (with dynamic Mingo Branch time).
- `tests/*.test.mjs` — Offline syntax check + unit/integration/smoke tests (`.mjs` avoids needing `package.json`).
- `tests/snapshot.mjs` — Canonical schedule snapshot builder (`buildScheduleSnapshot`) and diff engine (`diffSnapshots`).
- `tests/schedule-snapshot.json` — Verified Git-tracked baseline snapshot of the live Google Sheet used for drift detection.
- `tests/verify-live-sheet.mjs` — Live Google Sheet integrity & drift validator (`--save-snapshot`, `--fail-on-drift`).
- `.github/workflows/verify-sheet.yml` — GitHub Actions CI: runs unit tests on push/PR, runs daily live-sheet integrity + snapshot drift checks (emailing on failure), and offers a manual `update_snapshot` workflow input.
- `.githooks/pre-commit`, `.githooks/pre-push` — Run `node --test tests/*.test.mjs`.

## Commands
```bash
# Run full test suite (includes `node --check` on all js/*.js)
node --test tests/*.test.mjs

# Validate the live published Google Sheet data end-to-end (and show any snapshot diff)
node tests/verify-live-sheet.mjs

# Fail if the live Google Sheet drifted from tests/schedule-snapshot.json
node tests/verify-live-sheet.mjs --fail-on-drift

# Update tests/schedule-snapshot.json after intentional Google Sheet edits
node tests/verify-live-sheet.mjs --save-snapshot

# Local preview (must use HTTP; ES modules fail over file://)
python3 -m http.server 8000

# Enable local git hooks (one-time per clone)
git config core.hooksPath .githooks
```

## Google Sheet Architecture
- **Web Source Spreadsheet ID:** `1qSdJqlsYkEYSQduHuq1apx4bG8ztS3l3yxXjRByT2MQ` (`"Stake Speaking Schedule - Web Source"`).
- **Tab contracts & GIDs** (configured in `js/sheets.js` `TAB_GIDS`):
  - `Schedule` (`1849874196`) & `Companion Schedule` (`2009813730`): Static 12-row (`January`–`December`) templates (`Month | <Ward names>`), stored by month name in `hcScheduleGrid` / `compScheduleGrid`. Also supports explicit `Year | Month` rows (`YYYY-MM` keys take precedence) and legacy horizontal layout.
  - `Themes` (`2`), `Talks` (`3`), `Overrides` (`1142738936`): Year-scoped (`Year | Month | ...`). Populated `Themes`/`Talks`/`Overrides` determine active `state.periods` (`YYYY-MM`). `Overrides` is fetched via `gviz` by tab name and supports an optional `Hide Swap Badge` boolean column (`hideSwap`) for silent schedule overrides without swap badges or internal notes.
  - `Wards` (`1`): Supports year-labeled time columns (`2026 Time`, `2027 Time`, ...) parsed into `ward.timesByYear`, falling back to `ward.time` or `'10:00 AM'`, with conditional formatting flagging same-building/same-time collisions.
  - `High Council` (`2002153882`), `Companion Speakers` (`2014075500`): Rosters. `Companion Speakers` (`Role | Name | Organization`) maps role keys -> display names and dynamically drives `state.orgDefinitions` & dropdown order (falling back to `ORG_DEFINITIONS` if `Organization` is absent).
- **Sheet conventions:**
  - `Talks` speaker names omit titles (e.g. `Dallin H. Oaks`, not `President Dallin H. Oaks`).
  - Never run destructive `gsheets` mutations (`delete-sheet`, `delete-rows`, `delete-cols`, `clear`, `delete`) without explicit user confirmation.

## Coding Conventions
- **Tests required:** Always add or update tests in `tests/*.test.mjs` for any new or changed functionality, and verify `node --test tests/*.test.mjs` passes before committing or pushing.
- **No inline JS handlers** in `index.html`. Bind listeners in `js/app.js` using IDs or delegated `data-*` attributes (`data-tab`, `data-nav-tab`, `data-nav-value`, `data-action`, `data-close-modal`).
- **Canonical periods:** Always pass/store `"YYYY-MM"` keys internally (`parsePeriod`, `formatPeriodLabel`, `isPeriodPast`, `isPeriodCurrent`). Always resolve ward times via `getWardTime(ward, period)` rather than `ward.time` directly so cross-year schedules show the right year's meeting time.
- **Override isolation:** Keep overrides keyed to `YYYY-MM` in `getEffectiveAssignment` so a swap in one year never bleeds into the same month of another year.
- **XSS safety:** Escape all dynamic sheet strings with `escapeHTML()` when building HTML in `js/render.js`.
- **Versioning & cache busting:** Update `APP_VERSION` and `APP_UPDATED` in `js/state.js` for user-facing changes (shown in the footer to verify GitHub Pages deployments). Bump `DATA_CACHE_KEY` (`stakeScheduleDataCache_v5`) whenever the cached data schema changes.

## Gotchas
- **Date-relative tests:** Write test fixtures relative to `new Date().getFullYear()` (as in `tests/state.test.mjs` and `tests/render-export.test.mjs`) so tests don't go stale when the calendar year changes.
- **Template keys & rolling lookahead:** `rebuildPeriods()` ignores non-`YYYY-MM` grid keys directly, and when a static 12-month template is loaded (`hasStaticScheduleTemplate()`), it automatically unions populated `Themes`/`Talks`/`Overrides` with a rolling `LOOKAHEAD_MONTHS` (`12`) horizon from the current month so speakers can see upcoming assignments even before themes/talks are finalized.
- **Published CSV delay:** Google's `/pub?output=csv` endpoint can lag sheet edits by a few minutes; `Overrides` uses `gviz` directly.
- **Sheet grid size:** Keep an eye on tab row limits when appending many years of rows (`Talks` is expanded to 1,000 rows).
- **`gsheets` CLI quirk:** Avoid `startIndex: 0` in `raw-batch` `insertDimension` (Go `omitempty` drops `0`).
