<template>
  <PageShell fluid>
    <div class="requests-page">
      <!-- Page header -->
      <header class="page-head">
        <div class="page-identity">
          <h1 class="page-heading">Requests</h1>
          <div class="page-meta">
            <template v-if="companyName">
              <span class="page-meta-item">{{ companyName }}</span>
              <span class="page-meta-dot" aria-hidden="true">·</span>
            </template>
            <span :class="['page-meta-item', { waiting: totalPending > 0 }]">
              {{ pendingSummary }}
            </span>
            <span class="page-meta-dot" aria-hidden="true">·</span>
            <span class="page-meta-item page-meta-live">
              <span class="live-dot" aria-hidden="true"></span>
              Updated {{ lastUpdatedLabel }}
            </span>
          </div>
        </div>

        <div class="page-actions">
          <q-btn
            round
            flat
            icon="refresh"
            class="refresh-btn"
            @click="handleRefresh"
            :loading="refreshLoading"
          >
            <q-tooltip>Refresh</q-tooltip>
          </q-btn>
          <span class="action-divider" aria-hidden="true"></span>
          <q-btn
            v-if="activeTab === 'leave'"
            unelevated
            no-caps
            icon="add"
            label="Apply leave"
            class="primary-action-btn"
            @click="openApplyLeaveModal"
          />
          <q-btn
            v-else-if="activeTab === 'overtime'"
            unelevated
            no-caps
            icon="add"
            label="Overtime advance"
            class="primary-action-btn"
            @click="openOvertimeAdvanceModal"
          />
          <q-btn
            v-else-if="activeTab === 'compensable'"
            unelevated
            no-caps
            icon="add"
            label="Apply compensable time"
            class="primary-action-btn"
            @click="openCompensableApplyModal"
          />
          <q-btn-toggle
            v-else-if="activeTab === 'cash_advance'"
            v-model="caViewMode"
            no-caps
            unelevated
            :options="[
              { label: 'All requests', value: 'all', icon: 'list' },
              { label: 'By cutoff', value: 'cutoff', icon: 'calendar_today' },
            ]"
            class="view-toggle"
          />
        </div>
      </header>

      <!-- Work surface: tabs ride the card's top edge, then one stat/filter
           band, then the table. -->
      <section class="queue-content">
        <div class="tab-bar-row">
          <nav class="tab-bar" aria-label="Request queues">
            <button
              v-for="queue in queues"
              :key="queue.key"
              type="button"
              :class="['queue-tab', { active: activeTab === queue.key }]"
              :aria-pressed="activeTab === queue.key"
              @click="activeTab = queue.key"
            >
              <q-icon :name="queue.icon" size="18px" class="queue-tab-icon" />
              <span class="queue-tab-label">{{ queue.label }}</span>
              <span v-if="queue.pending > 0" class="queue-tab-count">
                {{ queue.pending }}
                <q-tooltip>{{ queue.pending }} pending</q-tooltip>
              </span>
            </button>
          </nav>
          <div class="tab-bar-aside">
            <RequestStatsCards
              class="tab-bar-stats"
              :active-tab="activeTab"
              :leave-stats="leaveStats"
              :overtime-stats="overtimeStats"
              :ca-statistics="caStatistics"
              :swap-statistics="swapStatistics"
              :compensable-stats="compensableStats"
            />
          </div>
        </div>

        <!-- Tab Panels -->
        <q-tab-panels v-model="activeTab" class="tab-panels">
          <q-tab-panel name="leave" class="tab-panel-content">
            <RequestLeaveTable
              :rows="filteredLeaveRequests"
              :employee-index="employeeIndex"
              :loading="loading || resolvingGroups"
              :action-loading="actionLoading"
              :submitting="leaveSubmitting"
              :recommend-loading="recommendLoading"
              :selected-ids="selectedLeaveIds"
              :status-filter="statusFilter"
              :search="searchTerm"
              :payroll-group-filter="leavePayrollGroupFilter"
              :payroll-group-options="payrollGroupOptions"
              :cutoff-filter="leaveCutoffFilter"
              :cutoff-options="requestCutoffOptions"
              @update:status-filter="statusFilter = $event"
              @update:search="searchTerm = $event"
              @update:payroll-group-filter="leavePayrollGroupFilter = $event"
              @update:cutoff-filter="leaveCutoffFilter = $event"
              @toggle-selection="toggleLeaveSelection"
              @toggle-select-all="toggleSelectAllLeave"
              @clear-selection="clearLeaveSelection"
              @view-details="openLeaveDetails"
              @approve="approveRequest"
              @reject="rejectRequest"
              @recommend-rejection="openLeaveRecommendation"
              @remove-recommendation="clearLeaveRecommendation"
              @bulk-approve="bulkApproveLeave"
              @bulk-reject="bulkRejectLeave"
            />
          </q-tab-panel>

          <q-tab-panel name="overtime" class="tab-panel-content">
            <RequestOvertimeTable
              :rows="filteredOvertimeRequests"
              :employee-index="employeeIndex"
              :loading="overtimeLoading || resolvingGroups"
              :submitting="overtimeSubmitting"
              :selected-ids="selectedOvertimeIds"
              :editable-hours="overtimeEditableHours"
              :status-filter="overtimeStatusFilter"
              :search="overtimeSearch"
              :payroll-group-filter="overtimePayrollGroupFilter"
              :payroll-group-options="payrollGroupOptions"
              :cutoff-filter="overtimeCutoffFilter"
              :cutoff-options="requestCutoffOptions"
              :sort-by="overtimeSortBy"
              @update:status-filter="overtimeStatusFilter = $event"
              @update:search="overtimeSearch = $event"
              @update:payroll-group-filter="overtimePayrollGroupFilter = $event"
              @update:cutoff-filter="overtimeCutoffFilter = $event"
              @update:sort-by="overtimeSortBy = $event"
              @update:editable-hours="setOvertimeEditableHours"
              @toggle-selection="toggleOvertimeSelection"
              @toggle-select-all="toggleSelectAllOvertime"
              @clear-selection="clearOvertimeSelection"
              @view-details="openOvertimeDetail"
              @approve="approveOvertimeSingle"
              @reject="rejectOvertimeSingle"
              @bulk-approve="bulkApproveOvertime"
              @bulk-reject="bulkRejectOvertime"
            />
          </q-tab-panel>

          <q-tab-panel name="cash_advance" class="tab-panel-content">
            <div class="panel-surface">
              <RequestCashAdvanceTable
                v-if="caViewMode === 'all'"
                :rows="filteredCaRequests"
                :employee-index="employeeIndex"
                :loading="loading || resolvingGroups"
                :ca-filter-status="caFilterStatus"
                :ca-status-options="caStatusOptions"
                :ca-pagination="caPagination"
                :search="searchTerm"
                :payroll-group-filter="caPayrollGroupFilter"
                :payroll-group-options="payrollGroupOptions"
                @update:ca-filter-status="caFilterStatus = $event"
                @update:search="searchTerm = $event"
                @update:payroll-group-filter="caPayrollGroupFilter = $event"
                @view="viewCaRequest"
                @approve="openCaApprovalModal"
              />

              <RequestCashAdvanceCutoff
                v-else
                :logs="caDisbursementLogs"
                :employee-index="employeeIndex"
                :loading="loading"
                :expanded-log-id="selectedCaDisbursementLog"
                :cutoff-requests="caCutoffRequests"
                :cutoff-loading="caCutoffLoading"
                :search="caCutoffSearch"
                @expand="selectCaDisbursementLog"
                @view="viewCaRequest"
                @approve="openCaApprovalModal"
                @update:search="caCutoffSearch = $event"
              />
            </div>
          </q-tab-panel>

          <q-tab-panel name="swap" class="tab-panel-content">
            <RequestSwapTable
              :rows="filteredSwapRequests"
              :employee-index="employeeIndex"
              :loading="swapLoading"
              :sortBy="swapSortBy"
              :processingId="swapActionLoading"
              :pagination="swapPagination"
              :totalRecords="swapRequests.length"
              :search="searchTerm"
              @update:search="searchTerm = $event"
              @update:sortBy="swapSortBy = $event"
              @update:pagination="swapPagination = $event"
              @view="viewSwapRequest"
              @approve="approveSwapRequest"
              @reject="rejectSwapRequest"
            />
          </q-tab-panel>

          <q-tab-panel name="compensable" class="tab-panel-content">
            <RequestCompensableTable
              :rows="filteredCompensableRequests"
              :employee-index="employeeIndex"
              :loading="compensableLoading || resolvingGroups"
              :submitting="compensableSubmitting"
              :selected-ids="selectedCompensableIds"
              :status-filter="compensableStatusFilter"
              :search="compensableSearch"
              :payroll-group-filter="compensablePayrollGroupFilter"
              :payroll-group-options="payrollGroupOptions"
              :recommend-loading="compensableRecommendLoading"
              @update:status-filter="compensableStatusFilter = $event"
              @update:search="compensableSearch = $event"
              @update:payroll-group-filter="compensablePayrollGroupFilter = $event"
              @toggle-selection="toggleCompensableSelection"
              @toggle-select-all="toggleSelectAllCompensable"
              @clear-selection="clearCompensableSelection"
              @view-details="openCompensableDetail"
              @approve="approveCompensableSingle"
              @reject="rejectCompensableSingle"
              @recommend-rejection="openCompensableRecommendation"
              @remove-recommendation="clearCompensableRecommendation"
              @bulk-approve="bulkApproveCompensable"
              @bulk-reject="bulkRejectCompensable"
            />
          </q-tab-panel>
        </q-tab-panels>
      </section>

      <!-- Modals -->
      <!-- The gate every individual decision below passes through. It stacks over
           the leave, swap and cash-advance dialogs because Quasar appends a
           dialog's portal node to <body> when it is first *shown*, not when the
           component mounts — so declaration order here is irrelevant, and opening
           it second is what puts it on top. -->
      <RequestDecisionConfirmDialog
        v-model="showDecisionConfirm"
        :confirm="decisionConfirm"
        :loading="decisionSubmitting"
        @confirm="confirmDecision"
      />
      <RequestLeaveDetailModal
        v-model="showLeaveDetails"
        :request="selectedLeaveRequest"
        :employee-index="employeeIndex"
        :action-loading="actionLoading"
        @approve="approveRequest"
        @reject="rejectRequest"
      />
      <RequestLeaveRecommendModal
        v-model="showLeaveRecommendModal"
        :request="selectedRecommendRequest"
        :submitting="recommendSubmitting"
        @submit="submitLeaveRecommendation"
      />

      <RequestCaApprovalModal
        v-model="caApprovalModal"
        :request="selectedCaRequest"
        :approval-data="caApprovalData"
        :submitting="caSubmitting"
        @update:approval-data="caApprovalData = $event"
        @submit="submitCaApproval"
      />

      <RequestCaViewModal v-model="caViewDialog" :request="selectedCaRequest" :employee-index="employeeIndex" />

      <RequestOvertimeDetailModal v-model="showOvertimeDetail" :request="selectedOvertimeRow" />

      <OvertimeAdvanceModal
        v-model="showOvertimeAdvanceModal"
        :categories="overtimeCategories"
        :employee-options="overtimeAdvanceEmployeeOptions"
        :submitting="overtimeAdvanceSubmitting"
        @filter-employees="filterOvertimeAdvanceEmployees"
        @submit="submitOvertimeAdvance"
      />

      <RequestSwapViewModal
        v-model="showSwapViewDialog"
        :request="selectedSwapRequest"
        :employee-index="employeeIndex"
        @approve="approveSwapRequest"
        @reject="rejectSwapRequest"
      />

      <RequestApplyLeaveModal
        v-model="showApplyLeaveModal"
        :employee-options="applyLeaveEmployeeOptions"
        :leave-types="applyLeaveTypes"
        :submitting="applyLeaveSubmitting"
        @filter-employees="filterApplyLeaveEmployees"
        @submit="submitApplyLeave"
      />

      <!-- Declared after the confirm dialog above and therefore shown before it, so
           the confirmation always lands on top of whichever dialog opened it —
           including the details dialog, whose allowance removal routes through the
           very same `decisionConfirm` object. -->
      <RequestCompensableDetailModal
        v-model="showCompensableDetail"
        :request="selectedCompensableRequest"
        :allowances="compensableAllowances"
        :total-amount="compensableAllowanceTotal"
        :allowances-loading="compensableAllowancesLoading"
        :allowance-saving="compensableAllowanceSaving"
        :allowance-types="allowanceTypes"
        @add-allowance="submitCompensableAllowance"
        @remove-allowance="openRemoveCompensableAllowance"
      />

      <RequestCompensableRecommendModal
        v-model="showCompensableRecommendModal"
        :request="selectedCompensableRecommendRequest"
        :submitting="compensableRecommendSubmitting"
        @submit="submitCompensableRecommendation"
      />

      <RequestCompensableApplyModal
        v-model="showCompensableApplyModal"
        :employee-options="compensableApplyEmployeeOptions"
        :categories="compensableApplyCategories"
        :subcategories="compensableApplySubcategories"
        :submitting="compensableApplySubmitting"
        @filter-employees="filterCompensableApplyEmployees"
        @select-category="fetchCompensableApplySubcategories"
        @submit="submitCompensableApply"
      />
    </div>
  </PageShell>
</template>

<script setup>
import PageShell from '@/components/layout/PageShell.vue'
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from 'src/boot/axios'
import { extractErrorMessage } from 'src/composables/utils/http'
import { useEmployees } from 'src/composables/page/useEmployees'
import { invalidateEmployeeBalances } from 'src/composables/page/useEmployeeBalances'
import { useCompany } from 'src/composables/page/useCompany'
import { useAuthStore } from 'src/boot/auth'
import {
  buildEmployeeNameIndex,
  getApproverName,
  isTerminated,
} from 'src/composables/utils/employee'
import RequestStatsCards from 'src/components/pages/Request/RequestStatsCards.vue'
import RequestLeaveTable from 'src/components/pages/Request/RequestLeaveTable.vue'
import RequestOvertimeTable from 'src/components/pages/Request/RequestOvertimeTable.vue'
import RequestCashAdvanceTable from 'src/components/pages/Request/RequestCashAdvanceTable.vue'
import RequestLeaveDetailModal from 'src/components/pages/Request/RequestLeaveDetailModal.vue'
import RequestLeaveRecommendModal from 'src/components/pages/Request/RequestLeaveRecommendModal.vue'
import RequestCaApprovalModal from 'src/components/pages/Request/RequestCaApprovalModal.vue'
import RequestCaViewModal from 'src/components/pages/Request/RequestCaViewModal.vue'
import RequestDecisionConfirmDialog from 'src/components/pages/Request/RequestDecisionConfirmDialog.vue'
import {
  buildAllowanceRemoveConfirm,
  buildBulkDecisionConfirm,
  buildDecisionConfirm,
  buildRecommendationConfirm,
} from 'src/components/pages/Request/decisionConfirm'
import RequestOvertimeDetailModal from 'src/components/pages/Request/RequestOvertimeDetailModal.vue'
import OvertimeAdvanceModal from 'src/components/pages/Request/OvertimeAdvanceModal.vue'
import RequestCashAdvanceCutoff from 'src/components/pages/Request/RequestCashAdvanceCutoff.vue'
import RequestSwapTable from 'src/components/pages/Request/RequestSwapTable.vue'
import RequestSwapViewModal from 'src/components/pages/Request/RequestSwapViewModal.vue'
import RequestApplyLeaveModal from 'src/components/pages/Request/RequestApplyLeaveModal.vue'
import RequestCompensableTable from 'src/components/pages/Request/RequestCompensableTable.vue'
import RequestCompensableDetailModal from 'src/components/pages/Request/RequestCompensableDetailModal.vue'
import RequestCompensableRecommendModal from 'src/components/pages/Request/RequestCompensableRecommendModal.vue'
import RequestCompensableApplyModal from 'src/components/pages/Request/RequestCompensableApplyModal.vue'
import { useAllowances } from 'src/composables/page/useAllowances'
import {
  compensableAllowancePayload,
  compensableApplyPayload,
  normalizeCategories,
  normalizeCompensableApplications,
  normalizeSubcategories,
  offeredCategories,
  offeredSubcategories,
  readCompensableAllowances,
} from 'src/composables/utils/compensableTime'
import {
  buildEmployeeDirectory,
  normalizeSwapRequest,
  normalizeSwapRequests,
} from 'src/composables/utils/swapRequests'
import {
  normalizeOvertimeRequests,
  findCtoCategoryId,
} from 'src/composables/utils/overtimeRequests'
import {
  bulkLeaveOutcome,
  bulkLeaveOutcomeToast,
  leaveRequestDurationLabel,
  readLeaveDays,
} from 'src/composables/utils/leaveRequests'
import {
  buildLeaveCutoffOptions,
  dayWithinCutoff,
  findLeaveCutoff,
  leavePeriodOverlapsCutoff,
  normalizeLeaveCutoffs,
} from 'src/composables/utils/leaveCutoffs'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { companyCutoffShapes, narrowCutoffsByShape } from 'src/composables/utils/cutoffState'
import { useDisbursementApi } from 'src/composables/disbursement/useDisbursementApi'
import { useAdminPayrollGroups } from 'src/composables/admin/useAdminPayrollGroups'
import { useEmployeePayoutGroup } from 'src/composables/page/useEmployeePayoutGroup'
import { useToast } from 'src/composables/useToast'

