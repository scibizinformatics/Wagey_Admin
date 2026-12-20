<template>
  <div class="table-section">
    <div class="grid-toolbar grid-toolbar--sub">
      <SearchField
        :model-value="search"
        placeholder="Search employee"
        class="grid-search"
        :suggestions="searchSuggestions"
        @update:model-value="$emit('update:search', $event)"
      />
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
        aria-label="Sort swap requests"
      >
        <template v-slot:prepend>
          <q-icon name="o_swap_vert" size="16px" />
        </template>
      </q-select>
      <div class="grid-footer-info">
        <strong>{{ totalRecords }}</strong> {{ totalRecords === 1 ? 'request' : 'requests' }}
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="grid-loading">
      <q-spinner size="32px" color="primary" :thickness="4" />
      <div class="grid-loading-text">Loading swap requests</div>
    </div>

    <!-- Empty -->
    <div v-else-if="rows.length === 0" class="grid-empty">
      <div class="grid-empty-icon"><q-icon name="swap_horiz" size="26px" /></div>
      <div class="grid-empty-title">No swap requests</div>
      <div class="grid-empty-text">
        When employees ask to trade shifts, their requests appear here for approval.
      </div>
    </div>

    <!-- Grid -->
    <template v-else>
      <div
        ref="scrollEl"
        class="grid-scroll dash-sticky-table dash-scroll-x--reveal"
        :class="{
          'is-pannable': pannable,
          'is-scrolling': scrolling,
          'is-dragging': dragging,
        }"
        :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
        role="region"
        aria-label="Swap requests table"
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
          class="dash-qtable dash-qtable--flush request-grid swap-grid"
          hide-pagination
          hide-header
          :rows-per-page-options="[0]"
        >
          <template v-slot:body="props">
            <q-tr
              class="dash-qtable__row grid-row"
              :class="{ 'grid-row--waiting': isPendingApproval(props.row) }"
            >
              <q-td key="requested_by" :props="props" class="grid-cell cell-requester">
                <div class="identity">
                  <!-- A face when the name resolves to exactly one roster employee
                       who has one, otherwise the person's initials on their
                       identity colour — the same construction as the Card taps,
                       Audit and Deductions tables. -->
                  <q-avatar
                    v-if="avatarOf(props.row.requested_by_name).pictureUrl"
                    size="30px"
                    class="identity-avatar"
                  >
                    <img
                      :src="avatarOf(props.row.requested_by_name).pictureUrl"
                      :alt="props.row.requested_by_name || 'Employee'"
                    />
                  </q-avatar>
                  <q-avatar
                    v-else
                    size="30px"
                    class="identity-avatar"
                    :style="{ background: avatarOf(props.row.requested_by_name).color }"
                  >
                    <span class="identity-initials">{{
                      avatarOf(props.row.requested_by_name).initials
                    }}</span>
                  </q-avatar>
                  <span class="identity-text">
                    <span class="identity-name">{{
                      props.row.requested_by_name || 'Unknown employee'
                    }}</span>
                    <span class="identity-sub">{{ props.row.requested_at_label || EM_DASH }}</span>
                  </span>
                </div>
              </q-td>

              <q-td key="employees" :props="props" class="grid-cell cell-employees">
                <div class="swap-pair">
                  <!-- The swap's two participants carry the same name→photo
                       resolution as the requester, so both faces show whoever
                       really trades. -->
                  <span class="swap-person">
                    <q-avatar
                      v-if="avatarOf(props.row.from_employee_name).pictureUrl"
                      size="22px"
                      class="identity-avatar"
                    >
                      <img
                        :src="avatarOf(props.row.from_employee_name).pictureUrl"
                        :alt="props.row.from_employee_name || EMPLOYEE_ALT"
                      />
                    </q-avatar>
                    <q-avatar
                      v-else
                      size="22px"
                      class="identity-avatar"
                      :style="{ background: avatarOf(props.row.from_employee_name).color }"
                    >
                      <span class="identity-initials">{{
                        avatarOf(props.row.from_employee_name).initials
                      }}</span>
                    </q-avatar>
                    <span class="swap-name swap-from">{{ props.row.from_employee_name || EM_DASH }}</span>
                  </span>
                  <span class="swap-arrow">
                    <q-icon name="south" size="12px" />
                  </span>
                  <span class="swap-person">
                    <q-avatar
                      v-if="avatarOf(props.row.to_employee_name).pictureUrl"
                      size="22px"
                      class="identity-avatar"
                    >
                      <img
                        :src="avatarOf(props.row.to_employee_name).pictureUrl"
                        :alt="props.row.to_employee_name || EMPLOYEE_ALT"
                      />
                    </q-avatar>
                    <q-avatar
                      v-else
                      size="22px"
                      class="identity-avatar"
                      :style="{ background: avatarOf(props.row.to_employee_name).color }"
                    >
                      <span class="identity-initials">{{
                        avatarOf(props.row.to_employee_name).initials
                      }}</span>
                    </q-avatar>
                    <span class="swap-name swap-to">{{ props.row.to_employee_name || EM_DASH }}</span>
                  </span>
                </div>
              </q-td>

              <q-td key="move" :props="props" class="grid-cell cell-move">
                <div class="range">
                  <span>{{ props.row.original_date_label || EM_DASH }}</span>
                  <span class="range-sep">&rarr;</span>
                  <span>{{ props.row.new_date_label || EM_DASH }}</span>
                </div>
                <!-- Only shown when the payload actually names a shift; a row of
                     two em dashes says nothing and just crowds the date above. -->
                <div
                  v-if="props.row.original_shift_label || props.row.new_shift_label"
                  class="range-meta"
                >
                  {{ props.row.original_shift_label || EM_DASH }}
                  &rarr;
                  {{ props.row.new_shift_label || EM_DASH }}
                </div>
              </q-td>

              <q-td key="status" :props="props" class="grid-cell cell-status">
                <span :class="['status-pill', `status-pill--${props.row.status_tone}`]">
                  {{ props.row.status_label }}
                </span>
                <div
                  v-if="isPendingApproval(props.row)"
                  :class="['status-note', { 'status-note--ready': canAdminApprove(props.row) }]"
                >
                  {{ getApprovalProgressText(props.row) }}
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
                    :loading="isBusy(props.row)"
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

      <div class="grid-footer">
        <div class="grid-footer-info">
          Showing <strong>{{ rows.length }}</strong> of <strong>{{ totalRecords }}</strong> requests
        </div>
        <q-pagination
          :model-value="pagination.page"
          @update:model-value="$emit('update:pagination', { ...pagination, page: $event })"
          :max="Math.ceil(totalRecords / pagination.rowsPerPage) || 1"
          :max-pages="6"
          direction-links
          boundary-links
          flat
          color="grey-7"
          active-color="primary"
          class="grid-pagination"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import SearchField from '@/components/common/SearchField.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { EM_DASH } from 'src/composables/utils/swapRequests'
