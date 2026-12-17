# Wagey Web Admin — agent notes

Quasar 2 / Vue 3 JavaScript (no TypeScript) SPA admin dashboard for the Wagey
payroll/HR product. Talks to a Django REST backend (`staging.wageyapp.com` by
default). Built with `@quasar/app-webpack` (**Webpack, not Vite**, 4.4.5).

`CLAUDE.md` is long-form historical context and is stale in places; the
`.agents/skills/wagey-*` skills are the per-domain working rules. This file is
the repo-wide bootstrap.

## Commands

```bash
npm install            # postinstall runs `quasar prepare`
npm run dev            # quasar dev — hot reload + API proxy (normal entry point)
npm run lint           # eslint over ./src*/**/*.{js,cjs,mjs,vue}
npx eslint <file>      # lint a single file
npm run build          # quasar build -> dist/spa
npm run serve:prod     # build then serve dist/spa via server.js (PORT, default 8000)
npm run start          # webpack serve — NOT production serving (README is stale)
npm test               # no-op; there is no test suite
docker compose -f docker-compose.prod.yml up --build -d   # serves on 8000
```

- **Lint is a build gate.** `quasar.config.js` sets `eslint: { warnings: true,
  errors: true }`, so `eslint-webpack-plugin` runs inside both `npm run dev` and
  `npm run build`; a lint error fails the build and shows in the dev overlay.
  `npm run lint` gets the same result faster.
- **Prettier is repo-wide dirty.** `npm run format` rewrites ~200 pre-existing
  unformatted files including `package-lock.json` — do not run it for a focused
  change. Format only what you touched: `npx prettier --write <file>`.
  Repo style: `semi: false`, `singleQuote: true`, `printWidth: 100`.
- ESLint 9 flat config is `eslint.config.js`. The legacy root `.eslintrc.js` is
  ignored — editing it changes nothing.
- No test framework exists. Verify with `npm run lint` and a dev-server check
  if UI. Conventional commits: `feat(scope):`, `fix(scope):`,
  `refactor(scope):`, `docs(plan):`. No CI, husky, lint-staged or PR template.

## Build-time env (the #1 gotcha)

- **`.env` IS loaded**, despite what `.env` / `.env.example` / `CLAUDE.md` say.
  The installed `@quasar/app-webpack` reads `.env`, `.env.local`,
  `.env.[dev|prod]` and friends and injects them as `process.env.*`. That
  collides with the custom `webpack.DefinePlugin` in `quasar.config.js` for
  `API_BASE_URL` / `VITE_WS_URL`, and the **file value wins** in the bundle.
  Edit `.env` locally; on a build machine with no `.env` (git-ignored), real env
  vars feed the `quasar.config.js` fallback.
- The **dev proxy target is computed in `quasar.config.js` before Quasar parses
  `.env`**, so a `.env` `API_BASE_URL` does not move the proxy — export it on
  the shell instead.
- In **dev** `baseURL` is `''` and every request goes through the proxy; the
  absolute base is production-only. A production build defaults to staging and
  only logs that the env var was unset — it does not fail.
- Only three places read those defines: `baseURL` in `boot/axios.js`, the
  **deprecated** `BASE` re-export in `composables/utils/http.js` (import `api`
  instead), and `composables/useWebSocket.js`.
- Production strips `console.log/debug/trace` but keeps `console.warn/error` —
  the app ships no error reporting, so those are the only diagnostic trail.

## Architecture essentials

- Hash-mode router (`vueRouterMode: 'hash'`). `@/*` -> `src/*` (webpack alias +
  `jsconfig.json`); bare `boot/`, `pages/`, `layouts/`, `components/`,
  `stores/` also resolve. Both `src/...` and bare specifiers appear — follow
  whatever the surrounding file already uses.
- **Auth store lives in `src/boot/auth.js`, not `src/stores/`.** Import as
  `import { useAuthStore } from 'src/boot/auth'`. Its `state()` runs during boot
  before mount and **must not throw** — a throw there stops the app from booting
  with no UI left to log out.
- Boot order is load-bearing (`quasar.config.js`): **theme -> pinia -> auth ->
  axios -> toast -> errorHandler -> suppressExtensionErrors -> dialogA11y**.
  Theme first so the saved light/dark choice is on `<body>` for the first frame;
  pinia before auth; auth before axios's interceptors; toast before
  errorHandler, which raises a toast of its own.
