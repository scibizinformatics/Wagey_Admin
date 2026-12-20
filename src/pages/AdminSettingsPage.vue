<template>
  <PageShell fluid>
    <div class="as-page">
      <!-- ── Page header ───────────────────────────────────────────────────
           The search field lives up here rather than in a second band inside
           the card: each panel already opens with its own title row, and a
           toolbar above that would have stacked two headers on every section.
           Its placeholder names the active section so the link is explicit. -->
      <header class="as-head">
        <div class="as-head__titles">
          <h1 class="as-head__title">Admin settings</h1>
          <p class="as-head__sub">
            <template v-if="companyName">
              <span>{{ companyName }}</span>
              <span class="as-head__dot" aria-hidden="true">·</span>
            </template>
            <span>{{ activeSection.blurb }}</span>
          </p>
        </div>

        <SearchField
          v-if="activeSection.searchable"
          v-model="searchQuery"
          :placeholder="`Search ${activeSection.label.toLowerCase()}`"
          class="as-head__search"
          :aria-label="`Search ${activeSection.label.toLowerCase()}`"
          :suggestions="searchSuggestions"
        />
      </header>

      <div class="as-body">
        <!-- ── Section rail ────────────────────────────────────────────────
             Ten settings sections used to sit in one horizontal q-tabs strip
             that scrolled: past the fourth tab, the rest were off-screen with
             nothing to say so. A vertical rail shows all of them at once and
             has room to group them, and it stays put while a long table
             scrolls. -->
        <nav class="as-rail" aria-label="Settings sections">
          <div v-for="group in sectionGroups" :key="group.title" class="as-rail__group">
            <p class="as-rail__group-title">{{ group.title }}</p>
            <button
              v-for="section in group.sections"
              :key="section.name"
              type="button"
              class="as-rail__item"
              :class="{ 'is-active': activeTab === section.name }"
              :aria-current="activeTab === section.name ? 'page' : undefined"
              @click="activeTab = section.name"
            >
              <q-icon :name="section.icon" size="18px" class="as-rail__icon" />
              <span class="as-rail__label">{{ section.label }}</span>
            </button>
          </div>
        </nav>

        <!-- Below the rail's breakpoint the grouped rail becomes a two-tier
             selector: the groups on top, the active group's sections beneath.
             It sits outside the surface so it can stay pinned while a long
             table scrolls, and every section stays visible — wrapping, not
             hidden behind a scroll. -->
        <nav class="as-nav" aria-label="Settings sections">
          <div class="as-nav__groups" role="group" aria-label="Settings groups">
            <button
              v-for="group in sectionGroups"
              :key="group.title"
              type="button"
              class="as-nav__group"
              :class="{ 'is-active': activeGroup.title === group.title }"
              :aria-pressed="activeGroup.title === group.title"
              @click="selectGroup(group)"
            >
              {{ group.title }}
            </button>
          </div>
          <div class="as-nav__sections">
            <button
              v-for="section in activeGroup.sections"
              :key="section.name"
              type="button"
              class="as-strip__item"
              :class="{ 'is-active': activeTab === section.name }"
              :aria-pressed="activeTab === section.name"
              @click="activeTab = section.name"
            >
              <q-icon :name="section.icon" size="16px" />
              <span>{{ section.label }}</span>
            </button>
          </div>
        </nav>

        <section class="as-surface">
          <!-- Phone. The pills wrap to several rows of labels
               before the table starts, and dropping the labels leaves icons
               that do not all read on their own — a named picker is one row and
               unambiguous. -->
          <div class="as-picker">
            <q-select
              v-model="activeTab"
              :options="sections"
              option-value="name"
              option-label="label"
              emit-value
              map-options
              dense
              outlined
              hide-bottom-space
              popup-content-class="dash-popup"
              class="dash-field"
              aria-label="Settings section"
            >
              <template v-slot:prepend>
                <q-icon :name="activeSection.icon" size="18px" />
              </template>
            </q-select>
          </div>

          <q-tab-panels
            v-model="activeTab"
            animated
            transition-prev="fade"
            transition-next="fade"
            class="as-panels"
          >
            <q-tab-panel name="sites" class="q-pa-none">
              <AdminSettingsPanelSites :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="departments" class="q-pa-none">
              <AdminSettingsPanelDepartments :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="positions" class="q-pa-none">
              <AdminSettingsPanelPositions :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="cost-centers" class="q-pa-none">
              <AdminSettingsPanelCostCenters :search-query="searchQuery || ''" />
            </q-tab-panel>
            <!-- Contract types and shifts declare no `searchQuery` prop, so the
                 page used to hand them an attribute they dropped on their root
                 element. They are marked unsearchable instead. -->
            <q-tab-panel name="contract-types" class="q-pa-none">
              <AdminSettingsPanelContractTypes />
            </q-tab-panel>
            <q-tab-panel name="employment-statuses" class="q-pa-none">
              <AdminSettingsPanelEmploymentStatuses :search-query="searchQuery || ''" />
            </q-tab-panel>
            <!-- The document *types* only. Filing a document needs an employee
                 id, so that half lives in the Employees page's row menu. -->
            <q-tab-panel name="identity-documents" class="q-pa-none">
              <AdminSettingsPanelIdentityDocuments :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="shifts" class="q-pa-none">
              <AdminSettingsPanelShifts />
            </q-tab-panel>
            <q-tab-panel name="custom-multipliers" class="q-pa-none">
              <AdminSettingsPanelCustomMultipliers />
            </q-tab-panel>
            <q-tab-panel name="payroll-groups" class="q-pa-none">
              <AdminSettingsPanelPayrollGroups :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="contributions" class="q-pa-none">
              <AdminSettingsPanelContributions :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="tax-brackets" class="q-pa-none">
              <AdminSettingsPanelTaxBrackets :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="compensable" class="q-pa-none">
              <AdminSettingsPanelCompensable :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="allowances" class="q-pa-none">
              <AdminSettingsPanelAllowances :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="leave-types" class="q-pa-none">
              <AdminSettingsPanelLeaveTypes :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="holidays" class="q-pa-none">
              <AdminSettingsPanelHolidays :search-query="searchQuery || ''" />
            </q-tab-panel>
            <q-tab-panel name="holiday-types" class="q-pa-none">
              <AdminSettingsPanelHolidayTypes :search-query="searchQuery || ''" />
            </q-tab-panel>
          </q-tab-panels>
        </section>
      </div>
    </div>
  </PageShell>
