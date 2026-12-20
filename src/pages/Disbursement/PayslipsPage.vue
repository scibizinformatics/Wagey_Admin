<template>
  <PageShell>
    <DisbursementStepShell
      :group-id="groupId"
      :step="2"
      :group-name="groupName"
      :subtitle="subtitle"
      :status="pgiStatus"
      :stepper-key="stepperKey"
    >
      <DisbursementStatRow :tiles="statTiles" :loading="loading" />

      <DisbursementTableCard
        :columns="columns"
        v-model:search="searchTerm"
        :suggestions="searchSuggestions"
        v-model:page="page"
        v-model:page-size="pageSize"
        :sort-by="sortBy"
        :descending="descending"
        title="Employee payslips"
        :total="filteredData.length"
        :page-size-options="pageSizeOptions"
        :loading="loading"
        searchable
        search-placeholder="Search employee"
        unit-label="payslip"
        unit-label-plural="payslips"
        @update:sort="onSort"
      >
        <!-- Beside search, so it is reachable without scrolling past the table. -->
        <template #actions>
          <span class="action-note dash-num">
            {{ acknowledgedCount }}/{{ payslipsSent }} acknowledged
          </span>

          <!-- Funding is money leaving the company against payslips the people
               being paid have not yet agreed to. The step stays shut until they
               have, and says what it is waiting for rather than showing a
               button that would be wrong to press.

               And once the run has reached funding the shell's "moved on" notice
               offers the same link one screen higher up — so this button is
               dropped, rather than leaving the reader two buttons to the same
               next step. The boundary is deliberately `reached`, not `past`: the
               notice appears the moment the run *arrives* here, and testing for
               one step further meant both rendered together in exactly the case
               the notice exists for. -->
          <q-btn
            v-if="allAcknowledged && !fundingReached"
            unelevated
            no-caps
            dense
            icon-right="o_arrow_forward"
            label="Continue to funding"
            class="btn-primary"
            @click="goToFunding"
          />
          <span v-else-if="!allAcknowledged && !fundingReached" class="action-wait">
            <q-icon name="o_schedule" size="15px" />
            Funding opens once everyone has acknowledged
          </span>
        </template>

        <!-- Filter tabs live inside the list card, under its toolbar, because
             they scope the list — they used to sit above the progress stepper,
             which put a list control above the page's own navigation. -->
        <template #tabs>
          <div class="tabs">
            <button
              v-for="tab in tabs"
              :key="tab.value"
              type="button"
              class="tab"
              :class="{ 'tab--active': activeTab === tab.value }"
              :aria-pressed="activeTab === tab.value"
              @click="setTab(tab.value)"
            >
              <q-icon :name="tab.icon" size="15px" />
              <span class="tab__label">{{ tab.label }}</span>
              <span v-if="tab.count" class="tab__count dash-num">{{ tab.count }}</span>
            </button>
          </div>
        </template>

        <!-- First paint, when there is nothing to keep on screen. Built from the
             same `columns` the table renders, so the placeholder shares its
             column edges, labels and alignment. -->
        <TableSkeleton
          v-if="loading"
          :columns="columns"
          :rows="pageSize"
          :min-width="TABLE_MIN_WIDTH"
          aria-label="Loading payslips"
          wrap-class="dash-page-body"
        />

        <!-- Empty. `hide-no-data` was on the table alongside this markup, and it
             suppresses Quasar's no-data branch outright — so the state was never
             drawn and an empty result showed a bare header strip. Rendered here
             instead, and without the loading guard it no longer needs: this branch
             is only reached once the fetch has answered. A tab with nothing in it
             is a normal state here, so it gets the panel empty state too. -->
        <div v-else-if="!paginatedData.length" class="dash-empty dash-page-body">
          <span class="dash-featured-icon">
            <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_receipt_long'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ isFiltered ? 'No payslips match this view' : 'No payslips yet' }}
          </p>
          <p class="dash-empty__sub">
            {{
              isFiltered
                ? 'Try another tab, or clear the search.'
                : 'Payslips appear here once they are released in the review step.'
            }}
          </p>
          <q-btn
            v-if="isFiltered"
            outline
            no-caps
            dense
            size="12px"
            icon="filter_alt_off"
            label="Show all"
            class="btn-outline"
            @click="clearFilters"
          />
        </div>

        <q-table
          v-else
          :rows="paginatedData"
          :columns="columns"
          :pagination="{ rowsPerPage: 0 }"
          row-key="id"
          flat
          hide-pagination
          hide-header
        >
          <template #body-cell-employee="props">
            <q-td :props="props">
              <div class="identity">
                <!-- A face when the name resolves to exactly one roster employee
                     who has one, otherwise the person's initials on their
                     identity colour. -->
                <q-avatar
                  v-if="avatarOf(props.row.employee).pictureUrl"
                  size="30px"
                  class="identity-avatar"
                >
                  <img
                    :src="avatarOf(props.row.employee).pictureUrl"
                    :alt="props.row.employee || 'Employee'"
                  />
                </q-avatar>
                <q-avatar
                  v-else
                  size="30px"
                  class="identity-avatar"
                  :style="{ background: avatarOf(props.row.employee).color }"
                >
                  <span class="identity-initials">{{ avatarOf(props.row.employee).initials }}</span>
                </q-avatar>
                <span class="identity-name">{{ props.row.employee }}</span>
              </div>
            </q-td>
          </template>

          <template #body-cell-payslip_status="props">
            <q-td :props="props">
              <StatusPill :status="props.row.payslip_status" />
            </q-td>
          </template>

          <!-- The reason and the photograph, which the payslip row does not
               carry: they come from the per-payslip issues endpoint, fetched for
               the rows on screen. See `fetchVisibleIssues`. -->
          <template #body-cell-dispute="props">
            <q-td :props="props">
              <PayslipDisputeCell
                :issues="issuesFor(props.row)"
                :loading="isLoadingIssues(props.row)"
                :status="props.row.dispute_status"
                :employee="props.row.employee"
                @view-attachment="viewAttachment"
              />
            </q-td>
          </template>

          <template #body-cell-actions="props">
            <q-td :props="props" class="text-right">
              <!-- Only a disputed payslip can be acted on here. Other rows show
                   nothing rather than a disabled control, and the two decisions
                   live behind one kebab rather than two outline buttons — a run
                   with twenty disputes used to end in a wall of them. -->
              <q-btn
                v-if="isDisputed(props.row)"
                flat
                round
                dense
                icon="more_horiz"
                size="12px"
                class="row-btn"
                :disable="processing"
                aria-label="Row actions"
                @click.stop
              >
                <PayslipRowMenu @resolve="resolve(props.row)" @reject="reject(props.row)" />
              </q-btn>
            </q-td>
          </template>
        </q-table>
      </DisbursementTableCard>

      <!-- The employee's own attachment, at full size. The attendance selfie
           viewer, reused: same shape of thing, one image opened from a table
           thumbnail. -->
      <AttendanceSelfieViewer
        v-model="showAttachmentViewer"
        :image-url="attachment.url"
        :title="attachment.title"
        :subtitle="attachment.subtitle"
        :image-alt="attachment.alt"
      />

      <!-- The gate in front of a decision the employee cannot ask about again.
           Two dialogs rather than one because rejecting needs a reason written
           in it and resolving does not; the shared chrome they share is what
           makes them read as one pair. Wording for the resolve side comes from
           `issueDecisionConfirm.js`. -->
      <ConfirmDialog
        v-model="showResolveConfirm"
        :confirm="resolveConfirm"
        :loading="processing"
        @confirm="commitResolve"
      />
      <PayslipRejectDialog
        v-model="showRejectDialog"
        :employee="pendingDecision?.employee || ''"
        :loading="processing"
        @confirm="commitReject"
      />
    </DisbursementStepShell>
  </PageShell>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StatusPill from 'src/components/common/StatusPill.vue'
