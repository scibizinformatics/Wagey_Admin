<template>
  <div class="inv-tbl dash-page-body">
    <!-- Loading. Built from `visibleColumns`, the same list the table below
         renders, so the placeholder's columns are the table's columns — at every
         width, including the one where "Sent" is dropped. -->
    <TableSkeleton v-if="loading" :columns="visibleColumns" :min-width="tableMinWidth" />

    <!-- Empty -->
    <div v-else-if="!rows.length" class="dash-empty">
      <span class="dash-featured-icon">
        <q-icon :name="isFiltered ? 'filter_alt_off' : 'o_mark_email_read'" size="20px" />
      </span>
      <p class="dash-empty__title">
        {{ isFiltered ? 'Nothing matches this filter' : 'No invitations yet' }}
      </p>
      <p class="dash-empty__sub">
        {{
          isFiltered
            ? 'No invitation matches what you typed or the status you picked.'
            : 'Invite an employee and their invitation appears here with its join code and expiry.'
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
        class="inv-tbl__empty-btn"
        @click="$emit('clear-filters')"
      />
    </div>

    <!-- Grid -->
    <div
      v-else
      ref="scrollEl"
      class="inv-tbl__scroll dash-sticky-table dash-scroll-x--reveal"
      :class="{
        'is-pannable': pannable,
        'is-scrolling': scrolling,
        'is-dragging': dragging,
      }"
      :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
      role="region"
      aria-label="Invitations table"
      @pointerenter="measurePannable"
      @pointerdown.capture="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @scroll.passive.capture="onScroll"
    >
      <StickyTableHead
        v-if="!loading"
        :columns="visibleColumns"
        :scroll-left="headerScrollLeft"
        :min-width="tableMinWidth"
      />

      <q-table
        :rows="rows"
        :columns="visibleColumns"
        row-key="id"
        flat
        hide-pagination
        hide-header
        :rows-per-page-options="[0]"
        class="dash-qtable inv-grid"
      >
        <template v-slot:body="props">
          <q-tr
            :props="props"
            class="dash-qtable__row dash-qtable__row--clickable inv-row"
            :class="{ 'dash-qtable__row--muted': isLapsed(props.row) }"
            tabindex="0"
            @click="$emit('view', props.row)"
            @keydown.enter.prevent="$emit('view', props.row)"
          >
            <q-td key="recipient" :props="props" class="strong">
              <div class="who">
                <span class="who__avatar">{{ inviteInitials(props.row.email) }}</span>
                <span class="who__text">
                  <span class="who__email">{{ props.row.email || '—' }}</span>
                  <span class="who__company">{{ props.row.company || companyFallback }}</span>
                </span>
              </div>
            </q-td>

            <q-td key="role" :props="props">
              <span class="role-tag">{{ props.row._role }}</span>
            </q-td>

            <!-- The code is the one thing on the row a person hands to someone
                 else, so copying it is a click rather than a select-and-drag
                 across a monospace run. -->
            <q-td key="code" :props="props">
              <button
                v-if="props.row.code"
                type="button"
                class="code"
                :aria-label="`Copy join code ${props.row.code}`"
                @click.stop="$emit('copy', props.row)"
              >
                <span class="code__text">{{ props.row.code }}</span>
                <q-icon name="o_content_copy" size="13px" class="code__icon" />
                <q-tooltip anchor="bottom middle" self="top middle">Copy code</q-tooltip>
              </button>
              <span v-else class="muted">—</span>
            </q-td>

            <q-td key="state" :props="props">
              <span class="dash-chip" :class="chipClass(props.row._state.tone)">
                <span class="dash-chip__dot" />
                {{ props.row._state.label }}
              </span>
            </q-td>

            <q-td v-if="showSent" key="sent" :props="props">
              <span class="stamp">{{ formatDate(props.row.created_at) }}</span>
              <span class="stamp__rel">{{ relativeDay(props.row.created_at) }}</span>
            </q-td>

            <q-td key="expires" :props="props">
              <template v-if="props.row.is_used">
                <span class="muted">Not applicable</span>
              </template>
              <template v-else>
                <span class="stamp">{{ formatDate(props.row.expires_at) }}</span>
                <span class="stamp__rel" :class="expiryClass(props.row)">
                  {{ relativeDay(props.row.expires_at) }}
                </span>
              </template>
            </q-td>

            <q-td key="actions" :props="props" class="num">
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="o_visibility"
                class="row-action"
                :aria-label="`View invitation for ${props.row.email}`"
                @click.stop="$emit('view', props.row)"
              >
                <q-tooltip anchor="bottom right" self="top right">View details</q-tooltip>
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
 * Desktop and laptop view of the invitation queue. At 1024px and below the page swaps
 * this for InviteCardList — seven columns inside a tablet's content width meant
 * a sideways scroll on every row.
 *
 * Rows arrive already carrying `_state` and `_role` from the page, so what a row
 * displays is the same value the page filtered and counted on.
 */
import { computed } from 'vue'
import { useQuasar } from 'quasar'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { resolveFluidColumns, useStickyTable } from 'src/composables/useStickyTable'
import { chipClass, formatDate, inviteInitials, relativeDay, daysUntil } from './inviteStatus'

const props = defineProps({
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
  companyFallback: { type: String, default: '—' },
})

defineEmits(['view', 'copy', 'clear-filters'])

const $q = useQuasar()

// Widths are pixel floors sized to the content (avatar + email + company, role
// tag, join code chip, status chip, date + relative line, row action); the
// table scrolls horizontally rather than clipping. The first column absorbs
// spare width.
const baseColumns = [
  { name: 'recipient', label: 'Recipient', field: 'email', align: 'left', minWidth: 280, width: 280 },
  { name: 'role', label: 'Role', field: '_role', align: 'left', minWidth: 150, width: 150 },
  { name: 'code', label: 'Join code', field: 'code', align: 'left', minWidth: 160, width: 160 },
  {
    name: 'state',
    label: 'Status',
    field: (row) => row._state.key,
    align: 'left',
    minWidth: 140,
    width: 140,
  },
  { name: 'sent', label: 'Sent', field: 'created_at', align: 'left', minWidth: 150, width: 150 },
  {
    name: 'expires',
    label: 'Expires',
    field: 'expires_at',
    align: 'left',
    minWidth: 150,
    width: 150,
  },
  {
    name: 'actions',
    label: '',
    field: 'id',
    align: 'right',
    minWidth: 56,
    width: 56,
    headerClasses: 'text-right',
  },
]

/**
 * Seven columns crowd below 1280, and "Sent" is the reading a person can lose:
 * an invite's age is implied by the expiry beside it, which stays.
 *
 * Driven from here rather than from a CSS `display: none`, because the skeleton
 * has to agree about which columns exist — with the rule in CSS, the loading
 * state drew a Sent column the table then didn't render.
 */
const showSent = computed(() => $q.screen.width >= 1280)

const grid = computed(() => {
  const cols = (
    showSent.value ? baseColumns : baseColumns.filter((col) => col.name !== 'sent')
  ).map((col) => ({ ...col }))
  const minWidth = resolveFluidColumns(cols)
  return { columns: cols, minWidth }
})

const visibleColumns = computed(() => grid.value.columns)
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
} = useStickyTable(() => [props.loading, props.rows.length, showSent.value])

