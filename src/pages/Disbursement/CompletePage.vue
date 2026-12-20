<template>
  <PageShell>
    <DisbursementStepShell
      :group-id="groupId"
      :step="5"
      :group-name="groupName"
      :subtitle="subtitle"
      :status="pgiStatus"
    >
      <!-- The terminal step is a result, not a worklist, so it opens by saying
           the run is done and what it came to. Previously it looked identical to
           the four working steps, giving no sense of arrival. -->
      <div class="done">
        <span class="dash-featured-icon dash-featured-icon--good done__icon">
          <q-icon name="check" size="20px" />
        </span>
        <div class="done__text">
          <h2 class="done__title">Disbursement complete</h2>
          <p class="done__sub">
            <template v-if="completion?.completion_date">
              Closed {{ formatDateTime(completion.completion_date) }} ·
            </template>
            {{ completion?.employees_paid ?? 0 }} of {{ employees.length }} employees paid
          </p>
        </div>
        <div class="done__total">
          <span class="done__total-label">Net payroll</span>
          <span class="done__total-value dash-num"
            >₱{{ parseAmount(completion?.net_payroll_amount) }}</span
          >
        </div>
      </div>

      <DisbursementStatRow :tiles="statTiles" :loading="loading" />

      <DisbursementTableCard
        :columns="columns"
        v-model:search="searchTerm"
        :suggestions="searchSuggestions"
        v-model:page="page"
        v-model:page-size="pageSize"
        :sort-by="sortBy"
        :descending="descending"
        title="Payment summary"
        :total="filteredData.length"
        :page-size-options="pageSizeOptions"
        :loading="loading"
        searchable
        search-placeholder="Search employee, method or status"
        unit-label="employee"
        unit-label-plural="employees"
        @update:sort="onSort"
      >
        <!-- Both actions beside search rather than below the table. -->
        <template #actions>
          <q-btn
            outline
            no-caps
            dense
            icon="o_file_download"
            label="Export PDF"
            class="btn-outline"
            :disable="!filteredData.length"
            @click="exportSummary"
          />
          <q-btn
            unelevated
            no-caps
            dense
            icon="o_list"
            label="All runs"
            class="btn-primary"
            @click="goToList"
          />
        </template>

        <!-- First paint, when there is nothing to keep on screen. Built from the
             same `columns` the table renders, so the placeholder shares its
             column edges, labels and alignment. -->
        <TableSkeleton
          v-if="loading"
          :columns="columns"
          :rows="pageSize"
          :min-width="TABLE_MIN_WIDTH"
          aria-label="Loading payment summary"
          wrap-class="dash-page-body"
        />

        <!-- Empty. `hide-no-data` was on the table alongside this markup, and it
             suppresses Quasar's no-data branch outright — so the state was never
             drawn and an empty result showed a bare header strip. Rendered here
             instead, and without the loading guard it no longer needs: this branch
             is only reached once the fetch has answered. -->
        <div v-else-if="!paginatedData.length" class="dash-empty dash-page-body">
          <span class="dash-featured-icon">
            <q-icon :name="searchTerm ? 'filter_alt_off' : 'o_receipt_long'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ searchTerm ? 'No employees match this search' : 'No payment records' }}
          </p>
          <p class="dash-empty__sub">
            {{
              searchTerm
                ? 'Try a different name, method or status.'
                : 'This group has no completed payments to show.'
            }}
          </p>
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

          <template #body-cell-payment_method="props">
            <q-td :props="props">
              <span class="method">
                <q-icon :name="methodIcon(props.row.payment_method)" size="15px" />
                {{ props.row.payment_method || '—' }}
              </span>
            </q-td>
          </template>

          <template #body-cell-reference_no="props">
            <q-td :props="props">
              <span v-if="props.row.reference_no" class="dash-num">{{
                props.row.reference_no
              }}</span>
              <span v-else class="muted">—</span>
            </q-td>
          </template>

          <template #body-cell-status="props">
            <q-td :props="props">
              <StatusPill :status="props.row.status" />
            </q-td>
          </template>

          <!-- The release arrived as an ISO instant and printed as one, in a
               column whose neighbours are words. -->
          <template #body-cell-released_on="props">
            <q-td :props="props">
              <span v-if="formatDateTime(props.row.released_on)" class="dash-num">
                {{ formatDateTime(props.row.released_on) }}
              </span>
              <span v-else class="muted">—</span>
            </q-td>
          </template>

          <template #body-cell-received_by="props">
            <q-td :props="props">
              <span v-if="props.row.received_by">{{ props.row.received_by }}</span>
              <span v-else class="muted">—</span>
            </q-td>
          </template>
        </q-table>
      </DisbursementTableCard>
    </DisbursementStepShell>
  </PageShell>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import StatusPill from 'src/components/common/StatusPill.vue'