import TableSkeleton from 'src/components/common/TableSkeleton.vue'
import PageShell from 'src/components/layout/PageShell.vue'
import DisbursementStepShell from 'src/components/pages/Payroll/DisbursementStepShell.vue'
import DisbursementStatRow from 'src/components/pages/Payroll/DisbursementStatRow.vue'
import DisbursementTableCard from 'src/components/pages/Payroll/DisbursementTableCard.vue'
import { resolveFluidColumns } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import PayslipRowMenu from 'src/components/pages/Payroll/PayslipRowMenu.vue'
import PayslipDisputeCell from 'src/components/pages/Payroll/PayslipDisputeCell.vue'
import PayslipRejectDialog from 'src/components/pages/Payroll/PayslipRejectDialog.vue'
import AttendanceSelfieViewer from 'src/components/pages/Attendance/AttendanceSelfieViewer.vue'
import ConfirmDialog from 'src/components/common/ConfirmDialog.vue'
import { buildResolveConfirm } from 'src/components/pages/Payroll/issueDecisionConfirm'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { currentStepIndexForPgiStatus } from 'src/constants/pgiStatus'
import { useDisbursementApi } from 'src/composables/disbursement/useDisbursementApi'
import { usePayoutGroupIdentity } from 'src/composables/disbursement/usePayoutGroupIdentity'
import { avatarFor, buildEmployeeNameIndex } from 'src/composables/utils/employee'
import { useEmployees } from 'src/composables/page/useEmployees'
import { useLoadedToast } from 'src/composables/useLoadedToast'
import { useToast } from 'src/composables/useToast'
import { extractErrorMessage } from 'src/composables/utils/http'
import { useDisbursementViewState } from 'src/composables/page/useDisbursementViewState'
import { sortRowsByColumn } from 'src/composables/utils/tableSort'

