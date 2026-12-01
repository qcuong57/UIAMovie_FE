# AGENTS.md — UIA Movie Frontend (React 19 + Vite)

Netflix-style movie/TV streaming SPA (Vercel). It calls the ASP.NET Core API (UIAMovie backend) in a **separate repo** over HTTPS. This file holds the rules; README.md is the long-form reference (hook tables, flows, cache policy, Future Improvements = known gaps).

## 1. Operating rules

1. Read before you write: open the files you will touch plus one similar sibling, and copy its pattern.
2. Small, targeted changes. No drive-by refactors, renames, reformatting or file moves.
3. Deliver complete, working code. No placeholders, `// TODO`, `...` or pseudo-code.
4. Do not guess. If a service method, query key, route, DTO field or backend endpoint is not visible, ask for the file or the backend contract.
5. The server is the source of truth. Never compute or trust prices, eligibility, Premium status, roles, ad completion or view counts on the client. Client checks are UX only.
6. Never weaken security (token handling, link/URL checks, payment confirmation, ad gating, role guards).
7. Never read, edit, commit or print secrets: `.env`, tokens, seeded admin credentials. Anything prefixed `VITE_` ships to the browser, so it is public by definition.
8. Be brief. End with: what changed and why, files touched, and what the owner must verify (backend dependency, env var, query key, README row).
9. If the change needs a backend change (route, DTO field, header, error shape, whitelist key, CORS header), say so explicitly.

## 2. Stack

React 19, Vite, React Router 7, TanStack Query 5 (+ `PersistQueryClientProvider` for AI recommendations only), Axios (`withCredentials`), Framer Motion 12, Tailwind 3.4 + inline design tokens, Lucide, hls.js, YouTube nocookie iframe. Plain JavaScript (`.js` / `.jsx`). No Redux, on purpose. Deployed on Vercel (SPA rewrite).

## 3. Architecture

```
src/
  components/  admin/ common/ home/ layout/ movie/ player/ search/ shared/ ui/
  config/      axios.js tokenStore.js sessionStore.js queryClient.js queryKeys.js
  context/     homeTokens.js adminTokens.js   (design tokens)
  hooks/       admin/ home/ media/ user/ player/ common/   (no barrel index.js)
  motion-configs/  transitions.js variants.js HomeReveal.jsx motionConfig.js
  pages/       admin/ user/
  router/      AppRouter.jsx
  services/    one file per backend area
  utils/ helper/   pure functions, normalizers
stores/        tmdbImportStore.js   (outside src/, known gap)
```

Data flow: **page → component → hook (TanStack Query) → service → `config/axios.js`**.

Layer rules:
- **Pages:** route-level composition only.
- **Components:** UI and local UI state. They never call a service inside `useEffect` and never copy API data into `useState`.
- **Hooks (`src/hooks/<domain>/`):** the only place that touches server state. Import with the full path (`hooks/home/useHomeQueries`).
- **Services:** Axios calls only, no React, no caching logic.
- **`config/queryKeys.js`:** the only place query keys are defined. Import it as `config/queryKeys`.
- **`utils/` and `helper/`:** pure, testable functions. Normalisation lives in `utils/normalize*.js`, dashboard maths in `helper/dashboardStats.js`. Components never define their own `normalizeMovie` or maths.
- A new endpoint = service function + key in `queryKeys.js` + hook in the right domain folder.

## 4. Commands

```bash
npm install
npm run dev        # http://localhost:5173, needs the API at VITE_API_URL (default http://localhost:5000/api)
npm run lint
npm run build
npm run preview
```

Done means: `npm run lint` and `npm run build` are clean, no new console errors, and the change was exercised in the browser against a running backend on mobile (< 768 px) and desktop. There is no test script yet; see `write-tests` before adding one.

## 5. Conventions

