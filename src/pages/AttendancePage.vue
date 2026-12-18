<template>
  <PageShell>
    <div class="att-page">
      <!-- ── Page header ─────────────────────────────────────────────────── -->
      <header class="att-head">
        <div class="att-head__titles">
          <h1 class="att-head__title">Attendance</h1>
          <p class="att-head__sub">{{ dateSummary }}</p>
        </div>
        <q-btn
          unelevated
          no-caps
          icon="add"
          label="Add attendance"
          class="btn-primary"
          @click="openAddDialog"
        />
      </header>

      <!-- ── List card ──────────────────────────────────────────────────── -->
      <section class="dash-panel att-list">
        <div class="att-toolbar">
          <!-- The day being viewed is the page's primary control, so it leads
               the toolbar rather than sitting in a separate "Filter Records"
               strip below the stats. -->
          <!-- Inert while a date range is active: stepping one day at a time has
               no meaning when the list already spans a span of days. -->
          <div class="daynav">
            <q-btn
              flat
              dense
              round
              size="11px"
              icon="chevron_left"
              class="daynav__btn"
              aria-label="Previous day"
              :disable="dateRangeActive"
              @click="goToPreviousDay"
            />
            <!-- One control for every date selection: the same picker handles
                   a single day and a span, so the toolbar does not need a second
                   Date range button. Readonly because the field only names the
                   current selection; the picker owns the choice. -->
            <q-input
              :model-value="dateFieldLabel"
              dense
              outlined
              readonly
              hide-bottom-space
              class="daynav__field dash-field"
              :class="{ 'daynav__field--range': dateRangeActive }"
              :title="dateFieldLabel"
              aria-label="Choose date"
              @click="openDatePicker"
              @keydown.enter.prevent="openDatePicker"
            >
              <template v-slot:append>
                <q-icon name="event" class="cursor-pointer" @click.stop="openDatePicker" />
              </template>
            </q-input>
            <q-btn
              flat
              dense
              round
              size="11px"
              icon="chevron_right"
              class="daynav__btn"
              aria-label="Next day"
              :disable="dateRangeActive || currentDate >= today"
              @click="goToNextDay"
            />
            <q-btn
              v-if="currentDate !== today && !dateRangeActive"
              flat
              dense
              no-caps
              size="11px"
              label="Today"
              class="daynav__today"
              @click="goToToday"
            />
          </div>

          <q-input
            ref="searchRef"
            v-model="employeeSearch"
            placeholder="Search employee"
            dense
            outlined
            clearable
            hide-bottom-space
            class="att-search dash-field"
          >
            <template v-slot:prepend>
              <q-icon name="search" size="18px" />
            </template>
          </q-input>

          <div class="att-filters">
            <!-- Payout group, resolved from each employee's active contract. This
                 replaced a cost-centre select; cost centre is still used by the
                 add and edit dialogs, it just no longer filters the list. -->
            <!-- Disabled during a date range: payout group is resolved per employee
               from their active contract, one request each, which would mean
               resolving a whole span's worth of people to filter a view that is
               usually already narrowed to one of them. -->
            <q-select
              v-if="payrollGroupOptions.length"
              v-model="payrollGroupFilter"
              :options="payrollGroupSelectOptions"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              :disable="dateRangeActive"
              :popup-content-class="'att-popup'"
              class="att-filter att-filter--wide dash-field"
              aria-label="Filter by payout group"
            >
              <template v-slot:prepend>
                <q-icon name="o_groups" size="16px" />
              </template>
              <q-tooltip v-if="dateRangeActive">
                Not available while a date range is active
              </q-tooltip>
            </q-select>

            <!-- Which records need looking at. Mostly a plain query param on the
               month endpoint, so unlike the payout-group select it works over a
               date range too. "Any issue" is flagged OR suspicious — the label
               says "any" rather than "all" because `issue=all` means either flag
               set, not no filter at all. The last option is the exception: an
               audit nobody has acknowledged is a per-record state the endpoint
               cannot narrow on, so it is filtered from the loaded month instead
               of sent as a param. -->
            <q-select
              v-model="issueFilter"
              :options="ATTENDANCE_ISSUE_FILTERS"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              :popup-content-class="'att-popup'"
              class="att-filter dash-field"
              aria-label="Filter records"
            >
              <template v-slot:prepend>
                <q-icon name="o_report" size="16px" />
              </template>
            </q-select>

            <!-- Employees vs interns, read from each person's role on the roster.
               Client-side only, like the payout-group select: the attendance
               endpoint has no role param to narrow on. -->
            <q-select
              v-model="roleFilter"
              :options="ATTENDANCE_ROLE_FILTERS"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              :popup-content-class="'att-popup'"
              class="att-filter dash-field"
              aria-label="Filter by role"
            >
              <template v-slot:prepend>
                <q-icon name="o_badge" size="16px" />
              </template>
            </q-select>

            <!-- Widens the month rather than narrowing it, so it is a button that
               carries state instead of a select: there is nothing to choose
               between, only whether the records left behind by a shift change
               are in the list. Not disabled during a date range — it is a plain
               query param, needing none of the per-employee contract lookups
               that make the payout-group select unusable over a span. -->
            <q-btn
              outline
              no-caps
              dense
              size="12px"
              icon="o_link_off"
              label="Unassigned"
              class="att-unassigned-btn"
              :class="{ 'att-unassigned-btn--on': includeUnassigned }"
              :aria-pressed="includeUnassigned"
              @click="includeUnassigned = !includeUnassigned"
            >
              <q-tooltip>
                {{
                  includeUnassigned
                    ? 'Hiding records left behind by a shift change'
                    : 'Show records left behind by a shift change'
                }}
              </q-tooltip>
            </q-btn>
          </div>

          <span class="att-toolbar__count">
            {{ filteredTotal }} {{ filteredTotal === 1 ? 'record' : 'records' }}
          </span>
        </div>

        <div v-if="activeFilters.length" class="att-applied">
          <span class="att-applied__label">Filtered by</span>
          <button
            v-for="f in activeFilters"
            :key="f.key"
            type="button"
            class="att-applied__chip"
            @click="clearFilter(f.key)"
          >
            <span class="att-applied__chip-text">{{ f.label }}</span>
            <q-icon name="close" size="13px" />
          </button>
          <q-btn
            flat
            dense
            no-caps
            size="11px"
            label="Clear all"
            class="btn-quiet"
            @click="clearAllFilters"
          />
        </div>

        <!-- Cards below 768px, table at tablet landscape and above. -->
        <AttendanceCardList
          v-if="useCardList"
          :rows="pagedRows"
          :loading="loading || resolvingGroups"
          :employees="employees"
          :is-filtered="activeFilters.length > 0"
          :single-employee="reviewingSingleEmployee"
          :range-active="dateRangeActive"
          :time-format="timeFormat"
          @view-selfie="viewSelfie"
          @view-photo="viewEmployeePhoto"
          @edit-time="openInlineEdit"
          @view-audit="openAuditTrail"
          @clear-filters="clearAllFilters"
        />
        <AttendanceTable
          v-else
          :rows="pagedRows"
          :loading="loading || resolvingGroups"
          :employees="employees"
          :is-filtered="activeFilters.length > 0"
          :single-employee="reviewingSingleEmployee"
          :range-active="dateRangeActive"
          :sort-by="sort.by"
          :descending="sort.desc"
          :time-format="timeFormat"
          @update:sort="onSortChange"
          @view-selfie="viewSelfie"
          @view-photo="viewEmployeePhoto"
          @edit-time="openInlineEdit"
          @view-audit="openAuditTrail"
          @clear-filters="clearAllFilters"
        />

        <footer v-if="filteredTotal > 0" class="att-foot">
          <div class="att-foot__left">
            <span class="att-foot__range dash-num">
              {{ (pagination.page - 1) * pagination.rowsPerPage + 1 }}–{{
                Math.min(pagination.page * pagination.rowsPerPage, filteredTotal)
              }}
              of {{ filteredTotal }}
            </span>
            <q-select
              :model-value="pagination.rowsPerPage"
              :options="pageSizeOptions.map((n) => ({ label: `${n} per page`, value: n }))"
              option-label="label"
              option-value="value"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              :popup-content-class="'att-popup'"
              class="att-foot__size dash-field"
              @update:model-value="onRowsPerPageChange"
            />
          </div>
          <q-pagination
            :model-value="pagination.page"
            :max="totalPages"
            :max-pages="isTablet ? 3 : 6"
            boundary-numbers
            direction-links
            :ripple="false"
            icon-first="first_page"
            icon-prev="chevron_left"
            icon-next="chevron_right"
            icon-last="last_page"
            class="att-pager"
            @update:model-value="onPageChange"
          />
        </footer>
      </section>
    </div>
    <!-- Date Range Picker Dialog -->
    <AttendanceDateRangePicker
      v-model="showDatePicker"
      :initial-range="tempDateRange"
      :initial-employee="dateRangeEmployee"
      :employee-options="employeeOptions"
      :options-loading="filtersLoading"
      @apply="applyDateSelection"
    />

    <!-- Selfie Viewer Dialog -->
    <AttendanceSelfieViewer
      v-model="showSelfieDialog"
      :image-url="selectedSelfie"
      :title="selfieDialogTitle"
    />

    <!-- Add Attendance Dialog -->
    <!-- The "No shift on this day" notice, raised from the add and edit guards below.
         One button and nothing to decide, so it is an alert rather than a confirm,
         but it wears the same chrome as every other dialog here. Non-null is what
         shows it; OK clears it. -->
    <ConfirmDialog
      :model-value="Boolean(shiftNotice)"
      :confirm="shiftNotice"
      @update:model-value="shiftNotice = null"
      @confirm="shiftNotice = null"
    />

    <AttendanceAddDialog
      v-model="showAddDialog"
      v-model:record="newRecord"
      :cost-center-options="costCenterOptions"
      :employee-options="addDialogEmployeeOptions"
      :schedule="employeeSchedule"
      :schedule-loading="loadingSchedule"
      :schedule-error="scheduleError"
      :schedule-checked="scheduleChecked"
      :options-loading="filtersLoading"
      :saving="creating"
      :recorded-assignments="alreadyRecordedAssignments"
      :completed-assignments="alreadyCompletedAssignments"
      :completed-record-count="completedRecordCount"
      :time-format="timeFormat"
      @submit="submitAttendance"
      @fetch-schedule="fetchEmployeeSchedule"
    />

    <!-- Audit Trail Dialog -->
    <AttendanceAuditDialog
      v-model="showAuditDialog"
      :record="auditRecord"
      :employee-name="auditEmployeeName"
      :photo="auditPhoto"
      :timezone="auditTimezone"
      :time-format="timeFormat"
      @acknowledged="onAuditAcknowledged"
    />

    <!-- Employee Photo Viewer Dialog -->
    <AttendanceEmployeePhotoViewer
      v-model="showEmployeePhotoDialog"
      :image-url="selectedEmployeePhoto"
    />

    <!-- Inline Time Edit Dialog -->
    <AttendanceInlineEditDialog
      v-model="showInlineEditDialog"
      v-model:value="inlineEdit.value"
      :field="inlineEdit.field"
      :employee-name="inlineEdit.employeeName"
      :time-format="timeFormat"
      :date="inlineEdit.date"
      :saving="inlineEdit.saving"
      @save="saveInlineEdit"
    />

    <!-- Edit Attendance Dialog -->
    <AttendanceEditDialog
      v-model="showEditDialog"
      v-model:record="editingRecord"
      :cost-center-options="costCenterOptions"
      :options-loading="filtersLoading"
      :saving="updating"
      :time-format="timeFormat"
      @submit="updateAttendance"
    />
  </PageShell>