const route = useRoute()
const router = useRouter()

const toast = useToast()
const groupId = route.params.id
const { identity, resolveQuietly } = usePayoutGroupIdentity()
const stepperKey = ref(0)
const {
  fetchPayslipOverview,
  fetchEmployeePayslips,
  fetchPayslipIssues,
  resolveIssue,
  rejectIssue,
} = useDisbursementApi()
const { notifyLoaded } = useLoadedToast()
const { employees, fetchEmployees } = useEmployees()

// Puts a face beside each name. The payslip payload names an employee but
// carries no photograph, so the roster is the only thing that can supply one —
// the same construction as the Request tables and the disbursement list's
// cash-advance view, including its refusal to guess on duplicate names.
const employeeIndex = computed(() => buildEmployeeNameIndex(employees.value))
const avatarOf = (name) => avatarFor(employeeIndex.value, name)

const loading = ref(true)
const processing = ref(false)
const overview = ref(null)
const payslips = ref([])
const activeTab = ref('all')
const searchTerm = ref('')
const sortBy = ref('')
const descending = ref(false)
const page = ref(1)
const pageSize = ref(10)
const pageSizeOptions = [10, 20, 50]
// Remembers the table state, tab and scroll position while the reader is on
// another page, and hands them back on return. Run-scoped, so opening a
// different run never inherits this one's page. See useDisbursementViewState.
const { restoreScroll } = useDisbursementViewState(`payslips:${groupId}`, {
  page,
  pageSize,
  searchTerm,
  activeTab,
})

/**
 * The dispute reason and attachment, which the payslip row does not carry.
 *
 * `epi_id -> issues[]`. Fetched from
 * `GET /payroll/admin/employee-payslips/{epi_id}/issues/`, one call per payslip,
 * so it is deliberately *not* fetched for the whole run: only for the rows
 * currently on screen, and cached here so paging back and forth costs nothing.
 *
 * A run can hold hundreds of employees and every one of them would otherwise be
 * a request on every page load, for a column that is empty on all but a handful
 * of rows.
 */
const issueMap = ref(new Map())
const issuesLoading = ref(new Set())
const issuesGuard = createRequestToken()

// Keys cleared while their own request was still in flight. Deliberately not
// reactive: it is read and written only inside a merge, synchronously.
const superseded = new Set()

// The lightbox. Held as one object rather than three refs because they are set
// together and always mean the same thing.
const showAttachmentViewer = ref(false)
const attachment = ref({ url: '', title: '', subtitle: '', alt: '' })

