<template>
  <PageShell>
    <div class="cards-page">
      <!-- ── Page header ─────────────────────────────────────────────────── -->
      <header class="acc-head">
        <div class="acc-head__titles">
          <h1 class="acc-head__title">Access cards</h1>
          <p class="acc-head__sub">{{ headerSummary }}</p>
        </div>

        <div class="acc-head__actions">
          <q-btn
            flat
            round
            icon="refresh"
            class="acc-head__refresh"
            :loading="activeLoading"
            :aria-label="refreshLabel"
            @click="refreshActive"
          >
            <q-tooltip>Refresh</q-tooltip>
          </q-btn>
          <!-- The way in for a card you are holding rather than one already on
               the table — a new card, or one tapped somewhere you cannot see.
               Only the card roll can assign one, so the CTA follows that tab. -->
          <q-btn
            v-if="activeTab === 'access'"
            unelevated
            no-caps
            icon="o_add_card"
            label="Assign a card"
            class="acc-head__cta"
            @click="openAssignByUid"
          />
        </div>
      </header>

      <!-- Work surface: the tab bar and the active view share one card. -->
      <section class="queue-content">
        <div class="tab-bar-row">
          <nav class="tab-bar" aria-label="Access card views">
            <button
              v-for="tab in tabs"
              :key="tab.key"
              type="button"
              :class="['queue-tab', { active: activeTab === tab.key }]"
              :aria-pressed="activeTab === tab.key"
              @click="activeTab = tab.key"
            >
              <q-icon :name="tab.icon" size="18px" class="queue-tab-icon" />
              <span class="queue-tab-label">{{ tab.label }}</span>
            </button>
          </nav>
        </div>

        <!-- Keep-alive preserves each view's filters, search, date range, sort
             and page across tab switches. -->
        <q-tab-panels v-model="activeTab" class="tab-panels" keep-alive>
          <q-tab-panel name="access" class="tab-panel-content">
            <AccessCardsView ref="accessViewRef" :alert-request="alertRequest" />
          </q-tab-panel>
          <q-tab-panel name="taps" class="tab-panel-content">
            <CardTapsView ref="tapsViewRef" />
          </q-tab-panel>
        </q-tab-panels>
      </section>
    </div>
  </PageShell>
</template>

<script setup>
/**
 * ACCESS CARDS
 * ----------------------------------------------------------------------------
 * The merged page for the workspace's NFC cards: the card roll and the tap log
 * behind its monthly-hours column, as two tabs over one work surface.
 *
 * The views own their own data and filters; this shell owns the shared masthead
 * (subtitle, refresh, assign CTA), the tab bar, deep-link consumption and the
 * "/" search shortcut. `keep-alive` means a tab switch preserves each view's
 * filters, search, date range, sort and page — and the active view's exposed
 * state is what the header follows.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageShell from '@/components/layout/PageShell.vue'
import AccessCardsView from '@/components/pages/AccessCards/AccessCardsView.vue'
import CardTapsView from '@/components/pages/CardTaps/CardTapsView.vue'

const route = useRoute()
const router = useRouter()

const tabs = [
  { key: 'access', label: 'Cards', icon: 'contactless' },
  { key: 'taps', label: 'Card taps', icon: 'tap_and_play' },
]
const TAB_KEYS = new Set(tabs.map((tab) => tab.key))

const activeTab = ref('access')
// Bumped whenever the attention drawer's `?filter=alert` link lands, so the
// card roll applies its alert filter even when that tab was already cached.
const alertRequest = ref(0)

const accessViewRef = ref(null)
const tapsViewRef = ref(null)

/**
 * Consume the query once. `?tab=taps` opens the tap log; `?filter=alert` opens
 * the card roll with its needs-attention filter. Left in the URL, a reload
 * would re-apply a state the reader had since changed. Called during setup as
 * well as on query changes so a deep-linked tab is active before first render.
 */
function applyDeepLink() {
  const { tab, filter } = route.query
  if (tab == null && filter == null) return false

  if (filter === 'alert') {
    activeTab.value = 'access'
    alertRequest.value += 1
  } else if (typeof tab === 'string' && TAB_KEYS.has(tab)) {
    activeTab.value = tab
  }

  router.replace({ query: {} })
  return true
}

applyDeepLink()

// The drawer is global, so a link can point at the page it was opened from
// while this page is already mounted. `onMounted` alone would miss that.
watch(
  () => route.query,
  () => {
    applyDeepLink()
  },
)

const activeView = computed(() =>
  activeTab.value === 'taps' ? tapsViewRef.value : accessViewRef.value,
)

const headerSummary = computed(() => {
  const summary = activeView.value?.headerSummary
  if (summary) return summary
  return activeTab.value === 'taps' ? '' : 'Loading access cards…'
})

const activeLoading = computed(() => Boolean(activeView.value?.loading))

