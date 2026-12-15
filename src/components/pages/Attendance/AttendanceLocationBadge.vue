<template>
  <!-- A record with no punch has no captured location, so the slot collapses
       rather than carrying a pin that would claim one. -->
  <span
    v-if="state !== 'none'"
    class="att-loc"
    :class="`att-loc--${state}`"
    role="img"
    :aria-label="label"
  >
    <q-icon name="o_location_on" size="13px" />
    <q-tooltip :delay="250">{{ tooltip }}</q-tooltip>
  </span>
</template>

<script setup>
/**
 * Whether the audit trail flagged this attendance as punched outside its site's
 * radius.
 *
 * The colour comes from the record's own `flagged_reason` — the same value the
 * Audit dialog prints — so the pin and the dialog cannot disagree. One record
 * carries one flag, so there is one badge per record, placed beside the shift
 * rather than repeated beside each punch.
 *
 * Colour comes entirely from the status tokens, so the indicator flips with the
 * rest of the app in dark mode rather than carrying a second stylesheet.
 */
import { computed } from 'vue'
import {
  attendanceLocationLabel,
  attendanceLocationTooltip,
} from '@/composables/utils/attendanceLocation'

const props = defineProps({
  location: { type: Object, default: null },
})

const state = computed(() => props.location?.state || 'none')
const label = computed(() => attendanceLocationLabel(props.location))
const tooltip = computed(() => attendanceLocationTooltip(props.location))
</script>

<style scoped>
.att-loc {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border: 1px solid transparent;
  border-radius: 50%;
  cursor: help;
}

.att-loc--inside {
  border-color: var(--dash-good-line);
  background: var(--dash-good-bg);
  color: var(--dash-good);
}

.att-loc--outside {
  border-color: var(--dash-critical-line);
  background: var(--dash-critical-bg);
  color: var(--dash-critical);
}
</style>
