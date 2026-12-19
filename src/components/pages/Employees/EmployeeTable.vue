<template>
  <div
    ref="scrollEl"
    class="emp-table-wrap dash-sticky-table dash-scroll-x--reveal dash-page-body"
    :class="{
      'is-pannable': pannable,
      'is-scrolling': scrolling,
      'is-dragging': dragging,
    }"
    :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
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
    >
      <template #leading>
        <th class="dash-sticky-table__th emp-table__select-th" :style="{ width: `${SELECT_WIDTH}px` }">
          <q-checkbox
            :model-value="allSelected"
            :indeterminate="someSelected"
            size="xs"
            aria-label="Select all on this page"
            @update:model-value="
              () => $emit('update:selected', selected.length > 0 ? [] : [...employees])
            "
          />
        </th>
      </template>
    </StickyTableHead>

    <q-table
      :rows="employees"
      :columns="columns"
      row-key="id"
      flat
      :loading="loading"
      class="dash-qtable emp-table"
      hide-pagination
      hide-header
      :rows-per-page-options="[0]"
      selection="multiple"
      :selected="selected"
      @update:selected="(val) => $emit('update:selected', val)"
    >
      <template v-slot:body="props">
        <q-tr
          class="dash-qtable__row emp-table__row"
          :class="{ 'dash-qtable__row--muted': statusCategory(props.row) === 'separated' }"
        >
          <q-td class="emp-table__td" :style="{ width: `${SELECT_WIDTH}px` }">
            <q-checkbox
              v-model="props.selected"
              :val="props.row"
              size="xs"
              :aria-label="`Select ${getFullName(props.row)}`"
            />
          </q-td>

          <!-- Identity: name with its role beside it, email beneath. Role used to
               own a whole column; folding it in here is what freed the width the
               table needed to stop scrolling on a 1024px laptop. -->
          <q-td key="name" :props="props" class="emp-table__td">
            <div class="who">
              <q-avatar
                v-if="props.row.user?.picture_url"
                size="34px"
                class="who__avatar"
                @click="$emit('view-photo', props.row)"
              >
                <img :src="props.row.user.picture_url" :alt="getFullName(props.row)" />
              </q-avatar>
              <q-avatar
                v-else
                size="34px"
                class="who__avatar"
                :style="{ background: getAvatarColor(getFullName(props.row)) }"
                @click="$emit('view-photo', props.row)"
              >
                <span class="who__initials">{{ getInitials(getFullName(props.row)) }}</span>
              </q-avatar>

              <div class="who__block">
                <div class="who__line">
                  <!-- The name is the row's primary action. Reaching details via
                       the ⋯ menu only was two clicks for the most common intent. -->
                  <button type="button" class="who__name" @click="$emit('view', props.row)">
                    {{ getFullName(props.row) }}
                  </button>
                  <span class="who__role">{{ getRole(props.row) }}</span>
                </div>
                <a :href="`mailto:${getEmail(props.row)}`" class="who__email">
                  {{ getEmail(props.row) }}
                </a>
              </div>
            </div>
          </q-td>

          <q-td key="status" :props="props" class="emp-table__td">
            <span class="dash-chip" :class="statusChipClass(props.row)">
              <span class="dash-chip__dot" />
              {{ statusLabel(props.row) }}
            </span>
          </q-td>

          <q-td
            v-for="lt in visibleLeaveTypes"
            :key="`leave_${lt.id}`"
            :props="props"
            class="emp-table__td emp-table__td--num"
          >
            <q-skeleton
              v-if="isLoadingBalance(props.row)"
              type="text"
              width="30px"
              height="14px"
              class="cell-skel"
            />
            <span v-else class="dash-num">{{ getLeaveBalanceForType(props.row, lt.id) }}</span>
          </q-td>

          <q-td key="ctoBalance" :props="props" class="emp-table__td emp-table__td--num">
            <q-skeleton
              v-if="isLoadingBalance(props.row)"
              type="text"
              width="30px"
              height="14px"
              class="cell-skel"
            />
            <button
              v-else
              type="button"
              class="figure-link"
              :aria-label="`View CTO transactions for ${getFullName(props.row)}`"
              @click="$emit('view-cto-transactions', props.row)"
            >
              <span class="dash-num figure-link__amount">{{ getCtoBalance(props.row) }}</span>
              <q-tooltip :delay="400">View CTO transactions</q-tooltip>
            </button>
          </q-td>

          <q-td key="contract" :props="props" class="emp-table__td">
            <q-skeleton
              v-if="isLoadingContract(props.row)"
              type="text"
              width="54px"
              height="14px"
              class="cell-skel"
            />
            <span
              v-else
              class="dash-chip contract"
              :class="hasContract(props.row, contracts, companyId) ? 'dash-chip--info' : ''"
            >
              {{ getContract(props.row, contracts, companyId) }}
            </span>
          </q-td>

          <q-td key="actions" :props="props" class="emp-table__td emp-table__td--actions">
            <q-btn flat round dense icon="more_horiz" size="12px" class="row-btn">
              <EmployeeRowMenu
                :employee="props.row"
                :has-contract="hasContract(props.row, contracts, companyId)"
                :status-lookup="statusLookup"
                @view="$emit('view', props.row)"
                @edit="$emit('edit', props.row)"
                @assign="$emit('assign', props.row)"
                @edit-contract="$emit('edit-contract', props.row)"
                @change-status="$emit('change-status', props.row)"
                @restore="$emit('restore', props.row)"
                @add-leave-balance="$emit('add-leave-balance', props.row)"
                @add-cto-balance="$emit('add-cto-balance', props.row)"
                @leave-accrual="$emit('leave-accrual', props.row)"
                @assign-allowance="$emit('assign-allowance', props.row)"
                @identity-documents="$emit('identity-documents', props.row)"
              />
            </q-btn>
          </q-td>
        </q-tr>
      </template>

      <!-- Two different empty states, because they need two different actions:
           a filtered-to-nothing list wants the filters cleared, an genuinely
           empty company wants its first employee added. -->
      <template v-slot:no-data>
        <div v-if="!loading" class="dash-empty">
          <span class="dash-featured-icon">
            <q-icon :name="isFiltered ? 'filter_alt_off' : 'group_add'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ isFiltered ? 'No employees match these filters' : 'No employees yet' }}
          </p>
          <p class="dash-empty__sub">
            {{ emptySubtitle }}
          </p>
          <q-btn
            v-if="isFiltered"
            outline
            no-caps
            dense
            size="12px"
            icon="filter_alt_off"
            label="Clear filters"
            class="empty-btn"
            @click="$emit('clear-filters')"
          />
          <q-btn
            v-else-if="canAdd"
            unelevated
            no-caps
            dense
            size="12px"
            icon="add"
            label="Add employee"
            class="empty-btn empty-btn--primary"
            @click="$emit('add')"
          />
        </div>
      </template>
    </q-table>
  </div>