const refreshLabel = computed(() =>
  activeTab.value === 'taps' ? 'Refresh card taps' : 'Refresh access cards',
)

function refreshActive() {
  activeView.value?.refresh()
}

function openAssignByUid() {
  accessViewRef.value?.openAssignByUid()
}

// ─── "/" focuses the active tab's search, matching the other list pages ──────
function onGlobalKey(event) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  const tag = event.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
  event.preventDefault()
  activeView.value?.focusSearch?.()
}

onMounted(() => window.addEventListener('keydown', onGlobalKey))
onUnmounted(() => window.removeEventListener('keydown', onGlobalKey))
</script>

<style scoped>
.cards-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Page header ── */
.acc-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.acc-head__titles {
  min-width: 0;
}

.acc-head__title {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
  line-height: 1.2;
}

.acc-head__sub {
  margin: 3px 0 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

.acc-head__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* Same pair of controls as the Invitations header, at the same metrics — a
   quiet bordered refresh beside the one filled action on the page. */
.acc-head__refresh {
  width: 36px;
  height: 36px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  color: var(--dash-ink-3);
}
.acc-head__refresh:hover {
  color: var(--dash-ink);
  border-color: var(--dash-line-strong);
}

/* The one filled control on the page, so the primary move is unambiguous. */
.acc-head__cta {
  height: 36px;
  padding: 0 14px;
  border-radius: var(--dash-r-md);
  background: var(--dash-brand);
  color: #ffffff;
  font-size: var(--wg-t-sm);
  font-weight: 500;
  letter-spacing: -0.005em;
}
.acc-head__cta:hover {
  background: var(--dash-brand-hover);
}

/* ── Work surface ──
   One panel on the system's panel chrome: hairline edge, 12px radius, and the
   near-invisible shadow that keeps it flat against the canvas. Matches the
   Requests page so the two tabbed pages read as siblings. */
.queue-content {
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  box-shadow: var(--dash-shadow-xs);
  overflow: clip;
}

/* ── Tab bar ──
   Underline tabs riding the panel's top edge, matching Requests. */
.tab-bar-row {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 16px;
  padding: 0 12px;
  border-bottom: 1px solid var(--dash-line);
  background: var(--dash-surface);
  flex-wrap: wrap;
}
.tab-bar {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.tab-bar::-webkit-scrollbar {
  display: none;
}
.queue-tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  /* -1px lets the indicator sit over the row's 1px border, so the active tab
     reads as connected to the panel below it. */
  margin-bottom: -1px;
  padding: 12px 12px 13px;
  background: transparent;
  border: none;
  border-radius: var(--dash-r-sm) var(--dash-r-sm) 0 0;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: background var(--dash-fast) var(--dash-ease);
}
.queue-tab:hover {
  background: var(--dash-n-50);
}
/* Soft halo rather than a hard outline, which would fight the hairline borders
   it sits between. */
.queue-tab:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-surface),
    0 0 0 4px var(--dash-accent-ring);
}
/* Rounded indicator that grows out from the centre on selection, rather than a
   hard border switching on. */
.queue-tab::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--dash-accent);
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 0.22s var(--dash-ease);
}
.queue-tab.active::after {
  transform: scaleX(1);
}
/* No tile behind the icon — selection is carried by colour alone. */
.queue-tab-icon {
  color: var(--dash-ink-4);
  flex-shrink: 0;
  transition: color var(--dash-fast) var(--dash-ease);
}
.queue-tab:hover .queue-tab-icon {
  color: var(--dash-ink-2);
}
.queue-tab.active .queue-tab-icon {
  color: var(--dash-accent);
}
.queue-tab-label {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink-3);
  line-height: 1.3;
  transition: color var(--dash-fast) var(--dash-ease);
}
.queue-tab:hover .queue-tab-label {
  color: var(--dash-ink-2);
}
.queue-tab.active .queue-tab-label {
  color: var(--dash-ink);
  font-weight: 600;
}

.tab-panels {
  background: transparent;
}
/* Quasar's panel carries `.q-panel.scroll` (`overflow: auto`), which becomes
   the sticky scrollport for `.dash-sticky-table__head` inside the views — the
   strip pinned against the panel instead of the viewport and overlapped the
   first row. Same fix as RequestPage.vue: let the page own the sticky context. */
.tab-panels :deep(.q-panel) {
  overflow: visible !important;
}
.tab-panel-content {
  padding: 0;
}

@media (max-width: 1024px) {
  .acc-head__title {
    font-size: var(--wg-t-xl);
  }
  .acc-head__actions {
    justify-content: flex-end;
  }
  .queue-tab {
    gap: 7px;
    padding: 11px 10px 12px;
  }
}

@media (max-width: 599px) {
  .queue-tab {
    padding: 11px 9px 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .queue-tab,
  .queue-tab::after {
    transition: none;
  }
}
</style>
