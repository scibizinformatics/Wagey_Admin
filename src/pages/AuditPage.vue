<template>
  <PageShell>
    <div class="aud-page">
      <!-- ── Page header ─────────────────────────────────────────────────── -->
      <header class="aud-head">
        <div class="aud-head__titles">
          <h1 class="aud-head__title">Audit trail</h1>
          <p class="aud-head__sub">{{ headerSummary }}</p>
        </div>
      </header>

      <!-- ── Error ───────────────────────────────────────────────────────── -->
      <div v-if="error" class="aud-alert" role="alert">
        <q-icon name="o_error" size="18px" class="aud-alert__icon" />
        <p class="aud-alert__text">{{ error }}</p>
        <q-btn
          flat
          dense
          no-caps
          size="12px"
          label="Retry"
          class="aud-alert__btn"
          @click="refresh"
        />
        <q-btn
          flat
          dense
          round
          size="sm"
          icon="close"
          aria-label="Dismiss"
          class="aud-alert__close"
          @click="clearError"
        />
      </div>

      <!-- What the view is not showing. Said out loud rather than left implied:
           a capped list that looks complete is worse than a shorter one that
           admits where it stops. The filters below run over what is loaded, so
           this does not promise that narrowing them reaches the rest. -->
      <div v-if="truncated" class="aud-note" role="status">
        <q-icon name="o_info" size="17px" class="aud-note__icon" />
        <p class="aud-note__text">{{ truncatedNote }}</p>
      </div>

      <!-- The trail is narrowed to this workspace using its employee list (the
           endpoint answers company-wide). If that list did not load, the rows
           can still include other companies — better said than left to be read
           as this workspace's history. -->
      <div
        v-if="!companyScoped && rows.length && !loading"
        class="aud-note aud-note--warn"
        role="status"
      >
        <q-icon name="o_warning" size="17px" class="aud-note__icon" />
        <p class="aud-note__text">
          These changes could not be narrowed to this workspace — the employee list did not load, so
          other companies may appear below. Refresh to try again.
        </p>
      </div>

      <!-- ── Trail ───────────────────────────────────────────────────────── -->
      <section class="dash-panel aud-panel">
        <AuditToolbar
          ref="toolbarRef"
          :search="search"
          :suggestions="searchSuggestions"
          :kind="kindFilter"
          :sort="sortBy"
          :source-key="sourceKey"
          :range="dateRange"
          :count="filteredRows.length"
          :loading="loading"
          :employee="activityEmployee"
          :employees="employeeChoices"
          :roster-loading="rosterLoading"
          :roster-failed="rosterFailed"
          @update:search="onFilterChange('search', $event)"
          @update:kind="onFilterChange('kind', $event)"
          @update:sort="sortBy = $event"
          @update:range="onFilterChange('range', $event)"
          @update:source="onSourceChange"
          @update:employee="onEmployeeChange"
          @refresh="refresh"
        />

        <!-- Cards at 1024px and below, table above — the same threshold Attendance,
             Manning and Contributions use. Both renderers take the same source
             descriptor, so a contract change cannot read as a shift one on a
             phone while reading correctly on a desktop. -->
        <AuditCardList
          v-if="isTablet"
          :rows="displayRows"
          :loading="loading"
          :is-filtered="isFiltered && !needsEmployee"
          :source="source"
          :empty-title="emptyTitle"
          :empty-sub="emptySub"
          @clear-filters="clearFilters"
        />
        <AuditTable
          v-else
          :rows="displayRows"
          :loading="loading"
          :is-filtered="isFiltered && !needsEmployee"
          :source="source"
          :empty-title="emptyTitle"
          :empty-sub="emptySub"
          @clear-filters="clearFilters"
        />

        <footer v-if="!loading && filteredRows.length" class="aud-foot">
          <div class="aud-foot__left">
            <span class="aud-foot__range dash-num">
              {{ (page - 1) * pageSize + 1 }}–{{
                Math.min(page * pageSize, filteredRows.length)
              }}
              of {{ filteredRows.length.toLocaleString() }}
            </span>
            <q-select
              v-model="pageSize"
              :options="pageSizeOptions"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              class="aud-foot__size dash-field"
              aria-label="Rows per page"
              @update:model-value="page = 1"
            />
          </div>
          <q-pagination
            v-model="page"
            :max="totalPages"
            :max-pages="isTablet ? 3 : 6"
            boundary-numbers
            direction-links
            :ripple="false"
            icon-prev="chevron_left"
            icon-next="chevron_right"
            icon-first="first_page"
            icon-last="last_page"
            class="aud-pager"
          />
        </footer>
      </section>
    </div>
  </PageShell>
