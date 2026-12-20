<template>
  <div class="table-section dash-page-body">
    <div class="grid-toolbar grid-toolbar--sub">
      <SearchField
        :model-value="search"
        placeholder="Search employee or ID"
        class="grid-search"
        :suggestions="searchSuggestions"
        @update:model-value="$emit('update:search', $event)"
      />
      <q-select
        :model-value="caFilterStatus || ''"
        @update:model-value="$emit('update:caFilterStatus', $event)"
        :options="statusChips"
        emit-value
        map-options
        dense
        outlined
        hide-bottom-space
        popup-content-class="dash-popup"
        class="grid-filter dash-field"
        aria-label="Filter by status"
      >
        <template v-slot:prepend>
          <q-icon name="o_filter_alt" size="16px" />
        </template>
      </q-select>
      <!-- Payout group, resolved from each employee's active contract — the same
           source and the same wording the Employees, Attendance and Schedule
           filters use, so one reviewer's "group A" means one thing app-wide.
           Hidden entirely when the company has no groups set up, rather than
           offering a select whose only option is "All". -->
      <q-select
        v-if="payrollGroupOptions.length"
        :model-value="payrollGroupFilter"
        @update:model-value="$emit('update:payrollGroupFilter', $event)"
        :options="payrollGroupSelectOptions"
        emit-value
        map-options
        dense
        outlined
        hide-bottom-space
        popup-content-class="dash-popup"
        class="grid-filter grid-filter--wide dash-field"
        aria-label="Filter by payout group"
      >
        <template v-slot:prepend>
          <q-icon name="o_groups" size="16px" />
        </template>
      </q-select>
      <div class="grid-footer-info">
        <strong>{{ rows.length }}</strong> {{ rows.length === 1 ? 'request' : 'requests' }}
      </div>
    </div>
    <!-- Loading. Built from the live `tableColumns`, so the placeholder shares
         the real table's columns, labels and alignment. -->
    <TableSkeleton
      v-if="loading"
      :columns="tableColumns"
      :min-width="tableMinWidth"
      wrap-class="request-tskel"
    />

    <!-- Empty -->
    <div v-else-if="rows.length === 0" class="grid-empty">
      <div class="grid-empty-icon"><q-icon name="account_balance_wallet" size="26px" /></div>
      <div class="grid-empty-title">{{ emptyTitle }}</div>
      <div class="grid-empty-text">{{ emptyText }}</div>
    </div>

    <!-- Grid -->
    <div
      v-else
      ref="scrollEl"
      class="grid-scroll dash-sticky-table dash-scroll-x--reveal"
      :class="{
        'is-pannable': pannable,
        'is-scrolling': scrolling,
        'is-dragging': dragging,
      }"
      :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
      role="region"
      aria-label="Cash advance requests table"
      @pointerenter="measurePannable"
      @pointerdown.capture="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @scroll.passive.capture="onScroll"
    >
      <StickyTableHead
        :columns="tableColumns"
        :scroll-left="headerScrollLeft"
        :min-width="tableMinWidth"
      />
      <q-table
        :rows="rows"
        :columns="tableColumns"
        row-key="id"
        flat
        class="dash-qtable dash-qtable--flush request-grid ca-grid"
        :pagination="caPagination"
        hide-header
      >
        <template v-slot:body="props">
          <q-tr
            class="dash-qtable__row grid-row"
            :class="{ 'grid-row--waiting': props.row.status === 'pending' }"
          >
            <q-td key="employee_name" :props="props" class="grid-cell cell-employee">
              <div class="identity">
                <!-- A face when the name resolves to exactly one roster employee
                     who has one, otherwise the person's initials on their
                     identity colour — the same construction as the Card taps,
                     Audit and Deductions tables. -->
                <q-avatar
                  v-if="avatarOf(props.row.employee_name).pictureUrl"
                  size="30px"
                  class="identity-avatar"
                >
                  <img
                    :src="avatarOf(props.row.employee_name).pictureUrl"
                    :alt="props.row.employee_name || 'Employee'"
                  />
                </q-avatar>
                <q-avatar
                  v-else
                  size="30px"
                  class="identity-avatar"
                  :style="{ background: avatarOf(props.row.employee_name).color }"
                >
                  <span class="identity-initials">{{
                    avatarOf(props.row.employee_name).initials
                  }}</span>
                </q-avatar>
                <span class="identity-text">
                  <span class="identity-name">{{ props.row.employee_name }}</span>
                </span>
              </div>
            </q-td>

            <q-td
              key="requested_amount"
              :props="props"
              class="grid-cell grid-cell--right cell-amount"
            >
              <span class="amount">&#8369;{{ formatAmount(props.row.requested_amount) }}</span>
            </q-td>

            <q-td key="request_date" :props="props" class="grid-cell cell-date">
              <span class="stat-num">{{ formatDate(props.row.request_date) }}</span>
            </q-td>

            <q-td key="payout_date" :props="props" class="grid-cell cell-date">
              <span :class="['stat-num', { muted: !props.row.payout_date }]">
                {{ props.row.payout_date ? formatDate(props.row.payout_date) : '—' }}
              </span>
              <div v-if="props.row.approval_date" class="range-meta">
                approved {{ formatDate(props.row.approval_date) }}
              </div>
            </q-td>

            <q-td key="status" :props="props" class="grid-cell cell-status">
              <span :class="['status-pill', statusPillClass(props.row.status)]">
                {{ props.row.status_display || capitalizeStatus(props.row.status) }}
              </span>
              <div v-if="approverName(props.row)" class="status-note">
                by {{ approverName(props.row) }}
              </div>
            </q-td>

            <q-td key="actions" :props="props" class="grid-cell cell-actions">
              <div class="grid-actions">
                <q-btn
                  flat
                  dense
                  round
                  icon="more_horiz"
                  size="sm"
                  class="grid-action"
                  aria-label="Row actions"
                  @click.stop
                >
                  <RequestRowMenu
                    :actions="rowActions(props.row)"
                    @select="$emit($event, props.row)"
                  />
                </q-btn>
              </div>
            </q-td>
          </q-tr>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import SearchField from '@/components/common/SearchField.vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import RequestRowMenu from './RequestRowMenu.vue'
