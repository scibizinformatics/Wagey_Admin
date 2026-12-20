<template>
  <PageShell>
    <CashAdvanceStepShell
      :pgi-id="pgiId"
      :step="1"
      :stage="stage"
      :status="badgeStatus"
      :group-name="groupName"
      :subtitle="subtitle"
      :stepper-key="stepperKey"
    >
      <!-- The run's own actions, beside its status rather than in the table
           toolbar: they undo a payroll transition (review, payslip release) and
           apply to the whole group, whereas everything in the row menus decides
           one employee's requests. Quiet 3-dot, the same trigger the rows use. -->
      <template #header-actions>
        <q-btn
          flat
          dense
          icon="more_horiz"
          size="12px"
          class="run-menu-btn"
          :class="{ 'run-menu-btn--busy': submitting }"
          :disable="submitting"
          aria-label="Run actions"
        >
          <RowMenu :actions="runActions" @select="onRunAction" />
        </q-btn>
      </template>

      <DisbursementStatRow :tiles="statTiles" :loading="loading" />

      <DisbursementTableCard
        :columns="columns"
        v-model:search="searchTerm"
        :suggestions="searchSuggestions"
        v-model:page="page"
        v-model:page-size="pageSize"
        title="Advance requests"
        :total="filteredEmployees.length"
        :page-size-options="pageSizeOptions"
        :loading="loading"
        searchable
        search-placeholder="Search employee"
        unit-label="employee"
        unit-label-plural="employees"
      >
        <template #actions>
          <span class="action-note dash-num">
            {{ summary.pending }} pending · {{ summary.approved }} approved
          </span>
        </template>

        <TableSkeleton
          v-if="loading"
          :columns="columns"
          :rows="pageSize"
          :min-width="TABLE_MIN_WIDTH"
          aria-label="Loading cash advance requests"
          wrap-class="dash-page-body"
        />

        <div v-else-if="!paginatedEmployees.length" class="dash-empty dash-page-body">
          <span class="dash-featured-icon">
            <q-icon :name="searchTerm ? 'filter_alt_off' : 'o_request_quote'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ searchTerm ? 'No employees match this search' : 'No cash advances' }}
          </p>
          <p class="dash-empty__sub">
            {{
              searchTerm
                ? 'Try a different name.'
                : 'Advances appear here once an employee in this payout group requests one.'
            }}
          </p>
        </div>

        <q-table
          v-else
          :rows="paginatedEmployees"
          :columns="columns"
          :pagination="{ rowsPerPage: 0 }"
          row-key="epiId"
          flat
          hide-pagination
          hide-header
        >
          <template #body="props">
            <q-tr :props="props">
              <q-td key="employee" :props="props">
                <div class="identity">
                  <q-avatar
                    v-if="avatarOf(props.row.name).pictureUrl"
                    size="30px"
                    class="identity-avatar"
                  >
                    <img :src="avatarOf(props.row.name).pictureUrl" :alt="props.row.name" />
                  </q-avatar>
                  <q-avatar
                    v-else
                    size="30px"
                    class="identity-avatar"
                    :style="{ background: avatarOf(props.row.name).color }"
                  >
                    <span class="identity-initials">{{
                      avatarOf(props.row.name).initials || '?'
                    }}</span>
                  </q-avatar>
                  <span class="identity-name">{{ props.row.name }}</span>
                </div>
              </q-td>

              <q-td key="requests" :props="props" class="col-num">
                <span class="ca-count">{{ props.row.requestedCount }}</span>
              </q-td>
              <q-td key="pending" :props="props" class="col-num">
                <span :class="props.row.pendingCount ? 'ca-pending' : 'ca-none'">
                  {{ props.row.pendingCount }}
                </span>
              </q-td>
              <q-td key="approved" :props="props" class="col-num">
                <span :class="props.row.approvedCount ? 'ca-approved' : 'ca-none'">
                  {{ props.row.approvedCount }}
                </span>
              </q-td>
              <q-td key="rejected" :props="props" class="col-num">
                <span :class="props.row.rejectedCount ? 'ca-rejected' : 'ca-none'">
                  {{ props.row.rejectedCount }}
                </span>
              </q-td>

              <q-td key="requested_amount" :props="props" class="col-num">
                <span class="dash-num">{{ formatCurrency(props.row.requestedAmount) }}</span>
              </q-td>
              <q-td key="approved_amount" :props="props" class="col-num">
                <span class="dash-num ca-approved">
                  {{ formatCurrency(props.row.approvedAmount) }}
                </span>
              </q-td>

              <!-- The row's actions: a reader can decide an employee's pending
                   requests from here without opening anything. -->
              <q-td key="actions" :props="props" class="cell-actions">
                <q-btn
                  flat
                  round
                  dense
                  icon="more_horiz"
                  size="11px"
                  class="row-btn"
                  :disable="submitting"
                  :aria-label="`Actions for ${props.row.name}`"
                  @click.stop
                  @keydown.stop
                >
                  <RowMenu
                    :actions="rowActions(props.row)"
                    @select="onRowAction($event, props.row)"
                  />
                </q-btn>
              </q-td>
            </q-tr>
          </template>
        </q-table>
      </DisbursementTableCard>

      <ConfirmDialog
        v-model="showConfirm"
        :confirm="confirm"
        :loading="submitting"
        @confirm="onConfirm"
      />
    </CashAdvanceStepShell>
  </PageShell>
