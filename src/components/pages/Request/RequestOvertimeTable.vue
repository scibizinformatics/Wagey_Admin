<template>
  <div class="table-section dash-page-body">
    <div class="grid-toolbar grid-toolbar--sub">
      <SearchField
        :model-value="search"
        placeholder="Search employee or reason"
        class="grid-search"
        :suggestions="searchSuggestions"
        @update:model-value="$emit('update:search', $event)"
      />
      <q-select
        :model-value="statusFilter || 'all'"
        @update:model-value="$emit('update:statusFilter', $event)"
        :options="statusOptions"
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
      <!-- Payroll cutoff, from the cutoff instances' own date windows. An
           overtime request is one worked day, so the test is containment where
           the leave tab beside it tests overlap: work done on a cutoff's closing
           day belongs to that cutoff. Hidden when the endpoint answered with
           nothing we can place, for the same reason as the group select above: a
           control that can only ever return an empty queue is worse than no
           control. -->
      <q-select
        v-if="cutoffOptions.length > 1"
        :model-value="cutoffFilter"
        @update:model-value="$emit('update:cutoffFilter', $event)"
        :options="cutoffOptions"
        emit-value
        map-options
        dense
        outlined
        hide-bottom-space
        popup-content-class="dash-popup"
        class="grid-filter grid-filter--wide dash-field"
        aria-label="Filter by cutoff"
      >
        <template v-slot:prepend>
          <q-icon name="o_calendar_today" size="16px" />
        </template>
      </q-select>
      <!-- Sort is a view choice, not a narrowing, so it is not part of the
           empty-state wording. Alphabetical is the default because a reviewer
           works through people; "Newest first" keeps the older date-first
           reading one click away. -->
      <q-select
        :model-value="sortBy"
        @update:model-value="$emit('update:sortBy', $event)"
        :options="sortOptions"
        emit-value
        map-options
        dense
        outlined
        hide-bottom-space
        popup-content-class="dash-popup"
        class="grid-filter dash-field"
        aria-label="Sort overtime requests"
      >
        <template v-slot:prepend>
          <q-icon name="o_sort" size="16px" />
        </template>
      </q-select>
      <div class="grid-footer-info">
        <strong>{{ rows.length }}</strong> {{ rows.length === 1 ? 'request' : 'requests' }}
      </div>
    </div>

    <!-- Loading. Built from the live `otColumns`, so the placeholder shares
         the real table's columns, labels and alignment. -->
    <TableSkeleton
      v-if="loading"
      :columns="otColumns"
      :min-width="TABLE_MIN_WIDTH"
      wrap-class="request-tskel"
    />

    <!-- Empty -->
    <div v-else-if="rows.length === 0" class="grid-empty">
      <div class="grid-empty-icon"><q-icon name="more_time" size="26px" /></div>
      <div class="grid-empty-title">{{ emptyTitle }}</div>
      <div class="grid-empty-text">{{ emptyText }}</div>
    </div>

    <template v-else>
      <!-- Selection is a state, not an outcome, so the band is informational
           rather than the green "everything succeeded" bar of a finished action. -->
      <div v-if="selectedIds.size > 0" class="bulk-actions-bar">
        <span class="bulk-count">{{ selectedIds.size }} selected</span>
        <q-btn
          unelevated
          dense
          no-caps
          icon="check"
          color="positive"
          label="Approve selected"
          :loading="submitting.size > 0"
          @click="$emit('bulk-approve')"
        />
        <q-btn
          unelevated
          dense
          no-caps
          icon="close"
          color="negative"
          label="Reject selected"
          :loading="submitting.size > 0"
          @click="$emit('bulk-reject')"
        />
        <q-btn flat dense no-caps label="Clear" @click="$emit('clear-selection')" />
      </div>

      <!-- Grid -->
      <div
        ref="scrollEl"
        class="grid-scroll dash-sticky-table dash-scroll-x--reveal"
        :class="{
          'is-pannable': pannable,
          'is-scrolling': scrolling,
          'is-dragging': dragging,
        }"
        :style="{ '--dash-grid-min': `${TABLE_MIN_WIDTH}px` }"
        role="region"
        aria-label="Overtime requests table"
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
          :min-width="TABLE_MIN_WIDTH"
        >
          <template #leading>
            <th class="dash-sticky-table__th text-center" :style="{ width: `${SELECT_WIDTH}px` }">
              <q-checkbox
                :model-value="allSelected"
                @update:model-value="$emit('toggle-select-all')"
                :disable="actionableCount === 0"
                dense
                size="xs"
              >
                <q-tooltip v-if="actionableCount">
                  {{ allSelected ? 'Clear selection' : selectAllHint }}
                </q-tooltip>
              </q-checkbox>
            </th>
          </template>
        </StickyTableHead>
        <q-table
          :rows="rows"
          :columns="otColumns"
          row-key="id"
          flat
          class="dash-qtable dash-qtable--flush request-grid overtime-grid"
          hide-pagination
          hide-header
          :rows-per-page-options="[0]"
        >
          <template v-slot:body="props">
            <q-tr
              class="dash-qtable__row grid-row"
              :class="{ 'grid-row--waiting': props.row.actionable }"
              :props="props"
            >
              <q-td key="select" :props="props" class="grid-cell grid-cell--center ot-cell-select">
                <q-checkbox
                  v-if="props.row.actionable"
                  :model-value="selectedIds.has(props.row.id)"
                  @update:model-value="$emit('toggle-selection', props.row.id)"
                  dense
                  size="xs"
                />
              </q-td>

              <q-td key="employeeName" :props="props" class="grid-cell ot-cell-employee">
                <div class="identity">
                  <!-- A face when the name resolves to exactly one roster employee
                       who has one, otherwise the person's initials on their
                       identity colour — the same construction as the Card taps,
                       Audit and Deductions tables. -->
                  <q-avatar
                    v-if="avatarOf(props.row.employeeName).pictureUrl"
                    size="30px"
                    class="identity-avatar"
                  >
                    <img
                      :src="avatarOf(props.row.employeeName).pictureUrl"
                      :alt="props.row.employeeName || 'Employee'"
                    />
                  </q-avatar>
                  <q-avatar
                    v-else
                    size="30px"
                    class="identity-avatar"
                    :style="{ background: avatarOf(props.row.employeeName).color }"
                  >
                    <span class="identity-initials">{{
                      avatarOf(props.row.employeeName).initials
                    }}</span>
                  </q-avatar>
                  <span class="identity-text">
                    <span class="identity-name">{{ props.row.employeeName }}</span>
                    <!-- Rendered only when the backend stamped the request. An
                         empty sub-line still costs the stack's 1px gap, which
                         pushes the name off the avatar's centre line. -->
                    <span v-if="filedLabel(props.row)" class="identity-sub">
                      {{ filedLabel(props.row) }}
                    </span>
                  </span>
                </div>
              </q-td>

              <q-td key="category" :props="props" class="grid-cell ot-cell-category">
                <span v-if="isCtoRow(props.row)" class="cto-badge">
                  CTO
                  <q-tooltip>{{ CTO_CATEGORY_TOOLTIP }}</q-tooltip>
                </span>
                <span v-else class="type-pill">{{ props.row.categoryName }}</span>
              </q-td>

              <q-td key="date" :props="props" class="grid-cell ot-cell-date">
                <span class="stat-num">{{ formatDate(props.row.date) }}</span>
              </q-td>

              <!-- A request the employee has merely *asked* for is still
                   negotiable, so its hours are a field an approver can settle;
                   a `qualified` row is the backend's own arithmetic and stays
                   read-only even though it can still be approved, and a decided
                   row is a fact. Hence `hoursEditable`, which is not the same
                   test as `actionable`.

                   An editable cell prefills from `row.hours`, the claim, because
                   negotiating the claim is the point. A read-only cell renders
                   `displayHours` instead — the figure that applies to this row's
                   status (the settled one on an approval, the qualified one on a
                   qualified row) — because `row.hours` is the claim and printing
                   it beside an "Approved" pill shows a number nobody agreed to. -->
              <q-td key="hours" :props="props" class="grid-cell ot-cell-hours">
                <q-input
                  v-if="props.row.hoursEditable"
                  :model-value="editableHours[props.row.id] ?? props.row.hours"
                  @update:model-value="$emit('update:editable-hours', props.row.id, $event)"
                  @click.stop
                  dense
                  outlined
                  type="number"
                  step="0.01"
                  class="hours-input"
                  :aria-label="'Approved hours for ' + props.row.employeeName"
                />
                <span v-else class="amount">{{ formatHours(props.row.displayHours) }}</span>
              </q-td>

              <q-td key="reason" :props="props" class="grid-cell ot-cell-reason">
                <span class="note" :title="props.row.reason || ''">
                  {{ props.row.reason || '—' }}
                </span>
              </q-td>

              <q-td key="status" :props="props" class="grid-cell ot-cell-status">
                <span :class="['status-pill', statusPillClass(props.row.status)]">
                  {{ props.row.statusLabel }}
                </span>
              </q-td>

              <q-td key="actions" :props="props" class="grid-cell ot-cell-actions">
                <div class="grid-actions">
                  <q-btn
                    flat
                    dense
                    round
                    icon="more_horiz"
                    size="sm"
                    class="grid-action"
                    :loading="submitting.has(props.row.id)"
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
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import SearchField from '@/components/common/SearchField.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import { NOTE_FONT, SUB_FONT, textColumnFloor } from 'src/composables/utils/textColumn'
import RequestRowMenu from './RequestRowMenu.vue'
import { avatarFor } from '@/composables/utils/employee'
import {
  formatOvertimeHours,
  overtimeStatusPillClass,
  CTO_CATEGORY_TOOLTIP,
  isCtoRow,
} from 'src/composables/utils/overtimeRequests'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: Boolean,
  // Name → employee record, to put a face on each row; built once per page and
  // shared by every tab. A name held by two employees resolves to null, so a
  // row draws initials rather than the wrong photo. See `avatarFor`.
  employeeIndex: { type: Object, default: null },
  submitting: { type: Set, default: () => new Set() },
  selectedIds: { type: Set, default: () => new Set() },
  editableHours: { type: Object, default: () => ({}) },
  statusFilter: { type: String, default: 'all' },
  search: { type: String, default: '' },
  // Null is "all groups"; ids arrive from the payroll-groups endpoint, which
  // numbers them, but a string id would compare just as well.
  payrollGroupFilter: { type: [Number, String], default: null },
  payrollGroupOptions: { type: Array, default: () => [] },
  // Which payroll cutoff to narrow to, as the key `leaveCutoffs.js` builds:
  // `id:<id>` where the instance carries an id, `name:<name>@<first day>` when it
  // does not. Null is "all cutoffs", which is also why the empty-options case can
  // never be selected: the select is not rendered without a real option.
  cutoffFilter: { type: String, default: null },
  // Already prefixed with its "All cutoffs" entry by `buildLeaveCutoffOptions`,
  // so this component adds nothing to the list it is handed.
  cutoffOptions: { type: Array, default: () => [] },
  // 'A-Z' | 'Newest' — RequestPage owns the comparator; this only reports the
  // reader's choice. Alphabetical is the default the queue opens on.
  sortBy: { type: String, default: 'A-Z' },
})