const toast = useToast()

const { employees, fetchEmployees } = useEmployees()
// Name to employee record, for the picture URL in every request table's avatar.
// A name shared by two employees resolves to null, so no photo is shown rather
// than the wrong one — mirroring Card taps, Audit, and the Deductions roster.
const employeeIndex = computed(() => buildEmployeeNameIndex(employees.value))
// The create-dialog pickers exclude terminated staff: a leave, overtime or
// compensable request filed against someone who has left can only be reviewed
// and paid out wrongly. The roster itself stays whole — the request tables and
// the payroll-group lookups still need former employees' names and photos.
const assignableEmployees = computed(() => employees.value.filter((emp) => !isTerminated(emp)))
// Aliased to `selectedCompany`: several functions in this file declare their own
// local `companyId` from it, and an outer binding by that name would read as the
// one being shadowed. It is a *computed* over the Pinia company store, so it
// tracks a workspace switch in this tab — which the private localStorage
// snapshot this replaces could not do, `storage` events being delivered only to
// the tabs that did not make the change.
const { company, companyId: selectedCompany } = useCompany()
const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()

const companyName = computed(() => company.value?.name || '')

// ===== OVERTIME ADVANCE STATE =====
const showOvertimeAdvanceModal = ref(false)
const overtimeAdvanceSubmitting = ref(false)
const overtimeAdvanceEmployeeOptions = ref([])

// ===== APPLY LEAVE STATE =====
const showApplyLeaveModal = ref(false)
const applyLeaveSubmitting = ref(false)
const applyLeaveEmployeeOptions = ref([])
const applyLeaveTypes = ref([])

// ===== SHARED STATE =====
const activeTab = ref('leave')
const loading = ref(false)
const searchTerm = ref('')

// The needs-attention drawer links straight at a queue. The tab is set during
// setup, before the `activeTab` watcher further down is registered, so the deep
// link does not fire that watcher on top of the initial all-queue load below.
// The query is consumed once: left in the URL, a reload would re-apply a tab
// the reader had since changed.
const REQUEST_TAB_KEYS = new Set(['leave', 'overtime', 'cash_advance', 'compensable', 'swap'])

function applyDeepLink() {
  const tab = route.query.tab
  if (tab == null) return false
  if (typeof tab === 'string' && REQUEST_TAB_KEYS.has(tab)) activeTab.value = tab
  router.replace({ query: {} })
  return typeof tab === 'string' && REQUEST_TAB_KEYS.has(tab)
}

applyDeepLink()

// ===== SHARED: PAYOUT GROUP FILTER =====
// Every queue on this page can be narrowed to one payout group, the way the
// Employees, Attendance and Schedule pages already can — a reviewer usually
// works one group's cutoff at a time, across leave, overtime, cash advance and
// compensable time alike, so the same control and the same wording appear in
// every one of those toolbars.
//
// Client-side, and resolved per employee from their active contract: none of
// `/attendance/leave-list/`, `/payroll/overtime-list/` or the cash-advance list
// returns a payout group or accepts one as a query param. The contract lookups
// are cached module-level by `useEmployeePayoutGroup`, shared with those other
// pages, and only run for the queue whose filter is actually in use.
const { payrollGroups, fetchPayrollGroups } = useAdminPayrollGroups()
const {
  resolving: resolvingPayoutGroups,
  groupIdFor,
  inlineGroupId,
  ensure: ensurePayoutGroups,
} = useEmployeePayoutGroup()

// One ref per queue rather than one shared across the tabs: each toolbar shows
// the state of the table under it, so switching tabs cannot silently hide rows
// behind a filter set somewhere else.
const leavePayrollGroupFilter = ref(null)
const overtimePayrollGroupFilter = ref(null)
const caPayrollGroupFilter = ref(null)
const compensablePayrollGroupFilter = ref(null)

const payrollGroupOptions = computed(() =>
  payrollGroups.value.map((g) => ({ label: g.name, value: g.id })),
)

/**
 * The roster record a request row's employee reference points at.
 *
 * These endpoints name people by primary key, and the id spaces in circulation
 * across them overlap — employee id, user id and employee-company id are all
 * used, and employee #3 is not user #3. So one candidate is tried at a time, in
 * the order the payload's fields are most likely to mean, and within a candidate
 * the employee-company fields are checked before widening to every id a roster
 * entry answers to (the set `buildEmployeeDirectory` keys its names by).
 *
 * A key two people answer to resolves to nobody rather than to a guess: the
 * group decides whether a row is shown at all, and listing the wrong person's
 * request under "group A" is worse than leaving the row out.
 *
 * A record, not an id, because the contract endpoint wants the roster pk and
 * only the record can give it.
 */
function rosterEmployeeForKey(candidate) {
  const raw =
    candidate && typeof candidate === 'object'
      ? (candidate.id ?? candidate.uuid ?? null)
      : candidate
  if (raw === null || raw === undefined || raw === '') return null
  const target = String(raw)
  const answersTo = (ids) =>
    ids.some((id) => id !== null && id !== undefined && String(id) === target)

  const byCompanyId = employees.value.filter((emp) =>
    answersTo([emp.employee_company, emp.employee_company_id]),
  )
  if (byCompanyId.length === 1) return byCompanyId[0]
  if (byCompanyId.length > 1) return null

  const byAnyId = employees.value.filter((emp) =>
    answersTo([emp.id, emp.employee_id, emp.uuid, emp.user?.id, emp.user_id]),
  )
  return byAnyId.length === 1 ? byAnyId[0] : null
}

function rosterEmployeeFor(candidates) {
  for (const candidate of candidates) {
    const match = rosterEmployeeForKey(candidate)
    if (match) return match
  }
  return null
}

/** Payout group for a row: inline on the roster record if present, else cached. */
function rowPayoutGroupId(candidates) {
  const employee = rosterEmployeeFor(candidates)
  if (!employee) return null
  const inline = inlineGroupId(employee)
  if (inline !== null) return inline
  return groupIdFor(employee.id)
}

// The employee reference each payload carries, most specific field first. The
// three lists were written against different serializers, so none of them agrees
// with the others on where the person's id lives.
const leaveRowEmployeeRefs = (row) => [row.employeeCompany, row.employeeRef, row.employeeId]
const overtimeRowEmployeeRefs = (row) => [row.employeeCompany]
const compensableRowEmployeeRefs = (row) => [row.employeeRef]
const caRowEmployeeRefs = (row) => [
  row.employee_company,
  row.employee_company_id,
  row.employee,
  row.employee_id,
  row.user,
  row.user_id,
]

/** True when the row belongs to the selected group; unresolved rows do not. */
const matchesPayrollGroup = (refs, groupId) =>
  String(rowPayoutGroupId(refs) ?? '') === String(groupId)

// True while the roster the resolution needs is still on its way. Only the
// overtime and swap fetches load employees for their own sake, so a filter used
// on a tab that never needed the roster has to wait for one.
const loadingGroupRoster = ref(false)

/** Rows are hidden until resolution finishes, so the tables show a skeleton. */
const resolvingGroups = computed(() => resolvingPayoutGroups.value || loadingGroupRoster.value)

/** Fill the contract cache for the rows a group filter is currently narrowing. */
async function ensureGroupsFor(rows, refsFor) {
  if (!employees.value.length) {
    loadingGroupRoster.value = true
    try {
      // Cached per company by useEmployees, so this is usually free — but every
      // row's group is resolved through the roster, and without it a selected
      // group would match nothing and read as an empty queue.
      await fetchEmployees()
    } catch {
      /* names and groups degrade together; the queue itself still renders */
    } finally {
      loadingGroupRoster.value = false
    }
  }
  const ids = [...new Set(rows.map((row) => rosterEmployeeFor(refsFor(row))?.id).filter(Boolean))]
  if (ids.length) await ensurePayoutGroups(ids)
}

// ===== LEAVE STATE =====
const leaveList = ref([])
const statusFilter = ref('all')
const actionLoading = ref(null)
const selectedLeaveRequest = ref(null)
const showLeaveDetails = ref(false)
const selectedLeaveIds = ref(new Set())
const leaveSubmitting = ref(new Set())
// The rejection recommendation is its own record of the request, separate from
// `selectedLeaveRequest` (which the details dialog owns) so opening this dialog
// cannot disturb one that is already on screen, and separate again from the
// selection so recommending a request is not something a pending batch can
// accidentally sweep in.
const selectedRecommendRequest = ref(null)
const showLeaveRecommendModal = ref(false)
const recommendSubmitting = ref(false)
// Per-row, in the same `verb-id` shape `actionLoading` uses, so the table's
// `isBusy` can tell which request is mid-write.
const recommendLoading = ref(null)

// ===== CUTOFF FILTERS (LEAVE + OVERTIME) =====
// Narrow a queue to the payroll cutoff a reviewer is working, the way the
// payout-group select beside it narrows to a group. Joined from the cutoff
// instances' date windows rather than from the rows, because neither
// `/attendance/leave-list/` nor `/payroll/overtime-list/` returns a cutoff or
// accepts one as a query param.
//
// One list serves both filters — a cutoff window means the same thing to either
// tab — while each queue keeps its own selected key, so switching tabs cannot
// silently leave a filter set somewhere else. See `composables/utils/leaveCutoffs.js`
// for the leave overlap rule, the single-day rule overtime uses, and why an
// unplaceable cutoff is dropped rather than offered.
//
// The list is narrowed to this company's own cutoff type, the way the
// Disbursement list does it: `cutoff-instances` is workspace-wide and carries
// weekly, bi-weekly, monthly and annual cutoffs from every type in the workspace,
// while `payroll-trend` is company-scoped and its window shapes are what tell
// this company's cutoffs apart from the rest.
//
// Loaded with the page rather than on first use, the opposite of the group filter:
// there is no per-employee contract resolution to wait for, and a filter that is
// only reachable by first failing to be useful is not worth the round trip saved.
const requestCutoffs = ref([])
const leaveCutoffFilter = ref(null)
const { fetchCutoffInstances, fetchCompanyCutoffs } = useDisbursementApi()

// Guards a workspace switch landing mid-fetch: the request was issued for the
// company the reader was on, and its answer must not be published over the
// company they moved to.
const requestCutoffGuard = createRequestToken()

const requestCutoffOptions = computed(() => buildLeaveCutoffOptions(requestCutoffs.value))

const fetchRequestCutoffs = async () => {
  const company = selectedCompany.value
  if (!company) {
    requestCutoffs.value = []
    return
  }
  const token = requestCutoffGuard.next()
  // Settled rather than caught, because the two sources answer different halves
  // of the question: instances supply the ids and windows, payroll-trend supplies
  // the shapes this company actually pays. Only one of them failing must not look
  // like the other succeeded with an empty answer, so each failure is logged on
  // its own below.
  const [instancesResult, companyResult] = await Promise.allSettled([
    fetchCutoffInstances(),
    fetchCompanyCutoffs(company),
  ])
  if (!requestCutoffGuard.isCurrent(token)) return

  if (instancesResult.status === 'rejected') {
    requestCutoffs.value = []
    // The selects hide themselves on an empty list, so this degrades to the queues
    // working exactly as they did before — no toast for a filter that was only
    // ever a convenience.
    console.error('[requests] failed to load cutoff instances', instancesResult.reason)
    return
  }
  if (companyResult.status === 'rejected') {
    // Keep going: `companyCutoffShapes` falls back to the semi-monthly pair when
    // it is handed nothing, so a failed trend request narrows to the common case
    // rather than emptying the dropdown.
    console.error(
      '[requests] failed to load payroll trend for cutoff shapes',
      companyResult.reason,
    )
  }

  const { cutoffs, undated } = normalizeLeaveCutoffs(instancesResult.value)
  const companyCutoffs = companyResult.status === 'fulfilled' ? companyResult.value : []
  const shapes = companyCutoffShapes(companyCutoffs)
  let narrowed = narrowCutoffsByShape(cutoffs, shapes)
  if (!narrowed.length && cutoffs.length) {
    // A noisy dropdown is recoverable and the reader can see why; an empty one
    // looks like a broken page. Same safety rule as the Disbursement list.
    console.warn(
      `[requests] no cutoff matched this company's shapes ` +
        `(${[...shapes].join(', ')}); offering the full workspace list`,
    )
    narrowed = cutoffs
  }
  requestCutoffs.value = narrowed
  // Said once, not per option: a cutoff we cannot place is a payload this code
  // does not fully understand, and a reviewer needs to know the dropdown is
  // shorter than the payroll run rather than assume it is complete.
  if (undated) {
    console.warn(
      `[requests] ${undated} cutoff(s) carried no readable date window and cannot be filtered by`,
    )
  }
}

// ===== OVERTIME STATE =====
// One flat queue for the whole company, the same shape the leave tab uses.
// Overtime used to be grouped under the payroll run it belonged to, so an
// approver had to open each run to find out whether anything was waiting.
const overtimeCategories = ref([])
const overtimeRequests = ref([])
const overtimeLoading = ref(false)
const overtimeSearch = ref('')
const overtimeStatusFilter = ref('all')
// Cutoff and sort are per-tab state, like every other toolbar control here: each
// queue shows what its own table is filtered and ordered by. Null is "all
// cutoffs"; the sort opens on the alphabetical order this queue is read in, and
// "Newest" restores the date-first order.
const overtimeCutoffFilter = ref(null)
const overtimeSortBy = ref('A-Z')
// id -> employee name for the active company, rebuilt on every overtime fetch:
// the list names people by primary key alone, so a stale directory would label
// rows with the previous workspace's roster.
const overtimeDirectory = ref(null)
const overtimeSubmitting = ref(new Set())
const overtimeEditableHours = ref({})
const selectedOvertimeIds = ref(new Set())
const showOvertimeDetail = ref(false)
const selectedOvertimeRow = ref(null)
// The category an uncategorised overtime request is filed under when a decision
// is written. Null when the company has no CTO category, which leaves the old
// `0` fallback in place rather than inventing an id. `overtimeCategories` is
// already filtered to the active ones, so this reads only those.
const ctoCategoryId = computed(() => findCtoCategoryId(overtimeCategories.value))

// ===== CASH ADVANCE STATE =====
const caRequests = ref([])
const caFilterStatus = ref('')
const caSubmitting = ref(false)
const selectedCaRequest = ref(null)
const caApprovalModal = ref(false)
const caViewDialog = ref(false)
const caApprovalData = ref({ status: 'approved', remarks: '' })
const caPagination = ref({ page: 1, rowsPerPage: 10 })
const caStatistics = ref({ total: 0, pending: 0, approved: 0, rejected: 0 })
const caStatusOptions = ['', 'pending', 'approved', 'rejected']
const caViewMode = ref('all')
const caDisbursementLogs = ref([])
const selectedCaDisbursementLog = ref(null)
const caCutoffRequests = ref([])
const caCutoffLoading = ref(false)
const caCutoffSearch = ref('')