</template>

<script setup>
/**
 * Step 1 of the cash-advance flow: decide the requests.
 *
 * The page reads `review-employees`, which answers the run's totals and one row
 * per employee. The row is a summary — counts, amounts and a 3-dot menu — rather
 * than an expandable list. The payload's individual requests are what the
 * decision endpoint takes ids from, so they build the "all pending" action
 * instead of rendering a per-request panel.
 *
 * A bulk decision is one PATCH per pending request, so a partial failure is a
 * real outcome: `allSettled` counts what landed and the toast says so. Every
 * write refetches before the toast, because a write that reported failure may
 * still have landed.
 */
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import PageShell from 'src/components/layout/PageShell.vue'
import TableSkeleton from 'src/components/common/TableSkeleton.vue'
import ConfirmDialog from 'src/components/common/ConfirmDialog.vue'
import RowMenu from 'src/components/common/RowMenu.vue'
import CashAdvanceStepShell from 'src/components/pages/CashAdvance/CashAdvanceStepShell.vue'
import DisbursementStatRow from 'src/components/pages/Payroll/DisbursementStatRow.vue'
import DisbursementTableCard from 'src/components/pages/Payroll/DisbursementTableCard.vue'
import { resolveFluidColumns } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import { buildCashAdvanceBulkDecisionConfirm } from 'src/components/pages/CashAdvance/cashAdvanceConfirm'
import {
  buildResetReleaseConfirm,
  buildResetReviewConfirm,
} from 'src/components/pages/Payroll/reviewConfirm'
import { useCashAdvanceApi } from 'src/composables/disbursement/useCashAdvanceApi'
import { useDisbursementApi } from 'src/composables/disbursement/useDisbursementApi'
import { usePayoutGroupIdentity } from 'src/composables/disbursement/usePayoutGroupIdentity'
import { useEmployees } from 'src/composables/page/useEmployees'
import { invalidateEmployeeBalances } from 'src/composables/page/useEmployeeBalances'
import { useDisbursementViewState } from 'src/composables/page/useDisbursementViewState'
import { useLoadedToast } from 'src/composables/useLoadedToast'
import { useToast } from 'src/composables/useToast'
import {
  isCashAdvanceRequestPending,
  summariseCashAdvanceReview,
} from 'src/composables/utils/cashAdvance'
import { extractErrorMessage } from 'src/composables/utils/http'
import { avatarFor, buildEmployeeNameIndex } from 'src/composables/utils/employee'
import { formatCurrency } from 'src/composables/utils/format'
import { longLabel } from 'src/composables/utils/calendarDate'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { furtherCashAdvanceStage, normalizeStatusKey } from 'src/constants/cashAdvanceStatus'