</template>

<script setup>
/**
 * AUDIT TRAIL
 * ----------------------------------------------------------------------------
 * Who moved whose shift, or changed whose contract, from what to what, and when.
 *
 * Five sources behind one dropdown, each described by one descriptor
 * (`composables/utils/auditSources.js`) read by the toolbar, the table and the
 * card list alike. Nothing here switches a boolean through a component; the page
 * holds a source *key* and looks the descriptor up.
 *
 * Shift assignments (`GET /audit/assignment/history/`) are the one source on the
 * old shift payload: a before/after pair and a `shift_date`, with no action and
 * no id. Contracts (`GET /audit/contracts/history/`), attendance
 * (`GET /audit/attendance/history/{company_id}/`), payroll transfers
 * (`GET /audit/payroll-transfers/history/{company_id}/`) and employee activity
 * (`GET /audit/employees/{company_id}/{employee_id}/activity/`) are all the
 * newer audit-log family: each entry names its own `action` and carries a real
 * `id` and a `created_at` instant, and there is no before/after pair. Contracts
 * put their diff in `changes`, attendance carries `details`, a reason and a
 * punch, payroll transfers carry only a server-composed sentence. The page does
 * not care — the descriptor supplies the columns and the cell types the
 * renderers draw. What it does change is company scoping: contracts and
 * attendance narrow by the payload's `company` field rather than the roster,
 * because their rows are meant to outlive the records and employees they name.
 *
 * Payroll transfers are the thinnest payload on the page: a message, who made
 * the transfer, and when. Their descriptor draws a `message` layout rather than
 * a move, and the page treats them like any other key — the only thing it must
 * not do is narrow them against the roster, which would drop every row because
 * these entries name no employee. That decision lives in the source's own
 * composable, not here.
 *
 * Employee activity is the only source about a single person, so it needs one
 * control the others do not: the page holds the chosen employee and the toolbar
 * grows a picker for this source alone. Nothing is fetched until somebody is
 * chosen — an empty
 * path segment is a 404, not an answer — and the panel says "choose an employee"
 * rather than "no activity", because those are different statements. Its descriptor
 * declares `requiresEmployee`, so the picker is a consequence of the source rather
 * than a branch on its key.
 *
 * Only the selected source is fetched, on demand. The others are created but
 * never called until picked, so opening the page costs the same single
 * request it always did — the dropdown does not mean five trails on the wire.
 *
 * Filtering, sorting and paging all happen here, in that order, over the complete
 * set. That order is the point. Sorting the fifty rows already rendered would
 * answer a different question than the control claims to — "oldest first" has to
 * mean the oldest change there is, not the oldest of the page you happen to be on
 * — so the slice is always taken last, from an already-sorted, already-filtered
 * list. Both sources page the server identically for the same reason; see
 * `composables/utils/historySource.js`.
 *
 * The trail is scoped to the workspace in the header switcher. The shift
 * endpoint answers company-wide, so it narrows the rows against that company's
 * employee list before publishing them; the audit-log trails narrow by the
 * payload's own `company` field (or are scoped by the path) — see that module's
 * header. A company change drops the rows *and* the filters before refetching:
 * a person's name or a shift name from the previous workspace means nothing in
 * the next one, and a filter left set would show an empty table with no visible
 * reason why.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useIsTablet } from '@/composables/useBreakpoint'
import { useCompany } from 'src/composables/page/useCompany'
import { useAssignmentHistory } from 'src/composables/page/useAssignmentHistory'
import { useAttendanceHistory } from 'src/composables/page/useAttendanceHistory'
import { useContractHistory } from 'src/composables/page/useContractHistory'
import { useEmployeeActivity } from 'src/composables/page/useEmployeeActivity'
import { useEmployees } from 'src/composables/page/useEmployees'
import { useLoadedToast } from 'src/composables/useLoadedToast'
import { usePayrollTransferHistory } from 'src/composables/page/usePayrollTransferHistory'
import { matchesSearch, SORTS } from 'src/composables/utils/assignmentHistory'
import { matchesAttendanceSearch, ATTENDANCE_SORTS } from 'src/composables/utils/attendanceHistory'
import { matchesContractSearch, CONTRACT_SORTS } from 'src/composables/utils/contractHistory'
import {
  matchesEmployeeActivitySearch,
  EMPLOYEE_ACTIVITY_SORTS,
} from 'src/composables/utils/employeeActivity'
import {
  matchesPayrollTransferSearch,
  PAYROLL_TRANSFER_SORTS,
} from 'src/composables/utils/payrollTransferHistory'
import { auditSource, AUDIT_SOURCE_KEYS } from 'src/composables/utils/auditSources'
import {
  avatarFor,
  buildEmployeeNameIndex,
  getAvatarColor,
  getFullName,
  getInitials,
  getRole,
  isTerminated,
} from 'src/composables/utils/employee'
import PageShell from '@/components/layout/PageShell.vue'
import AuditToolbar from '@/components/pages/Audit/AuditToolbar.vue'
import AuditTable from '@/components/pages/Audit/AuditTable.vue'
import AuditCardList from '@/components/pages/Audit/AuditCardList.vue'

const isTablet = useIsTablet()
const { companyId } = useCompany()
const { notifyLoaded } = useLoadedToast()

// ─── Source ───────────────────────────────────────────────────────────────────
/**
 * Which trail is on screen, as a key rather than an object.
 *
 * The key is what a URL or a test would carry; the descriptor is looked up from
 * it. Holding the object instead would let a component mutate the shared
 * descriptor, and there is only meant to be one of each.
 */
