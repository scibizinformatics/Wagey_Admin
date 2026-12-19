<template>
  <div class="aud-tbl dash-page-body">
    <!-- Built from the same column list the table renders, so the placeholder's
         column edges are the table's and nothing shifts on load. -->
    <TableSkeleton v-if="loading" :columns="columns" :min-width="tableMinWidth" />

    <div v-else-if="!rows.length" class="dash-empty">
      <span class="dash-featured-icon">
        <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_history'" size="20px" />
      </span>
      <p class="dash-empty__title">
        {{ isFiltered ? 'Nothing matches this filter' : shownTitle }}
      </p>
      <p class="dash-empty__sub">
        {{ isFiltered ? FILTERED_SUB : shownSub }}
      </p>
      <q-btn
        v-if="isFiltered"
        outline
        no-caps
        dense
        size="12px"
        icon="filter_alt_off"
        label="Clear filters"
        class="aud-tbl__empty-btn"
        @click="$emit('clear-filters')"
      />
    </div>

    <!-- The table pans sideways, the way the disbursement review table does:
         click-and-drag, a track drawn on contact, and a grab cursor only while
         there is somewhere to go. Three pieces have to agree for that to work —
         see `DisbursementTableCard.vue` and `utils/dragScroll.js`:

           - the overflow must be inside Quasar's `.q-table__middle` scrollport, so
             the minimum width lives on the inner <table> (`.dash-sticky-table` in
             `dashboard.scss` reads `--dash-grid-min` bound below) rather than on
             the QTable root. A root min-width overflows the outer wrapper instead,
             where the reveal rules style an element that is not scrolling and a
             drag writes `scrollLeft` to a box with no overflow;
           - `--reveal` draws the track on contact rather than permanently, because
             this table overflows at widths where `.dash-scroll-x` deliberately hides
             its track;
           - the skeleton scrolls in `.dash-tskel`, which `resolveScrollport` also
             knows about, so loading and loaded behave the same. -->
    <div
      v-else
      ref="scrollEl"
      class="dash-sticky-table dash-scroll-x--reveal aud-tbl__scroll"
      :class="{
        'is-pannable': pannable,
        'is-scrolling': scrolling,
        'is-dragging': dragging,
      }"
      :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
      role="region"
      :aria-label="`${source.label} table`"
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
      />

      <q-table
        :rows="rows"
        :columns="columns"
        row-key="key"
        flat
        hide-pagination
        hide-header
        :rows-per-page-options="[0]"
        class="dash-qtable aud-grid"
      >
        <!-- Header and body both iterate the descriptor's columns rather than
             naming six of them here. The sources no longer share a column set —
             attendance has no before/after "move" and adds a reason and a punch —
             so a hardcoded row would put the wrong heading above the wrong cell
             with nothing failing. -->
        <template v-slot:body="props">
          <q-tr :props="props" class="dash-qtable__row">
            <q-td
              v-for="column in columns"
              :key="column.name"
              :props="props"
              :class="cellClass(column)"
            >
              <!-- Same construction as the Employees table: the photograph when
                   the name resolves to exactly one employee who has one,
                   otherwise initials on that person's identity colour. -->
              <div v-if="column.name === 'employee'" class="who">
                <q-avatar v-if="props.row.avatar?.pictureUrl" size="28px" class="who__avatar">
                  <img :src="props.row.avatar.pictureUrl" :alt="props.row.employeeName" />
                </q-avatar>
                <q-avatar
                  v-else
                  size="28px"
                  class="who__avatar"
                  :style="{ background: props.row.avatar?.color }"
                >
                  <span class="who__initials">{{ props.row.avatar?.initials || '?' }}</span>
                </q-avatar>
                <span class="who__name">{{ props.row.employeeName }}</span>
              </div>

              <span
                v-else-if="column.name === 'change'"
                class="dash-chip"
                :class="chipClass(props.row.change.tone)"
              >
                <span class="dash-chip__dot" />
                {{ props.row.change.label }}
              </span>

              <!-- Both values in one cell rather than a "From" column that is empty on
                   every first entry. The move is the fact; the two names on their
                   own are not. Clamped to a single line — a shift name can be a
                   double shift ("10:00 AM – 02:00 PM - Scibiz Site, 05:00 PM –
                   10:00 PM - Scibiz Site") that never fits the column without
                   pushing the Date cell — with the whole `from → to` on hover. -->
              <span
                v-else-if="column.name === 'move'"
                class="move"
                :title="moveTitle(props.row)"
              >
                <span v-if="props.row.previousValue" class="move__from">
                  {{ props.row.previousValue }}
                </span>
                <q-icon
                  v-if="props.row.previousValue && props.row.newValue"
                  name="arrow_right_alt"
                  size="16px"
                  class="move__arrow"
                />
                <span v-if="props.row.newValue" class="move__to">{{ props.row.newValue }}</span>
                <span v-else class="move__none">{{ source.moveNoneLabel }}</span>
              </span>

              <!-- The server-composed sentence, verbatim. One line with the full
                   text on the cell's title, like every other long cell — a whole
                   sentence on one row made the row several lines tall. Shared by
                   the two sentence-shaped sources: payroll transfers and the
                   employee activity feed. -->
              <span
                v-else-if="column.name === 'message'"
                class="transfer"
                :title="props.row.message || undefined"
              >
                {{ props.row.message || '—' }}
              </span>

              <!-- Which module the activity came from. Secondary to the sentence,
                   which is why it is a plain label rather than a second chip: the
                   chip is already saying what happened. -->
              <template v-else-if="column.name === 'module'">
                <span class="module">{{ props.row.moduleLabel || '—' }}</span>
              </template>

              <!-- Attendance's "what happened". The reason is the label the
                   server already words; beneath it comes the attendance date
                   and the note parsed out of `details`, not that string
                   verbatim — see `parseDetails` in `attendanceHistory.js`. Both
                   lines are clamped to one line with an ellipsis; the full text
                   of each is on its own title. -->
              <div v-else-if="column.name === 'reason'" class="reason">
                <span
                  class="reason__label"
                  :title="props.row.reasonLabel || undefined"
                >
                  {{ props.row.reasonLabel || '—' }}
                </span>
                <span
                  v-if="reasonSummary(props.row)"
                  class="reason__detail"
                  :title="reasonSummary(props.row)"
                >
                  {{ reasonSummary(props.row) }}
                </span>
              </div>

              <!-- The punch as it stood, with the scheduled window beneath it as
                   context. Either side may legitimately be missing; both missing
                   is "no punch" rather than "00:00". Each line clamps with an
                   ellipsis; the full cell is on the title (`punchTitle`). -->
              <div
                v-else-if="column.name === 'punch'"
                class="punch"
                :title="punchTitle(props.row, source)"
              >
                <span v-if="props.row.timeIn || props.row.timeOut" class="punch__times">
                  <span class="punch__value">{{ props.row.timeIn || '—' }}</span>
                  <q-icon name="arrow_right_alt" size="16px" class="punch__arrow" />
                  <span class="punch__value">{{ props.row.timeOut || '—' }}</span>
                </span>
                <span v-else class="punch__none">{{ source.punchNoneLabel }}</span>
                <span v-if="props.row.shiftStart || props.row.shiftEnd" class="punch__scheduled">
                  Scheduled {{ props.row.shiftStart || '—' }} – {{ props.row.shiftEnd || '—' }}
                </span>
              </div>

              <span
                v-else-if="column.name === 'date'"
                class="clamp"
                :title="props.row.dateLabel || undefined"
              >
                {{ props.row.dateLabel || '—' }}
              </span>

              <span
                v-else-if="column.name === 'updater'"
                class="clamp"
                :title="props.row.updaterName || undefined"
              >
                {{ props.row.updaterName }}
              </span>

              <template v-else-if="column.name === 'recorded'">
                <span class="stamp">{{ props.row.updatedAtDay || '—' }}</span>
                <span v-if="props.row.updatedAtTime" class="stamp__time">
                  {{ props.row.updatedAtTime }}
                </span>
              </template>
            </q-td>
          </q-tr>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script setup>
/**
 * Desktop view of an audit trail. At 1024px and below the page swaps this for
 * AuditCardList — six columns inside a tablet's content width means a sideways
 * scroll on every row.
 *
 * Rows arrive already normalised by `composables/utils/auditRows.js`, which is
 * also what the card list reads, so the two cannot disagree about what a change
 * was. Nothing here is clickable: a trail entry is a statement of what happened,
 * and there is no record behind it to open. The table can be dragged sideways
 * though — that is navigation of the columns, not an action on a row.
 *
 * The `source` prop is a descriptor from `composables/utils/auditSources.js`, and
 * it supplies the columns, the labels, the empty state and the "nothing here"
 * wording. The header and body iterate those columns and pick a cell by its
 * `name`, so a source is described in one place: the shift and contract trails
 * draw a before/after "move", attendance draws a reason and a punch, payroll
 * transfers and employee activity draw a message, and the activity feed adds the
 * module beside it. No branch here names a source key.
 *
 * `emptyTitle` / `emptySub` let the page state a condition the descriptor cannot —
 * the activity feed with nobody picked yet — without this component learning what
 * an employee picker is.
 */
import { computed } from 'vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { chipClass } from 'src/composables/utils/auditRows'
import { reasonSummary } from 'src/composables/utils/attendanceHistory'
import { useStickyTable, resolveFluidColumns } from 'src/composables/useStickyTable'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
  /** A descriptor from `auditSources.js`. */
  source: { type: Object, required: true },
  /**
   * Empty-state wording that overrides the descriptor's own.
   *
   * The employee-activity feed has states the descriptor cannot describe — nobody
   * picked yet, or a roster that did not load — and those must not be reported as
   * "no activity", which is a different statement.
   */
  emptyTitle: { type: String, default: '' },
  emptySub: { type: String, default: '' },
})