</template>

<script setup>
/**
 * The employee list as a table, used on laptop and desktop.
 * EmployeeCardList takes over at 1024px and below.
 *
 * The visible leave-balance columns scale with viewport width. With three leave
 * types configured the full table needs roughly 1000px, which does not exist on
 * a 1024px laptop once the navigation rail is subtracted — so the table showed a
 * horizontal scrollbar and hid columns behind a gesture. Dropping to one leave
 * column at that width, plus folding Role into the identity cell, makes it fit.
 *
 * How many columns fit is only half of it. Which types get those columns is
 * decided by use rather than by the endpoint's ordering — see
 * `visibleLeaveTypes` below.
 */
import { computed } from 'vue'
import { useQuasar } from 'quasar'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { useStickyTable, resolveFluidColumns } from 'src/composables/useStickyTable'
import EmployeeRowMenu from '@/components/pages/Employees/EmployeeRowMenu.vue'
import {
  getFullName,
  getEmail,
  getRole,
  getInitials,
  getContract,
  hasContract,
  getLeaveBalanceForType,
  getCtoBalance,
  rankLeaveTypesByUse,
  getAvatarColor,
} from '@/composables/utils/employee'
import { employeeColumnFloor } from '@/composables/utils/employeeColumn'
import {
  employmentStatusCategoryOf,
  employmentStatusChipClass,
  employmentStatusLabelOf,
} from '@/composables/utils/employmentStatuses'

const $q = useQuasar()

const props = defineProps({
  employees: { type: Array, required: true },
  loading: { type: Boolean, default: false },
  contracts: { type: Object, default: () => ({}) },
  companyId: { type: [Number, String], default: null },
  /** Id/code/name index of the company's employment statuses, retired included. */
  statusLookup: {
    type: Object,
    default: () => ({ byId: new Map(), byCode: new Map(), byName: new Map() }),
  },
  selected: { type: Array, default: () => [] },
  leaveTypes: { type: Array, default: () => [] },
  loadingContractIds: { type: Object, default: () => new Set() },
  loadingBalanceIds: { type: Object, default: () => new Set() },
  /** Drives which empty state to show when there are no rows. */
  isFiltered: { type: Boolean, default: false },
  /** False hides the empty state's add action, for when adding is turned off. */
  canAdd: { type: Boolean, default: true },
})

