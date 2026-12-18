<template>
  <!-- The table pans sideways the same way the audit trail does: click-and-drag,
       a track drawn on contact, and a grab cursor only while there is somewhere
       to go. The overflow has to live in Quasar's `.q-table__middle` scrollport,
       so the minimum width is set on the inner <table> via `--att-grid-min`
       rather than on the QTable root. -->
  <div
    ref="scrollEl"
    class="att-table-wrap dash-sticky-table dash-scroll-x--reveal dash-page-body"
    :class="{
      'is-pannable': pannable,
      'is-scrolling': scrolling,
      'is-dragging': dragging,
    }"
    :style="{ '--att-grid-min': `${attTableMinWidth}px`, '--dash-grid-min': `${attTableMinWidth}px` }"
    role="region"
    aria-label="Attendance table"
    @pointerenter="measurePannable"
    @pointerdown.capture="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @scroll.passive.capture="onScroll"
  >
    <!-- The column strip lives outside the QTable body so only the headings
         can be sticky (position: sticky below) — the body table never sticks.
         It is built from the same `columns` descriptor and mirrors the body's
         horizontal scrollLeft so headings stay over their cells while panning. -->
    <StickyTableHead
      v-if="!loading"
      :columns="columns"
      :scroll-left="headerScrollLeft"
      :min-width="attTableMinWidth"
      :sort-by="props.sortBy"
      :descending="props.descending"
      @update:sort="$emit('update:sort', $event)"
    />

    <!-- Built from the same `columns` the table renders, so the placeholder's
         column edges are the table's and nothing shifts on load. -->
    <TableSkeleton
      v-if="loading"
      :columns="columns"
      :min-width="attTableMinWidth"
      wrap-class="dash-scroll-x att-tskel-wrap"
      aria-label="Loading attendance"
    />

    <q-table
      v-else
      :rows="rows"
      :columns="columns"
      row-key="id"
      flat
      class="dash-qtable att-table"
      hide-pagination
      hide-header
      :rows-per-page-options="[0]"
      separator="none"
      :pagination="tablePagination"
      :sort-method="keepGivenOrder"
      @update:pagination="onPaginationUpdate"
    >
      <template v-slot:body="props">
        <q-tr class="dash-qtable__row att-table__row">
          <!-- Every row is the same person while a single-employee range is
               active, so the date earns the lead column instead. Over a range
               with no employee chosen the date is the extra piece of context,
               so it follows the employee. -->
          <q-td v-if="!singleEmployee" key="employee" :props="props" class="att-table__td">
            <div class="who">
              <q-avatar
                v-if="photoOf(props.row)"
                size="32px"
                class="who__avatar"
                @click="$emit('view-photo', props.row.employee)"
              >
                <img :src="photoOf(props.row)" alt="" loading="lazy" />
              </q-avatar>
              <q-avatar
                v-else
                size="32px"
                class="who__avatar"
                :style="{ background: getAvatarColor(nameOf(props.row)) }"
                @click="$emit('view-photo', props.row.employee)"
              >
                <span class="who__initials">{{ getInitials(nameOf(props.row)) }}</span>
              </q-avatar>
              <span class="who__name">{{ nameOf(props.row) }}</span>
            </div>
          </q-td>
          <q-td
            v-if="singleEmployee || rangeActive"
            key="date"
            :props="props"
            class="att-table__td"
          >
            <span class="when">{{ rowDateLabel(props.row) }}</span>
          </q-td>

          <q-td key="work_type" :props="props" class="att-table__td">
            <!-- The leave type leads when the row is a leave day: it is what says
                 why there are no punches here. Work type is the fallback, and the
                 tone stays that of the record's own work type either way. -->
            <span
              v-if="props.row._leaveType || props.row.work_type"
              class="dash-chip work-type"
              :class="workTypeToneClass(props.row)"
            >
              {{ props.row._leaveType || props.row.work_type }}
              <q-tooltip :delay="250">{{ props.row._leaveType || props.row.work_type }}</q-tooltip>
            </span>
            <span v-else class="muted">—</span>
          </q-td>

          <q-td key="shift_name" :props="props" class="att-table__td">
            <div class="shift-cell">
              <span class="shift" :class="{ 'shift--empty': getShiftName(props.row) === '-' }">
                {{ getShiftName(props.row) }}
                <q-tooltip v-if="getShiftName(props.row) !== '-'" :delay="250">
                  {{ getShiftName(props.row) }}
                </q-tooltip>
              </span>
              <AttendanceLocationBadge :location="props.row._location" />
            </div>
          </q-td>

          <q-td key="time_in" :props="props" class="att-table__td">
            <AttendancePunchCell
              kind="in"
              :time="props.row.time_in"
              :timezone="props.row._timezone"
              :time-format="timeFormat"
              :selfie="props.row.time_in_selfie"
              :source="props.row.time_in_source || props.row.source"
              :locked="props.row._shiftLocked"
              :locked-reason="props.row._shiftLockedReason"
              @edit="$emit('edit-time', props.row, 'time_in')"
              @view-selfie="(url, title) => $emit('view-selfie', url, title)"
            />
          </q-td>

          <q-td key="time_out" :props="props" class="att-table__td">
            <AttendancePunchCell
              kind="out"
              :time="props.row.time_out"
              :timezone="props.row._timezone"
              :time-format="timeFormat"
              :selfie="props.row.time_out_selfie"
              :source="props.row.time_out_source || props.row.source"
              :locked="props.row._shiftLocked"
              :locked-reason="props.row._shiftLockedReason"
              @edit="$emit('edit-time', props.row, 'time_out')"
              @view-selfie="(url, title) => $emit('view-selfie', url, title)"
            />
          </q-td>

          <q-td key="duration" :props="props" class="att-table__td">
            <!-- Directly inside the cell rather than wrapped around the value:
                 Quasar anchors a tooltip to its parent element, so this way the
                 whole cell is the hit area and not just the 40px of digits. -->
            <q-tooltip v-if="hasDuration(props.row)" :delay="300">
              {{ hoursTooltipOf(props.row) }}
            </q-tooltip>
            <span class="duration dash-num" :class="{ 'duration--none': !hasDuration(props.row) }">
              {{ decimalOf(props.row) }}
            </span>
          </q-td>

          <q-td key="audit" :props="props" class="att-table__td att-table__td--audit">
            <button
              type="button"
              class="audit-btn"
              :class="auditToneClass(props.row)"
              :aria-label="`View audit trail for ${nameOf(props.row)}`"
              @click="$emit('view-audit', props.row)"
            >
              <q-icon name="o_visibility" size="16px" />
              <!-- A dot rather than a count: the row only ever has flags set or
                   not, and a number here would imply a tally that doesn't exist.
                   Once an admin has acknowledged the record there is nothing left
                   to chase, so the alert dot gives way to a settled check. -->
              <span v-if="isAcknowledged(props.row)" class="audit-btn__check">
                <q-icon name="check" size="9px" />
              </span>
              <span v-else-if="hasAuditFlags(props.row)" class="audit-btn__dot" />
              <q-tooltip>{{ auditTooltip(props.row) }}</q-tooltip>
            </button>
          </q-td>
        </q-tr>
      </template>

      <template v-slot:no-data>
        <div class="dash-empty">
          <span class="dash-featured-icon">
            <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_schedule'" size="20px" />
          </span>
          <p class="dash-empty__title">
            {{ isFiltered ? 'No records match these filters' : 'No attendance for this date' }}
          </p>
          <p class="dash-empty__sub">
            {{
              isFiltered
                ? 'Nothing here fits the current search and filters.'
                : 'Nobody has clocked in on this date yet. Pick another day, or add a record.'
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
 * Attendance records as a table, for laptop and desktop. AttendanceCardList
 * takes over at 1024px and below.
 *
 * Nine columns became six. Each punch's time, selfie and source are now one
 * cell (AttendancePunchCell) instead of three columns repeated twice, worked
 * hours read the backend's figure (see `attendanceDurationOf`) and print as
 * decimal hours with the h/m reading on hover, and work type — the least
 * load-bearing column, though it is also where a leave day is named —
 * drops out as the viewport narrows. The previous table was a fixed 700px minimum
 * that shrank its own type to 10px on tablet — both of which this replaces.
 */
import { computed } from 'vue'
import AttendancePunchCell from '@/components/pages/Attendance/AttendancePunchCell.vue'
import AttendanceLocationBadge from '@/components/pages/Attendance/AttendanceLocationBadge.vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { useStickyTable, withFluidColumnWidths } from 'src/composables/useStickyTable'
import {
  getEmployeeName,
  getEmployeePhoto,
  getInitials,
  getAvatarColor,
  getShiftName,
  workTypeToneClass,
  attendanceDurationLabelOf,
  attendanceDecimalHoursLabelOf,
  attendanceDecimalHoursOf,
  attendanceDurationOf,
} from '@/composables/utils/attendance'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  employees: { type: Array, default: () => [] },
  isFiltered: { type: Boolean, default: false },
  // Set while the list is narrowed to one employee over a date range: the
  // Employee column carries no information then, so Date takes its place.
  singleEmployee: { type: Boolean, default: false },
  // Any active date range. Without a single employee the rows span days, so
  // Date is shown beside Employee rather than replacing it.
  rangeActive: { type: Boolean, default: false },
  // Sort lives on the page, not here — see below.
  sortBy: { type: String, default: '' },
  descending: { type: Boolean, default: false },
  // The company's `time_format`, threaded to each punch cell. Defaulted rather
  // than required so the component still renders correctly before the page's
  // settings request answers.
  timeFormat: { type: String, default: '12h' },
})