const sourceKey = ref('shifts')

/** The descriptor for the selected source — the toolbar's and the table's source. */
const source = computed(() => auditSource(sourceKey.value))

// Every source is created up front but only one is ever fetched. Creating the
// others is free; calling one would multiply the requests on load.
const shifts = useAssignmentHistory()
const contracts = useContractHistory()
const attendance = useAttendanceHistory()
const payrollTransfers = usePayrollTransferHistory()
const employeeActivity = useEmployeeActivity()

/** Keyed by descriptor key, so the page can look one up from a URL or a switch. */
const HISTORY_SOURCES = {
  shifts,
  contracts,
  attendance,
  payrollTransfers,
  employeeActivity,
}

/** The composable matching the selected source. */
const active = computed(() => HISTORY_SOURCES[sourceKey.value] || shifts)

const rows = computed(() => active.value.rows.value)
const loading = computed(() => active.value.loading.value)
const error = computed(() => active.value.error.value)
const totalCount = computed(() => active.value.totalCount.value)
const truncated = computed(() => active.value.truncated.value)
const companyScoped = computed(() => active.value.companyScoped.value)
const clearError = () => active.value.clearError()

/**
 * The trail's fetch, with the argument the source needs.
 *
 * Four of the five take none. The employee-activity feed is about one person, so
 * its composable is handed the picked employee — read here rather than captured
 * earlier, so a picker change during a slow response cannot fetch the previous
 * person's feed under the new name.
 */
function fetchHistory() {
  const args = source.value.requiresEmployee ? [activityEmployee.value] : []
  return active.value.fetchHistory(...args)
}

/** Per-source search and sort, so neither leaks across the switch. */
const SEARCHES = {
  shifts: matchesSearch,
  contracts: matchesContractSearch,
  attendance: matchesAttendanceSearch,
  payrollTransfers: matchesPayrollTransferSearch,
  employeeActivity: matchesEmployeeActivitySearch,
}
const SORTERS = {
  shifts: SORTS,
  contracts: CONTRACT_SORTS,
  attendance: ATTENDANCE_SORTS,
  payrollTransfers: PAYROLL_TRANSFER_SORTS,
  employeeActivity: EMPLOYEE_ACTIVITY_SORTS,
}

const matchesFor = computed(() => SEARCHES[sourceKey.value] || matchesSearch)
const sortersFor = computed(() => SORTERS[sourceKey.value] || SORTS)