</template>

<script setup>
import { api } from 'src/boot/axios'
import { BASE, extractErrorMessage } from 'src/composables/utils/http'
import { sortShiftsByStart } from 'src/composables/utils/schedule'
import { useAuthStore } from 'src/boot/auth'
import { useCompany } from '@/composables/page/useCompany'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { buildNotice } from 'src/composables/utils/confirmWording'
import { createRequestToken } from 'src/composables/utils/requestToken'
import PageShell from '@/components/layout/PageShell.vue'
import { ref, reactive, onMounted, onUnmounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'
import { useIsTablet } from '@/composables/useBreakpoint'
import { useAttendance } from '@/composables/page/useAttendance'
import { useEmployees } from '@/composables/page/useEmployees'
import {
  toUTC,
  formatInTimezone,
  formatClockTime,
  clockTimeOptions,
} from '@/composables/utils/timezone'
import { useOrganization } from '@/composables/page/useOrganization'
import { shiftIso, isWeekendIso } from '@/composables/utils/calendarDate'
import AttendanceTable from '@/components/pages/Attendance/AttendanceTable.vue'
import AttendanceCardList from '@/components/pages/Attendance/AttendanceCardList.vue'
import AttendanceDateRangePicker from '@/components/pages/Attendance/AttendanceDateRangePicker.vue'
import AttendanceSelfieViewer from '@/components/pages/Attendance/AttendanceSelfieViewer.vue'
import AttendanceAddDialog from '@/components/pages/Attendance/AttendanceAddDialog.vue'
import AttendanceEmployeePhotoViewer from '@/components/pages/Attendance/AttendanceEmployeePhotoViewer.vue'
import AttendanceInlineEditDialog from '@/components/pages/Attendance/AttendanceInlineEditDialog.vue'
import AttendanceEditDialog from '@/components/pages/Attendance/AttendanceEditDialog.vue'
import AttendanceAuditDialog from '@/components/pages/Attendance/AttendanceAuditDialog.vue'

// Shared accessors — these were duplicated verbatim between this page and
// AttendanceTable, so the two could disagree about the same record.
import {
  getEmployeeId,
  getEmployeeName as getEmployeeNameFor,
  getEmployeePhoto as getEmployeePhotoFor,
  getShiftName,
  getAssignmentId,
  getLockedShiftRecordIds,
  isRecordComplete,
  rowMatchesEmployee,
  attendanceDurationOf,
  attendanceLeaveLabel,
  attendanceStatusRank,
  reportLeaveTypeCoverage,
  matchesIssueFilter,
  serverIssueParam,
  ATTENDANCE_ISSUE_FILTERS,
} from '@/composables/utils/attendance'
import { attendanceLocationOf } from '@/composables/utils/attendanceLocation'
import { buildLeaveTypeIndex } from '@/composables/utils/leaveTypes'
import { isInternRole, isTerminated } from 'src/composables/utils/employee'
import { useAdminLeaveTypes } from '@/composables/admin/useAdminLeaveTypes'
import { useAdminLaborRuleSettings } from '@/composables/admin/useAdminLaborRuleSettings'
import { useAdminPayrollGroups } from '@/composables/admin/useAdminPayrollGroups'
import { useEmployeePayoutGroup } from '@/composables/page/useEmployeePayoutGroup'
import { useLoadedToast } from '@/composables/useLoadedToast'
import { useToast } from '@/composables/useToast'

const isTablet = useIsTablet()
const $q = useQuasar()
// The attendance table is fluid down to phone width now (horizontal scroll is
// its safety net), so only replace it with the card list below 768px.
const useCardList = computed(() => $q.screen.width < 768)
const toast = useToast()

const { companyId } = useCompany()
const { notifyLoaded } = useLoadedToast()

// ─── Composables ──────────────────────────────────────────────────────────────
const {
  attendanceData,
  loading,
  fetchAttendance,
  fetchAttendanceByDate,
  fetchEmployeeSchedule: fetchScheduleFromComposable,
  logAttendance,
  updateAttendance: updateAttendanceApi,
  invalidateCache: invalidateAttendanceCache,
} = useAttendance()

const { employees, fetchEmployees, fetchEmployee } = useEmployees()
const {
  sites: rawSites,
  costCenters: rawCostCenters,
  fetchSites: fetchSitesApi,
  fetchCostCenters: fetchCostCentersApi,
} = useOrganization()

// ─── Leave types ──────────────────────────────────────────────────────────────
//
// A leave day arrives as a record with no punches, so what tells it apart from
// somebody who forgot to clock in is which leave type it is. The list comes from
// the company-scoped route — the only reader of it in the app, used from here
// rather than duplicated — narrowed to the types that keep a balance, which is
// the set a row can be labelled from.
//
// Deliberately outside `filtersInFlight` below: that counter is what makes the
// dropdowns read as loaded, and a failed lookup must not hold them. Nor is it
// wired to the table's spinner — the chip fills itself in when the list lands,
// because a leave label is context on a row, not the row itself.
const { leaveTypes, fetchLeaveTypes: fetchLeaveTypesApi } = useAdminLeaveTypes()

const leaveTypeIndex = computed(() => buildLeaveTypeIndex(leaveTypes.value))

// One coverage report per company. It is the diagnostic a manual read of the
// attendance payload would otherwise have to supply: which field names the leave
// type, and whether the ids it names are ones this list holds.
let leaveCoverageReported = false

function reportLeaveCoverage() {
  if (leaveCoverageReported) return
  // Both halves have to be in hand — a report over an empty half would claim the
  // payload names no leave type when the records simply had not arrived yet.
  if (!leaveTypes.value.length || !attendanceData.value.length) return
  leaveCoverageReported = true
  reportLeaveTypeCoverage(attendanceData.value, leaveTypeIndex.value, leaveTypes.value.length)
}

async function fetchLeaveTypes() {
  await fetchLeaveTypesApi({ usesBalance: true })
  reportLeaveCoverage()
}

// ─── Time format ───────────────────────────────────────────────────────────────
//
// Whether an admin reads "6:00 PM" or "18:00" is a company setting, not a
// preference of this browser, so it is read from the labor-rule endpoint and
// applied to every clock time on the page. It is fetched alongside the leave
// types rather than inside them: the setting answers for the whole company, so
// one request covers the table, the cards and the audit stamps.
const { timeFormat, fetchLaborRuleSettings } = useAdminLaborRuleSettings()

// ─── Local UI state ───────────────────────────────────────────────────────────
// Counted, not a flag. Sites and employees are fetched together on mount and
// both drive this; with a plain boolean the first to finish reported the filters
// ready while the employee list was still on the wire, so the dropdown rendered
// as loaded and empty.
const filtersInFlight = ref(0)
const filtersLoading = computed(() => filtersInFlight.value > 0)

// Dialog states
const showDatePicker = ref(false)
const showAuditDialog = ref(false)
const showEditDialog = ref(false)
const showAddDialog = ref(false)

/**
 * The "No shift on this day" notice. Holds the whole confirm object rather than
 * a boolean, so it is the value that decides whether the dialog renders — there
 * is no separate `open` flag to fall out of step with it.
 */
const shiftNotice = ref(null)
const showSelfieDialog = ref(false)
const selectedSelfie = ref('')
const selfieDialogTitle = ref('')

// Inline time edit state
const showInlineEditDialog = ref(false)
const inlineEdit = ref({
  record: null,
  field: '',
  value: '',
  date: '',
  employeeName: '',
  saving: false,
})

// Loading states
const updating = ref(false)
const creating = ref(false)

// Schedule state
const employeeSchedule = ref(null)
const loadingSchedule = ref(false)
const scheduleError = ref(null)
// True once a lookup for the dialog's employee + date has settled. The schedule
// itself cannot carry that: null means "not asked yet" and also "asked, nothing
// there", and the dialog must not warn about a missing shift on the first.
const scheduleChecked = ref(false)

const showEmployeePhotoDialog = ref(false)
const selectedEmployeePhoto = ref('')
const selectedEmployeeName = ref('')

const pagination = ref({
  page: 1,
  rowsPerPage: 25,
  rowsNumber: 0,
})

const pageSizeOptions = [10, 25, 50]

// Column sort, held here rather than inside the table: the table only ever sees
// one page of rows, so sorting there would reorder 25 records out of 56 and
// leave the rest stranded on page 2. Sorting the whole filtered set here means
// clicking "Work type" really does pull every rest-day row to the front.
const sort = ref({ by: '', desc: false })

const now = new Date()
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

// cost_center stays in `filters` because fetchAttendanceData still forwards it
// as a query param when set — it is simply no longer driven by a filter control.
const filters = ref({
  date_from: today,
  date_to: today,
  cost_center: '',
})

// ─── Payout group filter ──────────────────────────────────────────────────────
// Client-side, unlike the cost-centre filter it replaced: cost_center is a
// supported query param on the attendance endpoint, payout group is not. The
// group comes from each employee's active contract instead.
const { payrollGroups, fetchPayrollGroups } = useAdminPayrollGroups()
const {
  resolving: resolvingGroups,
  groupIdFor,
  inlineGroupId,
  ensure: ensurePayoutGroups,
} = useEmployeePayoutGroup()

const payrollGroupFilter = ref(null)

// ─── Unassigned attendance ─────────────────────────────────────────────────────
// Punches an admin's shift change left detached from the assignment they are
// filed against — the person was moved to a different shift and the earlier
// record no longer sits under any shift on the schedule. The endpoint omits
// them unless asked, so this is a query param rather than a client-side filter:
// the backend decides which rows qualify, and there is no field in the payload
// that marks them. Those rows show a '—' in the shift column, which is already
// how a record with no assignment reads.
const includeUnassigned = ref(false)

// ─── Issue filter ──────────────────────────────────────────────────────────────
// Which records need a human to look at them. Mostly server-side, like the
// unassigned flag above: the endpoint narrows on `flagged` / `is_suspicious`, and
// a record with neither set is not something this page can compute as needing
// attention any more cheaply than the backend can. The rows are narrowed again
// locally in filteredAttendanceRows, because an unknown query param is ignored
// rather than rejected and a backend that ignored this one would answer in full.
//
// "Unresolved only" is the exception, and the reason the select is not a plain
// pass-through: acknowledgement is a per-record state the endpoint does not read,
// so `serverIssueParam` returns null for it and the narrowing happens over the
// loaded month. Sending nothing is also what keeps it sharing the All-records
// cache entry, and what lets an auto-closed record — wider than `issue=all` —
// stay in view.
const issueFilter = ref(null)

// ─── Role filter ──────────────────────────────────────────────────────────────
// Employees vs interns, read from each person's role on the roster. There is no
// role param on the attendance endpoint, so unlike the issue filter this one is
// client-side only — the same shape as the payout-group filter above.
const ATTENDANCE_ROLE_FILTERS = [
  { label: 'All roles', value: 'all' },
  { label: 'Employees', value: 'employee' },
  { label: 'Interns', value: 'intern' },
]

const roleFilter = ref('all')

const payrollGroupOptions = computed(() =>
  payrollGroups.value.map((g) => ({ label: g.name, value: g.id })),
)

const payrollGroupSelectOptions = computed(() => [
  { label: 'All payout groups', value: null },
  ...payrollGroupOptions.value,
])

/**
 * Roster primary key for an attendance row's employee.
 *
 * Rows carry either a uuid or a numeric id, but the contract endpoint wants the
 * numeric pk — so resolve through the roster rather than passing whatever the
 * row happened to hold.
 */
function rosterIdFor(rowEmployee) {
  if (rowEmployee && typeof rowEmployee === 'object' && rowEmployee.id) return rowEmployee.id
  const key = getEmployeeId(rowEmployee)
  if (!key) return null
  const found = employees.value.find((e) => e.uuid === key || e.id === key)
  return found?.id ?? (typeof key === 'number' ? key : null)
}

function rowPayoutGroupId(row) {
  const inline = inlineGroupId(row.employee)
  if (inline !== null) return inline
  return groupIdFor(rosterIdFor(row.employee))
}

/**
 * Roster row behind an attendance row's employee.
 *
 * Attendance names the person by bare id or uuid, sometimes with only a
 * display-name object beside it, while the role this page's filter reads lives
 * on the roster it already loads. Match every identifier the row carries, then
 * fall back to the row's own object so an inline payload carrying a role still
 * resolves.
 */
function rosterEmployeeFor(rowEmployee) {
  const key = getEmployeeId(rowEmployee)
  if (key != null) {
    const found = employees.value.find(
      (emp) => String(emp.uuid) === String(key) || String(emp.id) === String(key),
    )
    if (found) return found
  }
  return rowEmployee && typeof rowEmployee === 'object' ? rowEmployee : null
}

const currentDate = ref(today)
const tempDateRange = ref({ from: '', to: '' })

// Audit trail dialog — snapshot of the row whose eye icon was clicked
const auditRecord = ref({})
const auditEmployeeName = ref('')
const auditPhoto = ref('')
const auditTimezone = ref('')

// ─── Date-range review ────────────────────────────────────────────────────────
// A span of days for (optionally) one employee, as an alternative to the
// day-at-a-time navigator. Held apart from `currentDate` so that leaving range
// mode drops the user back on the day they were looking at before.
const dateRangeActive = ref(false)
const dateRangeEmployee = ref(null)

const reviewingSingleEmployee = computed(() =>
  Boolean(dateRangeActive.value && dateRangeEmployee.value),
)

function isoDayLabel(iso) {
  if (!iso) return ''
  // Pin to local midnight — a bare YYYY-MM-DD parses as UTC and can shift a day
  const date = new Date(`${iso}T00:00:00`)
  if (isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const dateRangeSpanLabel = computed(() => {
  if (!dateRangeActive.value) return ''
  const { date_from: from, date_to: to } = filters.value
  return from === to ? isoDayLabel(from) : `${isoDayLabel(from)} – ${isoDayLabel(to)}`
})

const dateRangeEmployeeName = computed(() => {
  if (!dateRangeEmployee.value) return ''
  const match = employeeOptions.value.find(
    (o) => String(o.value) === String(dateRangeEmployee.value),
  )
  return match?.label ?? 'Selected employee'
})

// What the toolbar's single date control names: the day in day mode, the span
// while a range is being reviewed. The employee restates in the header and in
// the applied-filter chip, so it is not repeated in this narrow field.
const dateFieldLabel = computed(() =>
  dateRangeActive.value ? dateRangeSpanLabel.value : currentDate.value,
)

// The option values come from `emp.id || emp.uuid` while getEmployeeId() on a
// record prefers uuid, so a roster entry carrying both would compare unequal.
// Match against every id the record exposes rather than picking one.
// Every calendar month the span touches, as ['2026-07', '2026-08', …]. The
// attendance endpoint takes year and month in its path, so a span crossing a
// month boundary needs one request per month.
function monthsInRange(from, to) {
  const out = []
  let [year, month] = from.split('-').map(Number)
  const [endYear, endMonth] = to.split('-').map(Number)

  while (year < endYear || (year === endYear && month <= endMonth)) {
    out.push({ year: String(year), month: String(month).padStart(2, '0') })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return out
}

// Filter options
const siteOptions = ref([])
const costCenterOptions = ref([])
const employeeOptions = ref([])
const employeeSearch = ref('')
const searchRef = ref(null)

// Edit form
const editingRecord = ref(null)

// Add form
const newRecord = ref({
  employee: '',
  cost_center_id: '',
  date: '',
  time_in: '',
  time_out: '',
  source: 'admin',
  selected_assignment_id: null,
})

// Every attendance the employee already has on the day being added. This is
// what the Add dialog refuses against: a day that has already been clocked in
// and out must not take a second record, because payroll would then count it
// twice.
//
// `attendanceData` holds a whole month, so the date has to be part of the match
// — without it a record on any other day of the month would block this one.
const existingRecordsForNewRecord = computed(() => {
  if (!newRecord.value.employee || !newRecord.value.date) return []
  const employeeId = getEmployeeId(newRecord.value.employee)
  return attendanceData.value.filter((a) => {
    const aEmp = a.employee?.id ?? a.employee?.uuid ?? a.employee_uuid ?? a.employee
    if (String(aEmp) !== String(employeeId)) return false
    const recordDate = a.date || a.attendance_date || a.log_date
    return recordDate === newRecord.value.date
  })
})

// The same records keyed by the shift they were filed against, for the
// per-shift badges. The assignment id is read through getAssignmentId rather
// than `a.assignment_id` directly: the list endpoint nests it under
// `employee_assignment`, and reading the flat spelling alone left this list
// permanently empty, which is how a completed shift could be recorded twice in
// the first place.
const alreadyRecordedAssignments = computed(() =>
  existingRecordsForNewRecord.value.map(getAssignmentId).filter(Boolean),
)

// A subset of the above: shifts whose record already has both punches. Those are
// worked and done — the dialog says so rather than the vaguer "already recorded".
const alreadyCompletedAssignments = computed(() =>
  existingRecordsForNewRecord.value.filter(isRecordComplete).map(getAssignmentId).filter(Boolean),
)

// A count, not ids, so the dialog can still refuse a duplicate on a day whose
// records carry no assignment id at all — the case where nothing can be matched
// shift-by-shift and the per-shift badges have nothing to go on.
const completedRecordCount = computed(
  () => existingRecordsForNewRecord.value.filter(isRecordComplete).length,
)

// Shifts on the books for the day being added. A day is fully accounted for
// once its completed records cover every one of them. Zero means the schedule
// has not loaded (or does not exist), and a day with no schedule is refused
// separately below with its own message.
const shiftsScheduledForNewRecord = computed(() => employeeSchedule.value?.length ?? 0)

/**
 * Who is looking at this page, from the auth store.
 *
 * This used to be `JSON.parse(localStorage.getItem('user') || '{}')` at the top
 * level of setup. The `|| '{}'` guards a *missing* key, not a malformed one — so
 * a `user` value that would not parse threw during setup and blanked the whole
 * page, not just these two readings. It also re-derived `role === 'admin'`,
 * which the store already exposes as an `isAdmin` getter, from a second read of
 * the same key.
 *
 * Computed rather than resolved once, so both track a sign-in that completes
 * after this page is created.
 */
const authStore = useAuthStore()
const isAdmin = computed(() => authStore.isAdmin)
const createdBy = computed(() => authStore.user?.employee_uuid || null)

// ─── Timezone cache ──────────────────────────────────────────────────────────────
const employeeTimezoneCache = reactive({})
const fetchedEmployees = ref({})

function getTimezoneForEmployee(employee) {
  const empId = getEmployeeId(employee)
  if (!empId) return null
  if (employeeTimezoneCache[empId]) return employeeTimezoneCache[empId]
  if (typeof employee === 'object' && employee.timezone) {
    employeeTimezoneCache[empId] = employee.timezone
    return employee.timezone
  }
  const found = employees.value.find((e) => e.uuid === empId || e.id === empId)
  if (found?.timezone) {
    employeeTimezoneCache[empId] = found.timezone
    return found.timezone
  }
  return null
}

function triggerTimezoneFetch(data) {
  for (const row of data) {
    const empId = getEmployeeId(row.employee)
    if (!empId) continue
    if (employeeTimezoneCache[empId]) continue
    if (typeof row.employee === 'object' && row.employee.timezone) {
      employeeTimezoneCache[empId] = row.employee.timezone
      continue
    }
    const found = employees.value.find((e) => e.uuid === empId || e.id === empId)
    if (found?.timezone) {
      employeeTimezoneCache[empId] = found.timezone
      continue
    }
    queueTimezoneFetch(empId)
  }
}

// A browser allows about six concurrent connections per host. Firing an
// employee-detail request for everyone at once filled that queue with lookups,
// and the attendance requests behind them — the next month of a range, the next
// day — waited their turn. Four at a time keeps the timezone stamps arriving
// without ever being what the table is waiting on.
const MAX_CONCURRENT_TIMEZONE_FETCHES = 4
const timezoneQueue = []
let timezoneFetchesInFlight = 0

function queueTimezoneFetch(empId) {
  if (fetchedEmployees.value[empId]) return
  fetchedEmployees.value[empId] = true
  timezoneQueue.push(empId)
  pumpTimezoneQueue()
}

function pumpTimezoneQueue() {
  while (timezoneFetchesInFlight < MAX_CONCURRENT_TIMEZONE_FETCHES && timezoneQueue.length) {
    const empId = timezoneQueue.shift()
    timezoneFetchesInFlight += 1
    fetchEmployee(empId)
      .then((detail) => {
        if (detail?.timezone) employeeTimezoneCache[empId] = detail.timezone
      })
      .catch(() => {
        /* timezone fetch failed, will use browser timezone */
      })
      .finally(() => {
        timezoneFetchesInFlight -= 1
        pumpTimezoneQueue()
      })
  }
}

// ─── Computed ─────────────────────────────────────────────────────────────────
const filteredAttendanceRows = computed(() => {
  let data = attendanceData.value

  if (dateRangeActive.value) {
    // The endpoint returns whole months, so the span is trimmed here. Records
    // carry a plain YYYY-MM-DD `date`, which compares correctly as a string.
    const { date_from: from, date_to: to } = filters.value
    data = data.filter((row) => {
      const recordDate = row.date || row.attendance_date || row.log_date
      return recordDate && recordDate >= from && recordDate <= to
    })

    if (dateRangeEmployee.value) {
      data = data.filter((row) => rowMatchesEmployee(row, dateRangeEmployee.value))
    }
  } else if (currentDate.value) {
    data = data.filter((row) => {
      const recordDate = row.date || row.attendance_date || row.log_date
      return recordDate === currentDate.value
    })
  }
  if (employeeSearch.value && employeeSearch.value.trim()) {
    const term = employeeSearch.value.trim().toLowerCase()
    data = data.filter((row) => getEmployeeName(row.employee).toLowerCase().includes(term))
  }

  // A row whose group cannot be resolved is excluded while a group is selected —
  // "show me group A" should not fall back to including unknowns.
  if (payrollGroupFilter.value) {
    data = data.filter(
      (row) => String(rowPayoutGroupId(row) ?? '') === String(payrollGroupFilter.value),
    )
  }

  // Client-side, like the payout-group filter: the attendance endpoint has no
  // role param. An employee whose role cannot be read counts as a regular
  // employee, matching the Employees page's own role filter.
  if (roleFilter.value !== 'all') {
    const wantIntern = roleFilter.value === 'intern'
    data = data.filter((row) => isInternRole(rosterEmployeeFor(row.employee)) === wantIntern)
  }

  // The endpoint has already applied this one; doing it again costs a boolean per
  // row and is what makes the filter honest against a backend that ignores it,
  // which an unknown query param invites. A subset of what came back either way,
  // so the server's own totals are unaffected. "Unresolved only" is narrowed here
  // and only here — it is the one option the endpoint never sees, and applying it
  // over the loaded month is also what keeps an auto-closed record in view.
  if (issueFilter.value) {
    data = data.filter((row) => matchesIssueFilter(row, issueFilter.value))
  }
  return data
})

const filteredTotal = computed(() => filteredAttendanceRows.value.length)

const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredTotal.value / pagination.value.rowsPerPage)),
)

// Searching, picking a payout group or a shorter span can drop the row count
// below the page the reader is on, which would show them an empty table with no
// hint that the rows are behind them. Snap back to the last page that exists.
watch(totalPages, (max) => {
  if (pagination.value.page > max) pagination.value.page = max
})

// The rows actually handed to the table.
//
// Sliced here for both modes, because both hold the whole set in memory: a
// range covers whole months, and a single day is one month's response filtered
// down to a date. Day mode used to skip the slice on the assumption that the
// server had already paged, which left the pager drawing pages that all
// rendered the same rows — every record for the day, on every page.
//
// The per-row timezone stamp happens here rather than in filteredAttendanceRows
// so it only ever runs over one page of rows instead of the whole span.
// Records that cannot take a manual time because their shift is already
// accounted for by another, completed record. Resolved over the whole loaded
// month rather than over `filteredAttendanceRows`, so a search or a payout-group
// filter that happens to hide the completed record does not quietly unlock its
// duplicate.
const lockedShiftRecordIds = computed(() => getLockedShiftRecordIds(attendanceData.value))

function shiftLockReason(row) {
  const shift = getShiftName(row)
  return shift && shift !== '—'
    ? `${shift} already has a completed attendance for this day. Edit that record instead — times entered here would count the shift twice.`
    : 'This shift already has a completed attendance for this day. Edit that record instead — times entered here would count the shift twice.'
}

// The value a row sorts by for a given column. Kept as strings so the
// comparator stays one code path — dates and times are already ISO-ordered, and
// names and work types compare case-insensitively.
function sortValueFor(row, key) {
  switch (key) {
    case 'employee':
      return getEmployeeName(row.employee).toLowerCase()
    case 'date':
      return row.date || row.attendance_date || row.log_date || ''
    case 'work_type':
      return (row.work_type || '').toLowerCase()
    case 'shift_name':
      return (getShiftName(row) || '').toLowerCase()
    case 'time_in':
      return row.time_in || ''
    case 'time_out':
      return row.time_out || ''
    // Milliseconds, zero-padded so the string comparator orders durations
    // numerically — 2h09m and 11h30m compare as text the wrong way round. Read
    // through the same resolver the cell uses, so the column cannot sort by one
    // duration and display another, and left unrounded so two records that print
    // the same two decimals still order by the shift behind them. Rows with no
    // duration return '' and sink to the bottom like every other empty sort value.
    case 'duration': {
      const ms = attendanceDurationOf(row)
      if (ms == null) return ''
      return String(ms).padStart(12, '0')
    }
    default:
      return ''
  }
}

// Work, then Absent, then Leave, then Rest — the order this page is read in.
// The rank holds no matter which column is sorted or in which direction; the
// chosen sort orders rows inside each status block. A row with no recognisable
// work type sinks below Rest rather than being guessed into one of the blocks.
// Inside a block, rows missing the sorted column still sink in both directions,
// and Array#sort is stable, so ties keep the order the fetch returned them in.
// See `attendanceStatusRank`.
const sortedAttendanceRows = computed(() => {
  const key = sort.value.by
  const dir = sort.value.desc ? -1 : 1

  return [...filteredAttendanceRows.value].sort((a, b) => {
    const rank = attendanceStatusRank(a) - attendanceStatusRank(b)
    if (rank) return rank
    if (!key) return 0

    const av = sortValueFor(a, key)
    const bv = sortValueFor(b, key)
    if (!av && !bv) return 0
    if (!av) return 1
    if (!bv) return -1
    return av < bv ? -dir : av > bv ? dir : 0
  })
})

// The current page's rows, undecorated. Split out of `pagedRows` so the timezone
// prefetch below can watch what is on screen without also depending on the
// timezone cache those fetches fill — which would make the watcher retrigger
// itself on every arrival.
const visibleRows = computed(() => {
  const start = (pagination.value.page - 1) * pagination.value.rowsPerPage
  return sortedAttendanceRows.value.slice(start, start + pagination.value.rowsPerPage)
})

const pagedRows = computed(() => {
  const locked = lockedShiftRecordIds.value
  const leaveIndex = leaveTypeIndex.value

  return visibleRows.value.map((row) => {
    const isLocked = locked.has(row.id)
    return {
      ...row,
      _timezone: getTimezoneForEmployee(row.employee) || '',
      // Null on a row that is not a leave day, and equally on one whose leave
      // type the list cannot name — the two views fall back to work_type for
      // both, which is honest, since neither has a label to print.
      _leaveType: attendanceLeaveLabel(row, leaveIndex),
      _shiftLocked: isLocked,
      _shiftLockedReason: isLocked ? shiftLockReason(row) : '',
      // One record-level reading, shared by the table and the card list, from
      // the audit flag the row already carries.
      _location: attendanceLocationOf(row),
    }
  })
})

// Timezone stamps are resolved for the page being looked at, not for everything
// the fetch returned. A range covering three months of a whole company used to
// queue a lookup per person the moment the data landed — thousands of rows, one
// request each, none of them on screen. Paging or re-sorting picks up whoever is
// newly visible.
watch(
  () => visibleRows.value.map((row) => getEmployeeId(row.employee)).join(','),
  () => triggerTimezoneFetch(visibleRows.value),
  { immediate: true },
)

// ─── Header + filters ─────────────────────────────────────────────────────────
const dateSummary = computed(() => {
  if (dateRangeActive.value) {
    return dateRangeEmployeeName.value
      ? `${dateRangeEmployeeName.value} · ${dateRangeSpanLabel.value}`
      : dateRangeSpanLabel.value
  }
  if (!currentDate.value) return ''
  // Parsed as parts rather than `new Date(string)` so the label is not shifted a
  // day by the browser treating a bare date as UTC midnight.
  const [y, m, d] = currentDate.value.split('-').map(Number)
  const label = new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return currentDate.value === today ? `Today · ${label}` : label
})

/** Everything narrowing the list beyond the chosen day, each removable. */
const activeFilters = computed(() => {
  const out = []
  if (dateRangeActive.value) {
    out.push({ key: 'dateRange', label: dateRangeSpanLabel.value })
    if (dateRangeEmployee.value) {
      out.push({ key: 'dateRangeEmployee', label: dateRangeEmployeeName.value })
    }
  }
  if (employeeSearch.value?.trim()) {
    out.push({ key: 'search', label: `“${employeeSearch.value.trim()}”` })
  }
  if (payrollGroupFilter.value) {
    const group = payrollGroupOptions.value.find((g) => g.value === payrollGroupFilter.value)
    out.push({ key: 'payrollGroup', label: group?.label ?? 'Payout group' })
  }
  if (issueFilter.value) {
    // Labelled from the option list rather than the raw value, so the chip reads
    // the way the select did — and so "issue=all" never surfaces as a chip
    // claiming it means "everything". It also means the local "Unresolved only"
    // option gets its chip from the same place, with no separate key to clear.
    const option = ATTENDANCE_ISSUE_FILTERS.find((f) => f.value === issueFilter.value)
    out.push({ key: 'issue', label: option?.label ?? 'Issues' })
  }
  if (roleFilter.value !== 'all') {
    const option = ATTENDANCE_ROLE_FILTERS.find((f) => f.value === roleFilter.value)
    out.push({ key: 'role', label: option?.label ?? 'Role' })
  }
  // Not a narrowing filter like the rest of this list — it widens it. It still
  // gets a chip: the footer count speaks for whatever set is loaded, so a
  // widened set nobody disclosed would read as the normal number of records.
  if (includeUnassigned.value) {
    out.push({ key: 'includeUnassigned', label: 'Unassigned included' })
  }
  return out
})

function clearFilter(key) {
  if (key === 'search') employeeSearch.value = ''
  if (key === 'payrollGroup') payrollGroupFilter.value = null
  // The watchers on includeUnassigned and issueFilter refetch, so there is
  // nothing to call here.
  if (key === 'includeUnassigned') includeUnassigned.value = false
  if (key === 'issue') issueFilter.value = null
  if (key === 'role') roleFilter.value = 'all'
  // Dropping the span leaves range mode entirely; dropping just the employee
  // widens the same span to everyone, which needs no refetch — the months are
  // already loaded and filteredAttendanceRows re-runs on its own.
  if (key === 'dateRange') exitDateRange()
  if (key === 'dateRangeEmployee') dateRangeEmployee.value = null
}

// "/" focuses search, matching the Employees page. Ignored while the user is
// already typing somewhere, so it never swallows a literal slash.
function onGlobalKey(e) {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  e.preventDefault()
  searchRef.value?.focus()
}

onMounted(() => window.addEventListener('keydown', onGlobalKey))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKey))