// The genuinely-empty copy invites the first employee, so it can only say that
// while adding is available; otherwise it would point at an action that isn't there.
const emptySubtitle = computed(() => {
  if (props.isFiltered) return 'Nothing here fits the current search and filters.'
  return props.canAdd
    ? 'Add your first employee to start tracking attendance and payroll.'
    : 'No one has been added to this company yet.'
})

// Status is read through the shared category helpers so this table, the card
// list, the row menu and the detail modal cannot disagree about a row. The
// lookup is a prop because the catalogue belongs to the page (one fetch per
// company), not to each cell.
const statusCategory = (employee) => employmentStatusCategoryOf(employee, props.statusLookup)
const statusLabel = (employee) => employmentStatusLabelOf(employee, props.statusLookup)
const statusChipClass = (employee) => employmentStatusChipClass(statusCategory(employee))

defineEmits([
  'update:selected',
  'view',
  'edit',
  'assign',
  'edit-contract',
  'change-status',
  'restore',
  'view-photo',
  'add-leave-balance',
  'add-cto-balance',
  'view-cto-transactions',
  'leave-accrual',
  'assign-allowance',
  'identity-documents',
  'clear-filters',
  'add',
])

// How many leave columns the viewport can carry without forcing a sideways
// scroll. Anything hidden here is still shown in full on the card view and in
// the employee's detail modal.
const leaveColumnBudget = computed(() => {
  const w = $q.screen.width
  if (w >= 1600) return 3
  if (w >= 1280) return 2
  return 1
})

// Ranked before the budget is applied, so the columns that survive the budget
// are the ones this page of employees actually holds balances against. Slicing
// `leaveTypes` in arrival order left that to the endpoint's ordering, so a
// leave type in use could be the one pushed off the table while an unused one
// kept its column. The budget is still the budget — the count is unchanged, and
// anything it drops is still on the card list and in the employee's detail
// modal. Ranking is per page because balances are fetched for the visible rows
// only (`EmployeesPage.vue`'s `runPageDataFetch`), so employees on other pages
// have no `_balance` to count yet.
const visibleLeaveTypes = computed(() =>
  rankLeaveTypesByUse(props.leaveTypes, props.employees).slice(0, leaveColumnBudget.value),
)

const isLoadingContract = (employee) => props.loadingContractIds.has(employee.id)
const isLoadingBalance = (employee) => props.loadingBalanceIds.has(employee.id)

const SELECT_WIDTH = 44

const selectedIds = computed(() => new Set(props.selected.map((row) => row?.id ?? row)))
const allSelected = computed(
  () =>
    props.employees.length > 0 && props.employees.every((employee) => selectedIds.value.has(employee.id)),
)
const someSelected = computed(() => !allSelected.value && props.selected.length > 0)

// Column floors sized to their content and summed for the grid floor; the grid
// scrolls horizontally below that sum instead of squeezing or clipping cells.
// `resolveFluidColumns` gives the Employee column the spare width and converts
// the floors to matching body/header widths so the detached sticky strip stays
// aligned over the QTable cells at every panel width.
const grid = computed(() => {
  const columns = [
    {
      name: 'name',
      label: 'Employee',
      field: (row) => getFullName(row),
      align: 'left',
      // Avatar + a name with its role on one line, or the email beneath it,
      // whichever is longer; both are shown in full. The floor is measured
      // from the current roster so a long name widens its column instead of
      // spilling into the status chip next door.
      minWidth: employeeColumnFloor(
        props.employees.map((row) => getFullName(row)),
        {
          base: 300,
          strong: true,
          avatar: 34,
          gap: 11,
          pad: 24,
          extra: props.employees.map((row) => getRole(row)),
          extraWidth: 17, // 8px rule + 8px gap before the role
          line: props.employees.map((row) => getEmail(row)),
        },
      ),
    },
    {
      name: 'status',
      label: 'Status',
      field: (row) => statusLabel(row),
      align: 'left',
      minWidth: 104,
    },
    ...visibleLeaveTypes.value.map((lt) => ({
      name: `leave_${lt.id}`,
      label: lt.name || 'Leave',
      field: (row) => getLeaveBalanceForType(row, lt.id),
      align: 'right',
      minWidth: 112,
    })),
    {
      name: 'ctoBalance',
      label: 'CTO',
      field: (row) => getCtoBalance(row),
      align: 'right',
      minWidth: 72,
    },
    {
      name: 'contract',
      label: 'Contract',
      field: (row) => getContract(row, props.contracts, props.companyId),
      align: 'left',
      minWidth: 108,
    },
    {
      name: 'actions',
      label: '',
      field: 'actions',
      align: 'center',
      minWidth: 52,
    },
  ]
  const minWidth = resolveFluidColumns(columns, SELECT_WIDTH)
  return { columns, minWidth }
})

