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
             the minimum width lives on the inner <table> (via `--aud-grid-min`
             below) rather than on the QTable root. A root min-width overflows the
             outer wrapper instead, where the reveal rules style an element that is
             not scrolling and a drag writes `scrollLeft` to a box with no overflow;
           - `--reveal` draws the track on contact rather than permanently, because
             this table overflows at widths where `.dash-scroll-x` deliberately hides
             its track;
           - the skeleton scrolls in `.dash-tskel`, which `resolveScrollport` also
             knows about, so loading and loaded behave the same. -->
    <div
      v-else
      ref="scrollEl"
      class="dash-scroll-x dash-scroll-x--reveal aud-tbl__scroll"
      :class="{
        'is-pannable': pannable,
        'is-scrolling': scrolling,
        'is-dragging': dragging,
      }"
      :style="{ '--aud-grid-min': `${tableMinWidth}px` }"
      role="region"
      :aria-label="`${source.label} table`"
      @pointerenter="measurePannable"
      @pointerdown.capture="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @scroll.passive.capture="onScroll"
    >
      <q-table
        :rows="rows"
        :columns="columns"
        row-key="key"
        flat
        hide-pagination
        :rows-per-page-options="[0]"
        class="dash-qtable aud-grid"
      >
        <!-- Header and body both iterate the descriptor's columns rather than
             naming six of them here. The sources no longer share a column set —
             attendance has no before/after "move" and adds a reason and a punch —
             so a hardcoded row would put the wrong heading above the wrong cell
             with nothing failing. -->
        <template v-slot:header="props">
          <q-tr :props="props">
            <q-th
              v-for="column in columns"
              :key="column.name"
              :props="props"
              :class="cellClass(column)"
            >
              {{ column.label }}
            </q-th>
          </q-tr>
        </template>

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
                   own are not. -->
              <span v-else-if="column.name === 'move'" class="move">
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

              <!-- The server-composed sentence, verbatim. Wrapped rather than
                   nowrap — it is the primary content of the row, and a single
                   line would push the other columns off the panel. Shared by the
                   two sentence-shaped sources: payroll transfers and the employee
                   activity feed. -->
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
                   verbatim — see `parseDetails` in `attendanceHistory.js`. The
                   full string (including `Source:`) stays on the title. -->
              <div v-else-if="column.name === 'reason'" class="reason">
                <span class="reason__label">{{ props.row.reasonLabel || '—' }}</span>
                <span
                  v-if="reasonSummary(props.row)"
                  class="reason__detail"
                  :title="props.row.details || undefined"
                >
                  {{ reasonSummary(props.row) }}
                </span>
              </div>

              <!-- The punch as it stood, with the scheduled window beneath it as
                   context. Either side may legitimately be missing; both missing
                   is "no punch" rather than "00:00". -->
              <div v-else-if="column.name === 'punch'" class="punch">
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

              <template v-else-if="column.name === 'date'">
                {{ props.row.dateLabel || '—' }}
              </template>

              <template v-else-if="column.name === 'updater'">
                {{ props.row.updaterName }}
              </template>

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
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import { chipClass } from 'src/composables/utils/auditRows'
import { reasonSummary } from 'src/composables/utils/attendanceHistory'
import { AUDIT_TABLE_MIN_WIDTH } from 'src/composables/utils/auditSources'
import { createDragScroll, resolveScrollport } from 'src/composables/utils/dragScroll'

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
const columns = computed(() => props.source.columns)

/**
 * The table's minimum width, per source.
 *
 * Bound rather than left to the stylesheet because the skeleton needs the same
 * figure: a literal in CSS here and a prop there was two values that could drift.
 * Attendance's reason and punch cells ask for a little more room than the six
 * short columns of the other two.
 */
const tableMinWidth = computed(() => props.source.minWidth ?? AUDIT_TABLE_MIN_WIDTH)

// ─── Horizontal pan ───────────────────────────────────────────────────────────
/**
 * The same treatment `DisbursementTableCard` gives the review table, and for the
 * same reason: a wide table whose scrollbar the platform hides looks like a table
 * that simply ends. The class lives on the wrapper, but the element that actually
 * scrolls is Quasar's `.q-table__middle` — `resolveScrollport` is the one place
 * that knowledge lives, shared with the pan handler so the cursor and the gesture
 * cannot disagree.
 */
const scrollEl = ref(null)

const { dragging, onPointerDown, onPointerMove, onPointerUp, onPointerCancel } = createDragScroll(
  () => scrollEl.value,
)