const route = useRoute()
const toast = useToast()
const { notifyLoaded } = useLoadedToast()
const pgiId = route.params.id
const { identity, resolveQuietly } = usePayoutGroupIdentity()
const { fetchCashAdvanceReviewEmployees, actOnCashAdvanceRequest } = useCashAdvanceApi()
const { invalidateCache, resetReview, resetRelease } = useDisbursementApi()
const { employees, fetchEmployees } = useEmployees()

const employeeIndex = computed(() => buildEmployeeNameIndex(employees.value))
const avatarOf = (name) => avatarFor(employeeIndex.value, name)

const loading = ref(true)
const submitting = ref(false)
const payload = ref(null)
const stepperKey = ref(0)
const searchTerm = ref('')
const page = ref(1)
const pageSize = ref(10)
const pageSizeOptions = [10, 20, 50]
// Remembers the table state and scroll position while the reader is on another
// page, and hands them back on return. Run-scoped, so opening a different run
// never inherits this one's page. See useDisbursementViewState.
const { restoreScroll } = useDisbursementViewState(`cash-advance-review:${pgiId}`, {
  page,
  pageSize,
  searchTerm,
})
const guard = createRequestToken()

const summary = computed(() => summariseCashAdvanceReview(payload.value))

const searchSuggestions = computed(() =>
  (summary.value.employees || [])
    .map((row) => ({ label: row.name || '', sub: 'Employee', icon: 'o_person' }))
    .filter((item) => item.label),
)

const filteredEmployees = computed(() => {
  const term = searchTerm.value.trim().toLowerCase()
  if (!term) return summary.value.employees
  return summary.value.employees.filter((employee) => employee.name.toLowerCase().includes(term))
})

const paginatedEmployees = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filteredEmployees.value.slice(start, start + pageSize.value)
})

// A remembered page can outrun a list that shrank while the tab was elsewhere —
// a request decided, an employee removed — without any control being touched.
// Land on the last real page rather than on an empty one.
watch(
  () => filteredEmployees.value.length,
  (n) => {
    const last = Math.max(1, Math.ceil(n / pageSize.value))
    if (page.value > last) page.value = last
  },
)

const columns = [
  {
    name: 'employee',
    label: 'Employee',
    field: 'name',
    align: 'left',
    // Sized to the widest name on the full employee list (not just the visible
    // page) so sorting and paging cannot reflow the column.
    minWidth: employeeColumnFloor(
      summary.value.employees.map((row) => row.name || ''),
      { base: 230, avatar: 30, gap: 10, pad: 24 },
    ),
  },
  {
    name: 'requests',
    label: 'Requests',
    field: 'requestedCount',
    align: 'right',
    minWidth: 92,
  },
  {
    name: 'pending',
    label: 'Pending',
    field: 'pendingCount',
    align: 'right',
    minWidth: 86,
  },
  {
    name: 'approved',
    label: 'Approved',
    field: 'approvedCount',
    align: 'right',
    minWidth: 94,
  },
  {
    name: 'rejected',
    label: 'Rejected',
    field: 'rejectedCount',
    align: 'right',
    minWidth: 90,
  },
  {
    name: 'requested_amount',
    label: 'Requested',
    field: 'requestedAmount',
    align: 'right',
    minWidth: 124,
  },
  {
    name: 'approved_amount',
    label: 'Approved amount',
    field: 'approvedAmount',
    align: 'right',
    minWidth: 140,
  },
  { name: 'actions', label: '', field: 'actions', align: 'right', minWidth: 52 },
]

const TABLE_MIN_WIDTH = computed(() => resolveFluidColumns(columns))