// Read here for the avatars: a trail names a person but carries no photograph,
// so the faces come from the employee list. The shift composable reads the same
// list for a different reason — it is what narrows that trail to this workspace
// — and `useEmployees` de-duplicates, so this is one request. The audit-log
// trails narrow by their own payload/path instead, but still get their faces
// from the same name index: the roster is the only thing that maps a name to a
// photograph.
const { employees, loading: rosterLoading, fetchEmployees } = useEmployees()

/**
 * The employee the activity feed is about.
 *
 * Held as the value the endpoint's path takes (`uuid || id`, the same pairing the
 * Attendance, Schedule and Access Cards pages use), not as the roster record: the
 * record can be replaced by a roster refresh while the pick stays valid.
 */
const activityEmployee = ref('')

/**
 * The picker's options.
 *
 * Built here rather than in the toolbar so the caption and avatar follow the same
 * readings the rest of the app uses for a person. The value is the uuid when the
 * roster carries one, because the activity path is documented against a uuid.
 *
 * `terminated` is carried on the option rather than resolved in the template: the
 * picker's list and this lookup need the same reading, and `isTerminated` is that
 * reading everywhere else in the app (RequestPage's assignable roster, the
 * recurring auto-plans).
 */
const employeeOptions = computed(() =>
  employees.value
    .map((employee) => {
      const value = employee.uuid || employee.id
      if (!value) return null
      const name = getFullName(employee)
      const role = getRole(employee)
      return {
        value,
        label: name,
        caption: role && role !== 'N/A' ? role : '',
        pictureUrl: employee.user?.picture_url || '',
        initials: getInitials(name),
        color: getAvatarColor(name),
        terminated: isTerminated(employee),
      }
    })
    .filter(Boolean),
)

/**
 * What the picker offers: people still on the roster.
 *
 * Kept as a separate list from `employeeOptions` on purpose. That one stays
 * complete because it is also what resolves the *picked* employee's name, so
 * somebody terminated after being picked keeps their name in the header and their
 * feed still loads — they simply stop being offered to pick.
 */
const employeeChoices = computed(() =>
  employeeOptions.value.filter((option) => !option.terminated),
)

/** The picked employee's display name, for the header and the empty states. */
const activityEmployeeName = computed(() => {
  const picked = String(activityEmployee.value)
  const match = employeeOptions.value.find((option) => String(option.value) === picked)
  return match?.label || ''
})

/**
 * True while this source is selected but nobody is picked yet.
 *
 * The panel must not call that "no activity": the endpoint has not been asked, and
 * a change somebody made *to* the employee is never in this feed anyway, so the two
 * statements point a reader at different things.
 */
const needsEmployee = computed(
  () => Boolean(source.value.requiresEmployee) && !activityEmployee.value,
)

/** True when the roster itself did not load, so the picker cannot offer anybody. */
const rosterFailed = ref(false)

const toolbarRef = ref(null)

// ─── Filters ──────────────────────────────────────────────────────────────────
const search = ref('')
const kindFilter = ref('all')
const dateRange = ref({ from: null, to: null })
const sortBy = ref('newest')

const isFiltered = computed(
  () =>
    Boolean(search.value.trim()) ||
    kindFilter.value !== 'all' ||
    Boolean(dateRange.value.from || dateRange.value.to),
)

const searchSuggestions = computed(() =>
  rows.value
    .map((row) => ({
      label: row.employeeName || row.updaterName || row.newValue || '',
      sub: [row.change?.label, row.dateLabel].filter(Boolean).join(' · '),
      keywords: [row.updaterName, row.previousValue, row.newValue, row.dateLabel]
        .filter(Boolean)
        .join(' '),
      icon: 'o_history',
    }))
    .filter((item) => item.label),
)

const filteredRows = computed(() => {
  const term = search.value.trim().toLowerCase()
  const { from, to } = dateRange.value
  const kind = kindFilter.value
  const field = source.value.filterField || 'change'
  const matches = matchesFor.value
  const sorters = sortersFor.value

  const narrowed = rows.value.filter((row) => {
    // The secondary filter narrows kinds of change on four sources and modules on
    // the employee-activity feed, because a feed of eleven modules groups better
    // than it classifies. The descriptor says which field to read; the chip keeps
    // showing the action either way.
    if (kind !== 'all') {
      const value = field === 'moduleKey' ? row.moduleKey : row.change.key
      if (value !== kind) return false
    }
    // ISO days compare correctly as strings, so no date is constructed here —
    // which also means a row with no date is excluded from a date filter
    // rather than silently treated as the epoch.
    if (from && (!row.dateValue || row.dateValue < from)) return false
    if (to && (!row.dateValue || row.dateValue > to)) return false
    return matches(row, term)
  })

  // Sorted after filtering and before the page slice below. `filter` already
  // returned a new array, so this sorts a copy and never mutates the rows the
  // composable published.
  return narrowed.sort(sorters[sortBy.value] ?? sorters.newest)
})