// ─── Date navigation ──────────────────────────────────────────────────────────
// Both steppers go through `shiftIso` rather than `new Date(iso)`. A bare
// YYYY-MM-DD parses as UTC midnight, so reading its local fields reports the
// previous day anywhere west of Greenwich.
function goToPreviousDay() {
  onDateNavChange(shiftIso(currentDate.value, -1))
}

function goToNextDay() {
  onDateNavChange(shiftIso(currentDate.value, 1))
}

function onDateNavChange(val) {
  if (!val) return
  currentDate.value = val
  filters.value.date_from = val
  filters.value.date_to = val
  pagination.value.page = 1
  fetchAttendanceData()
}

// Jumping back to today was previously only reachable through "Clear All",
// which also dropped the cost-centre filter as a side effect.
function goToToday() {
  onDateNavChange(today)
}

// ─── Selfie viewer ────────────────────────────────────────────────────────────
function viewSelfie(imageUrl, title) {
  selectedSelfie.value = imageUrl
  selfieDialogTitle.value = `${title} Selfie`
  showSelfieDialog.value = true
}

// ─── Schedule ─────────────────────────────────────────────────────────────────
// Changing the employee or the date mid-request leaves the previous answer in
// the air; it must not land on the new pair. Its `finally` is why this matters
// even when the list is discarded: it used to clear `loadingSchedule` early,
// which put the dialog back into a state it could read as "nothing scheduled".
const scheduleRequest = createRequestToken()