**Server state**
- Writes are mutations: `onMutate` (optimistic), per-item rollback in `onError`, `invalidateQueries` in `onSettled` only when no other mutation of the same key is running.
- `queryFn` must **throw** on failure. Never `.catch(() => [])`: it caches an empty list for the whole `staleTime`. `ignoreMissingEndpoint` is only for optional sources and swallows 404/501 only.
- Normalise in `select` (module-level function, stable reference) or in `queryFn`, never in a component.
- Anything below the fold or not needed for first paint takes an `enabled` flag (`useInView` or "after the Hero").
- Use `STALE` presets from `queryKeys.js`; do not invent stale times.
- Personal data lives under the `me` root so it resets on account change. Public roots (`home`, `genres`, `browse`, `search`) are kept. Every key a query uses must exist in `queryKeys.js` (a missing group crashes `PersistQueryClientProvider`).
- List filters are ONE object (page included) so prefetching the next page uses the exact key of the visible query. Debounce search with `useDebouncedValue` and put the debounced value in the key.
- Admin mutations patch the cache first, then call `invalidateCatalog` so `CATALOG_ROOTS` reload. Admin modals initialise their form only when the edited entity changes, never on a background refetch.

**Services and errors**
- The Axios interceptor returns the response **body**. Data endpoints return `res.data`, message-only endpoints return `res`, payment endpoints return the bare object. Copy the sibling service.
- Read errors only through `getApiErrorMessage` (`utils/apiError.js`). Never read `error.response.data.message` directly. It understands `{ message }`, `{ error }` (banners) and ProblemDetails.
- User-facing text is Vietnamese. Code, identifiers and comments are English.

**Time**
- The API sends UTC. Revenue/report/plan dates are Vietnam time (GMT+7): send plain `yyyy-MM-dd` for report ranges, convert `datetime-local` to UTC for plans, send banners with the `+07:00` offset (`toVnIso`). Never rely on the browser time zone.

**Navigation and UI**
- Navigate with `useNavigate()`, never `window.location.href` (a reload drops the Query cache and the in-memory token). The one exception is the payment gateway redirect.
- Reuse tokens (`homeTokens.js`, `adminTokens.js`), shared components (`ConfirmDeleteModal`, `AdminPagination`, `Toast`, `LoadingScreen`) and motion presets (`transitions.js`, `variants.js`, `HOME_EASE`, `MOTION`). No layout or component invents its own easing or colours.
- Respect `prefers-reduced-motion`. Dense lists use CSS-only hover/entrance effects and `React.memo`.
- Mobile-first with `useIsMobile` (< 768 px). Check both sizes.
- Components are PascalCase `.jsx`, hooks are `useXxx.js`, one layout per file under `home/sections/layouts/`.
- Keep modals accessible: `role="dialog"`, Esc closes, body scroll lock, focus returns to the trigger.

## 6. Security rules (non-negotiable)

**Auth and tokens**
- The access token lives only in memory (`config/tokenStore.js`). Never put a token in `localStorage`, `sessionStorage`, a cookie, a URL, a log or an error message.
- The refresh token is an HttpOnly cookie that JavaScript cannot read. Axios keeps `withCredentials: true`. Do not try to read, copy or forward it.
- `sessionStore.js` is the only reader/writer of the display profile (`currentUser`).
- Refresh is single-flight with a Web Lock across tabs. Do not add a second refresh path. Non-Axios clients (SignalR, `fetch`) use `getFreshAccessToken()`.
- Only a real `401` clears the session. Network errors, timeouts, 429, 5xx and a `403` (origin not whitelisted) must never log the user out.
- Public auth endpoints skip the bootstrap wait and the 401-refresh logic. Keep that list intact.
- After a password change the user is signed out everywhere and sent to `/welcome`.

**Rendering safety**
- Never use `dangerouslySetInnerHTML` with API, TMDB, review, banner or admin-entered text.
- Links that come from data (`linkUrl`, `clickThroughUrl`, banner `imageUrl`): accept only an internal `/path` or `http(s)`; images `https`. Reject `//host`, `\`, `javascript:` and `data:` even though the backend validates too. External links use `target="_blank" rel="noopener noreferrer"`.
- `accent` and other colours go into inline styles only after a `#RRGGBB` check. An unknown home `layout` falls back to `carousel`.

