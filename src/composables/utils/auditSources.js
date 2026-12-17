/**
 * What the audit page is showing, per source.
 *
 * ONE source of truth for a choice the reader makes with a dropdown. The table,
 * the card list at 1024px and below and the toolbar all read this descriptor, so
 * switching sources cannot leave one of them describing contract changes in the
 * words for shift changes — the failure this module exists to prevent. The
 * alternative, threading `isContract` booleans through three components, is how
 * a column ends up labelled "Shift" above a row of contract terms.
 *
 * ── Why the first two sources carry different WORDS and the same FIELDS ──────
 * `GET /audit/assignment/history/` and, as this app still reads it,
 * `GET /audit/contracts/history/` answer with the same six fields, including
 * `shift_date`, `new_shift` and `previous_shift`. So those two columns sets
 * cannot differ — there is nothing to switch — and pretending otherwise would
 * mean inventing field names the endpoint does not send. (The contract endpoint's
 * current schema has in fact moved on; see its descriptor below. That fix is its
 * own change.)
 *
 * What genuinely does change is the vocabulary, and it has to: a contract change
 * filed under a chip that reads "Unassigned", a column headed "Shift", and an
 * empty state that says "No shift changes recorded" are all wrong on screen even
 * when the values underneath happen to line up. Hence per-source vocabularies over
 * a shared shape.
 *
 * A source that gains its own fields is absorbed by its normaliser and this
 * module's `columns`: no renderer reads a field name, and the row keys stay
 * neutral.
 *
 * ── Attendance is a different payload, not a third vocabulary ────────────────
 * `GET /audit/attendance/history/{company_id}/` belongs to the newer audit-log
 * family: it names its own `action` (CREATE / UPDATE / DELETE / REJECTED /
 * SYSTEM_ERROR) and `reason`, carries `details`, a scheduled window and the
 * actual punch, and has a real `id`. There is no before/after pair and no
 * `shift_date`, so two of its cells — the reason and the punch — are cell types
 * the first two sources do not use. The descriptor mechanism is unchanged: the
 * renderers iterate whatever `columns` says and pick a cell by `name`, so a
 * source still cannot be listed without a vocabulary or a column set.
 *
 * ── Why the date column is labelled per source rather than assumed ────────────
 * The shift payload's `shift_date` is a calendar day, and it is labelled per
 * source rather than called "Shift date" on every tab: for a contract the same
 * field has never been established to mean the contract's effective date, the
 * date of the edit, or nothing meaningful, so the label stays neutral. If it
 * turns out to be meaningless for contracts, drop `date` from that source's
 * `columns` — the renderers iterate whatever is here, so removing a column needs
 * no other change. Attendance has no such field at all; its `date` column is the
 * local day of `created_at`, which is what the control says it is.
 *
 * ── Payroll transfers have a message and nothing else ────────────────────────
 * The fourth source (`/audit/payroll-transfers/history/{company_id}/`) answers
 * with a server-composed sentence, an actor and a stamp — no employee, no
 * before/after pair, no id. So its `rowLayout` is `'message'`: both renderers show
 * the sentence as the event and skip the person entirely, rather than putting a
 * face and a name on a payload that names nobody. Its column set is its own, and
 * it is the one source that offers no kind filter, because the endpoint records
 * one kind of event.
 *
 * ── Employee activity is the fifth, and it is per employee ───────────────────
 * `GET /audit/employees/{company_id}/{employee_id}/activity/` is the only source
 * that is about one person rather than a company-wide trail, so its descriptor
 * sets `requiresEmployee`: the toolbar grows an employee picker for this tab and
 * no request is made until one is chosen. Its payload is a `modules` object of
 * server-composed sentences, so `rowLayout` is `'activity'` — the sentence is the
 * event, as on payroll transfers, but the header keeps the action chip and the
 * module the event came from. Because the reader has already named the person,
 * rows carry no employee column and the sort offers no "Employee A–Z"; the name
 * is stated once, in the page header.
 *
 * Its secondary filter narrows **modules**, not kinds of change, which is what
 * `filterField: 'moduleKey'` tells the page to read. The chip still shows the
 * action (Created / Approved / Rejected), so the filter is useful for the grouping
 * the reader wants and the chip for what actually happened.
 */