- `quasar.config.js` `extras` includes `material-icons-outlined`, which backs the
  `o_*` icon prefix. Dropping it blanks every outlined icon with no build error
  — the nav rail goes blank first.
- Adding a route to `src/router/routes.js` does **not** add a sidebar entry. The
  `navGroups` array in `src/layouts/MainLayout.vue` is hand-maintained.
- Every route page component is lazy `() => import(...)` except
  `AdminSettingsPage`, which is static and lands in the initial bundle; both
  layouts (`AuthLayout`, `MainLayout`) are eager too.
- The live SPA template is the **root `index.html`**, not
  `src/index.template.html` — `@quasar/app-webpack` v4 resolves
  `appDir/index.html`, and only the root file carries the SPA alias redirect
  script. Editing `src/index.template.html` is a silent no-op.
- `pages/Disbursement/*` is reached at `/app/payroll`, but its components live
  under `components/pages/Payroll/`, and the cash-advance flow under
  `components/pages/CashAdvance/`. `DeductionsPage.vue` renders a page titled
  **Contributions**. Search all three names.
- **Deep links are consumed once.** Attendance and the payroll list apply
  `?employee=` / `?cutoff_id=` before their first fetch and then
  `router.replace({ query: {} })`; leaving the query re-applies a filter the
  reader cleared. Payroll step pages do the opposite and **carry** the query
  (`?pgi_status=&group=&cutoff=`) through every step link.
- **Dead modules remain on disk.** Grep for importers (`git grep -l Name src`)
  before treating a name as current. Known dead: nine
  `components/pages/Dashboard/*.vue` (`AnnouncementsPanel`,
  `NeedsYourAttentionPanel`, `NotificationsPanel`, `PayrollReadinessPanel`,
  `PayrollStatusPanel`, `PendingSwapsPanel`, `RecentActivityPanel`,
  `SiteStatusPanel`, `QuickActionsBar`), `composables/disbursement/stubData.js`,
  `composables/payroll/` (the whole directory is the single dead
  `usePayoutData.js`), `composables/page/useSwapRequests.js` (live path:
  `composables/utils/swapRequests.js`), `constants/payoutSteps.js` (live stepper
  source: `constants/pgiStatus.js`), `composables/admin/index.js` (barrel, no
  importers), `pages/IndexPage.vue`,
  `components/pages/Login/LoginStage.vue` (live login: `LoginPage.vue` +
  `LoginMarkField.vue`), and `src/index.template.html`. `src/services/` no
  longer exists — don't recreate it without reason.

## Networking / auth

- Always `import { api } from 'boot/axios'`. The request interceptor attaches the
  bearer token and the Django `X-CSRFToken` header, and **refuses to send** when
  the store holds no token (rejects locally with `code: 'ERR_NO_SESSION'`)
  unless the path is in `PUBLIC_PATHS` or the caller passed its own
  `Authorization`. Never read the token from `localStorage`/`sessionStorage` —
  use `useAuthStore().token`. The only hand-built `Authorization` headers left
  are the three login-flow lookups in `composables/page/useAuth.js` (before the
  store holds one); don't "fix" them.