</template>

<script setup>
import PageShell from '@/components/layout/PageShell.vue'
import SearchField from '@/components/common/SearchField.vue'
import { computed, onMounted, provide, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useCompany } from '@/composables/page/useCompany'

import AdminSettingsPanelSites from '@/components/pages/AdminSettings/AdminSettingsPanelSites.vue'
import AdminSettingsPanelShifts from '@/components/pages/AdminSettings/AdminSettingsPanelShifts.vue'
import AdminSettingsPanelDepartments from '@/components/pages/AdminSettings/AdminSettingsPanelDepartments.vue'
import AdminSettingsPanelPositions from '@/components/pages/AdminSettings/AdminSettingsPanelPositions.vue'
import AdminSettingsPanelContractTypes from '@/components/pages/AdminSettings/AdminSettingsPanelContractTypes.vue'
import AdminSettingsPanelEmploymentStatuses from '@/components/pages/AdminSettings/AdminSettingsPanelEmploymentStatuses.vue'
import AdminSettingsPanelIdentityDocuments from '@/components/pages/AdminSettings/AdminSettingsPanelIdentityDocuments.vue'
import AdminSettingsPanelCustomMultipliers from '@/components/pages/AdminSettings/AdminSettingsPanelCustomMultipliers.vue'
import AdminSettingsPanelCostCenters from '@/components/pages/AdminSettings/AdminSettingsPanelCostCenters.vue'
import AdminSettingsPanelPayrollGroups from '@/components/pages/AdminSettings/AdminSettingsPanelPayrollGroups.vue'
import AdminSettingsPanelContributions from '@/components/pages/AdminSettings/AdminSettingsPanelContributions.vue'
import AdminSettingsPanelTaxBrackets from '@/components/pages/AdminSettings/AdminSettingsPanelTaxBrackets.vue'
import AdminSettingsPanelCompensable from '@/components/pages/AdminSettings/AdminSettingsPanelCompensable.vue'
import AdminSettingsPanelAllowances from '@/components/pages/AdminSettings/AdminSettingsPanelAllowances.vue'
import AdminSettingsPanelLeaveTypes from '@/components/pages/AdminSettings/AdminSettingsPanelLeaveTypes.vue'
import AdminSettingsPanelHolidays from '@/components/pages/AdminSettings/AdminSettingsPanelHolidays.vue'
import AdminSettingsPanelHolidayTypes from '@/components/pages/AdminSettings/AdminSettingsPanelHolidayTypes.vue'

