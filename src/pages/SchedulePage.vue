<template>
  <PageShell>
    <div class="sched-page">
      <!-- ── Page header ─────────────────────────────────────────────────── -->
      <header class="sched-head">
        <div class="sched-head__titles">
          <h1 class="sched-head__title">Schedule</h1>
          <p class="sched-head__sub">{{ weekSummary }}</p>
        </div>
        <div class="sched-head__actions">
          <q-btn
            flat
            no-caps
            icon="o_picture_as_pdf"
            class="btn-secondary"
            @click="openSummaryDialog"
          >
            <span>Summary PDF</span>
          </q-btn>
          <q-btn flat no-caps icon="o_autorenew" class="btn-secondary" @click="openAutoPlans">
            <span>Automatic plans</span>
            <span v-if="autoPlans.length" class="sched-head__count">{{ autoPlans.length }}</span>
          </q-btn>
          <q-btn
            unelevated
            no-caps
            icon="add"
            label="Add schedule"
            class="btn-primary"
            @click="openAddModal"
          />
        </div>
      </header>

      <!-- ── Scheduler card ─────────────────────────────────────────────── -->
      <section class="dash-panel sched-board">
        <ScheduleFilters
          v-model:filters="filters"
          v-model:search="searchTerm"
          :suggestions="searchSuggestions"
          :payroll-group-options="payrollGroupOptions"
          :selected-week="selectedWeek"
          :timezone="userTimezone"
          @prev-week="prevWeek"
          @next-week="nextWeek"
          @this-week="goToThisWeek"
        />

        <ScheduleTable
          :users="usersWithAvatars"
          :shifts="shifts"
          :days="days"
          :week-dates="weekDates"
          :loading="isLoadingSchedule || resolvingGroups"
          :quick-action-loading="quickActionLoading"
          :assigning-day-off-id="assigningDayOffId"
          :refreshing-row-user-id="refreshingRowUserId"
          :sites="sites"
          :shift-types="shiftTypes"
          :holidays="holidays"
          :is-filtered="isFiltered"
          @clear-filters="clearScheduleFilters"
          @open-quick-add="openQuickAddModal"
          @open-reassign="openReassignModal"
          @assign-dayoff="requestDayOffForShift"
          @assign-dual-dayoff="requestDayOffForDual"
          @quick-direct-assign="quickDirectAssign"
        />

        <footer v-if="schedulePagination.count > 0" class="sched-foot">
          <div class="sched-foot__left">
            <!-- Week coverage, folded in from the stats row that used to sit
                 above the grid. -->
            <span class="sched-foot__stat dash-num">
              {{ totalShifts }} {{ totalShifts === 1 ? 'shift' : 'shifts' }}
            </span>
            <span class="sched-foot__sep" />
            <span class="sched-foot__range dash-num">
              {{ (schedulePage - 1) * schedulePageSize + 1 }}–{{
                Math.min(schedulePage * schedulePageSize, schedulePagination.count)
              }}
              of {{ schedulePagination.count }} employees
            </span>
            <q-select
              v-model="schedulePageSize"
              :options="pageSizeOptions.map((n) => ({ label: `${n} per page`, value: n }))"
              option-label="label"
              option-value="value"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              :popup-content-class="'sched-popup'"
              class="sched-foot__size dash-field"
              @update:model-value="onPageSizeChange"
            />
          </div>
          <q-pagination
            v-model="schedulePage"
            :max="Math.ceil(schedulePagination.count / schedulePageSize) || 1"
            :max-pages="isTablet ? 3 : 6"
            boundary-numbers
            direction-links
            :ripple="false"
            icon-first="first_page"
            icon-prev="chevron_left"
            icon-next="chevron_right"
            icon-last="last_page"
            class="sched-pager"
            @update:model-value="onPageChange"
          />
        </footer>
      </section>
    </div>

    <!-- Add Schedule Modal -->
    <ScheduleAddModal
      v-model="showAddModal"
      v-model:new-schedule="newSchedule"
      :filtered-employee-options="filteredEmployeeOptions"
      :site-options="siteOptions"
      :shift-template-options="shiftTemplateOptions"
      :rotating-shift-template-options="rotatingShiftTemplateOptions"
      :recurring-schedule-options="recurringScheduleOptions"
      :department-options="departmentOptions"
      :existing-auto-plan="autoPlanForTemplate"
      :employee-plan-conflicts="autoPlanEmployeeConflicts"
      :auto-plan-template-issue="autoPlanTemplateIssue"
      :auto-plan-error="autoPlanError"
      :recurring-template-issue="recurringTemplateIssue"
      :recurring-template-warning="recurringTemplateWarning"
      :conflict-warning="addConflictWarning"
      :checking-conflict="isCheckingConflict"
      :loading-employees="loadingEmployees"
      :rotating-preview="rotatingPreview"
      :previewing-rotating="rotatingPreviewLoading"
      :rotating-preview-error="rotatingPreviewError"
      :rotating-selected-ids="rotatingSelectedIds"
      @submit="addSchedule"
      @filter-employees="filterEmployeeOptions"
      @template-change="onRecurringTemplateChange"
      @open-auto-plans="openAutoPlansFromAdd"
      @preview-rotating="previewRotating"
      @update:rotating-selected-ids="rotatingSelectedIds = $event"
    />

    <!-- Schedule summary PDF download -->
    <ScheduleSummaryPdfDialog
      v-model="showSummaryDialog"
      :department-options="departmentOptions"
      :employee-options="summaryEmployeeOptions"
      :default-month="summaryDefaultMonth"
      :default-year="summaryDefaultYear"
      :loading="downloadingSummary"
      :loading-employees="loadingEmployees || resolvingSummaryDepartments"
      @department-change="onSummaryDepartmentChange"
      @download="downloadScheduleSummary"
    />

    <!-- Automatic plans management -->
    <RecurringAutoPlansDialog
      v-model="showAutoPlansDialog"
      :employees="employees"
      :recurring-schedules="recurringSchedules"
    />

    <!-- Quick Add Modal -->
    <ScheduleQuickAddModal
      v-model="showQuickAddModal"
      v-model:quick-add="quickAdd"
      :shift-template-options="shiftTemplateOptions"
      :employee-name="getEmployeeName(quickAdd.userId)"
      :day-label="days[quickAdd.day] || ''"
      :adding="isAddingShift"
      @submit="quickAddSchedule"
      @remove-shift="removeShiftRow"
    />

    <!-- Reassign Modal -->
    <ScheduleReassignModal
      v-model="showReassignModal"
      v-model:reassign-data="reassignData"
      :shift-template-options="shiftTemplateOptions"
      :employee-name="getEmployeeName(reassignData.currentEmployee)"
      :saving="isReassigning"
      @submit="handleReassignShift"
      @back-to-original="reassignData.shiftTemplateId = reassignData.originalTemplateId"
    />

    <!-- Reassign Confirm — second step, sits on top of the reassign modal -->
    <ScheduleReassignConfirmDialog
      v-model="showReassignConfirm"
      :reassign-data="reassignData"
      :employee-name="getEmployeeName(reassignData.currentEmployee)"
      :loading="isReassigning"
      @confirm="commitReassign"
    />

    <!-- Day off Confirm — the gate in front of all three day-off entry points,
         so nothing on the grid replaces a shift without asking first. -->
    <ConfirmDialog
      v-model="showDayOffConfirm"
      :confirm="dayOffConfirm"
      :loading="isAssigningDayOff"
      @confirm="commitDayOff"
    />
  </PageShell>
</template>

<script setup>
import PageShell from '@/components/layout/PageShell.vue'
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useIsTablet } from '@/composables/useBreakpoint'
import { useCompany } from '@/composables/page/useCompany'
import { useAuthStore } from '@/boot/auth'
import { readStoredJson, safeParseJson } from '@/composables/utils/storage'
import { useSchedule } from '@/composables/page/useSchedule'
import { useRecurringAutoPlans } from '@/composables/page/useRecurringAutoPlans'
import { useOrganization } from '@/composables/page/useOrganization'
import { useEmployees } from '@/composables/page/useEmployees'
import { useAdminPayrollGroups } from '@/composables/admin/useAdminPayrollGroups'
import { useEmployeePayoutGroup } from '@/composables/page/useEmployeePayoutGroup'
import { useEmployeeDepartment } from '@/composables/page/useEmployeeDepartment'
import {
  describeShiftTemplate,
  eligibleEmployeeIds,
  getEmployeePhoto,
  rotatingPreviewSignature,
  rotatingSubmitOutcome,
} from '@/composables/utils/schedule'
import { createRequestToken } from '@/composables/utils/requestToken'
import { extractErrorMessage } from '@/composables/utils/http'
import { invalidateAttendanceCache } from '@/composables/page/useAttendance'
import ScheduleFilters from '@/components/pages/Schedule/ScheduleFilters.vue'
import ScheduleTable from '@/components/pages/Schedule/ScheduleTable.vue'
import ScheduleAddModal from '@/components/pages/Schedule/ScheduleAddModal.vue'
import RecurringAutoPlansDialog from '@/components/pages/Schedule/RecurringAutoPlansDialog.vue'
import ScheduleQuickAddModal from '@/components/pages/Schedule/ScheduleQuickAddModal.vue'
import ScheduleReassignModal from '@/components/pages/Schedule/ScheduleReassignModal.vue'
import ScheduleReassignConfirmDialog from '@/components/pages/Schedule/ScheduleReassignConfirmDialog.vue'
import ScheduleSummaryPdfDialog from '@/components/pages/Schedule/ScheduleSummaryPdfDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { buildDayOffConfirm } from '@/components/pages/Schedule/dayOffConfirm'
import {
  AUTO_PLAN_GENERATION_NOTE,
  planConflicts,
  planForRecurring,
  recordCompanyId,
} from '@/composables/utils/recurringAutoPlans'
import {
  firstOccurrenceIso,
  recurringRules,
  recurringWeekdays,
} from '@/composables/utils/recurringSchedules'
import { useToast } from '@/composables/useToast'

const isTablet = useIsTablet()
const toast = useToast()

const { companyId } = useCompany()
const authStore = useAuthStore()
const {
  fetchScheduleByDateRange,
  fetchEmployeeSchedule,
  assignShift,
  reassignShift: reassignShiftApi,
  assignDayOff: assignDayOffApi,
  applyLeaveForEmployee,
  fetchLeaveTypes: fetchLeaveTypesApi,
  fetchHolidays: fetchHolidaysApi,
  fetchShiftTemplates: fetchShiftTemplatesApi,
  fetchShiftTemplates24h: fetchShiftTemplates24hApi,
  schedulePagination,
  previewRotatingAssignment: previewRotatingApi,
  assignRotating: assignRotatingApi,
  downloadScheduleSummaryPdf: downloadScheduleSummaryPdfApi,
} = useSchedule()
const {
  plans: autoPlans,
  fetchPlans: fetchAutoPlans,
  createPlan: createAutoPlan,
} = useRecurringAutoPlans()
const {
  sites,
  departments,
  shiftTypes,
  recurringSchedules,
  fetchSites,
  fetchDepartments,
  fetchShiftTypes,
  fetchRecurringSchedules,
} = useOrganization()
const { employees, loading: loadingEmployees, fetchEmployees } = useEmployees()
const { payrollGroups, fetchPayrollGroups } = useAdminPayrollGroups()
// Payout group comes from each employee's active contract; the cache is shared
// with the Attendance page.
const {
  resolving: resolvingGroups,
  groupIdFor,
  inlineGroupId,
  ensure: ensurePayoutGroups,
} = useEmployeePayoutGroup()
const {
  resolving: resolvingSummaryDepartments,
  departmentIdFor: summaryDepartmentIdFor,
  inlineDepartmentId: summaryInlineDepartmentId,
  ensure: ensureSummaryEmployeeDepartments,
} = useEmployeeDepartment()

// ─── State ────────────────────────────────────────────────────────────────────

