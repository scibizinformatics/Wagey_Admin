<template>
  <div class="stats-row">
    <DashboardStatCard
      v-for="(stat, i) in statsCards"
      :key="stat.label || i"
      :icon="stat.icon"
      :label="stat.label"
      :value="stat.count"
      :loading="pageLoading"
      :icon-color="stat.iconColor || seriesColor(i)"
      :value-color="stat.valueColor"
      :subtitle="stat.subtitle"
    />
  </div>
</template>

<script setup>
import DashboardStatCard from '@/components/pages/Dashboard/DashboardStatCard.vue'

defineProps({
  statsCards: { type: Array, required: true },
  pageLoading: { type: Boolean, default: false },
})

// Fixed series order, taken from the validated categorical ramp in
// src/css/dashboard.scss. Cards past the sixth reuse the neutral mark rather
// than cycling the ramp — a cycled hue implies a relationship that isn't there.
const SERIES = [
  'var(--dash-cat-1)',
  'var(--dash-cat-2)',
  'var(--dash-cat-3)',
  'var(--dash-cat-4)',
  'var(--dash-cat-5)',
  'var(--dash-cat-6)',
]

function seriesColor(i) {
  return SERIES[i] ?? 'var(--dash-neutral-mark)'
}
</script>

<style scoped>
.stats-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: var(--dash-gap);
  flex-shrink: 0;
}

/* Tablet: five KPI cards used to sit two-up and take three tall rows on the
   fixed-height dashboard. Six grid tracks let the first three fill a 3-up row
   and the last two split the next row evenly — two rows total, with no orphan
   half-width card. Sized to the shell's content width: 3-up while a rail-open
   tablet still has room for three figures, 2-up below that. */
@media (max-width: 1024px) {
  .stats-row {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .stats-row > * {
    grid-column: span 2;
  }
  .stats-row > :nth-child(4):nth-last-child(2),
  .stats-row > :nth-child(5):last-child {
    grid-column: span 3;
  }
}

@media (max-width: 840px) {
  .stats-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .stats-row > * {
    grid-column: auto;
  }
  .stats-row > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}

@media (max-width: 420px) {
  .stats-row {
    grid-template-columns: 1fr;
  }
  .stats-row > :last-child:nth-child(odd) {
    grid-column: auto;
  }
}
</style>