const statTiles = computed(() => [
  {
    key: 'requests',
    label: 'Requests',
    value: summary.value.totalRequests,
    mark: 'var(--dash-cat-1)',
  },
  {
    key: 'pending',
    label: 'Pending',
    value: summary.value.pending,
    mark: 'var(--dash-warn-mark)',
  },
  {
    key: 'approved',
    label: 'Approved',
    value: summary.value.approved,
    mark: 'var(--dash-good-mark)',
  },
  {
    key: 'rejected',
    label: 'Rejected',
    value: summary.value.rejected,
    mark: 'var(--dash-critical-mark)',
  },
  {
    key: 'total',
    label: 'Current total',
    value: formatCurrency(summary.value.currentTotal),
    mark: 'var(--dash-cat-5)',
  },
  {
    key: 'payout',
    label: 'Payout date',
    value: longLabel(summary.value.payoutDate) || '—',
    mark: 'var(--dash-neutral-mark)',
    numeric: false,
  },
])

const groupStatus = computed(() =>
  normalizeStatusKey(identity.value?.status || route.query.pgi_status),
)
const caStatus = computed(() =>
  normalizeStatusKey(identity.value?.cashAdvanceStatus || route.query.ca_status),
)
// The badge names the run's status. A real cash-advance status is more useful
// here than the payroll one once the advances have moved on; `na` (no advances)
// falls back to the payroll status rather than rendering a chip reading "Na".
const badgeStatus = computed(() =>
  caStatus.value && caStatus.value !== 'na' ? caStatus.value : groupStatus.value,
)
const groupName = computed(() => identity.value?.name || route.query.group || '')
const cutoffName = computed(() => identity.value?.cutoff || route.query.cutoff || '')

/**
 * The stage the flow is actually on. Pending requests hold it at Review; once
 * none are pending, the PGI's cash-advance status is the further-along signal —
 * it knows when funding or disbursement has already happened, which this page's
 * payload cannot see.
 */
const stage = computed(() => {
  if (!summary.value.loaded) return 'review'
  // Pending requests hold the flow at Review regardless of any status hint.
  if (summary.value.totalRequests > 0 && summary.value.pending > 0) return 'review'
  // Once review is done, the PGI's cash-advance status is the further-along
  // signal: it knows when funding (or disbursement) has already happened, which
  // this page's own payload cannot see.
  return furtherCashAdvanceStage('funding', caStatus.value || groupStatus.value)
})

const subtitle = computed(() => {
  const purpose = 'Decide the advance requests against this payout group.'
  return cutoffName.value ? `${cutoffName.value} · ${purpose}` : purpose
})

const showConfirm = ref(false)
const confirm = ref(null)
const pendingAction = ref(null)

const isPending = (request) => isCashAdvanceRequestPending(request)

/** The pending requests whose ids the decision endpoint can act on. */
function pendingRequestsOf(employee) {
  return employee.requests.filter((request) => request.id != null && isPending(request))
}

/**
 * The employee row's 3-dot menu.
 *
 * The actions are per request, not per employee, so "all pending" is the only
 * honest bulk verb here. When the payload reports pending requests but did not
 * send their ids, the items stay visible and disabled with the reason — the same
 * rule `RowMenu` uses for any action that exists but is not available yet.
 */
function rowActions(employee) {
  const actions = []

  const pending = pendingRequestsOf(employee)
  if (pending.length) {
    const caption = `${pending.length} request${pending.length === 1 ? '' : 's'} · ${formatCurrency(
      pending.reduce((sum, request) => sum + request.amount, 0),
    )}`
    actions.push(
      {
        key: 'approveAll',
        label: 'Approve all pending',
        icon: 'o_check_circle',
        tone: 'good',
        caption,
      },
      {
        key: 'rejectAll',
        label: 'Reject all pending',
        icon: 'o_cancel',
        tone: 'danger',
        caption,
      },
    )
  } else if (employee.pendingCount > 0) {
    actions.push(
      {
        key: 'approveAll',
        label: 'Approve all pending',
        icon: 'o_check_circle',
        tone: 'good',
        disabled: true,
        caption: 'Request details unavailable',
      },
      {
        key: 'rejectAll',
        label: 'Reject all pending',
        icon: 'o_cancel',
        tone: 'danger',
        disabled: true,
        caption: 'Request details unavailable',
      },
    )
  } else {
    // Nothing to decide. The trigger still exists so the column is consistent
    // row to row; the menu says why instead of opening empty.
    actions.push({
      key: 'none',
      label: 'No pending requests',
      icon: 'o_check_circle',
      disabled: true,
      caption: 'Nothing to approve or reject',
    })
  }

  return actions
}

