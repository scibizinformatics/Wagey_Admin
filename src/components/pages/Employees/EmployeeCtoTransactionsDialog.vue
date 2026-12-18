<template>
  <q-dialog
    :model-value="modelValue"
    :maximized="$q.screen.lt.sm"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <q-card class="dash-modal dash-modal--lg">
      <q-card-section class="dash-modal__head">
        <div class="dash-modal__head-main">
          <q-avatar size="38px" class="dash-modal__head-icon">
            <q-icon name="more_time" size="22px" />
          </q-avatar>
          <div class="dash-modal__head-titles">
            <div class="dash-modal__title">CTO transactions</div>
            <div class="dash-modal__sub">{{ employeeName }}</div>
          </div>
        </div>
        <q-btn flat round dense icon="close" aria-label="Close" @click="close" />
      </q-card-section>

      <q-card-section class="dash-modal__body">
        <div v-if="loading" class="cto-state">
          <q-spinner size="20px" />
          <span>Loading CTO transactions…</span>
        </div>

        <div v-else-if="error" class="cto-state cto-state--error">
          <q-icon name="o_error_outline" size="20px" />
          <span>{{ error }}</span>
          <q-btn flat dense no-caps label="Try again" class="cto-retry" @click="load" />
        </div>

        <template v-else-if="transactions.length">
          <div class="dash-modal__group-head">
            <p class="dash-modal__group-label">
              History<span class="dash-num cto-count"> ({{ transactions.length }})</span>
            </p>
          </div>

          <ul class="cto-list">
            <li v-for="row in transactions" :key="row.key" class="cto-row">
              <div class="cto-row__top">
                <span class="cto-row__date">{{ row.dateLabel }}</span>
                <span class="dash-chip cto-row__type" :class="typeChipClass(row)">
                  {{ row.typeLabel }}
                </span>
                <span class="cto-row__spacer" />
                <span class="dash-num cto-row__amount" :class="`is-${direction(row)}`">
                  {{ amountLabel(row) }}
                </span>
              </div>

              <p v-if="row.reasonText" class="cto-row__reason">{{ row.reasonText }}</p>

              <dl v-if="row.reasonFacts.length" class="cto-row__facts">
                <div v-for="fact in row.reasonFacts" :key="fact.key" class="cto-row__fact">
                  <dt class="cto-row__fact-label">{{ fact.label }}</dt>
                  <dd class="cto-row__fact-value dash-num">{{ fact.value }}</dd>
                </div>
              </dl>

              <div v-if="hasMeta(row)" class="cto-row__meta">
                <span v-if="row.reasonTag" class="cto-row__meta-item">
                  {{ row.reasonTag }}
                </span>
                <span v-if="row.sourceLabel" class="cto-row__meta-item">
                  <q-icon :name="row.sourceIcon" size="13px" />
                  {{ row.sourceLabel }}
                </span>
                <span v-if="row.createdByName" class="cto-row__meta-item">
                  Recorded by {{ row.createdByName }}
                </span>
                <span v-if="row.createdAtLabel" class="cto-row__meta-item dash-num">
                  {{ row.createdAtLabel }}
                </span>
              </div>
            </li>
          </ul>
        </template>

        <div v-else class="cto-empty">
          <span class="dash-featured-icon">
            <q-icon name="o_history_toggle_off" size="18px" />
          </span>
          <p class="cto-empty__title">No CTO transactions yet</p>
          <p class="cto-empty__sub">Earned and used CTO will appear here.</p>
        </div>
      </q-card-section>

      <q-card-actions class="dash-modal__foot">
        <q-btn flat no-caps label="Close" class="dash-modal__cancel" @click="close" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
/**
 * One employee's CTO ledger — the read-only dialog behind the CTO figure on the
 * Employees table and card list.
 *
 * The figure that opens this is the balance; the rows explain it. Nothing here
 * writes: "Add CTO balance" stays on the row menu, and this dialog reports only
 * what the backend recorded.
 *
 * The request belongs to the dialog and is re-issued every time it opens. An admin
 * can grant CTO from the row menu, then open this figure, and a cached list would
 * be missing the grant they just made.
 */