/**
 * Every id the selected employee answers to, from the roster.
 *
 * The dialog holds the uuid its employee select stores; the schedule endpoints
 * name the same person by a numeric id on some payloads. The lookup has to be
 * handed both or it can match nobody and return an empty day — which is how a
 * rest day's assignment id went missing and the punch came out unassigned.
 */
function scheduleEmployeeKeys(employeeKey) {
  const found = employees.value.find(
    (emp) => String(emp.uuid) === String(employeeKey) || String(emp.id) === String(employeeKey),
  )
  return [employeeKey, found?.uuid, found?.id, found?.employee_id].filter((key) => key != null)
}

async function fetchEmployeeSchedule(employeeId, date) {
  if (!employeeId || !date) return

  const token = scheduleRequest.next()
  const isCurrent = () => scheduleRequest.isCurrent(token)

  loadingSchedule.value = true
  scheduleError.value = null
  scheduleChecked.value = false
  employeeSchedule.value = null

  try {
    const schedulesList = await fetchScheduleFromComposable(
      employeeId,
      date,
      scheduleEmployeeKeys(employeeId),
    )
    if (!isCurrent()) return

    if (schedulesList && schedulesList.length > 0) {
      const sortedList = sortShiftsByStart(schedulesList)
      employeeSchedule.value = sortedList.map((s) => ({
        employee_id: s.employee_id,
        employee_name: s.employee_name,
        position: s.position_name,
        site: s.site_name,
        date: s.schedule_date,
        shift_start: s.start_time ? formatScheduleTime(s.start_time) : '',
        shift_end: s.end_time ? formatScheduleTime(s.end_time) : '',
        status: s.status,
        is_off: s.is_off === true || s.is_day_off === true || s.status === 'day_off',
        // Off shifts (day-offs) carry their assignment id under the same
        // fallback chain as attendance records — use getAssignmentId so an id
        // nested under employee_assignment.id or employee_assignment.schedule.id
        // isn't missed. Without it the backend rejects time_in/time_out with
        // "assignment_id is required when using time_in/time_out."
        //
        // `s.id` last: the per-date route answers with `TodayScheduleEmployee`,
        // whose integer `id` *is* the assignment — it carries no `schedule_id`,
        // while the endpoint's sibling serializer names an assignment `id` and
        // its schedule `schedule_id`. Leaving it out meant the dialog saw no
        // assignment at all on an ordinary working shift, so every Add was
        // filed unassigned.
        assignment_id: getAssignmentId(s) ?? s?.id ?? null,
      }))
    } else {
      employeeSchedule.value = null
    }
  } catch (error) {
    if (!isCurrent()) return
    scheduleError.value = extractErrorMessage(error, 'Failed to load schedule')
    employeeSchedule.value = null
  } finally {
    if (isCurrent()) {
      loadingSchedule.value = false
      scheduleChecked.value = true
    }
  }
}

