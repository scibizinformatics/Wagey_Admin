<template>
  <div class="acc-tbl dash-page-body">
    <!-- Built from the same column list the table renders, so the placeholder's
         column edges are the table's and nothing shifts on load. -->
    <TableSkeleton v-if="loading" :columns="columns" :min-width="tableMinWidth" />

    <div v-else-if="!rows.length" class="dash-empty">
      <span class="dash-featured-icon">
        <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_contactless'" size="20px" />
      </span>
      <p class="dash-empty__title">
        {{ isFiltered ? 'Nothing matches this filter' : 'No access cards yet' }}
      </p>
      <p class="dash-empty__sub">
        {{
          isFiltered
            ? 'No card matches what you typed, the status you picked, or who it is assigned to.'
            : 'Cards appear here the first time they are tapped on a reader. Assign one to an employee to let it through.'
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
        class="acc-tbl__empty-btn"
        @click="$emit('clear-filters')"
      />
    </div>

    <div
      v-else
      ref="scrollEl"
      class="dash-sticky-table dash-scroll-x--reveal"
      :class="{
        'is-pannable': pannable,
        'is-scrolling': scrolling,
        'is-dragging': dragging,
      }"
      :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
      role="region"
      aria-label="Access cards table"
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
      />

      <q-table
        :rows="rows"
        :columns="columns"
        row-key="key"
        flat
        hide-pagination
        hide-header
        :rows-per-page-options="[0]"
        class="dash-qtable acc-grid"
      >
        <template v-slot:body="props">
          <!-- The row itself does nothing. Its two actions live in the row menu,
               and the hover tint is deliberately absent so nothing about a row
               claims to be clickable — see the `dash-qtable__row` note in
               dashboard.scss. A card's record is two clicks now, not one. -->
          <q-tr :props="props">
            <!-- The uid is the one thing on the row a person carries elsewhere —
                 into a door controller, into a ticket — so copying it is a click
                 rather than a select-and-drag across fourteen hex digits. What
                 is copied is the raw value, not the spaced one on screen. -->
            <q-td key="uid" :props="props" class="strong">
              <button
                type="button"
                class="uid"
                :aria-label="`Copy card UID ${props.row.uid}`"
                @click="$emit('copy', props.row)"
              >
                <span class="uid__text dash-num">{{ formatUid(props.row.uid) }}</span>
                <q-icon name="o_content_copy" size="13px" class="uid__icon" />
                <q-tooltip anchor="bottom middle" self="top middle">Copy UID</q-tooltip>
              </button>
              <span class="uid__type">{{ props.row.cardType.toUpperCase() }}</span>
            </q-td>

            <q-td key="holder" :props="props">
              <!-- Same construction as the Employees table: the photograph when
                   the name resolves to exactly one employee who has one,
                   otherwise initials on that person's identity colour. -->
              <div v-if="props.row.assigned" class="who">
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
              <span v-else class="free">Not yet assigned</span>
            </q-td>

            <!-- The warning sits against the status rather than in a column of
                 its own: it is a reading of the status and the holder together,
                 and a column for it would be empty on almost every row. -->
            <q-td key="status" :props="props">
              <span class="status">
                <span class="dash-chip" :class="chipClass(props.row.status.tone)">
                  <span class="dash-chip__dot" />
                  {{ props.row.status.label }}
                </span>
                <q-icon
                  v-if="props.row.alert"
                  name="o_warning"
                  size="16px"
                  class="status__alert"
                  :aria-label="props.row.alert.label"
                >
                  <q-tooltip anchor="bottom middle" self="top middle" max-width="240px">
                    {{ props.row.alert.label }} — {{ props.row.alert.detail }}
                  </q-tooltip>
                </q-icon>
              </span>
            </q-td>

            <q-td key="lastTap" :props="props" class="date">
              <template v-if="props.row.lastTapDay">
                <span class="stamp">{{ props.row.lastTapDay }}</span>
                <span class="stamp__sub">{{ props.row.lastTapAgo || props.row.lastTapTime }}</span>
              </template>
              <span v-else class="stamp__never">Never tapped</span>
            </q-td>

            <!-- Two states that are not the same number. A holder who has not
                 tapped this month reads "0h 0m", which is a measurement; a dash
                 means the tap log never loaded, or the roster cannot say which
                 colleague this name is, and that is not a measurement of anybody.

                 The window is spelled out on the figure rather than in the header,
                 which would have to wrap to carry it and so would make every
                 other column's label sit in a taller strip. -->
            <q-td key="hours" :props="props">
              <span v-if="props.row.hoursSeconds !== null" class="hours dash-num">
                {{ props.row.hoursLabel }}
                <q-tooltip anchor="bottom middle" self="top middle">
                  On the clock this month, from the card-taps log
                </q-tooltip>
              </span>
              <span v-else class="hours__none">—</span>
            </q-td>

            <q-td key="actions" :props="props" class="actions">
              <q-btn
                flat
                round
                dense
                icon="more_horiz"
                size="12px"
                class="row-btn"
                :aria-label="`Actions for card ${props.row.uid}`"
              >
                <AccessCardRowMenu
                  :card="props.row"
                  @view="$emit('view', props.row)"
                  @assign="$emit('assign', props.row)"
                  @status="(card, status) => $emit('status', card, status)"
                />
              </q-btn>
            </q-td>
          </q-tr>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script setup>
/**
 * Desktop view of the access-card roll. At 1024px and below the page swaps this for
 * AccessCardCardList — six columns inside a tablet's content width means a
 * sideways scroll on every row.
 *
 * Rows arrive already normalised by `composables/utils/accessCards.js` and
 * already carrying their avatar, their relative last-tap and this month's hours
 * from the page, so what a row displays is the same value the page filtered,
 * sorted and counted on.
 *
 * Nothing here writes. The row menu's verbs are re-emitted upward rather than
 * acted on, so the one place that answers "are you sure?" is the page, for both
 * this renderer and the card list at 1024px and below.
 */
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import AccessCardRowMenu from '@/components/pages/AccessCards/AccessCardRowMenu.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { chipClass, formatUid } from 'src/composables/utils/accessCards'
import { employeeColumnFloor } from 'src/composables/utils/employeeColumn'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
})