defineEmits(['clear-filters'])

/** The descriptor's wording, unless the page supplied a more specific state. */
const shownTitle = computed(() => props.emptyTitle || props.source.emptyTitle)
const shownSub = computed(() => props.emptySub || props.source.emptySub)

// Sorting is the page's job, over the whole trail, so no column declares
// `sortable` — a header click here would only reorder the page slice on screen
// and quietly answer a narrower question than it appears to. The columns come
// from the descriptor so their labels follow the selected source.
//
// Widths are pixel minimums (`resolveFluidColumns`), not percentages: the
// detached header and the body are two separate grids, and a percentage only
// lines up while both happen to resolve against the same box. The body's
// `.q-table__middle` is a scrollport inside the wrapper, so its available width
// is the wrapper's minus any scrollbar and padding; a percentage on the header
// does not know about that and drifts from the body's columns. Fixed pixel
// widths plus `width: auto` on the first column (which absorbs spare room) put
// both grids on the same edges at every viewport and while panning. The grid
// floor is the sum of those minimums — the same figure the header and the
// skeleton get as `min-width`.
const grid = computed(() => {
  const cols = props.source.columns.map((col) => ({ ...col }))
  const minWidth = resolveFluidColumns(cols)
  return { columns: cols, minWidth }
})

const columns = computed(() => grid.value.columns)

