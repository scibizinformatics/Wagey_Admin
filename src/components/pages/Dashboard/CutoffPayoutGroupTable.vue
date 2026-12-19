<template>
  <div class="payout">
    <DashSkeleton v-if="loading" variant="table" :rows="6" :columns="6" />

    <!-- The panel this sits in renders the empty state, off the same filter rule
         (composables/utils/cutoffPayoutGroups.js), so this table is never
         mounted with nothing in it. `hide-no-data` stays as the backstop that
         keeps Quasar's own "No data available" strip from ever appearing. -->
    <div
      v-else
      ref="scrollEl"
      class="payout__scroll dash-sticky-table dash-scroll-x--reveal"
      :class="{
        'is-pannable': pannable,
        'is-scrolling': scrolling,
        'is-dragging': dragging,
      }"
      :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
      role="region"
      aria-label="Cutoff payout groups"
      @pointerenter="measurePannable"
      @pointerdown.capture="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @scroll.passive.capture="onScroll"
    >
      <StickyTableHead
        :columns="columns"
        :scroll-left="headerScrollLeft"
        :min-width="tableMinWidth"
        :sort-by="pagination.sortBy || ''"
        :descending="pagination.descending"
        @update:sort="onSort"
      />

      <q-table
        :rows="rows"
        :columns="columns"
        row-key="id"
        flat
        dense
        hide-header
        v-model:pagination="pagination"
        :rows-per-page-options="[5, 10, 15]"
        class="dash-qtable payout__table"
        hide-no-data
        @request="onRequest"
      >
      <template v-slot:body-cell-payout_group="props">
        <q-td :props="props">
          <div class="group">
            <q-icon :name="channelIcon(props.row.disbursement_type)" size="15px" class="group__icon" />
            <div class="group__info">
              <span class="group__name">{{ props.row.payout_group }}</span>
              <span class="group__meta">
                <span class="group__range dash-num">{{ props.row.date_range }}</span>
                <span v-if="isTablet" class="group__channel">· {{ props.row.disbursement_type }}</span>
              </span>
              <span v-if="isCompact" class="group__progress dash-num">
                Reviewed {{ props.row.reviewed ?? 0 }}/{{ props.row.employees ?? 0 }} · Ack
                {{ props.row.acknowledged ?? 0 }}/{{ props.row.employees ?? 0 }}
              </span>
            </div>
          </div>
          <div v-if="props.row.notes?.length" class="group__notes">
            <span v-for="(note, ni) in props.row.notes" :key="ni" class="group__note">{{ note }}</span>
          </div>
        </q-td>
      </template>

      <template v-slot:body-cell-disbursement_type="props">
        <q-td :props="props">
          <span class="channel">
            <q-icon :name="channelIcon(props.row.disbursement_type)" size="14px" />
            {{ props.row.disbursement_type }}
          </span>
        </q-td>
      </template>

      <template v-slot:body-cell-reviewed="props">
        <q-td :props="props">
          <ProgressFraction :done="props.row.reviewed" :total="props.row.employees" />
        </q-td>
      </template>

      <template v-slot:body-cell-acknowledged="props">
        <q-td :props="props">
          <ProgressFraction :done="props.row.acknowledged" :total="props.row.employees" />
        </q-td>
      </template>

      <template v-slot:body-cell-payroll_amount="props">
        <q-td :props="props" class="amount dash-num">{{ fmtAmount(props.row.payroll_amount) }}</q-td>
      </template>

      <template v-slot:body-cell-status="props">
        <q-td :props="props">
          <CutoffStatusBadge :status="props.row.status" />
        </q-td>
      </template>
      </q-table>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useQuasar } from 'quasar'
import { filterCutoffPayoutGroups } from '@/composables/utils/cutoffPayoutGroups'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import CutoffStatusBadge from '@/components/pages/Dashboard/CutoffStatusBadge.vue'
import DashSkeleton from '@/components/pages/Dashboard/DashSkeleton.vue'
import ProgressFraction from '@/components/pages/Dashboard/ProgressFraction.vue'
import { useStickyTable, resolveFluidColumns } from '@/composables/useStickyTable'