import TableSkeleton from 'src/components/common/TableSkeleton.vue'
import PageShell from 'src/components/layout/PageShell.vue'
import DisbursementStepShell from 'src/components/pages/Payroll/DisbursementStepShell.vue'
import DisbursementStatRow from 'src/components/pages/Payroll/DisbursementStatRow.vue'
import DisbursementTableCard from 'src/components/pages/Payroll/DisbursementTableCard.vue'
import { resolveFluidColumns } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import { useDisbursementApi } from 'src/composables/disbursement/useDisbursementApi'
import { usePayoutGroupIdentity } from 'src/composables/disbursement/usePayoutGroupIdentity'
import { useDisbursementViewState } from 'src/composables/page/useDisbursementViewState'
import { avatarFor, buildEmployeeNameIndex } from 'src/composables/utils/employee'
import { formatDateTime } from 'src/composables/utils/format'
import { useEmployees } from 'src/composables/page/useEmployees'
import { useLoadedToast } from 'src/composables/useLoadedToast'
import { sortRowsByColumn } from 'src/composables/utils/tableSort'

const route = useRoute()
const router = useRouter()
const groupId = route.params.id
const { identity, resolveQuietly } = usePayoutGroupIdentity()
const { fetchPayoutGroupCompletion, fetchPayoutSummaryByEmployee } = useDisbursementApi()
const { notifyLoaded } = useLoadedToast()

// Puts a face beside each name. The completion payload names an employee but
// carries no photograph, so the roster is the only thing that can supply one —
// the same construction as the Request tables and the disbursement list's
// cash-advance view, including its refusal to guess on duplicate names.
// (Destructured as `rosterEmployees`: this page already has a table of its own
// called `employees`.)
const { employees: rosterEmployees, fetchEmployees } = useEmployees()
const employeeIndex = computed(() => buildEmployeeNameIndex(rosterEmployees.value))
const avatarOf = (name) => avatarFor(employeeIndex.value, name)

const loading = ref(true)
const completion = ref(null)
const employees = ref([])
const searchTerm = ref('')
const sortBy = ref('')
const descending = ref(false)
const page = ref(1)
const pageSize = ref(10)
const pageSizeOptions = [10, 20, 50]
// Remembers the table state and scroll position while the reader is on another
// page, and hands them back on return. Run-scoped, so opening a different run
// never inherits this one's page. See useDisbursementViewState.
const { restoreScroll } = useDisbursementViewState(`complete:${groupId}`, {
  page,
  pageSize,
  searchTerm,
})

const columns = [
  {
    name: 'employee',
    label: 'Employee',
    field: 'employee',
    align: 'left',
    sortable: true,
    // Sized to the widest name on the full employee list (not just the visible
    // page) so sorting and paging cannot reflow the column.
    minWidth: employeeColumnFloor(
      employees.value.map((row) => row.employee || ''),
      { base: 240, avatar: 30, gap: 10, pad: 24 },
    ),
  },
  { name: 'position', label: 'Position', field: 'position', align: 'left', sortable: true, minWidth: 180 },
  { name: 'payment_method', label: 'Method', field: 'payment_method', align: 'left', minWidth: 120 },
  { name: 'reference_no', label: 'Reference', field: 'reference_no', align: 'left', minWidth: 140 },
  {
    name: 'net_pay',
    label: 'Net pay',
    field: 'net_pay',
    align: 'right',
    sortable: true,
    minWidth: 130,
    format: (v) => `\u20B1${parseFloat(v || 0).toLocaleString('en-PH')}`,
  },
  { name: 'status', label: 'Status', field: 'status', align: 'left', sortable: true, minWidth: 130 },
  { name: 'released_on', label: 'Released', field: 'released_on', align: 'left', minWidth: 160 },
  { name: 'received_by', label: 'Received by', field: 'received_by', align: 'left', minWidth: 160 },
]