/**
 * How a change reads, per source.
 *
 * `assigned` / `changed` / `removed` are the *keys* — derived from the same
 * before/after pair for both sources, because the pair is the only signal the
 * payload carries (see `changeKind`). Only the label, tone and icon differ:
 * moving somebody to a different shift is "Reassigned", while the same edit
 * applied to a contract is "Updated".
 *
 * `unchanged` is kept in both rather than discarded. A save that moved nothing
 * still records who touched the record and when, which is the question an audit
 * trail exists to answer.
 */
const SHIFT_CHANGE_KINDS = {
  assigned: { key: 'assigned', label: 'Assigned', tone: 'good', icon: 'o_person_add' },
  changed: { key: 'changed', label: 'Reassigned', tone: 'info', icon: 'o_swap_horiz' },
  removed: { key: 'removed', label: 'Unassigned', tone: 'warn', icon: 'o_person_remove' },
  unchanged: { key: 'unchanged', label: 'Re-saved', tone: 'neutral', icon: 'o_history' },
}

const CONTRACT_CHANGE_KINDS = {
  assigned: { key: 'assigned', label: 'Added', tone: 'good', icon: 'o_post_add' },
  changed: { key: 'changed', label: 'Updated', tone: 'info', icon: 'o_edit' },
  removed: { key: 'removed', label: 'Removed', tone: 'warn', icon: 'o_delete' },
  unchanged: { key: 'unchanged', label: 'Re-saved', tone: 'neutral', icon: 'o_history' },
}

/**
 * Attendance changes, keyed by what the payload's own `action` says.
 *
 * The keys are outcomes rather than the shift vocabulary's assigned/changed/
 * removed, because the endpoint classifies the entry itself — an entry that
 * says `REJECTED` was not "updated". `other` is the fallback for an action the
 * enum grows beyond the five the app knows: it is not offered in the filter
 * (there is no stable label to offer) but a row carrying it still renders with
 * the server's own `action_display`.
 */
const ATTENDANCE_CHANGE_KINDS = {
  created: { key: 'created', label: 'Created', tone: 'good', icon: 'o_add_circle' },
  updated: { key: 'updated', label: 'Updated', tone: 'info', icon: 'o_edit' },
  removed: { key: 'removed', label: 'Deleted', tone: 'warn', icon: 'o_delete' },
  rejected: { key: 'rejected', label: 'Rejected', tone: 'critical', icon: 'o_block' },
  failed: { key: 'failed', label: 'System error', tone: 'critical', icon: 'o_error' },
  other: { key: 'other', label: 'Changed', tone: 'neutral', icon: 'o_history' },
}

/**
 * Payroll transfers, which record exactly one kind of event.
 *
 * `GET /audit/payroll-transfers/history/{company_id}/` exists only to log a
 * payslip moving between payroll groups, so there is no action to derive and no
 * second kind to colour — the row is a transfer by definition. It still carries a
 * `change` because both renderers read one (the card's chip, the page's kind
 * filter), and a source may not be listed without a vocabulary.
 */
const PAYROLL_TRANSFER_CHANGE_KINDS = {
  transferred: { key: 'transferred', label: 'Transferred', tone: 'info', icon: 'o_swap_horiz' },
}

/**
 * Employee-activity changes, keyed by the payload's own `action`.
 *
 * The feed classifies every entry (`CREATE` / `APPROVE` / `REJECT` / …), so the
 * keys are outcomes rather than the shift vocabulary's assigned/changed/removed.
 * All thirteen documented actions are here. An action the enum grows beyond them
 * still renders through `other` — `employeeActivity.js` keeps the server's own
 * wording in that case — because hiding a recorded event is the worse failure.
 *
 * `other` is deliberately not offered in the module filter: there is no stable
 * label to offer, and the filter narrows modules rather than actions on this tab.
 */
