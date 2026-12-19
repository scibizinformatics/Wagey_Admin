<template>
  <div
    ref="scrollEl"
    class="ct-table-wrap dash-sticky-table dash-scroll-x--reveal dash-page-body"
    :class="{
      'is-pannable': pannable,
      'is-scrolling': scrolling,
      'is-dragging': dragging,
    }"
    :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
    role="region"
    aria-label="Card taps table"
    @pointerenter="measurePannable"
    @pointerdown.capture="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @scroll.passive.capture="onScroll"
  >
    <StickyTableHead
      v-if="!loading"
      :columns="columns"
      :scroll-left="headerScrollLeft"
      :min-width="tableMinWidth"
      :sort-by="props.sortBy"
      :descending="props.descending"
      @update:sort="onPaginationUpdate"
    />

    <q-table
      :rows="rows"
      :columns="columns"
      row-key="key"
      flat
      :loading="loading"
      class="dash-qtable ct-table"
      hide-pagination
      hide-header
      :rows-per-page-options="[0]"
      separator="none"
      :pagination="tablePagination"
      :sort-method="keepGivenOrder"
      @update:pagination="onPaginationUpdate"
    >
      <template v-slot:body="props">
        <q-tr class="dash-qtable__row ct-table__row">
          <!-- Every row is the same person while a single-employee range is
               active, so the date earns the lead column instead. -->
          <q-td v-if="singleEmployee" key="date" :props="props" class="ct-table__td">
            <span class="ct-when">{{ rowDateLabel(props.row) }}</span>
          </q-td>
          <q-td v-else key="employee" :props="props" class="ct-table__td">
            <div class="ct-who">
              <!-- A face when the name resolves to exactly one roster employee
                   who has one, otherwise initials on their identity colour —
                   the same construction as the Audit table. -->
              <q-avatar v-if="props.row.avatar?.pictureUrl" size="34px" class="ct-who__avatar">
                <img :src="props.row.avatar.pictureUrl" :alt="props.row.employee_name" />
              </q-avatar>
              <q-avatar
                v-else
                size="34px"
                class="ct-who__avatar"
                :style="{ background: props.row.avatar?.color }"
              >
                <span class="ct-who__initials">{{ props.row.avatar?.initials || '?' }}</span>
              </q-avatar>
              <span class="ct-who__name">{{ props.row.employee_name }}</span>
            </div>
          </q-td>

          <q-td key="first_tap" :props="props" class="ct-table__td">
            <span class="ct-time dash-num">{{ timeLabel(props.row.first_tap) }}</span>
          </q-td>

          <q-td key="last_tap" :props="props" class="ct-table__td">
            <span class="ct-time dash-num">{{ timeLabel(props.row.last_tap) }}</span>
          </q-td>

          <q-td key="duration" :props="props" class="ct-table__td">
            <span class="ct-time dash-num">{{ durationLabel(props.row) }}</span>
            <!-- The server's own "2h 9m 32s", verbatim. Two decimals of an hour
                 is 36 seconds, so the cell rounds away the very detail this
                 hover exists to show — and it is the reading the server
                 actually sent, which is worth having somewhere on screen. No
                 hover on a touch screen, so the card list below cannot offer
                 this; that is the one place the seconds are out of reach.

                 Directly inside the cell rather than wrapped around the value:
                 Quasar anchors a tooltip to its parent element, so this way the
                 whole cell is the hit area and not just the digits. -->
            <q-tooltip v-if="props.row?.duration" :delay="300">
              {{ props.row.duration }}
            </q-tooltip>
          </q-td>

          <q-td key="tap_count" :props="props" class="ct-table__td">
            <button
              type="button"
              class="ct-taps-btn"
              :aria-label="`View the ${tapCount(props.row)} taps on ${rowDateLabel(props.row)}`"
              @click="$emit('view-taps', props.row)"
            >
              <span class="ct-taps-btn__count dash-num">{{ tapCount(props.row) }}</span>
              <q-icon name="o_visibility" size="15px" />
              <q-tooltip>View all taps</q-tooltip>
            </button>
          </q-td>
        </q-tr>
      </template>

      <template v-slot:no-data>
        <div v-if="!loading" class="dash-empty">
          <span class="dash-featured-icon">
            <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_contactless'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ isFiltered ? 'No taps match these filters' : 'No card taps for this date' }}
          </p>
          <p class="dash-empty__sub">
            {{
              isFiltered
                ? 'Nothing here fits the current search and filters.'
                : 'No access cards were tapped on this date. Pick another day, or open the date range to review a longer span.'
            }}
          </p>
          <q-btn
            v-if="isFiltered"
            outline
            no-caps
            dense
            size="12px"
            icon="filter_alt_off"
            label="Clear filters"
            class="ct-empty-btn"
            @click="$emit('clear-filters')"
          />
        </div>
      </template>
    </q-table>
  </div>
</template>

