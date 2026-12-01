---
name: write-tests
description: Create or update automated tests for the UIA Movie frontend, covering pure utilities, stores, TanStack Query hooks and key components with Vitest. Use when the user asks for tests, a regression test for a bug, or coverage for promotionFrequencyManager, bannerTargeting, layoutUtils, normalizers, dashboardStats, tmdbImportStore, useAdManager or favorite toggles.
---

# Write Tests — UIA Movie Frontend

## Objective

Add meaningful regression tests for the requested behavior without changing production code unnecessarily.

## Workflow

### Step 1 — Inspect the test setup

1. Read `AGENTS.md`.
2. Check `package.json` and the Vite config for `vitest`, `@testing-library/react`, `jsdom` and a `test` script. Look for existing `*.test.js(x)` files and copy their naming, setup and fixtures.
3. If no test framework is installed, stop and tell the owner. The README names Vitest as the planned tool. Propose `vitest`, `jsdom` and `@testing-library/react` as devDependencies plus a `test` script, and install them only after approval. Commit them with `package-lock.json`.
4. Read the production code and its dependencies before writing anything.

Do not introduce a second test runner or an assertion library without a clear reason.

### Step 2 — Pick the target and test cases

Start with pure modules (cheapest, highest value), then stores, then hooks, then components:

1. **Pure:** `promotionFrequencyManager` (session flag, 30-minute gap, cooldowns, `maxShows`, corrupted state, blocked storage, two-tab `claimShow`), `matchesTargetPages` (prefix at a `/` boundary), `selectBanners` (device, genres, A/B persistence), `layoutUtils` (`clamp`, `withAlpha`, `keyOf`), `normalizeHomeSection`, `normalizeMovie` / `normalizeTvShow`, `dashboardStats` (`pctChange`, build functions), `unwrapList`, `getApiErrorMessage`, validators, `fmtVnd`.
2. **Stores:** `tmdbImportStore` (per-kind concurrency, resume after reload with `jobId`, `404` → `exists`, `409` → `exists`, 5 consecutive poll errors → `failed`, debounced cache refresh).
3. **Hooks** (with a `QueryClientProvider`): optimistic favorite toggle and rollback, session ↔ cache reset, admin mutation cache patching.
4. **Player:** `useAdManager` with a mocked `playSessionService` (reports in order, retry on `409 TOO_EARLY`, `onPreRollDone` only after the last pre-roll, no link request before it, restart on `428`).
5. **Components:** unknown-layout fallback in `HomeSections`, `DurationInput` round trip, form ↔ DTO round trip in the collections drawer.

For each target consider only what is relevant: normal behavior, invalid or corrupted input, null and empty values, boundaries, duplicate calls, timers and ordering, network failure, `401` / `403` / `409` / `410` / `428` responses, cache consistency, time-zone boundaries (23:59 / 00:00 Vietnam time).

### Step 3 — Write tests

- Keep each test focused on one behavior and give it a descriptive name.
- Arrange, Act and Assert clearly.
- Use fake timers and the injectable clock and storage the module already exposes. Never use real timeouts or `Date.now()` drift.
- Mock at the service boundary (`playSessionService`, `bannerService`, ...), not inside Axios, unless the Axios interceptor itself is under test.
- Create a fresh `QueryClient` per test with `retry: false` and a short `gcTime`. Reset module-level state (stores, module caches, `localStorage`, `sessionStorage`) between tests.
- Never call the real backend, a payment gateway or YouTube.
- Test observable behavior, not private implementation details or Framer Motion animations.
- Avoid large snapshots. Do not mock the function under test.
- Tests must not depend on execution order.

### Step 4 — Verify

1. Run the new tests, then the full suite (`npm test` or the project's script).
2. Run `npm run lint` and `npm run build` if config files or devDependencies changed.
3. Report failures honestly.
4. Do not change assertions merely to make incorrect production behavior pass. If a test exposes a real bug, report it and fix it only when asked (the known `bannerService.trackEvents` `ReferenceError` is one example).

## Completion report

Report:

- Behaviors covered.
- Test files created or modified, and any config or dependency added.
- Test command executed.
- Passed and failed test counts.
- Any behavior that still lacks coverage.