const { company } = useCompany()

const searchQuery = ref('')

const companyName = computed(() => company.value?.name || '')

/**
 * The sections, grouped by what an admin is actually setting up. A flat
 * strip of peers gave no hint that "Cost centers" sits nearer to
 * "Departments" than to "Custom multipliers"; the groups say so.
 *
 * `searchable` mirrors reality rather than intent: three panels never declared
 * the `searchQuery` prop, so a search box on those sections would have done
 * nothing.
 */
const sectionGroups = [
  {
    title: 'Organization',
    sections: [
      {
        name: 'sites',
        label: 'Sites',
        icon: 'o_place',
        searchable: true,
        blurb: 'Work locations and their geofences',
      },
      {
        name: 'departments',
        label: 'Departments',
        icon: 'o_corporate_fare',
        searchable: true,
        blurb: 'Departments and their policies',
      },
      {
        name: 'positions',
        label: 'Positions',
        icon: 'o_badge',
        searchable: true,
        blurb: 'Job titles employees are assigned to',
      },
      {
        name: 'cost-centers',
        label: 'Cost centers',
        icon: 'o_account_balance',
        searchable: true,
        blurb: 'Where payroll cost is booked',
      },
    ],
  },
  {
    title: 'Employment',
    sections: [
      {
        name: 'contract-types',
        label: 'Contract types',
        icon: 'o_description',
        searchable: false,
        blurb: 'Contract templates and their pay rules',
      },
      {
        // Which statuses an employee can be moved between. Retiring one keeps
        // the employees already on it, so the list is configuration rather than
        // a record of an employee's current state.
        name: 'employment-statuses',
        label: 'Employment statuses',
        icon: 'o_how_to_reg',
        searchable: true,
        blurb: 'The statuses an employee can be moved between',
      },
      {
        // Types are company configuration; the documents filed against them are
        // per-employee data, offered from the employee row's Actions menu.
        name: 'identity-documents',
        label: 'Identity documents',
        icon: 'o_contact_page',
        searchable: true,
        blurb: 'The kinds of ID an employee can file',
      },
    ],
  },
  {
    title: 'Time and pay',
    sections: [
      {
        name: 'shifts',
        label: 'Shifts',
        icon: 'o_schedule',
        searchable: false,
        blurb: 'Shift types and weekly templates',
      },
      {
        name: 'compensable',
        label: 'Compensable time',
        icon: 'o_hourglass_top',
        searchable: true,
        blurb: 'Categories, and the subcategories filed under each',
      },
      {
        name: 'leave-types',
        label: 'Leave types',
        icon: 'o_event_busy',
        searchable: true,
        blurb: 'What can be filed, and how its balances behave',
      },
      {
        name: 'custom-multipliers',
        label: 'Custom multipliers',
        icon: 'o_percent',
        searchable: false,
        blurb: 'Overtime, night and holiday rates',
      },
      {
        name: 'payroll-groups',
        label: 'Payroll groups',
        icon: 'o_groups',
        searchable: true,
        blurb: 'Who is paid together, and when',
      },
      {
        // Contribution components sit beside payroll groups rather than beside
        // leave or holiday: they are the figures a pay run deducts, and the
        // types they file under are managed from this same section.
        name: 'contributions',
        label: 'Contributions',
        icon: 'o_savings',
        searchable: true,
        blurb: 'Contribution components, their types, and employee account numbers',
      },
      {
        // Withholding tax is a payroll deduction like the contributions above,
        // but it shares none of that setup — no component type, no
        // employee/employer split, no account number — so forcing a third view
        // into a panel built as a two-view pair is worse than its own section.
        name: 'tax-brackets',
        label: 'Tax brackets',
        // Not `o_percent`: the Custom multipliers section above already uses it
        // for a different thing (rates), and two sections in one group reading
        // the same in the rail is the one place the icon has to disambiguate.
        icon: 'o_calculate',
        searchable: true,
        blurb: 'Withholding tax bands, and the rate over each minimum',
      },
      {
        // Allowance types were their own page (`/app/allowances`) in the pay
        // group of the sidebar, but they are company configuration like the
        // contribution components above — so they live here, where the admin
        // who sets pay policy is already working.
        name: 'allowances',
        label: 'Allowances',
        icon: 'o_card_giftcard',
        searchable: true,
        blurb: 'Allowance types, and how they are paid',
      },
    ],
  },
  {
    // Holidays had been a single section under "Time and pay", which put the
    // dates and the kinds they belong to one click apart in a group that never
    // claimed to be about either. A holiday is a *date* that points at a *type*,
    // and that pair reads as its own group. Adjacent to "Time and pay" rather
    // than last in the rail, because a recurring holiday is what those multipliers
    // and that leave policy are adjusting for.
    title: 'Holiday',
    sections: [
      {
        name: 'holidays',
        label: 'Holidays',
        icon: 'o_event_available',
        searchable: true,
        blurb: 'The dates the calendar observes',
      },
      {
        name: 'holiday-types',
        label: 'Holiday Types',
        icon: 'o_celebration',
        searchable: true,
        blurb: 'Kinds of holiday, and the leave they apply',
      },
    ],
  },
]