const ACTIVITY_CHANGE_KINDS = {
  created: { key: 'created', label: 'Created', tone: 'good', icon: 'o_add_circle' },
  updated: { key: 'updated', label: 'Updated', tone: 'info', icon: 'o_edit' },
  deleted: { key: 'deleted', label: 'Deleted', tone: 'warn', icon: 'o_delete' },
  approved: { key: 'approved', label: 'Approved', tone: 'good', icon: 'o_check_circle' },
  rejected: { key: 'rejected', label: 'Rejected', tone: 'critical', icon: 'o_block' },
  recommended: {
    key: 'recommended',
    label: 'Recommended',
    tone: 'warn',
    icon: 'o_rate_review',
  },
  cancelled: { key: 'cancelled', label: 'Cancelled', tone: 'warn', icon: 'o_cancel' },
  acknowledged: {
    key: 'acknowledged',
    label: 'Acknowledged',
    tone: 'info',
    icon: 'o_done_all',
  },
  transferred: { key: 'transferred', label: 'Transferred', tone: 'info', icon: 'o_swap_horiz' },
  claimed: { key: 'claimed', label: 'Claimed', tone: 'good', icon: 'o_payments' },
  received: { key: 'received', label: 'Received', tone: 'good', icon: 'o_move_to_inbox' },
  paused: { key: 'paused', label: 'Paused', tone: 'warn', icon: 'o_pause_circle' },
  resumed: { key: 'resumed', label: 'Resumed', tone: 'info', icon: 'o_play_circle' },
  other: { key: 'other', label: 'Changed', tone: 'neutral', icon: 'o_history' },
}

/**
 * The modules the employee-activity endpoint groups events into.
 *
 * The keys are the payload's own (`cash_advance`, `compensable_time`), so the
 * filter's values and the response's object keys match with no mapping table in
 * between. The normaliser walks this array to keep row order stable between two
 * fetches; a module the backend grows beyond the list still renders, under its own
 * humanised name (see `activityModuleLabel`).
 */
export const ACTIVITY_MODULES = [
  { key: 'attendance', label: 'Attendance' },
  { key: 'leave', label: 'Leave' },
  { key: 'overtime', label: 'Overtime' },
  { key: 'compensable_time', label: 'Compensable time' },
  { key: 'cash_advance', label: 'Cash advance' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'contract', label: 'Contract' },
  { key: 'payroll', label: 'Payroll' },
  { key: 'employee', label: 'Employee' },
  { key: 'organization', label: 'Organization' },
  { key: 'other', label: 'Other' },
]

const ACTIVITY_MODULE_LABELS = Object.fromEntries(
  ACTIVITY_MODULES.map((module) => [module.key, module.label]),
)

/** `compensable_time` → "Compensable time", for a module the app has not seen. */
export function activityModuleLabel(key) {
  const raw = String(key ?? '').trim()
  if (!raw) return ''
  if (ACTIVITY_MODULE_LABELS[raw]) return ACTIVITY_MODULE_LABELS[raw]
  return raw.replace(/[_-]+/g, ' ').replace(/^./, (character) => character.toUpperCase())
}

/** The module filter's options, derived from the same list. */
function moduleFilters() {
  return [
    { value: 'all', label: 'All modules' },
    ...ACTIVITY_MODULES.map((module) => ({ value: module.key, label: module.label })),
  ]
}

/**
 * Filter options, derived from a source's kinds so the two cannot disagree.
 *
 * `keys` is passed rather than assumed because the sources do not share a
 * vocabulary: a shift is assigned/changed/removed, while an attendance entry is
 * created/updated/removed/rejected/failed. `unchanged` is deliberately not
 * offered on the first two — a "Re-saved" filter would only ever find saves that
 * moved nothing.
 */
function kindFilters(kinds, keys) {
  return [
    { value: 'all', label: 'All changes' },
    ...keys.map((key) => ({ value: key, label: kinds[key].label })),
  ]
}

/**
 * Sort options.
 *
 * The date option's *key* is `date` for both sources and only its label differs,
 * because the comparator is looked up by that key. "Shift date" is a claim about
 * the data that only one source can make, so the label is per-source and the key
 * is not.
 */
