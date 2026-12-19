<template>
  <PageShell :full-height="!isTablet" flex-column>
    <!-- ── Header: tab rail + the controls that belong to the active tab ──── -->
    <header class="dash-header">
      <div class="dash-header__lead">
        <div ref="viewToggleRef" class="view-toggle-shell">
          <span
            class="view-toggle__indicator"
            :class="{ 'is-ready': viewIndicatorReady }"
            :style="viewIndicatorStyle"
            aria-hidden="true"
          />
          <q-btn-toggle
            v-model="activeView"
            class="view-toggle"
            no-caps
            unelevated
            toggle-color="primary"
            color="white"
            text-color="grey-8"
            :options="[
              { label: 'Today', value: 'today' },
              { label: 'Current Cutoff', value: 'current' },
              { label: 'Monthly Summary', value: 'monthly' },
              { label: 'Annual Summary', value: 'annual' },
            ]"
          />
        </div>
      </div>

      <div class="dash-header__controls">
        <template v-if="activeView === 'today'">
          <label class="control">
            <span class="dash-eyebrow control__label">Date</span>
            <q-input
              v-model="todayDate"
              dense
              outlined
              readonly
              class="control__field control__field--date dash-field"
            >
              <template v-slot:append>
                <q-icon name="event" class="cursor-pointer">
                  <q-popup-proxy
                    cover
                    transition-show="scale"
                    transition-hide="scale"
                    anchor="bottom left"
                    self="top left"
                  >
                    <q-date v-model="todayDate" mask="YYYY-MM-DD" />
                  </q-popup-proxy>
                </q-icon>
              </template>
            </q-input>
          </label>
        </template>

        <template v-if="activeView === 'current'">
          <label v-if="cutoffOptions.length" class="control">
            <span class="dash-eyebrow control__label">Cutoff</span>
            <q-select
              v-model="selectedCutoff"
              :options="cutoffOptions"
              dense
              outlined
              emit-value
              map-options
              class="control__field control__field--select dash-field"
              placeholder="Select period"
            >
              <template v-slot:append>
                <q-icon name="date_range" />
              </template>
            </q-select>
          </label>
          <q-toggle v-model="hideCompleted" dense size="sm" label="Hide completed" class="control__toggle" />
        </template>

        <template v-if="activeView === 'monthly'">
          <label v-if="monthOptions.length" class="control">
            <span class="dash-eyebrow control__label">Month</span>
            <q-select
              v-model="selectedMonth"
              :options="monthOptions"
              dense
              outlined
              emit-value
              map-options
              class="control__field control__field--select dash-field"
            />
          </label>
        </template>

        <!-- ── Trailing meta: the active tab's status chip beside the
             freshness stamp. Grouped in one centred row so the two always sit
             on the same line as each other, whichever tab's chip is showing —
             as siblings of the fields they were each nudged separately off the
             row's bottom edge and landed 5px apart on the Annual tab. ────── -->
        <div class="header-meta">
          <span
            v-if="activeView === 'current' && secondaryCutoffNotice"
            class="dash-chip dash-chip--critical"
          >
            <span class="dash-chip__dot" />
            {{ secondaryCutoffNotice }}
          </span>

          <span v-if="activeView === 'annual'" class="dash-chip dash-chip--good">
            <q-icon name="event_available" size="12px" />
            {{ annualSummary.closedMonthsCount ?? 0 }} of 12 cutoffs closed
          </span>

          <p class="last-sync">
            <q-icon name="sync" size="13px" />
            <span>Data as of {{ formattedToday }}</span>
          </p>
        </div>
      </div>
    </header>

    <!-- ── Top KPI row. Today/Monthly/Annual share the page-level row; Current
         Cutoff keeps its own cutoff-tuned cards at the same page level so the
         stats-to-panels rhythm matches Today. ─────────────────────────────── -->
    <CutoffStatCardsRow
      v-if="activeView === 'current'"
      :stats="cutoffStats"
      :loading="summaryLoading || currentCutoffLoading"
      :fmt-currency="fmtCurrencyPeso"
    />
    <DashboardStatsRow
      v-else
      :stats-cards="activeView === 'today' ? currentStatsCards : statsCards"
      :page-loading="activeView === 'today' ? currentCutoffLoading : false"
    />

    <!-- ── Active tab. Scrolls in its own right so the header and KPI row stay
         put — PageShell clips at 100vh, which previously cut the taller
         Monthly and Annual tabs off at the bottom of the viewport. ───────── -->
    <div class="summary-section">
      <keep-alive>
        <TodayTab
          v-if="activeView === 'today'"
          :loading="currentCutoffLoading"
          :date="todayDate"
          :employee-index="employeeIndex"
          :priority-items="priorityItems"
          :attention-summary="needsAttention"
          :workforce-status="workforceStatus"
          :pending-requests="pendingRequests"
        />
        <CurrentCutoffTab
          v-else-if="activeView === 'current'"
          :fmt-currency="fmtCurrencyPeso"
          :loading="summaryLoading || currentCutoffLoading"
          :payout-group-details="payoutGroupDetails"
          :cutoff-summary-rollup="cutoffSummaryRollup"
          :cutoff-status-summary="cutoffStatusSummary"
          :cutoff-status-loaded="cutoffStatusLoaded"
          :previous-cutoff-incomplete="previousCutoffIncomplete"
          :current-cutoff-link="currentCutoffLink"
          :hide-completed="hideCompleted"
        />
        <MonthlySummaryTab
          v-else-if="activeView === 'monthly'"
          :months="yearMonths"
          :selected-month="selectedMonth"
          :monthly-trend-series="monthlyTrendSeries"
          :thirteenth-month-pay="thirteenthMonthPay"
          :component-breakdown="componentBreakdown"
          :payment-channels="paymentChannels"
          :employee-releases="employeeReleases"
          :fmt-currency="fmtCurrencyPeso"
          :today="formattedToday"
          :loading="summaryLoading"
        />
        <AnnualSummaryTab
          v-else
          :annual="annualSummary"
          :trend-labels="yearTrendSeries.map((m) => m.label)"
          :trend-values="yearTrendSeries.map((m) => m.value)"
          :thirteenth-month-pay="thirteenthMonthPay"
          :component-breakdown="componentBreakdown"
          :monthly-comparison="monthlyComparison"
          :employee-releases="employeeReleases"
          :payment-channels="paymentChannels"
          :annual-indicators="annualIndicators"
          :ytd-comparison="ytdComparison"
          :fmt-currency="fmtCurrencyPeso"
          :loading="summaryLoading"
        />
      </keep-alive>
    </div>
  </PageShell>