const sections = sectionGroups.flatMap((group) => group.sections)

const route = useRoute()
const router = useRouter()

// Resolve the redirect target in the same tick the page is created, so the
// panel does not animate from Sites to Allowances after mount.
const initialTab = String(route.query.tab || '')
const activeTab = ref(
  sections.some((section) => section.name === initialTab) ? initialTab : 'sites',
)

const activeSection = computed(
  () => sections.find((section) => section.name === activeTab.value) ?? sections[0],
)

// The group owning the visible section. The tablet selector shows that group's
// sections, so deep links and picker changes keep the group row in step too.
const activeGroup = computed(
  () =>
    sectionGroups.find((group) => group.sections.some((s) => s.name === activeTab.value)) ??
    sectionGroups[0],
)

// Tapping a group lands on its first section; tapping the group already on
// screen leaves the current section alone rather than jumping to the top of it.
function selectGroup(group) {
  if (group.sections.some((s) => s.name === activeTab.value)) return
  activeTab.value = group.sections[0].name
}

// Each panel registers a getter for its own labels; the active section's set
// feeds the search dropdown. Reactive so a panel that mounts on a tab switch
// publishes its options immediately after setup.
const panelSearchOptions = reactive({})
provide('adminSettingsSearchOptions', (key, getter) => {
  panelSearchOptions[key] = getter
})
const searchSuggestions = computed(() => {
  const getter = panelSearchOptions[activeTab.value]
  return typeof getter === 'function' ? getter() : []
})

// A term typed on one section would otherwise carry into the next and hide rows
// there with no visible cause — the field is per-section, so its value is too.
watch(activeTab, () => {
  searchQuery.value = ''
})

/**
 * The retired `/app/allowances` route redirects here with `?tab=allowances`.
 * Read it once and drop it from the URL: left behind, it would re-open that
 * section after the reader had moved on, and a reload would undo their choice.
 */
function applyDeepLink() {
  const requestedTab = String(route.query.tab || '')
  if (!requestedTab) return
  if (sections.some((section) => section.name === requestedTab)) {
    activeTab.value = requestedTab
  }
  router.replace({ query: {} })
}