const users = ref([])
const shifts = ref([])
/**
 * The company's holidays, overlaid on the grid.
 *
 * The monthly schedule payload carries no holiday field — a leave row says it is
 * leave and, at best, which leave type, never why — so a holiday can only be
 * known by matching the date against this list. Without it the affected days
 * render the generic "On leave", which is indistinguishable from a leave somebody
 * filed themselves.
 */
const holidays = ref([])
const isReassigning = ref(false)
const isLoadingSchedule = ref(false)
const userTimezone = ref(Intl.DateTimeFormat().resolvedOptions().timeZone)
// Payout group is the only dropdown filter now — employee filtering is the
// search box's job, and a select listing every employee duplicated it.
const filters = ref({ payrollGroup: null })
const searchTerm = ref('')
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// Drives the grid's empty state: "no match" plus a reset button when something
// is narrowing the list, "nothing to schedule" when the company is simply empty.
const searchSuggestions = computed(() =>
  employeeOptions.value.map((option) => ({
    label: option.label,
    sub: 'Employee',
    icon: 'o_person',
  })),
)

const isFiltered = computed(() => Boolean(searchTerm.value.trim() || filters.value.payrollGroup))

function clearScheduleFilters() {
  searchTerm.value = ''
  filters.value = { payrollGroup: null }
}

const schedulePage = ref(1)
const schedulePageSize = ref(20)
const pageSizeOptions = [10, 20, 50]

const allSchedules = ref([])
const scheduleCache = ref({})

const showAddModal = ref(false)
const showAutoPlansDialog = ref(false)
const showSummaryDialog = ref(false)
const downloadingSummary = ref(false)
// A plan-create failure that has to stay on screen. The toast is transient and
// the modal covers most of it, so the reason a 400/404 happened is repeated
// beside the switch until the form changes or the next attempt starts.
const autoPlanError = ref('')
const showQuickAddModal = ref(false)
const showReassignModal = ref(false)
// The reassign form opens, then this second dialog asks before anything is
// written. `pendingReassign` holds what the warning described, frozen at the
// moment of asking — the template select is still live underneath the dialog, so
// the commit has to execute the change that was agreed to rather than whatever
// is selected by the time the confirm button is pressed.
const showReassignConfirm = ref(false)
const pendingReassign = ref(null)
const isCheckingConflict = ref(false)
const isAddingShift = ref(false)
const assigningDayOffId = ref(null)
// The day-off confirmation and the write frozen inside it, mirroring the
// reassign pair above: `pendingDayOff` is snapshotted when the dialog opens
// rather than read off the grid when Confirm is pressed, because the grid under
// the dialog is live — a refresh, a filter change or the row payload landing can
// all replace it — and a confirm that re-read its subject would then describe a
// day other than the one it is about to change.
const showDayOffConfirm = ref(false)
const dayOffConfirm = ref(null)
const pendingDayOff = ref(null)
const isAssigningDayOff = ref(false)

// Cancel is the only exit the shared confirm offers, and it clears nothing by
// itself — so a frozen write describing a day nobody agreed to would outlive the
// dialog that asked about it. Clearing on the close (not on the write) keeps the
// ref meaning "a question is on screen" rather than "a question was once asked".
watch(showDayOffConfirm, (open) => {
  if (open || isAssigningDayOff.value) return
  dayOffConfirm.value = null
  pendingDayOff.value = null
})
const quickActionLoading = ref(null)
const refreshingRowUserId = ref(null)
const leaveTypes = ref([])
const shiftTemplates = ref([])
// Rotating schedules assign a 24-hour template, which is a separate list from
// the plain shift templates the one-time flow uses.
const shiftTemplates24h = ref([])
const addConflictWarning = ref(false)

// ─── Fresh schedule factory ──────────────────────────────────────────────────
const _freshSchedule = () => ({
  userId: null,
  userIds: [],
  selectedDate: null,
  selectedDates: [],
  oneTimeShifts: [{ shiftTemplate: null }],
  startTime: '',
  endTime: '',
  position: null,
  site: null,
  department: null,
  recurringSchedule: null,
  scheduleType: 'one-time',
  isRotating: false,
  rotationShifts: [],
  weekdays: [],
  repeatInterval: 1,
  recurringStartDate: null,
  recurringEndDate: null,
  autoPlan: false,
  rotatingSites: [],
  rotatingShiftTemplate: null,
  rotationMode: 'daily',
  rotatingForce: false,
})

const newSchedule = ref(_freshSchedule())

const quickAdd = ref({ userId: null, day: null, shifts: [], leaveType: null })

const reassignData = ref({
  assignmentId: null,
  shiftTemplateId: null,
  originalTemplateId: null,
  originalTemplateName: null,
  originalSiteName: null,
  originalTime: null,
  originalDuration: null,
  currentEmployee: null,
  date: null,
  day: null,
  isDualShift: false,
  dualShifts: [],
})

// ─── Refs ─────────────────────────────────────────────────────────────────────
const filteredEmployeeOptions = ref([])

// ─── Week helpers ─────────────────────────────────────────────────────────────
const getWeekRange = (date = new Date()) => {
  const d = new Date(date)
  const day = d.getDay()
  const diffToMonday = day === 0 ? -6 : 1 - day
  const monday = new Date(d)
  monday.setDate(d.getDate() + diffToMonday)
  monday.setHours(0, 0, 0, 0)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  sunday.setHours(23, 59, 59, 999)
  return { start: monday, end: sunday }
}

const selectedWeek = ref(getWeekRange())

const nextWeek = async () => {
  const newStart = new Date(selectedWeek.value.start)
  newStart.setDate(newStart.getDate() + 7)
  selectedWeek.value = getWeekRange(newStart)
  schedulePage.value = 1
  await fetchData()
  fetchLeaves()
}

const prevWeek = async () => {
  const newStart = new Date(selectedWeek.value.start)
  newStart.setDate(newStart.getDate() - 7)
  selectedWeek.value = getWeekRange(newStart)
  schedulePage.value = 1
  await fetchData()
  fetchLeaves()
}

const goToThisWeek = async () => {
  selectedWeek.value = getWeekRange()
  schedulePage.value = 1
  await fetchData()
  fetchLeaves()
}

// The seven dates of the week on screen, Monday first — the grid needs the real
// dates to print date numbers and mark today, not just weekday names.
const weekDates = computed(() =>
  Array.from({ length: 7 }, (_, i) => {
    const d = new Date(selectedWeek.value.start)
    d.setDate(d.getDate() + i)
    d.setHours(0, 0, 0, 0)
    return d
  }),
)

const weekSummary = computed(() => {
  const { start, end } = selectedWeek.value
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  return `Week of ${fmt(start)} – ${fmt(end)}, ${end.getFullYear()}`
})

const onPageChange = (newPage) => {
  schedulePage.value = newPage
  renderPage()
  fetchLeaves()
}

const onPageSizeChange = (newSize) => {
  schedulePageSize.value = newSize
  schedulePage.value = 1
  renderPage()
  fetchLeaves()
}

// ─── Utilities ────────────────────────────────────────────────────────────────
const getSiteName = (siteId, shift = null) => {
  if (!siteId) return null
  if (shift?.siteName) return shift.siteName
  const id = typeof siteId === 'number' ? siteId : parseInt(siteId)
  return sites.value.find((s) => s.id === id)?.name || null
}

const getEmployeeName = (id) => users.value.find((u) => u.id === id)?.name || 'Unknown Employee'

// Photos keyed by every id an employee answers to. The schedule payload does not
// always carry one, so the roster fills the gap — and because this is derived
// rather than baked into `users` at render time, a roster that arrives after the
// grid has drawn still puts faces on it.
const rosterPhotos = computed(() => {
  const byId = new Map()
  for (const employee of employees.value) {
    const photo = getEmployeePhoto(employee)
    if (!photo) continue
    // Every identifier the roster answers to, because the schedule payload and
    // the roster do not always name the same person with the same one.
    for (const key of [employee.id, employee.uuid, employee.employee_id]) {
      if (key != null) byId.set(String(key), photo)
    }
  }
  return byId
})

const usersWithAvatars = computed(() =>
  users.value.map((user) => ({
    ...user,
    photo: user.photo || rosterPhotos.value.get(String(user.id)) || '',
  })),
)

const isEmployeeTerminated = (emp) => {
  if (typeof emp.status === 'string' && emp.status.toLowerCase() === 'terminated') return true
  // The company block's `employment_status` can be the status pk, which has no
  // `.toLowerCase` — read it as a code only when it actually is one.
  const empStatus = emp.companies?.[0]?.employment_status
  if (typeof empStatus === 'string' && empStatus.toLowerCase() === 'terminated') return true
  return false
}

// ─── Computed ─────────────────────────────────────────────────────────────────
// Shown in the board footer. `activeEmployees` and `positionsCount` went with
// the stats row: the employee count is already in the footer's pagination range,
// and the grid now reports coverage per day and per person instead.
const totalShifts = computed(() => shifts.value.length)

// `siteFilterOptions` and `userOptions` went with the two dropdowns they fed —
// the toolbar filters by payout group now, and employee lookup is the search
// box. `siteOptions` stayed: the rotating form picks the sites its rotation
// covers, since the 24-hour template only carries times.

const siteOptions = computed(() => sites.value.map((s) => ({ label: s.name, value: s.id })))

const employeeOptions = computed(() =>
  employees.value
    .filter((emp) => !isEmployeeTerminated(emp))
    .map((emp) => ({ label: emp.full_name || emp.name, value: emp.id })),
)

// The summary PDF can include employees who have since been terminated, so it
// reads the full roster rather than the active-only scheduling picker. Each
// option carries the employee's active-contract department so the dialog can
// scope the list to the selected department.
const summaryEmployeeOptions = computed(() =>
  employees.value.map((emp) => ({
    label: emp.full_name || emp.name,
    value: emp.id,
    departmentId: summaryInlineDepartmentId(emp) ?? summaryDepartmentIdFor(emp.id),
  })),
)

const summaryDefaultMonth = computed(() => selectedWeek.value.start.getMonth() + 1)
const summaryDefaultYear = computed(() => selectedWeek.value.start.getFullYear())

const departmentOptions = computed(() =>
  departments.value.map((d) => ({ label: d.name, value: d.id })),
)

const payrollGroupOptions = computed(() =>
  payrollGroups.value.map((g) => ({ label: g.name, value: g.id })),
)

// Each option carries the template's own reading of itself (site, times, and
// every segment of a split shift) alongside its label, because the reassign
// dialog has to preview what a template *would* schedule before anything is
// written and no other payload can tell it.
const shiftTemplateOptions = computed(() =>
  shiftTemplates.value.map((t) => {
    const detail = describeShiftTemplate(t, (siteId) => getSiteName(siteId))
    const label =
      t.name ||
      detail.segments
        .map((s) => (s.siteName ? `${s.timeLabel} (${s.siteName})` : s.timeLabel))
        .filter(Boolean)
        .join(' / ')
    return {
      label: label || `Template ${t.id}`,
      value: Number(t.id),
      site: t.site || t.site_id,
      siteName: detail.siteName,
      timeLabel: detail.timeLabel,
      segments: detail.segments,
      isMulti: detail.isMulti,
    }
  }),
)

// 24-hour templates carry a name; fall back to their chained shift times so a
// nameless one is still tellable apart in the dropdown.
const rotatingShiftTemplateOptions = computed(() =>
  shiftTemplates24h.value
    .filter((t) => t.is_active !== false)
    .map((t) => {
      let label = t.name
      if (!label) {
        label = parseShifts(t.shifts_detail || t.shifts)
          .map((sh) => {
            const start = sh.start_time || sh.default_start_time || ''
            const end = sh.end_time || sh.default_end_time || ''
            return start && end ? `${start} - ${end}` : start || end
          })
          .filter(Boolean)
          .join(' / ')
      }
      return { label: label || `Template ${t.id}`, value: Number(t.id) }
    }),
)

const recurringScheduleOptions = computed(() =>
  recurringSchedules.value.map((r) => ({ label: r.name, value: r.id })),
)

