# Wagey Web Admin — agent notes

Quasar 2 / Vue 3 JavaScript (no TypeScript) SPA admin dashboard for the Wagey
payroll/HR product. Talks to a Django REST backend (`staging.wageyapp.com` by
default). Built with `@quasar/app-webpack` (**Webpack, not Vite**, v4.4.5).

This file is the fast bootstrap. `CLAUDE.md` holds the long-form narrative; it
predates several newer features, listed under "Newer than CLAUDE.md". Every line
here answers "would an agent likely miss this without help?" — if not, it is not
in this file.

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

## Env / build-time config (the #1 gotcha)

- **`.env` IS loaded**, despite what `.env` / `.env.example` claim. The installed
  `@quasar/app-webpack` reads `.env`, `.env.local`, `.env.[dev|prod]` and
  friends (a build logs `Using .env files: ...`) and injects them as
  `process.env.*`. That collides with the custom `webpack.DefinePlugin` in
  `quasar.config.js` for `API_BASE_URL` / `VITE_WS_URL`, and the **file value
  wins** in the bundle. Edit `.env` locally; on a build machine with no `.env`
  (git-ignored), real env vars feed the `quasar.config.js` fallback. Treat the
  "changes nothing" comment in `.env.example` as wrong.
- The **dev proxy target is computed in `quasar.config.js` before Quasar parses
  `.env`**, so a `.env` `API_BASE_URL` does not move the proxy — export it on
  the shell instead.
- In **dev** `baseURL` is `''` and every request goes through the proxy; the
  absolute base is production-only.
- Only three places read those defines: `baseURL` in `boot/axios.js`, the
  **deprecated** `BASE` re-export in `composables/utils/http.js` (import `api`
  instead), and `composables/useWebSocket.js`.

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
- `pages/Disbursement/*` is reached at `/app/payroll`, but its components live
  under `components/pages/Payroll/`, and the cash-advance flow under
  `components/pages/CashAdvance/`. `DeductionsPage.vue` renders a page titled
  **Contributions**. Search all three names.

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

## UI conventions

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
- **Light + dark: one token block per mode, component opts in by using tokens.**
  Quasar's `Dark` plugin does the switching (`body.body--dark` flips native
  widgets); the app's half is the `body.body--dark` block in
  `css/dashboard.scss`. `composables/useTheme.js` owns state and `boot/theme.js`
  applies the saved choice before mount. The header toggle persists
  `light`/`dark`/`auto` in localStorage (`wagey_theme`); **an absent key means
  "follow the OS"** — a third state, not "light". **Never hardcode a light hex
  in a component** — the flip cannot reach it. Charts are canvas-rendered and go
  through `composables/utils/chartTokens.js`, depending on `$q.dark.isActive`.
  The login screen is **not** `--dash-*`; it has its own `--lg-*` block in
  `pages/LoginPage.vue`.
- **Confirms wear shared chrome; `dash-modal--confirm` is it.** Markup lives once
  in `components/common/ConfirmCard.vue`, rendered by
  `components/common/ConfirmDialog.vue` (`v-model` + `@confirm`, `loading`
  owned by the caller). A page with a confirm should use `ConfirmDialog`; don't
  re-type the head/footer. Irreversible actions go through a confirm gate: the
  write lives behind the dialog's `@confirm` (e.g. `confirmDecision`,
  `commitStatusChange`, `commitDayOff`, `commitBulkTerminate`) so `:loading`
  covers it and blocks a second click. Each has a wording source returning a
  plain confirm object (`Request/decisionConfirm.js`,
  `AccessCards/statusConfirm.js`, `Schedule/dayOffConfirm.js`,
  `Payroll/fundingConfirm.js`, `Payroll/disburseConfirm.js`,
  `Payroll/issueDecisionConfirm.js`, `AdminSettings/*Confirm.js`, or builders in
  `composables/utils/confirmWording.js`). All render through `ConfirmDialog`,
  which has no slot and no branch — every word comes from the object. The one
  thing a plain confirm object cannot do is **collect input**: rejecting a
  payslip dispute needs a required admin reason, so that one gets its own dialog
  (`components/pages/Payroll/PayslipRejectDialog.vue`, deliberate exception).
