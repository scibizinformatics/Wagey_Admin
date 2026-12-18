<template>
  <div class="aud-toolbar">
    <!-- Which trail is being shown. First in the row because it is a mode switch
         rather than a filter: it decides what the controls after it filter. The
         options come from the same descriptors that supply the table's columns, so
         a source can never be listed here without a vocabulary. -->
    <q-select
      :model-value="sourceKey"
      :options="AUDIT_SOURCE_KEYS"
      emit-value
      map-options
      dense
      outlined
      hide-bottom-space
      class="aud-source dash-field"
      aria-label="Choose which audit trail to show"
      @update:model-value="(value) => emit('update:source', value)"
    >
      <template v-slot:prepend>
        <q-icon name="o_switch_account" size="16px" />
      </template>
    </q-select>

    <!-- Whose activity, on the one source that is about a single person. The
         control exists because the source asks for it (`requiresEmployee`), not
         because of a branch on its key: a second per-employee source would get the
         same picker without this template changing.

         `fill-input` puts the chosen label into the input; `hide-selected` is what
         stops Quasar also drawing the selected-value span beside it, which is how
         the same name ended up printed twice. `spellcheck` is off because a
         person's name is not a misspelling.

         It sits before the filters because it is the subject of the request rather
         than a narrowing of it — until it is set, there is nothing to narrow. -->
    <q-select
      v-if="source.requiresEmployee"
      :model-value="employee"
      :options="filteredEmployees"
      emit-value
      map-options
      dense
      outlined
      use-input
      fill-input
      hide-selected
      input-debounce="0"
      clearable
      spellcheck="false"
      hide-bottom-space
      :loading="rosterLoading"
      class="aud-employee dash-field"
      aria-label="Choose whose activity to show"
      @filter="onEmployeeFilter"
      @update:model-value="(value) => emit('update:employee', value ?? '')"
    >
      <template v-slot:prepend>
        <q-icon name="o_badge" size="16px" />
      </template>
      <template v-slot:no-option>
        <q-item>
          <q-item-section class="aud-employee__empty">{{ rosterEmptyText }}</q-item-section>
        </q-item>
      </template>
    </q-select>

    <!-- Search, hidden on a source that declares `hideSearch`. The activity feed
         is a list of server-composed sentences for one person, and its own module
         and date controls already answer the questions a search box would. -->
    <q-input
      v-if="!source.hideSearch"
      ref="searchRef"
      :model-value="search"
      :placeholder="source.searchPlaceholder"
      dense
      outlined
      clearable
      hide-bottom-space
      debounce="200"
      class="aud-search dash-field"
      @update:model-value="(value) => emit('update:search', value ?? '')"
    >
      <template v-slot:prepend>
        <q-icon name="search" size="18px" />
      </template>
    </q-input>

    <!-- Kind filter — omitted when the source has only one kind. A dropdown whose
         every option means the same thing (payroll transfers record one kind of
         event) narrows nothing, and an inert control reads as a broken one.

         On the employee-activity feed these options are modules rather than kinds
         of change, and the descriptor says so through `filterLabel`; the chip in
         the table keeps showing the action. -->
    <q-select
      v-if="source.kindFilters.length > 1"
      :model-value="kind"
      :options="source.kindFilters"
      emit-value
      map-options
      dense
      outlined
      hide-bottom-space
      class="aud-filter dash-field"
      :aria-label="source.filterLabel || 'Filter by kind of change'"
      @update:model-value="(value) => emit('update:kind', value)"
    >
      <template v-slot:prepend>
        <q-icon name="o_filter_alt" size="16px" />
      </template>
    </q-select>

    <!-- Shift date span.
         A calendar the reader drags across, not a pair of typed date fields:
         picking "the week the roster kept moving" is a shape you recognise on a
         month grid and have to reconstruct from two ISO strings. The presets
         cover the spans people actually ask for, so the calendar is for the
         one time they want something else. -->
    <q-btn
      outline
      no-caps
      dense
      size="12px"
      icon="o_event"
      :label="rangeLabel"
      class="aud-range-btn"
      :class="{ 'aud-range-btn--on': hasRange }"
    >
      <!-- The explanation lives inside the menu rather than in a tooltip on the
           button: a tooltip anchored under the button would sit on top of the
           menu the same click opens. -->
      <q-menu anchor="bottom left" self="top left" class="aud-range-menu">
        <div class="aud-range">
          <p class="aud-range__title">{{ source.rangeTitle }}</p>
          <div class="aud-range__presets">
            <button
              v-for="preset in availablePresets"
              :key="preset.key"
              type="button"
              class="aud-range__preset"
              :class="{ 'aud-range__preset--on': activePreset === preset.key }"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
          </div>

          <q-date
            :model-value="calendarModel"
            range
            minimal
            mask="YYYY-MM-DD"
            class="aud-range__cal"
            @update:model-value="onCalendar"
          />

          <div class="aud-range__foot">
            <span class="aud-range__read">{{ rangeReadout }}</span>
            <q-btn
              flat
              dense
              no-caps
              size="12px"
              label="Clear"
              class="aud-range__clear"
              :disable="!hasRange"
              @click="clearRange"
            />
          </div>
        </div>
      </q-menu>
    </q-btn>

    <q-select
      :model-value="sort"
      :options="source.sortOptions"
      emit-value
      map-options
      dense
      outlined
      hide-bottom-space
      class="aud-filter aud-filter--sort dash-field"
      aria-label="Sort changes"
      @update:model-value="(value) => emit('update:sort', value)"
    >
      <template v-slot:prepend>
        <q-icon name="o_swap_vert" size="16px" />
      </template>
    </q-select>

    <span class="aud-toolbar__count dash-num">
      {{ count.toLocaleString() }} {{ count === 1 ? source.singular : source.plural }}
    </span>

    <q-btn
      flat
      dense
      round
      size="sm"
      icon="refresh"
      :loading="loading"
      class="aud-refresh"
      aria-label="Refresh"
      @click="emit('refresh')"
    >
      <q-tooltip>Refresh</q-tooltip>
    </q-btn>
  </div>