// ─── Payout group resolution ──────────────────────────────────────────────────
// Shared with the Attendance page through useEmployeePayoutGroup, which caches
// by company at module level — so filtering by group on one page leaves the
// other warm. That file documents why the group comes from the employee's active
// contract rather than from the disbursement API.
const resolvePayrollGroupId = (empData) => {
  const inline = inlineGroupId(empData)
  if (inline !== null) return inline
  const empId = (empData.employee || empData)?.id
  return empId ? groupIdFor(empId) : null
}

/** Resolve every employee on screen who has no group cached yet. */
const ensurePayrollGroups = () =>
  ensurePayoutGroups(allSchedules.value.map((empData) => (empData.employee || empData)?.id))

const filteredAllSchedules = computed(() => {
  return allSchedules.value.filter((empData) => {
    const employee = empData.employee || empData
    const fullName = employee.full_name || employee.name || ''

    const matchSearch = fullName.toLowerCase().includes((searchTerm.value || '').toLowerCase())

    // A record whose group cannot be resolved is excluded while a specific group
    // is selected — "show me group A" should not fall back to showing unknowns.
    const matchGroup =
      !filters.value.payrollGroup ||
      String(resolvePayrollGroupId(empData) ?? '') === String(filters.value.payrollGroup)

    return matchSearch && matchGroup
  })
})

// ─── Watchers ─────────────────────────────────────────────────────────────────
watch(
  employeeOptions,
  (newOptions) => {
    filteredEmployeeOptions.value = newOptions
  },
  { immediate: true },
)

watch(
  () => ({ search: searchTerm.value, payrollGroup: filters.value.payrollGroup }),
  () => {
    schedulePage.value = 1
    renderPage()
    fetchLeaves()
  },
)

// Contracts are only fetched once a payout group is actually selected, then
// cached — so someone who never touches the filter never pays for it.
watch(
  () => filters.value.payrollGroup,
  async (groupId) => {
    if (!groupId) return
    await ensurePayrollGroups()
    renderPage()
  },
)

// Payout groups feed the toolbar filter, so the list has to load with the page.
// The only call used to be inside openAddModal(), because the options previously
// fed nothing but the Add Schedule modal — which left the filter dropdown empty
// until you happened to open that modal.
//
// Waiting on companyId rather than firing once in onMounted: fetchPayrollGroups()
// returns an empty list without a company resolved, and would do so silently.
watch(
  companyId,
  (id, prev) => {
    if (id) fetchPayrollGroups()
    // The add flow reads this list to say "this template is already automated"
    // and the toolbar badges it, so it loads with the page rather than when the
    // management dialog happens to be opened. A failure is swallowed: the board
    // must still work if the plans endpoint is unavailable, and the dialog is
    // where a load failure is reported.
    if (id) fetchAutoPlans().catch(() => {})
    // Employee and site ids from the previous workspace mean nothing in the
    // next one, so a half-filled draft is dropped rather than carried over.
    if (prev !== undefined && id !== prev) newSchedule.value = _freshSchedule()
  },
  { immediate: true },
)

// ─── Helpers ──────────────────────────────────────────────────────────────────
// `shifts` arrives either as an array or as a JSON string, depending on the
// endpoint. AdminSettingsPanelShifts.vue holds a verbatim copy of this, and
// useAdminShifts.js a near-identical `parseShiftList` — three copies of one
// idea, worth collapsing next time this area is touched.
function parseShifts(shiftsData) {
  if (Array.isArray(shiftsData)) return shiftsData
  const parsed = safeParseJson(shiftsData, [])
  return Array.isArray(parsed) ? parsed : []
}

const filterEmployeeOptions = (val, update) => {
  update(() => {
    filteredEmployeeOptions.value = !val
      ? employeeOptions.value
      : employeeOptions.value.filter((opt) => opt.label.toLowerCase().includes(val.toLowerCase()))
  })
}

const removeShiftRow = (index) => {
  quickAdd.value.shifts.splice(index, 1)
}

// Note: an empty `filterEmployees` no-op used to be wired to the search input's
// @update:model-value. Search has always worked through `filteredAllSchedules`
// reacting to `searchTerm` plus the refetch watcher below, so removing the
// no-op changes nothing.

// ─── localStorage leave helpers ───────────────────────────────────────────────
const LEAVE_STORAGE_KEY = 'wagey_leaves'
const getStoredLeaves = () => readStoredJson(LEAVE_STORAGE_KEY, [])
/**
 * The monthly payload flags a leave day but does not always name its type.
 * Prefer a name it carries, then the leave-types lookup by id, then "On leave"
 * — with no type to print, the chip should still say what the day is.
 */
const resolveLeaveTypeName = (schedule) =>
  schedule.leave_type_name ||
  schedule.leave_type?.name ||
  leaveTypes.value.find((lt) => lt.id === (schedule.leave_type?.id ?? schedule.leave_type))?.name ||
  'On leave'

const saveLeaveToStorage = (leave) => {
  const leaves = getStoredLeaves()
  if (!leaves.find((l) => l.localId === leave.localId)) {
    leaves.push(leave)
    localStorage.setItem(LEAVE_STORAGE_KEY, JSON.stringify(leaves))
  }
}

// ─── Fetch helpers ────────────────────────────────────────────────────────────
/**
 * The active company as the scheduling endpoints want it: an integer, or null.
 *
 * This replaces a private `normalizeCompanyId()` that read `selectedCompany`
 * out of localStorage and returned `parseInt(raw)` — in the same file that
 * already imported `useCompany()` two hundred lines above. The two disagreed in
 * two ways that matter: the private one saw only one of the four historical
 * storage keys, and it returned `NaN` rather than null when the stored value
 * was an object without an `id`, which then went into a request URL as the
 * literal string "NaN".
 */
const numericCompanyId = () => {
  const n = parseInt(companyId.value, 10)
  return Number.isFinite(n) ? n : null
}

const fetchSitesAndDepartments = async () => {
  try {
    await Promise.all([
      fetchSites(),
      fetchDepartments(),
      fetchShiftTypes(),
      fetchRecurringSchedules(),
    ])
  } catch {
    // handled silently
  }
}

const fetchLeaveTypes = async () => {
  leaveTypes.value = await fetchLeaveTypesApi()
}

/**
 * Holidays are not week-scoped — the endpoint answers with the company's whole
 * set — so this runs once per company rather than on every week arrow.
 *
 * Never rejects: the composable swallows its own failures and answers `[]`, so a
 * holiday read that goes wrong degrades the grid to what it showed before instead
 * of leaving the board blank. The list is handed to `ScheduleTable`, which is
 * where a shift's date is matched against it — deriving it there rather than
 * stamping it onto every shift here is what keeps a company switch and a late
 * holiday landing from needing the whole grid rebuilt to take effect.
 */
const fetchHolidaysList = async () => {
  holidays.value = await fetchHolidaysApi()
}

/**
 * The calendar is fetched once per company, and this is what makes "once"
 * reliable in both directions.
 *
 * It lives beside `fetchHolidaysList` and is deliberately **not** part of the
 * big `companyId` watcher above. That one guards on `prev !== undefined` so its
 * first evaluation cannot clobber a draft, and reusing that guard here meant the
 * holidays never loaded whenever the company resolved *after* the page mounted —
 * `onMounted`'s fetch is a no-op without a company, and the watcher skipped the
 * one transition that would have corrected it. A holiday silently missing is
 * worse than a stale one, so the list is dropped before the refetch here too.
 *
 * No `immediate`: when the company is already resolved the mount below fetches,
 * and a second call would be a duplicate request for the same list.
 */
watch(companyId, (id, prev) => {
  if (!id || String(id) === String(prev)) return
  holidays.value = []
  fetchHolidaysList()
})

const fetchShiftTemplatesList = async () => {
  shiftTemplates.value = await fetchShiftTemplatesApi()
}

const fetchShiftTemplates24hList = async () => {
  try {
    shiftTemplates24h.value = await fetchShiftTemplates24hApi()
  } catch (e) {
    console.error('Failed to load 24-hour shift templates', e)
    shiftTemplates24h.value = []
  }
}

const fetchLeaves = () => {
  const cId = String(companyId.value ?? '')
  const ws = selectedWeek.value.start
  const weekStartStr = `${ws.getFullYear()}-${String(ws.getMonth() + 1).padStart(2, '0')}-${String(ws.getDate()).padStart(2, '0')}`
  const allLeaves = getStoredLeaves().filter((l) => String(l.companyId) === cId)
  // Only locally-stored leaves are cleared and rebuilt here. Leaves that arrived
  // in the monthly payload are part of the rendered schedule; clearing every
  // isLeave shift would blank them on each refresh.
  shifts.value = shifts.value.filter((s) => !s.isLocalLeave)
  const apiLeaveDays = new Set(
    shifts.value.filter((s) => s.isLeave).map((s) => `${s.userId}|${s.date}`),
  )
  const weekStart = new Date(weekStartStr + 'T00:00:00')
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekEnd.getDate() + 6)
  allLeaves.forEach((leave) => {
    if (!leave.start_date) return
    const ls = new Date(leave.start_date + 'T00:00:00')
    const le = new Date((leave.end_date || leave.start_date) + 'T00:00:00')
    if (ls > weekEnd || le < weekStart) return
    const leaveTypeName =
      leaveTypes.value.find((lt) => lt.id === leave.leave_type)?.name ||
      leave.leave_type_name ||
      'On leave'
    for (let d = new Date(ls); d <= le; d.setDate(d.getDate() + 1)) {
      const daysDiff = Math.round((d.getTime() - weekStart.getTime()) / (1000 * 60 * 60 * 24))
      if (daysDiff >= 0 && daysDiff < 7) {
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        // The backend already returned this day as leave — a local copy would
        // draw a second identical chip in the same cell.
        if (apiLeaveDays.has(`${leave.employee_id}|${dateStr}`)) continue
        shifts.value.push({
          id: `leave-${leave.localId}-${daysDiff}`,
          assignmentId: leave.localId,
          userId: leave.employee_id,
          day: daysDiff,
          startTime: null,
          endTime: null,
          position: leaveTypeName,
          shiftTypeId: null,
          site: null,
          department: null,
          status: 'approved',
          date: dateStr,
          isLeave: true,
          isLocalLeave: true,
          leaveTypeName,
        })
      }
    }
  })
}