import { avatarFor, getApproverName as approverName } from 'src/composables/utils/employee'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import { NOTE_FONT, SUB_FONT, textColumnFloor } from 'src/composables/utils/textColumn'

const props = defineProps({
  rows: Array,
  loading: Boolean,
  // Name → employee record, to put a face on each row; built once per page and
  // shared by every tab. A name held by two employees resolves to null, so a
  // row draws initials rather than the wrong photo. See `avatarFor`.
  employeeIndex: { type: Object, default: null },
  caFilterStatus: String,
  caStatusOptions: Array,
  caPagination: Object,
  search: String,
  // Null is "all groups"; ids arrive from the payroll-groups endpoint, which
  // numbers them, but a string id would compare just as well.
  payrollGroupFilter: { type: [Number, String], default: null },
  payrollGroupOptions: { type: Array, default: () => [] },
})
defineEmits([
  'update:caFilterStatus',
  'update:search',
  'update:payrollGroupFilter',
  'view',
  'approve',
])

// The row's own actions. A cash advance is not decided in place — both outcomes
// happen in the review modal — so the single decision item opens it rather than
// offering an Approve and a Reject that would both lead to the same dialog.
const rowActions = (row) => {
  const actions = [{ key: 'view', label: 'View details', icon: 'o_visibility' }]
  if (row.status === 'pending') {
    actions.push({ key: 'approve', label: 'Approve or reject', icon: 'o_rule', tone: 'good' })
  }
  return actions
}

const searchSuggestions = computed(() => {
  const out = []
  for (const row of props.rows || []) {
    const names = [row.employeeName, row.employee_name, row.from_employee_name, row.to_employee_name]
    for (const name of names) {
      if (name) out.push({ label: name, sub: 'Employee', icon: 'o_person' })
    }
  }
  return out
})

// Self-describing labels: the field is 34px tall, too short for a Quasar
// stacked label, so the option text has to say which dimension it controls.
const STATUS_LABELS = {
  '': 'All statuses',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
}

const statusChips = computed(() =>
  (props.caStatusOptions || []).map((value) => ({
    value,
    label: STATUS_LABELS[value] || capitalizeStatus(value),
  })),
)

const payrollGroupSelectOptions = computed(() => [
  { label: 'All payout groups', value: null },
  ...props.payrollGroupOptions,
])

const {
  scrollEl,
  dragging,
  scrolling,
  pannable,
  headerScrollLeft,
  measurePannable,
  onScroll,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
} = useStickyTable(() => [props.loading, props.rows.length, props.caPagination?.page])

const isNarrowed = computed(
  () =>
    !!props.caFilterStatus || !!(props.search || '').trim() || props.payrollGroupFilter !== null,
)

