<template>
  <div class="annual">
    <!-- Lead: the year's shape, and what it is made of. -->
    <div class="annual__row annual__row--lead">
      <MonthlyPayrollTrendPanel
        class="annual__trend"
        :title="`Monthly payroll (${annual.year})`"
        :labels="trendLabels"
        :values="trendValues"
        chart-type="bar"
        :loading="loading"
      />
      <YtdPayrollBreakdownPanel
        class="annual__breakdown"
        :breakdown="componentBreakdown(annual)"
        :loading="loading"
      />
    </div>

    <!-- The year read two ways: month over month, and by payment channel. -->
    <div class="annual__row annual__row--pair">
      <MonthlyComparisonTablePanel
        class="annual__months"
        :months="monthlyComparison"
        :loading="loading"
      />
      <PaymentChannelsPanel
        class="annual__channels"
        :channels="ytdPaymentChannels"
        :total-row="ytdPaymentChannelsTotal"
        :loading="loading"
      />
    </div>

    <!-- Derived figures and the year-on-year headline. -->
    <div class="annual__row annual__row--three">
      <KeyAnnualIndicatorsPanel
        class="annual__indicators"
        :indicators="computedIndicators"
        :loading="loading"
      />
      <YtdComparisonPanel class="annual__ytd" :data="ytdComparison" :loading="loading" />
      <OtherEmployeeReleasesPanel
        class="annual__releases"
        :releases="ytdEmployeeReleases"
        :total="ytdEmployeeReleasesTotal"
        :loading="loading"
      />
    </div>

    <ThirteenthMonthPayPanel
      class="annual__thirteenth"
      :data="thirteenthMonthPay"
      mode="annual"
      :loading="loading"
    />
  </div>
</template>

<script setup>
/**
 * Annual Summary tab layout.
 *
 * Three rows of equal-weight panels became a lead row plus two supporting rows,
 * so the year's trend and composition are read first and the derived figures
 * sit beneath them. The 13th month accrual closes the tab on its own, since it
 * is a statutory ledger rather than another slice of the same total.
 */
import { computed } from 'vue'
import MonthlyPayrollTrendPanel from '@/components/pages/Dashboard/MonthlyPayrollTrendPanel.vue'
import YtdPayrollBreakdownPanel from '@/components/pages/Dashboard/YtdPayrollBreakdownPanel.vue'
import MonthlyComparisonTablePanel from '@/components/pages/Dashboard/MonthlyComparisonTablePanel.vue'
import OtherEmployeeReleasesPanel from '@/components/pages/Dashboard/OtherEmployeeReleasesPanel.vue'
import PaymentChannelsPanel from '@/components/pages/Dashboard/PaymentChannelsPanel.vue'
import KeyAnnualIndicatorsPanel from '@/components/pages/Dashboard/KeyAnnualIndicatorsPanel.vue'
import YtdComparisonPanel from '@/components/pages/Dashboard/YtdComparisonPanel.vue'
import ThirteenthMonthPayPanel from '@/components/pages/Dashboard/ThirteenthMonthPayPanel.vue'

const props = defineProps({
  annual: { type: Object, required: true },
  trendLabels: { type: Array, required: true },
  trendValues: { type: Array, required: true },
  thirteenthMonthPay: { type: Object, required: true },
  componentBreakdown: { type: Function, required: true },
  monthlyComparison: { type: Array, default: () => [] },
  employeeReleases: { type: Array, default: () => [] },
  paymentChannels: { type: Array, default: () => [] },
  annualIndicators: { type: Object, default: () => ({}) },
  ytdComparison: { type: Object, default: () => ({}) },
  fmtCurrency: { type: Function, required: true },
  loading: { type: Boolean, default: false },
})

const round1 = (n) => Math.round(n * 10) / 10
const round2 = (n) => Math.round(n * 100) / 100

// The entries are per month, not running totals, so the year-to-date view is
// their sum. Releases are grouped by label and added; channels are grouped by
// name, amounts summed, and employees taken as the largest single month —
// adding headcount across months would count the same people twelve times.
const ytdEmployeeReleases = computed(() => {
  const totals = new Map()
  for (const entry of props.employeeReleases) {
    for (const release of entry?.releases ?? []) {
      const label = String(release?.label ?? '').trim() || 'Other'
      totals.set(label, (totals.get(label) ?? 0) + (Number(release?.amount) || 0))
    }
  }
  return [...totals.entries()]
    .map(([label, amount]) => ({ label, amount: round2(amount) }))
    .filter((release) => release.amount > 0)
    .sort((a, b) => b.amount - a.amount)
})