function sortOptions(dateLabel) {
  return [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'date', label: dateLabel },
    { value: 'employee', label: 'Employee A–Z' },
  ]
}

/**
 * Column definitions for the first two sources.
 *
 * `field` is what Quasar sorts on, and every one of these is a normalised row
 * key rather than a payload field — the renderers never see the wire shape.
 * Widths are kept per source so a longer label ("Contract" beside "Shift") does
 * not fold the column; `minWidth` on the two open-ended columns carries the
 * avatar and the moved value.
 *
 * The names `date` and `recorded` are shared with the attendance source; they
 * are deliberately neutral because the column under `date` is a shift date on
 * one source, a contract date on another and the recorded day on a third.
 */
function columnsFor({ employeeLabel, changeLabel, moveLabel, dateLabel, updaterLabel }) {
  return [
    { name: 'employee', label: employeeLabel, field: 'employeeName', align: 'left', minWidth: 190 },
    {
      name: 'change',
      label: changeLabel,
      field: (row) => row.change.key,
      align: 'left',
      width: 130,
    },
    { name: 'move', label: moveLabel, field: 'newValue', align: 'left', minWidth: 190 },
    { name: 'date', label: dateLabel, field: 'dateValue', align: 'left', width: 120 },
    { name: 'updater', label: updaterLabel, field: 'updaterName', align: 'left', minWidth: 150 },
    { name: 'recorded', label: 'Recorded', field: 'updatedAtMs', align: 'left', width: 130 },
  ]
}

/**
 * Column definitions for the attendance trail.
 *
 * Two of these are cell types the other sources have no use for: `reason` (the
 * server's `reason_display`, with `details` beneath it) and `punch` (the actual
 * in/out, with the scheduled window as a quieter second line). `move` is absent
 * because this payload has no before/after pair to draw an arrow between.
 */
const ATTENDANCE_COLUMNS = [
  { name: 'employee', label: 'Employee', field: 'employeeName', align: 'left', minWidth: 190 },
  {
    name: 'change',
    label: 'Change',
    field: (row) => row.change.key,
    align: 'left',
    width: 130,
  },
  { name: 'reason', label: 'Reason', field: 'reasonLabel', align: 'left', minWidth: 270 },
  { name: 'punch', label: 'Punch', field: 'timeIn', align: 'left', minWidth: 220 },
  { name: 'updater', label: 'Changed by', field: 'updaterName', align: 'left', minWidth: 150 },
  { name: 'recorded', label: 'Recorded', field: 'updatedAtMs', align: 'left', width: 130 },
]

/**
 * Column definitions for the payroll-transfer trail.
 *
 * Three cells, not six: the payload carries a message, an actor and a stamp, and
 * nothing else. The message gets the room (it is the event), and the actor's
 * column is headed in the payload's own words — "Transferred by" — even though
 * the neutral row key is `updaterName`.
 */
const PAYROLL_TRANSFER_COLUMNS = [
  { name: 'message', label: 'Transfer', field: 'message', align: 'left', minWidth: 420 },
  { name: 'updater', label: 'Transferred by', field: 'updaterName', align: 'left', minWidth: 180 },
  { name: 'recorded', label: 'Recorded', field: 'updatedAtMs', align: 'left', width: 150 },
]

/**
 * Column definitions for the employee-activity feed.
 *
 * Four cells, and the employee is not one of them: the picker above the table
 * already names the person, and repeating the same face and name down every row
 * spends the widest cell on a constant. The sentence gets the room instead, with
 * the module and then the action chip beside it so a long list is still
 * scannable — the module is the wider fact (a reader scanning "Payroll" rows
 * finds them in one sweep), and the chip reads as the qualification on it.
 *
 * The message cell is shared with the payroll-transfer trail — both sources show a
 * server sentence verbatim — which is why that column is named `message` rather
 * than for either payload.
 */