// ===== SWAP STATE =====
const swapRequests = ref([])
const swapSortBy = ref('Newest')
const swapPagination = ref({ page: 1, rowsPerPage: 10 })
const swapLoading = ref(false)
const swapActionLoading = ref(null)
// id -> employee name for the active company, rebuilt on every swap fetch so a
// workspace switch can't resolve names out of the previous company's roster.
const swapDirectory = ref(null)
const selectedSwapRequest = ref(null)
const showSwapViewDialog = ref(false)

// ===== COMPENSABLE TIME STATE =====
// One flat queue for the whole company, the same shape the leave and overtime
// tabs use. Applications are filed by employees; there is no admin-side apply on
// this page, so unlike leave and overtime this tab carries no header action.
const compensableRequests = ref([])
const compensableLoading = ref(false)
const compensableSearch = ref('')
const compensableStatusFilter = ref('all')
const selectedCompensableIds = ref(new Set())
// Every decision write on this queue — single and bulk alike — lands in the same
// Set, because this endpoint is one batch call for both and there is no separate
// per-row write whose spinner could be distinguished from it.
const compensableSubmitting = ref(new Set())
// Per-row, in the same `verb-id` shape the leave queue's `recommendLoading` uses,
// because a recommendation is a different endpoint from a decision and one of the
// two can be busy while the other is not.
const compensableRecommendLoading = ref(null)
const selectedCompensableRequest = ref(null)
const showCompensableDetail = ref(false)
// The recommendation is its own record, separate from `selectedCompensableRequest`
// (which the details dialog owns) so opening this dialog cannot disturb one that
// is already on screen, and separate again from the selection so recommending an
// application is not something a pending batch can sweep in.
const selectedCompensableRecommendRequest = ref(null)
const showCompensableRecommendModal = ref(false)
const compensableRecommendSubmitting = ref(false)

// The money attached to one application. Fetched when its details dialog opens
// rather than carried on the row: the queue lists ids and amounts, and a reviewer
// deciding on money needs the list — and its total — in front of them.
const compensableAllowances = ref([])
const compensableAllowanceTotal = ref(null)
const compensableAllowancesLoading = ref(false)
const compensableAllowanceSaving = ref(false)

// ===== COMPENSABLE TIME: APPLY STATE =====
// The one place an application is filed rather than reviewed, so unlike every
// other state on this queue it needs a category list to choose from and nothing
// to decide about afterwards.
const showCompensableApplyModal = ref(false)
const compensableApplySubmitting = ref(false)
const compensableApplyEmployeeOptions = ref([])
const compensableApplyCategories = ref([])
const compensableApplySubcategories = ref([])
// The picker for a new allowance. The company's own allowance types, read through
// the same composable the Allowances page uses rather than a second fetch of the
// same endpoint.
const { allowanceTypes, fetchAllowanceTypes } = useAllowances()

// ===== DECISION CONFIRMATION =====
// Every individual approve/reject on this page writes on one click, from a row
// menu and from inside the detail dialogs alike, and none of the four queues has
// a reopen action — so the click that opens a row must not also be the click that
// pays somebody. `decisionConfirm` is the object the dialog renders; it is built
// on open rather than held, so it can never describe a row that has since been
// refetched into a different state.
//
// `decisionAction` is the one key `confirmDecision` switches on, and it names the
// writer directly. The bulk and recommendation keys carry their queue in the name
// rather than in a separate flag, so there is no way to reach a writer with a
// queue that does not match it.
const decisionConfirm = ref(null)
const decisionAction = ref(null)
const decisionStatus = ref(null)
// A single row for a single decision; `{ ids, rows }` for a batch, because both
// batch writers need the rows themselves and not just the count.
const decisionRow = ref(null)
const showDecisionConfirm = ref(false)
// Deliberately not `actionLoading` / `overtimeSubmitting` / `swapActionLoading`:
// those are what the row and the detail dialog read, and setting them the moment
// the confirm opens would put a spinner on a button the approver is not looking
// at, behind a dialog they have not answered yet.
const decisionSubmitting = ref(false)

/** Open a confirmation already built, for one of the seven actions. */
const openConfirmation = (action, built, subject, status = null) => {
  if (!built) {
    console.error(`[Requests] no confirmation for action "${action}"`)
    return
  }
  decisionAction.value = action
  decisionStatus.value = status
  decisionRow.value = subject
  decisionConfirm.value = built
  showDecisionConfirm.value = true
}

/**
 * Open the confirmation for one individual decision.
 *
 * `context` carries the values the dialog has to be told rather than read off
 * the row — today only the overtime hours, which resolve through the page's edit
 * map so the dialog can promise the figure the write will use rather than the
 * one the row displays.
 */
const openDecisionConfirm = (queue, status, request, context) => {
  openConfirmation(queue, buildDecisionConfirm({ queue, status, row: request, context }), request, status)
}

/**
 * Run whatever the approver just confirmed.
 *
 * The dialog closes in a `finally` rather than only on success: every writer
 * reports its own outcome through a toast and swallows the error, so nothing
 * here can tell the two apart — and holding the dialog open over a failed write
 * would bury the toast explaining why.
 */
const confirmDecision = async () => {
  const action = decisionAction.value
  const status = decisionStatus.value
  const subject = decisionRow.value
  if (!action) return

  decisionSubmitting.value = true
  try {
    if (action === 'leave') await commitLeaveDecision(subject, status)
    else if (action === 'overtime') await commitOvertimeDecision(subject, status)
    else if (action === 'swap') await commitSwapDecision(subject, status)
    else if (action === 'cashAdvance') await commitCaApproval()
    else if (action === 'compensable') await commitCompensableDecision(subject, status)
    else if (action === 'compensableAllowance') await commitRemoveCompensableAllowance(subject)
    else if (action === 'bulkLeave') await commitBulkLeave(status, subject)
    else if (action === 'bulkOvertime') await commitBulkOvertime(status, subject)
    else if (action === 'bulkCompensable') await commitBulkCompensable(status, subject)
    else if (action === 'leaveRecommendation') await commitClearLeaveRecommendation(subject)
    else if (action === 'compensableRecommendation') {
      await commitClearCompensableRecommendation(subject)
    } else console.error(`[Requests] no writer for action "${action}"`)
  } finally {
    decisionSubmitting.value = false
    showDecisionConfirm.value = false
    decisionConfirm.value = null
    decisionAction.value = null
    decisionStatus.value = null
    decisionRow.value = null
  }
}

// ===== COMPUTED STATS =====
const leaveStats = computed(() => ({
  total: leaveList.value.length,
  pending: leaveList.value.filter((r) => r.status === 'pending').length,
  approved: leaveList.value.filter((r) => r.status === 'approved').length,
  rejected: leaveList.value.filter((r) => r.status === 'rejected').length,
}))

const overtimeStats = computed(() => ({
  total: overtimeRequests.value.length,
  pending: overtimeRequests.value.filter((r) => r.actionable).length,
  approved: overtimeRequests.value.filter((r) => r.statusGroup === 'approved').length,
  rejected: overtimeRequests.value.filter((r) => r.statusGroup === 'rejected').length,
}))

const swapStatistics = computed(() => ({
  total: swapRequests.value.length,
  pending: swapRequests.value.filter(
    (r) => r.status === 'pending' || r.status === 'to_employee_approved',
  ).length,
  approved: swapRequests.value.filter((r) => r.status === 'approved').length,
  rejected: swapRequests.value.filter((r) => r.status === 'rejected').length,
}))

const compensableStats = computed(() => ({
  total: compensableRequests.value.length,
  pending: compensableRequests.value.filter((r) => r.status === 'pending').length,
  approved: compensableRequests.value.filter((r) => r.status === 'approved').length,
  rejected: compensableRequests.value.filter((r) => r.status === 'rejected').length,
}))

// ===== QUEUE RAIL =====
const queues = computed(() => [
  { key: 'leave', label: 'Leave', icon: 'event_note', pending: leaveStats.value.pending },
  { key: 'overtime', label: 'Overtime', icon: 'more_time', pending: overtimeStats.value.pending },
  {
    key: 'cash_advance',
    label: 'Cash Advance',
    icon: 'account_balance_wallet',
    pending: caStatistics.value.pending,
  },
  // Before Swap, so the two queues a reviewer works as a payroll editor sit
  // together and the swap queue — whose rows are often waiting on the other
  // employee, not on them — stays last.
  {
    key: 'compensable',
    label: 'Compensable Time',
    icon: 'work_history',
    pending: compensableStats.value.pending,
  },
  { key: 'swap', label: 'Swap', icon: 'swap_horiz', pending: swapStatistics.value.pending },
])

const totalPending = computed(() =>
  queues.value.reduce((sum, queue) => sum + (queue.pending || 0), 0),
)

const pendingSummary = computed(() => {
  const waiting = totalPending.value
  if (!waiting) return 'Every queue is clear'
  return `${waiting} awaiting your decision`
})

// ===== "UPDATED x ago" =====
// `nowTick` re-evaluates the label on a timer; without it the relative time
// would freeze at whatever it read when the data last arrived.
const lastUpdated = ref(null)
const nowTick = ref(Date.now())
let tickTimer = null

const markUpdated = () => {
  lastUpdated.value = Date.now()
  nowTick.value = Date.now()
}

