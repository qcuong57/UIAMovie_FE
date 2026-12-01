---
name: create-feature
description: Build or extend a UIA Movie frontend feature that talks to the backend API, following the existing service, query key, TanStack Query hook, component and route conventions. Use when adding a page or admin panel, wiring a new or changed endpoint, adding a hook, mutation or cache invalidation, or adding a home collection layout, even if the user does not mention hooks or query keys.
---

# Create Feature — UIA Movie Frontend

## Objective

Implement features with the existing architecture and conventions. Do not introduce a new state library, a second fetching pattern or duplicate abstractions.

## Workflow

### Step 1 — Understand the existing code

Before editing:

1. Read the root `AGENTS.md`.
2. Find the closest existing feature and trace it completely: page, components, hook, service, `queryKeys.js` entry, normalizer and router entry.
3. Read the backend contract for the endpoint: route, auth, request and response shape, error shape, status codes. If it is not visible, ask for the backend controller or DTO. Do not guess field names.
4. Check which helpers already exist (`useDebouncedValue`, `useInView`, `ConfirmDeleteModal`, `AdminPagination`, `unwrapList`, `getApiErrorMessage`, design tokens, motion presets).

Do not assume a hook, key or component exists without opening it.

### Step 2 — Plan the implementation

Describe:

- Files to create or modify.
- Who owns each piece of data: server state (TanStack Query), session (`tokenStore` / `sessionStore`), or local UI state.
- The query key shape and which cache groups a write makes stale (admin, public, `me`, popup cache, `CATALOG_ROOTS`).
- Loading, error and empty states, and the mobile layout.
- Backend dependency, new env var, new route.
- Tests worth adding.

For a large or security-sensitive change (auth, tokens, payments, player and ads, banners tracking, role guards), wait for user approval before editing.

### Step 3 — Implement by layer

- **Service** (`src/services/`): Axios call only. Copy the return convention of the sibling service (`res.data`, `res`, or the bare object for payments). No React, no caching.
- **Key** (`config/queryKeys.js`): add the group here and nowhere else. Filters are one object with the page included.
- **Hook** (`src/hooks/<domain>/`): queries use a `STALE` preset, a `select` or `queryFn` normalizer, `enabled` for anything below the fold, and `queryFn` that throws. Mutations are optimistic where the UI expects it, roll back per item, and invalidate in `onSettled`.
- **Normalizer** (`utils/normalize*.js`): reuse `normalizeMovie` / `normalizeTvShow` / `normalizeHomeCard`. Do not write a local one.
- **Component / page**: UI and local state only. No service call in `useEffect`, no API data copied into `useState`. Use shared components and tokens. Add a skeleton, an error state with retry, and an empty state.
- **Router** (`router/AppRouter.jsx`): add the route with the right guard (protected, guest, admin). The guard is UX only.
- **Motion and style**: reuse `transitions.js`, `variants.js`, `HOME_EASE`, `MOTION`; respect `prefers-reduced-motion`.
- **Admin screens**: server paging with `keepPreviousData` and next-page prefetch, mutations that patch cached pages then call `invalidateCatalog`, forms that initialise only when the edited entity changes.
- **New home layout**: follow the three-step recipe in `AGENTS.md` and tell the owner what the backend must add (`HomeSectionConstants.Layouts`, `LayoutLimits`).

Do not call `window.location.href` for in-app navigation. Do not create a Redux slice or a context for API data. Do not add a barrel `index.js`.

### Step 4 — Security and correctness

Verify:

- No token in storage, URL or logs. No second refresh path.
- Links and images from data pass the internal-path / `http(s)` / `https` checks. No `dangerouslySetInnerHTML`.
- No client-trusted price, plan, eligibility, role, Premium status, ad completion or duration.
- Payment and playback flows keep their gates (`status` param untrusted, play session required, `428` / `409` / `410` handled).
- Time zones: Vietnam time for reports, plans and banners; UTC from the API.
- Every write refreshes every key it makes stale.
- Cleanup: aborted requests, timers, observers and event listeners are released.
- Backend contract compatibility, including the error shape.

### Step 5 — Verify

1. Run `npm run lint` and `npm run build`.
2. Run the app against the backend and exercise the feature at < 768 px and on desktop. Watch the network tab for duplicate or missing requests.
3. Inspect the final diff.
4. If tests exist, add or update them (see `write-tests`).

Do not claim success if a command was not executed or failed.

## Completion report

Report:

1. Feature and behavior implemented.
2. Files changed.
3. Architecture decisions (key shape, cache ownership, optimistic or not).
4. Security and validation notes.
5. Lint/build/manual checks and actual results.
6. Backend dependency, new env var or README update needed.
7. Remaining risks or work.