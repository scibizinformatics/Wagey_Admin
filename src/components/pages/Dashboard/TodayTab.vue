<template>
  <div class="today">
    <!-- Lead row: the queue you act on, with the open-item counters beside it. -->
    <div class="today__row today__row--lead">
      <PriorityItemsPanel
        class="today__primary today__priority"
        :items="priorityItems"
        :loading="loading"
        :date="date"
        :employee-index="employeeIndex"
      />
      <AttentionSummaryPanel
        class="today__secondary today__attention"
        :attention-summary="attentionSummary"
        :loading="loading"
      />
    </div>

    <!-- Supporting row: where the day stands, once the queue is handled. -->
    <div class="today__row">
      <WorkforceStatusPanel
        class="today__primary today__coverage"
        :sites="workforceStatus"
        :loading="loading"
      />
      <RequestsPanel
        class="today__secondary today__requests"
        :requests="pendingRequests"
        :loading="loading"
      />
    </div>

    <TodayGuidePanel />
  </div>
</template>

<script setup>
/**
 * Today tab layout.
 *
 * Two rows, each a wide primary panel with a narrow companion, rather than the
 * previous four-slot grid where a static glossary card held the same visual
 * weight as the live action queue. Reading order now matches priority: what
 * needs doing, how much is open, whether sites are covered, what is queued.
 */
import PriorityItemsPanel from '@/components/pages/Dashboard/PriorityItemsPanel.vue'
import AttentionSummaryPanel from '@/components/pages/Dashboard/AttentionSummaryPanel.vue'
import WorkforceStatusPanel from '@/components/pages/Dashboard/WorkforceStatusPanel.vue'
import RequestsPanel from '@/components/pages/Dashboard/RequestsPanel.vue'
import TodayGuidePanel from '@/components/pages/Dashboard/TodayGuidePanel.vue'

defineProps({
  loading: { type: Boolean, default: false },
  /** The day the tab's data was fetched for; the queue links into it. */
  date: { type: String, default: '' },
  /**
   * Name-indexed employee roster, the only way to put a face against the queue's
   * name-only rows. Built by the page that owns the employee list; forwards on.
   */
  employeeIndex: { type: Object, default: null },
  priorityItems: { type: Array, default: () => [] },
  attentionSummary: { type: Object, default: () => ({}) },
  workforceStatus: { type: Array, default: () => [] },
  pendingRequests: { type: Array, default: () => [] },
})
</script>

<style scoped>
.today {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

.today__row {
  display: grid;
  grid-template-columns: minmax(0, 2.4fr) minmax(0, 1fr);
  gap: var(--dash-gap);
  align-items: stretch;
}

/* The lead row gets a floor so the action queue has room to show several rows
   without the companion panel collapsing to a sliver. */
.today__row--lead {
  min-height: 268px;
}

.today__primary,
.today__secondary {
  min-width: 0;
}

/* Tablet: keep the action queue and coverage table full-width, but pair the two
   short counter panels on one row so the tab is not four stacked panels tall.
   Lifting the row wrappers out of the grid (`display: contents`) lets the
   panels be placed explicitly without changing the desktop DOM order. */
@media (max-width: 1024px) {
  .today {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--dash-gap);
  }
  .today__row {
    display: contents;
  }
  .today__row--lead {
    min-height: 0;
  }
  .today__priority {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .today__attention {
    grid-column: 1;
    grid-row: 2;
  }
  .today__requests {
    grid-column: 2;
    grid-row: 2;
  }
  .today__coverage {
    grid-column: 1 / -1;
    grid-row: 3;
  }
  .today > :last-child {
    grid-column: 1 / -1;
    grid-row: 4;
  }
}

/* Phone: the paired counters go back to a single column. */
@media (max-width: 700px) {
  .today {
    display: flex;
    flex-direction: column;
  }
  .today__row {
    display: grid;
    grid-template-columns: 1fr;
  }
  .today__priority,
  .today__attention,
  .today__coverage,
  .today__requests {
    grid-column: auto;
    grid-row: auto;
  }
}
</style>