const lastUpdatedLabel = computed(() => {
  if (!lastUpdated.value) return 'just now'
  const seconds = Math.max(0, Math.round((nowTick.value - lastUpdated.value) / 1000))
  if (seconds < 45) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return new Date(lastUpdated.value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
})

// ===== FILTERED LISTS =====
const filteredLeaveRequests = computed(() => {
  let filtered = [...leaveList.value]
  if (statusFilter.value && statusFilter.value !== 'all' && statusFilter.value !== null) {
    filtered = filtered.filter((r) => r.status === statusFilter.value)
  }
  if ((searchTerm.value || '').trim()) {
    const search = searchTerm.value.toLowerCase()
    filtered = filtered.filter(
      (r) =>
        r.employeeName?.toLowerCase().includes(search) ||
        (r.reason && r.reason.toLowerCase().includes(search)),
    )
  }
  // A row whose group cannot be resolved is excluded while a group is selected —
  // "show me group A" should not fall back to including unknowns.
  if (leavePayrollGroupFilter.value) {
    filtered = filtered.filter((r) =>
      matchesPayrollGroup(leaveRowEmployeeRefs(r), leavePayrollGroupFilter.value),
    )
  }
  // Last, and for the same reason: a row whose span cannot be placed in a cutoff
  // is excluded while a cutoff is selected rather than folded in. Overlap, not
  // containment, so a request straddling two cutoffs is listed under both.
  if (leaveCutoffFilter.value) {
    const cutoff = findLeaveCutoff(requestCutoffs.value, leaveCutoffFilter.value)
    if (cutoff) filtered = filtered.filter((r) => leavePeriodOverlapsCutoff(r, cutoff))
    // A key that no longer resolves — the list reloaded and that cutoff is gone —
    // shows the whole queue rather than an empty one. An empty table reads as
    // "nothing to review", which is the more dangerous of the two wrong answers.
  }
  return filtered
})

const filteredCaRequests = computed(() => {
  let list = [...caRequests.value]
  if (caFilterStatus.value) {
    list = list.filter((r) => r.status === caFilterStatus.value)
  }
  if (searchTerm.value) {
    const searchLower = searchTerm.value.toLowerCase()
    list = list.filter(
      (r) =>
        (r.employee_name || '').toLowerCase().includes(searchLower) ||
        String(r.id).includes(searchLower),
    )
  }
  if (caPayrollGroupFilter.value) {
    list = list.filter((r) => matchesPayrollGroup(caRowEmployeeRefs(r), caPayrollGroupFilter.value))
  }
  return list
})

const filteredSwapRequests = computed(() => {
  let filtered = [...swapRequests.value]
  if ((searchTerm.value || '').trim()) {
    const search = searchTerm.value.toLowerCase()
    filtered = filtered.filter(
      (r) =>
        (r.requested_by_name || '').toLowerCase().includes(search) ||
        (r.from_employee_name || '').toLowerCase().includes(search) ||
        (r.to_employee_name || '').toLowerCase().includes(search),
    )
  }
  if (swapSortBy.value === 'Newest') {
    filtered.sort((a, b) => new Date(b.requested_at || 0) - new Date(a.requested_at || 0))
  } else if (swapSortBy.value === 'Oldest') {
    filtered.sort((a, b) => new Date(a.requested_at || 0) - new Date(b.requested_at || 0))
  } else if (swapSortBy.value === 'Status') {
    filtered.sort((a, b) => (a.status || '').localeCompare(b.status || ''))
  }
  const page = swapPagination.value.page
  const rowsPerPage = swapPagination.value.rowsPerPage
  const start = (page - 1) * rowsPerPage
  return filtered.slice(start, start + rowsPerPage)
})

// Filtered over the whole queue, then ordered — never over whatever happens to
// be rendered. The grid shows every matching row, so there is no page slice to
// filter behind. Newest application first, because a flat queue spanning every
// payroll run has no other natural order; ties break on the id so the list does
// not reshuffle between refreshes.
const filteredCompensableRequests = computed(() => {
  let filtered = [...compensableRequests.value]
  if (compensableStatusFilter.value && compensableStatusFilter.value !== 'all') {
    filtered = filtered.filter((r) => r.status === compensableStatusFilter.value)
  }
  const search = (compensableSearch.value || '').trim().toLowerCase()
  if (search) {
    filtered = filtered.filter(
      (r) =>
        r.employeeName?.toLowerCase().includes(search) ||
        r.categoryName?.toLowerCase().includes(search) ||
        (r.subCategoryName || '').toLowerCase().includes(search) ||
        (r.notes || '').toLowerCase().includes(search),
    )
  }
  // A row whose group cannot be resolved is excluded while a group is selected —
  // "show me group A" should not fall back to including unknowns.
  if (compensablePayrollGroupFilter.value) {
    filtered = filtered.filter((r) =>
      matchesPayrollGroup(compensableRowEmployeeRefs(r), compensablePayrollGroupFilter.value),
    )
  }
  return filtered.sort(
    (a, b) => new Date(b.submittedDate || 0) - new Date(a.submittedDate || 0) || b.id - a.id,
  )
})

const refreshLoading = computed(() => {
  if (activeTab.value === 'swap') return swapLoading.value
  if (activeTab.value === 'overtime') return overtimeLoading.value
  if (activeTab.value === 'compensable') return compensableLoading.value
  return loading.value
})

// Select-all acts on the rows the filters actually left on screen, not on the
// whole queue — approving something the approver cannot see is not a bulk
// action, it is a surprise.
const actionableOvertimeIds = computed(() =>
  filteredOvertimeRequests.value.filter((r) => r.actionable).map((r) => r.id),
)

// Same rule for leave: only rows the filters have left visible and that are
// still awaiting a decision can be picked up by the batch bar.
const actionableLeaveIds = computed(() =>
  filteredLeaveRequests.value.filter((r) => r.status === 'pending').map((r) => r.id),
)

// And for compensable time. Recommended applications stay selectable — the batch
// dialog counts them and states the skip before anything is written, exactly as
// the leave batch does, so the reviewer learns about them before they commit
// rather than from the closing toast.
const actionableCompensableIds = computed(() =>
  filteredCompensableRequests.value.filter((r) => r.status === 'pending').map((r) => r.id),
)

// ===== CASH ADVANCE HELPERS =====
const extractEmployeeName = (request) => {
  if (request.employee_name) return request.employee_name
  if (request.employee) {
    if (typeof request.employee === 'object') {
      if (request.employee.full_name) return request.employee.full_name
      if (request.employee.name) return request.employee.name
      if (request.employee.first_name && request.employee.last_name)
        return `${request.employee.first_name} ${request.employee.last_name}`
      if (request.employee.first_name) return request.employee.first_name
    }
  }
  if (request.user && typeof request.user === 'object') {
    if (request.user.full_name) return request.user.full_name
    if (request.user.first_name) return request.user.first_name
  }
  if (request.employee_id) return `Employee #${request.employee_id}`
  return 'Unknown Employee'
}

/** The signed-in admin's own name, for a request they approved themselves. */
const signedInName = () => {
  const user = authStore.user
  if (!user) return ''
  return (
    user.full_name ||
    `${user.first_name || ''} ${user.last_name || ''}`.trim() ||
    user.username ||
    ''
  )
}

/**
 * Names the approver on a cash-advance request.
 *
 * `approved_by` comes back as the approver's id, which is what the Status column
 * was printing — "by 14". A name is used when the payload carries one; failing
 * that, an id matching the signed-in user is resolved locally, since an admin
 * approving from this screen is the common case and their own name is the one
 * fact the client can establish without guessing.
 *
 * It deliberately does not match the id against the employee list: `approved_by`
 * identifies a user, employees are a different id space, and naming the wrong
 * person is worse than naming nobody. Rows approved by someone else stay
 * unnamed until the endpoint returns `approved_by_name`, as the leave and
 * overtime endpoints already do.
 */
const resolveApproverName = (request) => {
  const named = getApproverName(request)
  if (named) return named
  const by = request?.approved_by
  if (by != null && String(by) === String(authStore.user?.id)) return signedInName()
  return ''
}

const updateCaStats = (sourceList = caRequests.value) => {
  caStatistics.value.total = sourceList.length
  caStatistics.value.pending = sourceList.filter((r) => r.status === 'pending').length
  caStatistics.value.approved = sourceList.filter((r) => r.status === 'approved').length
  caStatistics.value.rejected = sourceList.filter((r) => r.status === 'rejected').length
}

// ===== API: LEAVE =====
const fetchLeaveRequests = async () => {
  loading.value = true
  try {
    const companyId = selectedCompany.value
    if (!companyId) throw new Error('No company selected')
    const res = await api.get('/attendance/leave-list/', {
      params: { company_id: companyId },
    })
    const data = Array.isArray(res.data) ? res.data : res.data.results || []
    leaveList.value = data.map((item) => ({
      id: item.id,
      employeeName: item.employee_name,
      // Kept only so the payout-group filter can reach the roster: the list
      // renders `employee_name`, but a name cannot be matched to a contract.
      // Which of these three the serializer sends varies, so all are carried.
      employeeCompany: item.employee_company ?? item.employee_company_id ?? null,
      employeeRef: item.employee ?? null,
      employeeId: item.employee_id ?? null,
      company: item.company_name || '',
      type: item.leave_type_name || 'Leave',
      status: item.status?.toLowerCase(),
      startDate: item.start_date,
      endDate: item.end_date,
      // The accrued value, not the calendar-day count: a half-day request
      // reports `total_days: 1` but `total_day_value: "0.50"`, and showing the
      // former reads a half day as a full one. Stringify once, here, so the
      // row and the details modal stay in step.
      duration: leaveRequestDurationLabel(item),
      // The same request as its individual dates, for the details modal: the
      // span above cannot say which days inside it were applied for, nor which
      // of them are halves. Read through the shared reader because the field
      // arrives as an array on some responses and a serialized string on others.
      days: readLeaveDays(item.days),
      reason: item.reason,
      // The list echoes both recommendation fields, so the row marker and the
      // menu's recommend/remove wording are read from the server rather than
      // guessed at locally. Compared as a strict boolean because the serializer
      // may send a truthy non-boolean, and a string "false" would otherwise
      // render every row as flagged.
      recommendedForRejection:
        item.is_recommended_for_rejection === true && item.status?.toLowerCase() === 'pending',
      rejectionNote: item.rejection_recommendation_note || '',
      leavePicture: item.leave_picture || null,
      submittedDate: item.submitted_at,
      approvedByName: item.approved_by_name || '',
      approvedAt: item.approved_at || '',
    }))
    // Rows that are no longer awaiting a decision must not stay selected — a
    // later bulk approve would then patch ids that are no longer open.
    const live = new Set(leaveList.value.filter((r) => r.status === 'pending').map((r) => r.id))
    selectedLeaveIds.value = new Set(
      Array.from(selectedLeaveIds.value).filter((id) => live.has(id)),
    )
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to fetch leave requests.')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    loading.value = false
  }
}

// ===== API: OVERTIME =====
const fetchOvertimeCategories = async () => {
  try {
    const companyId = selectedCompany.value
    const res = await api.get('/payroll/overtime-categories/', {
      params: companyId ? { company: companyId } : {},
    })
    // `data.data` first: this endpoint answers `{ data: [...] }`, which the old
    // `res.data.results` read did not unwrap — so the whole list was dropped and
    // the advance dialog's Category dropdown opened onto nothing. `?? res.data`
    // keeps a bare array working, and the isArray guard keeps an unexpected
    // payload from reaching `.filter`.
    const data = res.data?.data ?? res.data?.results ?? res.data
    // `!== false`, not truthy: a category that carries no flag at all is active,
    // not absent. The truthy test dropped every row when the field was missing.
    const rows = (Array.isArray(data) ? data : []).filter((c) => c.is_active !== false)
    overtimeCategories.value = rows
    if (!rows.length) {
      // Distinguishes "this company has no categories configured" from "we
      // failed to read the payload". `console.warn` survives the production build.
      console.warn('[requests] overtime categories resolved empty; payload was', res.data)
    }
  } catch (e) {
    // Was an empty `catch`: a 404/500 left the dropdown silently blank, which is
    // why this was so hard to see from the UI.
    console.error('[requests] failed to fetch overtime categories', e)
  }
}

const fetchOvertimeRequests = async () => {
  overtimeLoading.value = true
  overtimeEditableHours.value = {}
  try {
    const companyId = selectedCompany.value
    if (!companyId) throw new Error('No company selected')
    // The overtime list names people by primary key alone, so the company's
    // employees are the only place the names exist. useEmployees caches per
    // company, so this is usually free; a failure here costs names, not the tab.
    const [res] = await Promise.all([
      // `company_id`, and only that name. The tab used to send `company`, which
      // this endpoint accepts and silently ignores — it answered with every
      // company the caller could see (156 rows on staging for any value at all,
      // including a company id that does not exist), so an approver was reading
      // and acting on other workspaces' overtime. `company_id` is the filter
      // the backend actually reads. Don't re-add `company` as a belt-and-braces
      // second parameter: it reads as though it were doing something.
      api.get('/payroll/overtime-list/', { params: { company_id: companyId } }),
      fetchEmployees().catch(() => []),
    ])
    const data = Array.isArray(res.data) ? res.data : res.data.results || []
    // Resolved here rather than in the grid so the table, the details modal and
    // the tab counter all read the same names, hours and status wording.
    overtimeDirectory.value = buildEmployeeDirectory(employees.value)
    overtimeRequests.value = normalizeOvertimeRequests(data, overtimeDirectory.value)
    // Stripped from a production bundle (`pure_funcs`). Kept because the only
    // thing standing between this queue and another company's requests is that
    // one query parameter, and a wrong count here is the first sign it stopped
    // being honoured.
    console.log(`[overtime] company ${companyId}: ${data.length} row(s)`)
    // The status vocabulary the backend is actually answering with, per value
    // rather than per row, plus how often it fills in `qualified_hours`. The
    // admin settings screen offers All / Admin Approved / Qualified / Requested /
    // Approved / Rejected / Cancelled, but a UI filter cannot confirm what the
    // list endpoint fills in. `qualified_hours` used to arrive `null` on every
    // row, which is what blocked the unqualified reading (see the deferred note
    // in `normalizeOvertimeRequest`); the backend has since started sending it,
    // so keep counting — a silent return to `null` would hide that again.
    const statusCounts = {}
    let withQualifiedHours = 0
    for (const item of data) {
      const key = item?.status === null || item?.status === undefined ? '(missing)' : item.status
      statusCounts[key] = (statusCounts[key] || 0) + 1
      if (item?.qualified_hours !== null && item?.qualified_hours !== undefined) {
        withQualifiedHours += 1
      }
    }
    console.log(
      `[overtime] backend statuses:`,
      statusCounts,
      `| qualified_hours on ${withQualifiedHours}/${data.length}`,
    )
    // Rows that vanished from the queue must not stay selected — a later bulk
    // approve would then patch ids that are no longer on screen.
    const live = new Set(overtimeRequests.value.filter((r) => r.actionable).map((r) => r.id))
    selectedOvertimeIds.value = new Set(
      Array.from(selectedOvertimeIds.value).filter((id) => live.has(id)),
    )
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to fetch overtime requests.')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    overtimeLoading.value = false
  }
}

// The hours field is only editable while a row is still open, so the draft map
// is keyed by request id and cleared on every refetch.
const setOvertimeEditableHours = (id, value) => {
  overtimeEditableHours.value = { ...overtimeEditableHours.value, [id]: value }
}

// What to settle the request at: the approver's edit if they made one, then the
// figure that applies to this row's state. A row carrying no figure at all
// patches as 0 — the endpoint wants a decimal string, and sending the text of
// whatever placeholder the payload used is how it ends up storing "null".
//
// Which figure applies depends on whether the cell was editable, and that is
// the same `hoursEditable` test the table renders from, so the dialog, the bulk
// total and the write cannot disagree about it. An editable (`requested`) row
// settles at the claimed hours, because negotiating the claim is the point. A
// non-editable (`qualified`) row settles at the backend's qualified figure,
// since that row's hours were never the approver's to change; the claim is the
// fallback for the records where `qualified_hours` was never filled in.
const resolveApprovedHours = (row) => {
  const fallback = row?.hoursEditable
    ? (row?.hours ?? row?.qualifiedHours)
    : (row?.qualifiedHours ?? row?.hours)
  const parsed = Number(overtimeEditableHours.value[row?.id] ?? fallback ?? 0)
  return String(Number.isFinite(parsed) ? parsed : 0)
}

const openOvertimeDetail = (row) => {
  selectedOvertimeRow.value = row
  showOvertimeDetail.value = true
}

// One writer for both single-row verbs: the two differed only in the status they
// sent and the toast they raised.
const commitOvertimeDecision = async (row, status) => {
  const approved = status === 'approved'
  overtimeSubmitting.value.add(row.id)
  try {
    await api.patch(`/payroll/overtime-approve/${row.id}/`, {
      approved_hours: resolveApprovedHours(row),
      // `||`, not `??`: the backend's "no category" sentinel is `0`, which `??`
      // would pass straight through, so a row the API labelled `category: 0`
      // would never be filed as CTO.
      category: row.category || ctoCategoryId.value || 0,
      reason: '',
      status,
    })
    // A rejection is a refusal, not a success: leave and swap have always said
    // so, and these two only disagreed because they were written at different
    // times.
    if (approved) toast.success('Overtime approved successfully', { icon: 'check_circle' })
    else toast.warning('Overtime rejected', { icon: 'cancel' })
    clearOvertimeSelection()
    await fetchOvertimeRequests()
  } catch (e) {
    console.log('Overtime decide error:', JSON.stringify(e.response?.data, null, 2))
    const verb = approved ? 'approve' : 'reject'
    const msg = extractErrorMessage(e, `Failed to ${verb} overtime`)
    toast.error(msg, { icon: 'error' })
  } finally {
    overtimeSubmitting.value.delete(row.id)
  }
}

const approveOvertimeSingle = (row) =>
  openDecisionConfirm('overtime', 'approved', row, { hours: resolveApprovedHours(row) })
const rejectOvertimeSingle = (row) =>
  openDecisionConfirm('overtime', 'rejected', row, { hours: resolveApprovedHours(row) })

const toggleOvertimeSelection = (id) => {
  const newSet = new Set(selectedOvertimeIds.value)
  if (newSet.has(id)) newSet.delete(id)
  else newSet.add(id)
  selectedOvertimeIds.value = newSet
}

const toggleSelectAllOvertime = () => {
  const actionable = actionableOvertimeIds.value
  const allSelected =
    actionable.length > 0 && actionable.every((id) => selectedOvertimeIds.value.has(id))
  selectedOvertimeIds.value = allSelected ? new Set() : new Set(actionable)
}

const clearOvertimeSelection = () => {
  selectedOvertimeIds.value = new Set()
}

// ===== OVERTIME ADVANCE =====
const openOvertimeAdvanceModal = async () => {
  overtimeAdvanceEmployeeOptions.value = []
  await fetchOvertimeAdvanceEmployees()
  showOvertimeAdvanceModal.value = true
}

const fetchOvertimeAdvanceEmployees = async () => {
  try {
    await fetchEmployees({ force: true })
    overtimeAdvanceEmployeeOptions.value = assignableEmployees.value.map((e) => ({
      id: e.id,
      name:
        e.user?.full_name ||
        `${e.user?.first_name || ''} ${e.user?.last_name || ''}`.trim() ||
        'Unknown',
    }))
  } catch {
    /* silent */
  }
}

const filterOvertimeAdvanceEmployees = (val) => {
  if (!val || val.trim() === '') {
    overtimeAdvanceEmployeeOptions.value = assignableEmployees.value.map((e) => ({
      id: e.id,
      name:
        e.user?.full_name ||
        `${e.user?.first_name || ''} ${e.user?.last_name || ''}`.trim() ||
        'Unknown',
    }))
    return
  }
  const search = val.toLowerCase()
  overtimeAdvanceEmployeeOptions.value = assignableEmployees.value
    .filter((e) => {
      const name =
        e.user?.full_name || `${e.user?.first_name || ''} ${e.user?.last_name || ''}`.trim()
      return name.toLowerCase().includes(search)
    })
    .map((e) => ({
      id: e.id,
      name:
        e.user?.full_name ||
        `${e.user?.first_name || ''} ${e.user?.last_name || ''}`.trim() ||
        'Unknown',
    }))
}

const submitOvertimeAdvance = async (payload) => {
  overtimeAdvanceSubmitting.value = true
  const companyId = selectedCompany.value
  if (!companyId) {
    toast.error('No company selected', { icon: 'error' })
    overtimeAdvanceSubmitting.value = false
    return
  }
  try {
    const body = {
      employee_ids: payload.employee_ids,
      category: payload.category,
      date: payload.date,
      reason: payload.reason,
    }
    // The modal has already decided whether a limit travels — it omits the key
    // when the field is blank. Forward whatever arrived rather than re-testing
    // truthiness, which silently dropped a legitimate `0` limit.
    if (payload.limit_hours !== undefined && payload.limit_hours !== '') {
      body.limit_hours = payload.limit_hours
    }
    await api.post(`/attendance/overtime/admin/${companyId}/`, body)
    toast.success('Overtime advance created successfully', { icon: 'check_circle' })
    showOvertimeAdvanceModal.value = false
    await fetchOvertimeRequests()
  } catch (e) {
    const msg = extractErrorMessage(e, 'Failed to create overtime advance')
    toast.error(msg, { icon: 'error' })
  } finally {
    overtimeAdvanceSubmitting.value = false
  }
}

// ===== APPLY LEAVE =====

/**
 * One option for the apply-leave employee picker.
 *
 * The endpoint's `employee_ids` are employee uuids, not the roster's own pk, so
 * the option value is the uuid the body wants — the same pairing the compensable
 * apply picker already uses. A shared helper keeps the open and both filter
 * branches from drifting apart.
 */
const applyLeaveEmployeeOption = (e) => ({
  id: e.uuid || e.id,
  name:
    e.user?.full_name ||
    `${e.user?.first_name || ''} ${e.user?.last_name || ''}`.trim() ||
    'Unknown',
})

const openApplyLeaveModal = async () => {
  applyLeaveEmployeeOptions.value = []
  applyLeaveTypes.value = []
  // The apply endpoint is company-scoped, so a request built without a company
  // is a request that cannot be scoped. Refusing to open the dialog is better
  // than opening one whose submit can only fail.
  const companyId = selectedCompany.value
  if (!companyId) {
    toast.error('Select a company before assigning leave', { icon: 'error' })
    return
  }
  try {
    await fetchEmployees({ force: true })
    applyLeaveEmployeeOptions.value = assignableEmployees.value
      .map(applyLeaveEmployeeOption)
      .filter((option) => option.id !== null && option.id !== undefined)
    const res = await api.get('/attendance/leave-types/', {
      params: { company: companyId },
    })
    const data = Array.isArray(res.data) ? res.data : res.data?.data || res.data?.results || []
    applyLeaveTypes.value = data
  } catch {
    /* silent */
  }
  showApplyLeaveModal.value = true
}

const filterApplyLeaveEmployees = (val) => {
  if (!val || val.trim() === '') {
    applyLeaveEmployeeOptions.value = assignableEmployees.value.map(applyLeaveEmployeeOption)
    return
  }
  const search = val.toLowerCase()
  applyLeaveEmployeeOptions.value = assignableEmployees.value
    .filter((e) => {
      const name =
        e.user?.full_name || `${e.user?.first_name || ''} ${e.user?.last_name || ''}`.trim()
      return name.toLowerCase().includes(search)
    })
    .map(applyLeaveEmployeeOption)
}

const submitApplyLeave = async (payload) => {
  // Re-resolved here rather than captured when the dialog opened: the company
  // can be switched while the dialog is up, and a request booked against the
  // company that was selected when it opened is a request in the wrong ledger.
  const companyId = selectedCompany.value
  if (!companyId) {
    toast.error('Select a company before assigning leave', { icon: 'error' })
    return
  }
  applyLeaveSubmitting.value = true
  try {
    // `days` replaces the start/end/hours the endpoint used to take, and
    // carries each date's half-day flag. `employee_ids` is the documented array
    // of employee uuids, so the same span is booked for every employee the
    // admin picked in one call. No `status` is sent: the server's default
    // decides whether the request waits for review, and forcing it here made an
    // admin-assigned leave skip the queue the same screen is for.
    await api.post('/attendance/leave/apply-for-employee/', {
      company_id: companyId,
      employee_ids: payload.employee_ids,
      leave_type: payload.leave_type,
      days: payload.days,
      reason: payload.reason || '',
    })
    toast.success('Leave assigned successfully', { icon: 'check_circle' })
    showApplyLeaveModal.value = false
    await fetchLeaveRequests()
  } catch (e) {
    const msg = extractErrorMessage(e, 'Failed to assign leave')
    toast.error(msg, { icon: 'error' })
  } finally {
    applyLeaveSubmitting.value = false
  }
}

/**
 * Approve or reject every selected overtime request, and say what actually
 * happened.
 *
 * The endpoint decides one request at a time, so a bulk action is N calls and
 * any one of them can be refused on its own — a category the server rejects, a
 * request someone else already actioned. Both handlers used to wrap the whole
 * loop in a single try/catch, which meant the third failure of ten aborted the
 * run with seven untouched, skipped the success toast, skipped
 * `clearOvertimeSelection()` *and* skipped the refetch, and reported one flat
 * "Failed to bulk approve". The first two were already committed on the server
 * but still rendered as pending, so a retry patched them a second time, and
 * there was no way for the reviewer to learn which two had gone through.
 *
 * So: each request gets its own try/catch, the outcome is counted, the queue is
 * always re-read because the server has moved for whatever succeeded, and the
 * closing toast distinguishes all / some / none. This is the shape
 * `Disbursement/ReviewPage.vue` already uses for its own bulk review.
 *
 * The two handlers were also identical apart from the verb, which is why they
 * are one function now — the bug had been fixed in neither copy.
 */
const OVERTIME_BULK_ACTIONS = {
  approved: {
    verb: 'approve',
    past: 'approved',
    icon: 'check_circle',
  },
  rejected: {
    verb: 'reject',
    past: 'rejected',
    icon: 'cancel',
  },
}

/**
 * Open the confirmation for the selected overtime rows.
 *
 * The dialog reports how many hours the batch will settle rather than how many
 * rows it covers, because the approver can edit each row's hours before approving
 * and the number that matters to payroll is the total. Summing through
 * `resolveApprovedHours` is what makes that honest: it reads the same edit map
 * the write sends, so an inline edit made moments earlier is in the figure shown.
 */
const bulkDecideOvertime = (status) => {
  const spec = OVERTIME_BULK_ACTIONS[status]
  if (!spec) return
  const rows = overtimeRequests.value.filter((r) => selectedOvertimeIds.value.has(r.id))
  if (!rows.length) return

  const hours = rows.reduce((sum, row) => sum + Number(resolveApprovedHours(row) || 0), 0)
  openConfirmation(
    'bulkOvertime',
    buildBulkDecisionConfirm({
      queue: 'overtime',
      status,
      actionable: rows.length,
      selected: rows.length,
      employees: new Set(rows.map((r) => r.employeeName).filter(Boolean)).size,
      // Rejected hours are not paid, so a total would be a number about
      // something that will not happen.
      hours: status === 'approved' ? hours : null,
    }),
    { ids: rows.map((r) => r.id), rows },
    status,
  )
}

/**
 * Write the batch the approver confirmed, one row at a time.
 *
 * The endpoint takes a single id, so this is a loop and cannot become one
 * request. Each row is decided on its own merits — a `try/catch` inside the loop,
 * never around it — and the run continues past a refusal so one bad row cannot
 * strand the rest. `rows` arrives on the subject rather than being looked up by
 * id, because the hours in the confirmed dialog were read from these same objects
 * and re-resolving against a refetched queue could promise a different total.
 */
const commitBulkOvertime = async (status, subject) => {
  const spec = OVERTIME_BULK_ACTIONS[status]
  if (!spec) return
  const { ids, rows } = subject || {}
  if (!ids?.length) return

  overtimeSubmitting.value = new Set(ids)
  const done = []
  let reason = ''

  try {
    for (const id of ids) {
      const row = rows.find((r) => r.id === id)
      try {
        await api.patch(`/payroll/overtime-approve/${id}/`, {
          approved_hours: resolveApprovedHours(row),
          // Same rule as the single-row writer above: `0` and `null` both mean
          // "uncategorised", and both become the CTO category.
          category: row?.category || ctoCategoryId.value || 0,
          reason: '',
          status,
        })
        done.push(id)
      } catch (e) {
        // First refusal wins the caption: they are usually the same reason,
        // and a toast is not the place for ten of them.
        reason = reason || extractErrorMessage(e, `Could not ${spec.verb} this request`)
        console.error(
          `[Requests] bulk ${spec.verb} failed for overtime ${id}:`,
          e?.response?.data ?? e,
        )
      }
    }
  } finally {
    overtimeSubmitting.value = new Set()
    clearOvertimeSelection()
  }

  // Unconditional: the server state has moved for everything in `done`, so a
  // partial run that left the table alone is exactly how approved rows kept
  // showing as pending.
  await fetchOvertimeRequests().catch((e) =>
    console.error('[Requests] refetch after bulk overtime failed:', e),
  )

  const failed = ids.length - done.length
  if (done.length && failed) {
    toast.warning(`${done.length} ${spec.past}, ${failed} could not be.`, {
      caption: reason || undefined,
    })
  } else if (done.length) {
    toast.success(`${done.length} overtime request${done.length === 1 ? '' : 's'} ${spec.past}`, {
      icon: spec.icon,
    })
  } else {
    toast.error(reason || `None of these requests could be ${spec.past}.`)
  }
}

const bulkApproveOvertime = () => bulkDecideOvertime('approved')
const bulkRejectOvertime = () => bulkDecideOvertime('rejected')

// Filtered over the whole queue, then ordered — never over whatever happens to
// be rendered. The grid shows every matching row, so there is no page slice to
// filter behind.
//
// The cutoff narrows on the date the overtime was *worked*, which is the day the
// payroll period pays for. A row whose date cannot be read is excluded while a
// cutoff is selected rather than folded in, and a key that no longer resolves —
// the list reloaded and that cutoff is gone — shows the full queue rather than an
// empty one, the same safety rule the leave tab follows.
//
// Alphabetical by default, because a reviewer works through people; one person's
// rows fall back to newest first, and ties break on the request id so the list
// does not reshuffle between refreshes. "Newest first" restores the date-first
// order this queue had before the sort control existed.
const filteredOvertimeRequests = computed(() => {
  let filtered = [...overtimeRequests.value]
  if (overtimeStatusFilter.value && overtimeStatusFilter.value !== 'all') {
    filtered = filtered.filter((r) => r.statusGroup === overtimeStatusFilter.value)
  }
  const search = (overtimeSearch.value || '').trim().toLowerCase()
  if (search) {
    filtered = filtered.filter(
      (r) =>
        r.employeeName?.toLowerCase().includes(search) ||
        r.categoryName?.toLowerCase().includes(search) ||
        (r.reason && r.reason.toLowerCase().includes(search)),
    )
  }
  // A row whose group cannot be resolved is excluded while a group is selected —
  // "show me group A" should not fall back to including unknowns.
  if (overtimePayrollGroupFilter.value) {
    filtered = filtered.filter((r) =>
      matchesPayrollGroup(overtimeRowEmployeeRefs(r), overtimePayrollGroupFilter.value),
    )
  }
  if (overtimeCutoffFilter.value) {
    const cutoff = findLeaveCutoff(requestCutoffs.value, overtimeCutoffFilter.value)
    if (cutoff) filtered = filtered.filter((r) => dayWithinCutoff(r.date, cutoff))
  }
  if (overtimeSortBy.value === 'A-Z') {
    return filtered.sort(
      (a, b) =>
        (a.employeeName || '').toLowerCase().localeCompare((b.employeeName || '').toLowerCase()) ||
        (b.date || '').localeCompare(a.date || '') ||
        b.id - a.id,
    )
  }
  return filtered.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id)
})