</template>

<script setup>
/**
 * Audit trail toolbar: which trail, which changes, over which dates, in what order.
 *
 * Every control here narrows or reorders the *whole* trail the page holds, not
 * the page slice on screen — the page applies them before it cuts a page out,
 * so "Oldest first" means the oldest change there is and not the oldest of the
 * fifty currently rendered.
 *
 * Everything that differs between the sources — the search placeholder, the
 * secondary filter's options and label, the sort options, the date span's title —
 * is read off the `source` descriptor rather than hardcoded here. That is what
 * stops this toolbar describing contract changes with the words for shifts.
 *
 * The employee picker is the one control that is not a filter: the activity feed
 * is *about* one person, so the descriptor declares `requiresEmployee` and the
 * control appears only there. It emits the value the endpoint's path wants and the
 * page decides what to do with it — this component never fetches. A source that
 * declares `hideSearch` also drops the search box: the activity feed's module and
 * date controls already answer the question a search field would.
 *
 * The date span filters on the day the entry is filed under — the shift date on
 * the first two sources, the recorded day on attendance, and on the activity feed
 * the day the action happened — and the control says which in the source's own
 * words. It deliberately does not filter on the raw `updated_at` stamp: that
 * arrives pre-formatted in the server's timezone and is only ever parsed well
 * enough to sort by, which is not a good enough basis for including or excluding a
 * row.
 */
import { computed, ref } from 'vue'
import { AUDIT_SOURCE_KEYS, auditSource } from 'src/composables/utils/auditSources'
import { longLabel, shiftIso, todayIso } from 'src/composables/utils/calendarDate'

const props = defineProps({
  search: { type: String, default: '' },
  kind: { type: String, default: 'all' },
  sort: { type: String, default: 'newest' },
  /** Which trail is showing. The switch, not a filter — see the template. */
  sourceKey: { type: String, default: 'shifts' },
  /** `{ from, to }` as ISO days, either side null for "open". */
  range: { type: Object, default: () => ({ from: null, to: null }) },
  count: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
  /** The picked employee, on a source that declares `requiresEmployee`. */
  employee: { type: [String, Number], default: '' },
  /** Picker options: `{ value, label, caption, pictureUrl, initials, color }`. */
  employees: { type: Array, default: () => [] },
  rosterLoading: { type: Boolean, default: false },
  /** True when the roster fetch failed, so the picker can say why it is empty. */
  rosterFailed: { type: Boolean, default: false },
})

const emit = defineEmits([
  'update:search',
  'update:kind',
  'update:sort',
  'update:range',
  'update:source',
  'update:employee',
  'refresh',
])

/** The descriptor behind `sourceKey`. Falls back rather than throwing, so an
 *  unknown key degrades to the default trail instead of a blank toolbar. */
const source = computed(() => auditSource(props.sourceKey))

const searchRef = ref(null)

// ─── Employee picker ──────────────────────────────────────────────────────────
// Filtered against a copy, never `props.employees` itself: the page shares that
// list with the avatar index, and narrowing it here would leave every other row
// without a face. The same arrangement the attendance pickers use.
const employeeNeedle = ref('')