const columns = [
  {
    name: 'employee',
    label: 'Employee',
    field: 'employee',
    align: 'left',
    sortable: true,
    // Sized to the widest name on the full payslip list (not just the visible
    // page) so sorting, paging and tab filters cannot reflow the column.
    minWidth: employeeColumnFloor(
      payslips.value.map((row) => row.employee || ''),
      { base: 240, avatar: 30, gap: 10, pad: 24 },
    ),
  },
  {
    name: 'position_name',
    label: 'Position',
    field: 'position_name',
    align: 'left',
    sortable: true,
    minWidth: 180,
  },
  {
    name: 'net_pay',
    label: 'Net pay',
    field: 'net_pay',
    align: 'right',
    sortable: true,
    minWidth: 130,
    format: (v) => `\u20B1${parseFloat(v || 0).toLocaleString('en-PH')}`,
  },
  {
    name: 'payslip_status',
    label: 'Status',
    field: 'payslip_status',
    align: 'left',
    sortable: true,
    minWidth: 130,
  },
  {
    name: 'acknowledged_on',
    label: 'Acknowledged',
    field: 'acknowledged_on',
    align: 'left',
    minWidth: 150,
  },
  // The dispute cell shows the employee's full reason verbatim (plus the
  // attachment thumbnail and issue count), so its floor is sized to a long
  // description instead of the old 160px ellipsis column.
  { name: 'dispute', label: 'Dispute', field: 'dispute_status', align: 'left', minWidth: 360 },
  { name: 'actions', label: '', field: 'actions', align: 'right', minWidth: 56 },
]

const TABLE_MIN_WIDTH = computed(() => resolveFluidColumns(columns))

// The resolved run first: `pgi_status` in the query is a snapshot from whenever
// the list page last loaded, so on a refresh it can name a step the run has long
// since left. It stands in only until the run itself answers.
const pgiStatus = computed(() => identity.value?.status || route.query.pgi_status || '')

const groupName = computed(
  () =>
    overview.value?.payout_group_name ||
    overview.value?.group_name ||
    route.query.group ||
    identity.value?.name ||
    '',
)

// The period this run settles, from whichever of the three knows it. Naming it
// in the header saves opening the run to find out which cutoff you are looking
// at — every step page said only what the step was for.
const cutoffName = computed(
  () => overview.value?.cutoff_name || route.query.cutoff || identity.value?.cutoff || '',
)

const subtitle = computed(() => {
  const purpose = 'Track who has seen and acknowledged their payslip.'
  return cutoffName.value ? `${cutoffName.value} · ${purpose}` : purpose
})

/**
 * Tabs carry their own counts, which is what the figures strip was duplicating —
 * it listed acknowledged / pending / disputed and so did the tabs. The strip
 * keeps the totals that are not selectable as a view.
 */
const tabs = computed(() => [
  { value: 'all', label: 'All', icon: 'o_list', count: payslips.value.length },
  {
    value: 'acknowledged',
    label: 'Acknowledged',
    icon: 'o_check_circle',
    count: overview.value?.acknowledged ?? 0,
  },
  { value: 'pending', label: 'Pending', icon: 'o_schedule', count: overview.value?.pending ?? 0 },
  { value: 'disputed', label: 'Disputed', icon: 'o_report', count: overview.value?.disputed ?? 0 },
])

// A remembered tab is only kept if this page still offers it — a tab renamed or
// removed while the reader was elsewhere falls back to All rather than silently
// filtering to nothing.
if (!tabs.value.some((t) => t.value === activeTab.value)) activeTab.value = 'all'

const acknowledgedCount = computed(() => overview.value?.acknowledged ?? 0)
const payslipsSent = computed(() => overview.value?.payslip_sent ?? 0)

/**
 * Whether this step is finished. Zero payslips sent is not "all acknowledged" —
 * it is a run that has not released yet, and it must not open funding.
 */
const allAcknowledged = computed(
  () => payslipsSent.value > 0 && acknowledgedCount.value >= payslipsSent.value,
)

/**
 * Whether the run has already reached funding. The "Continue to funding" button
 * is this step's only way forward, but from that point the shell's "moved on"
 * notice carries the same link — so the button is withdrawn rather than left
 * duplicating it.
 *
 * `>=` funding's own index (2), and deliberately not `>`: the shell shows its
 * notice as soon as the run is *strictly ahead* of the page, which for this step
 * means index 2 and up. Comparing one step further left the button on screen for
 * the whole of funding itself, so a run sitting on `ready_for_funding` showed a
 * `Go to Funding` in the notice and a `Continue to funding` in the toolbar
 * directly below it. An unknown status is left alone.
 */
const fundingReached = computed(() => {
  const index = currentStepIndexForPgiStatus(pgiStatus.value)
  return index != null && index >= 2
})

