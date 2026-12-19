<template>
  <div
    ref="scrollEl"
    class="payout-tbl dash-sticky-table dash-scroll-x--reveal dash-page-body"
    :class="{
      'is-pannable': pannable,
      'is-scrolling': scrolling,
      'is-dragging': dragging,
    }"
    :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
    role="region"
    aria-label="Payout groups table"
    @pointerenter="measurePannable"
    @pointerdown.capture="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @scroll.passive.capture="onScroll"
  >
    <!-- First paint, when there is nothing to keep on screen. Built from the
         same `columns` the table renders, so the placeholder shares its column
         edges, labels and alignment. -->
    <TableSkeleton
      v-if="loading"
      :columns="columns"
      :rows="SKELETON_ROWS"
      :min-width="tableMinWidth"
      aria-label="Loading payout groups"
    />

    <!-- Empty. `hide-no-data` was set on the table alongside this markup, and it
         suppresses Quasar's no-data branch outright — so the state was never
         drawn and an empty cutoff showed a header strip over nothing. -->
    <div v-else-if="!rows.length" class="dash-empty">
      <span class="dash-featured-icon">
        <q-icon name="o_payments" size="20px" />
      </span>
      <p class="dash-empty__title">No disbursement runs</p>
      <p class="dash-empty__sub">
        Runs appear here once a cutoff opens and its payout groups are generated.
      </p>
    </div>

    <template v-else>
      <StickyTableHead
        :columns="tableColumns"
        :scroll-left="headerScrollLeft"
        :min-width="tableMinWidth"
        :sort-by="sortBy"
        :descending="descending"
        @update:sort="onSortUpdate"
      />
      <q-table
        :rows="rows"
        :columns="tableColumns"
        :pagination="tablePagination"
        row-key="id"
        flat
        hide-pagination
        hide-header
        class="dash-qtable dash-qtable--flush payout-table"
      >
        <template #body="props">
          <!-- The whole row opens the run. It used to take a click on one specific
               cell, which on a 7-column row meant most of the target did nothing. -->
          <q-tr
          :props="props"
          class="dash-qtable__row dash-qtable__row--clickable run"
          tabindex="0"
          :aria-label="rowLabel(props.row)"
          @click="$emit('view', props.row)"
          @keydown.enter="$emit('view', props.row)"
          @keydown.space.prevent="$emit('view', props.row)"
        >
          <q-td key="group" :props="props">
            <!-- Group and cutoff were two columns saying one thing: which payout
                 this is. They now read as one identity block. -->
            <div class="run__id">
              <span class="run__name">{{ props.row.group }}</span>
              <span class="run__cutoff">{{ props.row.cutoff || '—' }}</span>
            </div>
          </q-td>

          <q-td key="method" :props="props">
            <span class="run__method">
              <q-icon :name="methodIcon(props.row.method)" size="15px" />
              {{ props.row.method || '—' }}
            </span>
          </q-td>

          <q-td key="employees" :props="props" class="col-num">
            <span class="dash-num">{{ props.row.employees ?? '—' }}</span>
          </q-td>

          <!-- The money is the anchor: largest type in the row, tabular so the
               column reads as a column of figures. -->
          <q-td key="netAmount" :props="props" class="col-num">
            <span class="run__amount dash-num">{{ formatPeso(props.row.netAmount) }}</span>
          </q-td>

          <q-td key="progress" :props="props">
            <PayoutProgressStepper
              :group-id="props.row.id"
              :pgi-status="props.row.status"
              :ca-status="props.row.cashAdvanceStatus"
              :group-name="props.row.group"
              :cutoff-name="props.row.cutoff"
              :progress="props.row.progress"
            />
          </q-td>

            <q-td key="open" :props="props" class="col-open">
              <q-icon name="chevron_right" size="18px" class="run__chevron" />
            </q-td>
          </q-tr>
        </template>
      </q-table>
    </template>
  </div>
</template>

<script setup>
/**
 * The disbursement runs table.
 *
 * Went from seven columns to five by merging the pairs that said one thing twice:
 *
 *   Group + Cutoff  ->  one identity cell (name over cutoff)
 *   Status + Progress -> one progress cell (rail over stage name)
 *
 * Status was derived from the progress stage, so the badge and the stepper were
 * two renderings of the same fact — and between them they took roughly 280px, on
 * a table that already did not fit a laptop. A trailing chevron replaces them as
 * the affordance that the row opens.
 */
import { computed, ref } from 'vue'
import TableSkeleton from 'src/components/common/TableSkeleton.vue'
import StickyTableHead from 'src/components/common/StickyTableHead.vue'
import PayoutProgressStepper from 'src/components/pages/Payroll/PayoutProgressStepper.vue'
import { isPayrollPausedByStatus } from 'src/composables/utils/payoutProgress'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
})

defineEmits(['view'])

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