async function hasScheduleForEmployeeDate(employeeId, date) {
  try {
    const schedules = await fetchScheduleFromComposable(
      employeeId,
      date,
      scheduleEmployeeKeys(employeeId),
    )
    return schedules && schedules.length > 0
  } catch {
    return false
  }
}

// ─── Data fetching ────────────────────────────────────────────────────────────
// Stamped on each fetch so a superseded one cannot publish over its successor.
// Changing the range while the previous span's months are still in the air used
// to be a race decided by whichever server response happened to land last.
let fetchToken = 0

async function fetchAttendanceData(params = {}) {
  const token = ++fetchToken
  const isCurrent = () => token === fetchToken

  try {
    // No page/limit, in either mode. The endpoint is keyed by year/month, and
    // day mode narrows that month down to one date client-side (see
    // filteredAttendanceRows), so a server-side page would be a slice of the
    // *month*: the rows for the selected day would arrive scattered across
    // pages, and asking for page 2 could return a page holding none of them.
    // Both modes therefore fetch the month and paginate locally.
    // Absent rather than `false` when off: `paramsKey` drops undefined/null/''
    // (useAttendance.js), so the off state keys and caches exactly as it does
    // today and flipping the toggle never throws away a month already in hand.
    const unassignedParams = includeUnassigned.value ? { include_unassigned: true } : {}
    // Same reasoning, and the same absence: 'all' is a real request for either
    // flag, so it goes up, but an unused filter sends nothing at all rather than
    // `issue=` — paramsKey drops only undefined/null/'' , and a changed key would
    // mean the unfiltered month no longer shares its cache entry. "Unresolved
    // only" resolves to null here for the same two reasons: the endpoint cannot
    // narrow on it, and it must share the All-records entry.
    const issueValue = serverIssueParam(issueFilter.value)
    const issueParams = issueValue ? { issue: issueValue } : {}

    const extraParams = {
      ...(filters.value.cost_center ? { cost_center: filters.value.cost_center } : {}),
      ...unassignedParams,
      ...issueParams,
      ...params,
    }

    if (dateRangeActive.value) {
      const { date_from: from, date_to: to } = filters.value
      const months = monthsInRange(from, to)

      // No page/limit here: the span is narrowed client-side, so a server-side
      // page would silently clip days off the end of each month.
      //
      // The employee goes up as well. Reviewing one person over a fortnight was
      // still downloading every punch the whole company made across the months
      // it touched, which is the bulk of what makes a range slow. `loadMonth`
      // works out for itself whether the endpoint honours it and stops sending
      // it if not, so the rows are still narrowed client-side below either way.
      // The unassigned flag and the issue filter go up here too, unlike the
      // payout-group filter: they are plain query params and cost nothing extra,
      // so a range shows exactly the records a single day does.
      const rangeParams = {
        ...(filters.value.cost_center ? { cost_center: filters.value.cost_center } : {}),
        ...unassignedParams,
        ...issueParams,
        ...(dateRangeEmployee.value ? { employee: dateRangeEmployee.value } : {}),
        ...params,
      }

      // The same record can't arrive twice, but months are fetched independently
      // and a boundary record showing up in both would render as a duplicate.
      const collected = []
      const seen = new Set()

      // One request per calendar month the span touches — the endpoint keys off
      // year/month in its path — issued together rather than in sequence, and
      // published as each one lands rather than only once the slowest has. A
      // span crossing several months used to sit blank for the whole round trip
      // even though the first month back usually holds rows the reader can
      // already work with. `commit: false` keeps each month from publishing
      // itself, so what reaches the table is always the assembled span.
      await Promise.all(
        months.map(({ year, month }) =>
          fetchAttendance(year, month, rangeParams, { commit: false }).then((rows) => {
            for (const row of rows ?? []) {
              const key = row.id ?? JSON.stringify(row)
              if (seen.has(key)) continue
              seen.add(key)
              collected.push(row)
            }
            if (isCurrent()) attendanceData.value = collected.slice()
          }),
        ),
      )

      if (!isCurrent()) return

      // filteredAttendanceRows trims to the span and employee, so the API's own
      // month totals would overstate the footer count.
      const inRange = filteredAttendanceRows.value
      pagination.value.rowsNumber = inRange.length

      if (inRange.length === 0) {
        showErrorNotification('No attendance records found for this range.')
      }
      notifyLoaded('Attendance', inRange.length)
      reportLeaveCoverage()
      return
    }

    let { data, total } = await fetchAttendanceByDate(currentDate.value, extraParams)

    // A count larger than the rows delivered means the endpoint answered with a
    // paginated slice of the month rather than the month itself. Since the day
    // is picked out of that response locally, a slice would hide every record
    // that fell outside it — so ask once more for the whole set. `limit` and
    // `page_size` between them cover both of DRF's paginator styles, and either
    // one is ignored as an unknown query param by the other, so the retry is
    // safe whichever the backend uses. Costs nothing in the common case, where
    // the first response already carried everything.
    if (total > data.length) {
      const full = await fetchAttendanceByDate(currentDate.value, {
        ...extraParams,
        limit: total,
        page_size: total,
      })
      if (full.data.length > data.length) data = full.data
    }

    if (!isCurrent()) return

    attendanceData.value = [...data]
    // The API's count is for the whole month; the footer speaks for the day.
    pagination.value.rowsNumber = filteredAttendanceRows.value.length

    const dateFilteredCount = data.filter((row) => {
      const recordDate = row.date || row.attendance_date || row.log_date
      return recordDate === currentDate.value
    }).length

    if (dateFilteredCount === 0) {
      showErrorNotification('No attendance records found for this date.')
    }
    notifyLoaded('Attendance', dateFilteredCount)
    reportLeaveCoverage()
  } catch (error) {
    if (!isCurrent()) return
    showErrorNotification(extractErrorMessage(error, 'Failed to load attendance data'))
    attendanceData.value = []
  }
}

async function fetchSites() {
  filtersInFlight.value += 1
  try {
    await fetchSitesApi()
    siteOptions.value = rawSites.value.map((site) => ({
      label: site.name || site.site_name || site.title || `Site ${site.id}`,
      value: site.id || site.site_id || site.uuid,
      site,
    }))
  } catch (error) {
    showErrorNotification(extractErrorMessage(error, 'Failed to load sites'))
    siteOptions.value = []
  } finally {
    filtersInFlight.value -= 1
  }
}

async function fetchCostCenters() {
  try {
    await fetchCostCentersApi()
    costCenterOptions.value = rawCostCenters.value.map((cc) => ({
      label: cc.name || `Cost Center ${cc.id}`,
      value: cc.id,
      costCenter: cc,
    }))
  } catch {
    costCenterOptions.value = []
  }
}

async function fetchEmployeeDetails() {
  filtersInFlight.value += 1
  try {
    // The resolved rows, not `employees.value`. Two callers sharing one in-flight
    // request left the ref of whichever one joined late unset, so the dropdown
    // was built from an empty list often enough to look random.
    const list = await fetchEmployees()
    employeeOptions.value = list
      .map((emp) => ({
        label: getEmployeeName(emp) || 'Unknown Employee',
        value: emp.uuid || emp.id,
        employee: emp,
      }))
      .filter((opt) => opt.label !== 'Unknown Employee')

    if (employeeOptions.value.length === 0) {
      showErrorNotification('No employees found. Please add employees first.')
    }
  } catch (error) {
    showErrorNotification(extractErrorMessage(error, 'Failed to load employees'))
    employeeOptions.value = []
  } finally {
    filtersInFlight.value -= 1
  }
}