- **`dash-page-body` marks a list region; it has no rule of its own.** Do **not**
  give it a `min-height`. Empty-state rules split: `.dash-empty` for most,
  `.grid-empty` for Request tabs, `.modern-table-container > .dash-empty` for
  Admin Settings panels.
- **Money is ₱, not ₦, and there is no `₦` anywhere in the tree.**
  `composables/utils/format.js` hardcodes ₱ and is the app's formatter.
  `formatCurrencyPrecise` is a third formatter for money that is not whole
  centavos (statutory contributions, hand-entered adjustments). It rounds on the
  scaled integer, so `0.1 + 0.2` prints `0.30`. `formatCurrency` stays the
  app-wide standard; don't widen it. `null` never prints `₱0.00`.
- Employee photos: build the index **once** with `buildEmployeeNameIndex()` and
  pass it down as an `employeeIndex` prop; read with `avatarFor()` /
  `employeeByName()` from `composables/utils/employee.js`. A name shared by two
  employees maps to `null` on purpose — fall back to `getInitials()`. Names, not
  ids, are the join key on several endpoints (`employee` on a card is a display
  string; an unassigned card sends the literal `"Not yet assigned"`).
- Production build strips `console.log/debug/trace` but keeps
  `console.warn`/`console.error` — the app ships no error reporting, so those are
  the only diagnostic trail. Use `.warn`/`.error` for anything a person should
  still see.

## Newer than CLAUDE.md

- **Card taps** `/app/card-taps` (`GET /audit/card-taps/{company_id}/`) and
  **allowances** (Admin Settings > Allowances; `/app/allowances` redirects
  there) — `CardTapsPage.vue`/`useCardTaps.js`/`utils/cardTaps.js`,
  `AdminSettingsPanelAllowances.vue`/`useAllowances.js`/`useEmployeeAllowances.js`/
  `utils/allowances.js`.
- **Employment statuses** are company configuration at Admin Settings >
  Employment statuses (`useAdminEmploymentStatuses.js`,
  `utils/employmentStatuses.js`). `DELETE` retires (`is_selectable: false`),
  keeping the row; `PATCH { is_selectable: true }` restores. The default cannot
  be retired and is changed only from the row menu (`{ is_default: true }`).
- **Identity documents** — company-level types
  (`/user/companies/{id}/identity-document-types/`,
  `AdminSettingsPanelIdentityDocuments.vue`) and per-employee documents
  (`…/employees/{id}/identity-documents/`,
  `EmployeeIdentityDocumentsDialog.vue`). Types have no `DELETE`: retire with
  `is_active: false`. The employee `POST` is an **upsert keyed by
  `document_type`**; its `PATCH` carries only `is_verified` / `is_active`.
  `utils/identityDocuments.js` owns normalisers; an absent `is_active` means
  active.
- **Compensable time** — categories/subcategories in Admin Settings over
  `/compensable_time/...`; `utils/compensableTime.js` is the shared reading.
  `default_allowance_types` is a **list of ids, not objects**; a missing
  `is_active` means active; ids compare as strings (`sameId`).
- **Leave policies are settings, not grants** — `LeavePolicy` carries
  `departments` (int[]), `max_balance` (decimal|null), `fallback_leave_type`
  (int|null), `allows_auto_cto` (`true|false|null`); `utils/leaveTypes.js` is the
  shared reading. `departments: []` is **company-wide**, not "no departments";
  `max_balance: null` is no cap; `null` is a third state no boolean may collapse.
  `PATCH`/`DELETE /attendance/leave-policies/{id}/`; delete is confirm-gated
  (`AdminSettings/leavePolicyConfirm.js`).