const statTiles = computed(() => [
  {
    key: 'sent',
    label: 'Payslips sent',
    value: overview.value?.payslip_sent ?? 0,
    mark: 'var(--dash-cat-1)',
  },
  {
    key: 'ack',
    label: 'Acknowledged',
    value: overview.value?.acknowledged ?? 0,
    mark: 'var(--dash-good-mark)',
  },
  {
    key: 'pending',
    label: 'Pending',
    value: overview.value?.pending ?? 0,
    mark: 'var(--dash-warn-mark)',
  },
  {
    key: 'disputed',
    label: 'Disputed',
    value: overview.value?.disputed ?? 0,
    mark: 'var(--dash-critical-mark)',
  },
  {
    key: 'failed',
    label: 'Failed delivery',
    value: overview.value?.failed_delivery ?? 0,
    mark: 'var(--dash-critical-mark)',
  },
])

const isFiltered = computed(() => activeTab.value !== 'all' || !!searchTerm.value?.trim())

const isDisputed = (row) => String(row.payslip_status || '').toLowerCase() === 'disputed'

function clearFilters() {
  activeTab.value = 'all'
  searchTerm.value = ''
}

function goToFunding() {
  router.push({ path: `/app/payroll/funding/${groupId}`, query: route.query })
}

const searchSuggestions = computed(() =>
  payslips.value
    .map((row) => ({ label: row.employee || '', sub: 'Employee', icon: 'o_person' }))
    .filter((item) => item.label),
)

const filteredData = computed(() => {
  let result = payslips.value
  if (activeTab.value !== 'all') {
    const statusMap = { acknowledged: 'Acknowledged', pending: 'Pending', disputed: 'Disputed' }
    result = result.filter(
      (p) => p.payslip_status === (statusMap[activeTab.value] || activeTab.value),
    )
  }
  if (searchTerm.value.trim()) {
    const term = searchTerm.value.toLowerCase()
    result = result.filter((p) => {
      return (p.employee || '').toLowerCase().includes(term)
    })
  }
  return result
})

// The detached header replaces QTable's own sortable header, so the full
// filtered list is sorted here before it is sliced into the visible page.
const sortedData = computed(() =>
  sortRowsByColumn(filteredData.value, columns, sortBy.value, descending.value),
)

function onSort({ sortBy: nextSortBy, descending: nextDescending }) {
  sortBy.value = nextSortBy || ''
  descending.value = Boolean(nextDescending)
  page.value = 1
}

const paginatedData = computed(() => {
  if (!sortedData.value) return []
  const start = (page.value - 1) * pageSize.value
  return sortedData.value.slice(start, start + pageSize.value)
})

// A remembered page can outrun a list that shrank while the tab was elsewhere —
// a payslip acknowledged out from under it, a dispute resolved — without any
// control being touched. Land on the last real page rather than an empty one.
watch(
  () => filteredData.value.length,
  (n) => {
    const last = Math.max(1, Math.ceil(n / pageSize.value))
    if (page.value > last) page.value = last
  },
)

// ─── Dispute reasons and attachments ─────────────────────────────────────────

function issueKey(row) {
  return row?.epi_id == null ? '' : String(row.epi_id)
}

function issuesFor(row) {
  const key = issueKey(row)
  return key ? issueMap.value.get(key) || [] : []
}

function isLoadingIssues(row) {
  const key = issueKey(row)
  return !!key && issuesLoading.value.has(key)
}

/**
 * Read the issues for whichever payslips are on screen and not already known.
 *
 * `allSettled` because these are independent reads and one failing payslip must
 * not cost the other nine their reasons; the ones that answered are still shown
 * and the ones that did not are logged. `Promise.all` would throw away the whole
 * page's worth of answers for a single 500.
 *
 * Guarded rather than trusted: paging or switching tabs faster than the endpoint
 * answers would otherwise let the slower earlier batch paint over the page the
 * reader is actually on.
 */