const renderPage = () => {
  const start = (schedulePage.value - 1) * schedulePageSize.value
  const end = start + schedulePageSize.value
  const employeesData = filteredAllSchedules.value.slice(start, end)

  users.value = employeesData
    .filter((emp) => !isEmployeeTerminated(emp.employee || emp))
    .map((emp) => ({
      id: emp.employee?.id || emp.id,
      name: emp.employee?.full_name || emp.full_name || emp.name || `Employee ${emp.id}`,
      email: emp.employee?.email || emp.email || '',
      photo: getEmployeePhoto(emp.employee || emp) || '',
    }))

  shifts.value = []
  const ws = selectedWeek.value.start
  const weekStartStr = `${ws.getFullYear()}-${String(ws.getMonth() + 1).padStart(2, '0')}-${String(ws.getDate()).padStart(2, '0')}`
  const weekStartLocal = new Date(weekStartStr + 'T00:00:00')
  const weekEndLocal = new Date(weekStartLocal)
  weekEndLocal.setDate(weekEndLocal.getDate() + 6)

  employeesData.forEach((empData) => {
    const employee =
      empData.employee && typeof empData.employee === 'object'
        ? empData.employee
        : empData.id
          ? empData
          : null
    if (!employee?.id) return
    const scheduleList = empData.schedules || empData.schedule || empData.schedule_list || []
    const parsedSchedules =
      typeof scheduleList === 'string' ? safeParseJson(scheduleList, []) : scheduleList
    if (!Array.isArray(parsedSchedules) || parsedSchedules.length === 0) return
    parsedSchedules.forEach((schedule, sIndex) => {
      if (!schedule.date) return
      const scheduleDateStr = schedule.date.substring(0, 10)
      const scheduleDate = new Date(scheduleDateStr + 'T00:00:00')
      const daysDiff = Math.round(
        (scheduleDate.getTime() - weekStartLocal.getTime()) / (1000 * 60 * 60 * 24),
      )
      if (daysDiff < 0 || daysDiff >= 7) return
      // Leave is read before day off: a payload row can carry both flags, and
      // "Vacation Leave" tells the reader more than "Day off" when it does.
      const isLeaveShift = schedule.is_leave === true
      const isDayOffShift =
        !isLeaveShift &&
        (schedule.is_off === true ||
          schedule.is_day_off === true ||
          schedule.status === 'day_off' ||
          schedule.shift_type_name?.toLowerCase().includes('day off'))
      // Neither kind is worked, so neither carries times into the hour totals.
      const isNonWorking = isLeaveShift || isDayOffShift
      const leaveTypeName = isLeaveShift ? resolveLeaveTypeName(schedule) : null
      const startTime = isNonWorking
        ? null
        : schedule.actual_start_time?.substring(0, 5) ||
          schedule.start_time?.substring(0, 5) ||
          null
      const endTime = isNonWorking
        ? null
        : schedule.actual_end_time?.substring(0, 5) || schedule.end_time?.substring(0, 5) || null
      let shiftTypeId = schedule.shift_type || null
      let shiftTypeName = isDayOffShift ? 'Day Off' : schedule.shift_type_name || null
      if (!isDayOffShift && !shiftTypeName && startTime) {
        const match =
          shiftTypes.value.find((st) => {
            const stStart = st.default_start_time?.substring(0, 5)
            const stEnd = st.default_end_time?.substring(0, 5)
            return stStart === startTime && stEnd === endTime
          }) || shiftTypes.value.find((st) => st.default_start_time?.substring(0, 5) === startTime)
        if (match) {
          shiftTypeId = shiftTypeId || match.id
          shiftTypeName = match.name
        }
      }
      if (shiftTypeId && !shiftTypeName) {
        shiftTypeName = shiftTypes.value.find((st) => st.id === shiftTypeId)?.name || null
      }
      const resolvedAssignmentId = schedule.employee_assignment_id || schedule.assignment_id || null
      shifts.value.push({
        id: `${schedule.id}-${sIndex}`,
        assignmentId: resolvedAssignmentId,
        userId: employee.id,
        day: daysDiff,
        startTime,
        endTime,
        position:
          leaveTypeName || shiftTypeName || (startTime ? `${startTime}–${endTime}` : 'Shift'),
        shiftTypeId,
        shiftTemplateId: schedule.shift_template || schedule.shift_template_id || null,
        site: schedule.site || null,
        siteName: schedule.site_name || null,
        department: schedule.department || null,
        status: schedule.status || 'active',
        date: scheduleDateStr,
        is_off: isDayOffShift,
        isLeave: isLeaveShift,
        leaveTypeName,
      })
    })
  })

  schedulePagination.value = {
    page: schedulePage.value,
    page_size: schedulePageSize.value,
    count: filteredAllSchedules.value.length,
    next: null,
    previous: null,
  }
}

const mergeEmployeeData = (results) => {
  const map = new Map()
  results.forEach((rawResult) => {
    const list = Array.isArray(rawResult)
      ? rawResult
      : Array.isArray(rawResult?.results)
        ? rawResult.results
        : Array.isArray(rawResult?.data)
          ? rawResult.data
          : rawResult
            ? [rawResult]
            : []
    list.forEach((empData) => {
      const empId = empData.employee?.id || empData.id
      if (!empId) return
      if (map.has(empId)) {
        const existing = map.get(empId)
        const newSchedules = empData.schedules || empData.schedule || empData.schedule_list || []
        const existingSchedules = existing.schedules || []
        existing.schedules = [...existingSchedules, ...newSchedules]
      } else {
        map.set(empId, {
          ...empData,
          schedules: [...(empData.schedules || empData.schedule || empData.schedule_list || [])],
        })
      }
    })
  })
  return Array.from(map.values())
}

const refreshSingleEmployee = async (userId) => {
  refreshingRowUserId.value = userId
  try {
    const { start, end } = selectedWeek.value
    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const response = await fetchEmployeeSchedule(fmt(start), fmt(end), userId)
    const merged = mergeEmployeeData([response])
    if (merged.length === 0) return

    const updatedEmp = merged.find((e) => (e.employee?.id || e.id) == userId)
    if (!updatedEmp) {
      console.warn('Employee not found in refresh response, falling back to full refresh')
      await fetchData()
      return
    }

    const empId = updatedEmp.employee?.id || updatedEmp.id
    const weekKey = fmt(start)

    const idx = allSchedules.value.findIndex((e) => (e.employee?.id || e.id) == empId)
    if (idx !== -1) {
      allSchedules.value.splice(idx, 1, {
        ...allSchedules.value[idx],
        ...updatedEmp,
        schedules: updatedEmp.schedules || updatedEmp.schedule || updatedEmp.schedule_list || [],
      })
    }

    if (scheduleCache.value[weekKey]) {
      const cacheIdx = scheduleCache.value[weekKey].findIndex(
        (e) => (e.employee?.id || e.id) == empId,
      )
      if (cacheIdx !== -1) {
        scheduleCache.value[weekKey].splice(cacheIdx, 1, allSchedules.value[idx])
      }
    }

    renderPage()
    fetchLeaves()
  } catch (e) {
    console.error('Refresh single employee failed:', e)
    await fetchData()
  } finally {
    setTimeout(() => {
      refreshingRowUserId.value = null
    }, 600)
  }
}

const fetchData = async () => {
  isLoadingSchedule.value = true
  await nextTick()
  try {
    const token = authStore.token
    const cId = numericCompanyId()
    if (!token || !cId) {
      toast.error(!token ? 'Please log in to view schedules' : 'No company selected.')
      return
    }
    const ws = selectedWeek.value.start
    const weekEnd = selectedWeek.value.end
    const fmt = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const weekKey = fmt(ws)

    if (scheduleCache.value[weekKey]) {
      allSchedules.value = scheduleCache.value[weekKey]
    } else {
      const allResults = []
      let page = 1
      let hasMore = true

      while (hasMore) {
        const response = await fetchScheduleByDateRange(fmt(ws), fmt(weekEnd), {
          page: page,
          page_size: 10,
        })
        const merged = mergeEmployeeData([response])
        allResults.push(...merged)
        hasMore = schedulePagination.value.next !== null
        page++
      }

      const getFirstName = (fullName) => {
        if (!fullName) return ''
        return fullName.trim().split(' ')[0].toLowerCase()
      }

      allResults.sort((a, b) => {
        const nameA = getFirstName(a.employee?.full_name || a.full_name)
        const nameB = getFirstName(b.employee?.full_name || b.full_name)
        return nameA.localeCompare(nameB)
      })

      const existingIds = new Set(allResults.map((r) => r.employee?.id || r.id))
      employees.value.forEach((emp) => {
        if (!existingIds.has(emp.id) && !isEmployeeTerminated(emp)) {
          allResults.push({
            ...emp,
            employee: emp,
            schedules: [],
          })
        }
      })

      allResults.sort((a, b) => {
        const nameA = (a.employee?.full_name || a.full_name || '').trim().toLowerCase()
        const nameB = (b.employee?.full_name || b.full_name || '').trim().toLowerCase()
        return nameA.localeCompare(nameB)
      })

      scheduleCache.value[weekKey] = allResults
      allSchedules.value = allResults
    }

    renderPage()

    toast.notify({
      type: shifts.value.length ? 'positive' : 'info',
      message: allSchedules.value.length
        ? `Loaded ${allSchedules.value.length} employees`
        : 'No schedules found for the selected week.',
      timeout: allSchedules.value.length ? 2000 : 3000,
    })
  } catch (e) {
    console.error('FETCH ERROR:', e)
    toast.error('Failed to load schedules', { timeout: 5000 })
  } finally {
    isLoadingSchedule.value = false
  }
}

// ─── Recurring template change ────────────────────────────────────────────────
const onRecurringTemplateChange = (templateId) => {
  if (!templateId) {
    newSchedule.value.startTime = ''
    newSchedule.value.endTime = ''
    newSchedule.value.weekdays = []
    return
  }
  const template = recurringSchedules.value.find((r) => r.id === templateId)
  if (!template) return
  if (template.start_time) newSchedule.value.startTime = template.start_time.substring(0, 5)
  if (template.end_time) newSchedule.value.endTime = template.end_time.substring(0, 5)
  if (template.shift_type) newSchedule.value.position = template.shift_type
  if (template.is_rotating !== undefined) newSchedule.value.isRotating = template.is_rotating
  if (template.site) newSchedule.value.site = template.site
  if (template.department) newSchedule.value.department = template.department
  if (template.start_date) newSchedule.value.recurringStartDate = template.start_date
  if (template.end_date) newSchedule.value.recurringEndDate = template.end_date
  if (template.weekdays) {
    newSchedule.value.weekdays = parseWeekdays(template.weekdays)
  } else if (Array.isArray(template.rules) && template.rules.length) {
    newSchedule.value.weekdays = [
      ...new Set(template.rules.map((r) => r.weekday?.toLowerCase()).filter(Boolean)),
    ]
  }
  toast.info('Template loaded successfully', { timeout: 3000 })
}

const parseWeekdays = (weekdaysStr) => {
  if (!weekdaysStr) return []
  if (Array.isArray(weekdaysStr)) return weekdaysStr.map((d) => d.toString().trim().toLowerCase())
  return weekdaysStr
    .toString()
    .split(',')
    .map((d) => d.trim().toLowerCase())
}

// ─── Modal handlers ───────────────────────────────────────────────────────────
const openAddModal = () => {
  newSchedule.value = _freshSchedule()
  autoPlanError.value = ''
  addConflictWarning.value = false
  fetchEmployees()
  fetchShiftTemplatesList()
  fetchShiftTemplates24hList()
  // The automatic toggle has to know whether the chosen template already has a
  // plan, and another admin may have created one since the page loaded — so the
  // list is refreshed with the rest of the modal's lookups rather than trusted.
  fetchAutoPlans().catch(() => {})
  // The rotating form picks from `sites`, so refresh them here rather than
  // trusting whatever the page loaded on mount — the active company may have
  // changed since.
  fetchSites()
  // Payout groups are loaded by the companyId watcher when the page mounts, so
  // the modal no longer needs to fetch them itself.
  showAddModal.value = true
}

const openAutoPlans = () => {
  showAutoPlansDialog.value = true
}

const openSummaryDialog = () => {
  if (!departments.value.length) fetchDepartments().catch(() => {})
  if (!employees.value.length) fetchEmployees().catch(() => {})
  showSummaryDialog.value = true
}

const summaryDepartment = ref(null)

// Resolve active-contract departments lazily when a department is selected;
// the composable caches each employee and skips anyone already answered.
const loadSummaryEmployeeDepartments = () => {
  if (!showSummaryDialog.value || summaryDepartment.value == null) return
  const ids = employees.value
    .filter((emp) => summaryInlineDepartmentId(emp) == null)
    .map((emp) => emp.id)
  if (ids.length) ensureSummaryEmployeeDepartments(ids).catch(() => {})
}

const onSummaryDepartmentChange = (department) => {
  summaryDepartment.value = department ?? null
}

watch(
  () => [employees.value, showSummaryDialog.value, summaryDepartment.value],
  loadSummaryEmployeeDepartments,
)

const downloadScheduleSummary = async ({ month, year, department, employee, cutoff }) => {
  if (downloadingSummary.value) return
  const departmentLabel =
    departmentOptions.value.find((option) => String(option.value) === String(department))?.label ||
    ''
  const employeeLabel =
    summaryEmployeeOptions.value.find((option) => String(option.value) === String(employee))
      ?.label || ''

  downloadingSummary.value = true
  try {
    await downloadScheduleSummaryPdfApi({
      month,
      year,
      department,
      employee,
      cutoff,
      departmentLabel,
      employeeLabel,
    })
    showSummaryDialog.value = false
    toast.success('Schedule summary PDF downloaded.')
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Could not download the schedule summary PDF.'), {
      timeout: 8000,
    })
  } finally {
    downloadingSummary.value = false
  }
}