// ─── Submit attendance (add) ──────────────────────────────────────────────────
async function submitAttendance(record) {
  if (creating.value) return

  if (!record.employee) {
    showErrorNotification('Please select an employee')
    return
  }
  if (!record.time_in) {
    showErrorNotification('Please enter a time in')
    return
  }

  // The dialog already disables Save for this, but the check belongs on the
  // submit path too — it is the last point before the POST. Same rule: a shift
  // clocked in and out is finished, and a second record for it makes payroll
  // count the day twice.
  if (
    shiftsScheduledForNewRecord.value > 0 &&
    completedRecordCount.value >= shiftsScheduledForNewRecord.value
  ) {
    showErrorNotification(
      shiftsScheduledForNewRecord.value > 1
        ? 'Every shift scheduled for this day already has a completed attendance. Edit the existing records instead.'
        : 'This employee already has an attendance with a time in and time out on this day. Edit the existing record instead.',
    )
    return
  }

  const targetAssignment = record.selected_assignment_id
  if (targetAssignment != null && alreadyRecordedAssignments.value.includes(targetAssignment)) {
    showErrorNotification(
      alreadyCompletedAssignments.value.includes(targetAssignment)
        ? 'That shift already has a completed attendance for this day. Edit the existing record instead.'
        : 'That shift already has an attendance record for this day. Edit the existing record instead.',
    )
    return
  }

  const employeeId = getEmployeeId(record.employee)
  const selectedEmp = employees.value.find(
    (emp) => emp.id === employeeId || emp.uuid === employeeId,
  )
  const empTimezone = selectedEmp?.timezone || employeeTimezoneCache[employeeId]

  const timeIn = new Date(toUTC(record.date, record.time_in, empTimezone))
  let timeOut = null
  if (record.time_out) {
    timeOut = new Date(toUTC(record.date, record.time_out, empTimezone))
    if (timeOut <= timeIn) timeOut.setDate(timeOut.getDate() + 1)
  }

  /*
  // Gated off: the admin wants attendance to save even when no shift exists
  // for this employee on this date.
  if (
    record.date &&
    (!employeeSchedule.value || employeeSchedule.value.length === 0) &&
    !loadingSchedule.value
  ) {
    // Nothing to decide — the punch cannot be added until a shift exists — so this
    // is an alert with one button rather than a confirm. It carries the shared
    // chrome so it does not read as a different dialog from every other notice
    // on this page. See `ConfirmDialog` at the end of the template.
    shiftNotice.value = buildNotice({
      title: 'No shift on this day',
      message:
        'Attendance is recorded against a scheduled shift, so this employee needs one for this date before a punch can be added.',
    })
    return
  }
  */

  creating.value = true

  let recordId = null

  try {
    if (!selectedEmp) {
      showErrorNotification('Employee not found.')
      return
    }

    const employeeUUID = selectedEmp.uuid || selectedEmp.id
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!employeeUUID || !uuidRegex.test(employeeUUID)) {
      showErrorNotification('Invalid employee ID format.')
      return
    }

    if (!createdBy.value) {
      showErrorNotification('User not authenticated. Please log in again.')
      return
    }

    const payload = {
      employee_id: employeeUUID,
      time_in: timeIn.toISOString(),
      source: 'manual',
      connectivity: 'online',
      created_by: createdBy.value,
      ...(record.selected_assignment_id != null && {
        assignment_id: Number(record.selected_assignment_id),
      }),
      // No `duration` is sent: it is the server's figure, computed from the
      // punches it stores and net of the unpaid break. Sending our own left the
      // field holding whatever this page guessed — and a formatted "8h 30m"
      // string where the serializer expects a number — so every record an admin
      // touched stopped agreeing with its own hours. The refetch below reads
      // back what the server worked out.
      ...(timeOut && {
        time_out: timeOut.toISOString(),
      }),
    }

    const result = await logAttendance(payload)
    recordId = result?.id ?? result?.data?.id

    // A record saved with no shift is still a record, but the list only carries
    // one when the unassigned rows are asked for (see `includeUnassigned`), so a
    // success toast on its own would announce a row the reader cannot see. What
    // was sent is the reliable signal — the day-off lookup is what lets a rest
    // day send an id at all, so no selected assignment means none went up. The
    // response is read too, so a backend that attached one anyway is not
    // reported as missing.
    const createdRecord = result?.data ?? result
    const filedWithoutShift =
      record.selected_assignment_id == null && getAssignmentId(createdRecord) == null

    if (filedWithoutShift) {
      // Turning the filter on is what refetches the list (watch on
      // `includeUnassigned`), so the fetch below only runs when it was already
      // on and the watcher has nothing to fire for.
      const revealsRow = !includeUnassigned.value
      if (revealsRow) includeUnassigned.value = true

      showWarningNotification(
        revealsRow
          ? 'Attendance saved without a shift — it is filed as unassigned. The Unassigned filter is now on.'
          : 'Attendance saved without a shift — it is filed as unassigned. The Unassigned filter is already on.',
      )
      closeAddDialog()
      if (!revealsRow) await fetchAttendanceData()
      return
    }

    showSuccessNotification('Attendance recorded successfully!')
    closeAddDialog()
    await fetchAttendanceData()
  } catch (error) {
    if (recordId != null) {
      try {
        await api.delete(`${BASE}/attendance/log/${companyId.value}/${recordId}/`)
        invalidateAttendanceCache()
      } catch {
        /* rollback failure is non-critical */
      }
    }
    showErrorNotification(extractErrorMessage(error, 'Failed to record attendance'))
  } finally {
    creating.value = false
  }
}

// ─── Inline time edit ─────────────────────────────────────────────────────────
async function openInlineEdit(row, field) {
  // The cell renders as a lock rather than a pencil in this case, so reaching
  // here means the row was opened some other way. Refuse it anyway — this is the
  // one place every time edit funnels through.
  if (lockedShiftRecordIds.value.has(row.id)) {
    showErrorNotification(shiftLockReason(row))
    return
  }

  const employeeId = getEmployeeId(row.employee)
  // A weekend punch is worked without a scheduled shift behind it (rest-day
  // work), and this is a correction to a record that already exists — the
  // schedule only stops a *new* punch being filed against nothing. Weekdays
  // keep the guard; Saturday/Sunday bypass it.
  if (!isWeekendIso(row.date) && !(await hasScheduleForEmployeeDate(employeeId, row.date))) {
    shiftNotice.value = buildNotice({
      title: 'No shift on this day',
      message:
        'Attendance is recorded against a scheduled shift, so this employee needs one for this date before a punch can be edited.',
    })
    return
  }
  const currentValue = field === 'time_in' ? row.time_in : row.time_out
  inlineEdit.value = {
    record: row,
    field,
    value: formatTimeForInput(currentValue, getTimezoneForEmployee(row.employee)),
    date: row.date,
    employeeName: getEmployeeName(row.employee),
    saving: false,
  }
  showInlineEditDialog.value = true
}

function closeInlineEdit() {
  showInlineEditDialog.value = false
  inlineEdit.value = {
    record: null,
    field: '',
    value: '',
    date: '',
    employeeName: '',
    saving: false,
  }
}

/**
 * Did the record actually land on the punch we sent?
 *
 * Compared to the minute, because that is all the editor can express: the
 * server keeps the seconds it already had (or stamps its own), so an
 * equality test on the ISO strings would call a stored edit a failure.
 * Reads whatever the last refetch published, so call this after one.
 */
function punchLandedAsSent(recordId, field, sentTimestamp) {
  const stored = (attendanceData.value || []).find((row) => row?.id === recordId)
  if (!stored || !sentTimestamp) return false
  const storedAt = new Date(stored[field] || 0).getTime()
  const sentAt = new Date(sentTimestamp).getTime()
  if (isNaN(storedAt) || isNaN(sentAt)) return false
  return Math.floor(storedAt / 60000) === Math.floor(sentAt / 60000)
}

async function saveInlineEdit() {
  if (!inlineEdit.value.value || !inlineEdit.value.record) return

  inlineEdit.value.saving = true
  try {
    const record = inlineEdit.value.record
    const field = inlineEdit.value.field
    const date = record.date
    const empTimezone = getTimezoneForEmployee(record.employee)
    let newTimestamp = toUTC(date, inlineEdit.value.value, empTimezone)

    const existingTimeIn = field === 'time_in' ? newTimestamp : record.time_in
    const existingTimeOut = field === 'time_out' ? newTimestamp : record.time_out

    let timeOutTimestamp = existingTimeOut
    if (existingTimeIn && existingTimeOut) {
      const tIn = new Date(existingTimeIn)
      let tOut = new Date(existingTimeOut)
      if (tOut <= tIn) {
        tOut.setDate(tOut.getDate() + 1)
        timeOutTimestamp = tOut.toISOString()
      }
    }

    const label = field === 'time_in' ? 'Time In' : 'Time Out'
    const sentTimestamp = field === 'time_in' ? existingTimeIn : timeOutTimestamp

    try {
      await updateAttendanceApi(record.id, {
        time_in: existingTimeIn,
        time_out: timeOutTimestamp,
        source: record.source || 'admin',
      })
    } catch (error) {
      // `attendance/log-update/` can save the punch and *then* fail — a 500
      // has been observed arriving with the new time already stored. Reporting
      // that as a flat failure says the opposite of what happened and leaves
      // the stale time on screen until the reader reloads, so ask the server
      // what it actually holds before deciding which message to raise. The
      // error is still surfaced when the write genuinely did not land.
      await fetchAttendanceData()
      if (punchLandedAsSent(record.id, field, sentTimestamp)) {
        showWarningNotification(
          `${label} was saved, but the server reported an error while finishing the update.`,
        )
      } else {
        showErrorNotification(extractErrorMessage(error, 'Failed to update'))
      }
      closeInlineEdit()
      return
    }

    showSuccessNotification(`${label} updated successfully`)
    closeInlineEdit()
    await fetchAttendanceData()
  } catch (error) {
    // Anything reaching here failed before the write was sent, so the rows on
    // screen are still current and no refetch is owed.
    showErrorNotification(extractErrorMessage(error, 'Failed to update'))
  } finally {
    inlineEdit.value.saving = false
  }
}

// ─── Update attendance (edit dialog) ─────────────────────────────────────────
async function updateAttendance(record) {
  if (!record) return

  updating.value = true
  try {
    const selectedEmp = employees.value.find(
      (emp) =>
        emp.id === record.employee ||
        emp.uuid === record.employee ||
        (typeof record.employee === 'object' &&
          (emp.id === record.employee.id || emp.uuid === record.employee.uuid)),
    )

    if (!selectedEmp) {
      showErrorNotification('Employee not found.')
      return
    }

    const empTimezone =
      selectedEmp?.timezone || employeeTimezoneCache[getEmployeeId(record.employee)]

    let timeInTimestamp = null
    let timeOutTimestamp = null

    if (record.time_in) {
      timeInTimestamp = toUTC(record.date, record.time_in, empTimezone)
    }

    if (record.time_out) {
      let timeOutDate = new Date(toUTC(record.date, record.time_out, empTimezone))
      if (record.time_in && timeOutDate <= new Date(timeInTimestamp)) {
        timeOutDate.setDate(timeOutDate.getDate() + 1)
      }
      timeOutTimestamp = timeOutDate.toISOString()
    }

    await updateAttendanceApi(record.id, {
      time_in: timeInTimestamp,
      time_out: timeOutTimestamp,
      time_in_source: record.time_in_source || record.source || 'admin',
      time_out_source: record.time_out_source || record.source || 'admin',
      source: record.source || 'admin',
      ...(record.cost_center_id != null && { cost_center: record.cost_center_id }),
    })

    showSuccessNotification('Attendance updated successfully')
    showEditDialog.value = false
    await fetchAttendanceData()
  } catch (error) {
    const msg =
      error.response?.status === 404
        ? 'Update endpoint not found. Please check the API documentation.'
        : extractErrorMessage(error, 'Failed to update attendance')
    showErrorNotification(msg)
  } finally {
    updating.value = false
  }
}

// ─── Dialog handlers ──────────────────────────────────────────────────────────
function openAddDialog() {
  newRecord.value = {
    employee: '',
    cost_center_id: '',
    date: currentDate.value || today,
    // No default on either punch. A prefilled time is a guess an admin has to
    // read and consciously overwrite rather than an absence they have to notice
    // — so a forgotten Time In is caught by the `Required` rule and the disabled
    // Save, where a wrong one is filed as fact.
    time_in: '',
    time_out: '',
    source: 'admin',
    selected_assignment_id: null,
  }
  employeeSchedule.value = null
  scheduleError.value = null
  scheduleChecked.value = false
  loadingSchedule.value = false
  showAddDialog.value = true
}

function closeAddDialog() {
  showAddDialog.value = false
  newRecord.value = {
    employee: '',
    cost_center_id: '',
    date: '',
    time_in: '',
    time_out: '',
    source: 'admin',
    selected_assignment_id: null,
  }
  employeeSchedule.value = null
  scheduleError.value = null
  scheduleChecked.value = false
  loadingSchedule.value = false
}

// ─── Filters ──────────────────────────────────────────────────────────────────
// Clears the search, payout-group and unassigned filters too, not just the date —
// this backs both the toolbar's "Clear all" and the empty state's "Clear
// filters", and leaving any of them set would make those actions look broken.
function clearAllFilters() {
  filters.value = { date_from: today, date_to: today, cost_center: '' }
  employeeSearch.value = ''
  payrollGroupFilter.value = null
  includeUnassigned.value = false
  issueFilter.value = null
  roleFilter.value = 'all'
  dateRangeActive.value = false
  dateRangeEmployee.value = null
  currentDate.value = today
  pagination.value.page = 1
  fetchAttendanceData()
}

