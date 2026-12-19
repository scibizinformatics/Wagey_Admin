<template>
  <ContributionTableSkeleton
    v-if="loading && !rows.length"
    :cols="columns.length"
    label="employee contributions"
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
    aria-label="Employee contributions"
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
    >
      <template #leading>
        <th class="dash-sticky-table__th" style="width: 44px" aria-hidden="true"></th>
      </template>
    </StickyTableHead>

    <q-table
      :rows="rows"
      :columns="columns"
      row-key="employee_id"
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
        <!-- The whole row is the disclosure, not just the chevron: a reader
             reaching for an employee's figures aims at the figures. Cursor and
             focus ring come from `dash-qtable__row--clickable` in the design
             system, so the two cannot drift apart. -->
        <q-tr
          :props="props"
          class="dash-qtable__row dash-qtable__row--clickable"
          tabindex="0"
          :aria-label="rowLabel(props.row)"
          :aria-expanded="isOpen(props.row)"
          @click="toggle(props.row)"
          @keydown="onRowKey($event, props.row)"
        >
          <q-td auto-width style="width: 44px" class="cell-expand">
            <q-btn
              flat
              dense
              round
              size="sm"
              :icon="isOpen(props.row) ? 'expand_less' : 'expand_more'"
              class="expander"
              :aria-label="isOpen(props.row) ? 'Hide breakdown' : 'Show breakdown'"
              :aria-expanded="isOpen(props.row)"
              @click.stop="toggle(props.row)"
            />
          </q-td>

          <q-td key="employee_name" :props="props">
            <div class="who">
              <!-- A photograph when the name resolves to exactly one roster
                   employee who has one, otherwise initials on that person's
                   identity colour — the same construction as the Card taps,
                   Audit and Access cards tables. The contributions endpoint
                   carries no picture field, so the page decorates each row from
                   the roster; see `avatarFor`. -->
              <q-avatar v-if="avatarOf(props.row).pictureUrl" size="28px" class="who__avatar">
                <img :src="avatarOf(props.row).pictureUrl" :alt="props.row.employee_name" />
              </q-avatar>
              <q-avatar
                v-else
                size="28px"
                class="who__avatar"
                :style="{ background: avatarOf(props.row).color }"
              >
                <span class="who__initials">{{ avatarOf(props.row).initials }}</span>
              </q-avatar>
              <span class="who__name">{{ props.row.employee_name }}</span>
            </div>
          </q-td>

          <q-td v-if="showTotalDue" key="total_contributions_due" :props="props" class="num">
            {{ formatCurrency(props.row.total_contributions_due ?? contributionDueOf(props.row)) }}
          </q-td>

          <q-td key="employee_share_due" :props="props" class="num strong">
            {{ formatCurrency(contributionDueOf(props.row)) }}
          </q-td>

          <q-td key="deducted" :props="props" class="num">
            {{ formatCurrency(contributionDeductedOf(props.row)) }}
          </q-td>

          <q-td key="undeducted" :props="props" class="num">
            <span :class="{ 'is-owed': balanceOf(props.row) > 0 }">
              {{ formatCurrency(contributionBalanceOf(props.row)) }}
            </span>
          </q-td>

          <q-td key="collected" :props="props">
            <ContributionRateBar :pct="pctOf(props.row)" />
          </q-td>

          <q-td v-if="showCases" key="cases" :props="props" class="num">
            {{ num(props.row.no_of_payroll_deduction_cases).toLocaleString('en-PH') }}
          </q-td>
        </q-tr>

        <!-- Per-contribution breakdown for the expanded employee. Built from a
             CSS grid, not a nested <table>: a table inside this one inherits the
             outer cell rules from `.dash-qtable .q-table td`, so its padding and
             hairlines were being set by the parent table rather than by itself. -->
        <q-tr v-if="isOpen(props.row) && openBreakdown" class="brk-row">
          <q-td colspan="100%" class="brk-cell">
            <div class="brk">
              <div class="brk__head">
                <span class="brk__title">Contribution breakdown</span>
                <span v-if="periodLabel" class="brk__period">{{ periodLabel }}</span>
                <span class="brk__spacer" />
                <span class="dash-chip brk__verdict" :class="openBreakdown.chipClass">
                  <q-icon :name="openBreakdown.chipIcon" size="13px" />
                  {{ openBreakdown.verdict }}
                </span>
              </div>

              <div v-if="openBreakdown.items.length" class="brk__card">
                <div class="brk__grid brk__grid--head">
                  <span>Contribution</span>
                  <span class="brk__num">Due</span>
                  <span class="brk__num">Deducted</span>
                  <span class="brk__num">Undeducted</span>
                  <span>Collected</span>
                </div>

                <div v-for="item in openBreakdown.items" :key="item.key" class="brk__grid">
                  <span class="brk__name">
                    <span class="dash-swatch brk__swatch" :style="{ background: item.mark }" />
                    <span class="brk__name-text">{{ item.name }}</span>
                  </span>
                  <span class="brk__num">{{ amountOrDash(item.due) }}</span>
                  <span class="brk__num">{{ amountOrDash(item.deducted) }}</span>
                  <span
                    class="brk__num"
                    :class="
                      item.undeducted == null ? '' : item.undeducted > 0 ? 'is-owed' : 'is-settled'
                    "
                  >
                    {{ amountOrDash(item.undeducted) }}
                  </span>
                  <ContributionRateBar :pct="item.pct" />
                </div>

                <!-- Reconciles to the employee's row above, so the two can be
                     read against each other without adding the column up. -->
                <div class="brk__grid brk__grid--total">
                  <span>All contributions</span>
                  <span class="brk__num">{{ amountOrDash(openBreakdown.due) }}</span>
                  <span class="brk__num">{{ amountOrDash(openBreakdown.deducted) }}</span>
                  <span
                    class="brk__num"
                    :class="
                      openBreakdown.outstanding == null
                        ? ''
                        : openBreakdown.outstanding > 0
                          ? 'is-owed'
                          : 'is-settled'
                    "
                  >
                    {{ amountOrDash(openBreakdown.outstanding) }}
                  </span>
                  <ContributionRateBar :pct="openBreakdown.pct" />
                </div>
              </div>

              <p v-else class="brk__empty">
                <q-icon name="o_info" size="15px" />
                No per-contribution breakdown was returned for this employee.
              </p>
            </div>
          </q-td>
        </q-tr>
      </template>

      <template v-slot:no-data>
        <div v-if="!loading" class="dash-empty">
          <span class="dash-featured-icon">
            <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_person'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ isFiltered ? 'No employees match this search' : 'No employee contributions' }}
          </p>
          <p class="dash-empty__sub">
            {{
              isFiltered
                ? 'Nobody in this period matches what you typed.'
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
 * The month, person by person, with each employee's contributions expandable.
 *
 * The expander was previously keyed on the row's index within the table, so
 * sorting or filtering the list moved the open panel onto whichever employee
 * happened to inherit that position. It is keyed on the employee now.
 *
 * Column staging matches the annual table: the combined employer+employee total
 * drops at 1440 and the deduction-case count at 1280; at 1024px and below the page swaps
 * in the card list.
 *
 * The row is the disclosure. It was the chevron alone, which meant the control
 * announcing the breakdown was a 28px target in the far left of a table eight
 * columns wide — the figures themselves were inert. Activating anywhere on the
 * row now opens it, with Enter and Space on the keyboard; the chevron stays as
 * the sign of what the row does.
 */
import { computed, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { formatCurrency } from 'src/composables/utils/format'
import { avatarFor } from 'src/composables/utils/employee'
import {
  balanceOf,
  collectedPct,
  contributionBalanceOf,
  contributionComponentsOf,
  contributionDeductedOf,
  contributionDueOf,
  deductedOf,
  dueOf,
  markForName,
  num,
} from 'src/composables/utils/contributions'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import ContributionRateBar from '@/components/pages/Deductions/ContributionRateBar.vue'
import ContributionTableSkeleton from '@/components/pages/Deductions/ContributionTableSkeleton.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'

const EXPAND_WIDTH = 44

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
  /** e.g. "August 2026" — named in the expanded panel so the figures have a period. */
  periodLabel: { type: String, default: '' },
  /**
   * Name-indexed employee roster from `buildEmployeeNameIndex`, for the faces.
   * The contributions endpoint names a person and carries no picture, so this is
   * the one thing that can put a photograph against a row. Absent — because the
   * roster is decoration and deliberately fails quietly — every avatar falls
   * back to initials.
   */
  employeeIndex: { type: Object, default: null },
})

defineEmits(['clear-filters'])

const $q = useQuasar()

const showTotalDue = computed(() => $q.screen.width >= 1440)
const showCases = computed(() => $q.screen.width >= 1280)

// Widths are pixel floors sized to the content (avatar + name, currency
// figures, the rate bar and its percentage); the table scrolls horizontally
// rather than clipping. The first data column absorbs spare width.
const grid = computed(() => {
  const cols = [
    {
      name: 'employee_name',
      label: 'Employee',
      field: 'employee_name',
      align: 'left',
      minWidth: employeeColumnFloor(
        props.rows.map((row) => row.employee_name || ''),
        { base: 230, avatar: 28, gap: 10, pad: 24 },
      ),
      sortable: true,
    },
  ]

  if (showTotalDue.value) {
    cols.push({
      name: 'total_contributions_due',
      label: 'Total due',
      field: (row) => row.total_contributions_due ?? contributionDueOf(row),
      align: 'right',
      minWidth: 140,
      width: 140,
      hint: 'Employer and employee share combined',
      sortable: true,
    })
  }

  cols.push(
    {
      name: 'employee_share_due',
      label: 'Employee share',
      field: (row) => contributionDueOf(row),
      align: 'right',
      minWidth: 140,
      width: 140,
      hint: 'The employee’s share of what was due this month',
      sortable: true,
    },
    {
      name: 'deducted',
      label: 'Deducted',
      field: (row) => contributionDeductedOf(row),
      align: 'right',
      minWidth: 130,
      width: 130,
      hint: 'Employee share actually withheld through payroll',
      sortable: true,
    },
    {
      name: 'undeducted',
      label: 'Undeducted',
      field: (row) => contributionBalanceOf(row),
      align: 'right',
      minWidth: 140,
      width: 140,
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

  const minWidth = resolveFluidColumns(cols, EXPAND_WIDTH)
  return { columns: cols, minWidth }
})

const columns = computed(() => grid.value.columns)
const tableMinWidth = computed(() => grid.value.minWidth)

const pagination = ref({ rowsPerPage: 0, sortBy: null, descending: false })

function onSort({ sortBy, descending }) {
  pagination.value = { ...pagination.value, sortBy: sortBy || null, descending }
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
} = useStickyTable(() => [props.loading, props.rows.length, showTotalDue.value, showCases.value])

const openKey = ref(null)

function keyOf(row) {
  return row.employee_id ?? row.employee ?? row.employee_name
}

function isOpen(row) {
  return openKey.value !== null && openKey.value === keyOf(row)
}

function toggle(row) {
  openKey.value = isOpen(row) ? null : keyOf(row)
}

/**
 * Enter and Space, the two keys that activate anything.
 *
 * Handled here rather than with `@keydown.enter.prevent` on the row, because
 * that modifier would call preventDefault on every keypress the row sees and
 * swallow it from the chevron button inside it — the one control in the row
 * that is focusable on its own. The `currentTarget` check is the same guard:
 * Space pressed on the chevron belongs to the chevron.
 */
function onRowKey(event, row) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  if (event.target !== event.currentTarget) return
  event.preventDefault()
  toggle(row)
}

/**
 * What activating a row does, for anyone not looking at it. Without this a
 * screen reader reads the cells and says nothing about the disclosure, which
 * is the entire reason the row is clickable.
 */
function rowLabel(row) {
  const name = row.employee_name || 'this employee'
  return isOpen(row)
    ? `Hide the contribution breakdown for ${name}`
    : `Show the contribution breakdown for ${name}`
}

function avatarOf(row) {
  return avatarFor(props.employeeIndex, row.employee_name)
}

/**
 * A new period is a different set of figures, so an open panel from the previous
 * one should not stay open over the top of it.
 *
 * Watched on the set of employees rather than on `rows` itself. `rows` is a new
 * array every time the page re-decorates it from the roster, so an identity
 * watch would also close a panel the reader had just opened — the contributions
 * and the roster resolve in parallel, and photographs arriving late is not a
 * reason to throw away what they were reading.
 */
watch(
  () => props.rows.map(keyOf).join('|'),
  () => {
    openKey.value = null
  },
)

/**
 * The open employee's breakdown, normalised and totalled once per render rather
 * than re-derived by every cell in the panel. Only one row is ever open, so the
 * open row is resolved from `rows` instead of being threaded out of the body slot.
 *
 * The employee summary tracks deduction at the **month's** level, not per
 * component: its rows are `{ name, amount }` and nothing else. When that is the
 * payload, the per-component deduction columns have nothing to say and the
 * totals come from the row's own aggregates — re-summing absent per-item figures
 * would report 0 outstanding on a month still fully owed.
 */
const openBreakdown = computed(() => {
  if (openKey.value === null) return null
  const row = props.rows.find((r) => keyOf(r) === openKey.value)
  if (!row) return null

  const items = contributionComponentsOf(row).map((item, i) => ({
    key: `${item.name}-${i}`,
    name: item.name,
    mark: markForName(item.name),
    due: item.due,
    deducted: item.deducted,
    undeducted: item.undeducted,
    pct: item.deducted != null && item.due != null ? collectedPct(item.deducted, item.due) : null,
  }))

  const hasPerItemState =
    items.length > 0 && items.every((item) => item.deducted != null || item.undeducted != null)
  const sumOf = (pick) => items.reduce((total, item) => total + (pick(item) ?? 0), 0)

  const due = hasPerItemState ? sumOf((item) => item.due) : contributionDueOf(row)
  const deducted = hasPerItemState ? sumOf((item) => item.deducted) : contributionDeductedOf(row)
  const outstanding = hasPerItemState
    ? sumOf((item) => item.undeducted)
    : contributionBalanceOf(row)

  const owed = outstanding != null && outstanding > 0
  return {
    items,
    due,
    deducted,
    outstanding,
    pct: collectedPct(deducted, due),
    owed,
    verdict: owed
      ? `${formatCurrency(outstanding)} outstanding`
      : outstanding == null
        ? 'Balance not reported'
        : 'Fully collected',
    chipClass: owed ? 'dash-chip--warn' : outstanding == null ? '' : 'dash-chip--good',
    chipIcon: owed ? 'o_pending_actions' : outstanding == null ? 'o_info' : 'o_task_alt',
  }
})

/** A figure, or a dash when the payload did not carry one. */
function amountOrDash(value) {
  return value == null ? '—' : formatCurrency(value)
}

function pctOf(row) {
  return collectedPct(deductedOf(row), dueOf(row))
}
</script>

<style scoped>
.tbl-wrap {
  overflow: visible;
  padding: 0 6px;
}

.cell-expand {
  padding-right: 0 !important;
}

.expander {
  color: var(--dash-ink-4);
}
.expander:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

/* ── Employee ── */
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.who__avatar {
  flex-shrink: 0;
}

.who__initials {
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: #fff;
}

.who__name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}

.is-owed {
  font-weight: 600;
  color: var(--dash-warn);
}

/* ── Expanded breakdown ── */
.brk-row :deep(td),
.brk-cell {
  border-bottom: 1px solid var(--dash-line) !important;
}

/* The expanded region is an inset surface with an accent rail down its left
   edge, aligned under the expander column — so it reads as belonging to the row
   above rather than as a new section that happens to be grey. */
.brk-cell {
  padding: 0 !important;
  background: var(--dash-n-50);
  box-shadow: inset 3px 0 0 var(--dash-accent);
}

.brk {
  padding: 13px 16px 15px 46px;
  animation: brk-in var(--dash-slow) var(--dash-ease);
}

@keyframes brk-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .brk {
    animation: none;
  }
}