const emit = defineEmits([
  'view-selfie',
  'view-photo',
  'edit-time',
  'clear-filters',
  'view-audit',
  'update:sort',
])

// `rows` is one page of an already-sorted list, so the header arrows only report
// which column the reader clicked; the page re-sorts every filtered record and
// hands back a fresh first page. Sorting here instead would shuffle the 25 rows
// on screen and leave matching records sitting on page 2.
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

// Every column is always rendered. The table now scrolls sideways like the
// audit trail, so a narrower viewport pans to Work type rather than dropping it
// and reading a leave row as an empty pair of punches.

// Shared horizontal-pan + detached sticky header behaviour.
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
} = useStickyTable(() => [
  props.loading,
  props.rows.length,
  props.singleEmployee,
  props.rangeActive,
])

const nameOf = (row) => getEmployeeName(row.employee, props.employees)
const photoOf = (row) => getEmployeePhoto(row.employee, props.employees)

const decimalOf = (row) => attendanceDecimalHoursLabelOf(row)
const hoursTooltipOf = (row) => attendanceDurationLabelOf(row)
const hasDuration = (row) => attendanceDurationOf(row) != null

const rowDate = (row) => row.date || row.attendance_date || row.log_date || ''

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

const columns = computed(() => {
  const cols = []

  if (!props.singleEmployee) {
    cols.push({
      name: 'employee',
      label: 'Employee',
      field: (row) => nameOf(row),
      align: 'left',
      // `width` is a proportional weight, not a fixed pixel size — the final
      // percentage is derived below from the active column set so the table
      // scales fluidly with its panel at every viewport.
      width: 184,
      sortable: true,
    })
  }

  if (props.singleEmployee || props.rangeActive) {
    cols.push({
      name: 'date',
      label: 'Date',
      field: (row) => rowDate(row),
      align: 'left',
      // Narrower than the employee column it can sit beside: "Mon, Dec 14, 2026"
      // is a fixed-width string, so 190px of lead column would only push the
      // punches off a 1280px laptop.
      width: 156,
      sortable: true,
    })
  }

  cols.push({
    name: 'work_type',
    label: 'Work type',
    field: 'work_type',
    align: 'left',
    // Sized to the chip, not the longest leave label: the freed weight goes to
    // Shift so the whole shift name reads without the tooltip. Long leave chips
    // ellipsize and reveal their full text on hover (the q-tooltip above).
    width: 112,
    sortable: true,
  })

  cols.push({
    name: 'shift_name',
    label: 'Shift',
    field: (row) => getShiftName(row),
    align: 'left',
    // Takes the slack Work type used to hold: full "05:00 PM - 10:00 PM - <site>"
    // names fit on desktop rather than truncating behind "Villa...".
    width: 200,
  })

  cols.push(
    {
      name: 'time_in',
      label: 'Time in',
      field: 'time_in',
      align: 'left',
      width: 150,
      sortable: true,
    },
    {
      name: 'time_out',
      label: 'Time out',
      field: 'time_out',
      align: 'left',
      width: 150,
      sortable: true,
    },
    {
      name: 'duration',
      label: 'Worked Hours',
      field: (row) => attendanceDecimalHoursOf(row),
      align: 'left',
      width: 102,
      sortable: true,
    },
    {
      name: 'audit',
      label: 'Audit',
      field: 'id',
      align: 'center',
      width: 56,
      headerClasses: 'text-center',
    },
  )

  return withFluidColumnWidths(cols)
})