/** Expired and cancelled rows dim — they are history, not work. */
const isLapsed = (row) => row._state.key === 'expired' || row._state.key === 'cancelled'

const expiryClass = (row) => {
  const left = daysUntil(row.expires_at)
  if (left === null) return ''
  if (left < 0) return 'stamp__rel--past'
  if (left <= 3) return 'stamp__rel--soon'
  return ''
}
</script>

<style scoped>
.inv-grid {
  width: 100%;
}

/* ── Recipient ── */
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.who__avatar {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 50%;
  background: var(--dash-n-100);
  border: 1px solid var(--dash-line);
  color: var(--dash-ink-2);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.02em;
}
.who__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.who__email {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}
/* Company rides under the address instead of holding its own column: it is the
   same value on every row for a single-company admin, and folding it here is
   what freed the width for the expiry reading. */
.who__company {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

/* ── Role ── */
.role-tag {
  display: inline-block;
  padding: 2px 8px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-n-50);
  border: 1px solid var(--dash-line);
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-ink-2);
  white-space: nowrap;
  vertical-align: middle;
}

/* ── Join code ── */
.code {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  padding: 3px 8px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-sm);
  background: var(--dash-n-50);
  font: inherit;
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    border-color var(--dash-fast) var(--dash-ease);
}
.code:hover {
  background: var(--dash-surface);
  border-color: var(--dash-line-strong);
}
.code__text {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--wg-t-xs);
  letter-spacing: 0.02em;
  color: var(--dash-ink);
  white-space: nowrap;
}
.code__icon {
  flex: none;
  color: var(--dash-ink-4);
}
.code:hover .code__icon {
  color: var(--dash-accent);
}

/* ── Dates ── */
.stamp {
  display: block;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.stamp__rel {
  display: block;
  margin-top: 1px;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}
.stamp__rel--soon {
  color: var(--dash-warn);
  font-weight: 500;
}
.stamp__rel--past {
  color: var(--dash-ink-4);
}

.row-action {
  color: var(--dash-ink-4);
}
.row-action:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}

.inv-tbl__empty-btn {
  margin-top: 4px;
  color: var(--dash-ink-2);
  border-color: var(--dash-line-strong);
}

/* ── Laptop ──
   Cell padding is stepped by `dash-qtable` for every table in the product; the
   dropped column is decided in script, so the skeleton agrees with the table. */
</style>