- **Leave accrual is per employee, not per policy** — the Employees 3-dot menu's
  Leave accrual (`EmployeeLeaveAccrualDialog.vue`, `useEmployeeLeaveAccrual.js`,
  `utils/leaveAccrual.js`) over
  `/attendance/employee-leave-accrual-configs/{company_id}/`. A config is the
  **only** source of monthly/annual credits; `LeavePolicy` grants none. One row
  per employee + leave type; `grant_amount` is a **day count** as a decimal
  string (rendered with `formatDays`, never `formatCurrency`); `is_enabled` read
  with `!== false`. The create body sends the employee **UUID**; scoping is the
  `?employee_id=` filter, never a row-to-id join.
- **Hourly contracts and work hours** — `pay_type` is `monthly | daily | hourly`;
  `utils/contractTerms.js` is the single source (`PAY_TYPE_OPTIONS`,
  `WORK_HOURS_BOUNDS`, `workHoursDefaultFor`, `normaliseWorkHours`). CTO
  eligibility is **monthly-only**: `eligibilitiesForPayType()` strips it from any
  non-monthly write.
- **Payroll groups are deactivated, not deleted** — the row menu `PATCH`es
  `is_active` (wording in `AdminSettings/payrollGroupConfirm.js`), and the edit
  form still carries `is_active` so saving cannot silently reactivate one.
- **Rotating schedules are a two-call flow inside a Schedule create mode.**
  `scheduleType === 'rotating'` first previews
  `GET /organization/assignments/assign-rotating/eligible-employees/`
  (`previewRotatingAssignment`), then posts the checked UUIDs to
  `POST /organization/assignments/assign-rotating/` (`assignRotating`) as
  `{ force, items: [{ employee_ids, site_ids, shift_template_24h_id,
  rotation_mode, weekdays, start_date, end_date }] }`. The preview owns the
  roster — the manual employee picker is hidden for rotating — and the page
  refuses a submit when the signed form (sites in ring order, template, dates,
  weekdays, `force`) no longer matches the preview it holds. Send the same
  `weekdays`/`force` to both calls. The POST answers **200 with per-item
  `status: 'error'`**, so `rotatingSubmitOutcome()` in `utils/schedule.js` reads
  `results[]`, merges top-level and per-item `skipped[]`, and the page toasts
  them; never infer success from the HTTP status. The panel is
  `components/pages/Schedule/RotatingAssignmentPreview.vue`.
  `ROTATION_MODE_OPTIONS` and `rotationModeHint` in the same module are the
  single list of the five modes
  (`daily`, `full_template`, `weekly`, `cutoff`, `monthly`). The 24h template
  list is `GET /organization/shift-type-templates-24h-list/`, separate from the
  plain `shift-type-templates-list/` used by one-time and quick-add flows.
- **Half-day leave** — `/attendance/leave-list/` reports a half day as
  `total_days: 1` with `total_day_value: "0.50"`; render the **value** via
  `leaveRequestDurationLabel` in `utils/leaveRequests.js`, not the count.
- **Attendance filtering is opt-in and partly probed.**
  `include_unassigned=true` pulls records orphaned by shift reassignment. The
  `employee` param on the month endpoint is **probed**, not assumed —
  `useAttendance.js` latches `employeeFilterSupported = false` once the backend
  rejects it.
- **The attendance location pin reads the server's audit flag, not GPS.**
  `utils/attendanceLocation.js` turns `flagged` + `flagged_reason` into
  `inside | outside | none`: only a radius/geofence reason turns the pin red;
  green means "no site-radius flag", **not** "inside the radius"; a row with
  neither punch reports `none` (no pin). One badge per record, beside the shift
  (`AttendanceLocationBadge.vue`), so it cannot disagree with the Audit dialog.
- **Department location rules are ceilings, not targets.**
  `AdminSettingsPanelDepartments.vue` + `DepartmentLocationRuleDialog.vue` over
  `GET/POST/PATCH/DELETE /organization/departments/{id}/location-rule/`
  (`useAdminDepartmentLocationRules.js`, `utils/departmentLocationRules.js`).
  `0` means **no limit**, not a limit of zero; it counts **shifts, not days**;
  the period is part of the limit; no rule and an inactive rule both mean "no
  restriction" but render differently. Distinct from the site position
  requirements on the same screen, which say how many people a site *should*
  have.