</template>

<script setup>
import PageShell from '@/components/layout/PageShell.vue'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useEmployees } from '@/composables/page/useEmployees'
import { useAttendance } from '@/composables/page/useAttendance'
import { usePayroll } from '@/composables/page/usePayroll'
import { useRequests } from '@/composables/page/useRequests'
import { useCompany, resolvedCompanyId } from '@/composables/page/useCompany'
import { todayIso } from '@/composables/utils/calendarDate'
import { useNotifications } from 'src/composables/useNotifications'
import { useDashboardSummary } from '@/composables/page/useDashboardSummary'
import { useActiveIndicator } from '@/composables/useActiveIndicator'
import { useIsTablet } from '@/composables/useBreakpoint'
import { buildEmployeeNameIndex } from '@/composables/utils/employee'

import DashboardStatsRow from '@/components/pages/Dashboard/DashboardStatsRow.vue'
import CutoffStatCardsRow from '@/components/pages/Dashboard/CutoffStatCardsRow.vue'
import TodayTab from '@/components/pages/Dashboard/TodayTab.vue'
import CurrentCutoffTab from '@/components/pages/Dashboard/CurrentCutoffTab.vue'
import MonthlySummaryTab from '@/components/pages/Dashboard/MonthlySummaryTab.vue'
import AnnualSummaryTab from '@/components/pages/Dashboard/AnnualSummaryTab.vue'

// ─── Composables ─────────────────────────────────────────────────────────────
useCompany()

// The Today tab's queue identifies people by display name only, so the photo
// lookup touches the same name-indexed roster the audit and access-cards pages
// build — the only thing that can put a face against a bare name.
const { employees, fetchEmployees } = useEmployees()