const ytdEmployeeReleasesTotal = computed(() =>
  round2(ytdEmployeeReleases.value.reduce((acc, release) => acc + release.amount, 0)),
)

const ytdPaymentChannels = computed(() => {
  const totals = new Map()
  for (const entry of props.paymentChannels) {
    for (const channel of entry?.channels ?? []) {
      const name = String(channel?.name ?? '').trim() || 'Unspecified'
      const row = totals.get(name) ?? { name, employees: 0, amount: 0 }
      row.amount += Number(channel?.amount) || 0
      row.employees = Math.max(row.employees, Number(channel?.employees) || 0)
      totals.set(name, row)
    }
  }
  const rows = [...totals.values()]
    .filter((row) => row.amount > 0 || row.employees > 0)
    .sort((a, b) => b.amount - a.amount)
  const grandTotal = rows.reduce((acc, row) => acc + row.amount, 0)
  return rows.map((row) => ({
    name: row.name,
    employees: row.employees,
    amount: round2(row.amount),
    share: grandTotal > 0 ? round1((row.amount / grandTotal) * 100) : 0,
  }))
})

const ytdPaymentChannelsTotal = computed(() => {
  const channels = ytdPaymentChannels.value
  if (!channels.length) return null
  return {
    employees: channels.reduce((acc, c) => acc + (Number(c.employees) || 0), 0),
    amount: round2(channels.reduce((acc, c) => acc + (Number(c.amount) || 0), 0)),
  }
})

// Declared once so the indicator list keeps a stable order and colour per
// metric no matter which of them the backend actually returns.
const INDICATORS = [
  { key: 'highestPayrollMonth', icon: 'trending_up', label: 'Highest payroll month', color: 'var(--dash-good)' },
  { key: 'lowestPayrollMonth', icon: 'trending_down', label: 'Lowest payroll month', color: 'var(--dash-critical)' },
  { key: 'largestComponent', icon: 'pie_chart', label: 'Largest component', color: 'var(--dash-cat-4)' },
  { key: 'avgOvertimePercent', icon: 'schedule', label: 'Overtime share of payroll', color: 'var(--dash-cat-3)', suffix: '%' },
  { key: 'avgMonthlyEmployeeCount', icon: 'people', label: 'Avg monthly employees', color: 'var(--dash-cat-2)' },
  { key: 'avgMonthlyPayrollGrowth', icon: 'show_chart', label: 'Avg monthly growth', color: 'var(--dash-cat-1)', suffix: '%' },
]

const computedIndicators = computed(() =>
  INDICATORS.filter((i) => props.annualIndicators?.[i.key]).map((i) => ({
    icon: i.icon,
    label: i.label,
    color: i.color,
    value: `${props.annualIndicators[i.key]}${i.suffix ?? ''}`,
  })),
)
</script>

<style scoped>
.annual {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

.annual__row {
  display: grid;
  gap: var(--dash-gap);
  align-items: stretch;
}

.annual__row--lead {
  grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr);
}

.annual__row--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

/* Two even columns: the by-company donut used to sit here, and the month-by-month
   table and channel split take the freed width rather than leaving a gap. */
.annual__row--pair {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

@media (min-width: 1025px) and (max-width: 1439px) {
  .annual__row--three {
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  }
}

/* ── Tablet ──
   Stack everything below the landscape-tablet width. At 961–1024px the content
   box still has room for two panels per row, so the rows become a two-column
   grid: charts pair up, the month-by-month table keeps its own full-width row
   (it carries five columns), indicators sit beside the year-on-year headline,
   and channels beside other releases. `order` lays the same panels out in that
   reading order without disturbing the desktop structure above. */
@media (max-width: 1024px) {
  .annual__row--lead,
  .annual__row--three,
  .annual__row--pair {
    grid-template-columns: 1fr;
  }
}

@media (min-width: 961px) and (max-width: 1024px) {
  .annual {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dash-gap);
  }
  .annual__row {
    display: contents;
  }
  .annual__trend {
    order: 1;
  }
  .annual__breakdown {
    order: 2;
  }
  .annual__months {
    order: 3;
    grid-column: 1 / -1;
  }
  .annual__indicators {
    order: 4;
  }
  .annual__ytd {
    order: 5;
  }
  .annual__channels {
    order: 6;
  }
  .annual__releases {
    order: 7;
  }
  .annual__thirteenth {
    order: 8;
    grid-column: 1 / -1;
  }
}
</style>