// One picker for both kinds of date choice. Opening it seeds the current
// selection so Apply works without re-picking the day already on screen.
function openDatePicker() {
  tempDateRange.value = dateRangeActive.value
    ? { from: filters.value.date_from, to: filters.value.date_to }
    : { from: currentDate.value, to: currentDate.value }
  showDatePicker.value = true
}

/**
 * Apply whatever the picker returned — one day or a span.
 *
 * A single day with no employee override is the ordinary day view: the
 * navigator, Today and the payout-group filter all stay usable. A span, or a
 * day pinned to one employee, is the existing range review.
 */
function applyDateSelection(selection) {
  const rawFrom = selection?.from
  const rawTo = selection?.to || rawFrom
  if (!rawFrom || !rawTo) {
    showDatePicker.value = false
    return
  }

  // Guard against an inverted span; the picker cannot produce one, but the
  // payload is a plain object either way.
  const from = rawFrom <= rawTo ? rawFrom : rawTo
  const to = rawFrom <= rawTo ? rawTo : rawFrom
  const employee = selection.employee ?? null

  showDatePicker.value = false
  pagination.value.page = 1

  filters.value.date_from = from
  filters.value.date_to = to

  if (from === to && !employee) {
    currentDate.value = from
    dateRangeActive.value = false
    dateRangeEmployee.value = null
    fetchAttendanceData()
    return
  }

  dateRangeEmployee.value = employee
  dateRangeActive.value = true

  // Cleared rather than merely disabled — a filter that still narrows the table
  // while its control is greyed out is the worst of both.
  payrollGroupFilter.value = null

  fetchAttendanceData()
}

// Back to the single day the navigator was last on
function exitDateRange() {
  dateRangeActive.value = false
  dateRangeEmployee.value = null
  filters.value.date_from = currentDate.value
  filters.value.date_to = currentDate.value
  pagination.value.page = 1
  fetchAttendanceData()
}

// Who the add dialog may pick from — a non-admin recording attendance is held to
// the site they picked. Derived rather than assigned: this used to be a QSelect
// `@filter` handler that rewrote `employeeOptions` in place, and since the same
// array is handed to the date-range picker, the site narrowing (and anything
// typed into the add dialog's search) stayed applied and showed up over there as
// a dropdown with a couple of names in it. Matching text is filtered inside each
// dialog now; the page only decides eligibility.
//
// Terminated employees are excluded from *this* picker only: a new attendance
// record filed against someone who has left would be reviewed and paid out
// wrongly. The date-range picker keeps them, because reviewing a former
// employee's final days is exactly what that filter is for.
const addDialogEmployeeOptions = computed(() => {
  const siteId = newRecord.value.site_id
  const assignableOptions = employeeOptions.value.filter((option) => !isTerminated(option.employee))
  if (isAdmin.value || !siteId) return assignableOptions

  return assignableOptions.filter((option) => {
    const employee = option.employee ?? {}
    const employeeSiteId = employee.site_id || employee.siteId || employee.site
    return employeeSiteId && Number(employeeSiteId) === Number(siteId)
  })
})

// Both modes page over rows that are already in memory and pagedRows slices
// them, so turning a page is instant and neither handler refetches. Day mode
// used to, which spent a round trip to redisplay the records it already held.
function onPageChange(newPage) {
  pagination.value.page = newPage
}

function onRowsPerPageChange(newSize) {
  pagination.value.rowsPerPage = newSize
  pagination.value.page = 1
}

// Back to page 1 on every sort change — the point of sorting is to see what now
// ranks first, and staying on page 3 hides it.
function onSortChange({ sortBy, descending }) {
  sort.value = { by: sortBy || '', desc: Boolean(descending) }
  pagination.value.page = 1
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Thin wrappers that bind the shared accessors to this page's employee roster.
const getEmployeeName = (employee) => getEmployeeNameFor(employee, employees.value)
const getEmployeePhoto = (employee) => getEmployeePhotoFor(employee, employees.value)

function viewEmployeePhoto(employee) {
  if (!employee) return
  selectedEmployeeName.value = getEmployeeName(employee)
  selectedEmployeePhoto.value = getEmployeePhoto(employee)
  showEmployeePhotoDialog.value = true
}

// ─── Audit trail ──────────────────────────────────────────────────────────────
// The row is snapshotted rather than referenced: a refetch while the dialog is
// open would otherwise swap the record out from under it, or blank it entirely.
function openAuditTrail(row) {
  if (!row) return
  auditRecord.value = { ...row }
  auditEmployeeName.value = getEmployeeName(row.employee)
  auditPhoto.value = getEmployeePhoto(row.employee) || ''
  auditTimezone.value = row._timezone || getTimezoneForEmployee(row.employee) || ''
  showAuditDialog.value = true
}

// The dialog writes the acknowledgement itself; the rows are this page's to
// refresh. Its snapshot is re-synced from the reloaded set afterwards so the
// acknowledgement's author and stamp come from the server rather than being
// assumed here — and so the table's Audit column agrees with the open dialog.
async function onAuditAcknowledged(recordId) {
  await fetchAttendanceData()

  const id = recordId ?? auditRecord.value?.id
  if (!id) return

  const fresh = attendanceData.value.find(
    (row) => String(row?.id) === String(id) || String(row?.uuid) === String(id),
  )
  if (fresh) auditRecord.value = { ...auditRecord.value, ...fresh }
}

/**
 * A punch as the value `QTime` works in.
 *
 * Deliberately 24h whatever the company's `time_format` says. `AttendanceTimeField`
 * emits 24h `HH:mm` and `toUTC()` reads it back the same way, so printing 12h
 * here would put "06:00" in a field holding 6:00 PM — the admin would save the
 * wrong punch by opening the editor. `time_format` governs what is *shown*, and
 * the field shows it; it never governs what is parsed.
 */
function formatTimeForInput(dateTimeString, timezone) {
  if (!dateTimeString) return ''
  return formatInTimezone(dateTimeString, timezone, '24h')
}

/**
 * A shift's own start/end time, printed the company's way.
 *
 * Unlike a punch this is wall-clock local to the shift — `HH:mm` with no offset
 * and nothing to convert — so `formatClockTime` builds it by placing those
 * numbers on a fixed date rather than going through the timezone formatter,
 * which would move them.
 */
function formatScheduleTime(timeString) {
  const clock = formatClockTime(timeString, timeFormat.value)
  if (clock) return clock
  try {
    const date = new Date(timeString)
    if (isNaN(date.getTime())) return timeString
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      ...clockTimeOptions(timeFormat.value),
    })
  } catch {
    return timeString
  }
}

// ─── Notifications ────────────────────────────────────────────────────────────
function showSuccessNotification(message) {
  toast.success(message, { timeout: 3000 })
}

function showErrorNotification(message) {
  toast.error(message, { timeout: 5000 })
}

function showWarningNotification(message) {
  toast.warning(message, { timeout: 6000 })
}

// ─── Watchers ─────────────────────────────────────────────────────────────────
// Payout groups feed the toolbar select, leave types label the rows and the
// labor-rule settings decide how every clock time is printed, so all three load
// with the page. Gated on companyId because each fetch returns empty — or the
// 12h default — without one, and does so silently.
watch(
  companyId,
  (id) => {
    // The report belongs to one workspace: another company's rows answer a
    // different question, and the composable has already dropped this one's types.
    leaveCoverageReported = false
    if (id) {
      fetchPayrollGroups()
      fetchLeaveTypes()
      // Fired alongside the other two rather than awaited in front of them: this
      // is one small request, issued on the immediate watcher run — so it is on
      // the wire before the page's first attendance fetch — and holding up the
      // roster to settle a display preference would be the wrong trade.
      fetchLaborRuleSettings()
    }
  },
  { immediate: true },
)

// Contracts are only fetched once a group is actually selected, then cached
// (module-level, shared with the Schedule page). Filtering is client-side, so
// no refetch of attendance is needed — just resolve, then re-evaluate.
watch(payrollGroupFilter, async (groupId) => {
  pagination.value.page = 1
  if (!groupId) return
  const ids = attendanceData.value.map((row) => rosterIdFor(row.employee)).filter(Boolean)
  await ensurePayoutGroups(ids)
})

// Rows arriving for a new date still need resolving while a group filter is on.
watch(attendanceData, async () => {
  if (!payrollGroupFilter.value) return
  const ids = attendanceData.value.map((row) => rosterIdFor(row.employee)).filter(Boolean)
  await ensurePayoutGroups(ids)
})

// Fetching, not recomputing: the rows are not in the payload until they are
// asked for. The page resets because the row count changes under the reader's
// feet. One watcher for both, so a `clearAllFilters` that resets them together
// issues a single fetch rather than one per ref. "Unresolved only" is the one
// `issueFilter` value that sends nothing new, so it lands on the All-records
// cache entry — a refetch that costs no request.
watch([includeUnassigned, issueFilter], () => {
  pagination.value.page = 1
  fetchAttendanceData()
})

// Searching is a whole-roster action, so it takes precedence over a range that
// has usually been narrowed to one person — typing into the box would otherwise
// search within that one employee's span and look broken.
watch(employeeSearch, (term) => {
  pagination.value.page = 1
  if (term && term.trim() && dateRangeActive.value) {
    exitDateRange()
  }
})

watch(
  () => newRecord.value.date,
  (newDate) => {
    employeeSchedule.value = null
    scheduleError.value = null
    scheduleChecked.value = false
    if (newRecord.value.employee && newDate) {
      newRecord.value.selected_assignment_id = null
      fetchEmployeeSchedule(newRecord.value.employee, newDate)
    }
  },
)

watch(
  () => newRecord.value.employee,
  (newEmp) => {
    if (newEmp && newRecord.value.date) {
      newRecord.value.selected_assignment_id = null
    }
  },
)

// ─── Deep link ────────────────────────────────────────────────────────────────
/**
 * `/app/attendance?employee=<name>&date=<YYYY-MM-DD>` opens the page already
 * narrowed to one person on one day. The dashboard's "Needs action today" queue
 * uses it: a row there names an attendance problem, and fixing one means
 * editing that person's punches, which only this page can do.
 *
 * The employee arrives as a display name rather than an id because the queue's
 * endpoint sends no id — and this page's employee filter is its search box,
 * which matches on name too, so the two agree on the same key. The term lands
 * in the search box rather than in hidden state, so it shows up as a filter
 * chip the reader can see and clear.
 *
 * The needs-attention drawer adds `from`/`to` (a span) and `issue=unresolved`.
 * They follow the same contract: each one lands in a control the reader can see
 * and clear, and the query is consumed, so a reload does not re-apply a narrowing
 * they had since removed. The route watcher below is what makes a link work when
 * the reader is already on this page.
 *
 * Applied before the first fetch: the endpoint is keyed by year/month, so
 * setting the date afterwards would mean fetching the current month and then
 * immediately refetching the linked one.
 */