- **Access cards have two writes, not one, and a confirm gate**
  (`/app/access-cards`). The holder is
  `PATCH /user/access-cards/{uid}/employee-assign/` (`{ employee_id, status }`);
  whether the card works is a separate
  `PATCH /user/access-cards/{uid}/status/` (`{ status }`). Both keyed by **uid
  alone**. The status endpoint takes only `active` / `inactive` / `lost` /
  `revoked` (`WRITABLE_STATUSES`); `stolen` / `damaged` / `expired` are
  display-only. `commitStatusChange` is reachable only from
  `AccessCardStatusConfirmDialog`'s `@confirm`; `statusActionsFor(card)`
  (`utils/accessCards.js`) is the single source of verbs.
- **Leave is narrowed to a payroll cutoff, derived client-side.**
  `utils/leaveCutoffs.js` is the single source; `/attendance/leave-list/` returns
  a span and **no cutoff** and accepts no query param, so narrowing is computed
  or not at all. Rules: **overlap, not containment** (a span straddling two
  cutoffs lists under both); alias every undocumented field (`NAME_FIELDS` /
  `START_FIELDS` / `END_FIELDS`); the key prefers `id`, falling back to
  `name:<lower>@<startIso>`. The cutoff cache is keyed by company; a failed fetch
  degrades silently to the un-narrowed queue.
- **Decimal hours are one decision.** `decimalHoursLabel` in
  `composables/utils/format.js` is the **only** place the app rounds a decimal
  hour; attendance, card taps and the access-cards monthly total all quote it. It
  rounds on the scaled integer (not `toFixed`). Attendance works in exact
  milliseconds, backend-first (`DURATION_UNIT` in `utils/attendance.js`); card
  taps and access cards work in seconds (`durationToSeconds` in
  `utils/cardTaps.js`). **Sum in the base unit and round once at the end**;
  **`null` is not `0`** anywhere.
- **`time_format` is a display setting, never a storage format.** Read via
  `admin/useAdminLaborRuleSettings.js` →
  `GET /payroll/admin/company-labor-rule-settings/{id}/` → `{ time_format }`,
  through `data.data ?? data` (this API's envelope isn't uniform).
  `AttendanceTimeField.vue` prints 12h or 24h but **stores `HH:mm` under both
  branches**. The 24h branch delegates to `components/common/TimeField.vue`, not
  `<input type="time">`. Neither punch is prefilled. `formatClockTime` /
  `parseClockTime` in `utils/timezone.js` are wall-clock, not instants — never
  route a bare shift time through `formatInTimezone`.
- **Overtime rows with no category are filed as CTO.** `RequestPage.vue` writes
  `category: row.category || ctoCategoryId.value || 0` — `||`, not `??`, because
  the backend's "no category" sentinel is literally `0`. `findCtoCategoryId()`
  in `utils/overtimeRequests.js` matches the company's category by name and
  returns `null` when none configured. Reading `/payroll/overtime-categories/`
  needs `res.data?.data ?? res.data?.results ?? res.data` and an
  `is_active !== false` test (a category carrying no flag is active).
- **Balances are invalidated by a module-level counter.**
  `invalidateEmployeeBalances()` / `balancesRevision` in
  `composables/page/useEmployeeBalances.js`: writers raise it, mounted readers
  `watch` it. Its leave-type lookup filters on `uses_balance`, not `is_paid`.
- **Contribution and adjustment are separate implementations behind one dialog
  shell.** `EmployeeContributionsDialog.vue` is chrome only; the work lives in
  `EmployeeContributionsPanel.vue` (`useEmployeeContributions.js`) and
  `EmployeeAdjustmentsPanel.vue` (`useEmployeeAdjustments.js`) — do not merge
  them. A run whose cutoff has **no tax month** is a normal state, not a
  failure; the panel keeps the row's own figure/status and still shows the tax
  section. **No endpoint writes a tax month** — it cannot be fixed from this app.