function clearFilters() {
  search.value = ''
  kindFilter.value = 'all'
  dateRange.value = { from: null, to: null }
}

/**
 * Switch trails.
 *
 * Three things have to happen together, and each is for its own reason:
 *
 *   - the trail being left is reset, so its rows cannot still be on screen while
 *     the new one loads, and so its request cannot land afterwards;
 *   - the filters are cleared, because a filter value is only meaningful within
 *     its own source. `kind: 'removed'` means "Unassigned" on shifts and
 *     "Deleted" on attendance, contracts use outcome keys (`created` /
 *     `updated` / `renewed` / `terminated`) and the activity feed filters by
 *     module, and a "Last 7 days" span that was narrowing shift edits silently
 *     re-narrows attendance ones. Keeping either set would show an empty table
 *     with no visible reason why;
 *   - the sort returns to the default, since a comparator keyed on one source's
 *     notion of a date is not necessarily the right one for the other.
 *
 * The new trail is then fetched. It is not prefetched on mount — see the module
 * header — so this is the first request that source has made. The employee
 * selection is deliberately kept: coming back to the activity feed should land on
 * the person the reader was already reading, not start over. `load()` is what
 * decides not to fetch when that source needs a pick that has not been made.
 */
function onSourceChange(next) {
  const key = AUDIT_SOURCE_KEYS.some((option) => option.value === next) ? next : 'shifts'
  if (key === sourceKey.value) return

  active.value.reset()
  sourceKey.value = key
  clearFilters()
  sortBy.value = 'newest'
  page.value = 1
  load()
}

/**
 * Switch the employee the activity feed is about.
 *
 * The same three resets as a source switch, for the same reasons: the previous
 * person's rows must not stay on screen while the new feed loads, a search for one
 * colleague's name (or a module they happened to have no events in) would hide the
 * next person's activity, and the pager must not point past the end.
 */
function onEmployeeChange(value) {
  if (value === activityEmployee.value) return
  active.value.reset()
  activityEmployee.value = value || ''
  clearFilters()
  sortBy.value = 'newest'
  page.value = 1
  load()
}

// ─── Paging ───────────────────────────────────────────────────────────────────
const pageSizeOptions = [
  { label: '25 per page', value: 25 },
  { label: '50 per page', value: 50 },
  { label: '100 per page', value: 100 },
]

const page = ref(1)
const pageSize = ref(50)

const totalPages = computed(() => Math.ceil(filteredRows.value.length / pageSize.value) || 1)

const pagedRows = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filteredRows.value.slice(start, start + pageSize.value)
})

// ─── Avatars ──────────────────────────────────────────────────────────────────
/**
 * Name to employee record, for putting a face against a trail entry.
 *
 * A name that belongs to two employees resolves to null — see
 * `buildEmployeeNameIndex`. On an audit screen, one colleague's photograph
 * against another's actions is worse than no photograph at all.
 */
const employeeIndex = computed(() => buildEmployeeNameIndex(employees.value))

/**
 * The page slice with an avatar attached, which is what both renderers read.
 *
 * Decorating here rather than at normalisation time keeps the two independent:
 * the trail can render before the employee list has landed (initials first,
 * photographs when they arrive) and only the fifty-odd rows actually on screen
 * are touched, not the whole trail. Both the table and the card list read the
 * same decorated rows, so they cannot disagree about a face.
 */
const displayRows = computed(() =>
  pagedRows.value.map((row) => ({
    ...row,
    avatar: avatarFor(employeeIndex.value, row.employeeName),
  })),
)

/**
 * Any filter change returns to page 1.
 *
 * Without this, narrowing 900 rows to 12 while sitting on page 8 leaves the
 * table empty and the pager pointing past the end — which reads as "no results"
 * when there are twelve.
 */