const TABLE_MIN_WIDTH = computed(() => resolveFluidColumns(columns))

// The resolved run first: `pgi_status` in the query is a snapshot from whenever
// the list page last loaded, so on a refresh it can name a step the run has long
// since left. It stands in only until the run itself answers.
const pgiStatus = computed(() => identity.value?.status || route.query.pgi_status || '')

const groupName = computed(
  () =>
    completion.value?.payout_group_name ||
    completion.value?.group_name ||
    route.query.group ||
    identity.value?.name ||
    '',
)

// The period this run settles, from whichever of the three knows it. Naming it
// in the header saves opening the run to find out which cutoff you are looking
// at — every step page said only what the step was for.
const cutoffName = computed(
  () => completion.value?.cutoff_name || route.query.cutoff || identity.value?.cutoff || '',
)

const subtitle = computed(() => {
  const purpose = 'The finished record of this payout group.'
  return cutoffName.value ? `${cutoffName.value} · ${purpose}` : purpose
})

const statTiles = computed(() => [
  {
    key: 'paid',
    label: 'Employees paid',
    value: completion.value?.employees_paid ?? 0,
    mark: 'var(--dash-good-mark)',
  },
  {
    key: 'payouts',
    label: 'Total payouts',
    value: completion.value?.total_payouts ?? 0,
    mark: 'var(--dash-cat-1)',
  },
  {
    key: 'fees',
    label: 'Total fees',
    value: `₱${parseAmount(completion.value?.total_fees)}`,
    mark: 'var(--dash-cat-3)',
  },
  {
    key: 'date',
    label: 'Completed',
    value: formatDateTime(completion.value?.completion_date) || '—',
    mark: 'var(--dash-neutral-mark)',
    numeric: false,
  },
])

const METHOD_ICONS = {
  cash: 'o_payments',
  bank: 'o_account_balance',
  gcash: 'o_smartphone',
  check: 'o_receipt_long',
  cheque: 'o_receipt_long',
  paytaca: 'o_qr_code',
}

function methodIcon(method) {
  const key = String(method || '').toLowerCase()
  const hit = Object.keys(METHOD_ICONS).find((k) => key.includes(k))
  return hit ? METHOD_ICONS[hit] : 'o_account_balance_wallet'
}

// Narrowing the list while on a later page would strand the reader.
watch([searchTerm, pageSize], () => {
  page.value = 1
})

function goToList() {
  router.push('/app/payroll')
}

/**
 * A completed run is the record people are asked for later, so it exports.
 * Uses the same jsPDF + autotable pair as the disbursement list page.
 */
function exportSummary() {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })

  doc.setFontSize(15)
  doc.text(`Payment summary - ${groupName.value || 'Payout group'}`, 14, 18)
  doc.setFontSize(9)
  doc.text(
    [
      completion.value?.completion_date
        ? `Completed ${formatDateTime(completion.value.completion_date)}`
        : '',
      `Employees paid: ${completion.value?.employees_paid ?? 0}`,
      `Net payroll: PHP ${parseAmount(completion.value?.net_payroll_amount)}`,
    ]
      .filter(Boolean)
      .join('   |   '),
    14,
    25,
  )

  doc.autoTable({
    startY: 31,
    head: [
      [
        'Employee',
        'Position',
        'Method',
        'Reference',
        'Net pay',
        'Status',
        'Released',
        'Received by',
      ],
    ],
    body: filteredData.value.map((e) => [
      e.employee || '',
      e.position || '',
      e.payment_method || '',
      e.reference_no || '',
      `PHP ${parseAmount(e.net_pay)}`,
      e.status || '',
      formatDateTime(e.released_on),
      e.received_by || '',
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [16, 35, 53] },
  })

  doc.save(`payment-summary-${groupId}.pdf`)
}