async function fetchVisibleIssues() {
  const wanted = []
  const seen = new Set()
  for (const row of paginatedData.value) {
    const key = issueKey(row)
    // Already answered, or already being asked — `processIssue` refreshes the
    // rows and so trips the watcher at the same time it asks for its own row,
    // and without this the same payslip would be requested twice.
    if (!key || seen.has(key) || issueMap.value.has(key) || issuesLoading.value.has(key)) {
      continue
    }
    seen.add(key)
    wanted.push(key)
  }
  // Before the token is taken, deliberately: a call with nothing left to ask is
  // not a new question, and must not supersede a batch still in flight.
  if (!wanted.length) return

  const token = issuesGuard.next()
  issuesLoading.value = new Set([...issuesLoading.value, ...wanted])

  const results = await Promise.allSettled(
    wanted.map((key) =>
      fetchPayslipIssues(key).finally(() => {
        const stillLoading = new Set(issuesLoading.value)
        stillLoading.delete(key)
        issuesLoading.value = stillLoading
      }),
    ),
  )

  // A newer page has moved on; its answers are the ones that matter.
  if (!issuesGuard.isCurrent(token)) return

  const merged = new Map(issueMap.value)
  const retry = []
  results.forEach((result, index) => {
    const key = wanted[index]
    // The answer was already on its way when a decision invalidated this payslip,
    // so it describes the state before the decision. Dropped, and asked again
    // below rather than shown.
    if (superseded.delete(key)) {
      retry.push(key)
      return
    }
    if (result.status === 'fulfilled') {
      merged.set(key, Array.isArray(result.value) ? result.value : [])
      return
    }
    // Left out of the map on purpose: nothing was learned, so a later visit
    // should ask again rather than pin this payslip to "no dispute".
    console.error(`[PayslipsPage] issues fetch ✖ epi_id=${key}`, result.reason)
  })
  issueMap.value = merged

  // Nothing is loading for these any more, so they are eligible again.
  if (retry.length) fetchVisibleIssues()
}

function invalidateIssues(row) {
  const key = issueKey(row)
  if (!key) return
  // If a request for this payslip is already on its way, its answer describes
  // the state before the decision and must not be written back over the clear.
  if (issuesLoading.value.has(key)) superseded.add(key)
  const next = new Map(issueMap.value)
  next.delete(key)
  issueMap.value = next
}

function viewAttachment(payload) {
  const url = payload?.url || ''
  if (!url) return
  const name = payload.title || 'this payslip'
  attachment.value = {
    url,
    title: payload.title || 'Dispute attachment',
    subtitle: payload.subtitle || 'Sent with the dispute',
    alt: `Dispute attachment for ${name}`,
  }
  showAttachmentViewer.value = true
}

// Fires on the initial load too, since `payslips` is assigned inside `onMounted`.
// Watching the inputs rather than `paginatedData` itself keeps this to one call
// per real change instead of one per re-render of the slice.
watch([payslips, activeTab, searchTerm, page, pageSize], () => {
  fetchVisibleIssues()
})

onMounted(async () => {
  // The list page hands the run's name, cutoff and status over in the query, and
  // no step endpoint returns any of them — but a deep link arrives with none of
  // them and a refresh can arrive with a stale status, so the run is resolved by
  // its id either way.
  resolveQuietly(groupId)
  fetchEmployees().catch(() => null)
  try {
    const [ov, data] = await Promise.all([
      fetchPayslipOverview(groupId),
      fetchEmployeePayslips(groupId),
    ])
    overview.value = ov
    payslips.value = data || []
    notifyLoaded('Payslips', payslips.value.length, {
      noun: 'payslip',
      nounPlural: 'payslips',
    })
  } catch (err) {
    console.error('[PayslipsPage] fetch failed:', err)
  } finally {
    loading.value = false
    restoreScroll()
  }
})

function setTab(tab) {
  activeTab.value = tab
}

// Narrowing the list while on a later page would strand the reader on a page that
// no longer exists.
watch([searchTerm, activeTab, pageSize], () => {
  page.value = 1
})

/**
 * Resolve or reject every open issue on one payslip.
 *
 * A payslip can carry several issues and each is decided by its own request, so
 * this is N calls that can partly succeed. It used to run them through
 * `Promise.all`, which rejects on the *first* failure while the rest keep going
 * — so one refusal out of four reported a flat "Failed to resolve issue. Please
 * try again.", skipped the refresh entirely, and left the screen listing issues
 * that no longer existed. Trying again then re-decided the ones that had
 * already succeeded.
 *
 * `allSettled` instead: nothing is hidden, the outcome is counted, and the
 * refresh runs whatever happened, because the server has moved for every issue
 * that did succeed. `Promise.all` is still right for the two *reads* below —
 * there, one failure genuinely invalidates the pair.
 */