/**
 * The table's minimum width: the sum of the column minimums (`resolveFluidColumns`).
 *
 * Bound rather than left to the stylesheet because the skeleton and the header
 * strip need the same figure: a literal in CSS here and a prop there was two
 * values that could drift. A widened table scrolls rather than crushing its
 * columns; the header strip and the body scroll together because both read
 * `--dash-grid-min` from this one number.
 */
const tableMinWidth = computed(() => grid.value.minWidth)

// ─── Horizontal pan ───────────────────────────────────────────────────────────
/**
 * The same treatment `DisbursementTableCard` gives the review table, and for the
 * same reason: a wide table whose scrollbar the platform hides looks like a table
 * that simply ends. The class lives on the wrapper, but the element that actually
 * scrolls is Quasar's `.q-table__middle` — `resolveScrollport` is the one place
 * that knowledge lives, shared with the pan handler so the cursor and the gesture
 * cannot disagree.
 */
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
} = useStickyTable(() => [props.loading, props.rows.length, props.source])

/**
 * Cell classes, derived from the column rather than the position.
 *
 * `date` right-aligns the two time-shaped columns (they carry `dash-num`'s
 * tabular figures elsewhere), and `strong` keeps the employee's name the
 * heaviest thing in the row.
 */
function cellClass(column) {
  if (column.name === 'employee') return 'strong'
  return column.name === 'date' || column.name === 'recorded' ? 'date' : ''
}

/**
 * Full value of a move cell, for its hover title.
 *
 * The cell is clamped to one line with an ellipsis, so the title carries the
 * whole move — including the second half of a double-shift day — for reading
 * without widening the column.
 */
function moveTitle(row) {
  if (row.previousValue && row.newValue) return `${row.previousValue} → ${row.newValue}`
  return row.newValue || row.previousValue || ''
}

/**
 * Full punch cell, for its hover title: the actual in → out when one side was
 * recorded, plus the scheduled window, which is where the shift name lives.
 */