// The add form points at the management dialog when its chosen template is
// already automated. Opening that over a live add form would stack two
// persistent dialogs, so the draft is dismissed rather than left underneath.
const openAutoPlansFromAdd = () => {
  showAddModal.value = false
  openAutoPlans()
}

const openQuickAddModal = (userId, dayIdx) => {
  quickAdd.value = {
    userId,
    day: dayIdx,
    shifts: [{ shiftTemplate: null }],
    leaveType: null,
  }
  fetchShiftTemplatesList()
  showQuickAddModal.value = true
}

const openReassignModal = async (shift) => {
  await fetchSites()
  await fetchShiftTemplatesList()
  if (shift.isMerged && shift.shifts?.length > 1) {
    if (shift.shifts.find((s) => !s.assignmentId)) {
      toast.error('Cannot update — missing assignment ID on one of the shifts', { timeout: 5000 })
      return
    }
    const resolveTemplateId = (s) => {
      const fromTemplate = Number(s.shiftTemplateId) || null
      if (fromTemplate && shiftTemplates.value.find((t) => t.id === fromTemplate))
        return fromTemplate
      const fromType = Number(s.shiftTypeId) || null
      if (fromType && shiftTemplates.value.find((t) => t.id === fromType)) return fromType
      return fromTemplate || fromType
    }
    const mainTemplateId = resolveTemplateId(shift.shifts[0])
    reassignData.value = {
      assignmentId: null,
      shiftTemplateId: mainTemplateId,
      originalTemplateId: mainTemplateId,
      dualShifts: shift.shifts.map((s) => ({
        assignmentId: s.assignmentId,
        shiftTemplateId: resolveTemplateId(s),
        originalTemplateId: resolveTemplateId(s),
        originalTemplateName: s.position || 'N/A',
        originalSiteName: s.siteName || getSiteName(s.site),
        startTime: s.startTime,
        endTime: s.endTime,
      })),
      currentEmployee: shift.userId,
      date: shift.shifts[0].date,
      day: shift.day,
      isDualShift: true,
    }
    showReassignModal.value = true
    return
  }
  if (!shift.assignmentId) {
    toast.error('Cannot update this shift', {
      caption: 'Missing required field: Assignment ID',
      timeout: 5000,
    })
    return
  }
  const _fromTemplate = Number(shift.shiftTemplateId) || null
  const _fromType = Number(shift.shiftTypeId) || null
  const templateId =
    _fromTemplate && shiftTemplates.value.find((t) => t.id === _fromTemplate)
      ? _fromTemplate
      : _fromType && shiftTemplates.value.find((t) => t.id === _fromType)
        ? _fromType
        : _fromTemplate || _fromType
  reassignData.value = {
    assignmentId: shift.assignmentId,
    shiftTemplateId: templateId,
    originalTemplateId: templateId,
    originalTemplateName:
      shiftTemplates.value.find((t) => t.id === templateId)?.name ||
      shiftTemplates.value.find((t) => t.id === templateId)?.time_display ||
      shift.position ||
      'N/A',
    originalSiteName: shift.siteName || getSiteName(shift.site),
    originalTime: `${shift.startTime || ''} - ${shift.endTime || ''}`,
    originalDuration: shift.duration,
    currentEmployee: shift.userId,
    date: shift.date,
    day: shift.day,
    isDualShift: false,
    dualShifts: [],
  }
  showReassignModal.value = true
}

// ─── CRUD actions ─────────────────────────────────────────────────────────────
const resolveId = (val) => {
  if (val === null || val === undefined) return null
  const raw = typeof val === 'object' ? val?.value : val
  const n = parseInt(raw)
  return isNaN(n) ? null : n
}

/**
 * Auto-assign-recurring keys employees by UUID while the rest of this page
 * carries the numeric roster pk, so resolve through the roster rather than
 * sending whichever id the option happened to hold. Mirrors `rosterIdFor` in
 * AttendancePage.vue, in the opposite direction.
 */
const employeeUuid = (key) => {
  const found = employees.value.find((e) => e.id === key || e.uuid === key)
  return found?.uuid ?? (typeof key === 'string' ? key : null)
}

// ─── Rotating assignment preview ─────────────────────────────────────────────
// Rotating assignment is two calls: a read-only preview that decides the
// roster, then the submit that uses it. The preview is the only place the
// eligible employees and their slot requirements are known, so it also owns
// which employees the submit may send.
const rotatingPreview = ref(null)
const rotatingPreviewError = ref('')
const rotatingPreviewLoading = ref(false)
const rotatingSelectedIds = ref([])
// Signature of the draft the current preview describes, so a field change can
// be detected without re-fetching.
const rotatingPreviewKey = ref('')
const rotatingPreviewGuard = createRequestToken()

/** The exact values the preview and the submit both describe. */
function rotatingDraftParams(draft = newSchedule.value) {
  return {
    // Order matters: it is the rotation ring, so it is passed through as picked.
    siteIds: (draft.rotatingSites || []).map(resolveId).filter((id) => id !== null),
    shiftTemplate24hId: resolveId(draft.rotatingShiftTemplate),
    startDate: draft.recurringStartDate,
    endDate: draft.recurringEndDate,
    weekdays: draft.weekdays || [],
    force: !!draft.rotatingForce,
  }
}

function clearRotatingPreview() {
  rotatingPreview.value = null
  rotatingSelectedIds.value = []
  rotatingPreviewError.value = ''
  rotatingPreviewKey.value = ''
}

// Any change to the signed part of the draft invalidates the panel. Without
// this, a user could edit the dates after previewing and submit a batch the
// panel never described.
watch(
  () => rotatingPreviewSignature(rotatingDraftParams()),
  (next) => {
    if (next === rotatingPreviewKey.value) return
    // Claim a new token so a response for the abandoned draft cannot land, and
    // drop the panel (and its spinner) with it. A stale error clears too, so the
    // banner never describes a draft the user has already edited.
    if (rotatingPreview.value || rotatingPreviewLoading.value || rotatingPreviewError.value) {
      rotatingPreviewGuard.next()
      rotatingPreviewLoading.value = false
      clearRotatingPreview()
    }
  },
)

async function previewRotating() {
  const draft = newSchedule.value
  if (draft.scheduleType !== 'rotating') return
  if (!draft.recurringStartDate) return toast.error('Please select a start date.')
  if (!draft.recurringEndDate) return toast.error('Please select an end date.')
  if (!draft.rotatingShiftTemplate) return toast.error('Please select a shift template.')
  if (!draft.weekdays?.length) return toast.error('Please select at least one weekday.')
  const params = rotatingDraftParams(draft)
  if (!params.siteIds.length) return toast.error('Please select at least one site.')
  if (params.endDate < params.startDate) {
    return toast.error('The end date cannot be earlier than the start date.')
  }

  rotatingPreviewLoading.value = true
  rotatingPreviewError.value = ''
  const token = rotatingPreviewGuard.next()
  const requestKey = rotatingPreviewSignature(params)
  // A refresh of the same form keeps the user's deselections; a preview for a
  // different form starts from the server's own eligible list.
  const previousKey = rotatingPreviewKey.value
  try {
    const preview = await previewRotatingApi(params)
    if (!rotatingPreviewGuard.isCurrent(token)) return
    rotatingPreview.value = preview
    rotatingPreviewKey.value = requestKey
    // Preselect everyone the server says can rotate; deselecting is the user's
    // only edit, and sending every eligible employee is safe (overflow is
    // reported as a warning and not assigned).
    const eligibleIds = eligibleEmployeeIds(preview)
    rotatingSelectedIds.value =
      previousKey && previousKey === requestKey
        ? eligibleIds.filter((id) => rotatingSelectedIds.value.includes(id))
        : eligibleIds
    if (!eligibleIds.length) {
      toast.warning('No eligible employees were returned for these sites and dates.', {
        timeout: 8000,
      })
    }
  } catch (error) {
    if (!rotatingPreviewGuard.isCurrent(token)) return
    clearRotatingPreview()
    rotatingPreviewError.value = extractErrorMessage(error, 'Could not preview the rotation.')
    toast.error(rotatingPreviewError.value, { timeout: 8000 })
  } finally {
    if (rotatingPreviewGuard.isCurrent(token)) rotatingPreviewLoading.value = false
  }
}

// The plan already attached to the template chosen in the add form, and which
// selected people already belong to a different plan. Derived here rather than in
// the modal because the modal is presentational and the plans list is the page's.
const autoPlanForTemplate = computed(() =>
  planForRecurring(autoPlans.value, newSchedule.value.recurringSchedule),
)

const autoPlanEmployeeConflicts = computed(() => {
  if (!newSchedule.value.autoPlan) return []
  const uuids = (newSchedule.value.userIds || []).map(employeeUuid).filter(Boolean)
  if (!uuids.length) return []
  return planConflicts(autoPlans.value, newSchedule.value.recurringSchedule, uuids)
    .employeesInOtherPlans
})

const selectedRecurringTemplate = computed(() => {
  const id = newSchedule.value.recurringSchedule
  if (id == null) return null
  return recurringSchedules.value.find((row) => String(row.id) === String(id)) || null
})

/**
 * Shift templates used by the selected recurring schedule that carry no site.
 *
 * The API skips a shift with no site — for the manual expansion and for the
 * nightly job alike — so this is the one configuration mistake the client can
 * prove from payloads it already holds. A rule whose template is not in the
 * loaded list cannot be checked and is left out rather than guessed at.
 */
function recurringRulesWithoutSite(template) {
  const missing = new Set()

  for (const rule of recurringRules(template)) {
    const templateId = rule?.shift_template
    if (!templateId) continue

    const shiftTemplate = shiftTemplates.value.find(
      (row) => String(row.id) === String(templateId),
    )
    if (!shiftTemplate) continue

    const segments = parseShifts(shiftTemplate.shifts_detail || shiftTemplate.shifts)
    if (!segments.length) continue
    if (!segments.some((segment) => segment.site || segment.site_id)) {
      missing.add(shiftTemplate.name || `Template ${shiftTemplate.id}`)
    }
  }

  return [...missing]
}

/**
 * A template with no weekday rules can only produce an empty `recurring` array,
 * which the assignment endpoint answers without creating anything. Blocking it
 * here is better than a success toast over an empty week.
 */
const recurringTemplateIssue = computed(() => {
  const n = newSchedule.value
  if (n.scheduleType !== 'recurring' || !n.recurringSchedule) return ''

  const template = selectedRecurringTemplate.value
  if (!template) return ''
  if (!recurringRules(template).length) {
    return 'This recurring template has no weekday rules, so nothing can be generated from it. Add rules in Admin Settings → Shifts → Weekly Shift Templates.'
  }
  return ''
})

/**
 * Configuration that will silently reduce what is generated. Advisory, not a
 * block: an inactive template or a site-less shift type is a management problem,
 * not something the add form may fix by refusing the write.
 */
const recurringTemplateWarning = computed(() => {
  const n = newSchedule.value
  if (n.scheduleType !== 'recurring' || !n.recurringSchedule) return ''

  const template = selectedRecurringTemplate.value
  if (!template) return ''

  const notes = []
  if (template.is_active === false) {
    notes.push(
      'This template is inactive, so the automatic plan will not generate from it until it is reactivated.',
    )
  }

  const missingSites = recurringRulesWithoutSite(template)
  if (missingSites.length) {
    notes.push(
      `${missingSites.join(', ')} ${missingSites.length === 1 ? 'has' : 'have'} no site assigned; the API skips those shifts.`,
    )
  }

  return notes.join(' ')
})

// Guide Step 1: the plan is created against the recurring schedule's company, and
// a schedule without one cannot be automated. A template from another workspace
// fails the same way, so both are caught before the switch becomes usable rather
// than after a refused POST.
const autoPlanTemplateIssue = computed(() => {
  const n = newSchedule.value
  if (n.scheduleType !== 'recurring' || !n.recurringSchedule) return ''

  const template = selectedRecurringTemplate.value
  if (!template) return ''

  const templateCompany = recordCompanyId(template)
  if (templateCompany == null) {
    return 'This recurring template has no company, so it cannot be automated. Assign a company to the template first.'
  }
  if (companyId.value != null && String(templateCompany) !== String(companyId.value)) {
    return 'This recurring template belongs to another company. Switch to that company before automating it.'
  }
  return ''
})