const ACTIVITY_COLUMNS = [
  { name: 'module', label: 'Module', field: 'moduleLabel', align: 'left', width: 160 },
  {
    name: 'change',
    label: 'Action',
    field: (row) => row.change.key,
    align: 'left',
    width: 150,
  },
  { name: 'message', label: 'What happened', field: 'message', align: 'left', minWidth: 460 },
  { name: 'recorded', label: 'Recorded', field: 'updatedAtMs', align: 'left', width: 150 },
]

/** The table's minimum width — six columns inside a tablet's content width
 *  means a sideways scroll on every row. A source may override it when its own
 *  columns ask for more room (attendance's reason and punch cells do). */
export const AUDIT_TABLE_MIN_WIDTH = 880

/**
 * Shift-assignment changes — `GET /audit/assignment/history/`.
 *
 * Read by `useAssignmentHistory.js`, which is where the rows are fetched and
 * normalised. `url` is here rather than there only so every source is declared
 * in one readable list; the composable is the thing that actually calls it.
 */
const SHIFTS = {
  key: 'shifts',
  label: 'Shift changes',
  singular: 'shift change',
  plural: 'shift changes',
  /** Used in the header summary: "123 shift assignment changes". */
  headerNoun: 'shift assignment change',
  url: '/audit/assignment/history/',
  /** How the row's two "what" cells are drawn — see the renderers. */
  rowLayout: 'move',
  minWidth: AUDIT_TABLE_MIN_WIDTH,
  searchPlaceholder: 'Search employee, editor or shift',
  rangeTitle: 'Date of the shift that changed',
  /** Shown in the move cell when a value was removed rather than changed. */
  moveNoneLabel: 'no shift',
  changeKinds: SHIFT_CHANGE_KINDS,
  kindFilters: kindFilters(SHIFT_CHANGE_KINDS, ['assigned', 'changed', 'removed']),
  sortOptions: sortOptions('Shift date'),
  emptyTitle: 'No shift changes recorded',
  emptySub:
    'Once somebody assigns or moves a shift, the change appears here with who made it and when.',
  columns: columnsFor({
    employeeLabel: 'Employee',
    changeLabel: 'Change',
    moveLabel: 'Shift',
    dateLabel: 'Shift date',
    updaterLabel: 'Changed by',
  }),
}

/**
 * Contract changes — `GET /audit/contracts/history/`.
 *
 * Still read through the shift payload's six fields here, because that is what
 * `contractHistory.js` was written against. Note for whoever picks it up: the
 * endpoint's current OpenAPI schema already answers the newer audit-log family
 * (`action` / `reason` / `details`, no `shift_date`), so this tab is a separate
 * fix, not a change to make here. See the module header for why the vocabulary
 * differs from shifts anyway.
 */
const CONTRACTS = {
  key: 'contracts',
  label: 'Contract changes',
  singular: 'contract change',
  plural: 'contract changes',
  headerNoun: 'contract change',
  url: '/audit/contracts/history/',
  rowLayout: 'move',
  minWidth: AUDIT_TABLE_MIN_WIDTH,
  searchPlaceholder: 'Search employee or editor',
  rangeTitle: 'Date of the contract change',
  moveNoneLabel: 'no contract',
  changeKinds: CONTRACT_CHANGE_KINDS,
  kindFilters: kindFilters(CONTRACT_CHANGE_KINDS, ['assigned', 'changed', 'removed']),
  sortOptions: sortOptions('Date'),
  emptyTitle: 'No contract changes recorded',
  emptySub:
    'Once somebody adds, updates or removes a contract, the change appears here with who made it and when.',
  columns: columnsFor({
    employeeLabel: 'Employee',
    changeLabel: 'Change',
    moveLabel: 'Contract',
    dateLabel: 'Date',
    updaterLabel: 'Changed by',
  }),
}

/**
 * Attendance changes — `GET /audit/attendance/history/{company_id}/`.
 *
 * The only source whose endpoint carries the company in its path. Read by
 * `useAttendanceHistory.js`; the payload's readings are in
 * `composables/utils/attendanceHistory.js`.
 *
 * `rangePresets` drops "Next 14 days": this trail records what happened to a
 * punch, so there is nothing in it dated ahead of today. The date span narrows on
 * `created_at`'s local day — the payload carries no "day the change concerns",
 * so the recorded day is the only day there is, and the control says so.
 */