function onRowAction(key, employee) {
  if (key === 'approveAll') {
    requestBulkDecision(employee, 'approved')
    return
  }
  if (key === 'rejectAll') {
    requestBulkDecision(employee, 'rejected')
  }
}

function requestBulkDecision(employee, status) {
  if (submitting.value || showConfirm.value) return
  const requests = pendingRequestsOf(employee)
  if (!requests.length) return
  pendingAction.value = { type: 'bulk', employee, requests, status }
  confirm.value = buildCashAdvanceBulkDecisionConfirm({
    employee: employee.name,
    requests,
    decision: status,
    groupName: groupName.value,
  })
  showConfirm.value = true
}

/**
 * The run's 3-dot menu, in the page header.
 *
 * Both items undo a payroll transition the run has already made, which is why
 * they are here and not on a row: `reset-review` and `reset-release` act on the
 * PGI and its employee payroll items, never on one employee's advance requests.
 * They stay listed whatever the current stage — the endpoints are idempotent, and
 * each is the one action that fits a run stuck one step too far along — and a
 * refusal (a dispute, a claim, on-chain funding) is reported in the backend's own
 * words when it happens.
 */
const runActions = [
  {
    key: 'resetReview',
    label: 'Undo review',
    icon: 'o_undo',
    tone: 'warn',
    caption: 'Send reviewed employees back to needs attention',
  },
  {
    key: 'resetRelease',
    label: 'Undo payslip release',
    icon: 'o_settings_backup_restore',
    tone: 'danger',
    caption: 'Return released payslips to in progress',
    separatorBefore: true,
  },
]

function onRunAction(key) {
  if (submitting.value || showConfirm.value) return
  if (key !== 'resetReview' && key !== 'resetRelease') return
  pendingAction.value = { type: key }
  confirm.value =
    key === 'resetReview'
      ? buildResetReviewConfirm({ groupName: groupName.value })
      : buildResetReleaseConfirm({ groupName: groupName.value })
  showConfirm.value = true
}

async function refresh() {
  const token = guard.next()
  loading.value = true
  try {
    const res = await fetchCashAdvanceReviewEmployees(pgiId)
    if (!guard.isCurrent(token)) return false
    payload.value = res.data
    return true
  } catch (err) {
    console.error('[CashAdvanceReviewPage] fetch failed:', err)
    return false
  } finally {
    if (guard.isCurrent(token)) loading.value = false
  }
}

function onConfirm() {
  const action = pendingAction.value
  if (!action || submitting.value) return
  if (action.type === 'bulk') commitBulk(action)
  else commitReset(action)
}

/**
 * Undo one of the two payroll transitions, then refetch.
 *
 * The run's own status changes underneath this page, so the fetch and the
 * stepper's key both follow the write — the stage, badge and "moved on" notice
 * are all derived from what comes back. `epis_reset` is what the toast quotes
 * when the backend sends it: a partial reset reports the number that actually
 * moved rather than the size of the group.
 */
async function commitReset(action) {
  const undoReview = action.type === 'resetReview'
  submitting.value = true
  try {
    const response = undoReview ? await resetReview(pgiId) : await resetRelease(pgiId)
    const body = response?.data ?? response ?? {}
    const reset = Number(body.epis_reset)

    showConfirm.value = false
    stepperKey.value++
    await refresh()
    invalidateCache()
    invalidateEmployeeBalances()

    if (Number.isFinite(reset) && reset > 0) {
      const verb = undoReview ? 'Review reopened' : 'Release undone'
      toast.success(`${verb} for ${reset} employee${reset === 1 ? '' : 's'}.`)
      return
    }
    toast.success(body.message || (undoReview ? 'Review reopened.' : 'Payslip release undone.'))
  } catch (error) {
    // Refusing is a real answer here — the endpoint will not pull a payslip back
    // from an employee who has already acted — so the backend's sentence, which
    // names the thing in the way, leads the toast.
    console.error('[CashAdvanceReviewPage] reset ✖ error', error)
    toast.error(
      extractErrorMessage(
        error,
        undoReview ? 'Could not undo the review.' : 'Could not undo the payslip release.',
      ),
    )
  } finally {
    submitting.value = false
  }
}