import { avatarFor } from 'src/composables/utils/employee'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import { NOTE_FONT, SUB_FONT, textColumnFloor } from 'src/composables/utils/textColumn'
import RequestRowMenu from './RequestRowMenu.vue'

const EMPLOYEE_ALT = 'Employee'

const props = defineProps({
  rows: Array,
  loading: Boolean,
  // Name → employee record, to put a face on each row; built once per page and
  // shared by every tab. A name held by two employees resolves to null, so a
  // row draws initials rather than the wrong photo. See `avatarFor`.
  employeeIndex: { type: Object, default: null },
  sortBy: String,
  processingId: [String, Number],
  pagination: Object,
  totalRecords: Number,
  search: String,
})
defineEmits(['update:sortBy', 'update:pagination', 'update:search', 'view', 'approve', 'reject'])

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
} = useStickyTable(() => [
  props.loading,
  props.rows.length,
  props.sortBy,
  props.pagination?.page,
])

// Values stay 'Newest' | 'Oldest' | 'Status' — RequestPage's sort compares
// against those exact strings. Only the visible labels are spelled out, since
// the 34px field has no room for a stacked label.
const sortOptions = [
  { label: 'Newest first', value: 'Newest' },
  { label: 'Oldest first', value: 'Oldest' },
  { label: 'By status', value: 'Status' },
]