// A trackpad flick or touch swipe never hovers the wrapper, and a drag of the
// thumb leaves it halfway through; a beat of grace after the last scroll event is
// what keeps the track visible for the gestures that need it most.
const SCROLL_IDLE_MS = 500
const scrolling = ref(false)
let scrollIdleTimer = null

function onScroll() {
  scrolling.value = true
  clearTimeout(scrollIdleTimer)
  scrollIdleTimer = setTimeout(() => {
    scrolling.value = false
  }, SCROLL_IDLE_MS)
}

/**
 * Whether the table is actually wider than the box that scrolls it.
 *
 * Only the grab cursor depends on this — the pan itself always runs, because a
 * `scrollLeft` write clamps when there is nowhere to go. Measured again on
 * contact, so the hand is honest at the moment of the press rather than whenever
 * the last box happened to change.
 */
const pannable = ref(false)

function measurePannable() {
  const box = resolveScrollport(scrollEl.value)
  if (!box) return
  pannable.value = box.scrollWidth > box.clientWidth
}

// The wrapper only exists once rows have landed (the skeleton renders in its
// place), so the first measurement may find no element at all. Watching the ref
// catches the moment the table replaces the skeleton; the resize listener covers
// the window and the nav rail.
onMounted(() => {
  measurePannable()
  window.addEventListener('resize', measurePannable)
})

watch(scrollEl, (element) => {
  if (element) measurePannable()
})

onBeforeUnmount(() => {
  clearTimeout(scrollIdleTimer)
  window.removeEventListener('resize', measurePannable)
})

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
/* The minimum width from the descriptor (`source.minWidth`), which is also what
   the skeleton is given, so the placeholder and the table cannot disagree about
   where the grid ends.

   It has to sit on the <table>, not on the QTable root: Quasar's
   `.q-table__middle` is the scrollport (`.scroll`, `overflow: auto`), so a
   min-width on the root overflows the wrapper above it instead — where the
   reveal rules paint on an element that is not scrolling and `dragScroll` writes
   `scrollLeft` to a box with no overflow. On the table, the middle scrolls itself
   and both the track and the pan land where the reader expects. */
.aud-tbl__scroll :deep(.q-table__middle > table) {
  min-width: var(--aud-grid-min);
}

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
.who__avatar {
  flex-shrink: 0;
}
.who__initials {
  font-size: 11px;
  font-weight: 600;
  color: #fff;
}
.who__name {
  font-size: 13px;
  font-weight: 500;
  color: var(--dash-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Shift move ── */
.move {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
/* The shift being left is dimmed rather than struck through: it was real, it
   is simply no longer current, and a strikethrough reads as cancelled. */
.move__from {
  font-size: 12.5px;
  color: var(--dash-ink-4);
  white-space: nowrap;
}
.move__arrow {
  color: var(--dash-ink-4);
  flex: none;
}
.move__to {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}
.move__none {
  font-size: 12.5px;
  font-style: italic;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Transfer message ──
   A sentence rather than a value, so it wraps to two lines and is clamped; the
   full text stays on the cell's title so a verbose message cannot set the row
   height for the whole table. */
.transfer {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--dash-ink);
  word-break: break-word;
}

/* ── Module ──
   A plain label, not a chip: the chip in the neighbouring column already says what
   happened, and two chips per row compete for the eye. */
.module {
  font-size: 12.5px;
  color: var(--dash-ink-2);
  white-space: nowrap;
}

/* ── Reason ──
   The label is the fact; the details are free text and clamped, with the full
   value on the cell's title, so one long audit note cannot set the row height
   for the whole table. */
.reason {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.reason__label {
  font-size: 12.5px;
  color: var(--dash-ink);
}
.reason__detail {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 11px;
  line-height: 1.4;
  color: var(--dash-ink-4);
  word-break: break-word;
}

/* ── Punch ── */
.punch {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.punch__times {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.punch__value {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.punch__arrow {
  color: var(--dash-ink-4);
  flex: none;
}
.punch__none {
  font-size: 12.5px;
  font-style: italic;
  color: var(--dash-ink-4);
}
.punch__scheduled {
  font-size: 11px;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Recorded ── */
.stamp {
  display: block;
  font-size: 12.5px;
  color: var(--dash-ink-2);
  white-space: nowrap;
}
.stamp__time {
  display: block;
  margin-top: 1px;
  font-size: 11px;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

.aud-tbl__empty-btn {
  margin-top: 4px;
  color: var(--dash-ink-2);
  border-color: var(--dash-line-strong);
}
</style>