const searchSuggestions = computed(() => {
  const seen = new Set()
  const out = []
  for (const row of employees.value) {
    const entries = [
      { label: row.employee, sub: 'Employee', icon: 'o_person' },
      { label: row.payment_method, sub: 'Payment method', icon: 'o_payments' },
      { label: row.status, sub: 'Status', icon: 'o_flag' },
    ]
    for (const entry of entries) {
      const label = String(entry.label ?? '').trim()
      if (!label || seen.has(label)) continue
      seen.add(label)
      out.push({ ...entry, label })
    }
  }
  return out
})

const filteredData = computed(() => {
  if (!searchTerm.value.trim()) return employees.value
  const term = searchTerm.value.toLowerCase()
  return employees.value.filter((e) => {
    return (
      (e.employee || '').toLowerCase().includes(term) ||
      (e.status || '').toLowerCase().includes(term) ||
      (e.payment_method || '').toLowerCase().includes(term)
    )
  })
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
// without any control being touched. Land on the last real page rather than an
// empty one.
watch(
  () => filteredData.value.length,
  (n) => {
    const last = Math.max(1, Math.ceil(n / pageSize.value))
    if (page.value > last) page.value = last
  },
)

function parseAmount(val) {
  return parseFloat(val || 0).toLocaleString('en-PH')
}

onMounted(async () => {
  // The list page hands the run's name, cutoff and status over in the query, and
  // no step endpoint returns any of them — but a deep link arrives with none of
  // them and a refresh can arrive with a stale status, so the run is resolved by
  // its id either way.
  resolveQuietly(groupId)
  fetchEmployees().catch(() => null)
  try {
    const [comp, emp] = await Promise.all([
      fetchPayoutGroupCompletion(groupId),
      fetchPayoutSummaryByEmployee(groupId),
    ])
    completion.value = comp
    employees.value = emp || []
    notifyLoaded('Payout summary', employees.value.length, {
      noun: 'employee',
      nounPlural: 'employees',
    })
  } catch (err) {
    console.error('[CompletePage] fetch failed:', err)
  } finally {
    loading.value = false
    restoreScroll()
  }
})
</script>

<style scoped>
/* ============================================================================
   Complete step — local styles only. Frame, figures strip and table chrome are
   shared (DisbursementStepShell / DisbursementStatRow / DisbursementTableCard).
   ========================================================================== */
.btn-primary {
  height: 34px;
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

.btn-outline {
  height: 34px;
  padding: 0 11px;
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
}

/* ── Completion banner ──
   States the outcome and its headline figure. A completed run should read as
   finished on arrival, not as another step waiting for input. */
.done {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  background: var(--dash-good-bg);
  border: 1px solid var(--dash-good-line);
  border-radius: var(--dash-r-lg);
  flex-wrap: wrap;
}

.done__icon {
  background: var(--dash-surface);
  flex-shrink: 0;
}

.done__text {
  flex: 1;
  min-width: 180px;
}

.done__title {
  margin: 0;
  font-size: var(--wg-t-base);
  font-weight: 600;
  letter-spacing: -0.012em;
  color: var(--dash-good);
}

.done__sub {
  margin: 2px 0 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-good);
}

.done__total {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex-shrink: 0;
}

.done__total-label {
  font-size: var(--wg-t-2xs);
  color: var(--dash-good);
}

.done__total-value {
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-good);
}

/* ── Cells ── */
.method {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}
.method .q-icon {
  color: var(--dash-ink-4);
  flex-shrink: 0;
}

.muted {
  color: var(--dash-ink-4);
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

@media (max-width: 640px) {
  .done__total {
    align-items: flex-start;
    width: 100%;
    padding-top: 4px;
    border-top: 1px solid var(--dash-good-line);
  }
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