// The page is reused by the router, so `onMounted` alone would miss a link
// aimed at it while it is already open. The replacement above re-enters here
// with an empty query and does nothing.
watch(() => route.query, applyDeepLink)
onMounted(applyDeepLink)
</script>

<style scoped>
.as-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Header ── */
.as-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.as-head__titles {
  min-width: 0;
}

.as-head__title {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.2;
  color: var(--dash-ink);
}

/* Every page header in the app carries the same title metrics, including the
   one step down at tablet width. See EmployeesPage's .emp-head__title. */
@media (max-width: 1024px) {
  .as-head__title {
    font-size: var(--wg-t-xl);
  }
}

.as-head__sub {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 6px;
  margin: 3px 0 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

.as-head__dot {
  color: var(--dash-n-300);
}

.as-head__search.search-field {
  flex: 0 1 280px;
  min-width: 200px;
  height: 36px;
}

/* ── Body ── */
/* The rail is deliberately narrow. Its widest label — "Custom multipliers" —
   needs about 155px with its icon and padding, so 176px carries every section
   with room to spare, and the ~48px that buys goes to the section content. The
   contract-types table is the one that needs it: at 224px it was two multiplier
   columns short of fitting, and those columns are the reason people open it. */
.as-body {
  display: grid;
  grid-template-columns: 176px minmax(0, 1fr);
  gap: var(--dash-gap);
  align-items: start;
}

/* ── Rail ── */
.as-rail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 12px 10px;
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  box-shadow: var(--dash-shadow-xs);
  /* Stays put while a long settings table scrolls past it, so switching
     section never means scrolling back to the top first. */
  position: sticky;
  top: calc(var(--header-h, 60px) + 14px);
}

.as-rail__group {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.as-rail__group-title {
  margin: 0 0 4px;
  padding: 0 10px;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--dash-ink-4);
}

.as-rail__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: var(--dash-r-md);
  color: var(--dash-ink-2);
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.as-rail__item:hover {
  background: var(--dash-n-50);
  color: var(--dash-ink);
}
.as-rail__item:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-surface),
    0 0 0 4px var(--dash-accent-ring);
}
/* Selection is a filled plate, not a left border — a 3px rail marker inside a
   224px column read as an artefact of the card edge next to it. */