// Original/new date are merged into one "Shift moved" column and the submitted
// timestamp rides under the requester name, so the grid fits the content column
// without horizontal cut-off. Full per-field detail is in RequestSwapViewModal.
// Widths are pixel floors sized to the content (two names with avatars, the
// full "date → date" move on one line, the status pill + flag); the table
// scrolls horizontally rather than clipping. The first column absorbs spare
// width.
// The employee floors are measured from the full row list rather than the rows
// present at setup: `rows` arrives after the first fetch and shrinks under the
// status/search filters, so a computed descriptor keeps the floors tied to the
// loaded data.
// The status cell stacks the pill over the approval-progress note, and the
// "Shift moved" cell stacks the date move over the shift labels; both are
// free text painted on one line with no clipping, so their floors are measured
// from the loaded list (which keeps sorting and filters from reflowing them).
const columns = computed(() => {
  const rows = props.rows || []
  return [
    {
      name: 'requested_by',
      label: 'Requested by',
      field: 'requested_by_name',
      align: 'left',
      minWidth: employeeColumnFloor(
        rows.map((row) => row.requested_by_name || ''),
        {
          base: 220,
          avatar: 30,
          gap: 10,
          pad: 24,
          sub: rows.map((row) => row.requested_at_label || ''),
        },
      ),
      width: 220,
    },
    {
      name: 'employees',
      label: 'Employees',
      field: 'from_employee_name',
      align: 'left',
      // Both participants stack vertically (22px avatar + 6px gap + name), so
      // the widest one sets the floor; the old 210px let a long name spill.
      minWidth: Math.max(
        210,
        ...rows.map((row) =>
          employeeColumnFloor([row.from_employee_name || '', row.to_employee_name || ''], {
            avatar: 22,
            gap: 6,
            pad: 24,
          }),
        ),
      ),
      width: 210,
    },
    {
      name: 'move',
      label: 'Shift moved',
      field: 'original_date_label',
      align: 'left',
      minWidth: textColumnFloor(
        rows.map((row) => `${row.original_date_label || EM_DASH} → ${row.new_date_label || EM_DASH}`),
        {
          base: 260,
          font: NOTE_FONT,
          pad: 24,
          stack: rows.map((row) =>
            row.original_shift_label || row.new_shift_label
              ? `${row.original_shift_label || EM_DASH} → ${row.new_shift_label || EM_DASH}`
              : '',
          ),
        },
      ),
      width: 260,
    },
    {
      name: 'status',
      label: 'Status',
      field: 'status_label',
      align: 'left',
      minWidth: Math.max(
        textColumnFloor(
          rows.map((row) => row.status_label || '—'),
          { base: 228, font: SUB_FONT, pad: 24, extraWidth: 18 },
        ),
        textColumnFloor(
          rows.map((row) => (isPendingApproval(row) ? getApprovalProgressText(row) : '')),
          { base: 228, font: NOTE_FONT, pad: 24 },
        ),
      ),
      width: 228,
    },
    {
      name: 'actions',
      label: 'Actions',
      field: 'actions',
      align: 'right',
      minWidth: 76,
      width: 76,
      headerClasses: 'text-right',
    },
  ]
})

const tableColumns = computed(() => columns.value)
const tableMinWidth = computed(() => resolveFluidColumns(tableColumns.value))

const avatarOf = (name) => avatarFor(props.employeeIndex, name)
// Dates, names, shift labels and status wording are resolved once in
// composables/utils/swapRequests.js and arrive on the row as *_label fields, so
// the grid never has to interpret a raw payload value itself.
const isPendingApproval = (request) => {
  if (!request) return false
  return request.status === 'pending' || request.status === 'to_employee_approved'
}
const canAdminApprove = (request) => {
  if (!request) return false
  return isPendingApproval(request) && request.to_employee_approved === true
}
const getApprovalProgressText = (request) => {
  if (canAdminApprove(request)) return 'Ready for your approval'
  return request?.to_employee_name
    ? `Waiting for ${request.to_employee_name}`
    : 'Waiting for the other employee'
}

// The row's own actions. A swap the other employee has not accepted yet is not
// the admin's to approve, so Approve stays in the menu but is unavailable and
// carries the reason — an item that vanishes tells the reviewer nothing about
// why, and rejecting is still allowed at that point.
const rowActions = (row) => {
  const actions = [{ key: 'view', label: 'View details', icon: 'o_visibility' }]
  if (isPendingApproval(row)) {
    const ready = canAdminApprove(row)
    actions.push(
      {
        key: 'approve',
        label: 'Approve',
        icon: 'o_check_circle',
        tone: 'good',
        disabled: !ready,
        caption: ready ? '' : getApprovalProgressText(row),
      },
      { key: 'reject', label: 'Reject', icon: 'o_cancel', tone: 'danger' },
    )
  }
  return actions
}

// The spinner moved from the individual approve/reject buttons onto the trigger,
// which is the only control still on the row once the menu has closed.
const isBusy = (row) =>
  props.processingId === `approve-${row.id}` || props.processingId === `reject-${row.id}`
</script>

<style scoped src="./requestGrid.css"></style>

<style scoped>
.table-section {
  background: var(--dash-surface);
}
.swap-grid {
  width: 100%;
}

/* Column widths live on the column definitions (minWidth), so the detached
   header and body share one source. */

.swap-pair {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.swap-person {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.swap-person .identity-avatar {
  border: none;
}
.swap-name {
  white-space: nowrap;
}
.swap-from {
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
}
.swap-arrow {
  display: flex;
  align-items: center;
  padding-left: 14px;
  color: var(--dash-n-300);
  line-height: 1;
}
.swap-to {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}

.grid-pagination :deep(.q-btn) {
  min-width: 30px;
  min-height: 30px;
  border-radius: 8px;
  font-size: var(--wg-t-xs);
  font-weight: 600;
}

@media (max-width: 1024px) {
  .grid-footer {
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
}
</style>