// A failed attempt should not stay on screen after the admin changes the form.
watch(
  newSchedule,
  () => {
    autoPlanError.value = ''
  },
  { deep: true },
)

// A schedule can be accepted by the API and still create nothing. The assign
// response is the first place that shows it; the refreshed payload is the second.
// Neither is allowed to sit behind a success toast.
function assignmentFailureMessage(result) {
  if (!result || typeof result !== 'object') return ''

  const errors = Array.isArray(result.errors)
    ? result.errors.filter((item) => typeof item === 'string' && item.trim())
    : []
  if (errors.length) return errors.join('; ')

  for (const key of ['created', 'assigned', 'scheduled']) {
    if (typeof result[key] === 'number') {
      return result[key] === 0
        ? result.message || 'The server accepted the request but created no shifts.'
        : ''
    }
  }

  return ''
}

/** An employee row's schedule list, whether it arrived as an array or JSON text. */
function scheduleRowsOf(employeeRow) {
  const raw =
    employeeRow?.schedules ?? employeeRow?.schedule ?? employeeRow?.schedule_list ?? []
  const list = typeof raw === 'string' ? safeParseJson(raw, []) : raw
  return Array.isArray(list) ? list : []
}

function showScheduleCreatedToast(draft) {
  const scheduleLabel =
    draft.scheduleType === 'recurring'
      ? 'Recurring schedule'
      : draft.scheduleType === 'rotating'
        ? 'Rotating schedule'
        : 'Schedule'
  const startHint =
    draft.scheduleType === 'recurring' && draft.recurringStartDate
      ? ` Starting ${draft.recurringStartDate}.`
      : ''
  toast.success(`${scheduleLabel} created successfully!`, {
    caption: `Navigate to the correct week to see the new shifts.${startHint}`,
    icon: 'check_circle',
    timeout: 5000,
  })
}

const addSchedule = async () => {
  const n = newSchedule.value
  // Which branch this submit takes, decided once. `isAutoPlan` — not the POST
  // response — is what decides the success path: the create endpoint's body is
  // not documented and may be empty, and reading that emptiness as failure is
  // what produced the misleading "shifts created" toast.
  const isAutoPlan = n.scheduleType === 'recurring' && n.autoPlan
  autoPlanError.value = ''
  // Rotating takes its roster from the preview, so the manual picker is not part
  // of that form and must not block it.
  if (n.scheduleType !== 'rotating' && !n.userIds?.length) {
    return toast.error('Please select at least one employee.')
  }
  if (n.scheduleType === 'one-time') {
    if (!n.selectedDates?.length) return toast.error('Please select at least one date.')
    for (const s of n.oneTimeShifts) {
      if (!s.shiftTemplate) return toast.error('Please select a shift template for all shifts.')
    }
  }
  if (n.scheduleType === 'recurring') {
    if (!n.recurringStartDate) return toast.error('Please select a start date.')
    if (!n.recurringEndDate) return toast.error('Please select an end date.')
    if (!n.recurringSchedule) return toast.error('Please select a recurring template.')
    // The picker cannot produce a reversed range, but a template can carry its
    // own dates — and the plan API refuses end < start rather than clamping.
    if (n.recurringEndDate < n.recurringStartDate)
      return toast.error('The end date cannot be earlier than the start date.')
    if (recurringTemplateIssue.value) return toast.error(recurringTemplateIssue.value)
    if (isAutoPlan && autoPlanTemplateIssue.value) {
      autoPlanError.value = autoPlanTemplateIssue.value
      return toast.error(autoPlanTemplateIssue.value)
    }
  }
  // Built while validating the rotating form, then posted once the preview says
  // which employees it is for.
  let rotatingPayload = null
  // The create result, only for the automatic-plan branch. It carries the
  // server's generation warning; existence is decided by `isAutoPlan`.
  let autoPlanResult = null
  // Set by the manual recurring branch so the grid can be checked after the
  // refresh — an accepted request that created nothing must not toast success.
  let manualRecurringRequested = false
  let manualRecurringResult = null
  // The rotating POST's own body; read after the refresh for item-level errors.
  let rotatingResult = null
  if (n.scheduleType === 'rotating') {
    if (!n.recurringStartDate) return toast.error('Please select a start date.')
    if (!n.recurringEndDate) return toast.error('Please select an end date.')
    if (!n.rotatingShiftTemplate) return toast.error('Please select a shift template.')
    if (!n.weekdays?.length) return toast.error('Please select at least one weekday.')
    const params = rotatingDraftParams(n)
    // A rotation with no site isn't something to create quietly, so this fails
    // loudly rather than posting an empty `site_ids`.
    if (!params.siteIds.length) return toast.error('Please select at least one site.')
    if (params.endDate < params.startDate)
      return toast.error('The end date cannot be earlier than the start date.')
    // The preview is the roster. Submitting without one — or after a field
    // changed — would send employees the panel never showed.
    if (!rotatingPreview.value)
      return toast.error('Preview the eligible employees before assigning the rotation.')
    if (rotatingPreviewKey.value !== rotatingPreviewSignature(params))
      return toast.error('The form changed since the preview. Preview again before assigning.')
    const selectedIds = [...new Set(rotatingSelectedIds.value.filter(Boolean))]
    if (!selectedIds.length) return toast.error('Select at least one eligible employee.')
    rotatingPayload = {
      force: !!n.rotatingForce,
      items: [
        {
          employee_ids: selectedIds,
          site_ids: params.siteIds,
          shift_template_24h_id: params.shiftTemplate24hId,
          rotation_mode: n.rotationMode || 'daily',
          weekdays: n.weekdays || [],
          start_date: params.startDate,
          end_date: params.endDate,
        },
      ],
    }
  }
  isCheckingConflict.value = true
  addConflictWarning.value = false
  try {
    const cId = numericCompanyId()
    if (rotatingPayload) {
      rotatingResult = await assignRotatingApi(rotatingPayload)
    } else if (n.scheduleType === 'recurring' && n.autoPlan) {
      // One plan per recurring schedule, and one plan per employee. Both are
      // API rules; checking them here is what lets the message name the plan the
      // person already belongs to instead of surfacing a bare 400.
      const recurringId = resolveId(n.recurringSchedule)
      if (planForRecurring(autoPlans.value, recurringId)) {
        const message = 'This template already has an automatic plan. Edit it from Automatic plans.'
        autoPlanError.value = message
        return toast.warning(message)
      }

      const autoPlanEmployeeUuids = n.userIds.map(employeeUuid).filter(Boolean)
      if (autoPlanEmployeeUuids.length !== n.userIds.length) {
        const message = 'Could not resolve every selected employee. Reload the page and try again.'
        autoPlanError.value = message
        return toast.error(message)
      }

      const { employeesInOtherPlans } = planConflicts(
        autoPlans.value,
        recurringId,
        autoPlanEmployeeUuids,
      )
      if (employeesInOtherPlans.length) {
        const [first] = employeesInOtherPlans
        const message = `${first.name} is already in ${first.planName}. Remove them from that plan first.`
        autoPlanError.value = message
        return toast.error(message)
      }

      // No assignment call here: the plan is created and the nightly job owns
      // generation. Yesterday's flow — expanding the template's rules and
      // posting them — would be a second generator writing the same days.
      autoPlanResult = await createAutoPlan({
        recurring: recurringId,
        start_date: n.recurringStartDate,
        end_date: n.recurringEndDate,
        is_active: true,
        employee_ids: autoPlanEmployeeUuids,
      })
    } else if (n.scheduleType === 'recurring') {
      const template = selectedRecurringTemplate.value
      // Normalised rules, not `template.rules` directly: the list endpoint still
      // answers the older `weekdays` shape in some deployments, which used to
      // produce an empty `recurring` array that created nothing.
      const rules = recurringRules(template)
      if (!rules.length) {
        return toast.error(
          'This recurring template has no weekday rules, so no shifts can be generated.',
        )
      }
      const recurringEntries = rules.map((rule) => {
        const entry = {
          recurring_id: resolveId(n.recurringSchedule),
          weekday: rule.weekday,
          start_date: n.recurringStartDate,
          end_date: n.recurringEndDate,
        }
        const ruleShiftType = resolveId(rule.shift_type)
        const ruleShiftTemplate = resolveId(rule.shift_template)
        if (ruleShiftType) entry.shift_type = ruleShiftType
        else if (ruleShiftTemplate) entry.shift_template = ruleShiftTemplate
        if (n.startTime || rule.start_time) entry.start_time = n.startTime || rule.start_time
        if (n.endTime || rule.end_time) entry.end_time = n.endTime || rule.end_time
        return entry
      })
      const payload = {
        company_id: cId,
        employee_ids: n.userIds,
        recurring: recurringEntries,
      }
      manualRecurringRequested = true
      manualRecurringResult = await assignShift(payload)
    } else {
      const schedulePayloads = n.selectedDates.flatMap((dateStr) =>
        n.oneTimeShifts.map((shift) => {
          const templateId = resolveId(shift.shiftTemplate)
          const template = shiftTemplates.value.find((t) => t.id === templateId)
          const siteId = template?.site || template?.site_id
          return {
            date: dateStr,
            shift_template_id: templateId,
            site_id: siteId ? Number(siteId) : undefined,
          }
        }),
      )
      const payload = {
        company_id: cId,
        employee_ids: n.userIds,
        schedules: schedulePayloads,
      }
      await assignShift(payload)
    }
    showAddModal.value = false
    // Resolve the week before resetting the draft: a recurring template can start
    // on a day it does not cover, and jumping to the raw start date would land on
    // a week with no shifts — which reads as "nothing was created".
    const rangeStart = n.scheduleType === 'one-time' ? n.selectedDates?.[0] : n.recurringStartDate
    const targetIso =
      n.scheduleType === 'recurring' && rangeStart
        ? firstOccurrenceIso(rangeStart, recurringWeekdays(selectedRecurringTemplate.value)) ||
          rangeStart
        : rangeStart
    newSchedule.value = _freshSchedule()
    if (targetIso) {
      selectedWeek.value = getWeekRange(new Date(`${targetIso}T00:00:00`))
    }
    // Only assignments need a settling moment before the grid is re-read; a
    // plan has placed nothing, so there is nothing to wait for.
    if (!isAutoPlan) await new Promise((r) => setTimeout(r, 1200))
    scheduleCache.value = {}
    await fetchData()
    fetchLeaves()
    if (isAutoPlan) {
      // Nothing has been placed on the grid yet — the nightly job has not run.
      // Promising "shifts created" here would send the scheduler hunting for
      // rows that do not exist until tomorrow, so the toast says when they land.
      toast.success('Automatic recurring plan created', {
        caption: AUTO_PLAN_GENERATION_NOTE,
        icon: 'check_circle',
        timeout: 7000,
      })
      // The server answers a create with an advisory when generation will skip
      // something (a shift with no site, or a missing OFF shift type). That is a
      // warning about the plan, not a failure of the write.
      const warning = autoPlanResult?.warning || ''
      if (warning) toast.warning(warning, { timeout: 9000 })
      // Show the plan where it actually lives. An empty grid is otherwise
      // indistinguishable from a create that did nothing.
      showAutoPlansDialog.value = true
    } else if (manualRecurringRequested) {
      const responseIssue = assignmentFailureMessage(manualRecurringResult)
      // Check the refreshed payload, not the rendered page: the grid only builds
      // rows for the current 20-employee page, and the selected people may sort
      // onto a later one.
      const returnedShifts = allSchedules.value.some((row) => {
        const employeeId = row.employee?.id || row.id
        if (!n.userIds.some((id) => String(id) === String(employeeId))) return false
        return scheduleRowsOf(row).some((entry) => {
          const date = String(entry?.date || '').slice(0, 10)
          return date && date >= n.recurringStartDate && date <= n.recurringEndDate
        })
      })

      if (!returnedShifts) {
        toast.warning('The request was accepted, but no shifts came back for that range.', {
          caption:
            responseIssue ||
            'Check the template rules and the dates you submitted, and the assign response in the network tab.',
          timeout: 9000,
        })
      } else if (responseIssue) {
        toast.warning(responseIssue, { timeout: 9000 })
      } else {
        showScheduleCreatedToast(n)
      }
    } else if (rotatingResult) {
      const outcome = rotatingSubmitOutcome(rotatingResult)
      // A 200 can still carry a failed item, and the endpoint reports skips the
      // same way — both are read from the body, never inferred from the status.
      if (outcome.failures.length) {
        const reason = String(outcome.failures[0]?.error || '').trim()
        toast.error(reason || 'The server rejected the rotating assignment.', {
          caption: 'No assignments were created for the failed item.',
          timeout: 10000,
        })
      } else if (!outcome.assignmentsCreated) {
        // Accepted but empty: overflow, protected dates or a template with no
        // working shifts. A success toast here would send the scheduler hunting
        // for rows that do not exist.
        toast.warning('The request was accepted, but no assignments were created.', {
          caption: outcome.skipped.length
            ? `${outcome.skipped.length} date${
                outcome.skipped.length === 1 ? '' : 's'
              } skipped. Check the warnings for why.`
            : 'Check the rotation warnings for why nothing was placed.',
          timeout: 10000,
        })
      } else {
        const employeesLabel = `${outcome.employeesProcessed} employee${
          outcome.employeesProcessed === 1 ? '' : 's'
        } processed`
        const skippedLabel = outcome.skipped.length
          ? ` · ${outcome.skipped.length} date${outcome.skipped.length === 1 ? '' : 's'} skipped`
          : ''
        toast.success(
          `${outcome.assignmentsCreated} assignment${
            outcome.assignmentsCreated === 1 ? '' : 's'
          } created.`,
          {
            caption: `${employeesLabel}${skippedLabel}.`,
            icon: 'check_circle',
            timeout: 7000,
          },
        )
      }
      // One warning toast for the batch: each entry names a different part of
      // the same submit, so printing them separately buries the result toast.
      if (outcome.warnings.length) {
        toast.warning(outcome.warnings.map((warning) => warning.message).join(' '), {
          timeout: 10000,
        })
      }
    } else {
      showScheduleCreatedToast(n)
    }
  } catch (error) {
    if (isAutoPlan) {
      // Keep the reason on screen next to the switch. A plan refused by the API
      // (contract not acknowledged, endpoint missing) is exactly the case a
      // transient toast loses.
      autoPlanError.value = extractErrorMessage(error, 'Could not create the automatic plan')
      toast.error(autoPlanError.value, { timeout: 10000 })
    } else {
      handleScheduleError(error)
    }
  } finally {
    isCheckingConflict.value = false
  }
}