- 401 is recoverable: the interceptor refreshes once (shared across a parallel
  wave, so concurrent 401s can't spend a rotating refresh token twice) and
  replays; only a failed refresh ends the session, and that teardown **must do a
  real page reload** — a `location.href` to `/#/login` from `/#/app/...` is a
  same-document hash navigation that never reloads. Anything ending a session
  must clear the **store**, not just storage.
- Scope every request by the active company via `useCompany().companyId` (a
  **computed**, not a snapshot). Re-resolve per request; verify the response's
  company matches before publishing. The standalone `resolvedCompanyId()` is the
  localStorage fallback — don't hand-roll another one.
- Errors: `extractErrorMessage(error, fallback)` from
  `composables/utils/http.js` — no hand-rolled `data.detail || ...` chains.
  Where a status is genuinely an answer, pass `expectedStatuses: [404]` in the
  request config to keep the error log quiet (read by the response interceptor
  in `boot/axios.js`, not `http.js`; the promise still rejects).
- Paths are leading-slash absolutes (`/organization/...`) everywhere except three
  call sites in `composables/useNotifications.js`, which resolve by accident.
  Write the slash.
- **Dev proxy: three entries, split is deliberate.** (1) General array holds
  every plain HTTP top-level prefix — `/api`, `/user`, `/organization`,
  `/communication`, `/attendance`, `/cash_advance`, `/contracts`, `/access`,
  `/admin`, `/audit`, `/allowance`, `/compensable_time`. Add a **new top-level
  prefix to that array**; do not add a fourth proxy object — one-per-prefix put
  twelve `close` listeners on one emitter, past Node's default of ten, so
  `npm run dev` opened with a spurious `MaxListenersExceededWarning`.
  (2) `/payroll/*` is a **narrow enumerated allowlist** separate so refreshing
  the bare `/app/payroll` SPA route isn't forwarded to Django — a new
  `/payroll/<subpath>` endpoint **must be added to that list explicitly** or it
  404s in dev and works in prod. (3) `/ws/notifications` is separate only for
  `ws: true`.
- Two paths are in neither list, so they fail **in dev only**:
  `/payroll/employee/payslips/*` and `/employee/payslips/` (both are exported
  with no caller and shadowed by the `/payroll/admin/employee-payslips/`
  versions pages actually use — which is why nothing noticed).

## Data-fetching conventions

- Pinia is only for small persisted global state (`stores/company.js`,
  `boot/auth.js`). Feature data lives in `composables/page/*.js`, exposing refs +
  async fns directly, often with a `companyId`-keyed module cache + TTL +
  `invalidateCache()` (see `useEmployees.js`). Key every module-level cache by
  company — a bare string key served the previous workspace's data after a
  switch.
- Guard stale responses: take a token from `createRequestToken()` and check
  `isCurrent(token)` before committing — one guard per published ref, in every
  fetcher that writes into shared state. `usePayroll.js` uses a per-key
  `AbortController` instead; prefer that when cancelling is worth it, the token
  when the response is cheap or shared through a cache (cancelling a shared
  request strands a second caller).
- Bulk writes decide one record at a time: use `Promise.allSettled` (or per-item
  try/catch), count outcomes, **always refetch**, and emit one message per
  outcome the endpoint can return. Never one `try/catch` around a loop, never
  bare `Promise.all` for writes (fine for parallel reads). Reference:
  `Disbursement/ReviewPage.vue`, `RequestPage.vue`'s `bulkDecideOvertime`.
- Feature derivations live in `composables/utils/*.js` so table, card list and
  tiles cannot disagree. Extend the module, don't compute in the component.
  `utils/` splits into generic formatters (`format`, `locale`, `timezone`,
  `calendarDate`, `statusColors`) versus per-feature derivation modules — don't
  blur the two.
- `composables/disbursement/` is the live step subtree (`useDisbursementApi`,
  `useCashAdvanceApi`, `useCarriedRunQuery`, `usePayoutGroupIdentity`,
  `useCutoffApprovalQueue`, `useEmployeeContributions`, `useEmployeeAdjustments`);
  only `stubData.js` there is dead. `composables/payroll/` is dead (see above).

## UI and display invariants

- **Toasts: no `$q.notify` call sites.** Use
  `import { useToast } from 'src/composables/useToast'` and
  `toast.success/.error/.warning/.info/.loading(...)`. `src/boot/toast.js` keeps
  `$q.notify` as a shim only; don't add new call sites.
- Calendar dates: use `composables/utils/calendarDate.js` (`todayIso()`,
  `toIso`, `fromIso`, `shiftIso`, `longLabel`) — not
  `toISOString().slice(0,10)` and not `new Date('2026-09-02')` parsing. Call
  `todayIso()` per use; caching it in a `ref` leaves an overnight tab reporting
  yesterday. A true **instant** (ISO with zone offset) goes through
  `formatDateTime()` in `utils/format.js`. Don't hand-derive either shape from
  the other.
- Wall-clock shift times are **not instants**: read/write them with
  `formatClockTime` / `parseClockTime` in `utils/timezone.js`, never
  `formatInTimezone`. `time_format` is a display setting; `AttendanceTimeField`
  stores `HH:mm` under both the 12h and 24h branches.
- Decimal hours: `decimalHoursLabel` in `utils/format.js` is the only rounding
  point. Sum in the base unit and round once at the end; `null` is not `0`.
- Money is ₱, not ₦. `composables/utils/format.js` is the app formatter;
  `formatCurrencyPrecise` is for figures with more than whole centavos.
  `null` never prints `₱0.00`.
- localStorage: use `composables/utils/storage.js`
  (`readStoredJson`/`readStoredObject`/`writeStored`) so the literal string
  `"undefined"` cannot throw.
- Design system is `src/css/dashboard.scss` (global via `app.scss`'s last-line
  `@import './dashboard'`) — it, not `app.scss`, is the live design system:
  `--dash-*` tokens, `dash-modal` dialog chrome, `dash-qtable` tables,
  `PageShell.vue`. Reach for tokens, not legacy SCSS `$primary`/`$gray-*` (no
  component uses them). Dialog fields are `__field` + `__field-label` above the
  control, never a Quasar floating label. Do **not** build dialogs as HTML
  strings (`$q.dialog({ html: true })`) — use a component.
- **Light + dark: one token block per mode.** `composables/useTheme.js` owns
  state and `boot/theme.js` applies the saved choice before mount. The header
  toggle persists `light`/`dark`/`auto` in `wagey_theme`; **an absent key means
  "follow the OS"** — a third state, not "light". **Never hardcode a light hex
  in a component** — the flip cannot reach it. Charts go through
  `composables/utils/chartTokens.js` and `$q.dark.isActive`. The login screen is
  **not** `--dash-*`; it has its own `--lg-*` block in `pages/LoginPage.vue`.
- **Confirms wear shared chrome.** Markup lives once in
  `components/common/ConfirmCard.vue`, rendered by
  `components/common/ConfirmDialog.vue` (`v-model` + `@confirm`, `loading`
  owned by the caller). Irreversible actions put the write behind `@confirm`
  (e.g. `confirmDecision`, `commitStatusChange`, `commitDayOff`,
  `commitBulkTerminate`) so `:loading` covers it and blocks a second click.
  Wording comes from a plain confirm object (`Request/decisionConfirm.js`,
  `AccessCards/statusConfirm.js`, `Schedule/dayOffConfirm.js`,
  `Payroll/fundingConfirm.js`, `Payroll/disburseConfirm.js`,
  `Payroll/issueDecisionConfirm.js`, `AdminSettings/*Confirm.js`, or builders in
  `composables/utils/confirmWording.js`). The one input-collecting exception is
  `Payroll/PayslipRejectDialog.vue` (required admin reason).
- **`dash-page-body` marks a list region; it has no rule of its own.** Do **not**
  give it a `min-height`. Empty-state rules split: `.dash-empty` for most,
  `.grid-empty` for Request tabs, `.modern-table-container > .dash-empty` for
  Admin Settings panels.
- Employee photos: build the index **once** with `buildEmployeeNameIndex()` and
  pass it down as an `employeeIndex` prop; read with `avatarFor()` /
  `employeeByName()` from `composables/utils/employee.js`. A name shared by two
  employees maps to `null` on purpose — fall back to `getInitials()`. Names, not
  ids, are the join key on several endpoints (`employee` on a card is a display
  string; an unassigned card sends the literal `"Not yet assigned"`).

## Domain contracts worth knowing

Before changing a feature area, load the matching project skill:
`wagey-api-auth`, `wagey-quasar-vue`, `wagey-time-and-money`,
`wagey-payroll-domain`, `wagey-admin-settings`, `wagey-review-checklist`, or
`wagey-verification`. These are the durable, cross-cutting exceptions:

- **Rotating schedules are a preview-then-submit flow.** Preview
  `GET /organization/assignments/assign-rotating/eligible-employees/`, then
  `POST /organization/assignments/assign-rotating/` with the same
  `weekdays`/`force`. The POST can answer **200 with per-item
  `status: 'error'`**, so read `results[]` / `skipped[]` via
  `rotatingSubmitOutcome()` in `utils/schedule.js`; never infer success from
  HTTP status. The 24h template list is
  `GET /organization/shift-type-templates-24h-list/`, separate from the plain
  `shift-type-templates-list/`.
- **Half-day leave** is `total_days: 1` with `total_day_value: "0.50"`; render
  the **value** via `leaveRequestDurationLabel`, not the count.
- **Overtime rows with no category are filed as CTO.** `RequestPage.vue` writes
  `category: row.category || ctoCategoryId.value || 0` — `||`, not `??`, because
  the backend's "no category" sentinel is literally `0`. Reading
  `/payroll/overtime-categories/` needs
  `res.data?.data ?? res.data?.results ?? res.data` and an
  `is_active !== false` test.
- **Contribution and adjustment are separate implementations behind one dialog
  shell.** `EmployeeContributionsDialog.vue` is chrome only; the work lives in
  `EmployeeContributionsPanel.vue` and `EmployeeAdjustmentsPanel.vue`. A run
  whose cutoff has **no tax month** is normal; **no endpoint writes a tax
  month**.
- **Manual payroll adjustments: totals are the server's, never a re-sum.**
  Read `manual_additions` / `manual_deductions` / `total_deductions` /
  `net_pay` from the payload.
- **Salary breakdown has two vocabularies.** The endpoint answers as `entries`
  (`hours`/`gross`/`ut`/`ut_amount`/`net`) while its schema says
  `daily_earnings`/`total_hours`/`gross_pay`/`undertime_amount`/`net_pay`;
  `salaryBreakdown.js` reads both via `amountFrom`.
- **A disputed payslip needs a second fetch.** The row's `dispute_status` is only
  a fallback; reason and attachment come from a separate endpoint. Rejection
  carries a required admin reason and applies to **every** open issue
  (`openIssuesOf()` counts only undecided ones).
- **Access cards have two writes, both keyed by uid alone.** Holder:
  `PATCH /user/access-cards/{uid}/employee-assign/`; working state:
  `PATCH /user/access-cards/{uid}/status/`. The status endpoint accepts only
  `active` / `inactive` / `lost` / `revoked`; `stolen` / `damaged` / `expired`
  are display-only. `commitStatusChange` sits behind the confirm gate.
- **The audit page has five trails behind one dropdown:** shift assignments,
  contracts, attendance, payroll transfers and employee activity. Descriptors
  live in `utils/auditSources.js`; the page holds a source **key**, not an
  `isContract` boolean. Employee activity is an **actor feed**, not a record
  history. The contracts endpoint's schema has moved to the newer audit-log
  family and that tab still needs its own fix.
- **Devices deactivate by employee uuid.** The row's `device_uuid` is a
  free-form string; validate with `canonicalUuid` in `utils/devices.js` before
  calling the endpoint, or Django returns a bare HTML 404. Deactivation is
  one-way; `DEACTIVATE_REASONS` is the reason enum.
- **Leave accrual is per employee, not per policy.** A config under
  `/attendance/employee-leave-accrual-configs/{company_id}/` is the only source
  of monthly/annual credits; `grant_amount` is a day count (use `formatDays`),
  and the create body sends the employee **UUID**.
- **Department location rules are ceilings, not targets.** `0` means **no
  limit**, not a limit of zero; limits count **shifts, not days**; no rule and
  an inactive rule both mean "no restriction" but render differently.

## Traps

- `.opencode/plans/*.md` are **historical, not specs** — they read like current
  plans but are not. `disbursement-redesign-plan.md` documents the already-shipped
  migration; `payroll-redesign-plan.md` targets a deleted `PayrollPage.vue`;
  `attendance-decimal-hours.md` / `attendance-duration-unit-fix.md` describe
  work that has since landed. Read for reasoning, never as a to-do list.
- Git prints `LF will be replaced by CRLF` on every add (`core.autocrlf=true`
  against `end_of_line=lf` in `.editorconfig`). Expected noise; don't "fix" it.
- Deployment via Fabric (`fabfile.py`, needs root `venv`/`requirements.txt`) and
  Docker (`server.js`, `docker-compose.prod.yml`) — touch only for deploy tasks.
  Root `nginx.conf` is referenced by neither. `ssr`, `pwa`, `cordova`,
  `capacitor`, `electron`, `bex` targets are configured but unused; the app ships
  as a plain web SPA in `dist/spa`.