function punchTitle(row, source) {
  const parts = []
  if (row.timeIn || row.timeOut) {
    parts.push(`${row.timeIn || '—'} → ${row.timeOut || '—'}`)
  } else if (source?.punchNoneLabel) {
    parts.push(source.punchNoneLabel)
  }
  if (row.shiftStart || row.shiftEnd) {
    parts.push(`Scheduled ${row.shiftStart || '—'} – ${row.shiftEnd || '—'}`)
  }
  return parts.join(' · ')
}

/**
 * The empty state under an active filter.
 *
 * One sentence for every source: it describes what the reader did — typed, chose
 * a kind, picked dates — and none of those three controls mean anything specific
 * to shifts, contracts or attendance.
 */
const FILTERED_SUB =
  'No change matches what you typed, the kind you picked, or the dates you chose.'
</script>

<style scoped>
/* The minimum width is the sum of the column minimums (`resolveFluidColumns`),
   which is also what the skeleton and header strip receive, so the placeholder,
   the headings and the body cannot disagree about where the grid ends.

   `.dash-sticky-table` (dashboard.scss) supplies the min-width on the inner
   <table> from `--dash-grid-min`; it has to sit there rather than on the QTable
   root: Quasar's `.q-table__middle` is the scrollport (`.scroll`,
   `overflow: auto`), so a min-width on the root overflows the wrapper above it
   instead — where the reveal rules paint on an element that is not scrolling and
   `dragScroll` writes `scrollLeft` to a box with no overflow. On the table, the
   middle scrolls itself and both the track and the pan land where the reader
   expects.

   The wrapper deliberately has no `dash-scroll-x` (no `overflow-x: auto`):
   that would make the wrapper the sticky scrollport and stop the heading strip
   pinning to the viewport. Quasar's `.q-table__middle` already owns the
   horizontal scroll, and `.dash-scroll-x--reveal` styles its scrollbar. */
.aud-grid {
  width: 100%;
}

/* ── Employee ── */
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
/* A one-line text cell: no cell in this table is allowed to wrap or spill into
   its neighbour — the fixed column width cuts it off with an ellipsis and the
   full value is on the cell's title. */
.clamp {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.who__avatar {
  flex-shrink: 0;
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
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Shift move ──
   A shift name can be as long as "10:00 AM – 02:00 PM - Scibiz Site, 05:00 PM –
   10:00 PM - Scibiz Site", which never fits a 190px column on one line. It stays
   on ONE line and is cut with an ellipsis (`overflow: hidden` on the flex row;
   each half is `flex: 0 1 auto` so the pair shrinks together instead of the text
   spilling into the neighbouring Date column), with the whole `from → to` on the
   cell's title. */
.move {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
/* The shift being left is dimmed rather than struck through: it was real, it
   is simply no longer current, and a strikethrough reads as cancelled. */
.move__from,
.move__to {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.move__from {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
}
.move__arrow {
  color: var(--dash-ink-4);
  flex: none;
}
.move__to {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
}
.move__none {
  font-size: var(--wg-t-xs);
  font-style: italic;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Transfer message ──
   A sentence, clamped to one line like the move cell; the full text stays on the
   cell's title so a verbose message cannot set the row height for the table. */
.transfer {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-xs);
  line-height: 1.45;
  color: var(--dash-ink);
}

/* ── Module ──
   A plain label, not a chip: the chip in the neighbouring column already says what
   happened, and two chips per row compete for the eye. */
.module {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  white-space: nowrap;
}

/* ── Reason ──
   The label is the fact; the details are free text beneath it. Each line is
   clamped with an ellipsis, with the full value on that line's title, so one
   long audit note cannot set the row height for the whole table. */
.reason {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.reason__label {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink);
}
.reason__detail {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-2xs);
  line-height: 1.4;
  color: var(--dash-ink-4);
}

/* ── Punch ──
   Two stacked lines in a fixed-width column: the actual in → out and, beneath
   it, the scheduled window (which is where a long shift name shows up). Each
   line is clamped with an ellipsis rather than wrapping; the whole cell's text
   is on the row's `punchTitle`. */
.punch {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
}
.punch__times {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  overflow: hidden;
}
.punch__value {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
}
.punch__arrow {
  color: var(--dash-ink-4);
  flex: none;
}
.punch__none {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-xs);
  font-style: italic;
  color: var(--dash-ink-4);
}
.punch__scheduled {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
}

/* ── Recorded ── */
.stamp {
  display: block;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  white-space: nowrap;
}
.stamp__time {
  display: block;
  margin-top: 1px;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

.aud-tbl__empty-btn {
  margin-top: 4px;
  color: var(--dash-ink-2);
  border-color: var(--dash-line-strong);
}
</style>