const props = defineProps({
  groups: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  fmtCurrency: { type: Function, default: (v) => `₱${Number(v || 0).toLocaleString('en-PH')}` },
  hideCompleted: { type: Boolean, default: false },
  /** Status selected on the stage rail above, or null for all. */
  statusFilter: { type: String, default: null },
})

function fmtAmount(v) {
  return props.fmtCurrency(Number(v))
}

function channelIcon(ch) {
  const map = { Cash: 'payments', Bank: 'account_balance', GCash: 'smartphone' }
  return map[ch] ?? 'payments'
}

const $q = useQuasar()
// Narrower than tablet landscape (a portrait tablet's content box is roughly
// 500px even with the rail open): keep only the three columns a reader scans
// first and fold the channel and progress fractions under the group name.
const isCompact = computed(() => $q.screen.width <= 900)
// Desktop keeps all seven columns only once the panel actually fits them with
// room for the group names. Between the compact and desktop layouts, Channel
// (its icon and name move under the group name) is dropped so the remaining six
// columns keep every header label and the full status chip inside their cells.
const isTablet = computed(() => $q.screen.width > 900 && $q.screen.width < 1366)

const column = (name, label, field, align, className) => ({
  name,
  label,
  field,
  align,
  sortable: true,
  classes: className,
  headerClasses: className,
})

const COLUMN_DEFS = {
  group: column('payout_group', 'Payout group', 'payout_group', 'left', 'col-group'),
  channel: column('disbursement_type', 'Channel', 'disbursement_type', 'left', 'col-channel'),
  employees: column('employees', 'Employees', 'employees', 'right', 'col-num'),
  reviewed: column('reviewed', 'Reviewed', 'reviewed', 'left', 'col-progress'),
  acknowledged: column('acknowledged', 'Acknowledged', 'acknowledged', 'left', 'col-progress'),
  amount: column('payroll_amount', 'Payroll amount', 'payroll_amount', 'right', 'col-amount'),
  status: column('status', 'Status', 'status', 'left', 'col-status'),
}

// Pixel floors, measured against the group cell's date-range line, the header
// labels, the widest channel name and the "Ongoing Cutoff" chip.
// `resolveFluidColumns` hands every pixel above the floor to the group column,
// so the detached header and the fixed-layout body keep identical column edges
// at every panel width while the status cell can never be squeezed narrower
// than its chip and the group cell never folds or spills its range.
const COMPACT_LAYOUT = [
  ['group', 336],
  ['amount', 126],
  ['status', 150],
]
const TABLET_LAYOUT = [
  ['group', 336],
  ['employees', 90],
  ['reviewed', 90],
  ['acknowledged', 114],
  ['amount', 126],
  ['status', 150],
]
const DESKTOP_LAYOUT = [
  ['group', 336],
  ['channel', 128],
  ['employees', 90],
  ['reviewed', 90],
  ['acknowledged', 114],
  ['amount', 126],
  ['status', 150],
]

function buildColumns(layout) {
  // Fresh descriptors per layout: resolveFluidColumns writes `style`,
  // `headerStyle` and `flex` onto the objects it is given.
  const cols = layout.map(([key, minWidth]) => ({ ...COLUMN_DEFS[key], minWidth }))
  return { columns: cols, minWidth: resolveFluidColumns(cols) }
}

const resolvedLayout = computed(() =>
  isCompact.value
    ? buildColumns(COMPACT_LAYOUT)
    : isTablet.value
      ? buildColumns(TABLET_LAYOUT)
      : buildColumns(DESKTOP_LAYOUT),
)

const columns = computed(() => resolvedLayout.value.columns)
const tableMinWidth = computed(() => resolvedLayout.value.minWidth)

const filteredRows = computed(() =>
  filterCutoffPayoutGroups(props.groups, {
    hideCompleted: props.hideCompleted,
    statusFilter: props.statusFilter,
  }),
)

const filteredCount = computed(() => filteredRows.value.length)

const pagination = ref({
  page: 1,
  rowsPerPage: 10,
  sortBy: null,
  descending: false,
  rowsNumber: 0,
})

watch(
  () => props.groups,
  () => {
    pagination.value.page = 1
    pagination.value.rowsNumber = filteredCount.value
  },
  { immediate: true },
)