const emptyTitle = computed(() =>
  isNarrowed.value ? 'No requests match your filters' : 'No cash advance requests',
)
// Names only the controls actually in use: the payout-group select is hidden for
// a company with no groups set up, so a fixed sentence listing all three would
// point at a field that isn't on screen.
const emptyText = computed(() => {
  if (!isNarrowed.value) return 'Cash advance requests from employees appear here for review.'
  const parts = []
  if ((props.search || '').trim()) parts.push('clearing the search')
  if (props.caFilterStatus) parts.push('switching back to All statuses')
  if (props.payrollGroupFilter !== null) parts.push('switching back to All payout groups')
  const list =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}` : parts[0]
  return `Try ${list} to see every request in this queue.`
})

// The approval date rides under Payout and the approver under Status, so six
// columns cover what eight did. RequestCaViewModal still lists every field.
// Widths are pixel floors sized to the content; the table scrolls
// horizontally rather than clipping, and the first column absorbs spare width.
// The employee floor is measured from the full request list rather than the
// rows present at setup: `rows` arrives after the first fetch and shrinks under
// the status/search filters, so a computed descriptor keeps the floor tied to
// the loaded data.
// The status cell stacks the pill over "by <approver>", and the date cells
// carry a second "approved …" meta line, so the status and date floors are
// measured from the loaded list: free text is painted on one line with no
// clipping, and measuring the full list keeps filters from reflowing columns.
const tableColumns = computed(() => {
  const rows = props.rows || []
  return [
    {
      name: 'employee_name',
      label: 'Employee',
      field: 'employee_name',
      align: 'left',
      minWidth: employeeColumnFloor(
        rows.map((row) => row.employee_name || ''),
        { base: 230, avatar: 30, gap: 10, pad: 24 },
      ),
      width: 230,
    },
    {
      name: 'requested_amount',
      label: 'Amount',
      field: 'requested_amount',
      align: 'right',
      minWidth: 150,
      width: 150,
      headerClasses: 'text-right',
    },
    {
      name: 'request_date',
      label: 'Requested',
      field: 'request_date',
      align: 'left',
      minWidth: 150,
      width: 150,
    },
    {
      name: 'payout_date',
      label: 'Payout',
      field: 'payout_date',
      align: 'left',
      minWidth: textColumnFloor(
        rows.map((row) => (row.payout_date ? formatDate(row.payout_date) : '—')),
        {
          base: 150,
          font: NOTE_FONT,
          pad: 24,
          stack: rows.map((row) => (row.approval_date ? `approved ${formatDate(row.approval_date)}` : '')),
        },
      ),
      width: 150,
    },
    {
      name: 'status',
      label: 'Status',
      field: 'status',
      align: 'left',
      // The pill and the "by <approver>" line are different fonts and neither is
      // guaranteed the wider one, so each has its own floor and the larger wins.
      minWidth: Math.max(
        textColumnFloor(
          rows.map((row) => row.status_display || capitalizeStatus(row.status)),
          { base: 228, font: SUB_FONT, pad: 24, extraWidth: 18 },
        ),
        textColumnFloor(rows.map((row) => (approverName(row) ? `by ${approverName(row)}` : '')), {
          base: 228,
          font: NOTE_FONT,
          pad: 24,
        }),
      ),
      width: 228,
    },
    {
      name: 'actions',
      label: 'Actions',
      align: 'right',
      minWidth: 76,
      width: 76,
      headerClasses: 'text-right',
    },
  ]
})

const tableMinWidth = computed(() => resolveFluidColumns(tableColumns.value))

const avatarOf = (name) => avatarFor(props.employeeIndex, name)
function capitalizeStatus(status) {
  if (!status) return 'Unknown'
  return status.charAt(0).toUpperCase() + status.slice(1)
}
const formatAmount = (num) => {
  const value = Number(num || 0)
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
const formatDate = (dateStr) => {
  if (!dateStr) return '—'
  const date = new Date(dateStr)
  if (isNaN(date)) return dateStr
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
const statusPillClass = (status) => {
  if (status === 'pending') return 'status-pill--pending'
  if (status === 'approved') return 'status-pill--approved'
  if (status === 'rejected') return 'status-pill--rejected'
  return 'status-pill--default'
}
</script>

<style scoped src="./requestGrid.css"></style>

<style scoped>
.table-section {
  background: var(--dash-surface);
}
.ca-grid {
  width: 100%;
}

.cell-date {
  white-space: nowrap;
}

.ca-grid :deep(.q-table__bottom) {
  padding: 10px 20px;
  border-top: 1px solid var(--dash-line) !important;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  min-height: unset;
}
</style>