const sortBy = ref('')
const descending = ref(false)

const tablePagination = computed(() => ({
  rowsPerPage: 0,
  sortBy: sortBy.value || null,
  descending: descending.value,
}))

function onSortUpdate(next) {
  sortBy.value = next.sortBy
  descending.value = next.descending
}

/**
 * How many placeholder rows the loading skeleton draws — the list page's default
 * page size, so the placeholder is the height of the table that replaces it. The
 * page owns its page size; this is only the guess made before the first fetch
 * answers, and the card's footer is hidden until then anyway.
 */
const SKELETON_ROWS = 10

/**
 * What the row opens. A payout row usually opens the payroll flow, but a run an
 * active cash advance is holding has all its live work in the advances, and the
 * row-click goes there — `openRun` on the page decides the same way, so the
 * label and the destination cannot drift apart.
 */
function rowLabel(row) {
  return isPayrollPausedByStatus(row.cashAdvanceStatus, row.status)
    ? `Open cash advances for ${row.group}`
    : `Open ${row.group}`
}

// The `columns` prop is gone. Rows are now rendered by an explicit #body slot, so
// a caller-supplied column set would have moved the headers while the cells
// stayed put — a prop that appears to work and does not. The single consumer
// never passed it.
// Widths are pixel floors sized to the content (the full peso amount, the
// five-step progress rail with its stage labels); the table scrolls
// horizontally rather than clipping. `resolveFluidColumns` writes the pixel
// `style` QTable and the detached header both read, and leaves the first
// column flexible so spare width lands there.
const columns = [
  {
    name: 'group',
    label: 'Payout group',
    field: 'group',
    align: 'left',
    sortable: true,
    minWidth: 230,
    width: 230,
  },
  {
    name: 'method',
    label: 'Method',
    field: 'method',
    align: 'left',
    sortable: true,
    minWidth: 150,
    width: 150,
  },
  {
    name: 'employees',
    label: 'Employees',
    field: 'employees',
    align: 'right',
    sortable: true,
    minWidth: 100,
    width: 100,
    headerClasses: 'col-num text-right',
  },
  {
    name: 'netAmount',
    label: 'Net amount',
    field: 'netAmount',
    align: 'right',
    sortable: true,
    minWidth: 150,
    width: 150,
    headerClasses: 'col-num text-right',
  },
  {
    name: 'progress',
    label: 'Progress',
    field: 'status',
    align: 'left',
    minWidth: 360,
    width: 360,
  },
  { name: 'open', label: '', field: 'open', align: 'right', minWidth: 40, width: 40 },
]

const tableColumns = columns
const tableMinWidth = resolveFluidColumns(tableColumns)

const METHOD_ICONS = {
  cash: 'o_payments',
  bank: 'o_account_balance',
  'bank transfer': 'o_account_balance',
  gcash: 'o_smartphone',
  check: 'o_receipt_long',
  cheque: 'o_receipt_long',
}

function methodIcon(method) {
  const key = String(method || '').toLowerCase()
  const hit = Object.keys(METHOD_ICONS).find((k) => key.includes(k))
  return hit ? METHOD_ICONS[hit] : 'o_account_balance_wallet'
}

function formatPeso(value) {
  return `₱${Number(value ?? 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`
}
</script>

<style scoped>
/* Card reset, header strip, row rhythm, hover plate, dividers, the pointer
   cursor and the keyboard focus ring all come from `dash-qtable` in
   src/css/dashboard.scss. The row padding here was 13px against the system's
   11px, which made a payroll row visibly taller than the same row on the
   contributions page. */
.payout-table {
  width: 100%;
}
.payout-table :deep(thead .col-num),
.payout-tbl :deep(.dash-sticky-table__th.col-num) {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

/* ── Identity ── */
.run__id {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

/* The column carries a pixel floor sized to the group name and cutoff (see
   `resolveFluidColumns`), so these never clip. */
.run__name {
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
  white-space: nowrap;
}

.run__cutoff {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Method ── */
.run__method {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  white-space: nowrap;
}
.run__method .q-icon {
  color: var(--dash-ink-4);
  flex-shrink: 0;
}

/* ── Figures ── */
.payout-table :deep(.col-num) {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.run__amount {
  font-size: var(--wg-t-base);
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--dash-ink);
}

/* ── Open affordance ── */
.payout-table :deep(.col-open) {
  text-align: right;
  padding-left: 0 !important;
}

.run__chevron {
  color: var(--dash-n-300);
  transition:
    color var(--dash-fast) var(--dash-ease),
    transform var(--dash-fast) var(--dash-ease);
}
.payout-table :deep(.run:hover) .run__chevron {
  color: var(--dash-accent);
  transform: translateX(2px);
}

@media (max-width: 1279px) {
  .payout-table :deep(.q-table tbody td) {
    padding: 12px 9px;
  }
}
</style>