// The Today tab's queue identifies people by display name only, so the photo
// lookup touches the same name-indexed roster the audit and access-cards pages
// build — the only thing that can put a face against a bare name.
const employeeIndex = computed(() => buildEmployeeNameIndex(employees.value))
const { fetchAttendanceByDate } = useAttendance()
const { fetchPayrollRunsSummary } = usePayroll()
const { onDataUpdate } = useNotifications()
const { fetchLeaveRequests, fetchOvertimeRequests, fetchCashAdvanceRequests } = useRequests()

// ── Payroll summary / 13th-month-pay data ──
const {
  yearMonths,
  yearTrendSeries,
  annualSummary,
  thirteenthMonthPay,
  monthlyTrendSeries,
  selectedMonth,
  monthOptions,
  componentBreakdown,
  paymentChannels,
  employeeReleases,
  monthlyKpis,
  annualKpis,
  monthlyComparison,
  annualIndicators,
  ytdComparison,
  setCashAdvanceRows,
  takeCashAdvanceToken,
  clearCashAdvanceRows,
  fmtCurrency: fmtCurrencyPeso,
  today: summaryToday,
  loading: summaryLoading,
  currentCutoffLoading,
  fetchDashboardSummary,
  fetchCurrentCutoff,
  // current-cutoff panels
  needsAttention,
  currentStatsCards,
  // today tab data
  priorityItems,
  workforceStatus,
  pendingRequests,
  todayDate,
  fetchTodayTabData,
  // new cutoff dashboard data
  cutoffStats,
  payoutGroupDetails,
  cutoffSummaryRollup,
  cutoffStatusSummary,
  cutoffStatusLoaded,
  previousCutoffIncomplete,
  currentCutoffLink,
  hideCompleted,
  selectedCutoff,
  cutoffOptions,
  secondaryCutoffNotice,
} = useDashboardSummary()

const activeView = ref('today')
// Tablet drops the fixed-height shell: on a 768px-tall landscape screen the
// header and two KPI rows left only a sliver for the tab to scroll in, so the
// whole page scrolls as one document there. Desktop keeps the pinned chrome.
const isTablet = useIsTablet()

const viewToggleRef = ref(null)
const { style: viewIndicatorStyle, ready: viewIndicatorReady } = useActiveIndicator(
  viewToggleRef,
  {
    // QBtnToggle marks its selected segment with the `toggle-color` class.
    selector: '.q-btn.bg-primary',
    watchSources: [activeView],
  },
)

const formattedToday = computed(() =>
  summaryToday.value?.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }),
)

watch(todayDate, (newDate) => {
  const cid = resolvedCompanyId()
  if (cid && activeView.value === 'today') {
    fetchTodayTabData(cid, newDate)
  }
})

// ─── Monthly Summary — month picker ──────────────────────────────────
// `selectedMonth` and `monthOptions` live in `useDashboardSummary`, beside the
// cutoff picker: the six-month trend panel is derived from the same selection,
// so the state has to sit where the derivation is rather than here beside a
// binding for it.