defineEmits([
  'update:statusFilter',
  'update:search',
  'update:payrollGroupFilter',
  'update:cutoffFilter',
  'update:sortBy',
  'update:editable-hours',
  'toggle-selection',
  'toggle-select-all',
  'clear-selection',
  'view-details',
  'approve',
  'reject',
  'bulk-approve',
  'bulk-reject',
])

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
const statusOptions = [
  { label: 'All statuses', value: 'all' },
  { label: 'Requested', value: 'requested' },
  { label: 'Qualified', value: 'qualified' },
  { label: 'Unqualified', value: 'unqualified' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
]

const payrollGroupSelectOptions = computed(() => [
  { label: 'All payout groups', value: null },
  ...props.payrollGroupOptions,
])

// Values stay 'A-Z' | 'Newest' — RequestPage's comparator checks those exact
// strings. Only the visible labels are spelled out, since the 34px field has no
// room for a stacked label.
const sortOptions = [
  { label: 'Name A–Z', value: 'A-Z' },
  { label: 'Newest first', value: 'Newest' },
]

const SELECT_WIDTH = 44

// Widths are pixel floors sized to the content (the full reason, the category
// pill and status pill + flag); the table scrolls horizontally rather than
// clipping. The first data column absorbs spare width.
// The employee column is measured from the full request list rather than the
// rows present at setup: `rows` arrives after the first fetch and shrinks under
// the status/search filters. A computed descriptor keeps the floor tied to the
// loaded data so a long name widens the column instead of spilling into
// Category.
// Free-text cells (Reason, Category) are one line; the Reason column is capped
// at a fixed ceiling (see `max` below) so a single very long reason cannot blow
// the grid out, and its cell clamps with an ellipsis (full text on the title).
// Category still measures the widest value so a long name never paints over
// Date. Measuring the whole list (not the filtered rows) keeps sorting and
// filters from reflowing the columns.
const tableColumns = computed(() => {
  const rows = props.rows || []
  return [
    {
      name: 'employeeName',
      label: 'Employee',
      field: 'employeeName',
      align: 'left',
      minWidth: employeeColumnFloor(
        rows.map((row) => row.employeeName || ''),
        {
          base: 220,
          avatar: 30,
          gap: 10,
          pad: 24,
          sub: rows.map((row) => filedLabel(row) || ''),
        },
      ),
      width: 220,
    },
    {
      name: 'category',
      label: 'Category',
      field: 'categoryName',
      align: 'left',
      // The pill adds 8px padding a side plus a 1px border; CTO is its own badge.
      minWidth: textColumnFloor(
        rows.map((row) => (isCtoRow(row) ? 'CTO' : row.categoryName || '')),
        { base: 190, font: SUB_FONT, pad: 24, extraWidth: 18 },
      ),
      width: 190,
    },
    { name: 'date', label: 'Date', field: 'date', align: 'left', minWidth: 130, width: 130 },
    // `displayHours`, not `hours`: the field is the column's declared data
    // source, and `hours` is the claim. The body slot renders `displayHours`
    // today and sorting is off, so this is inert — but leaving it pointing at the
    // claim is exactly the latent bug that comes back the moment someone enables
    // sorting on this column.
    {
      name: 'hours',
      label: 'Hours',
      field: 'displayHours',
      align: 'left',
      minWidth: 130,
      width: 130,
    },
    {
      name: 'reason',
      label: 'Reason',
      field: 'reason',
      align: 'left',
      minWidth: textColumnFloor(
        rows.map((row) => row.reason || '—'),
        { base: 220, font: NOTE_FONT, pad: 24, max: 360 },
      ),
      width: 220,
    },
    {
      name: 'status',
      label: 'Status',
      field: 'status',
      align: 'left',
      // Overtime has no "Rejection recommended" chip beside the pill, so the
      // floor is the widest status label plus pill chrome, not the 228px the
      // chip-bearing queues need.
      minWidth: textColumnFloor(
        rows.map((row) => row.statusLabel || '—'),
        { base: 120, font: SUB_FONT, pad: 24, extraWidth: 18 },
      ),
      width: 120,
    },
    { name: 'actions', label: 'Actions', field: 'actions', align: 'right', minWidth: 76, width: 76 },
  ]
})

const TABLE_MIN_WIDTH = computed(() => resolveFluidColumns(tableColumns.value, SELECT_WIDTH))

const otColumns = computed(() => [
  {
    name: 'select',
    label: '',
    field: '',
    align: 'center',
    width: SELECT_WIDTH,
    minWidth: SELECT_WIDTH,
    style: `width: ${SELECT_WIDTH}px`,
    headerStyle: `width: ${SELECT_WIDTH}px`,
  },
  ...tableColumns.value,
])

// The row's own actions, in the order a reviewer works through them. The menu
// emits the event name back, so the keys are the events this table already
// declares and no extra mapping layer sits in between.
const rowActions = (row) => {
  const actions = [{ key: 'view-details', label: 'View details', icon: 'o_visibility' }]
  if (row.actionable) {
    actions.push(
      { key: 'approve', label: 'Approve', icon: 'o_check_circle', tone: 'good' },
      { key: 'reject', label: 'Reject', icon: 'o_cancel', tone: 'danger' },
    )
  }
  return actions
}

const actionableCount = computed(() => props.rows.filter((row) => row.actionable).length)

const selectAllHint = computed(() => `Select all ${actionableCount.value} awaiting a decision`)

const allSelected = computed(
  () =>
    actionableCount.value > 0 &&
    props.rows.every((row) => !row.actionable || props.selectedIds.has(row.id)),
)

const isNarrowed = computed(
  () =>
    (!!props.statusFilter && props.statusFilter !== 'all') ||
    !!(props.search || '').trim() ||
    props.payrollGroupFilter !== null ||
    props.cutoffFilter !== null,
)

const emptyTitle = computed(() =>
  isNarrowed.value ? 'No requests match your filters' : 'No overtime requests',
)
// Names only the controls actually in use: the payout-group select is hidden for
// a company with no groups set up, and the cutoff select for one with no cutoff
// we can place, so a fixed sentence listing all four would point at a field that
// isn't on screen.
const emptyText = computed(() => {
  if (!isNarrowed.value) return 'Overtime logged by employees lands here for review.'
  const parts = []
  if ((props.search || '').trim()) parts.push('clearing the search')
  if (props.statusFilter && props.statusFilter !== 'all') {
    parts.push('switching back to All statuses')
  }
  if (props.payrollGroupFilter !== null) parts.push('switching back to All payout groups')
  if (props.cutoffFilter !== null) parts.push('switching back to All cutoffs')
  const list =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}` : parts[0]
  return `Try ${list} to see every request in this queue.`
})

const avatarOf = (name) => avatarFor(props.employeeIndex, name)
const formatDate = (dateString) => {
  if (!dateString) return 'N/A'
  const date = new Date(dateString)
  if (isNaN(date)) return dateString
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
// The sub-line under a name says when the request arrived, which is what tells
// an approver how long a row has been waiting. It is worded "Filed …" so it
// cannot be read as a second copy of the Date column, which is the date the
// overtime was worked. Rows the backend never stamped get no sub-line at all.
const filedLabel = (row) => {
  if (!row?.submittedDate) return ''
  const date = new Date(row.submittedDate)
  if (isNaN(date)) return ''
  return `Filed ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
}
const formatHours = formatOvertimeHours
const statusPillClass = overtimeStatusPillClass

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
} = useStickyTable(() => [props.loading, props.rows.length])
</script>