const quickAddSchedule = async () => {
  const { userId, day, shifts: qShifts } = quickAdd.value
  if (!userId || day === null) return toast.error('Employee and day are required.')
  for (let i = 0; i < qShifts.length; i++) {
    if (!qShifts[i].shiftTemplate)
      return toast.error(`Please select a shift template for shift ${i + 1}`)
  }
  isAddingShift.value = true
  try {
    const cId = numericCompanyId()
    const { start } = selectedWeek.value
    const targetDate = new Date(start)
    targetDate.setDate(targetDate.getDate() + day)
    const dateStr = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`
    await assignShift({
      company_id: cId,
      employee_ids: [userId],
      schedules: qShifts.map((shift) => {
        const templateId =
          typeof shift.shiftTemplate === 'object' ? shift.shiftTemplate.value : shift.shiftTemplate
        const template = shiftTemplates.value.find((t) => t.id === Number(templateId))
        const siteId = template?.site || template?.site_id
        return {
          date: dateStr,
          shift_template_id: Number(templateId),
          site_id: siteId ? Number(siteId) : undefined,
        }
      }),
    })
    toast.success(
      `${qShifts.length} shift${qShifts.length > 1 ? 's' : ''} added successfully for ${days[day]}!`,
      {
        icon: 'check_circle',
      },
    )
    showQuickAddModal.value = false
    quickAdd.value = { userId: null, day: null, shifts: [], leaveType: null }
    await refreshSingleEmployee(userId)
  } catch (error) {
    handleScheduleError(error)
  } finally {
    isAddingShift.value = false
  }
}

/**
 * Runs one write at a time and reports every outcome, in the
 * `Promise.allSettled` shape the toasts read.
 *
 * Sequential rather than concurrent on purpose. A dual shift's writes differ
 * only by `assignment_id` — same employee, same date, same target template —
 * so firing them together had the backend deciding two requests for one target
 * state at the same moment, which is how one reassign ended up recorded as two
 * assignments. In order also means a refusal on the first write is known before
 * the second is attempted.
 */
async function settleInOrder(items, run) {
  const results = []
  for (const item of items) {
    try {
      results.push({ status: 'fulfilled', value: await run(item) })
    } catch (error) {
      results.push({ status: 'rejected', reason: error })
    }
  }
  return results
}

/**
 * First step of a reassign: work out what would change, then ask.
 *
 * Nothing is written here. Reassigning a shift removes that day's attendance log
 * with it, so the admin is asked to confirm a consequence they cannot undo —
 * mirroring the contract-update confirm on EmployeesPage.
 */
const handleReassignShift = () => {
  // A second submit while the first is still in flight writes the same reassign
  // again, and a submit while the confirm dialog is open would arm it twice. The
  // form also submits on Enter from inside the template select, which the
  // disabled submit button does not stop.
  if (isReassigning.value || showReassignConfirm.value) return

  const r = reassignData.value
  const templateId = parseInt(r.shiftTemplateId)
  if (!templateId) {
    toast.warning('Select a shift template first.')
    return
  }

  // Every leg this submit could write, dual or single, in one shape.
  const legs = r.isDualShift
    ? r.dualShifts
    : [{ assignmentId: r.assignmentId, originalTemplateId: r.originalTemplateId }]

  // The dialog opens with the shift's current template already selected, so
  // "Update Shift" on an untouched form used to PATCH the shift onto the
  // template it was already on: nothing changed on screen, but the backend
  // recorded another assignment for the day. A leg already on the target needs
  // no write, and no leg needing one is not an error.
  const changing = legs.filter((leg) => parseInt(leg.originalTemplateId) !== templateId)
  if (!changing.length) {
    showReassignModal.value = false
    toast.info('That shift already uses this template — nothing to update.')
    return
  }

  // Legs are keyed by the assignment the PATCH targets, so two legs reported
  // under one assignment id (or with none at all) are one write, not two.
  const seen = new Set()
  const writes = changing.filter((leg) => {
    const key = String(leg.assignmentId ?? '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  const template = shiftTemplates.value.find((t) => t.id === templateId)
  const resolvedCompanyId = template?.company?.id || template?.company_id || companyId.value

  pendingReassign.value = {
    templateId,
    writes,
    companyId: parseInt(resolvedCompanyId),
    employeeId: r.currentEmployee,
  }
  showReassignConfirm.value = true
}

/**
 * Second step: the confirmed reassign. Runs exactly what the warning described —
 * the target template and the assignment ids were captured when it was asked.
 */
const commitReassign = async () => {
  const pending = pendingReassign.value
  if (!pending || isReassigning.value) return

  const r = reassignData.value
  const { templateId, writes, companyId: reassignCompanyId, employeeId } = pending

  isReassigning.value = true
  try {
    const results = await settleInOrder(writes, (leg) =>
      reassignShiftApi({
        employee_id: employeeId,
        company_id: reassignCompanyId,
        date: r.date,
        shift_template_id: templateId,
        assignment_id: leg.assignmentId,
      }),
    )
    const failed = results.filter((x) => x.status === 'rejected')
    const done = results.length - failed.length

    // Before the toasts, and regardless of the mix: whatever landed has to
    // reach the grid.
    await refreshSingleEmployee(employeeId)

    // The reassign took the attendance log for that day with it, but the month
    // cache is keyed by company and would keep serving the old punch times until
    // it expires — so the Attendance page would keep showing the log the confirm
    // dialog just promised was gone. Keyed by `companyId.value` and not by the
    // payload's `company_id`, which is resolved from the template and can differ
    // in type, which would miss the prefix and purge nothing.
    if (done) invalidateAttendanceCache(companyId.value)

    if (failed.length && !done) {
      toast.error(extractErrorMessage(failed[0].reason, 'Failed to reassign shift.'), {
        timeout: 6000,
      })
      return
    }
    if (failed.length) {
      toast.warning(`${done} of ${results.length} shifts updated.`, {
        caption: extractErrorMessage(failed[0].reason, 'The rest were refused'),
        timeout: 6000,
      })
    } else {
      toast.success(
        writes.length > 1
          ? `${writes.length} shifts updated successfully!`
          : 'Shift updated successfully!',
        { icon: 'check_circle', timeout: 3000 },
      )
    }
    showReassignModal.value = false
  } catch (error) {
    console.error('Reassign failed:', error)
    toast.error(extractErrorMessage(error, 'Failed to reassign shift.'), { timeout: 6000 })
  } finally {
    isReassigning.value = false
    showReassignConfirm.value = false
    pendingReassign.value = null
  }
}

// ─── Day off ────────────────────────────────────────────────────────────────
// Assigning a day off is one PATCH that replaces whatever is on that day, and it
// used to fire straight from a card button — a scheduler tidying one cell could
// take somebody's shift away with a single click, and nothing on screen said it
// had happened. All three entry points now ask first, and the write lives in
// `commitDayOff` rather than in the handler that opens the dialog, so `:loading`
// covers it and a second click cannot write the same day off twice.

/**
 * First step: work out what the day off would replace, freeze it, then ask.
 *
 * `pendingDayOff` carries everything the write needs — the employee, the dates,
 * the sites, the row to spin, and the row to patch on success — so `commitDayOff`
 * reads only that, never the grid. The grid is live underneath an open dialog: a
 * refresh, a filter change or the row payload landing can all replace the row the
 * dialog was opened over, and a confirm that re-read its subject would then
 * describe a day other than the one it is about to change.
 *
 * Mirrors the reassign gate above it and the card-status gate on Access Cards —
 * same split, same reason.
 */
function requestDayOff(pending, confirm) {
  // A second open while one is in flight, or a click on another cell while the
  // dialog is up, would leave `pendingDayOff` describing a day the dialog is not
  // showing.
  if (isAssigningDayOff.value || showDayOffConfirm.value) return

  pendingDayOff.value = pending
  dayOffConfirm.value = confirm
  showDayOffConfirm.value = true
}

/** The day-off button on a single shift's card. */
const requestDayOffForShift = (element) => {
  const cId = numericCompanyId()

  requestDayOff(
    {
      kind: 'shift',
      employeeId: element.userId,
      payload: {
        employee_id: element.userId,
        company_id: cId,
        date: element.date,
        site_id: parseInt(element.site),
      },
      // The card's own spinner, keyed on the row the confirm was opened over.
      elementId: element.id,
    },
    buildDayOffConfirm({
      employeeName: getEmployeeName(element.userId),
      date: element.date,
      dayLabel: days[element.day],
      mode: 'shift',
      shifts: [element],
    }),
  )
}

/** The same button on a dual-shift day: one day off across both legs. */
const requestDayOffForDual = (mergedElement) => {
  const cId = numericCompanyId()
  // The day-off payload names no assignment, so both legs of a dual shift on one
  // day at one site produce the *same* request — sending it twice asked the
  // backend to record the same day off twice. One write per distinct payload,
  // and in order rather than at once, for the reason `settleInOrder` documents.
  const seen = new Set()
  const payloads = mergedElement.shifts
    .map((s) => ({
      employee_id: mergedElement.userId,
      company_id: cId,
      date: s.date,
      site_id: parseInt(s.site),
    }))
    .filter((payload) => {
      const key = `${payload.date}|${payload.site_id}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })

  requestDayOff(
    {
      kind: 'dual',
      employeeId: mergedElement.userId,
      payloads,
      elementId: mergedElement.id,
    },
    buildDayOffConfirm({
      employeeName: getEmployeeName(mergedElement.userId),
      // The group carries no date of its own — `splitDayShifts` builds it from
      // the day's shifts — so the date comes off the first leg.
      date: mergedElement.shifts[0]?.date,
      dayLabel: days[mergedElement.day],
      mode: 'dual',
      shifts: mergedElement.shifts,
    }),
  )
}