// ─── Stats cards — tab-aware ────────────────────────────────────────────────
// Colours reference the validated categorical ramp in src/css/dashboard.scss and
// are assigned in fixed order, so a card keeps its hue regardless of the tab.
const statsCards = computed(() => {
  if (activeView.value === 'current') {
    return currentStatsCards.value
  }

  if (activeView.value === 'monthly') {
    const k = monthlyKpis.value
    return [
      {
        icon: 'payments',
        label: 'Total Payroll',
        count: fmtCurrencyPeso(k.totalPayroll),
        iconColor: 'var(--dash-cat-1)',
      },
      {
        icon: 'groups',
        label: 'Employees Paid',
        count: k.employeesPaid,
        iconColor: 'var(--dash-cat-2)',
      },
      {
        icon: 'groups_2',
        label: 'Payroll Groups',
        count: k.payrollGroups,
        iconColor: 'var(--dash-cat-4)',
      },
      {
        icon: 'account_balance',
        label: 'Total Released',
        count: fmtCurrencyPeso(k.totalReleased),
        iconColor: 'var(--dash-cat-3)',
      },
      {
        icon: 'person',
        label: 'Average Payroll / Employee',
        count: fmtCurrencyPeso(k.avgPerEmployee),
        iconColor: 'var(--dash-cat-5)',
      },
    ]
  }

  // Annual
  const a = annualKpis.value
  return [
    {
      icon: 'payments',
      label: 'Total Payroll',
      count: fmtCurrencyPeso(a.totalPayroll),
      subtitle: 'Year to date',
      iconColor: 'var(--dash-cat-1)',
    },
    {
      icon: 'attach_money',
      // Was "Employee-Related Cash Released" — 179px in a 157px label track,
      // so it always ellipsized. "Releases" keeps the meaning (cash released to
      // employees, the release panel's own term) and fits on one line.
      label: 'Employee Cash Releases',
      count: fmtCurrencyPeso(a.employeeCashReleases),
      subtitle: 'Year to date',
      iconColor: 'var(--dash-cat-2)',
    },
    {
      icon: 'people',
      label: 'Unique Employees Paid',
      count: a.uniqueEmployeesPaid,
      subtitle: 'Year to date',
      iconColor: 'var(--dash-cat-4)',
    },
    {
      icon: 'trending_up',
      label: 'Average Monthly Payroll',
      count: fmtCurrencyPeso(a.avgMonthlyPayroll),
      subtitle: 'Year to date',
      iconColor: 'var(--dash-cat-5)',
    },
    {
      icon: 'person',
      // "Average Payroll per Employee" (162px) clipped at 157px; the Monthly
      // tab's "Average Payroll / Employee" (149px) already fits and says the
      // same thing, so both tabs now name this metric identically.
      label: 'Average Payroll / Employee',
      count: fmtCurrencyPeso(a.avgPayrollPerEmployee),
      subtitle: 'Year to date',
      iconColor: 'var(--dash-cat-3)',
    },
  ]
})

// ─── Bootstrap ───────────────────────────────────────────────────────────────
/**
 * A module's real-time updates, coalesced.
 *
 * `onDataUpdate` fires once per socket message. A burst — an approval fan-out, a
 * reconnect replay, a payroll run's rows all changing at once — used to mean one
 * full refetch per message, and the dashboard looked like it was reloading in a
 * loop. Debounced per module, the whole burst costs one request.
 */
const dataUpdateTimers = new Map()

function onCoalescedDataUpdate(module, refetch, wait = 400) {
  onDataUpdate(module, () => {
    const pending = dataUpdateTimers.get(module)
    if (pending) clearTimeout(pending)
    dataUpdateTimers.set(
      module,
      setTimeout(() => {
        dataUpdateTimers.delete(module)
        refetch()
      }, wait),
    )
  })
}

onUnmounted(() => {
  for (const timer of dataUpdateTimers.values()) clearTimeout(timer)
  dataUpdateTimers.clear()
})

onMounted(async () => {
  const cid = resolvedCompanyId()

  onCoalescedDataUpdate('attendance', () => fetchAttendanceByDate(todayIso()))
  onCoalescedDataUpdate('leave', () => fetchLeaveRequests())
  onCoalescedDataUpdate('overtime', () => fetchOvertimeRequests())

  await fetchDashboardSummary({ company_id: cid })

  await fetchCurrentCutoff(cid)

  await Promise.allSettled([
    fetchEmployees(),
    fetchAttendanceByDate(todayIso()),
    fetchPayrollRunsSummary({ company_id: cid }),
    fetchTodayTabData(cid, todayDate.value),
  ])
  await Promise.allSettled([fetchLeaveRequests(), fetchOvertimeRequests()])
  if (cid) {
    const token = takeCashAdvanceToken()
    try {
      const rows = await fetchCashAdvanceRequests(cid)
      setCashAdvanceRows(rows, token)
    } catch (err) {
      console.error('[DashboardPage] fetchCashAdvanceRequests failed:', err)
      // A failed load must not leave the previous load's releases on screen.
      clearCashAdvanceRows()
    }
  }
})
</script>

<style scoped>
/* ── Header ────────────────────────────────────────────────────────────────
   The tab rail owns the left edge; everything that scopes the active tab
   (date, cutoff, month) sits together on the right, so the controls read as
   belonging to the tab rather than to the page. */