<style scoped src="./requestGrid.css"></style>

<style scoped>
.table-section {
  background: var(--dash-surface);
}
/* Selection is a state, not an outcome — an informational band, rather than
   the green "everything succeeded" bar a finished action would earn. */
.bulk-actions-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  /* Sits between the toolbar and the header row, so it keeps the toolbar's own
     14px gutter rather than the wider page one. */
  margin: 10px 14px;
  background: var(--dash-info-bg);
  border: 1px solid var(--dash-info-line);
  border-radius: var(--dash-r-md);
  flex-wrap: wrap;
}
.bulk-count {
  margin-right: 2px;
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-info);
  font-variant-numeric: tabular-nums;
}
.bulk-actions-bar :deep(.q-btn) {
  height: 28px;
  min-height: 28px;
  padding: 0 10px;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  border-radius: var(--dash-r-sm);
}
/* Column widths live on the column definitions (minWidth), so the detached
   header, body and skeleton all share one source. */
/* An acronym, so it keeps its capitals — but not the extra tracking and 700
   weight that turned it into a shout inside a 13px cell. It stands alone in the
   category cell now, so it carries no offset from whatever sits beside it, and
   it is the only category that is an acronym, so only it explains itself. */
.cto-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 5px;
  border-radius: var(--dash-r-xs);
  background: var(--dash-info-bg);
  border: 1px solid var(--dash-info-line);
  color: var(--dash-info);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  line-height: 15px;
  cursor: help;
}
.hours-input {
  max-width: 84px;
}
.hours-input :deep(.q-field__control) {
  height: 30px;
  min-height: 30px;
  padding: 0 8px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-surface);
}
.hours-input :deep(.q-field__native) {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  text-align: center;
  font-variant-numeric: tabular-nums;
}


</style>