**Payments and Premium**
- `/payment/result` does not trust the `status` query parameter. It confirms the real result from the payment history by `orderCode`.
- Never show or unlock Premium from client state. Use `GET /payments/subscription-status`.
- Never hard-code or compute a price, plan, eligibility or saving that the server owns. Badges such as "Giảm X%" are display maths on server values only.
- The order is created only when the user presses "Thanh toán". Keep the button locked after a successful order so a double click cannot create two.
- SePay: post the hidden form with `formFields` in the original order.

**Playback and ads**
- The movie never starts without a play session. If the session cannot be opened the player shows the blocking screen with **Thử lại**. It never plays "just without ads".
- Never send a client-computed duration to the server. Never skip or fake `adStarted` / `adCompleted` reports, and keep them queued in order.
- Respect the status codes: `428 ADS_REQUIRED` (restart the session at most twice), `403 PLAY_SESSION_INVALID`, `409 TOO_EARLY` (retry every second up to the ad length + 5 s), `410` (stop the heartbeat).
- Keep sending `X-Play-Session` and `X-Guest-Id` where the services already do.

**Input and output**
- Client validation mirrors the backend (email max 254, password 8+ with upper/lower/digit/special and max 72 bytes, username 3–50 of letters/digits/`_`) for UX only. The server decides.
- Role-based routes and admin menus are UX. Never rely on them for protection.
- Tracking (banners, popups) must never throw into the UI or block a click.
- Uploads: check type and size before sending, show progress, support cancel.

## 7. Domain rules to preserve

**Home collections**
- `HomeSections` renders what `GET /home-sections` returns. A failed or empty response renders nothing. A section with no items is skipped.
- **New layout = two-sided change:** `layouts/XxxSection.jsx` (receives `{ section }`, uses `shared/`), one line in `HOME_LAYOUTS`, then the key in `HomeSectionConstants.Layouts` on the backend and in `LAYOUT_INFO` / `LayoutThumb` (plus `LAYOUT_LIMIT` / `LAYOUT_NOTE` / `ACCENT_LAYOUTS` if needed) in `AdminHomeSections.jsx`. Always tell the owner about the backend half.
- `normalizeHomeCard` must keep `trailerKey` and `trailerVideoUrl`, otherwise `billboard` and `trailer` fall back to stills.
- Loading is staged: only trending blocks the first paint, country rows load near the viewport.

**Premium page**
- Plans come from `GET /payments/plans`. Only the Free comparison card (`FREE_PLAN`) is static.
- `paymentMethod` is `redirect`, `form_post` or `none` (trial). Renewal while Premium is active is allowed. Cancelling ends access immediately, no refund (the copy says so).
- Keep the `pageshow` handler that recovers the page from the back/forward cache.

**Player and ads**
- One `<video>` element plays both ads and movie (`useAdManager` swaps `src`). `tryStartPreRoll()` must run synchronously inside the first Play gesture (iOS autoplay rule).
- Mid-roll offsets are rescaled by `realDuration / planDurationSeconds`. A missed mid-roll is never replayed in a burst.

**Banners and popups**
- Server filters audience, window and plan eligibility. The client then applies device, genres and A/B group (`utils/bannerTargeting.js`).
- Popup frequency lives in the pure `promotionFrequencyManager` (injectable storage and clock). Keep it pure.
- Every admin banner write refreshes the admin cache, `queryKeys.banners.publicAll` **and** the in-memory popup cache.
- Update semantics: `""` clears a text field, `null`/omitted keeps it, `clear*` flags reset the rest.

**TMDB import:** the queue is `tmdbImportStore` outside React so it survives closing the panel. Do not turn it into a `useMutation`. `TmdbImportTray` is mounted once in the admin layout.

**Favorites and search:** one favorite-ids query with keys `mv:<id>` / `tv:<id>`; the heart reads its own state via `useIsFavorite`; toggles are optimistic with per-item rollback. Search aborts the previous request on every keystroke (`AbortSignal`).