function onFilterChange(which, value) {
  if (which === 'search') search.value = value
  else if (which === 'kind') kindFilter.value = value
  else if (which === 'range') dateRange.value = value ?? { from: null, to: null }
  page.value = 1
}

// A shrinking list can also strand the pager when the rows themselves change
// under a stable filter — a refresh that returns fewer changes, say.
watch(totalPages, (max) => {
  if (page.value > max) page.value = max
})

// ─── Header ───────────────────────────────────────────────────────────────────
const headerSummary = computed(() => {
  const label = source.value.label

  // The activity feed names one person, and saying who is more useful than a noun
  // count alone. Before a pick there is nothing to count yet, so the header stays
  // as the source's name rather than claiming zero activities.
  if (source.value.requiresEmployee) {
    const name = activityEmployeeName.value
    if (!name) return label
    if (loading.value && !rows.value.length) return `Loading ${name}'s activity…`
    const count = rows.value.length
    if (!count) return `${name} · no activity`
    return `${name} · ${count.toLocaleString()} ${count === 1 ? 'activity' : 'activities'}`
  }

  if (loading.value && !rows.value.length) return `Loading ${label.toLowerCase()}…`
  if (!rows.value.length) return label
  const count = totalCount.value ?? rows.value.length
  const total = count.toLocaleString()
  const noun = count === 1 ? source.value.singular : source.value.plural
  // "loaded" rather than "recorded" once the cap was hit: the trail holds more
  // than this, and the header is the one line that states the size of it.
  return `${total} ${noun} ${truncated.value ? 'loaded' : 'recorded'}`
})

/**
 * The truncation band's wording.
 *
 * The first four sources share one sentence because their cap is one number. The
 * activity feed's `limit` is **per module**, so its descriptor supplies its own
 * wording: saying "older changes are past what this page loads" without saying
 * where would be misleading when one module is complete and another is capped.
 */
const truncatedNote = computed(
  () =>
    source.value.truncatedNote ||
    `Showing the ${rows.value.length.toLocaleString()} most recent changes in this workspace. Older changes are past the amount this page loads at once.`,
)

/**
 * The empty state, when the source needs a subject.
 *
 * Three states have to stay apart: nobody picked (this control's 404 would be a
 * guess, and the feed is actor-only anyway), the roster did not load (the picker
 * has nobody to offer), and a real empty result (the descriptor's own wording).
 * Both renderers prefer these strings over the descriptor's when they are set.
 */
const emptyTitle = computed(() => {
  if (!needsEmployee.value) return ''
  if (rosterFailed.value && !employeeOptions.value.length) return 'Employee list did not load'
  // The roster arrived but nobody on it can be picked. Saying "choose an employee"
  // over an empty picker would be advice the reader cannot act on.
  if (!employeeChoices.value.length && employees.value.length) return 'No active employees'
  return 'Choose an employee'
})

const emptySub = computed(() => {
  if (!needsEmployee.value) return ''
  if (rosterFailed.value && !employeeOptions.value.length) {
    return "The picker has nobody to offer until this workspace's employee list loads. Refresh to try again."
  }
  if (!employeeChoices.value.length && employees.value.length) {
    return 'Every employee on this roster has been terminated, and their activity is not offered here.'
  }
  return 'Pick a colleague above to see what they did in this workspace — requests, approvals, schedule edits and payroll actions. Changes somebody else made to them are not in this feed.'
})

// ─── Actions ──────────────────────────────────────────────────────────────────
/**
 * The employee list, wanted for the avatars and — on the activity feed — for the
 * picker.
 *
 * Deliberately quiet in every respect. It runs alongside the trail rather than
 * before it, because a face is decoration and the trail is the page — waiting
 * on this would delay the rows for nothing. It raises no "loaded" toast, since
 * only a page's primary data set announces itself. A failure is recorded rather
 * than thrown: the trail is complete and correct without photographs, and the only
 * thing that needs to know is the picker, which says so in its own empty state.
 *
 * `useEmployees` caches per company for five minutes and de-duplicates
 * in-flight calls, so arriving here from the Employees page usually costs no
 * request at all.
 */
async function loadRoster() {
  try {
    await fetchEmployees()
    rosterFailed.value = false
  } catch {
    // Initials it is, and the picker reports the same failure in its own words.
    rosterFailed.value = true
  }
}