// A comfort floor rather than the sum of the weights: above this the columns
// stay fluid and fill the panel (fits at 1440); below it the table pans
// horizontally instead of crushing the Work type / punch columns.
const ATT_TABLE_MIN_WIDTH = 860
const attTableMinWidth = computed(() => ATT_TABLE_MIN_WIDTH)

// ─── Audit ────────────────────────────────────────────────────────────────────
function hasAuditFlags(row) {
  return Boolean(row.flagged || row.is_suspicious || row.auto_closed)
}

function isAcknowledged(row) {
  return Boolean(row.acknowledged) && hasAuditFlags(row)
}

// Worst state wins the colour, matching the chip order inside the dialog — except
// once acknowledged, where the record reads as settled rather than outstanding.
function auditToneClass(row) {
  if (isAcknowledged(row)) return 'audit-btn--good'
  if (row.is_suspicious) return 'audit-btn--critical'
  if (row.flagged) return 'audit-btn--warn'
  if (row.auto_closed) return 'audit-btn--info'
  return null
}

function auditTooltip(row) {
  const states = []
  if (row.is_suspicious) states.push('Suspicious')
  if (row.flagged) states.push('Flagged')
  if (row.auto_closed) states.push('Auto-closed')
  if (!states.length) return 'View audit trail'
  if (row.acknowledged) return `${states.join(' · ')} — acknowledged`
  return `${states.join(' · ')} — view audit trail`
}
</script>