const filteredEmployees = computed(() => {
  const needle = employeeNeedle.value.trim().toLowerCase()
  if (!needle) return props.employees
  return props.employees.filter((option) =>
    `${option.label ?? ''} ${option.caption ?? ''}`.toLowerCase().includes(needle),
  )
})

/** The picked employee's label, to recognise QSelect echoing it back as input. */
const employeeLabel = computed(() => {
  const picked = String(props.employee ?? '')
  if (!picked) return ''
  return String(props.employees.find((option) => String(option.value) === picked)?.label ?? '')
})

function onEmployeeFilter(value, update) {
  update(() => {
    // `fill-input` puts the selected name in the box and `showPopup` re-runs the
    // filter with it, so reopening the menu with somebody chosen would list only
    // that one person. An echo of the selection means "no filter".
    const typed = value || ''
    employeeNeedle.value = typed === employeeLabel.value ? '' : typed
  })
}

/** Why the menu has nothing to offer. Permission is not the question here — the
 *  roster either has not arrived, did not load, or holds nobody still employed, and
 *  the picker says which. */
const rosterEmptyText = computed(() => {
  if (props.rosterFailed) return 'Employee list did not load — refresh to try again'
  if (props.rosterLoading) return 'Loading employees…'
  return 'No active employees'
})

// Exposed so the page's "/" shortcut can put the cursor here, matching the
// other list pages.
defineExpose({
  focusSearch: () => searchRef.value?.focus(),
})

// ─── Presets ──────────────────────────────────────────────────────────────────
// `todayIso()` is called inside each preset rather than captured once: this
// toolbar can outlive a local midnight on a tab left open, and a stale "today"
// would quietly shift every span by a day.
const PRESETS = [
  { key: 'all', label: 'All dates', span: () => ({ from: null, to: null }) },
  {
    key: '7',
    label: 'Last 7 days',
    span: () => ({ from: shiftIso(todayIso(), -6), to: todayIso() }),
  },
  {
    key: '30',
    label: 'Last 30 days',
    span: () => ({ from: shiftIso(todayIso(), -29), to: todayIso() }),
  },
  {
    key: 'ahead',
    // Roster edits land ahead of the day they affect, and "what has been moved
    // on next week" is the question this page gets asked before a week starts.
    label: 'Next 14 days',
    span: () => ({ from: todayIso(), to: shiftIso(todayIso(), 14) }),
  },
]

const hasRange = computed(() => Boolean(props.range?.from || props.range?.to))

/**
 * The presets this source offers.
 *
 * A source may declare `rangePresets`; attendance drops "Next 14 days" because
 * nothing in its trail is dated ahead of today, and a chip that can only ever
 * come back empty is a question the data cannot answer. Undeclared means all of
 * them, which is what the first two sources want.
 */
const availablePresets = computed(() => {
  const keys = props.source?.rangePresets
  return Array.isArray(keys) ? PRESETS.filter((preset) => keys.includes(preset.key)) : PRESETS
})

/** Which preset, if any, the current span is exactly. */
const activePreset = computed(() => {
  const { from = null, to = null } = props.range || {}
  const match = availablePresets.value.find((preset) => {
    const span = preset.span()
    return (span.from || null) === (from || null) && (span.to || null) === (to || null)
  })
  return match?.key ?? null
})

function applyPreset(preset) {
  emit('update:range', preset.span())
}

function clearRange() {
  emit('update:range', { from: null, to: null })
}

// ─── Calendar ─────────────────────────────────────────────────────────────────
/**
 * QDate wants `{ from, to }` for a span and a bare string for a single day, and
 * hands back whichever the reader produced. A half-open span has no QDate
 * representation, so it shows as the day that is set.
 */
const calendarModel = computed(() => {
  const { from, to } = props.range || {}
  if (from && to) return from === to ? from : { from, to }
  return from || to || null
})

function onCalendar(value) {
  if (!value) {
    clearRange()
    return
  }
  if (typeof value === 'string') {
    // A single click is a one-day span rather than an open-ended one, which is
    // what a reader clicking one square means.
    emit('update:range', { from: value, to: value })
    return
  }
  emit('update:range', { from: value.from || null, to: value.to || null })
}

// ─── Labels ───────────────────────────────────────────────────────────────────
const rangeLabel = computed(() => {
  const { from, to } = props.range || {}
  if (!from && !to) return 'All dates'
  const preset = availablePresets.value.find((p) => p.key === activePreset.value)
  if (preset && preset.key !== 'all') return preset.label
  if (from && to) return from === to ? longLabel(from) : `${longLabel(from)} – ${longLabel(to)}`
  return from ? `From ${longLabel(from)}` : `Until ${longLabel(to)}`
})