async function load() {
  // An employee feed with nobody picked has no request to make: an empty path
  // segment is a 404, not an answer. The panel asks the reader to choose instead.
  if (source.value.requiresEmployee && !activityEmployee.value) {
    active.value.reset()
    await loadRoster()
    return
  }

  // `source` is read after the await, not captured before it: a switch during the
  // fetch would otherwise announce the trail just left as the one that arrived,
  // under the previous source's noun.
  const [loaded] = await Promise.all([fetchHistory(), loadRoster()])
  notifyLoaded('Audit trail', loaded.length, {
    noun: source.value.singular,
    nounPlural: source.value.plural,
  })
}

function refresh() {
  clearError()
  load()
}

// ─── Company scoping ──────────────────────────────────────────────────────────
// Every trail is reset, not just the one on screen: the others are holding rows
// for the previous company, and switching back to one must not show them. The
// activity feed's employee is cleared too — a person picked in one workspace is
// not a person to ask the next one about, and their uuid would 404 there.
watch(companyId, (next, previous) => {
  if (next === previous) return
  Object.values(HISTORY_SOURCES).forEach((history) => history.reset())
  activityEmployee.value = ''
  rosterFailed.value = false
  clearFilters()
  page.value = 1
  if (next) load()
})

// ─── "/" focuses search, matching the other list pages ────────────────────────
function onGlobalKey(event) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  // A source with no search box has nothing to focus; swallowing the key would
  // only make `/` stop typing.
  if (source.value.hideSearch) return
  const tag = event.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
  event.preventDefault()
  toolbarRef.value?.focusSearch()
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
  load()
})

onUnmounted(() => window.removeEventListener('keydown', onGlobalKey))
</script>

<style scoped>
.aud-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Page header ── */
.aud-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.aud-head__titles {
  min-width: 0;
}

.aud-head__title {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
  line-height: 1.2;
}

.aud-head__sub {
  margin: 3px 0 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

/* ── Error ── */
.aud-alert {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px 10px 14px;
  border-radius: var(--dash-r-lg);
  background: var(--dash-critical-bg);
  border: 1px solid var(--dash-critical-line);
}
.aud-alert__icon {
  color: var(--dash-critical-mark);
  flex-shrink: 0;
}
.aud-alert__text {
  flex: 1;
  margin: 0;
  min-width: 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-critical);
}
.aud-alert__btn {
  color: var(--dash-critical);
  font-weight: 600;
  padding: 0 8px;
}
.aud-alert__close {
  color: var(--dash-critical);
}

/* ── Truncation notice ── */
.aud-note {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 12px;
  border-radius: var(--dash-r-lg);
  background: var(--dash-info-bg);
  border: 1px solid var(--dash-info-line);
}
.aud-note__icon {
  color: var(--dash-info);
  flex-shrink: 0;
}
.aud-note__text {
  margin: 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-info);
}

/* Same note, warning tone — used when the workspace scoping could not be
   applied, which is a caveat about the rows rather than information about
   them. */
.aud-note--warn {
  background: var(--dash-warn-bg);
  border-color: var(--dash-warn-line);
}
.aud-note--warn .aud-note__icon,
.aud-note--warn .aud-note__text {
  color: var(--dash-warn);
}

/* ── Panel ── */
.aud-panel {
  /* Clipped so the last row and the footer cannot paint square over the
     panel's bottom radius. */
  overflow: clip;
}

/* ── Footer ── */
.aud-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 16px;
  border-top: 1px solid var(--dash-line);
}

.aud-foot__left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.aud-foot__range {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.aud-foot__size {
  width: 140px;
}
.aud-foot__size :deep(.q-field__control) {
  height: 32px;
  min-height: 32px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.aud-foot__size :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  min-height: 32px;
  padding: 0;
}
.aud-foot__size :deep(.q-field__marginal) {
  height: 32px;
  color: var(--dash-ink-4);
}

.aud-pager :deep(.q-btn) {
  color: var(--dash-ink-3);
  font-weight: 500;
}
.aud-pager :deep(.q-btn--active) {
  color: var(--dash-accent);
  background: var(--dash-accent-bg);
}

@media (max-width: 1024px) {
  .aud-foot {
    padding: 10px 12px;
  }
}
</style>