## 8. Environment

`VITE_API_URL` is the only variable (`http://localhost:5000/api` locally, `https://<api-domain>/api` on Vercel; a trailing `/` is normalised). The Vercel domain must be in the backend's `Cors:AllowedOrigins`, otherwise `/auth/refresh-token` answers `403`. The refresh cookie is scoped to `/api/auth`, so any proxy must forward `/api/*` unchanged. A new variable must start with `VITE_`, be added to `.env.example`, and be named in your answer.

## 9. Verification checklist (before saying "done")

1. `npm run lint` and `npm run build` clean.
2. Re-read the diff as a reviewer: stale closures, missing `enabled`, wrong or missing query key, optimistic update without rollback, effect that sets state from a query, missing cleanup, time-zone mistakes.
3. Security pass: no token in storage or logs, no unsafe link or HTML, no client-trusted price/role/status, no ad or payment gate weakened.
4. Cache pass: every write refreshes every key it makes stale (admin, public, `me`, popup cache).
5. Loading, error and empty states exist and one failing endpoint does not blank the page.
6. Checked at < 768 px and on desktop, plus `prefers-reduced-motion` if you added motion.
7. Added or updated tests if a test setup exists (priority list in the `write-tests` skill).
8. Update README if a convention, hook or file responsibility changed.
9. Report: files changed, new keys/env vars, backend dependency, anything you could not verify.

## 10. Git workflow

- Branch from `main`: `feat/`, `fix/`, `refactor/`, `perf/`, `docs/`, `chore/` + topic. Open a PR into `main` (Vercel builds from it, so it must stay deployable).
- Conventional Commits: `type(scope): short summary` (imperative, ≤ 72 chars, lowercase). Types: `feat`, `fix`, `refactor`, `perf`, `style`, `docs`, `test`, `build`, `ci`, `chore`, `revert`.
- Scopes: `query`, `search`, `browse`, `favorites`, `home`, `detail`, `navbar`, `mobile-nav`, `player`, `ads`, `premium`, `auth`, `admin`, `ui`, `router`, `deps`.
- One logical change per commit and the app builds after every commit. Foundation first: commit `queryKeys`, hooks and utils before the pages that use them. Never mix refactor, feature and formatting.
- Commit `package.json` together with `package-lock.json`. Never commit `.env`, `node_modules` or `dist`.
- Frontend and backend are separate repos: commit them separately.

## 11. Known gaps and backend contract

Known gaps live in README.md under **Future Improvements**. Do not fix them silently; mention one only if your change touches it. Examples worth knowing before you edit nearby code:
- `bannerService.trackEvents` references `api` but only `axiosInstance` is imported, so popup events throw a swallowed `ReferenceError` and never reach the server.
- `tmdbImportStore.js` sits in a root `stores/` folder and imports `../src/config/axios`.
- `upcoming` is missing from `LAYOUT_INFO` / `LayoutThumb` in the admin collections picker.
- Old `HomeSectionLayouts*.jsx` / `HomeContentCard.jsx` are unused leftovers.
- `bannerService` and `promotionService` both batch events; `sendBeacon` cannot send the `Authorization` header.
- No tests yet; the movie link is not time-limited (backend work).

The frontend depends on these backend behaviours. Changing any of them needs a matching change here, and vice versa:
- Error shape `{ message }` (banners use `{ error }`), camelCase keys, ProblemDetails tolerated.
- Refresh-cookie flow, `Origin` check, CORS headers `X-Play-Session` and `X-Guest-Id`.
- Home `layout` whitelist and auto-rule keys, `/admin/home-sections/meta`, banner placements and `/banners/placements`.
- Plan and eligibility payloads (`isEligible`, `ineligibleReason`, `paymentMethod`, `formFields`, `planId`/`planName` in subscription status).
- Play session status codes (`428`, `403`, `409`, `410`) and `grantRef`.
- TMDB import job contract (`202 { jobId }`, job status polling).