async function processIssue(row, action, adminNotes = '') {
  processing.value = true
  try {
    const issues = await fetchPayslipIssues(row.epi_id)
    const issueIds = Array.isArray(issues) ? issues.map((i) => i.id) : []
    if (!issueIds.length) {
      toast.warning('No issues found for this payslip.')
      return
    }

    const fn = action === 'resolve' ? resolveIssue : rejectIssue
    // The same reason goes on every issue this decision covers: the admin is
    // answering one complaint about one payslip, and a reason written per issue
    // would be the same sentence copied N times.
    const results = await Promise.allSettled(
      issueIds.map((id) => fn(id, { admin_notes: adminNotes })),
    )
    const failures = results.filter((r) => r.status === 'rejected')
    const settled = issueIds.length - failures.length

    // Always re-read: `settled` of them have changed server-side even when the
    // rest were refused.
    stepperKey.value++
    try {
      const [ov, data] = await Promise.all([
        fetchPayslipOverview(groupId),
        fetchEmployeePayslips(groupId),
      ])
      overview.value = ov
      payslips.value = data || []
    } catch (refreshError) {
      console.error('[PayslipsPage] refresh after processIssue ✖', refreshError)
    }

    // The rows have moved, so this payslip's cached issues are stale in two
    // ways: what is still open has changed, and which payslips are on screen may
    // have changed with the refresh. Dropped rather than merged, so the dispute
    // column cannot keep printing a reason that has just been resolved.
    invalidateIssues(row)
    fetchVisibleIssues()

    if (settled && failures.length) {
      toast.warning(`${settled} of ${issueIds.length} issues ${action}d.`, {
        caption: extractErrorMessage(
          failures[0].reason,
          `The other ${failures.length} were refused`,
        ),
      })
    } else if (settled) {
      toast.success(`Issue${settled > 1 ? 's' : ''} ${action}d successfully.`)
    } else {
      toast.error(extractErrorMessage(failures[0]?.reason, `Failed to ${action} issue.`))
    }
  } catch (err) {
    // Only the issue *lookup* reaches here now; the decisions handle themselves.
    console.error(`[PayslipsPage] ${action} ✖ error:`, err)
    toast.error(extractErrorMessage(err, `Failed to ${action} issue. Please try again.`))
  } finally {
    processing.value = false
  }
}

// ─── The decision gate ───────────────────────────────────────────────────────

/**
 * Resolving or rejecting a dispute is the one write on this page nobody can
 * look up afterwards: the payslip leaves "Disputed" and the reason the employee
 * gave stops being the thing the page is about. Both routes are therefore asked
 * rather than fired — `DisbursePage` and `FundingPage` gate the same way, and
 * `PayslipRowMenu`'s two items are only the opening of a decision, not the
 * decision itself.
 *
 * `pendingDecision` is snapshotted rather than re-read on confirm: the table
 * behind the dialog is live, and a refetch can replace that row at any moment.
 */
const showResolveConfirm = ref(false)
const resolveConfirm = ref(null)
const showRejectDialog = ref(false)
const pendingDecision = ref(null)

/** One gate at a time, and none while a write from a previous one is running. */
function gateBusy() {
  return processing.value || showResolveConfirm.value || showRejectDialog.value
}

/**
 * The issues on a payslip that are still undecided.
 *
 * The endpoint answers with pending and decided issues alike, so counting the
 * array as it stands would tell the reader they are about to settle a dispute
 * they settled last week. An absent status counts as open, matching
 * `PayslipDisputeCell` — a dispute the endpoint reports without a status must not
 * be one the gate quietly hides.
 */
function openIssuesOf(row) {
  return issuesFor(row).filter((issue) => {
    const status = String(issue?.status ?? '')
      .trim()
      .toLowerCase()
    return status === '' || status === 'pending'
  })
}

/** Open the "are you sure" side. Writes nothing. */
function resolve(row) {
  if (!isDisputed(row) || gateBusy()) return
  const open = openIssuesOf(row)
  pendingDecision.value = row
  resolveConfirm.value = buildResolveConfirm({
    employee: row.employee,
    issueCount: open.length,
    // The complaint itself, which is what the reader is actually answering.
    reason: open[0]?.description,
    groupName: groupName.value,
  })
  showResolveConfirm.value = true
}

/** Open the side that asks why. Writes nothing. */
function reject(row) {
  if (!isDisputed(row) || gateBusy()) return
  pendingDecision.value = row
  showRejectDialog.value = true
}