defineEmits(['view', 'assign', 'copy', 'clear-filters', 'status'])

// Sorting is the page's job, over the whole roll, so no column declares
// `sortable` — a header click here would only reorder the rows on screen and
// quietly answer a narrower question than it appears to.
// Widths are pixel floors sized to the content (UID chip + type, avatar +
// holder name, status chip + alert icon, last-tap stamp + relative line, hours,
// row action); the table scrolls horizontally rather than clipping. The first
// column absorbs spare width.
const holderFloor = employeeColumnFloor(
  props.rows.map((row) => row.employeeName || ''),
  { base: 230, avatar: 28, gap: 10, pad: 24 },
)

const columns = [
  { name: 'uid', label: 'Card', field: 'uid', align: 'left', minWidth: 200, width: 200 },
  {
    name: 'holder',
    label: 'Assigned to',
    field: 'employeeName',
    align: 'left',
    minWidth: holderFloor,
    width: holderFloor,
  },
  {
    name: 'status',
    label: 'Status',
    field: (row) => row.status.key,
    align: 'left',
    minWidth: 160,
    width: 160,
  },
  {
    name: 'lastTap',
    label: 'Last tap',
    field: 'lastTapMs',
    align: 'left',
    minWidth: 170,
    width: 170,
  },
  // The hours column's field is the formatted label, not the minute count: it is
  // never sorted, and a sort on a nullable number would put every card we could
  // not read in the same block, which is not an ordering anybody asked for.
  {
    name: 'hours',
    label: 'Total hours',
    field: 'hoursLabel',
    align: 'left',
    minWidth: 130,
    width: 130,
  },
  // The row-menu column. `align` and `width` stay declared here because the
  // `.actions` class in dashboard.scss carries the same intent globally; this is
  // just the same statement at the table that owns it.
  {
    name: 'actions',
    label: '',
    field: 'key',
    align: 'right',
    minWidth: 56,
    width: 56,
    headerClasses: 'text-right',
  },
]

const tableMinWidth = resolveFluidColumns(columns)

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
} = useStickyTable(() => [props.loading, props.rows.length])
</script>

<style scoped>
.acc-grid {
  width: 100%;
}

/* ── Card UID ── */
.uid {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px 2px 7px;
  margin-left: -7px;
  border: 1px solid transparent;
  border-radius: var(--dash-r-sm);
  background: transparent;
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    border-color var(--dash-fast) var(--dash-ease);
}
.uid:hover {
  background: var(--dash-n-50);
  border-color: var(--dash-line);
}
.uid__text {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dash-ink);
  white-space: nowrap;
}
.uid__icon {
  color: var(--dash-ink-4);
  flex: none;
}
.uid:hover .uid__icon {
  color: var(--dash-ink-2);
}
.uid__type {
  display: block;
  margin-top: 1px;
  font-size: var(--wg-t-2xs);
  letter-spacing: 0.04em;
  color: var(--dash-ink-4);
}

/* ── Holder ── */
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
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: #fff;
}
.who__name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}
/* Italic and dimmed rather than an em dash: a free card is a state somebody can
   act on, not a missing value. */
.free {
  font-size: var(--wg-t-xs);
  font-style: italic;
  color: var(--dash-ink-4);
}

/* ── Status ── */
.status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.status__alert {
  color: var(--dash-warn);
  flex: none;
  cursor: help;
}

/* ── Last tap ── */
.stamp {
  display: block;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  white-space: nowrap;
}
.stamp__sub {
  display: block;
  margin-top: 1px;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}
.stamp__never {
  font-size: var(--wg-t-xs);
  font-style: italic;
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Total hours ──
   The same weight and ink as the taps page gives its toolbar total, so the two
   read as one number in two places rather than two numbers. The digits are set
   tabular by the `dash-num` class on the cell. */
.hours {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink-2);
  white-space: nowrap;
}
/* Dimmed rather than red: a dash is missing information, not a fault on the
   card, and a warning tone here would blame a card for the roster's ambiguity. */
.hours__none {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Row action ──
   The same treatment EmployeeTable gives its row menu, so the two are
   recognisably the same control. Quiet at rest, ink on hover. */
.row-btn {
  color: var(--dash-ink-4);
}
.row-btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

.acc-tbl__empty-btn {
  margin-top: 4px;
  color: var(--dash-ink-2);
  border-color: var(--dash-line-strong);
}
</style>