// Narrowing the list can strand the reader on a page that no longer exists, so
// snap back to the first page whenever a filter changes the row count.
watch(filteredCount, (val) => {
  pagination.value.rowsNumber = val
  const lastPage = Math.max(1, Math.ceil(val / pagination.value.rowsPerPage))
  if (pagination.value.page > lastPage) pagination.value.page = lastPage
})

const rows = computed(() => {
  const start = (pagination.value.page - 1) * pagination.value.rowsPerPage
  return filteredRows.value.slice(start, start + pagination.value.rowsPerPage)
})

function onSort({ sortBy, descending }) {
  pagination.value = {
    ...pagination.value,
    sortBy: sortBy || null,
    descending,
    page: 1,
  }
}

function onRequest(pp) {
  pagination.value = { ...pagination.value, ...pp.pagination }
}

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
} = useStickyTable(() => [props.loading, props.groups, props.hideCompleted, props.statusFilter])
</script>

<style scoped>
.payout {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  padding: 0 var(--dash-pad-x) 4px;
}

.payout__scroll {
  min-width: 0;
  overflow: visible;
}

/* ── Table chrome ──
   Header strip, row rhythm, dividers and hover come from `dash-qtable`. Only
   the border model is this table's own: the panel needs separate borders for
   its own bottom rule to sit under the last row. */
.payout__table :deep(.q-table) {
  border-collapse: separate;
  border-spacing: 0;
}
.payout__table :deep(.q-table tbody tr:hover td) {
  background: var(--dash-hover);
}

/* The panel head's rule sits directly above this header strip, so the column
   labels keep `dash-qtable`'s own top padding rather than the flush variant's
   zero — without it they read as a second line of the panel head. The skeleton
   head takes the same offset so nothing shifts when the rows land. */
.payout :deep(.dash-skeleton__head) {
  padding-top: 13px;
}

.payout__table :deep(.q-table__bottom) {
  border-top: 1px solid var(--dash-line);
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  min-height: 44px;
  padding: 0 4px;
}

/* ── Group cell ── */
.group {
  display: flex;
  align-items: center;
  gap: 9px;
}
.group__icon {
  color: var(--dash-ink-3);
  flex-shrink: 0;
}
.group__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.group__name {
  font-weight: 500;
  color: var(--dash-ink);
  font-size: var(--wg-t-sm);
}
.group__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 4px;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}
.group__range {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}
.group__channel {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}
.group__progress {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}
.group__notes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 6px 0 0 24px;
}
.group__note {
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-warn);
  background: var(--dash-warn-bg);
  border: 1px solid var(--dash-warn-line);
  padding: 1px 7px;
  border-radius: var(--dash-r-xs);
  white-space: nowrap;
}

/* ── Channel cell ── */
.channel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.channel .q-icon {
  color: var(--dash-ink-3);
}

.amount {
  font-weight: 500;
  color: var(--dash-ink);
}

/* The table's own scrollport (`.q-table__middle`) is what actually scrolls on
   QTable, so the visible track is painted there rather than on the wrapper —
   the same treatment as `.dash-scroll-x`, for the widths below the compact
   layout where six columns still overflow. */
.payout__table :deep(.q-table__middle) {
  scrollbar-width: thin;
  scrollbar-color: var(--dash-line-strong) transparent;
}

/* A right gutter inside the scrollport (mirrored on the detached header so both
   grids keep the same content width) gives the last column breathing room at
   the panel edge instead of ending flush against the clip once panned across. */
.payout__scroll :deep(.dash-sticky-table__head),
.payout__table :deep(.q-table__middle) {
  padding-right: 12px;
}
.payout__table :deep(.q-table__middle)::-webkit-scrollbar {
  height: 8px;
}
.payout__table :deep(.q-table__middle)::-webkit-scrollbar-track {
  background: var(--dash-n-50);
  border-top: 1px solid var(--dash-line-soft);
}
.payout__table :deep(.q-table__middle)::-webkit-scrollbar-thumb {
  background: var(--dash-line-strong);
  border-radius: var(--dash-r-pill);
}

</style>
