---
name: code-review
description: Review UIA Movie frontend code for bugs, security vulnerabilities, TanStack Query cache mistakes, convention violations, performance issues, and backend contract regressions. Use when reviewing a diff, pull request, feature or existing implementation, or when the user asks "is this OK to merge".
---

# Code Review — UIA Movie Frontend

## Objective

Find actionable defects. Prioritize security, correctness and data consistency over stylistic preferences.

## Workflow

1. Read `AGENTS.md`.
2. Inspect the Git diff and identify the intended change.
3. Read the complete changed components, hooks and services and their callers.
4. Trace the data flow: page → component → hook → service → `queryKeys.js` → normalizer, and the cache groups each write touches.
5. Check the backend contract: route, DTO shape, error shape, status codes, headers. Flag anything the diff assumes but cannot verify.
6. Check mobile (< 768 px), loading / error / empty states and `prefers-reduced-motion` when UI changed.

## Review priorities

### Critical — Security

- Access token or any credential written to `localStorage`, `sessionStorage`, a cookie, a URL, a log or a toast.
- A second token-refresh path, or a handler that logs the user out on a network error, `403` or 5xx.
- `dangerouslySetInnerHTML` or unescaped HTML from API, TMDB, review, banner or admin text.
- Links or images from data used without the internal-path / `http(s)` / `https` check (`javascript:`, `//host`, `data:`), or `target="_blank"` without `rel="noopener noreferrer"`.
- Premium, price, plan, eligibility, role or order result decided from client state or from the `status` query parameter.
- Weakened ad or playback gates: movie starting without a session, skipped or faked ad reports, client-sent duration.
- Secrets in `VITE_` variables or committed `.env`.
- Admin-only UI relied on as protection.

### High — Correctness and data consistency

- Wrong, missing or inconsistent query keys (not in `queryKeys.js`, filters not one object, debounced value missing from the key).
- Writes that do not refresh every key they make stale (admin, public, `me`, popup cache, `CATALOG_ROOTS`).
- Optimistic updates without per-item rollback, or `invalidateQueries` while other mutations of the same key are running.
- `queryFn` that swallows errors (`.catch(() => [])`) and caches an empty result.
- API data copied into `useState` or set from an effect; forms that reset on every background refetch.
- Personal data stored outside the `me` root (leaks after account switch).
- Time-zone mistakes (browser zone instead of Vietnam time, UTC not converted, missing `+07:00`).
- Race conditions: missing `AbortSignal`, stale responses overwriting newer ones, double submit on payment or upload.
- Backend contract regressions: changed route, DTO field, error shape or header that the code or the backend does not match.
- In-app navigation with `window.location.href`.

### Medium — Performance and maintainability

- Missing `enabled` flag for below-the-fold or dependent queries.
- Re-render storms: per-item subscriptions that should be a `select`, missing `React.memo` in dense lists, new object or function references in hot paths.
- Framer Motion on dense lists where CSS would do, ignoring `prefers-reduced-motion`.
- Unbounded lists without paging, oversized images, duplicated requests.
- Timers, observers, listeners or iframes not cleaned up.
- Duplicated logic instead of the shared normalizer, modal, pagination or token.
- Missing accessibility basics on dialogs (role, focus, Esc, scroll lock).

## Important UIA Movie flows

Pay special attention when a change affects:

- Axios interceptor, `tokenStore`, `sessionStore`, single-flight refresh and cross-tab sync.
- `queryClient` session ↔ cache reset and `PUBLIC_QUERY_ROOTS` / `CATALOG_ROOTS`.
- Premium page, checkout dialog, `/payment/result`, subscription status and cancel.
- Player: `usePlaySession`, `useAdManager`, `usePlayback`, heartbeats, `playSessionStore`.
- Banners and popups: `bannerTargeting`, `promotionFrequencyManager`, `promotionService`, `useBannerConversion`.
- Home collections: `HOME_LAYOUTS` registry, `normalizeHomeCard`, admin collections drawer.
- TMDB import store and tray.
- Admin tables: paging keys, mutation cache patching, `invalidateCatalog`.
- Favorites and search (optimistic toggle, abortable queries).

## Output format

For each finding, provide:

- Severity: Critical / High / Medium / Low.
- File and line number.
- The concrete problem.
- A realistic failure scenario.
- Recommended correction.

Separate confirmed bugs from potential risks.

Do not report stylistic preferences as bugs. Do not re-report a known gap from README Future Improvements unless the diff touches or worsens it.

If no issue is found, state what was reviewed and which of `npm run lint`, `npm run build` and tests were or were not executed.

Do not modify code unless the user explicitly asks for fixes.