<script setup>
/**
 * Card taps as a table, for laptop and desktop. CardTapsCardList takes over
 * at 1024px and below.
 *
 * Five columns: the employee (or the date, during a single-employee range) and
 * the four facts that describe a day's tapping — first tap, last tap, duration
 * and tap count. Sort lives on the page, not here: `rows` is one page of an
 * already-sorted list, so the header arrows only report which column was
 * clicked, exactly as AttendanceTable does.
 */
import { computed } from 'vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'
import { durationDecimalHoursLabelOf, tapCount } from '@/composables/utils/cardTaps'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
  // Set while the list is narrowed to one employee over a date range: the
  // Employee column carries no information then, so Date takes its place.
  singleEmployee: { type: Boolean, default: false },
  // Sort lives on the page, not here — see header comments.
  sortBy: { type: String, default: '' },
  descending: { type: Boolean, default: false },
})

const emit = defineEmits(['view-taps', 'clear-filters', 'update:sort'])

// `rows` is one page of an already-sorted list, so the header arrows only report
// which column the reader clicked; the page re-sorts every filtered record and
// hands back a fresh first page.
const tablePagination = computed(() => ({
  sortBy: props.sortBy || null,
  descending: props.descending,
  page: 1,
  rowsPerPage: 0,
}))

function onPaginationUpdate(value) {
  emit('update:sort', {
    sortBy: value?.sortBy || '',
    descending: Boolean(value?.descending),
  })
}

const keepGivenOrder = (rows) => rows

function rowDate(row) {
  return row?.date || ''
}

// A bare YYYY-MM-DD parses as UTC and can shift a day west of Greenwich, so pin
// it to local midnight before formatting.
function rowDateLabel(row) {
  const iso = rowDate(row)
  if (!iso) return '—'
  const date = new Date(`${iso}T00:00:00`)
  if (isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function timeLabel(tap) {
  return tap || '—'
}

function durationLabel(row) {
  return durationDecimalHoursLabelOf(row)
}

// Widths are pixel floors sized to the content (avatar + name or full date
// string, tap times, duration, taps button); the table scrolls horizontally
// rather than clipping. The first column absorbs spare width.
const grid = computed(() => {
  const employeeFloor = employeeColumnFloor(
    props.rows.map((row) => row?.employee_name || ''),
    { base: 230, avatar: 34, gap: 10, pad: 24 },
  )
  const cols = [
    props.singleEmployee
      ? {
          name: 'date',
          label: 'Date',
          field: (row) => rowDate(row),
          align: 'left',
          minWidth: 200,
          width: 200,
          sortable: true,
        }
      : {
          name: 'employee',
          label: 'Employee',
          field: (row) => row?.employee_name || '',
          align: 'left',
          minWidth: employeeFloor,
          width: employeeFloor,
          sortable: true,
        },
    {
      name: 'first_tap',
      label: 'First tap',
      field: (row) => row?.first_tap || '',
      align: 'left',
      minWidth: 130,
      width: 130,
    },
    {
      name: 'last_tap',
      label: 'Last tap',
      field: (row) => row?.last_tap || '',
      align: 'left',
      minWidth: 130,
      width: 130,
    },
    {
      name: 'duration',
      label: 'Duration',
      field: (row) => row?.duration || '',
      align: 'left',
      minWidth: 130,
      width: 130,
    },
    {
      name: 'tap_count',
      label: 'Taps',
      field: (row) => tapCount(row),
      align: 'left',
      minWidth: 110,
      width: 110,
      sortable: true,
    },
  ]

  const minWidth = resolveFluidColumns(cols)
  return { columns: cols, minWidth }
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
} = useStickyTable(() => [props.loading, props.rows.length, props.singleEmployee])
</script>

<style scoped>
.ct-table-wrap {
  padding: 0 6px;
}

/* ── Employee / Date ── */
.ct-who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.ct-who__avatar {
  flex-shrink: 0;
}
.ct-who__initials {
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: #fff;
}
.ct-who__name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}
.ct-when {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
}

/* ── Tap facts ── */
.ct-time {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink);
  white-space: nowrap;
}

/* ── Tap-count button ── */
.ct-taps-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px 4px 9px;
  border: 1px solid var(--dash-line-strong);
  border-radius: var(--dash-r-sm);
  background: var(--dash-surface);
  color: var(--dash-ink-3);
  font-family: inherit;
  cursor: pointer;
  transition:
    border-color var(--dash-fast, 0.15s) var(--dash-ease, ease),
    color var(--dash-fast, 0.15s) var(--dash-ease, ease),
    background var(--dash-fast, 0.15s) var(--dash-ease, ease);
}
.ct-taps-btn:hover {
  border-color: var(--dash-accent);
  color: var(--dash-accent);
  background: var(--dash-accent-bg);
}
.ct-taps-btn__count {
  font-size: var(--wg-t-xs);
  font-weight: 600;
}

.ct-empty-btn {
  margin-top: 10px;
}
</style>