const route = useRoute()
const router = useRouter()

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function applyDeepLink() {
  const linkedDate = route.query.date
  const linkedEmployee = route.query.employee
  const linkedFrom = route.query.from
  const linkedTo = route.query.to
  const linkedIssue = route.query.issue
  const linkedUnresolved = route.query.unresolved
  let applied = false

  if (typeof linkedDate === 'string' && ISO_DATE.test(linkedDate)) {
    currentDate.value = linkedDate
    filters.value.date_from = linkedDate
    filters.value.date_to = linkedDate
    // A day link is narrower than a range; leave range mode rather than leave
    // the picker active around a single day.
    dateRangeActive.value = false
    dateRangeEmployee.value = null
    applied = true
  }

  // The needs-attention drawer's "all unresolved" link is a span, not a day.
  // Both ends are validated and ordered here for the same reason the picker
  // guards an inverted hand-entered range.
  if (
    typeof linkedFrom === 'string' &&
    ISO_DATE.test(linkedFrom) &&
    typeof linkedTo === 'string' &&
    ISO_DATE.test(linkedTo)
  ) {
    const from = linkedFrom <= linkedTo ? linkedFrom : linkedTo
    const to = linkedFrom <= linkedTo ? linkedTo : linkedFrom
    filters.value.date_from = from
    filters.value.date_to = to
    dateRangeActive.value = true
    dateRangeEmployee.value = null
    applied = true
  }

  if (typeof linkedEmployee === 'string' && linkedEmployee.trim()) {
    employeeSearch.value = linkedEmployee.trim()
    applied = true
  }

  if (
    typeof linkedIssue === 'string' &&
    ATTENDANCE_ISSUE_FILTERS.some((filter) => filter.value === linkedIssue)
  ) {
    issueFilter.value = linkedIssue
    applied = true
  }

  // The drawer used to send `unresolved=1` beside `issue=all`; it now sends
  // `issue=unresolved`, which the check above already accepts. Kept as an alias
  // so a link from that build still lands on the visible option instead of
  // silently losing its narrowing.
  if (linkedUnresolved === '1' || linkedUnresolved === 'true') {
    issueFilter.value = 'unresolved'
    applied = true
  }

  if (!applied) return false

  pagination.value.page = 1
  // Consumed once. Left in the URL, a reload would silently re-apply a filter
  // the reader had since cleared, and the page would look stuck.
  router.replace({ query: {} })
  return true
}

// The drawer is global, so a link can point at the page it was opened from.
// `onMounted` alone would miss that navigation because the page is reused.
// The replacement above re-enters here with an empty query and does nothing.
watch(
  () => route.query,
  () => {
    if (applyDeepLink()) fetchAttendanceData()
  },
)

// ─── Lifecycle ────────────────────────────────────────────────────────────────
onMounted(async () => {
  applyDeepLink()
  try {
    await Promise.all([fetchSites(), fetchCostCenters(), fetchEmployeeDetails()])
    await fetchAttendanceData()
  } catch {
    showErrorNotification('Error during initialization')
  }
})
</script>

<style scoped>
/* ============================================================================
   ATTENDANCE PAGE
   ----------------------------------------------------------------------------
   Built on the app design system in src/css/dashboard.scss, matching the
   Employees page. Was one card stacking header / stats / a "Filter Records"
   strip / table / pagination; it is now a page header plus a single list card
   whose toolbar carries the day being viewed and the filters.
   ========================================================================== */
.att-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Page header ── */
.att-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.att-head__titles {
  min-width: 0;
}

.att-head__title {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
  line-height: 1.2;
}

.att-head__sub {
  margin: 3px 0 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

/* ── Buttons ── */
.btn-primary {
  height: 38px;
  padding: 0 16px;
  border-radius: var(--dash-r-md);
  background: var(--dash-brand);
  color: #fff;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}
.btn-primary:hover {
  background: var(--dash-brand-hover);
}

.btn-quiet {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-3);
  padding: 0 8px;
}

/* ── List card ── */
.att-list {
  /* Corners are clipped on all four sides. `clip` (not `hidden`) keeps the
     rounded clipping without creating a scroll container — `hidden` would stop
     the attendance table's sticky column strip from pinning to the viewport. */
  overflow: clip;
}

/* ── Toolbar ──
   One row: the date control leads, then search, the filter selects, the
   unassigned toggle and the count. The date control now owns both single-day
   and range selection, so the former Date range button no longer occupies a
   slot of its own. */
.att-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dash-line);
  flex-wrap: wrap;
}

.att-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

/* ── Day navigator ── */
.daynav {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.daynav__btn {
  color: var(--dash-ink-3);
}
.daynav__btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

.daynav__field {
  width: 152px;
  /* The field is readonly — the calendar icon beside it opens the picker — so it
     has to advertise that it is still a control, or it reads as a dead label. */
  cursor: pointer;
}
/* A span needs more room than an ISO day. The field is still capped so a long
   employee-name review cannot push the rest of the toolbar onto another row;
   the full value stays readable in the header summary. */
.daynav__field--range {
  width: 210px;
}
/* Quasar dashes the outline of a readonly field, which reads as an empty
   placeholder rather than as the day being viewed. The icon is the control
   here; the edge stays a solid hairline. Only `border-style` is stated, so the
   hover/focus/error colours `.dash-field` sets on the same pseudo-element are
   untouched.

   `.q-field--readonly` sits BEFORE `:deep`, not inside it: QInput puts both that
   state class and `.daynav__field` on the same root `<label>`, so written after
   `:deep` it compiles to a descendant selector and matches nothing — the rule
   was dead and the field stayed dashed. Ahead of `:deep` it lands on the root
   itself, and its (0,4,1) beats Quasar's own (0,3,1). */
.daynav__field.q-field--readonly :deep(.q-field__control:before) {
  border-style: solid;
}
.daynav__field :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.daynav__field :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
  min-height: 34px;
  padding: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.daynav__field :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}

.daynav__today {
  margin-left: 4px;
  color: var(--dash-accent);
  font-weight: 600;
}

/* ── Search + filter ── */
.att-search {
  flex: 1 1 180px;
  min-width: 0;
  max-width: 280px;
}
.att-search :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.att-search :deep(.q-field__native) {
  font-size: var(--wg-t-sm);
  color: var(--dash-ink);
}
.att-search :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}

/* Same footprint as `.emp-filter` on the Employees page, so the two filter
   rows read as one control family. Payout group names run longer than "All
   roles" or "All records", so that select takes the wide variant. */
.att-filter {
  width: 148px;
  flex-shrink: 0;
}
.att-filter--wide {
  width: 166px;
}
.att-filter :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  padding: 0 8px 0 10px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.att-filter :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
  padding: 0;
  min-height: 34px;
}
.att-filter :deep(.q-field__marginal) {
  height: 34px;
  min-width: 0;
  padding: 0;
  color: var(--dash-ink-4);
}
.att-filter :deep(.q-field__prepend) {
  padding-right: 7px;
}

/* ── Unassigned ── */
.att-unassigned-btn {
  height: 34px;
  padding: 0 11px;
  border-radius: 8px;
  color: var(--dash-ink-2);
  font-weight: 500;
  transition:
    background var(--dash-fast, 0.15s) var(--dash-ease, ease),
    border-color var(--dash-fast, 0.15s) var(--dash-ease, ease),
    color var(--dash-fast, 0.15s) var(--dash-ease, ease);
}

.att-unassigned-btn :deep(.q-btn__content) {
  flex-wrap: nowrap;
  gap: 6px;
}

/* Quasar paints `outline` as a pseudo-element border; recolour that rather than
   adding a second border on top of it. */
.att-unassigned-btn :deep(.q-btn__content + span),
.att-unassigned-btn::before {
  border-color: var(--dash-line-strong);
}

.att-unassigned-btn:hover::before {
  border-color: var(--dash-n-400);
}

/* Off entirely until pressed; on means the list is wider than it was, so it is
   accented and marked as pressed for a screen reader. */
.att-unassigned-btn--on {
  background: var(--dash-accent-bg);
  color: var(--dash-accent);
  font-weight: 600;
}

.att-unassigned-btn--on::before,
.att-unassigned-btn--on:hover::before {
  border-color: var(--dash-accent);
}

.att-toolbar__count {
  margin-left: auto;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ── Applied filters ── */
.att-applied {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 9px 16px;
  border-bottom: 1px solid var(--dash-line);
  background: var(--dash-n-25);
}

.att-applied__label {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

.att-applied__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  padding: 3px 7px 3px 9px;
  border-radius: var(--dash-r-sm);
  border: 1px solid var(--dash-line-strong);
  background: var(--dash-surface);
  font-family: inherit;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
  cursor: pointer;
  transition:
    border-color var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.att-applied__chip:hover {
  border-color: var(--dash-critical-line);
  color: var(--dash-critical);
}
.att-applied__chip:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-surface),
    0 0 0 4px var(--dash-accent-ring);
}

.att-applied__chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Footer ── */
.att-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 16px;
  border-top: 1px solid var(--dash-line);
  background: var(--dash-n-25);
  flex-wrap: wrap;
}

.att-foot__left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.att-foot__range {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.att-foot__size {
  width: 132px;
}
.att-foot__size :deep(.q-field__control) {
  height: 32px;
  min-height: 32px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-surface);
}
.att-foot__size :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  min-height: 32px;
  padding: 0;
}
.att-foot__size :deep(.q-field__marginal) {
  height: 32px;
  color: var(--dash-ink-4);
}

.att-pager :deep(.q-btn) {
  min-width: 30px;
  min-height: 30px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-3);
}
.att-pager :deep(.q-btn:hover) {
  background: var(--dash-n-100);
  color: var(--dash-ink);
}
.att-pager :deep(.q-btn--active) {
  background: var(--dash-surface);
  border: 1px solid var(--dash-line-strong);
  color: var(--dash-ink);
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}

/* ============================================================================
   RESPONSIVE
   ----------------------------------------------------------------------------
     >= 1280   table with employee / work type / shift / time in / time out /
                worked hours
     1025-1279 work type drops; shift stays — it is load-bearing, and the
                remaining columns still fit the content width without scrolling
     <= 767    AttendanceCardList replaces the table; no sideways scroll
     < 640     day navigator and filters go full width, footer stacks

   The old page had no such staging: it kept nine columns at every width and
   shrank its own type to 10px to cope, which is not a readable table.
   ========================================================================== */
@media (max-width: 1279px) {
  .att-toolbar__count {
    display: none;
  }
}

@media (max-width: 1024px) {
  .att-head__title {
    font-size: var(--wg-t-xl);
  }
  .att-toolbar {
    padding: 10px 14px;
  }
  /* The day navigator keeps its own line; search and the filter row share the
     next ones. */
  .daynav {
    width: 100%;
  }
  .daynav__field {
    flex: 1;
    width: auto;
  }
  .att-search {
    flex: 1 1 160px;
    max-width: none;
  }
  .att-filters {
    width: 100%;
  }
  .att-filter,
  .att-filter--wide {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
  }
  .att-applied,
  .att-foot {
    padding: 9px 14px;
  }
}

@media (max-width: 768px) {
  .att-head {
    align-items: stretch;
  }
  .att-head .btn-primary {
    width: 100%;
  }
}

@media (max-width: 640px) {
  .att-search {
    flex: 1 1 100%;
    max-width: none;
  }
  /* Three selects side by side stop being tappable at phone width. */
  .att-filter,
  .att-filter--wide {
    flex: 1 1 calc(50% - 4px);
  }
  .att-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .att-foot__left {
    justify-content: space-between;
  }
  .att-pager {
    align-self: center;
  }
}
</style>

<style>
/* Select popups teleport to the body, so they sit outside this component's
   style scope. */
.att-popup {
  border-radius: var(--dash-r-md) !important;
  border: 1px solid var(--dash-line);
  box-shadow: var(--dash-shadow-lg) !important;
  padding: 4px;
}
.att-popup .q-item {
  min-height: 32px;
  padding: 0 9px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
}
.att-popup .q-item:hover {
  background: var(--dash-n-50);
  color: var(--dash-ink);
}
.att-popup .q-item--active {
  background: var(--dash-accent-bg);
  color: var(--dash-accent);
  font-weight: 600;
}
</style>
