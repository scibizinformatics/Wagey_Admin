<template>
  <div class="aud-cards dash-page-body">
    <div v-if="loading" class="aud-cards__list">
      <div v-for="n in 5" :key="`sk-${n}`" class="aud-card aud-card--skeleton">
        <div class="aud-card__top">
          <span class="dash-shimmer aud-sk aud-sk--avatar" />
          <span class="dash-shimmer aud-sk aud-sk--name" />
          <span class="dash-shimmer aud-sk aud-sk--chip" />
        </div>
        <span class="dash-shimmer aud-sk aud-sk--line" />
        <span class="dash-shimmer aud-sk aud-sk--foot" />
      </div>
    </div>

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
        class="aud-cards__empty-btn"
        @click="$emit('clear-filters')"
      />
    </div>

    <div v-else class="aud-cards__list">
      <article v-for="row in rows" :key="row.key" class="aud-card">
        <div class="aud-card__top">
          <!-- Payroll transfers and the activity feed name no per-row person: the
               first payload carries nobody, and the second is about one employee the
               reader already picked. So the chip is the whole header — a header that
               invented a name from the sentence would put somebody's photograph
               against an action a parser guessed. -->
          <template v-if="source.rowLayout === 'message' || source.rowLayout === 'activity'">
            <span class="dash-chip" :class="chipClass(row.change.tone)">
              <span class="dash-chip__dot" />
              {{ row.change.label }}
            </span>
          </template>

          <template v-else>
            <!-- Same construction as the table and the Employees page: the
                 photograph when the name resolves to exactly one employee who has
                 one, otherwise initials on that person's identity colour. -->
            <q-avatar v-if="row.avatar?.pictureUrl" size="28px" class="aud-card__avatar">
              <img :src="row.avatar.pictureUrl" :alt="row.employeeName" />
            </q-avatar>
            <q-avatar
              v-else
              size="28px"
              class="aud-card__avatar"
              :style="{ background: row.avatar?.color }"
            >
              <span class="aud-card__initials">{{ row.avatar?.initials || '?' }}</span>
            </q-avatar>
            <span class="aud-card__name">{{ row.employeeName }}</span>
            <span class="dash-chip" :class="chipClass(row.change.tone)">
              <span class="dash-chip__dot" />
              {{ row.change.label }}
            </span>
          </template>
        </div>

        <!-- A source draws one of four bodies: a before/after move, an event with
             a reason and a punch, or — for payroll transfers and the activity feed
             — the message the server composed. `rowLayout` is the descriptor's
             choice, so no branch here names a source key. -->
        <template v-if="source.rowLayout === 'event'">
          <div class="aud-card__event">
            <p class="aud-card__reason">{{ row.reasonLabel || '—' }}</p>

            <!-- The facts parsed out of `details`, each under its own label —
                 the card has the vertical room the desktop cell does not, so
                 `Source:` is shown here rather than left to a tooltip. -->
            <dl v-if="row.detailFacts.length" class="aud-card__facts">
              <template v-for="fact in row.detailFacts" :key="`${fact.key}-${fact.label}`">
                <dt>{{ fact.label }}</dt>
                <dd>{{ fact.value }}</dd>
              </template>
            </dl>

            <!-- A `details` string with no labelled runs still shows as itself;
                 the parsed list simply takes over when there is one. -->
            <p v-else-if="row.details" class="aud-card__details">{{ row.details }}</p>
          </div>

          <!-- The punch as it stood, with the scheduled window beside it. Either
               side may be missing; both missing is "no punch", never "00:00". -->
          <div class="aud-card__punch">
            <span v-if="row.timeIn || row.timeOut" class="aud-card__times">
              <span class="aud-card__time">{{ row.timeIn || '—' }}</span>
              <q-icon name="arrow_right_alt" size="16px" class="move__arrow" />
              <span class="aud-card__time">{{ row.timeOut || '—' }}</span>
            </span>
            <span v-else class="move__none">{{ source.punchNoneLabel }}</span>
            <span v-if="row.shiftStart || row.shiftEnd" class="aud-card__scheduled">
              Scheduled {{ row.shiftStart || '—' }} – {{ row.shiftEnd || '—' }}
            </span>
          </div>
        </template>

        <!-- Payroll transfers lead with the sentence the server composed: it is
             the entire event, and the card has the room to show it whole. The
             activity feed does the same, with the module it came from stated
             above the sentence — the reader already chose the person, so there is
             no move to draw and no second face to print. -->
        <div
          v-else-if="source.rowLayout === 'message' || source.rowLayout === 'activity'"
          class="aud-card__message"
        >
          <span v-if="source.rowLayout === 'activity' && row.moduleLabel" class="aud-card__module">
            {{ row.moduleLabel }}
          </span>
          <p class="aud-card__message-text" :title="row.message || undefined">
            {{ row.message || '—' }}
          </p>
        </div>

        <!-- The move leads the card body: on a phone it is the one line worth
             reading first, and the two people are context for it. The card has
             the vertical room to wrap the whole value; the title still carries
             it for quick reading on a small screen. -->
        <div v-else class="aud-card__move" :title="moveTitle(row)">
          <span v-if="row.previousValue" class="move__from">{{ row.previousValue }}</span>
          <q-icon
            v-if="row.previousValue && row.newValue"
            name="arrow_right_alt"
            size="16px"
            class="move__arrow"
          />
          <span v-if="row.newValue" class="move__to">{{ row.newValue }}</span>
          <span v-else class="move__none">{{ moveNoneLabel }}</span>
          <span class="aud-card__on">on {{ row.dateLabel || '—' }}</span>
        </div>

        <div class="aud-card__foot">
          <!-- The activity feed is about one person, named once above the list:
               repeating their name in every footer would read as a different actor
               on each row. The stamp is what varies. -->
          <span v-if="source.rowLayout !== 'activity'" class="aud-card__by">
            <q-icon name="o_person" size="14px" />
            {{ row.updaterName }}
          </span>
          <span class="aud-card__when">{{ row.updatedAtStamp }}</span>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup>