// ===== LEAVE: APPROVE / REJECT =====
// One writer for both single-row verbs. The 500 tolerance is the single-row
// endpoint's own habit — it answers a write that landed — and is kept exactly
// as it was: the row is patched in place and reported as decided, because the
// bulk endpoint that dropped this leniency is a different code path.
const commitLeaveDecision = async (request, status) => {
  const approved = status === 'approved'
  const settle = () => {
    const index = leaveList.value.findIndex((r) => r.id === request.id)
    if (index !== -1) leaveList.value[index].status = status
    // Only an approval spends the balance. A rejection leaves the ledger exactly
    // where it was, so announcing one would only buy a refetch.
    if (approved) invalidateEmployeeBalances()
    if (approved) toast.success('Leave request approved successfully', { icon: 'check_circle' })
    else toast.warning('Leave request rejected', { icon: 'cancel' })
    if (showLeaveDetails.value) showLeaveDetails.value = false
  }
  try {
    actionLoading.value = `${approved ? 'approve' : 'reject'}-${request.id}`
    await api.patch(`/attendance/leave-approval/${request.id}/`, { status })
    settle()
  } catch (e) {
    if (e.response?.status === 500) {
      settle()
      return
    }
    const verb = approved ? 'approve' : 'reject'
    const errorMessage = extractErrorMessage(e, `Failed to ${verb} request.`)
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    actionLoading.value = null
  }
}

const approveRequest = (request) => openDecisionConfirm('leave', 'approved', request)
const rejectRequest = (request) => openDecisionConfirm('leave', 'rejected', request)

// ===== LEAVE: REJECTION RECOMMENDATION =====
//
// Advisory, not a decision. It writes `is_recommended_for_rejection` and a note
// against the request and leaves `status` at `pending`, so a recommended
// request is still approvable and still appears in the pending queue. That is
// why it has its own endpoint rather than a status on `leave-approval`: the two
// are not the same act, and conflating them would let one be mistaken for the
// other.

/**
 * Flag a request as recommended for rejection, optionally with a note.
 *
 * Refetched rather than patched into `leaveList` because the flag is server
 * state that a reviewer of this queue reads back through two surfaces — the row
 * marker and the menu's own wording — and a local write that disagreed with the
 * server for even one render is how a request ends up flagged on screen and
 * unflagged on the ledger.
 */
const submitLeaveRecommendation = async (note) => {
  const request = selectedRecommendRequest.value
  if (!request) return
  recommendSubmitting.value = true
  recommendLoading.value = `recommend-${request.id}`
  try {
    await api.patch(`/attendance/leave-recommendation/${request.id}/`, {
      is_recommended_for_rejection: true,
      rejection_recommendation_note: (note || '').trim(),
    })
    showLeaveRecommendModal.value = false
    selectedRecommendRequest.value = null
    toast.success('Rejection recommended', { icon: 'o_flag' })
    await fetchLeaveRequests()
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to recommend rejection')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    recommendSubmitting.value = false
    recommendLoading.value = null
  }
}

/**
 * Open the confirmation for withdrawing a recommendation.
 *
 * Not a queue decision, but the same irreversible click: the note is cleared with
 * the flag, so a note that outlives the recommendation it justified is an
 * accusation left standing against a request nobody is now recommending against.
 *
 * The dialog quotes the note back, because it was somebody's considered opinion
 * and the approver is about to delete it. Unlike the four decisions this one is
 * genuinely reversible — the request stays pending and a recommendation can be
 * written again — so `decisionConfirm.js` gives it its own note rather than the
 * page-wide "cannot be undone" warning.
 */
const clearLeaveRecommendation = (request) => {
  if (!request) return
  openConfirmation('leaveRecommendation', buildRecommendationConfirm({ request }), request)
}

const commitClearLeaveRecommendation = async (request) => {
  if (!request) return
  recommendLoading.value = `unrecommend-${request.id}`
  try {
    await api.patch(`/attendance/leave-recommendation/${request.id}/`, {
      is_recommended_for_rejection: false,
      rejection_recommendation_note: '',
    })
    toast.success('Rejection recommendation removed', { icon: 'o_flag' })
    await fetchLeaveRequests()
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to remove the recommendation')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    recommendLoading.value = null
  }
}

const openLeaveRecommendation = (request) => {
  selectedRecommendRequest.value = request
  // The row may be in the pending batch, and that batch's buttons are disabled
  // while a bulk decision is unavailable. Selecting stays available so a
  // reviewer can still narrow the queue, so this is where a stale selection is
  // cleared instead — not by making selection itself unavailable.
  clearLeaveSelection()
  showLeaveRecommendModal.value = true
}

const openLeaveDetails = (request) => {
  selectedLeaveRequest.value = request
  showLeaveDetails.value = true
}

const toggleLeaveSelection = (id) => {
  const newSet = new Set(selectedLeaveIds.value)
  if (newSet.has(id)) newSet.delete(id)
  else newSet.add(id)
  selectedLeaveIds.value = newSet
}

const toggleSelectAllLeave = () => {
  const actionable = actionableLeaveIds.value
  const allSelected =
    actionable.length > 0 && actionable.every((id) => selectedLeaveIds.value.has(id))
  selectedLeaveIds.value = allSelected ? new Set() : new Set(actionable)
}

const clearLeaveSelection = () => {
  selectedLeaveIds.value = new Set()
}

/**
 * Approve or reject every selected leave request in one call, and say what
 * actually happened.
 *
 * This used to loop the single-row endpoint once per selected request, with a
 * try/catch each and the outcome counted by hand. It no longer can: the batch
 * endpoint decides the whole run itself and — this is the part the old loop
 * could not express — it refuses to action a request carrying a rejection
 * recommendation, reporting it as `skipped_recommended` rather than as a
 * failure. That makes three outcomes, and `bulkLeaveOutcome` reads all three.
 *
 * The per-row `status === 500` tolerance the loop needed is gone. That leniency
 * existed because `/attendance/leave-approval/{id}/` is *known* to answer 500
 * on a write that lands; carrying it here would mask a genuine failure of an
 * endpoint whose contract is a 200 with a summary. A 500 that still carries a
 * summary is honoured anyway, because that body is the outcome — the tolerance
 * is now evidence-based rather than status-code-based.
 */