const ATTENDANCE = {
  key: 'attendance',
  label: 'Attendance changes',
  singular: 'attendance change',
  plural: 'attendance changes',
  headerNoun: 'attendance change',
  urlFor: (company) => `/audit/attendance/history/${company}/`,
  rowLayout: 'event',
  minWidth: 980,
  searchPlaceholder: 'Search employee, reason or editor',
  rangeTitle: 'Date the change was recorded',
  /**
   * Which presets the toolbar offers. The rest are omitted rather than disabled:
   * a "Next 14 days" chip that always comes back empty is a question the data
   * cannot answer, not a filter worth keeping.
   */
  rangePresets: ['all', '7', '30'],
  /** Shown in the punch cell when neither side of the punch was recorded. */
  punchNoneLabel: 'no punch recorded',
  changeKinds: ATTENDANCE_CHANGE_KINDS,
  kindFilters: kindFilters(ATTENDANCE_CHANGE_KINDS, [
    'created',
    'updated',
    'removed',
    'rejected',
    'failed',
  ]),
  sortOptions: sortOptions('Recorded date'),
  emptyTitle: 'No attendance changes recorded',
  emptySub:
    'Once a punch is created, edited or deleted — by a person or by the system — the change appears here with the reason and who made it.',
  columns: ATTENDANCE_COLUMNS,
}

/**
 * Payroll transfers — `GET /audit/payroll-transfers/history/{company_id}/`.
 *
 * The team's newest trail, and the thinnest payload on the page: only `message`,
 * `transferred_by_name` and `created_at`. There is no employee field, no
 * before/after pair and no company field, so this source draws a *message* rather
 * than a move — `rowLayout: 'message'` — and `payrollTransferHistory.js` explains
 * why the sentence is shown verbatim instead of being split into columns.
 *
 * Consequences that are deliberate rather than missing:
 *   - no employee column and no avatar, because the payload names nobody;
 *   - no "Employee A–Z" sort, for the same reason;
 *   - no kind filter. The endpoint records one kind of event, so a filter whose
 *     every option means the same thing is a control that cannot do anything. The
 *     toolbar hides a single-option filter.
 *   - `rangePresets` drops "Next 14 days": a transfer is recorded when it happens,
 *     so nothing here is dated ahead of today.
 *
 * The date span narrows on `created_at`'s local day — the payload has no "day the
 * change concerns" — so the control says it filters the recorded day.
 */
const PAYROLL_TRANSFERS = {
  key: 'payrollTransfers',
  label: 'Payroll transfers',
  singular: 'payroll transfer',
  plural: 'payroll transfers',
  headerNoun: 'payroll transfer',
  urlFor: (company) => `/audit/payroll-transfers/history/${company}/`,
  rowLayout: 'message',
  minWidth: 820,
  searchPlaceholder: 'Search transfer, payroll group or person',
  rangeTitle: 'Date the transfer was recorded',
  rangePresets: ['all', '7', '30'],
  changeKinds: PAYROLL_TRANSFER_CHANGE_KINDS,
  // One kind in the vocabulary means "All changes" is the only question this
  // filter can ask; the toolbar hides it rather than offering a no-op.
  kindFilters: [{ value: 'all', label: 'All changes' }],
  sortOptions: [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'date', label: 'Recorded date' },
  ],
  emptyTitle: 'No payroll transfers recorded',
  emptySub:
    'Once a payslip is moved from one payroll group to another, the transfer appears here with who made it and when.',
  columns: PAYROLL_TRANSFER_COLUMNS,
}