async function commitBulk(action) {
  submitting.value = true
  try {
    // Bulk decisions are one request per row, so a failure belongs to a single
    // item rather than to the batch. `allSettled` is the only way to count them,
    // and a partial success still has to refetch: the ones that landed are real.
    const results = await Promise.allSettled(
      action.requests.map((request) => actOnCashAdvanceRequest(request.id, action.status)),
    )
    const updated = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - updated

    showConfirm.value = false
    stepperKey.value++
    await refresh()
    invalidateCache()
    invalidateEmployeeBalances()

    const verb = action.status === 'approved' ? 'approved' : 'rejected'
    if (!failed) {
      toast.success(`${updated} cash advance${updated === 1 ? '' : 's'} ${verb}.`)
      return
    }

    const firstError = results.find((result) => result.status === 'rejected')?.reason
    const detail = extractErrorMessage(firstError, 'The rest could not be updated.')
    if (updated > 0) {
      toast.warning(`${updated} of ${results.length} requests updated. ${detail}`)
    } else {
      toast.error(`No requests were updated. ${detail}`)
    }
  } finally {
    submitting.value = false
  }
}

// Cancelling must clear the snapshot as surely as confirming does: a stale
// `pendingAction` left behind is a write the next dialog's Confirm could fire.
watch(showConfirm, (open) => {
  if (open) return
  confirm.value = null
  pendingAction.value = null
})

// Narrowing the list while on a later page would strand the reader.
watch([searchTerm, pageSize], () => {
  page.value = 1
})

onMounted(async () => {
  // A deep link arrives with no name, cutoff or status, and a refresh can arrive
  // with a stale one, so the run is resolved by its id either way.
  resolveQuietly(pgiId)
  fetchEmployees().catch(() => null)
  if (await refresh()) {
    notifyLoaded('Cash advance requests', summary.value.totalRequests, { noun: 'request' })
  }
  // `refresh` clears `loading` in its own finally, so the rows are on screen by
  // the time this runs.
  restoreScroll()
})
</script>

<style scoped>
/* ============================================================================
   Cash advance Review step — local styles only. Frame, figures strip and table
   chrome are shared with the payroll steps.
   ========================================================================== */
.action-note {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

/* ── Identity ── */
.identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.identity-avatar {
  flex-shrink: 0;
  border: 1px solid var(--dash-line);
}
.identity-avatar :deep(img) {
  object-fit: cover;
}
.identity-initials {
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: #fff;
}
.identity-name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}

/* ── Figures ── */
.col-num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.ca-count {
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
}
.ca-pending {
  font-weight: 600;
  color: var(--dash-warn);
}
.ca-approved {
  font-weight: 600;
  color: var(--dash-ink);
}
.ca-rejected {
  font-weight: 600;
  color: var(--dash-critical);
}
.ca-none {
  color: var(--dash-ink-4);
}

/* The row's 3-dot. Quiet at rest, the same treatment every other row menu in
   the app gives its trigger. */
.cell-actions {
  width: 1%;
  white-space: nowrap;
}

.row-btn {
  color: var(--dash-ink-4);
}
.row-btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

/* The run's own menu sits beside the status chip, so it wears the same bordered
   weight as the controls around it instead of reading as a fourth table button. */
.run-menu-btn {
  height: 28px;
  min-height: 28px;
  padding: 0 6px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  color: var(--dash-ink-3);
  background: var(--dash-surface);
}
.run-menu-btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-50);
}
.run-menu-btn--busy {
  opacity: 0.55;
}

@media (max-width: 1024px) {
  .action-note {
    display: none;
  }
}
</style>