const LEAVE_BULK_ACTIONS = {
  approved: {
    verb: 'approve',
    past: 'approved',
    icon: 'check_circle',
  },
  rejected: {
    verb: 'reject',
    past: 'rejected',
    icon: 'cancel',
  },
}

/**
 * Open the confirmation for the selected leave rows.
 *
 * The subtlety here is that the count in the headline is *not* the selection.
 * A request carrying a rejection recommendation is skipped by the endpoint for
 * either verb — the reviewer cannot act on somebody else's recommendation
 * through a bulk click — so the dialog is headlined with the number the server
 * will actually move, and states the difference as a fact. Headlining the
 * selection instead is how "Approve 12 leave requests?" can come back as
 * "9 approved, 3 were already recommended for rejection".
 *
 * The skip count is read off the rows already on screen rather than learned
 * afterwards: the list payload carries the flag, so the reviewer is told before
 * they commit rather than reading the same fact for the first time in the
 * closing toast.
 *
 * When every selection is flagged there is no batch left to write, so this
 * reports that and stops rather than opening "Approve 0 leave requests?" and
 * making the reviewer click through a dialog that can only decline. The bulk
 * toolbar's buttons are left enabled: disabling them per selection would need the
 * count to travel down into the table for a state that is one click to recover
 * from, and the swap dialog already answers the same guard with a toast.
 */
const bulkDecideLeave = (status) => {
  const spec = LEAVE_BULK_ACTIONS[status]
  if (!spec) return
  const rows = filteredLeaveRequests.value.filter((row) => selectedLeaveIds.value.has(row.id))
  if (!rows.length) return

  const recommended = rows.filter((row) => row.recommendedForRejection).length
  const actionable = rows.length - recommended

  if (!actionable) {
    toast.warning(
      `Nothing to ${spec.verb} — all ${rows.length} selected ${
        rows.length === 1 ? 'request is' : 'requests are'
      } recommended for rejection`,
      { icon: 'o_flag', caption: 'Clear the recommendation first, or decide them one by one.' },
    )
    return
  }

  openConfirmation(
    'bulkLeave',
    buildBulkDecisionConfirm({
      queue: 'leave',
      status,
      actionable,
      selected: rows.length,
      employees: new Set(rows.map((r) => r.employeeName).filter(Boolean)).size,
      recommended,
    }),
    { ids: rows.map((r) => r.id), rows },
    status,
  )
}

/**
 * Write the batch the approver confirmed.
 *
 * The body is the one the dialog used to run, unchanged: the endpoint answers
 * with a summary that accounts for every id it received — including the ones it
 * skipped — so a single request carries the whole outcome, and a status code
 * alone cannot tell a partial run from a dead one.
 */
const commitBulkLeave = async (status, subject) => {
  const spec = LEAVE_BULK_ACTIONS[status]
  if (!spec) return
  const { ids } = subject || {}
  if (!ids?.length) return

  leaveSubmitting.value = new Set(ids)

  let outcome = null
  let failure = null

  try {
    const res = await api.patch('/attendance/leave-approval/bulk/', {
      leave_ids: ids,
      status,
    })
    const read = bulkLeaveOutcome(res.data)
    if (read.readable) {
      outcome = read
    } else {
      failure = new Error('The bulk leave response carried no summary')
    }
  } catch (e) {
    // A 500 that still carries a summary is that summary: the body is a
    // truthful account of what the server did, and discarding it in favour of
    // the status code would report a completed batch as a dead one. A bodyless
    // 500 — or any other status — is a real failure.
    const recovered = e?.response ? bulkLeaveOutcome(e.response.data) : null
    if (recovered?.readable) {
      outcome = recovered
    } else {
      failure = e
    }
  } finally {
    // The Set is what every affected row's spinner reads, so it is filled for
    // the whole run rather than per id — one call, one span of "busy".
    leaveSubmitting.value = new Set()
    clearLeaveSelection()
  }

  // Unconditional, and before the toast: the server has moved for everything
  // in `updated`, so a partial run that left the table alone is exactly how
  // approved rows kept showing as pending.
  await fetchLeaveRequests().catch((e) =>
    console.error('[Requests] refetch after bulk leave failed:', e),
  )

  // Announced from the requested status rather than from `outcome.updated`,
  // because a batch that answers 500 with a summary still moved whatever it got
  // through, and a batch that moved nothing costs one wasted refetch. This page
  // and the Employees page are never mounted together, so the counter is what
  // carries the news forward to whoever renders balances next.
  if (status === 'approved') invalidateEmployeeBalances()

  if (!outcome) {
    toast.error(extractErrorMessage(failure, `Failed to ${spec.verb} these leave requests`), {
      icon: 'error',
    })
    return
  }

  const accounted = outcome.updated + outcome.skipped + outcome.failed
  if (accounted !== ids.length) {
    console.warn(
      `[Requests] bulk ${spec.verb} for leave accounted for ${accounted} of ${ids.length} sent:`,
      outcome,
    )
  }

  const notice = bulkLeaveOutcomeToast(outcome, ids.length, spec.past)
  toast[notice.type](notice.message, {
    ...(notice.caption ? { caption: notice.caption } : {}),
    ...(notice.type === 'success' ? { icon: spec.icon } : {}),
  })
}

const bulkApproveLeave = () => bulkDecideLeave('approved')
const bulkRejectLeave = () => bulkDecideLeave('rejected')

// ===== API: CASH ADVANCE =====
const fetchCaRequests = async () => {
  loading.value = true
  try {
    const companyId = selectedCompany.value
    if (!companyId) throw new Error('No company selected')
    const res = await api.get(`/cash_advance/admin/company/${companyId}/requests/`)
    let data = Array.isArray(res.data)
      ? res.data
      : res.data?.data?.requests || res.data?.requests || res.data?.results || []
    caRequests.value = data.map((req) => ({
      ...req,
      employee_name: req.employee_name || extractEmployeeName(req),
      approved_by_name: resolveApproverName(req),
    }))
    updateCaStats(caRequests.value)
  } catch (err) {
    const errorMessages = {
      401: 'Unauthorized. Please log in again.',
      403: 'Access forbidden.',
      404: 'Endpoint not found.',
    }
    // The status map stays ahead of the body: these endpoints answer some
    // failures with a code and no explanation, and the map is the only place
    // that wording exists.
    const message =
      errorMessages[err.response?.status] || extractErrorMessage(err, 'Failed to fetch requests')
    toast.error(message, { timeout: 5000 })
  } finally {
    loading.value = false
  }
}

const fetchCaDisbursementLogs = async () => {
  loading.value = true
  try {
    const res = await api.get('/cash_advance/admin/disbursement-logs/')
    caDisbursementLogs.value = Array.isArray(res.data) ? res.data : res.data.results || []
  } catch (err) {
    console.error('Failed to fetch CA disbursement logs', err)
  } finally {
    loading.value = false
  }
}

const fetchCaCutoffRequests = async (logId) => {
  caCutoffLoading.value = true
  try {
    const companyId = selectedCompany.value
    if (!companyId) throw new Error('No company selected')
    const params = { log_id: logId }
    const res = await api.get(`/cash_advance/admin/company/${companyId}/requests/`, { params })
    let data = Array.isArray(res.data)
      ? res.data
      : res.data?.data?.requests || res.data?.requests || res.data?.results || []
    caCutoffRequests.value = data.map((req) => ({
      ...req,
      employee_name: req.employee_name || extractEmployeeName(req),
      approved_by_name: resolveApproverName(req),
    }))
    updateCaStats(caCutoffRequests.value)
  } catch (err) {
    const errorMessages = {
      401: 'Unauthorized. Please log in again.',
      403: 'Access forbidden.',
      404: 'Endpoint not found.',
    }
    // The status map stays ahead of the body: these endpoints answer some
    // failures with a code and no explanation, and the map is the only place
    // that wording exists.
    const message =
      errorMessages[err.response?.status] ||
      extractErrorMessage(err, 'Failed to fetch cutoff requests')
    toast.error(message, { timeout: 5000 })
  } finally {
    caCutoffLoading.value = false
  }
}

// The write behind `RequestCaApprovalModal`'s submit. The modal's own status
// select is the decision; this only records it.
const commitCaApproval = async () => {
  try {
    caSubmitting.value = true
    const requestId = selectedCaRequest.value.id
    if (!requestId) throw new Error('No valid ID found for this request')
    const payload = {
      status: caApprovalData.value.status,
      remarks: caApprovalData.value.remarks || '',
    }
    await api.patch(`/cash_advance/admin/cash-advances/${requestId}/action/`, payload)
    caApprovalModal.value = false
    selectedCaRequest.value = null
    toast.success('Request updated successfully!')
    if (caViewMode.value === 'cutoff' && selectedCaDisbursementLog.value) {
      await fetchCaCutoffRequests(selectedCaDisbursementLog.value)
    } else {
      await fetchCaRequests()
    }
  } catch (err) {
    if (err.response?.status === 500) {
      caApprovalModal.value = false
      selectedCaRequest.value = null
      toast.success('Request updated successfully!')
      if (caViewMode.value === 'cutoff' && selectedCaDisbursementLog.value) {
        await fetchCaCutoffRequests(selectedCaDisbursementLog.value)
      } else {
        await fetchCaRequests()
      }
      return
    }
    const message = extractErrorMessage(err, 'Failed to update request')
    toast.error(message, { timeout: 5000 })
  } finally {
    caSubmitting.value = false
  }
}

/**
 * The cash-advance gate.
 *
 * Unlike the other three queues this one is a form: the approver picks a status
 * and can write remarks before submitting, so the confirmation reports that
 * choice rather than the row's current one. Reading `caApprovalData` here — not
 * `row.status`, which is still `pending` — is what keeps the dialog from
 * promising the opposite of what the write will send.
 *
 * A status the select cannot produce opens nothing, rather than a dialog that
 * names a decision nobody made.
 */
const submitCaApproval = () => {
  const status = caApprovalData.value.status
  if (status !== 'approved' && status !== 'rejected') return
  const row = { ...selectedCaRequest.value, remarks: caApprovalData.value.remarks }
  openDecisionConfirm('cashAdvance', status, row)
}

const openCaApprovalModal = (row) => {
  selectedCaRequest.value = row
  caApprovalData.value = { status: 'approved', remarks: '' }
  caApprovalModal.value = true
}

const viewCaRequest = (row) => {
  selectedCaRequest.value = row
  caViewDialog.value = true
}

const selectCaDisbursementLog = (id) => {
  const isSame = selectedCaDisbursementLog.value === id
  selectedCaDisbursementLog.value = isSame ? null : id
  caCutoffSearch.value = ''
  if (!isSame && id) {
    fetchCaCutoffRequests(id)
  } else {
    caCutoffRequests.value = []
    updateCaStats(caRequests.value)
  }
}

// ===== API: SWAP REQUESTS =====
const fetchSwapRequests = async () => {
  swapLoading.value = true
  try {
    const companyId = selectedCompany.value
    if (!companyId) throw new Error('No company selected')
    // The swap endpoint names people by id alone, so the company's employees
    // are the only place the names exist. useEmployees caches per company, so
    // this is usually free; a failure here costs names, not the whole tab.
    const [res] = await Promise.all([
      api.get('/organization/swap-requests/', { params: { company: companyId } }),
      fetchEmployees().catch(() => []),
    ])
    const data = Array.isArray(res.data) ? res.data : (res.data?.data ?? res.data?.results ?? [])
    // Resolved here rather than in the grid so the table, the details modal and
    // the tab counter all read the same names, labels and status wording.
    swapDirectory.value = buildEmployeeDirectory(employees.value)
    swapRequests.value = normalizeSwapRequests(data, swapDirectory.value)
    if (process.env.DEV) {
      // If a row still can't be named, the payload identifies people by some key
      // the resolver doesn't know yet — print that row's shape rather than let
      // the column quietly read "Unknown employee".
      const unnamed = swapRequests.value.find((r) => !r.requested_by_name)
      if (unnamed) console.debug('[swap-requests] unresolved requester, raw row:', unnamed)
    }
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to fetch swap requests.')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    swapLoading.value = false
  }
}

// One writer for both single-row verbs, as on the leave and overtime queues.
const commitSwapDecision = async (request, status) => {
  const approved = status === 'approved'
  swapActionLoading.value = `${approved ? 'approve' : 'reject'}-${request.id}`
  try {
    await api.patch(`/organization/swap-requests/${request.id}/`, {
      status,
      remarks: '',
    })
    const index = swapRequests.value.findIndex((r) => r.id === request.id)
    if (index !== -1) {
      swapRequests.value[index] = normalizeSwapRequest(
        { ...swapRequests.value[index], status },
        swapDirectory.value,
      )
    }
    if (approved) toast.success('Swap request approved successfully', { icon: 'check_circle' })
    else toast.warning('Swap request rejected', { icon: 'cancel' })
    if (showSwapViewDialog.value) showSwapViewDialog.value = false
    await fetchSwapRequests()
  } catch (e) {
    const verb = approved ? 'approve' : 'reject'
    const errorMessage = extractErrorMessage(e, `Failed to ${verb} swap request.`)
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    swapActionLoading.value = null
  }
}

/**
 * The swap gate, and the only place the other-employee check lives.
 *
 * It has to be here rather than in the writer: left there, the approver would
 * confirm a swap and only then be told the employee they are trading with has
 * not agreed to it. The row menu and `RequestSwapViewModal` already disable the
 * action for this case — this is the backstop for anything that reaches the
 * handler another way.
 */
const openSwapDecision = (request, status) => {
  if (!request.to_employee_approved) {
    toast.warning('Employee has not yet approved the swap', { icon: 'warning' })
    return
  }
  openDecisionConfirm('swap', status, request)
}

const approveSwapRequest = (request) => openSwapDecision(request, 'approved')
const rejectSwapRequest = (request) => openSwapDecision(request, 'rejected')

const viewSwapRequest = (request) => {
  selectedSwapRequest.value = request
  showSwapViewDialog.value = true
}

// ===== API: COMPENSABLE TIME =====
//
//   GET   /compensable_time/applications/company/{company_id}/
//   PATCH /compensable_time/applications/{id}/approval/
//   PATCH /compensable_time/applications/approval/bulk/
//   PATCH /compensable_time/applications/{id}/recommendation/
//   PATCH /compensable_time/applications/{id}/revert-recommendation/
//   GET   /compensable_time/applications/{id}/allowances/list/
//   POST  /compensable_time/applications/{id}/allowances/
//   POST  /compensable_time/applications/{id}/allowances/revert/

/**
 * What one of these requests is called, in the batch's own grammar.
 *
 * Passed to `bulkLeaveOutcomeToast` so this queue announces its batch outcomes
 * through the same four cases the leave queue does rather than a second set of
 * sentences that would drift. The endpoint's documented contract is identical —
 * the same three buckets, the same refusal to action a recommended row, the same
 * always-200 partial success.
 */
const COMPENSABLE_NOUN = 'compensable time request'

/** The batch endpoint: decides a run of applications itself and reports a summary. */
const COMPENSABLE_APPROVAL_BULK = '/compensable_time/applications/approval/bulk/'

const COMPENSABLE_BULK_ACTIONS = {
  approved: {
    verb: 'approve',
    past: 'approved',
    icon: 'check_circle',
  },
  rejected: {
    verb: 'reject',
    past: 'rejected',
    icon: 'cancel',
  },
}

// Guards a workspace switch landing mid-fetch: the request was issued for the
// company the reader was on, and its answer must not be published over the
// company they moved to.
const compensableGuard = createRequestToken()

const fetchCompensableRequests = async () => {
  compensableLoading.value = true
  try {
    const companyId = selectedCompany.value
    if (!companyId) throw new Error('No company selected')
    const token = compensableGuard.next()
    const res = await api.get(`/compensable_time/applications/company/${companyId}/`)
    const rows = normalizeCompensableApplications(res.data)
    if (!compensableGuard.isCurrent(token)) return
    compensableRequests.value = rows
    // Rows that are no longer awaiting a decision must not stay selected — a
    // later bulk approve would then send ids that are no longer open.
    const live = new Set(rows.filter((r) => r.status === 'pending').map((r) => r.id))
    selectedCompensableIds.value = new Set(
      Array.from(selectedCompensableIds.value).filter((id) => live.has(id)),
    )
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to fetch compensable time requests.')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    compensableLoading.value = false
  }
}

