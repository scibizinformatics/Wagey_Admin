<template>
  <span class="dash-chip" :class="[toneClass, `pill--${size}`]">
    <span class="dash-chip__dot" />
    {{ displayLabel }}
  </span>
</template>

<script setup>
/**
 * Status chip, used across the payroll and disbursement pages.
 *
 * Built on the shared `.dash-chip` language rather than a private palette of hex
 * triples, so a status here reads the same as one on the dashboard, employees or
 * attendance pages — and its text, tint and ring always agree.
 */
import { computed } from 'vue'
import { statusTone } from 'src/composables/utils/statusColors'

const props = defineProps({
  status: { type: String, default: '' },
  /**
   * Display text that overrides `status`, for a row whose state is the one the
   * status names but whose provenance needs saying: a review that was already
   * done before this visit still sends `status="Reviewed"` and wants to read
   * "Reviewed earlier".
   *
   * Only the text moves. The tone is still read from `status`, because that is
   * what the state actually is — an earlier review is settled, so it keeps the
   * green a "Reviewed" has, and faking a second status to colour it would put a
   * state in `statusColors` that the backend never sends.
   */
  label: { type: String, default: null },
  /** sm | md */
  size: { type: String, default: 'sm' },
})

const tone = computed(() => statusTone(props.status))

const toneClass = computed(() =>
  tone.value === 'neutral' ? '' : `dash-chip--${tone.value}`,
)

const displayLabel = computed(() => {
  if (props.label) return props.label
  if (!props.status) return '—'
  // "pending_review" -> "Pending review": sentence case, not Title Case, which
  // is what the rest of the app uses for status labels.
  const words = String(props.status).replace(/_/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
})
</script>

<style scoped>
.pill--md {
  font-size: var(--wg-t-xs);
  padding: 4px 11px 4px 9px;
}

/* `violet` is local to payroll statuses (awaiting acknowledgment, ready for
   funding) — it is not one of the reserved status tones, so the triple lives in
   the design system's token block rather than being restated here. */
.dash-chip--violet {
  background: var(--dash-violet-bg);
  border-color: var(--dash-violet-line);
  color: var(--dash-violet);
}
</style>
