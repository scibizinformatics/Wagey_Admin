<template>
  <ContributionTableSkeleton
    v-if="loading && !rows.length"
    :cols="columns.length"
    label="annual contributions"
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
    aria-label="Annual contributions"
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
      row-key="month"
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
          <q-td key="month" :props="props" class="strong">
            {{ props.row.month }}
          </q-td>

          <q-td v-if="showEmployees" key="employees" :props="props" class="num">
            {{ num(props.row.employees).toLocaleString('en-PH') }}
          </q-td>

          <q-td v-if="showTotalDue" key="total_contributions_due" :props="props" class="num">
            {{ formatCurrency(props.row.total_contributions_due) }}
          </q-td>

          <q-td key="employee_share_due" :props="props" class="num strong">
            {{ formatCurrency(props.row.total_contribution_due_employee_share) }}
          </q-td>

          <q-td key="deducted" :props="props" class="num">
            {{ formatCurrency(props.row.total_deduction_employee_share) }}
          </q-td>

          <q-td key="undeducted" :props="props" class="num">
            <span :class="{ 'is-owed': balanceOf(props.row) > 0 }">
              {{ formatCurrency(props.row.undeducted_balance_employee_share) }}
            </span>
          </q-td>

          <q-td key="collected" :props="props">
            <ContributionRateBar :pct="pctOf(props.row)" />
          </q-td>

          <q-td v-if="showCases" key="cases" :props="props" class="num">
            {{ num(props.row.no_of_payroll_deduction_cases).toLocaleString('en-PH') }}
          </q-td>
        </q-tr>
      </template>

      <template v-slot:no-data>
        <div v-if="!loading" class="dash-empty">
          <span class="dash-featured-icon">
            <q-icon name="o_calendar_month" size="20px" />
          </span>
          <p class="dash-empty__title">No contributions for this year</p>
          <p class="dash-empty__sub">
            Nothing has been posted for the selected year yet. Pick another year above.
          </p>
        </div>
      </template>
    </q-table>
  </div>
</template>

<script setup>
/**
 * The year, month by month — the widest of the three summaries.
 *
 * Eight columns do not fit a laptop once the nav rail takes its share, so the
 * two that are context rather than the point (headcount, and the combined
 * employer+employee total) drop at 1440 and the deduction-case count at 1280,
 * leaving month / due / deducted / undeducted / collected at every table width.
 * The previous version kept all eight at every size and shrank its own type to
 * 10px to cope. At 1024px and below the page swaps this table for a card list, so nothing
 * here needs to survive a phone.
 */
import { computed, ref } from 'vue'
import { useQuasar } from 'quasar'
import { formatCurrency } from 'src/composables/utils/format'
import {
  balanceOf,
  collectedPct,
  deductedOf,
  dueOf,
  num,
} from 'src/composables/utils/contributions'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import ContributionRateBar from '@/components/pages/Deductions/ContributionRateBar.vue'
import ContributionTableSkeleton from '@/components/pages/Deductions/ContributionTableSkeleton.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
})

const $q = useQuasar()

const showEmployees = computed(() => $q.screen.width >= 1440)
const showTotalDue = computed(() => $q.screen.width >= 1440)
const showCases = computed(() => $q.screen.width >= 1280)

// Widths are pixel floors sized to the content; the table scrolls horizontally
// rather than clipping. The first column absorbs spare width.
const grid = computed(() => {
  const cols = [
    { name: 'month', label: 'Month', field: 'month', align: 'left', minWidth: 150, width: 150 },
  ]

  if (showEmployees.value) {
    cols.push({
      name: 'employees',
      label: 'Employees',
      field: 'employees',
      align: 'right',
      minWidth: 110,
      width: 110,
      sortable: true,
    })
  }

  if (showTotalDue.value) {
    cols.push({
      name: 'total_contributions_due',
      label: 'Total due',
      field: 'total_contributions_due',
      align: 'right',
      minWidth: 150,
      width: 150,
      hint: 'Employer and employee share combined',
      sortable: true,
    })
  }

  cols.push(
    {
      name: 'employee_share_due',
      label: 'Employee share',
      field: 'total_contribution_due_employee_share',
      align: 'right',
      minWidth: 150,
      width: 150,
      hint: 'The employee’s share of what was due this month',
      sortable: true,
    },
    {
      name: 'deducted',
      label: 'Deducted',
      field: 'total_deduction_employee_share',
      align: 'right',
      minWidth: 140,
      width: 140,
      hint: 'Employee share actually withheld through payroll',
      sortable: true,
    },
    {
      name: 'undeducted',
      label: 'Undeducted',
      field: 'undeducted_balance_employee_share',
      align: 'right',
      minWidth: 150,
      width: 150,
      hint: 'Employee share still outstanding',
      sortable: true,
    },
    {
      name: 'collected',
      label: 'Collected',
      field: (row) => collectedPct(deductedOf(row), dueOf(row)) ?? -1,
      align: 'left',
      minWidth: 140,
      width: 140,
      hint: 'Deducted as a share of the employee share due',
      sortable: true,
    },
  )

  if (showCases.value) {
    cols.push({
      name: 'cases',
      label: 'Cases',
      field: 'no_of_payroll_deduction_cases',
      align: 'right',
      minWidth: 90,
      width: 90,
      hint: 'Payroll runs that carried a deduction',
      sortable: true,
    })
  }

  const minWidth = resolveFluidColumns(cols)
  return { columns: cols, minWidth }
})

const columns = computed(() => grid.value.columns)
const tableMinWidth = computed(() => grid.value.minWidth)

const pagination = ref({ rowsPerPage: 0, sortBy: null, descending: false })

function onSort({ sortBy, descending }) {
  pagination.value = { ...pagination.value, sortBy: sortBy || null, descending }
}

function pctOf(row) {
  return collectedPct(deductedOf(row), dueOf(row))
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
} = useStickyTable(() => [props.loading, props.rows.length, showEmployees.value, showTotalDue.value, showCases.value])
</script>

<style scoped>
.tbl-wrap {
  overflow: visible;
  padding: 0 6px;
}

/* An outstanding balance is the one figure on the row a payroll officer has to
   act on, so it carries weight. Amount and colour together, never colour alone. */
.is-owed {
  font-weight: 600;
  color: var(--dash-warn);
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