// ===== COMPENSABLE TIME: APPROVE / REJECT =====
//
// One row is decided through `PATCH /compensable_time/applications/{id}/approval/`,
// which takes a bare `{ status }`. That is a single-record write with a single
// outcome, so it is written like the leave, overtime and swap single writers: the
// verb picks the toast, and there is no summary to read back.
//
// Only a *batch* goes through the bulk endpoint, and only that path reads a
// summary — see `commitBulkCompensable` for why the two are not folded together.

/**
 * Write the single decision the approver confirmed.
 *
 * A rejection is a refusal, not a success, so the two verbs get different toasts —
 * the same distinction the overtime writer draws, and the one a reviewer reading
 * the queue afterwards needs.
 */
const commitCompensableDecision = async (row, status) => {
  const spec = COMPENSABLE_BULK_ACTIONS[status]
  if (!spec || !row?.id) return
  const approved = status === 'approved'

  compensableSubmitting.value = new Set([row.id])
  try {
    await api.patch(`/compensable_time/applications/${row.id}/approval/`, { status })
    if (approved) toast.success('Compensable time approved successfully', { icon: 'check_circle' })
    else toast.warning('Compensable time request rejected', { icon: 'cancel' })
    if (showCompensableDetail.value) showCompensableDetail.value = false
  } catch (e) {
    const errorMessage = extractErrorMessage(e, `Failed to ${spec.verb} this request.`)
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    // Unconditional, and on both paths: whatever the server did, the queue on
    // screen is no longer the truth, and a row left showing as pending after a
    // decision is how an application gets actioned twice.
    await fetchCompensableRequests().catch((err) =>
      console.error('[Requests] refetch after compensable decision failed:', err),
    )
    compensableSubmitting.value = new Set()
  }
}

const approveCompensableSingle = (row) => openDecisionConfirm('compensable', 'approved', row)
const rejectCompensableSingle = (row) => openDecisionConfirm('compensable', 'rejected', row)

// ===== COMPENSABLE TIME: BULK =====
//
// The endpoint decides the whole batch itself and reports three outcomes rather
// than two: `updated`, `skipped_recommended` (deliberately untouched, because
// the application carries a rejection recommendation — not a failure, and the
// reason it is a bucket of its own is that the server refuses to action it at
// all for either verb) and `failed`. `bulkLeaveOutcome` reads all three, and
// `bulkLeaveOutcomeToast` says all four cases, so nothing here re-derives them.

/**
 * Open the confirmation for the selected applications.
 *
 * The count in the headline is *not* the selection. A recommended application is
 * skipped by the endpoint for either verb, so the dialog is headlined with the
 * number the server will actually move and states the difference as a fact.
 * Headlining the selection instead is how "Approve 12 requests?" can come back
 * as "9 approved, 3 were already recommended for rejection".
 *
 * When every selection is flagged there is no batch left to write, so this reports
 * that and stops rather than opening a dialog that can only decline.
 */
const bulkDecideCompensable = (status) => {
  const spec = COMPENSABLE_BULK_ACTIONS[status]
  if (!spec) return
  const rows = filteredCompensableRequests.value.filter((row) =>
    selectedCompensableIds.value.has(row.id),
  )
  if (!rows.length) return

  const recommended = rows.filter((row) => row.recommendedForRejection).length
  const actionable = rows.length - recommended

  if (!actionable) {
    toast.warning(
      `Nothing to ${spec.verb} — all ${rows.length} selected ${
        rows.length === 1 ? 'request is' : 'requests are'
      } recommended for rejection`,
      { icon: 'o_flag', caption: 'Remove the recommendation first, then decide it.' },
    )
    return
  }

  openConfirmation(
    'bulkCompensable',
    buildBulkDecisionConfirm({
      queue: 'compensable',
      status,
      actionable,
      selected: rows.length,
      employees: new Set(rows.map((r) => r.employeeName).filter(Boolean)).size,
      recommended,
    }),
    { ids: rows.map((r) => r.id), rows },
    status,
  )
}

/**
 * Write the batch the approver confirmed.
 *
 * The body is what the leave batch sends: the endpoint answers with a summary
 * that accounts for every id it received — including the ones it skipped — so a
 * single request carries the whole outcome, and a status code alone cannot tell a
 * partial run from a dead one.
 *
 * A 500 that still carries a summary is that summary, for the same reason as the
 * leave batch: the body is a truthful account of what the server did, and
 * discarding it in favour of the status code would report a completed batch as a
 * dead one.
 */
const commitBulkCompensable = async (status, subject) => {
  const spec = COMPENSABLE_BULK_ACTIONS[status]
  if (!spec) return
  const { ids } = subject || {}
  if (!ids?.length) return

  compensableSubmitting.value = new Set(ids)

  let outcome = null
  let failure = null

  try {
    const res = await api.patch(COMPENSABLE_APPROVAL_BULK, {
      application_ids: ids,
      status,
    })
    const read = bulkLeaveOutcome(res.data)
    if (read.readable) outcome = read
    else failure = new Error('The bulk response carried no summary')
  } catch (e) {
    const recovered = e?.response ? bulkLeaveOutcome(e.response.data) : null
    if (recovered?.readable) outcome = recovered
    else failure = e
  } finally {
    // The Set is what every affected row's spinner reads, so it is filled for the
    // whole run rather than per id — one call, one span of "busy".
    compensableSubmitting.value = new Set()
    clearCompensableSelection()
  }

  await fetchCompensableRequests().catch((e) =>
    console.error('[Requests] refetch after bulk compensable failed:', e),
  )

  if (!outcome) {
    toast.error(extractErrorMessage(failure, `Failed to ${spec.verb} these requests`), {
      icon: 'error',
    })
    return
  }

  const accounted = outcome.updated + outcome.skipped + outcome.failed
  if (accounted !== ids.length) {
    console.warn(
      `[Requests] bulk ${spec.verb} for compensable time accounted for ${accounted} of ${ids.length} sent:`,
      outcome,
    )
  }

  const notice = bulkLeaveOutcomeToast(outcome, ids.length, spec.past, COMPENSABLE_NOUN)
  toast[notice.type](notice.message, {
    ...(notice.caption ? { caption: notice.caption } : {}),
    ...(notice.type === 'success' ? { icon: spec.icon } : {}),
  })
}

const bulkApproveCompensable = () => bulkDecideCompensable('approved')
const bulkRejectCompensable = () => bulkDecideCompensable('rejected')

// ===== COMPENSABLE TIME: REJECTION RECOMMENDATION =====
//
// Advisory, not a decision. It writes `is_recommended_for_rejection` and a note
// against the application and leaves `status` at `pending`, so a recommended
// application is still approvable one at a time — that is what the single
// per-application endpoint does with it.
//
// The distinction that matters here is against the *batch*: the bulk endpoint
// refuses outright to action a recommended row, for either verb, and reports it
// as `skipped_recommended`. So the recommendation is not a hold on this queue,
// but it does gate batching — which is why the batch dialog counts the skips
// before anything is written, and why clearing one is a decision in its own
// right.

const submitCompensableRecommendation = async (note) => {
  const request = selectedCompensableRecommendRequest.value
  if (!request) return
  compensableRecommendSubmitting.value = true
  compensableRecommendLoading.value = `recommend-${request.id}`
  try {
    // Refetched rather than patched into the local list, for the reason the leave
    // queue does the same: the flag is server state a reviewer of this queue reads
    // back through two surfaces — the row's marker and the menu's own wording —
    // and a local write that disagreed with the server for even one render is how
    // an application ends up flagged on screen and unflagged on the ledger.
    await api.patch(`/compensable_time/applications/${request.id}/recommendation/`, {
      id: request.id,
      rejection_recommendation_note: (note || '').trim(),
    })
    showCompensableRecommendModal.value = false
    selectedCompensableRecommendRequest.value = null
    toast.success('Rejection recommended', { icon: 'o_flag' })
    await fetchCompensableRequests()
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to recommend rejection')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    compensableRecommendSubmitting.value = false
    compensableRecommendLoading.value = null
  }
}

const openCompensableRecommendation = (request) => {
  selectedCompensableRecommendRequest.value = request
  // The row may be in the pending batch, and that batch's buttons are disabled
  // while a bulk decision is unavailable. Selecting stays available so a reviewer
  // can still narrow the queue, so this is where a stale selection is cleared
  // instead — not by making selection itself unavailable.
  clearCompensableSelection()
  showCompensableRecommendModal.value = true
}

const clearCompensableRecommendation = (request) => {
  if (!request) return
  openConfirmation('compensableRecommendation', buildRecommendationConfirm({ request }), request)
}

const commitClearCompensableRecommendation = async (request) => {
  if (!request) return
  compensableRecommendLoading.value = `unrecommend-${request.id}`
  try {
    await api.patch(`/compensable_time/applications/${request.id}/revert-recommendation/`, {
      id: request.id,
      is_recommended_for_rejection: false,
      rejection_recommendation_note: '',
    })
    toast.success('Rejection recommendation removed', { icon: 'o_flag' })
    await fetchCompensableRequests()
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to remove the recommendation')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    compensableRecommendLoading.value = null
  }
}

// ===== COMPENSABLE TIME: SELECTION =====

const toggleCompensableSelection = (id) => {
  const newSet = new Set(selectedCompensableIds.value)
  if (newSet.has(id)) newSet.delete(id)
  else newSet.add(id)
  selectedCompensableIds.value = newSet
}

const toggleSelectAllCompensable = () => {
  const actionable = actionableCompensableIds.value
  const allSelected =
    actionable.length > 0 && actionable.every((id) => selectedCompensableIds.value.has(id))
  selectedCompensableIds.value = allSelected ? new Set() : new Set(actionable)
}

const clearCompensableSelection = () => {
  selectedCompensableIds.value = new Set()
}

// ===== COMPENSABLE TIME: ALLOWANCES =====
//
// Fetched when the details dialog opens rather than with the queue, and read
// through `readCompensableAllowances` so the dialog and the page agree on what the
// listing says. The dialog holds no state of its own and writes nothing itself:
// removing an allowance takes money off a request, so it goes through the page's
// confirmation like every other write on this page.

const fetchCompensableAllowances = async (applicationId) => {
  if (applicationId == null) return
  compensableAllowancesLoading.value = true
  try {
    const res = await api.get(
      `/compensable_time/applications/${applicationId}/allowances/list/`,
    )
    const { allowances, total } = readCompensableAllowances(res.data)
    compensableAllowances.value = allowances
    compensableAllowanceTotal.value = total
  } catch (e) {
    compensableAllowances.value = []
    compensableAllowanceTotal.value = null
    const errorMessage = extractErrorMessage(
      e,
      'Failed to load the allowances for this application',
    )
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    compensableAllowancesLoading.value = false
  }
}

const openCompensableDetail = async (row) => {
  if (!row) return
  selectedCompensableRequest.value = row
  showCompensableDetail.value = true
  // The picker's options are the company's allowance types. Fetched only when
  // empty, because a company can configure more of them than a reviewer expects
  // and a stale list would quietly offer a type that has since been renamed.
  if (!allowanceTypes.value.length) {
    await fetchAllowanceTypes().catch(() => [])
  }
  await fetchCompensableAllowances(row.id)
}

const submitCompensableAllowance = async (draft) => {
  const applicationId = selectedCompensableRequest.value?.id
  if (applicationId == null) return
  compensableAllowanceSaving.value = true
  try {
    await api.post(
      `/compensable_time/applications/${applicationId}/allowances/`,
      compensableAllowancePayload(draft),
    )
    toast.success('Allowance added', { icon: 'check_circle' })
    await fetchCompensableAllowances(applicationId)
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to add the allowance')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    compensableAllowanceSaving.value = false
  }
}

/**
 * The gate in front of taking one allowance back off.
 *
 * The amount is quoted before the write rather than named after it: an admin
 * removing ₱4,500 from a rest day worked is making a decision about money, and
 * the dialog that says so is the last chance to notice the wrong row was open.
 */
const openRemoveCompensableAllowance = (allowance) => {
  if (!allowance?.id) return
  openConfirmation('compensableAllowance', buildAllowanceRemoveConfirm({ allowance }), allowance)
}

const commitRemoveCompensableAllowance = async (allowance) => {
  const applicationId = selectedCompensableRequest.value?.id
  if (!allowance?.id || applicationId == null) return
  compensableAllowanceSaving.value = true
  try {
    await api.post(`/compensable_time/applications/${applicationId}/allowances/revert/`, {
      allowance_ids: [allowance.id],
    })
    toast.success('Allowance removed', { icon: 'check_circle' })
    await fetchCompensableAllowances(applicationId)
  } catch (e) {
    const errorMessage = extractErrorMessage(e, 'Failed to remove the allowance')
    toast.error(errorMessage, { icon: 'error' })
  } finally {
    compensableAllowanceSaving.value = false
  }
}

// ===== COMPENSABLE TIME: APPLY =====
//
//   POST /compensable_time/applications/company/{company_id}/bulk-create/
//
// The only write on this queue that files rather than decides, so the company is
// in the path and re-resolved on submit rather than captured when the dialog
// opened — a request booked against the company that was selected when it opened
// is a request in the wrong ledger.

/**
 * Open the apply dialog with its pickers loaded.
 *
 * The company guard comes first and refuses to open at all: the endpoint is
 * company-scoped, so a request built without a company is a request that cannot
 * be scoped, and opening a dialog whose submit can only fail wastes the admin's
 * time before it starts.
 */
const openCompensableApplyModal = async () => {
  if (!selectedCompany.value) {
    toast.error('Select a company before assigning compensable time', { icon: 'error' })
    return
  }
  compensableApplyEmployeeOptions.value = []
  compensableApplySubcategories.value = []
  try {
    await fetchEmployees({ force: true })
    // The body's `employee_ids` are uuids, so the option value is the uuid the
    // endpoint wants rather than the roster's own pk — the same pairing the
    // attendance and access-card dropdowns already use.
    compensableApplyEmployeeOptions.value = assignableEmployees.value
      .map((employee) => ({
        id: employee.uuid || employee.id,
        name:
          employee.user?.full_name ||
          `${employee.user?.first_name || ''} ${employee.user?.last_name || ''}`.trim() ||
          'Unknown',
      }))
      .filter((option) => option.id !== null && option.id !== undefined)
  } catch {
    /* Names degrade together; the dialog still opens rather than not opening. */
  }
  await fetchCompensableApplyCategories()
  showCompensableApplyModal.value = true
}

const fetchCompensableApplyCategories = async () => {
  const companyId = selectedCompany.value
  if (!companyId) {
    compensableApplyCategories.value = []
    return
  }
  try {
    const res = await api.get(`/compensable_time/categories/company/${companyId}/`)
    compensableApplyCategories.value = offeredCategories(normalizeCategories(res.data))
  } catch (e) {
    compensableApplyCategories.value = []
    // Console, not a toast: the dialog is about to open with an empty picker and
    // says why itself. A toast here would explain the same thing twice.
    console.error('[requests] failed to load compensable categories', e)
  }
}

/**
 * The subcategories belonging to the category the admin just picked.
 *
 * A null category clears the list, which is what the dialog asks for when it
 * opens — the types left over from the last time it was used belong to a category
 * this request is not in.
 */
const fetchCompensableApplySubcategories = async (categoryId) => {
  if (categoryId == null) {
    compensableApplySubcategories.value = []
    return
  }
  try {
    const res = await api.get(`/compensable_time/subcategories/category/${categoryId}/`)
    compensableApplySubcategories.value = offeredSubcategories(normalizeSubcategories(res.data))
  } catch (e) {
    compensableApplySubcategories.value = []
    console.error('[requests] failed to load compensable subcategories', e)
  }
}