/**
 * The confirmed day off.
 *
 * Reads only `pendingDayOff`, so it writes exactly what the confirmation
 * described. The refetch is unconditional and comes after the toast, for the
 * reason it is everywhere else: a write that reported failure may still have
 * landed, and the grid is the only thing that can say what the day looks like now.
 */
async function commitDayOff() {
  const pending = pendingDayOff.value
  if (!pending || isAssigningDayOff.value) return

  // Held in locals because the `finally` below clears the ref the confirm reads.
  const { employeeId, elementId } = pending

  isAssigningDayOff.value = true
  // Whichever spinner the entry point owns: the card button for a shift it is
  // replacing, the empty cell's `+` for a day it is filling.
  if (elementId != null) assigningDayOffId.value = elementId
  else quickActionLoading.value = pending.quickKey ?? null

  try {
    if (pending.kind === 'dual') {
      const results = await settleInOrder(pending.payloads, (payload) => assignDayOffApi(payload))
      const failed = results.filter((x) => x.status === 'rejected')
      const done = results.length - failed.length

      await refreshSingleEmployee(employeeId)

      if (failed.length && !done) {
        toast.error(extractErrorMessage(failed[0].reason, 'Failed to assign day off.'), {
          timeout: 5000,
        })
      } else if (failed.length) {
        toast.warning(`Day off assigned to ${done} of ${results.length} shifts.`, {
          caption: extractErrorMessage(failed[0].reason, 'The other was refused'),
          timeout: 6000,
        })
      } else {
        toast.success('Day off assigned!', {
          caption: `${getEmployeeName(employeeId)}'s dual shift changed to Day Off`,
          icon: 'event_busy',
          timeout: 3000,
        })
      }
      return
    }

    await assignDayOffApi(pending.payload)

    // The single-shift path is the only one that can patch its own row in place:
    // the grid keys its local rows by the server's assignment id, so replacing
    // the payload in place is what keeps the card from jumping out of its cell
    // before the refetch lands.
    if (pending.kind === 'shift') {
      const idx = shifts.value.findIndex((s) => s.id === elementId)
      if (idx !== -1)
        shifts.value[idx] = {
          ...shifts.value[idx],
          position: 'Day Off',
          startTime: null,
          endTime: null,
        }
      toast.success('Day off assigned!', {
        caption: `${getEmployeeName(employeeId)}'s shift changed to Day Off`,
        icon: 'event_busy',
        timeout: 3000,
      })
    } else {
      toast.success('Day off assigned!', {
        caption: `${getEmployeeName(employeeId)} — ${pending.dayLabel}`,
        icon: 'event_busy',
        timeout: 3000,
      })
    }

    await refreshSingleEmployee(employeeId)
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Failed to assign day off.'), { timeout: 5000 })
  } finally {
    isAssigningDayOff.value = false
    assigningDayOffId.value = null
    quickActionLoading.value = null
    showDayOffConfirm.value = false
    dayOffConfirm.value = null
    pendingDayOff.value = null
  }
}

const quickDirectAssign = async (userId, dayIdx, type, leaveSubType = null) => {
  const key = `${userId}-${dayIdx}-${type}`
  const { start } = selectedWeek.value
  const targetDate = new Date(start)
  targetDate.setDate(targetDate.getDate() + dayIdx)
  const dateStr = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(targetDate.getDate()).padStart(2, '0')}`

  // Day off asks first, and the spinner belongs to the commit rather than to this
  // handler: starting it here would put a busy marker on a cell whose day off had
  // not been agreed to yet, and it would stay on screen through the whole time
  // the dialog is open. Everything else the cell can offer writes directly.
  if (type === 'dayoff') {
    const siteId = parseInt(sites.value[0]?.id)
    if (!siteId) {
      toast.error('No sites available to assign day off.')
      return
    }
    requestDayOff(
      {
        kind: 'empty',
        employeeId: userId,
        // The date comes off the week shown when the dialog opened, not off the
        // week on screen when Confirm is pressed.
        payload: {
          employee_id: userId,
          company_id: numericCompanyId(),
          date: dateStr,
          site_id: siteId,
        },
        dayLabel: days[dayIdx],
        quickKey: key,
      },
      buildDayOffConfirm({
        employeeName: getEmployeeName(userId),
        date: dateStr,
        dayLabel: days[dayIdx],
        mode: 'empty',
      }),
    )
    return
  }

  quickActionLoading.value = key
  try {
    const cId = String(companyId.value ?? '')
    if (type === 'leave') {
      const leaveType = leaveTypes.value.find((lt) => lt.id === leaveSubType)
      if (!leaveType) {
        return toast.error('Invalid leave type selected.')
      }
      const payload = {
        employee_id: userId,
        leave_type: leaveType.id,
        start_date: dateStr,
        end_date: dateStr,
        hours: 8,
        reason: leaveType.name || 'Leave',
        company_id: cId,
      }
      const postRes = await applyLeaveForEmployee(payload)
      const apiLeaveId = postRes?.id ?? null
      const localId = `${userId}-${dateStr}-${leaveType.id}-${Date.now()}`
      saveLeaveToStorage({
        localId,
        apiId: apiLeaveId,
        companyId: cId,
        employee_id: userId,
        leave_type: leaveType.id,
        leave_type_name: leaveType.name,
        start_date: dateStr,
        end_date: dateStr,
      })
      toast.success(`${leaveType.name} assigned!`, {
        caption: `${getEmployeeName(userId)} — ${days[dayIdx]}`,
        icon: 'beach_access',
        timeout: 3000,
      })
    }
    await refreshSingleEmployee(userId)
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Failed to assign leave.'), { timeout: 5000 })
  } finally {
    quickActionLoading.value = null
  }
}

const handleScheduleError = (error) => {
  // The bulk-create endpoint is the only one that answers with an `errors`
  // array of its own, and each entry names a different row — so they are all
  // worth printing, joined. Everything else goes through the shared formatter,
  // which unlike the chain this replaces refuses an HTML body: a raw string
  // branch with no markup guard used to drop Django's entire 500 page into
  // this toast, and `multiLine` with a 10-second timeout made it unmissable.
  const errors = error.response?.data?.errors
  const msg =
    Array.isArray(errors) && errors.length
      ? errors.join('; ')
      : extractErrorMessage(error, 'Failed to create schedule')
  toast.error(msg, { timeout: 10000 })
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────
onMounted(async () => {
  await fetchSitesAndDepartments()
  await fetchEmployees()
  await fetchLeaveTypes()
  await fetchShiftTemplatesList()
  await fetchData()
  fetchLeaves()
  // Last, and not awaited: the holidays are an overlay the table derives
  // reactively, so nothing on screen is waiting for them, and holding the grid's
  // first paint for a calendar lookup would be a bad trade. The watcher above
  // covers the company resolving after this point.
  fetchHolidaysList()
})
</script>

<style scoped>
/* ============================================================================
   SCHEDULE PAGE
   ----------------------------------------------------------------------------
   A scheduling board rather than a page of stacked sections. Was: page header,
   three KPI cards, a "Schedule Overview" filter strip, a plain table, a
   pagination bar — five bands before you reached a shift. Now: page header, then
   one board card whose toolbar carries the week and whose footer carries
   coverage and paging.
   ========================================================================== */
.sched-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Page header ── */
.sched-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.sched-head__titles {
  min-width: 0;
}

.sched-head__title {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
  line-height: 1.2;
}

.sched-head__sub {
  margin: 3px 0 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

/* ── Buttons ── */
.sched-head__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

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

/* The quieter half of the header pair: automation is a management surface, not
   the page's primary action. */
.btn-secondary {
  height: 38px;
  padding: 0 14px;
  border-radius: var(--dash-r-md);
  border: 1px solid var(--dash-line-strong);
  background: var(--dash-surface);
  color: var(--dash-ink-2);
  font-size: var(--wg-t-sm);
  font-weight: 600;
}
.btn-secondary:hover {
  background: var(--dash-n-50);
  color: var(--dash-ink);
}

.sched-head__count {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: var(--dash-r-pill);
  background: var(--dash-brand);
  color: #fff;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
}

/* ── Board ── */
.sched-board {
  /* Clips the four corners so rows and the footer cannot paint over the radius.
     It does not constrain height — the card grows with the grid, which now
     renders every row on the page rather than scrolling inside a fixed frame. */
  overflow: clip;
}

/* ── Footer ── */
.sched-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 16px;
  border-top: 1px solid var(--dash-line);
  background: var(--dash-n-25);
  flex-wrap: wrap;
}

.sched-foot__left {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.sched-foot__stat {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink);
  white-space: nowrap;
}

.sched-foot__sep {
  width: 1px;
  height: 14px;
  background: var(--dash-line-strong);
}

.sched-foot__range {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.sched-foot__size {
  width: 132px;
}
.sched-foot__size :deep(.q-field__control) {
  height: 32px;
  min-height: 32px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-surface);
}
.sched-foot__size :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  min-height: 32px;
  padding: 0;
}
.sched-foot__size :deep(.q-field__marginal) {
  height: 32px;
  color: var(--dash-ink-4);
}

.sched-pager :deep(.q-btn) {
  min-width: 30px;
  min-height: 30px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-3);
}
.sched-pager :deep(.q-btn:hover) {
  background: var(--dash-n-100);
  color: var(--dash-ink);
}
.sched-pager :deep(.q-btn--active) {
  background: var(--dash-surface);
  border: 1px solid var(--dash-line-strong);
  color: var(--dash-ink);
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}

/* ============================================================================
   RESPONSIVE
   ----------------------------------------------------------------------------
   A seven-day grid has a floor: seven columns plus the employee column cannot
   usefully compress below about 950px. Rather than shrink the type until it is
   unreadable — which the old table did, down to 10px — the grid keeps its cell
   size and scrolls horizontally, with the employee column pinned so the row you
   are reading stays identified.
   ========================================================================== */
@media (max-width: 1024px) {
  .sched-head__title {
    font-size: var(--wg-t-xl);
  }
  .sched-foot {
    padding: 10px 14px;
  }
  .sched-foot__stat,
  .sched-foot__sep {
    display: none;
  }
}

@media (max-width: 640px) {
  .sched-head {
    align-items: stretch;
  }
  .sched-head__actions {
    width: 100%;
  }
  .sched-head .btn-primary,
  .sched-head .btn-secondary {
    flex: 1;
  }
  .sched-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .sched-foot__left {
    justify-content: space-between;
  }
  .sched-pager {
    align-self: center;
  }
}
</style>

<style>
/* The empty-cell add menu teleports to the body. */
.add-menu {
  border-radius: var(--dash-r-md) !important;
  border: 1px solid var(--dash-line);
  box-shadow: var(--dash-shadow-lg) !important;
}
.add-menu__list {
  min-width: 196px;
  padding: 5px;
}
.add-menu__item {
  min-height: 33px;
  padding: 0 9px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-2);
}
.add-menu__item:hover {
  background: var(--dash-n-50);
  color: var(--dash-ink);
}
.add-menu__item .q-item__section--avatar {
  min-width: 26px;
  padding-right: 10px;
  color: var(--dash-ink-4);
}
.add-menu__item--muted {
  color: var(--dash-ink-4);
  font-size: var(--wg-t-xs);
  pointer-events: none;
}
.add-menu__header {
  padding: 6px 9px 3px;
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-ink-4);
  min-height: 0;
  line-height: 1.3;
}
.add-menu__sep {
  margin: 4px 0;
  background: var(--dash-line-soft);
}
</style>