const columns = computed(() => grid.value.columns)
const tableMinWidth = computed(() => grid.value.minWidth)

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
} = useStickyTable(() => [props.loading, props.employees.length, visibleLeaveTypes.value.length])
</script>

<style scoped>
.emp-table-wrap {
  padding: 0 6px;
}

/* The card reset, row rhythm, hover plate, dividers and the dimmed-record
   state all come from `dash-qtable` in src/css/dashboard.scss — including the
   terminated-row tint, which used to be spelled `emp-table__row--inactive`
   here, `--lapsed` on invitations and `--off` on announcements, for the same
   two declarations. The detached column strip is `StickyTableHead` and shares
   the system header chrome. Only the column modifiers below are this table's
   own. */
.emp-table :deep(.emp-table__td--num) {
  text-align: right;
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
}
/* A QSkeleton is a block box, so the cell's own `text-align: right` never moved
   it: every placeholder sat against the left edge of a right-aligned column
   while the numbers it stands in for sit against the right one. Making it
   inline-block hands it back to the cell's text alignment, so a loading balance
   occupies the same edge as the figure that replaces it. */
.emp-table :deep(.cell-skel) {
  display: inline-block;
  vertical-align: middle;
}

.emp-table :deep(.emp-table__td--actions) {
  text-align: center;
}

/* The select column is 44px wide; QCheckbox is 30px, and the default 12px th
   padding would leave only 20px for it and overflow the checkbox into the next
   heading. Tighten the leading header cell so the checkbox sits inside its own
   column, matching the body cell which already has less padding. */
.emp-table__select-th {
  padding-left: 7px;
  padding-right: 7px;
}

/* ── Identity cell ── */
.who {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.who__avatar {
  flex-shrink: 0;
  cursor: pointer;
}

.who__initials {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: #fff;
}

.who__block {
  min-width: 0;
}

.who__line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.who__name {
  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  transition: color var(--dash-fast) var(--dash-ease);
}
.who__name:hover {
  color: var(--dash-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.who__name:focus-visible {
  outline: none;
  border-radius: var(--dash-r-xs);
  box-shadow:
    0 0 0 2px var(--dash-surface),
    0 0 0 4px var(--dash-accent-ring);
}

/* Role reads as metadata on the name, not as a second value competing with it,
   and is never clamped — the Employee column floor has room for name + role. */
.who__role {
  flex-shrink: 0;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
  padding-left: 8px;
  border-left: 1px solid var(--dash-line);
  white-space: nowrap;
}

.who__email {
  display: block;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  text-decoration: none;
  white-space: nowrap;
}
.who__email:hover {
  color: var(--dash-accent);
  text-decoration: underline;
}

.contract {
  text-transform: capitalize;
}

.row-btn {
  color: var(--dash-ink-4);
}
.row-btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

/* Laptop (1025–1279) runs the table at its tightest: one leave column and less
   cell padding, with the grid scrolling horizontally when the floors exceed the
   panel. At 1024px and below the card list takes over, so nothing here has to
   survive narrower than this. */
@media (max-width: 1279px) {
  .emp-table-wrap {
    padding: 0 2px;
  }
  .emp-table :deep(.emp-table__td) {
    padding: 10px 9px !important;
  }
  .who {
    gap: 9px;
  }
  .who__role {
    padding-left: 7px;
  }
}

/* ── Empty state action ── */
.empty-btn {
  margin-top: 6px;
  padding: 0 12px;
  height: 32px;
  border-radius: var(--dash-r-md);
  font-weight: 500;
  color: var(--dash-ink-2);
}
.empty-btn--primary {
  background: var(--dash-brand);
  color: #fff;
}
.empty-btn--primary:hover {
  background: var(--dash-brand-hover);
}
</style>