import { computed, watch } from 'vue'
import { useCompany } from 'src/composables/page/useCompany'
import { useCtoTransactions } from 'src/composables/page/useCtoTransactions'
import { getFullName } from 'src/composables/utils/employee'
import {
  ctoAmountDirection,
  ctoAmountLabel,
} from 'src/composables/utils/ctoTransactions'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** The row the figure was clicked on. Its `id` is the UUID the API keys by. */
  employee: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['update:modelValue'])

const { companyId } = useCompany()
const { transactions, loading, error, fetchTransactions } = useCtoTransactions()

const employeeId = computed(() => props.employee?.id ?? props.employee?.uuid ?? null)
const employeeName = computed(() => getFullName(props.employee))

function load() {
  return fetchTransactions(companyId.value, employeeId.value)
}

// Re-read on every open, and when either key changes while open. A workspace
// switch with the dialog still up is a different ledger, not a stale one.
watch(
  () => [props.modelValue, companyId.value, employeeId.value],
  ([open]) => {
    if (!open) return
    load()
  },
  { immediate: true },
)

function amountLabel(row) {
  return ctoAmountLabel(row)
}

function direction(row) {
  return ctoAmountDirection(row)
}

/** Earned rows read as a gain; usage is neutral because spending CTO is normal. */
function typeChipClass(row) {
  return direction(row) === 'in' ? 'dash-chip--good' : ''
}

function hasMeta(row) {
  return Boolean(row.reasonTag || row.createdByName || row.createdAtLabel || row.sourceLabel)
}

function close() {
  emit('update:modelValue', false)
}
</script>

<style scoped>
.cto-count {
  font-weight: 500;
  color: var(--dash-ink-4);
}

/* ── Loading / error ── */
.cto-state {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 4px;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}

.cto-state--error {
  color: var(--dash-critical);
}

.cto-retry {
  margin-left: 4px;
  padding: 0 10px;
  color: var(--dash-accent);
}

/* ── Ledger rows ── */
.cto-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cto-row {
  padding: 10px 12px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
  box-shadow: var(--dash-shadow-xs);
}

.cto-row__top {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.cto-row__date {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink);
  white-space: nowrap;
}

.cto-row__type {
  flex-shrink: 0;
}

.cto-row__spacer {
  flex: 1;
}

/* The figure is the point of the row, so it takes the ink and the weight; an
   earned row is the only one that gets a colour, because spending CTO is a
   normal use of the balance rather than a fault. */
.cto-row__amount {
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
  white-space: nowrap;
}

.cto-row__amount.is-in {
  color: var(--dash-good);
}

.cto-row__amount.is-zero,
.cto-row__amount.is-unknown {
  font-weight: 400;
  color: var(--dash-ink-4);
}

.cto-row__reason {
  margin: 6px 0 0;
  font-size: var(--wg-t-xs);
  line-height: 1.45;
  color: var(--dash-ink-2);
  overflow-wrap: anywhere;
}

/* The figures behind a structured reason. Inline pairs rather than a grid: there
   are usually three or four, and a grid would turn one line of explanation into
   a block that reads like a second table. */
.cto-row__facts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 7px 0 0;
  padding: 0;
}

.cto-row__fact {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  margin: 0;
}

.cto-row__fact-label {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
}

.cto-row__fact-value {
  margin: 0;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
}

.cto-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 10px;
  margin-top: 7px;
  padding-top: 7px;
  border-top: 1px solid var(--dash-line-soft);
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
}

.cto-row__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

/* ── Empty ── */
.cto-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 26px 12px 18px;
  text-align: center;
}

.cto-empty__title {
  margin: 8px 0 0;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
}

.cto-empty__sub {
  margin: 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}
</style>