- **The Review step's guard reads the leave and overtime queues.**
  `useCutoffApprovalQueue.js` + `utils/reviewBlockers.js`: the summary says how
  much leave/overtime each employee has but not whether it is still awaiting an
  approver, and neither queue endpoint accepts a cutoff or payout group, so the
  narrowing is derived. No cache on purpose (a decision in another tab must be
  reflected before the next write); a failed queue fails open and says which
  half it could not read.
- **Manual payroll adjustments: totals are the server's, never a re-sum.**
  `utils/payrollAdjustments.js` reads `manual_additions` / `manual_deductions` /
  `total_deductions` / `net_pay` straight off the payload.
- **Salary breakdown: one endpoint, two vocabularies.**
  `GET /payroll/admin/employee-payroll-item/{id}/earnings/` answers as `entries`
  (`hours`/`gross`/`ut`/`ut_amount`/`net`) while its schema calls them
  `daily_earnings`/`total_hours`/`gross_pay`/`undertime_amount`/`net_pay`.
  `components/pages/Payroll/salaryBreakdown.js` reads each under both names via
  `amountFrom`. `null` never prints `₱0.00`.
- **A disputed payslip needs a second fetch.** The row's own `dispute_status` is
  only a fallback; the reason text and attachment come from a separate endpoint.
  `resolve`/`reject` sit behind `ConfirmDialog`; rejection carries a required
  admin reason down `processIssue(row, action, adminNotes)`, applied to **every**
  open issue on the payslip (`openIssuesOf()` counts only undecided ones; an
  absent `status` means open).
- **The audit page has five trails behind one dropdown:** shift assignments
  (`/audit/assignment/history/`), contracts (`/audit/contracts/history/`),
  attendance (`/audit/attendance/history/{company_id}/`), payroll transfers
  (`/audit/payroll-transfers/history/{company_id}/`) and employee activity
  (`/audit/employees/{company_id}/{employee_id}/activity/`). Descriptors live in
  `utils/auditSources.js` (read by toolbar, table and card list alike). The page
  holds a source **key**, not an `isContract` boolean. Attendance and activity
  belong to the newer audit-log family (own `action`/`reason`, no before/after
  pair); payroll transfers have a message-only payload (`rowLayout: 'message'`);
  activity is per-employee (`requiresEmployee`, no employee column) and is an
  **actor feed**, not a record history — changes made *to* the employee are
  absent. Row keys are deliberately neutral (`previousValue` / `newValue` /
  `dateValue`). Only the selected source is fetched. Note the contract
  endpoint's current OpenAPI schema has moved to the newer family — that tab
  needs its own fix.
- **Manning** (`useManning.js`, `GET /organization/sites/manning/{company_id}/`)
  and **devices** `/app/devices` (`DevicesPage.vue`/`useDevices.js`/
  `utils/devices.js`). Device deactivation keys on the employee's **uuid** (the
  row's `device_uuid` is a free-form string and would hit Django's bare HTML
  404) — check the uuid shape locally (`canonicalUuid` in `utils/devices.js`)
  and refuse one that cannot resolve. Deactivation is one-way;
  `DEACTIVATE_REASONS` in `utils/devices.js` is the reason enum.

## Traps

- `.opencode/plans/*.md` are **historical, not specs** — they read like current
  plans but are not. `disbursement-redesign-plan.md` documents the
  already-shipped migration; `payroll-redesign-plan.md` targets a deleted
  `PayrollPage.vue`; `attendance-decimal-hours.md` /
  `attendance-duration-unit-fix.md` describe work that has since landed. Read for
  reasoning, never as a to-do list.
- Git prints `LF will be replaced by CRLF` on every add (`core.autocrlf=true`
  against `end_of_line=lf` in `.editorconfig`). Expected noise; don't "fix" it.
- Deployment via Fabric (`fabfile.py`, needs root `venv`/`requirements.txt`) and
  Docker (`server.js`, `docker-compose.prod.yml`) — touch only for deploy tasks.
  Root `nginx.conf` is referenced by neither. `ssr`, `pwa`, `cordova`,
  `capacitor`, `electron`, `bex` targets are configured but unused; the app ships
  as a plain web SPA in `dist/spa`.