/**
 * Tablet and phone view of an audit trail, swapped in at 1024px and below.
 *
 * Reads the same normalised rows as AuditTable, from
 * `composables/utils/auditRows.js` — which is the point of that module: the two
 * renderers cannot end up describing the same change differently.
 *
 * Takes the same `source` descriptor the table does, so a contract change reads
 * as a contract change on a phone exactly as it does on a desktop, and an
 * attendance entry reads as an event rather than as a move. The wording that is
 * genuinely shared between sources — the empty state under an active filter — is
 * written once here rather than imported from the table, because the two files
 * are siblings rather than parent and child.
 *
 * `emptyTitle` / `emptySub` carry a state the descriptor cannot express (the
 * activity feed with nobody picked); they take precedence when they are set.
 */
import { computed } from 'vue'
import { chipClass } from 'src/composables/utils/auditRows'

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

/** The move cell's "nothing here" wording, per source — see `auditSources.js`. */
const moveNoneLabel = computed(() => props.source.moveNoneLabel)

/** The full move, for the card body's hover title. */
function moveTitle(row) {
  if (row.previousValue && row.newValue) return `${row.previousValue} → ${row.newValue}`
  return row.newValue || row.previousValue || ''
}

/** Describes what the reader did, and none of it is source-specific. */
const FILTERED_SUB =
  'No change matches what you typed, the kind you picked, or the dates you chose.'
</script>

<style scoped>
.aud-cards__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
}

.aud-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  background: var(--dash-surface);
}

/* ── Header row ── */
.aud-card__top {
  display: flex;
  align-items: center;
  gap: 9px;
}

.aud-card__avatar {
  flex-shrink: 0;
}
.aud-card__initials {
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: #fff;
}

.aud-card__name {
  flex: 1;
  min-width: 0;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Message (payroll transfers) ──
   One sentence, given the card's full width and the room to wrap. No clamp here:
   a phone card can grow, and truncating the only description of the event is the
   one thing this layout cannot afford. */
.aud-card__message {
  padding: 8px 10px;
  border-radius: var(--dash-r-md);
  background: var(--dash-n-25);
}
/* Which module the activity came from. A micro-label rather than a chip: the chip
   in the header already says what happened, and two chips compete for the eye. */
.aud-card__module {
  display: block;
  margin-bottom: 3px;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--dash-ink-4);
}
.aud-card__message-text {
  margin: 0;
  font-size: var(--wg-t-xs);
  line-height: 1.5;
  color: var(--dash-ink);
  word-break: break-word;
}

/* ── Move ── */
.aud-card__move {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--dash-r-md);
  background: var(--dash-n-25);
}
.move__from {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
}
.move__arrow {
  color: var(--dash-ink-4);
}
.move__to {
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink);
}
.move__none {
  font-size: var(--wg-t-xs);
  font-style: italic;
  color: var(--dash-ink-4);
}
.aud-card__on {
  margin-left: auto;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

/* ── Event (attendance) ── */
.aud-card__event {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border-radius: var(--dash-r-md);
  background: var(--dash-n-25);
}
.aud-card__reason {
  margin: 0;
  font-size: var(--wg-t-xs);
  font-weight: 600;
  color: var(--dash-ink);
}
.aud-card__facts {
  display: grid;
  grid-template-columns: minmax(96px, auto) 1fr;
  gap: 2px 10px;
  margin: 0;
}
/* Micro-label rather than a sentence opener: these repeat down the list, and a
   capitalised label in the value would compete with the reason above it. */
.aud-card__facts dt {
  padding-top: 1px;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--dash-ink-4);
}
.aud-card__facts dd {
  margin: 0;
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-2);
  word-break: break-word;
}
.aud-card__details {
  margin: 0;
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-3);
  word-break: break-word;
}

.aud-card__punch {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.aud-card__times {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.aud-card__time {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
  font-variant-numeric: tabular-nums;
}
.aud-card__scheduled {
  margin-left: auto;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Footer ── */
.aud-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
}
.aud-card__by {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.aud-card__when {
  /* Pinned right even when the byline is absent (the activity feed draws no
     actor, because there is only one person on the whole list). */
  margin-left: auto;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* ── Skeleton ──
   Mirrors the card's own metrics so nothing shifts when the rows land. */
.aud-card--skeleton {
  gap: 10px;
}
.aud-sk {
  display: block;
  height: 11px;
  border-radius: var(--dash-r-sm);
}
.aud-sk--avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  flex: none;
}
.aud-sk--name {
  flex: 1;
  height: 13px;
}
.aud-sk--chip {
  width: 78px;
  height: 18px;
  flex: none;
}
.aud-sk--line {
  height: 34px;
}
.aud-sk--foot {
  width: 62%;
}

.aud-cards__empty-btn {
  margin-top: 4px;
  color: var(--dash-ink-2);
  border-color: var(--dash-line-strong);
}
</style>