.brk__head {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 880px;
  margin-bottom: 9px;
}

.brk__title {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink);
}

.brk__period {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
}
.brk__period::before {
  content: '·';
  margin-right: 7px;
}

.brk__spacer {
  flex: 1;
}

/* The one thing the reader came here to find out — whether anything is still
   owed — stated in words at the top instead of inferred from a column of zeroes. */
.brk__verdict {
  flex-shrink: 0;
}

/* ── Breakdown grid ──
   A grid, not a nested table: see the template comment. Columns are fixed so the
   three peso columns line up with each other, and the name column takes the
   slack. */
.brk__card {
  max-width: 880px;
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  box-shadow: var(--dash-shadow-xs);
  overflow: hidden;
}

.brk__grid {
  display: grid;
  grid-template-columns: minmax(150px, 1.5fr) 116px 116px 116px 138px;
  align-items: center;
  gap: 14px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--dash-line-soft);
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  transition: background var(--dash-fast) var(--dash-ease);
}
.brk__grid:hover:not(.brk__grid--head):not(.brk__grid--total) {
  background: var(--dash-n-25);
}

.brk__grid--head {
  padding: 9px 14px 8px;
  background: var(--dash-n-25);
  border-bottom: 1px solid var(--dash-line);
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.brk__grid--total {
  border-bottom: none;
  border-top: 1px solid var(--dash-line);
  background: var(--dash-n-25);
  font-weight: 600;
  color: var(--dash-ink);
}

.brk__name {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  font-weight: 500;
  color: var(--dash-ink);
}

.brk__swatch {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}

/* Wraps rather than ellipsises: a long contribution name stays fully readable
   inside the breakdown panel. */
.brk__name-text {
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}

.brk__num {
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
  white-space: nowrap;
}

/* A settled line is quiet; only an outstanding one asks for attention. */
.brk__num.is-settled {
  color: var(--dash-ink-4);
}
.brk__num.is-owed {
  font-weight: 600;
  color: var(--dash-warn);
}

.brk__empty {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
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
  .brk {
    padding: 12px 12px 14px 40px;
  }
  /* Laptop: the peso columns give up a few pixels each rather than the whole
     panel picking up a horizontal scrollbar inside the one it already sits in. */
  .brk__grid {
    grid-template-columns: minmax(128px, 1.4fr) 104px 104px 104px 118px;
    gap: 10px;
    padding: 9px 11px;
  }
  .brk__grid--head {
    padding: 9px 11px 8px;
  }
}
</style>