/**
 * One employee's activity — `GET /audit/employees/{company_id}/{employee_id}/activity/`.
 *
 * The only source about a single person rather than a company-wide trail, hence
 * `requiresEmployee`: the toolbar grows an employee picker, and the page holds off
 * on fetching until one is chosen. Read by `useEmployeeActivity.js`; the payload's
 * readings are in `composables/utils/employeeActivity.js`.
 *
 * Consequences that are deliberate rather than missing:
 *   - no employee column and no "Employee A–Z" sort, because every row is the same
 *     person and the picker already names them;
 *   - `filterField: 'moduleKey'` moves the secondary filter from kinds of change
 *     to modules. The chip still shows the action, so the filter groups and the
 *     chip classifies;
 *   - `rangePresets` drops "Next 14 days": an activity is recorded when it happens;
 *   - the date span narrows `created_at`'s local day — this payload carries no "day
 *     the action concerns", so the recorded day is the only day there is.
 *
 * `truncatedNote` replaces the page's stock wording because this endpoint's cap is
 * **per module**, not for the page as a whole: one module can be complete while
 * another has more events than were loaded.
 */
const EMPLOYEE_ACTIVITY = {
  key: 'employeeActivity',
  label: 'Employee activity',
  singular: 'activity',
  plural: 'activities',
  headerNoun: 'activity',
  urlFor: (company, employeeId) => `/audit/employees/${company}/${employeeId}/activity/`,
  requiresEmployee: true,
  rowLayout: 'activity',
  minWidth: 920,
  /**
   * No search box on this tab. Every row for one person is a server-composed
   * sentence, and the module and date controls are the questions a reader actually
   * asks of it — a free-text box over the same sentences is a third way to say
   * "narrow this", competing with two that already work. The page's `/` shortcut
   * no-ops when the source hides it.
   */
  hideSearch: true,
  searchPlaceholder: 'Search activity, module or person',
  rangeTitle: 'Date the activity was recorded',
  rangePresets: ['all', '7', '30'],
  /** Read by the page's filter: the module, not the action chip. */
  filterField: 'moduleKey',
  filterLabel: 'Filter by module',
  changeKinds: ACTIVITY_CHANGE_KINDS,
  kindFilters: moduleFilters(),
  sortOptions: [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
  ],
  emptyTitle: 'No activity recorded',
  emptySub:
    'This employee has not acted on anything in this workspace — or nothing in the modules this account can see. Changes somebody else made to them do not appear in this feed.',
  truncatedNote:
    'Showing at most 500 activities in each module. A module with more than that has older activities past what this page loads at once.',
  columns: ACTIVITY_COLUMNS,
}

/** Every source, keyed. The page holds one of these keys, never the object. */
export const AUDIT_SOURCES = {
  shifts: SHIFTS,
  contracts: CONTRACTS,
  attendance: ATTENDANCE,
  payrollTransfers: PAYROLL_TRANSFERS,
  employeeActivity: EMPLOYEE_ACTIVITY,
}

/** Toolbar dropdown options, in the order they read best. */
export const AUDIT_SOURCE_KEYS = [
  SHIFTS,
  CONTRACTS,
  ATTENDANCE,
  PAYROLL_TRANSFERS,
  EMPLOYEE_ACTIVITY,
].map((source) => ({
  value: source.key,
  label: source.label,
}))

/** The source for a key, falling back to shifts so a stale key cannot blank the page. */
export function auditSource(key) {
  return AUDIT_SOURCES[key] || SHIFTS
}

/**
 * What kind of change an entry records.
 *
 * Derived from the pair of before/after values, because the payload carries no
 * field naming it. `kinds` is the source's vocabulary, so the *logic* is written
 * once and only the wording differs — a second implementation would be how a
 * contract row came to read "Unassigned". Attendance does not use this at all:
 * its payload names its own action, so `attendanceHistory.js` maps that instead.
 *
 * @param {string} previous  the value before the edit ('' when there was none)
 * @param {string} next      the value after the edit  ('' when removed)
 * @param {object} kinds     one source's `changeKinds`
 */
export function changeKind(previous, next, kinds) {
  const table = kinds || SHIFT_CHANGE_KINDS
  if (!previous && next) return table.assigned
  if (previous && !next) return table.removed
  if (previous && next && previous !== next) return table.changed
  return table.unchanged
}