.as-rail__item.is-active {
  background: var(--dash-brand);
  color: #ffffff;
}
.as-rail__icon {
  flex: none;
  color: var(--dash-ink-4);
}
.as-rail__item:hover .as-rail__icon {
  color: var(--dash-ink-2);
}
.as-rail__item.is-active .as-rail__icon {
  color: rgba(255, 255, 255, 0.85);
}
.as-rail__label {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  line-height: 1.3;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ── Surface ── */
.as-surface {
  min-width: 0;
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  box-shadow: var(--dash-shadow-xs);
  overflow: clip;
}

/* Only one of the three section pickers is ever on screen: the rail above
   1280, the grouped two-tier selector between 600 and 1279, the select below
   600. */
.as-nav,
.as-picker {
  display: none;
}

.as-panels {
  background: transparent;
}
/* Quasar's panel carries `.q-panel.scroll` (`overflow: auto`), which becomes
   the sticky scrollport for `.dash-sticky-table__head` inside each panel — the
   strip pinned against the panel instead of the viewport and overlapped the
   first row. Same fix as RequestPage.vue: let the page own the sticky context. */
.as-panels :deep(.q-panel) {
  overflow: visible !important;
}
.as-panels :deep(.q-tab-panel) {
  padding: 0;
}

@media (min-width: 1440px) {
  .as-body {
    grid-template-columns: 200px minmax(0, 1fr);
  }
}

/* ── Laptop and below ──
   Under 1280 the app's own sidebar plus a 224px rail left the settings tables
   too little room, so the rail folds into a grouped two-tier selector: the
   groups as a segmented row, the active group's sections underneath. It is its
   own card above the surface, which keeps the group context the old flat strip
   dropped. */
@media (max-width: 1279px) {
  .as-body {
    display: flex;
    flex-direction: column;
    /* The base grid uses `align-items: start`; in a column flex container that
       is the horizontal axis, so without this the nav and surface shrink-wrap
       their content instead of filling the row. */
    align-items: stretch;
  }
  .as-rail {
    display: none;
  }
  .as-nav {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 8px;
    background: var(--dash-surface);
    border: 1px solid var(--dash-line);
    border-radius: var(--dash-r-lg);
    box-shadow: var(--dash-shadow-xs);
  }
  .as-nav__groups {
    display: flex;
    gap: 4px;
    padding: 4px;
    background: var(--dash-n-50);
    border-radius: var(--dash-r-md);
  }
  .as-nav__group {
    flex: 1 1 0;
    min-width: 0;
    min-height: 36px;
    padding: 6px 8px;
    border: none;
    border-radius: var(--dash-r-sm);
    background: transparent;
    color: var(--dash-ink-3);
    font-size: var(--wg-t-xs);
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
    transition:
      background var(--dash-fast) var(--dash-ease),
      color var(--dash-fast) var(--dash-ease);
  }
  .as-nav__group:hover {
    color: var(--dash-ink-2);
  }
  .as-nav__group:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--dash-accent-ring);
  }
  .as-nav__group.is-active {
    background: var(--dash-surface);
    color: var(--dash-ink);
    font-weight: 600;
    box-shadow: var(--dash-shadow-xs);
  }
  .as-nav__sections {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .as-strip__item {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 36px;
    padding: 7px 12px;
    background: var(--dash-surface);
    border: 1px solid var(--dash-line);
    border-radius: var(--dash-r-md);
    color: var(--dash-ink-2);
    font-size: var(--wg-t-xs);
    font-weight: 500;
    cursor: pointer;
    transition:
      background var(--dash-fast) var(--dash-ease),
      border-color var(--dash-fast) var(--dash-ease),
      color var(--dash-fast) var(--dash-ease);
  }
  .as-strip__item:hover {
    border-color: var(--dash-line-strong);
    color: var(--dash-ink);
  }
  .as-strip__item:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px var(--dash-accent-ring);
  }
  .as-strip__item.is-active {
    background: var(--dash-brand);
    border-color: var(--dash-brand);
    color: #ffffff;
  }
}

/* Pin the selector on wider tablet and laptop widths, where its two rows are
   compact enough to leave the table a full viewport beneath it. On portrait
   tablets it scrolls away with the page instead of holding a large sticky
   block over the rows. */
@media (min-width: 900px) and (max-width: 1279px) {
  .as-nav {
    position: sticky;
    top: calc(var(--header-h, 60px) + 10px);
    z-index: 6;
  }
}

/* ── Tablet ── */
@media (max-width: 1024px) {
  .as-head {
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 14px;
  }
  .as-head__titles {
    flex: 1 1 300px;
  }
  .as-head__search {
    flex: 0 1 300px;
    min-width: 240px;
    max-width: 300px;
    margin-left: auto;
  }
  .as-nav {
    padding: 8px;
  }
}

@media (max-width: 700px) {
  .as-head {
    flex-direction: column;
    align-items: stretch;
  }
  .as-head__search {
    flex: 1 1 auto;
    width: 100%;
    max-width: none;
    min-width: 0;
    margin-left: 0;
  }
}

@media (max-width: 599px) {
  .as-nav {
    display: none;
  }
  .as-picker {
    display: block;
    padding: 10px;
    border-bottom: 1px solid var(--dash-line);
    background: var(--dash-n-25);
  }
  .as-picker :deep(.q-field__control) {
    height: 38px;
    min-height: 38px;
    border-radius: var(--dash-r-md);
    background: var(--dash-surface);
  }
  .as-picker :deep(.q-field__native) {
    font-size: var(--wg-t-sm);
    font-weight: 500;
    color: var(--dash-ink);
    min-height: 38px;
  }
  .as-picker :deep(.q-field__marginal) {
    height: 38px;
    color: var(--dash-ink-4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .as-rail__item,
  .as-nav__group,
  .as-strip__item {
    transition: none;
  }
}
</style>
