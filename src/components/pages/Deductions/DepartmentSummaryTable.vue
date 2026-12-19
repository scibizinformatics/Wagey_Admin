<template>
  <ContributionTableSkeleton
    v-if="loading && !rows.length"
    :cols="columns.length"
    label="department contributions"
    wrap-class="dash-page-body"
  />

  <div
    v-else
    ref="scrollEl"
    class="tbl-wrap dash-page-body dash-sticky-table dash-scroll-x--reveal"
    :class="{
      'is-pannable': pannable,
      'is-scrolling': scrolling,
      'is-dragging': dragging,
    }"
    :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
    role="region"
    aria-label="Department contributions"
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
      row-key="department"
      flat
      :loading="loading"
      hide-pagination
      hide-header
      v-model:pagination="pagination"
      :rows-per-page-options="[0]"
      separator="none"
      class="dash-qtable"
    >
      <template v-slot:body="props">
        <q-tr :props="props" class="dash-qtable__row">
          <q-td key="department" :props="props">
            <div class="dept">
              <span class="dash-swatch dept__mark" :style="{ background: markFor(props.row) }" />
              <span class="dept__name">{{ props.row.department }}</span>
            </div>
          </q-td>

          <q-td v-if="showEmployees" key="employee_count" :props="props" class="num">
            {{ num(props.row.employee_count).toLocaleString('en-PH') }}
          </q-td>

          <q-td key="total_contributions_due" :props="props" class="num strong">
            {{ formatCurrency(props.row.total_contributions_due) }}
          </q-td>

          <q-td key="total_deduction" :props="props" class="num">
            {{ formatCurrency(props.row.total_deduction) }}
          </q-td>

          <q-td key="balance" :props="props" class="num">
            <span :class="{ 'is-owed': num(props.row.balance) > 0 }">
              {{ formatCurrency(props.row.balance) }}
            </span>
          </q-td>

          <q-td key="rate" :props="props">
            <ContributionRateBar :pct="pctOf(props.row)" />
          </q-td>

          <q-td key="status" :props="props">
            <StatusPill :status="props.row.status" />
          </q-td>
        </q-tr>
      </template>

      <template v-slot:no-data>
        <div v-if="!loading" class="dash-empty">
          <span class="dash-featured-icon">
            <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_apartment'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ isFiltered ? 'No departments match this search' : 'No department contributions' }}
          </p>
          <p class="dash-empty__sub">
            {{
              isFiltered
                ? 'No department in this period matches what you typed.'
                : 'Nothing has been posted for this month. Try another month or year.'
            }}
          </p>
          <q-btn
            v-if="isFiltered"
            outline
            no-caps
            dense
            size="12px"
            icon="filter_alt_off"
            label="Clear search"
            class="empty-btn"
            @click="$emit('clear-filters')"
          />
        </div>
      </template>
    </q-table>
  </div>
</template>

<script setup>
/**
 * The month, department by department.
 *
 * Two changes beyond the chrome. The status column was a QBadge in raw
 * green/orange/grey; it now uses the shared StatusPill, so a "complete" here
 * reads exactly like a "complete" on payroll or disbursement. And the rate
 * column was a bare "97.30%" — the same figure now carries a bar, since the
 * question being asked of this table is which departments are behind.
 *
 * The API's own `rate` is preferred over deducted ÷ due so the bar agrees with
 * whatever the backend considers the collection rate; the ratio is only computed
 * when `rate` is absent.
 */
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'
import { formatCurrency } from 'src/composables/utils/format'
import { collectedPct, markForName, num } from 'src/composables/utils/contributions'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import StatusPill from '@/components/common/StatusPill.vue'
import ContributionRateBar from '@/components/pages/Deductions/ContributionRateBar.vue'
import ContributionTableSkeleton from '@/components/pages/Deductions/ContributionTableSkeleton.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
})

defineEmits(['clear-filters'])

const $q = useQuasar()

const showEmployees = computed(() => $q.screen.width >= 1280)

// Widths are pixel floors sized to the content; the table scrolls horizontally
// rather than clipping. The first column absorbs spare width.
const grid = computed(() => {
  const cols = [
    {
      name: 'department',
      label: 'Department',
      field: 'department',
      align: 'left',
      minWidth: 240,
      width: 240,
      sortable: true,
    },
  ]

  if (showEmployees.value) {
    cols.push({
      name: 'employee_count',
      label: 'Employees',
      field: 'employee_count',
      align: 'right',
      minWidth: 110,
      width: 110,
      sortable: true,
    })
  }

  cols.push(
    {
      name: 'total_contributions_due',
      label: 'Total due',
      field: 'total_contributions_due',
      align: 'right',
      minWidth: 150,
      width: 150,
      hint: 'Contributions due from this department this month',
      sortable: true,
    },
    {
      name: 'total_deduction',
      label: 'Deducted',
      field: 'total_deduction',
      align: 'right',
      minWidth: 140,
      width: 140,
      hint: 'Amount actually withheld through payroll',
      sortable: true,
    },
    {
      name: 'balance',
      label: 'Balance',
      field: 'balance',
      align: 'right',
      minWidth: 130,
      width: 130,
      hint: 'Still outstanding',
      sortable: true,
    },
    {
      name: 'rate',
      label: 'Collected',
      field: (row) => pctOf(row) ?? -1,
      align: 'left',
      minWidth: 140,
      width: 140,
      hint: 'Deducted as a share of what was due',
      sortable: true,
    },
    {
      name: 'status',
      label: 'Status',
      field: 'status',
      align: 'left',
      minWidth: 120,
      width: 120,
      sortable: true,
    },
  )

  const minWidth = resolveFluidColumns(cols)
  return { columns: cols, minWidth }
})

const columns = computed(() => grid.value.columns)
const tableMinWidth = computed(() => grid.value.minWidth)

const pagination = ref({ rowsPerPage: 0, sortBy: null, descending: false })

function onSort({ sortBy, descending }) {
  pagination.value = { ...pagination.value, sortBy: sortBy || null, descending }
}

function markFor(row) {
  return markForName(row?.department)
}

function pctOf(row) {
  const rate = row?.rate
  if (rate !== null && rate !== undefined && rate !== '') return num(rate)
  return collectedPct(row?.total_deduction, row?.total_contributions_due)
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
} = useStickyTable(() => [props.loading, props.rows.length, showEmployees.value])
</script>

<style scoped>
.tbl-wrap {
  overflow: visible;
  padding: 0 6px;
}

.dept {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.dept__mark {
  width: 3px;
  height: 15px;
  border-radius: var(--dash-r-pill);
}

.dept__name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}

.is-owed {
  font-weight: 600;
  color: var(--dash-warn);
}

.empty-btn {
  margin-top: 6px;
  padding: 0 12px;
  height: 32px;
  border-radius: var(--dash-r-md);
  font-weight: 500;
  color: var(--dash-ink-2);
}

@media (max-width: 1279px) {
  .tbl-wrap {
    padding: 0 2px;
  }
  .dash-qtable :deep(.q-table td) {
    padding: var(--dash-row-y) 9px;
  }
}
</style>