const filterCompensableApplyEmployees = (val) => {
  const all = assignableEmployees.value.map((employee) => ({
    id: employee.uuid || employee.id,
    name:
      employee.user?.full_name ||
      `${employee.user?.first_name || ''} ${employee.user?.last_name || ''}`.trim() ||
      'Unknown',
  }))
  if (!val || val.trim() === '') {
    compensableApplyEmployeeOptions.value = all
    return
  }
  const search = val.toLowerCase()
  compensableApplyEmployeeOptions.value = all.filter((option) =>
    option.name.toLowerCase().includes(search),
  )
}

const submitCompensableApply = async (draft) => {
  const companyId = selectedCompany.value
  if (!companyId) {
    toast.error('Select a company before assigning compensable time', { icon: 'error' })
    return
  }
  compensableApplySubmitting.value = true
  try {
    await api.post(
      `/compensable_time/applications/company/${companyId}/bulk-create/`,
      compensableApplyPayload(draft),
    )
    const count = draft.employeeIds?.length ?? 0
    toast.success(
      count > 1 ? `Compensable time filed for ${count} employees` : 'Compensable time filed',
      { icon: 'check_circle' },
    )
    showCompensableApplyModal.value = false
    await fetchCompensableRequests()
  } catch (e) {
    // A `bulk-create` endpoint may answer with an `errors` array naming each row
    // that failed, and here there is more than one row in flight — a blanket
    // "failed" would answer none of the questions the admin is actually asking.
    // The same shape SchedulePage prints in full for its own bulk create.
    const errors = e?.response?.data?.errors
    const message =
      Array.isArray(errors) && errors.length
        ? errors.join('; ')
        : extractErrorMessage(e, 'Failed to file the compensable time request')
    toast.error(message, { timeout: 10000, icon: 'error' })
  } finally {
    compensableApplySubmitting.value = false
  }
}

// ===== REFRESH HANDLER =====
const handleRefresh = () => {
  markUpdated()
  if (activeTab.value === 'cash_advance') {
    if (caViewMode.value === 'cutoff') {
      fetchCaDisbursementLogs()
      if (selectedCaDisbursementLog.value) {
        fetchCaCutoffRequests(selectedCaDisbursementLog.value)
      }
    } else {
      fetchCaRequests()
    }
  } else if (activeTab.value === 'overtime') {
    fetchOvertimeRequests()
    fetchOvertimeCategories()
  } else if (activeTab.value === 'swap') {
    fetchSwapRequests()
  } else if (activeTab.value === 'compensable') {
    fetchCompensableRequests()
  } else {
    fetchLeaveRequests()
  }
}

// Fetch data when tab changes
watch(activeTab, (newTab) => {
  statusFilter.value = 'all'
  if (newTab === 'cash_advance') {
    if (caViewMode.value === 'cutoff') {
      fetchCaDisbursementLogs()
    } else {
      fetchCaRequests()
    }
  } else if (newTab === 'overtime') {
    fetchOvertimeRequests()
    fetchOvertimeCategories()
  } else if (newTab === 'swap') {
    fetchSwapRequests()
  } else if (newTab === 'compensable') {
    compensableStatusFilter.value = 'all'
    fetchCompensableRequests()
  } else {
    fetchLeaveRequests()
  }
})

// The drawer is global, so a link can point at the page it was opened from.
// `onMounted` alone would miss that navigation because the page is reused. A
// changed tab is fetched by the watcher above; an unchanged one needs nothing.
watch(
  () => route.query,
  () => {
    applyDeepLink()
  },
)

watch(caViewMode, (mode) => {
  if (activeTab.value === 'cash_advance') {
    if (mode === 'cutoff') {
      fetchCaDisbursementLogs()
    } else {
      fetchCaRequests()
    }
  }
})

// Payout groups feed all three toolbar selects, so the list loads with the page
// and reloads on a switch. Gated on companyId because fetchPayrollGroups
// returns an empty list without one, and does so silently.
watch(
  selectedCompany,
  (id) => {
    if (id) fetchPayrollGroups()
    // Same gate for the cutoff filter, which has no resolution step to wait on
    // and so can simply be fetched. Clearing first matters more than usual here:
    // the previous workspace's options must not sit on screen for the length of a
    // round trip, and a key from them would select nothing.
    if (id) fetchRequestCutoffs()
    else {
      requestCutoffs.value = []
      leaveCutoffFilter.value = null
      overtimeCutoffFilter.value = null
    }
  },
  { immediate: true },
)

// Contracts are only fetched once a group is actually selected, then cached
// (module-level, shared with the Employees, Attendance and Schedule pages).
// Filtering is client-side, so nothing needs refetching — just resolve, then let
// the computed re-evaluate. Each queue also re-resolves when its rows change,
// because a refreshed list brings employees the cache has not seen yet.
watch([leavePayrollGroupFilter, leaveList], async () => {
  if (!leavePayrollGroupFilter.value) return
  await ensureGroupsFor(leaveList.value, leaveRowEmployeeRefs)
})

watch([overtimePayrollGroupFilter, overtimeRequests], async () => {
  if (!overtimePayrollGroupFilter.value) return
  await ensureGroupsFor(overtimeRequests.value, overtimeRowEmployeeRefs)
})

watch([caPayrollGroupFilter, caRequests], async () => {
  if (!caPayrollGroupFilter.value) return
  await ensureGroupsFor(caRequests.value, caRowEmployeeRefs)
})

watch([compensablePayrollGroupFilter, compensableRequests], async () => {
  if (!compensablePayrollGroupFilter.value) return
  await ensureGroupsFor(compensableRequests.value, compensableRowEmployeeRefs)
})

// Re-fetch all data when selected company changes
watch(selectedCompany, () => {
  markUpdated()
  selectedCaDisbursementLog.value = null
  caCutoffRequests.value = []
  // Ids from the previous workspace mean nothing in the next one.
  clearOvertimeSelection()
  clearLeaveSelection()
  clearCompensableSelection()
  overtimeRequests.value = []
  overtimeDirectory.value = null
  compensableRequests.value = []
  // Group ids belong to the company they were listed for, so the filters cannot
  // survive a switch — they would silently match nothing in the new workspace.
  leavePayrollGroupFilter.value = null
  overtimePayrollGroupFilter.value = null
  caPayrollGroupFilter.value = null
  compensablePayrollGroupFilter.value = null
  leaveCutoffFilter.value = null
  overtimeCutoffFilter.value = null
  requestCutoffs.value = []
  fetchLeaveRequests()
  fetchOvertimeRequests()
  fetchOvertimeCategories()
  fetchCaRequests()
  fetchCaDisbursementLogs()
  fetchSwapRequests()
  fetchCompensableRequests()
})

onMounted(() => {
  markUpdated()
  fetchLeaveRequests()
  fetchOvertimeRequests()
  fetchOvertimeCategories()
  fetchCaRequests()
  fetchCaDisbursementLogs()
  fetchSwapRequests()
  fetchCompensableRequests()
  tickTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 30000)
})

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer)
})
</script>

<style scoped src="../components/pages/Request/requestGrid.css"></style>

<style scoped>
/* ===========================================================================
   Requests page chrome.

   Everything here reads from the design system in src/css/dashboard.scss — the
   same `--dash-*` neutral ramp, radii, shadows and type scale the tables inside
   this page already use through requestGrid.css. The page previously carried
   its own slate palette (#102335, #e8ecf0, #f8fafc), its own radii (14–16px)
   and its own micro-label convention (10px uppercase at 0.06em tracking), so
   the frame around the queues read as a different product from the queues
   themselves.
   =========================================================================== */

.requests-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ===== Page header =====
   Matched to Contributions and Attendance: a 22px/600 title over a single meta
   line, so the three pages share one masthead rather than three. */
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.page-identity {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.page-heading {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
}

/* Every page header in the app carries the same title metrics, including the
   one step down at tablet width. See EmployeesPage's .emp-head__title. */
@media (max-width: 1024px) {
  .page-heading {
    font-size: var(--wg-t-xl);
  }
}
.page-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 7px;
  margin-top: 3px;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}
.page-meta-item {
  white-space: nowrap;
}
.page-meta-item.waiting {
  color: var(--dash-warn);
  font-weight: 500;
}
.page-meta-dot {
  color: var(--dash-n-300);
}
/* Small live indicator on the freshness stamp, so "Updated 2m ago" reads as a
   running clock rather than a static string. */
.page-meta-live {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dash-good-mark);
  flex-shrink: 0;
  animation: live-pulse 2.4s ease-in-out infinite;
}
@keyframes live-pulse {
  0%,
  100% {
    opacity: 1;
    box-shadow: 0 0 0 0 rgba(23, 178, 106, 0.3);
  }
  50% {
    opacity: 0.7;
    box-shadow: 0 0 0 4px rgba(23, 178, 106, 0);
  }
}

/* Every header control stands 36px tall, so the refresh button, the primary
   action and the view toggle centre on each other by construction instead of
   by a per-item nudge. */
.page-actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.action-divider {
  width: 1px;
  height: 20px;
  margin: 0 2px;
  background: var(--dash-line);
  flex-shrink: 0;
}
.refresh-btn {
  height: 36px;
  width: 36px;
  min-height: 36px;
  border-radius: var(--dash-r-md);
  color: var(--dash-ink-4) !important;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.refresh-btn:hover {
  background: var(--dash-n-100) !important;
  color: var(--dash-ink) !important;
}
/* Flat, not floating. The previous button lifted 1px and cast a 22px glow on
   hover, which reads as consumer software beside the rest of the dashboard;
   depth here is one hairline-dark plate plus the system's smallest shadow. */
.primary-action-btn {
  height: 36px;
  min-height: 36px;
  padding: 0 14px;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  letter-spacing: -0.005em;
  border-radius: var(--dash-r-md);
  background: var(--dash-brand) !important;
  color: #ffffff !important;
  box-shadow: var(--dash-shadow-xs);
  transition: background var(--dash-fast) var(--dash-ease);
}
.primary-action-btn:hover {
  background: var(--dash-brand-hover) !important;
}

/* Segmented control: a recessed track carrying a raised white plate on the
   active segment, the same shape the Contributions view switcher uses. It
   replaced a solid navy pill, which made "which list am I looking at" the
   loudest element on the page. */
.view-toggle {
  padding: 3px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-n-100);
  box-shadow: none;
}
.view-toggle :deep(.q-btn) {
  height: 28px;
  min-height: 28px;
  padding: 0 11px;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  border: 1px solid transparent;
  border-radius: var(--dash-r-sm);
  background: transparent !important;
  color: var(--dash-ink-3) !important;
  box-shadow: none;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.view-toggle :deep(.q-btn .q-icon) {
  font-size: var(--wg-t-base);
  margin-right: 5px;
  color: var(--dash-ink-4);
}
.view-toggle :deep(.q-btn:hover:not(.q-btn--active)) {
  background: rgba(255, 255, 255, 0.6) !important;
  color: var(--dash-ink-2) !important;
}
.view-toggle :deep(.q-btn--active) {
  background: var(--dash-surface) !important;
  border-color: var(--dash-line);
  color: var(--dash-ink) !important;
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}
.view-toggle :deep(.q-btn--active .q-icon) {
  color: var(--dash-accent);
}

/* ===== Work surface =====
   One panel on the system's panel chrome: hairline edge, 12px radius, and the
   near-invisible shadow that keeps it flat against the canvas. */
.queue-content {
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  box-shadow: var(--dash-shadow-xs);
  overflow: clip;
}

/* ===== Tab bar =====
   Underline tabs riding the panel's top edge — an unambiguous "these are tabs"
   affordance, with the active queue's breakdown sharing the same band. */
/* Both halves stretch to the band's height: the tabs then anchor themselves to
   its bottom edge so the active indicator lands on the border, while the search
   and the stat chips centre inside the same height. Bottom-aligning the whole
   row instead left the chips sitting ~3px below the tab labels they read
   alongside. */
.tab-bar-row {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 16px;
  padding: 0 12px;
  border-bottom: 1px solid var(--dash-line);
  background: var(--dash-surface);
  flex-wrap: wrap;
}
.tab-bar {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.tab-bar::-webkit-scrollbar {
  display: none;
}
.queue-tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  /* -1px lets the indicator sit over the row's 1px border, so the active tab
     reads as connected to the panel below it. */
  margin-bottom: -1px;
  padding: 12px 12px 13px;
  background: transparent;
  border: none;
  border-radius: var(--dash-r-sm) var(--dash-r-sm) 0 0;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dash-fast) var(--dash-ease);
}
.queue-tab:hover {
  background: var(--dash-n-50);
}
/* Soft halo rather than a hard outline, which would fight the hairline borders
   it sits between. */
.queue-tab:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-surface),
    0 0 0 4px var(--dash-accent-ring);
}
/* Rounded indicator that grows out from the centre on selection, rather than a
   hard border switching on. */
.queue-tab::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--dash-accent);
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 0.22s var(--dash-ease);
}
.queue-tab.active::after {
  transform: scaleX(1);
}
/* No tile behind the icon — selection is carried by colour alone. */
.queue-tab-icon {
  color: var(--dash-ink-4);
  flex-shrink: 0;
  transition: color var(--dash-fast) var(--dash-ease);
}
.queue-tab:hover .queue-tab-icon {
  color: var(--dash-ink-2);
}
.queue-tab.active .queue-tab-icon {
  color: var(--dash-accent);
}
.queue-tab-label {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink-3);
  line-height: 1.3;
  transition: color var(--dash-fast) var(--dash-ease);
}
.queue-tab:hover .queue-tab-label {
  color: var(--dash-ink-2);
}
.queue-tab.active .queue-tab-label {
  color: var(--dash-ink);
  font-weight: 600;
}
/* Bordered rather than flat-filled, so the count holds its edge against both
   the white strip and the hover plate. */
.queue-tab-count {
  min-width: 19px;
  padding: 0 5px;
  border-radius: var(--dash-r-xs);
  background: var(--dash-warn-bg);
  border: 1px solid var(--dash-warn-line);
  color: var(--dash-warn);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  line-height: 16px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.tab-bar-aside {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  min-width: 0;
}
.tab-bar-stats {
  flex-shrink: 0;
}

.panel-surface {
  background: var(--dash-surface);
}
.tab-panels {
  background: transparent;
}
/* Quasar's panel element carries `.q-panel.scroll` — an `overflow: auto`
   scrollport. Even when its content fits and it never scrolls, that makes it
   the nearest scroll container for every `position: sticky` descendant, so
   `.dash-sticky-table__head` pinned against the panel's own top (panel.top +
   header height) instead of the viewport: 24px low on the page, overlapping
   the first row, and scrolling away with the page. Turning the panel into a
   plain box hands the sticky context back to the page so the strip pins under
   the header and sits flush over its body. */
.tab-panels :deep(.q-panel) {
  overflow: visible !important;
}
.tab-panel-content {
  padding: 0;
}

/* ===== Responsive ===== */
/* Laptop */
@media (max-width: 1279px) {
  .queue-tab {
    gap: 7px;
    padding: 11px 10px 12px;
  }
}

/* Tablet */
@media (max-width: 1024px) {
  .page-head {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }
  .page-actions {
    width: 100%;
    justify-content: flex-end;
  }
  .action-divider {
    display: none;
  }
  .tab-bar-row {
    align-items: stretch;
    flex-direction: column;
    gap: 0;
    padding: 0 12px;
  }
  .queue-tab {
    flex: 1 0 auto;
    justify-content: center;
  }
  .tab-bar-aside {
    padding: 0 0 10px;
  }
}

@media (max-width: 599px) {
  .page-meta {
    font-size: var(--wg-t-xs);
  }
  .queue-tab {
    padding: 11px 9px 12px;
  }
  /* Keep the icon and the pending count; the label is the first thing to go. */
  .queue-tab-label {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .queue-tab,
  .queue-tab::after,
  .primary-action-btn {
    transition: none;
  }
  .live-dot {
    animation: none;
  }
}
</style>