const rangeReadout = computed(() => {
  const { from, to } = props.range || {}
  // "Every date" rather than "Every shift date": the span is over the day the
  // change concerns, and on the contract tab that is not a shift.
  if (!from && !to) return 'Every date'
  if (from && to) return from === to ? longLabel(from) : `${longLabel(from)} – ${longLabel(to)}`
  return from ? `${longLabel(from)} onwards` : `Up to ${longLabel(to)}`
})
</script>

<style scoped>
.aud-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dash-line);
  flex-wrap: wrap;
}

/* ── Search ── */
.aud-search {
  flex: 1 1 200px;
  min-width: 0;
  max-width: 300px;
}
.aud-search :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.aud-search :deep(.q-field__native) {
  font-size: var(--wg-t-sm);
  color: var(--dash-ink);
}
.aud-search :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}

/* ── Selects ── */
/* The source switch is the widest control in the row, because its labels are
   full phrases ("Shift changes") rather than the short nouns the filters use. It
   leads the toolbar so the width it needs is spent where the eye lands first. */
.aud-source {
  width: 190px;
  flex-shrink: 0;
}
.aud-source :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.aud-source :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink);
  min-height: 34px;
  padding: 0;
}
.aud-source :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}

.aud-filter {
  width: 165px;
  flex-shrink: 0;
}
.aud-filter--sort {
  width: 158px;
}
.aud-filter :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.aud-filter :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink);
  min-height: 34px;
  padding: 0;
}
.aud-filter :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}

/* ── Employee picker ── */
/* Wider than the other selects: a person's full name is the option's label, and a
   truncating picker is the one control that cannot afford to hide its answer. */
.aud-employee {
  width: 230px;
  flex-shrink: 0;
}
.aud-employee :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
.aud-employee :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
  min-height: 34px;
  padding: 0;
}
.aud-employee :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}
.aud-employee__empty {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}

/* ── Date span ── */
.aud-range-btn {
  height: 34px;
  flex-shrink: 0;
  padding: 0 11px;
  border-radius: var(--dash-r-md);
  color: var(--dash-ink-2);
  font-weight: 500;
}
.aud-range-btn :deep(.q-btn__content) {
  gap: 6px;
}
/* A set filter is marked by a tinted face, not by a saturated outline — the
   control sits in a row of neutral chrome and a hard ring would shout across
   it. */
.aud-range-btn--on {
  background: var(--dash-accent-bg);
  color: var(--dash-accent);
}

/* Sized to the calendar, not to the presets. Quasar fixes `.q-date` at a
   290px width, so a menu any wider than that leaves a band of dead space down
   the calendar's right edge — which is what the preset row, the widest thing
   in here, used to do. The presets wrap onto a second line instead; they are
   chips and read fine on two rows, whereas a stretched month grid does not. */
.aud-range {
  padding: 10px;
  width: 310px;
}

.aud-range__title {
  margin: 0 0 8px;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--dash-ink-4);
}

.aud-range__presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.aud-range__preset {
  padding: 4px 10px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-pill);
  background: var(--dash-surface);
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-ink-2);
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    border-color var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.aud-range__preset:hover {
  background: var(--dash-n-50);
  border-color: var(--dash-line-strong);
}
.aud-range__preset--on {
  background: var(--dash-accent-bg);
  border-color: var(--dash-info-line);
  color: var(--dash-accent);
}

.aud-range__cal {
  box-shadow: none;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  /* Fills the menu whatever its width, so the two cannot drift apart again.
     `min-width` has to be reset because Quasar's own 290px floor sits on this
     same element and would otherwise overflow a narrower menu. */
  width: 100%;
  min-width: 0;
}

.aud-range__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
}

.aud-range__read {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
  font-variant-numeric: tabular-nums;
}

.aud-range__clear {
  color: var(--dash-ink-3);
}

/* ── Count + refresh ── */
.aud-toolbar__count {
  margin-left: auto;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.aud-refresh {
  color: var(--dash-ink-3);
  flex-shrink: 0;
}
.aud-refresh:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

@media (max-width: 1024px) {
  .aud-toolbar {
    padding: 10px 12px;
  }
  .aud-search {
    max-width: none;
  }
  /* The count stops claiming the row's spare space once the controls wrap;
     pinned right on its own line it reads as a stray figure. */
  .aud-toolbar__count {
    margin-left: 0;
  }
}
</style>