.dash-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  flex-shrink: 0;
}

.dash-header__lead {
  min-width: 0;
}

/* The segmented control's track and moving active pill. The QBtnToggle root
   and its buttons are styled in the unscoped block at the bottom of this file
   because Quasar renders those buttons outside this component's template. */
.view-toggle-shell {
  position: relative;
  display: inline-flex;
  max-width: 100%;
  padding: 3px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-n-100);
}

.view-toggle__indicator {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  width: var(--indicator-width);
  height: var(--indicator-height);
  border-radius: var(--dash-r-sm);
  background: var(--dash-brand);
  box-shadow: var(--dash-shadow-xs);
  opacity: var(--indicator-opacity);
  pointer-events: none;
  transform: translate3d(var(--indicator-x), var(--indicator-y), 0);
  will-change: transform, width, height;
}
.view-toggle__indicator.is-ready {
  transition:
    transform var(--dash-slow) var(--dash-ease),
    width var(--dash-slow) var(--dash-ease),
    height var(--dash-slow) var(--dash-ease),
    opacity var(--dash-fast) var(--dash-ease);
}

.dash-header__controls {
  display: flex;
  /* Centred, not bottom-aligned: every control in this row is one field tall,
     because a control's eyebrow sits beside its field rather than above it. The
     stacked layout this replaced needed a bottom edge and a per-item lift for
     the shorter controls; neither is needed once the columns are gone. */
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

/* ── Contextual controls ── */
/* Eyebrow beside the field, not above it: the label is one word ("Date",
   "Cutoff", "Month") and the field below it is 36px of hairline, so the pair
   reads as one control rather than as a heading over a form. */
.control {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.control__label {
  white-space: nowrap;
}

.control__field :deep(.q-field__control) {
  min-height: 36px;
  height: 36px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
  box-shadow: var(--dash-shadow-xs);
}
/* Border, hover and focus ring all come from `.dash-field` in the design system,
   which also removes Quasar's second `:after` outline so focus is a single
   1px border plus a halo rather than two stacked borders. */
.control__field :deep(.q-field__native),
.control__field :deep(.q-field__input) {
  font-size: var(--wg-t-sm);
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
}
.control__field :deep(.q-field__marginal) {
  height: 36px;
  color: var(--dash-ink-4);
}
.control__field--date {
  width: 158px;
}
/* Quasar dashes the outline of a readonly field, which reads as an empty
   placeholder rather than as the day being viewed. The icon is the control
   here; the edge stays a solid hairline. Only `border-style` is stated, so the
   hover/focus/error colours `.dash-field` sets on the same pseudo-element are
   untouched.

   `.q-field--readonly` sits BEFORE `:deep`, not inside it: QInput puts both that
   state class and `.control__field--date` on the same root `<label>`, so written
   after `:deep` it compiles to a descendant selector and matches nothing — the
   rule was dead and the field stayed dashed. Ahead of `:deep` it lands on the
   root itself, and its (0,4,1) beats Quasar's own (0,3,1). */
.control__field--date.q-field--readonly :deep(.q-field__control:before) {
  border-style: solid;
}
.control__field--date :deep(.q-field__control),
.control__field--date :deep(.q-field__append) {
  cursor: pointer;
}
.control__field--select {
  width: 190px;
}

.control__toggle {
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-2);
}

/* Chip + freshness stamp. Centred on one another, and centred on the row the
   same way the fields are — which is why there is no lift here any more: the
   bottom-aligned row this used to correct put the pair 8px high on every tab
   that renders a field. */
.header-meta {
  display: flex;
  align-items: center;
  gap: 14px;
}

.last-sync {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Active tab region ──
   PageShell pins the page to 100vh with overflow hidden, so the tab has to own
   its own scroll or the taller tabs get clipped at the fold. */
.summary-section {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  margin-top: 2px;
  padding-bottom: 4px;
  scrollbar-gutter: stable;
}

/* ── Responsive ──
   Tablet (at 1024px and below): the tab rail claims its own full-width row,
   then the controls sit beneath it at their natural widths instead of a single
   field stretching across the tablet. The freshness stamp stays on the row with
   the status chip rather than disappearing, since there is room for it on a
   tablet and it is the only thing saying how old the figures are. The summary
   region stops owning a scrollport here — the page itself scrolls (see the
   shell prop above), so the header and KPI row can move out of the way. */
@media (max-width: 1024px) {
  .dash-header {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .dash-header__lead {
    width: 100%;
  }
  .view-toggle-shell {
    width: 100%;
  }
  .dash-header__controls {
    width: 100%;
    justify-content: flex-start;
    align-items: center;
    gap: 10px 14px;
  }
  .control {
    flex: 0 1 auto;
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }
  .control__field--date {
    width: 220px;
  }
  .control__field--select {
    width: 260px;
  }
  .control__toggle {
    padding-bottom: 0;
  }
  .header-meta {
    display: flex;
    flex-wrap: wrap;
    margin-left: auto;
    gap: 8px 12px;
  }
  .last-sync {
    display: flex;
    font-size: var(--wg-t-2xs);
  }
  .summary-section {
    flex: none;
    min-height: auto;
    overflow: visible;
    scrollbar-gutter: auto;
    padding-bottom: 12px;
  }
}

/* Phone: the freshness stamp is the first thing to give way when the controls
   wrap, and fields take the full row so they stay tappable. */
@media (max-width: 599px) {
  .control {
    flex: 1 1 100%;
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
  }
  .control__field--date,
  .control__field--select {
    width: 100%;
  }
  .header-meta {
    margin-left: 0;
  }
  .last-sync {
    display: none;
  }
}
</style>

<style>
/* Dashboard tab rail. Intentionally unscoped: QBtnToggle renders its
   <button class="q-btn"> children outside this component's template, so scoped
   CSS cannot reach them without :deep() on every rule.

   A recessed grey track carrying the app's primary-button navy on the active
   segment, so the tab a reader is on reads as the same solid action surface as
   the buttons in the header beside it (`--dash-brand` is the token form of
   app.scss's `$brand-dark`, which fills every `.q-btn--primary`). The inactive
   segments stay quiet text on the track, so only one segment wears the fill. */
.view-toggle {
  position: relative;
  z-index: 1;
  display: inline-flex;
  gap: 2px;
  flex-wrap: nowrap;
  width: auto;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.view-toggle .q-btn {
  border-radius: var(--dash-r-sm) !important;
  padding: 7px 16px;
  min-height: unset;
  font-weight: 500;
  font-size: var(--wg-t-sm);
  letter-spacing: -0.006em;
  transition: background-color var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
  box-shadow: none;
  white-space: nowrap;
}

/* Quasar draws a focus/ripple helper via ::before; neutralise its shadow so the
   pills stay flat against the track. */
.view-toggle .q-btn::before {
  box-shadow: none;
}

/* The active segment's fill lives on `.view-toggle__indicator`; its button only
   supplies the contrast ink and stays transparent so the pill can slide behind
   it from one segment to the next. */
.view-toggle .q-btn.bg-primary {
  background: transparent !important;
  color: #ffffff !important;
  box-shadow: none !important;
}

.view-toggle .q-btn.bg-primary:hover {
  background: rgba(0, 0, 0, 0.08) !important;
}

.view-toggle .q-btn.bg-white {
  background: transparent !important;
  color: var(--dash-ink-3) !important;
}

.view-toggle .q-btn.bg-white:hover {
  background: var(--dash-hover) !important;
  color: var(--dash-ink-2) !important;
}

.view-toggle .q-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--dash-canvas), 0 0 0 4px var(--dash-accent-ring) !important;
}

.view-toggle .q-btn__content,
.view-toggle .q-btn .block {
  white-space: nowrap;
  flex-wrap: nowrap;
}

@media (max-width: 1024px) {
  .view-toggle {
    width: 100%;
  }
  .view-toggle .q-btn {
    min-height: 38px;
    font-size: var(--wg-t-xs);
    padding: 8px 10px;
    flex: 1;
  }
}

@media (max-width: 599px) {
  .view-toggle .q-btn {
    min-height: 34px;
    font-size: var(--wg-t-2xs);
    padding: 6px 6px;
  }
}
</style>