<style scoped>
.att-table-wrap {
  padding: 0 6px;
}

/* Horizontal gutter matches the sticky header strip's 8px so header labels and
   body cells share the same edges at every width. Shared strip chrome lives in
   dashboard.scss (`.dash-sticky-table*`). */
.att-table-wrap :deep(.dash-sticky-table__th) {
  padding: 13px 8px 11px;
}

.att-table :deep(.att-table__td) {
  padding-left: 8px;
  padding-right: 8px;
}

/* The card reset, header strip, row rhythm, hover plate and dividers all come
   from `dash-qtable` in src/css/dashboard.scss. This file used to restate every
   one of them behind `:deep()` and `!important`; the only difference from the
   system was a 10px row padding against its 11px, which is why an attendance
   row sat a pixel shorter than an employees row on the same screen. */

/* ── Employee ── */
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.who__avatar {
  flex-shrink: 0;
  cursor: pointer;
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
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── Duration ── */
.duration {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink-2);
  white-space: nowrap;
}

/* A record with no clock-out has no duration to report; the em dash is the
   answer, and tinting it like a value would read as a very short shift. */
.duration--none {
  font-weight: 400;
  color: var(--dash-ink-4);
}

/* ── Audit ── */
.att-table__td--audit,
.att-table :deep(.att-table__th--audit) {
  text-align: center;
}

.audit-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--dash-line, #eaecf0);
  border-radius: 7px;
  background: var(--dash-surface, #fff);
  color: var(--dash-ink-3, #667085);
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.audit-btn:hover {
  background: var(--dash-hover, #f9fafb);
  border-color: var(--dash-line-strong, #d0d5dd);
  color: var(--dash-ink, #101828);
}

/* Tinted only when the row actually carries a flag, so a clean table stays quiet
   and the exceptions are what catch the eye. */
.audit-btn--warn {
  border-color: var(--dash-warn-line, #fedf89);
  background: var(--dash-warn-bg, #fffaeb);
  color: var(--dash-warn, #b54708);
}

.audit-btn--critical {
  border-color: var(--dash-critical-line, #fecdca);
  background: var(--dash-critical-bg, #fef3f2);
  color: var(--dash-critical, #b42318);
}

.audit-btn--info {
  border-color: var(--dash-info-line, #c7d2fe);
  background: var(--dash-info-bg, #eef2ff);
  color: var(--dash-info, #2e4fd4);
}

/* Settled: the flag is still on the record, but somebody has signed off on it. */
.audit-btn--good {
  border-color: var(--dash-good-line, #abefc6);
  background: var(--dash-good-bg, #ecfdf3);
  color: var(--dash-good, #067647);
}

.audit-btn__dot {
  position: absolute;
  top: -3px;
  right: -3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 2px var(--dash-surface, #fff);
}

.audit-btn__check {
  position: absolute;
  top: -4px;
  right: -4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--dash-good-mark, #17b26a);
  color: #fff;
  box-shadow: 0 0 0 2px var(--dash-surface, #fff);
}

/* Stands in for .who__name in the lead column during a single-employee range */
.when {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}

.work-type {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
  text-transform: capitalize;
}

.shift-cell {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.shift {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--dash-ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: block;
  cursor: help;
}

/* The empty placeholder has nothing to reveal, so it carries no help cursor. */
.shift--empty {
  cursor: default;
}

.muted {
  color: var(--dash-ink-4);
}

.empty-btn {
  margin-top: 6px;
  padding: 0 12px;
  height: 32px;
  border-radius: var(--dash-r-md);
  font-weight: 500;
  color: var(--dash-ink-2);
}

/* Laptop runs the table at its tightest — three columns and less cell padding.
   At 1024px and below the card list takes over, so nothing here has to go narrower. */
@media (max-width: 1279px) {
  .att-table-wrap {
    padding: 0 2px;
  }
  .att-table-wrap :deep(.dash-sticky-table__th) {
    padding: 12px 6px 10px;
  }
  .att-table :deep(.att-table__td) {
    padding: 10px 6px !important;
  }
}
</style>

<style>
/* TableSkeleton's root is rendered by a child component, so this panel's scoped
   styles can't reach it. The wrapper keeps the same side padding the live table
   sits in, so the placeholder stays put when the data lands. */
.att-tskel-wrap {
  padding: 0 6px;
}
</style>