/**
 * Confirmed resolve. Reachable only from the shared confirm's `@confirm`, which
 * is what lets `:loading` sit on the button and stop a second decision being
 * written against the same payslip.
 */
function commitResolve() {
  const row = pendingDecision.value
  if (!row || processing.value) return
  showResolveConfirm.value = false
  // Nothing recorded against an upheld dispute — the employee is told it was
  // accepted, which is the outcome, not a note.
  processIssue(row, 'resolve', '')
}

/**
 * Confirmed reject, carrying the reason the admin typed. Same rule as above: the
 * write lives here and not in the handler that opened the dialog.
 */
function commitReject(adminNotes) {
  const row = pendingDecision.value
  const reason = String(adminNotes ?? '').trim()
  if (!row || !reason || processing.value) return
  showRejectDialog.value = false
  processIssue(row, 'reject', reason)
}

// Cancelling must clear the snapshot as surely as confirming does: a stale
// `pendingDecision` left behind is a decision the next dialog's button would fire
// against a row that may no longer be on screen.
watch([showResolveConfirm, showRejectDialog], ([resolving, rejecting]) => {
  if (resolving || rejecting) return
  resolveConfirm.value = null
  pendingDecision.value = null
})
</script>

<style scoped>
/* ============================================================================
   Payslips step — local styles only. Frame, figures strip and table chrome are
   shared (DisbursementStepShell / DisbursementStatRow / DisbursementTableCard).
   ========================================================================== */

/* Toolbar buttons match the 34px search field beside them, so the row shares one
   baseline rather than stepping up and down. */
.btn-primary {
  height: 34px;
  padding: 0 14px;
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

.btn-outline {
  height: 34px;
  padding: 0 11px;
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
}

/* The row's kebab. Quiet at rest, the same treatment `EmployeeTable.vue` gives
   its row menu, so the two tables read as one language. */
.row-btn {
  color: var(--dash-ink-4);
}
.row-btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

.action-note {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

/* Stands where the action would, at the action's height, so the toolbar keeps
   its shape while the step waits — but muted, because it is a statement about
   the run rather than something to press. */
.action-wait {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px dashed var(--dash-line);
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Filter tabs ──
   A recessed segmented control, the same language as the dashboard's view
   toggle and the schedule's grouping switch. Was a row of custom pills with
   their own palette. */
.tabs {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-n-100);
  min-width: min-content;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border: none;
  border-radius: var(--dash-r-sm);
  background: transparent;
  font-family: inherit;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-3);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}
.tab:hover {
  color: var(--dash-ink-2);
}
.tab--active {
  background: var(--dash-surface);
  color: var(--dash-ink);
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}
.tab:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-n-100),
    0 0 0 4px var(--dash-accent-ring);
}

.tab .q-icon {
  color: var(--dash-ink-4);
  flex-shrink: 0;
}
.tab--active .q-icon {
  color: var(--dash-accent);
}

/* The count is a figure on the tab, not a badge shouting for attention. */
.tab__count {
  padding: 1px 6px;
  border-radius: var(--dash-r-pill);
  background: var(--dash-n-200);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: var(--dash-ink-2);
}
.tab--active .tab__count {
  background: var(--dash-accent-bg);
  color: var(--dash-accent);
}

@media (max-width: 1024px) {
  .action-note {
    display: none;
  }
  /* The wait note keeps its words but drops the frame, so the row stays short. */
  .action-wait {
    padding: 0;
    border: none;
  }
  .tab__label {
    display: none;
  }
  /* Collapsed to icon plus count, the active tab keeps its label so the current
     view is still named. */
  .tab--active .tab__label {
    display: inline;
  }
}

/* The employee cell: a 30px face (or the person's initials on their identity
   colour) beside the name. Same construction as the Request tables. */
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
</style>

<style>
.disb-popup {
  border-radius: var(--dash-r-md) !important;
  border: 1px solid var(--dash-line);
  box-shadow: var(--dash-shadow-lg) !important;
  padding: 4px;
}
.disb-popup .q-item {
  min-height: 32px;
  padding: 0 9px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
}
.disb-popup .q-item:hover {
  background: var(--dash-n-50);
  color: var(--dash-ink);
}
.disb-popup .q-item--active {
  background: var(--dash-accent-bg);
  color: var(--dash-accent);
  font-weight: 600;
}
</style>
