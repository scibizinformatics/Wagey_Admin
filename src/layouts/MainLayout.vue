<template>
  <q-layout view="LHh Lpr lFf" class="shell-layout">
    <!-- ═══ Header ═══════════════════════════════════════════════════════════ -->
    <q-header class="app-header floating-header">
      <div class="app-header__inner floating-header__bar">
        <q-btn
          flat
          dense
          round
          icon="menu"
          class="app-header__menu lt-md"
          aria-label="Open navigation"
          @click="leftDrawerOpen = !leftDrawerOpen"
        />

        <!-- Workspace switcher. Each company the user belongs to is a segment
             of one control, and the active one is the scope every API call on
             the page is made against. They share a single inset track instead
             of each carrying its own outlined box: five outlined boxes read as
             five competing buttons, where one track reads as one choice. -->
        <div
          v-if="companyOptions.length || loadingCompanies"
          ref="tabsWrapperRef"
          class="workspaces"
          :style="workspaceStripStyle"
          role="tablist"
          aria-label="Companies"
        >
          <span
            class="workspaces__indicator"
            :class="{ 'is-ready': workspaceIndicatorReady }"
            :style="workspaceIndicatorStyle"
            aria-hidden="true"
          />
          <button
            v-for="company in companyOptions"
            :key="company.siteId"
            type="button"
            role="tab"
            class="workspace"
            :class="{ 'workspace--active': selectedCompany === company.siteId }"
            :aria-selected="selectedCompany === company.siteId"
            @click="onCompanyChange(company.siteId)"
          >
            <img
              v-if="company.logo"
              :src="company.logo"
              class="workspace__logo"
              alt=""
              @error="company.logo = null"
            />
            <span v-else class="workspace__logo workspace__logo--fallback">
              <q-icon name="business" size="12px" />
            </span>
            <span class="workspace__name">{{ company.siteName }}</span>
          </button>

          <div v-if="loadingCompanies" class="workspace workspace--loading">
            <q-spinner size="13px" />
            <span class="workspace__name">Loading workspaces…</span>
          </div>

          <div v-if="showOverflowHint" class="workspaces__fade" />
        </div>

        <!-- ── Right cluster ── -->
        <div class="app-header__right">
          <!-- Page search leads the utility cluster, directly beside the theme
               switch: wide screens type straight into the bar, narrow screens
               get an icon that opens a centred palette. Scope is the sidebar's
               destinations only. -->
          <PageSearch :pages="searchablePages" class="app-header__search" />

          <q-btn
            v-if="!$q.screen.gt.sm"
            flat
            round
            dense
            class="icon-btn"
            data-issues-toggle
            :class="{ 'icon-btn--alert': issueHasFailures }"
            :aria-label="issueAriaLabel"
            @click="toggleIssuesDrawer"
          >
            <q-icon name="o_report_problem" size="19px" />
            <span v-if="issueBadgeCount > 0" class="icon-btn__badge">
              {{ issueBadgeCount > 9 ? '9+' : issueBadgeCount }}
            </span>
            <span
              v-else-if="issueHasFailures"
              class="icon-btn__badge"
              aria-hidden="true"
            >
              !
            </span>
            <q-tooltip>{{ issueAriaLabel }}</q-tooltip>
          </q-btn>

          <!-- Theme switch sits beside the bell so the utility cluster reads as
               one group: attention, theme, notifications, account. Two cells on
               a shared pill track with a sliding thumb, styled through
               `.theme-switch__cell .q-icon`. Each cell sets its explicit theme
               so the pill also mirrors the active choice; `displayIsDark` trails
               until the view transition settles so the thumb never races the
               theme snapshot. Phones drop the pill for a compact icon toggle —
               the bar has no room for both it and the workspace strip there. -->
          <div class="theme-switch" role="group" aria-label="Color theme" data-theme-toggle>
            <span
              class="theme-switch__thumb"
              :class="{ 'theme-switch__thumb--dark': displayIsDark }"
              aria-hidden="true"
            />
            <button
              type="button"
              class="theme-switch__cell"
              :class="{ 'is-active': !displayIsDark }"
              :aria-pressed="!displayIsDark"
              aria-label="Switch to light theme"
              @click="setTheme('light', $event)"
            >
              <q-icon name="light_mode" size="16px" class="theme-switch__icon theme-switch__icon--sun" />
              <q-tooltip>Light theme</q-tooltip>
            </button>
            <button
              type="button"
              class="theme-switch__cell"
              :class="{ 'is-active': displayIsDark }"
              :aria-pressed="displayIsDark"
              aria-label="Switch to dark theme"
              @click="setTheme('dark', $event)"
            >
              <q-icon name="dark_mode" size="16px" class="theme-switch__icon theme-switch__icon--moon" />
              <q-tooltip>Dark theme</q-tooltip>
            </button>
          </div>

          <q-btn
            flat
            round
            dense
            class="icon-btn theme-toggle-compact"
            :aria-label="displayIsDark ? 'Switch to light theme' : 'Switch to dark theme'"
            :aria-pressed="displayIsDark"
            data-theme-toggle
            @click="setTheme(displayIsDark ? 'light' : 'dark', $event)"
          >
            <q-icon
              :name="displayIsDark ? 'light_mode' : 'dark_mode'"
              size="19px"
              class="theme-switch__icon"
              :class="displayIsDark ? 'theme-switch__icon--sun' : 'theme-switch__icon--moon'"
            />
            <q-tooltip>{{ displayIsDark ? 'Switch to light theme' : 'Switch to dark theme' }}</q-tooltip>
          </q-btn>

          <q-btn
            flat
            round
            dense
            class="icon-btn"
            :aria-label="
              liveUpdatesDown ? 'Notifications — live updates disconnected' : 'Notifications'
            "
          >
            <q-icon name="o_notifications" size="19px" />
            <span v-if="unreadCount > 0" class="icon-btn__badge">
              {{ unreadCount > 9 ? '9+' : unreadCount }}
            </span>
            <!-- Sits opposite the unread badge so the two never overlap: a bell
                 can carry both at once, and "3 unread" and "the feed is dead"
                 are different facts that must stay separately readable. -->
            <span v-if="liveUpdatesDown" class="icon-btn__offline" aria-hidden="true" />
            <q-tooltip>{{ liveUpdatesDown ? liveUpdatesLabel : 'Notifications' }}</q-tooltip>

            <q-menu
              v-model="notifModal"
              anchor="bottom right"
              self="top right"
              :offset="[0, 10]"
              max-height="calc(100vh - 48px)"
              class="notif-menu"
              transition-show="jump-down"
              transition-hide="jump-up"
            >
              <div class="notif" :class="{ 'notif--more': notifHasMore && !notifAtBottom }">
                <header class="notif__head">
                  <h2 class="notif__title">Notifications</h2>
                  <div class="notif__head-actions">
                    <q-btn
                      flat
                      round
                      dense
                      icon="close"
                      size="11px"
                      class="notif__icon-btn"
                      aria-label="Close"
                      @click="notifModal = false"
                    />
                  </div>
                </header>

                <!-- Shown only when the feed is actually down. An empty list
                     is otherwise indistinguishable from a working one with
                     nothing in it, which is how a backend outage reads as "no
                     new notifications" for as long as the reader leaves the tab
                     open. The retry is here rather than left to the automatic
                     one because a person who has just fixed the backend should
                     not have to wait out a 30s backoff to find out. -->
                <div v-if="liveUpdatesDown" class="notif__offline">
                  <q-icon name="o_cloud_off" size="15px" class="notif__offline-icon" />
                  <span class="notif__offline-text">{{ liveUpdatesLabel }}</span>
                  <q-btn
                    flat
                    dense
                    no-caps
                    size="11px"
                    label="Retry"
                    class="notif__link notif__offline-retry"
                    @click="retryLiveUpdates"
                  />
                </div>

                <!-- Scope and bulk action share one thin row, so the title row
                     stays a title row. The scope control borrows the header's
                     segmented switcher so the two read as the same kind of
                     choice in the same bar. -->
                <div class="notif__tools">
                  <div class="notif__filters" role="tablist" aria-label="Filter notifications">
                    <button
                      v-for="tab in NOTIF_FILTERS"
                      :key="tab.value"
                      type="button"
                      role="tab"
                      class="notif__filter"
                      :class="{ 'notif__filter--active': notifFilter === tab.value }"
                      :aria-selected="notifFilter === tab.value"
                      @click="notifFilter = tab.value"
                    >
                      {{ tab.label }}
                      <span
                        v-if="tab.value === 'unread' && unreadCount > 0"
                        class="notif__filter-n"
                      >
                        {{ unreadCount }}
                      </span>
                    </button>
                  </div>

                  <q-btn
                    v-if="unreadCount > 0"
                    flat
                    dense
                    no-caps
                    size="12px"
                    label="Mark all read"
                    class="notif__link"
                    :loading="isMarkingAsRead"
                    @click="handleMarkAllRead"
                  />
                </div>

                <q-scroll-area
                  class="notif__scroll"
                  :class="{ 'notif__scroll--empty': !visibleNotifications.length }"
                  @scroll="onNotifScroll"
                >
                  <ul v-if="visibleNotifications.length" class="notif__list">
                    <li
                      v-for="notif in visibleNotifications"
                      :key="notif.id"
                      class="notif__item"
                      :class="{ 'notif__item--unread': !notif.read }"
                      @click="handleMarkAsRead(notif)"
                    >
                      <span class="notif__icon" :style="{ color: notifTint(notif) }">
                        <q-icon :name="notif.icon" size="16px" />
                      </span>

                      <div class="notif__body">
                        <div class="notif__line">
                          <p class="notif__item-title">{{ notif.title }}</p>
                          <span v-if="notif.priority === 'high'" class="notif__flag">Urgent</span>
                          <span class="notif__time">{{ formatTimeAgo(notif.timestamp) }}</span>
                        </div>
                        <p class="notif__item-text">{{ notif.message }}</p>
                      </div>

                      <span v-if="!notif.read" class="notif__dot" aria-label="Unread" />
                    </li>
                  </ul>

                  <div v-else class="dash-empty notif__empty">
                    <span class="dash-featured-icon">
                      <q-icon name="o_notifications" size="20px" />
                    </span>
                    <p class="dash-empty__title">{{ emptyTitle }}</p>
                    <p class="dash-empty__sub">{{ emptySub }}</p>
                  </div>
                </q-scroll-area>
              </div>
            </q-menu>
          </q-btn>

          <span class="app-header__rule" />

          <!-- The account control is a real button rather than a label with a
               tooltip: the identity it shows is also where you leave, so the
               chevron promises a menu and the menu delivers one. -->
          <button
            type="button"
            class="account"
            :class="{ 'account--open': accountMenu }"
            aria-label="Account"
          >
            <q-avatar v-if="currentUserPicture" size="28px" class="account__avatar">
              <img :src="currentUserPicture" alt="" @error="handleImageError" />
            </q-avatar>
            <q-avatar
              v-else
              size="28px"
              class="account__avatar"
              :style="{ background: avatarColor }"
            >
              <span class="account__initials">{{ avatarInitials }}</span>
            </q-avatar>
            <span class="account__name">{{ displayName }}</span>
            <q-icon name="expand_more" size="16px" class="account__chevron" />

            <q-menu
              v-model="accountMenu"
              anchor="bottom right"
              self="top right"
              :offset="[0, 10]"
              class="account-menu"
              transition-show="jump-down"
              transition-hide="jump-up"
            >
              <div class="acct">
                <div class="acct__head">
                  <q-avatar v-if="currentUserPicture" size="36px" class="acct__avatar">
                    <img :src="currentUserPicture" alt="" @error="handleImageError" />
                  </q-avatar>
                  <q-avatar
                    v-else
                    size="36px"
                    class="acct__avatar"
                    :style="{ background: avatarColor }"
                  >
                    <span class="account__initials">{{ avatarInitials }}</span>
                  </q-avatar>
                  <div class="acct__id">
                    <p class="acct__name">{{ displayName }}</p>
                    <p v-if="accountEmail" class="acct__email">{{ accountEmail }}</p>
                    <p v-if="activeCompanyName" class="acct__scope">
                      <q-icon name="business" size="12px" />
                      {{ activeCompanyName }}
                    </p>
                  </div>
                </div>

                <div class="acct__foot">
                  <button type="button" class="acct__item" @click="logout">
                    <q-icon name="o_logout" size="17px" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            </q-menu>
          </button>
        </div>
      </div>
    </q-header>

    <!-- ═══ Navigation rail ══════════════════════════════════════════════════ -->
    <q-drawer
      v-model="leftDrawerOpen"
      show-if-above
      side="left"
      class="app-nav floating-drawer"
      :width="RAIL_WIDTH"
      :mini="isCollapsed"
      :mini-width="RAIL_MINI_WIDTH"
      :breakpoint="1023.98"
    >
      <div class="app-nav__brand" :class="{ 'app-nav__brand--mini': isCollapsed }">
        <!-- The mark is a white glyph, so on the navy it needs a surface of its
             own to sit on or it reads as a loose sticker. The tile gives it
             one and is the single place the brand blue appears at full
             strength in the rail. -->
        <div class="app-nav__mark">
          <img :src="logo" alt="Wagey" />
        </div>
        <span v-if="!isCollapsed" class="app-nav__lockup">
          <span class="app-nav__wordmark">Wagey</span>
          <span class="app-nav__tagline">Admin console</span>
        </span>
      </div>

      <nav
        ref="navBodyRef"
        class="app-nav__body"
        :class="{ 'app-nav__body--mini': isCollapsed }"
        aria-label="Main"
      >
        <div v-for="group in navGroups" :key="group.label" class="nav-group">
          <!-- Collapsed, the group labels go and the groups are separated by
               space alone — dividers would cut the rail into boxes. -->
          <p v-if="!isCollapsed" class="nav-group__label">{{ group.label }}</p>

          <ul class="nav-list">
            <li v-for="link in group.items" :key="link.label">
              <router-link
                :to="link.to"
                class="nav-item"
                :class="{ 'nav-item--active': isActive(link), 'nav-item--mini': isCollapsed }"
                :aria-current="isActive(link) ? 'page' : undefined"
              >
                <q-icon :name="navIcon(link)" size="19px" class="nav-item__icon" />
                <span v-if="!isCollapsed" class="nav-item__label">{{ link.label }}</span>
                <q-tooltip
                  v-if="isCollapsed"
                  anchor="center right"
                  self="center left"
                  :offset="[12, 0]"
                  class="nav-tooltip"
                >
                  {{ link.label }}
                </q-tooltip>
              </router-link>
            </li>
          </ul>
        </div>
      </nav>
    </q-drawer>

    <!-- Tablet and below only: on desktop the rail is always full width, so the
         control is absent rather than present-but-disabled — a disabled
         affordance still asks to be understood.

         It is a sibling of the drawer, not a child of it: the rail's content
         area scrolls vertically, and a box that scrolls on one axis cannot let
         a child overflow the other, so nothing inside the drawer can straddle
         its edge. Hence fixed positioning, with the one number it needs — the
         floating card's right edge — handed to it from `railEdge`. -->
    <q-btn
      v-if="canCollapse && leftDrawerOpen && $q.screen.gt.sm"
      unelevated
      dense
      round
      size="11px"
      class="app-nav__collapse"
      :style="{ left: railEdge + 'px' }"
      :icon="isCollapsed ? 'chevron_right' : 'chevron_left'"
      :aria-label="isCollapsed ? 'Expand navigation' : 'Collapse navigation'"
      @click="toggleMini"
    >
      <q-tooltip anchor="center right" self="center left" :offset="[10, 0]" class="nav-tooltip">
        {{ isCollapsed ? 'Expand' : 'Collapse' }}
      </q-tooltip>
    </q-btn>

    <!-- ═══ Needs-attention drawer ═══════════════════════════════════════════
         A sibling of the rail, not a page child, because the inbox is global:
         the same unresolved attendance, schedule, request, payroll and card
         issues follow the reader across routes. `overlay` keeps it from
         resizing the working surface, and the tab below is its handle when it
         is closed. -->
    <q-drawer
      v-model="issuesDrawerOpen"
      side="right"
      overlay
      :width="issuesDrawerWidth"
      class="issues-drawer"
      aria-label="Needs attention"
    >
      <IssueDrawer
        ref="issueDrawerRef"
        :sections="issueSections"
        :source-errors="issueSourceErrors"
        :loading="issueLoading"
        :has-details="issueHasDetails"
        :last-updated="issueLastUpdated"
        @refresh="forceRefreshIssues"
        @close="issuesDrawerOpen = false"
        @navigate="navigateIssue"
      />

      <!-- The rail's collapse disc, mirrored: a 26px button straddling the
           drawer's inner edge at the panel's own vertical centre. Mounted only
           while the panel is open (`v-if`, not `v-show`, so a closed drawer
           leaves nothing to tab into), and a child of the drawer rather than a
           fixed sibling of it — unlike the rail, this content never scrolls,
           only `.issues__body` does, so nothing clips a child that straddles
           the edge and the disc tracks the panel even while it fits content. -->
      <q-btn
        v-if="issuesDrawerOpen"
        unelevated
        dense
        round
        size="11px"
        class="issues-collapse"
        icon="chevron_right"
        aria-label="Close needs attention"
        @click="issuesDrawerOpen = false"
      >
        <q-tooltip anchor="center left" self="center right" :offset="[10, 0]" class="nav-tooltip">
          Close
        </q-tooltip>
      </q-btn>
    </q-drawer>

    <!-- On desktop the handle is always in the same place, with the count that
         made the reader look. On tablet and below the header button is the
         handle — a vertical tab would cover the content it is reporting on. -->
    <button
      v-if="$q.screen.gt.sm && !issuesDrawerOpen"
      type="button"
      class="issues-tab"
      :class="{ 'issues-tab--alert': issueHasFailures }"
      :aria-label="issueAriaLabel"
      @click="openIssuesDrawer"
    >
      <span class="issues-tab__icon-wrap">
        <q-icon
          :name="issueAllClear ? 'o_check_circle' : 'o_report_problem'"
          size="17px"
        />
        <span v-if="issueBadgeCount > 0" class="issues-tab__badge">
          {{ issueBadgeCount > 99 ? '99+' : issueBadgeCount }}
        </span>
        <span
          v-else-if="issueHasFailures"
          class="issues-tab__badge issues-tab__badge--alert"
          aria-hidden="true"
        >
          !
        </span>
      </span>
      <span class="issues-tab__label">{{ issueAllClear ? 'Clear' : 'Issues' }}</span>
    </button>

    <q-page-container>
      <!-- Re-key the page, not the shell, when the workspace changes. The
           sidebar and header stay mounted so the workspace indicator can
           animate, while the active page remounts and reloads its
           company-scoped data exactly as the old full-page reload did.
           The transition only animates opacity/transform (compositor-only)
           and `out-in` keeps a single page in the DOM at a time. -->
      <div ref="contentCardRef" class="shell-content-card">
        <router-view v-slot="{ Component }">
          <transition name="page" mode="out-in" appear @after-leave="resetContentScroll">
            <component :is="Component" :key="workspaceKey" />
          </transition>
        </router-view>
      </div>
    </q-page-container>
  </q-layout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useQuasar } from 'quasar'

// ─── Composables ──────────────────────────────────────────────────────────────
import { useOrganization } from '@/composables/page/useOrganization'
import { useNotifications } from '@/composables/useNotifications'
import { useAdminIssues } from '@/composables/page/useAdminIssues'
import { CONNECTION_STATES } from '@/composables/useWebSocket'
import { useCompanyStore } from '@/stores/company'
import { useAuthStore } from '@/boot/auth'
import { api } from 'src/boot/axios'

// The mark trimmed to the glyph. The untrimmed icon it replaced carried ~69%
// transparent padding, so a 34px box of it drew an 11px logo; that file has
// since been deleted.
import wageyLogo from 'src/assets/wagey_mark.png'
import IssueDrawer from '@/components/layout/IssueDrawer.vue'
import PageSearch from '@/components/layout/PageSearch.vue'
import { useToast } from '@/composables/useToast'
import { useTheme } from '@/composables/useTheme'
import { useActiveIndicator } from '@/composables/useActiveIndicator'
import { useIsTablet } from '@/composables/useBreakpoint'

const $q = useQuasar()
const toast = useToast()
const router = useRouter()
const route = useRoute()
const companyStore = useCompanyStore()
const authStore = useAuthStore()
// One line, because the state itself lives in the module: `boot/theme.js` has
// already applied the saved choice before this component exists, so all the
// header needs is the current answer and the way to flip it.
const { isDark, setTheme, isThemeTransitioning } = useTheme()
// The glyph changes with the theme, but waits for a view transition to finish
// before swapping so the revealed snapshot is not half-way through the icon's
// fade/rotate. In the instant fallback it follows `isDark` immediately.
const displayIsDark = ref(isDark.value)
watch([isDark, isThemeTransitioning], ([dark, transitioning]) => {
  if (!transitioning) displayIsDark.value = dark
})

// ─── Static assets ────────────────────────────────────────────────────────────
const logo = wageyLogo

// ─── Nav links (grouped) ───────────────────────────────────────────────────────
const navGroups = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', icon: 'dashboard', to: '/app' }],
  },
  {
    label: 'Workforce',
    items: [
      { label: 'Employees', icon: 'groups', to: '/app/employees' },
      { label: 'Attendance', icon: 'event_available', to: '/app/attendance' },
      { label: 'Schedule', icon: 'calendar_month', to: '/app/schedule' },
      // Sits after Schedule deliberately: manning reads the day's assignments
      // and punches back, so it follows the two pages that create them.
      { label: 'Manning', icon: 'store', to: '/app/manning' },
      // The NFC cards people tap to be counted present, so it belongs with the
      // roster rather than under Administration: assigning one is a workforce
      // task, done by whoever hands the card over. The tap log is the second
      // tab of this page.
      { label: 'Access Cards', icon: 'contactless', to: '/app/access-cards' },
      // What the app itself runs on — the phones and browsers employees sign in
      // to. Sits with the roster and the hardware above it: deactivating one is
      // a workforce task about a specific person's device.
      { label: 'Devices', icon: 'devices', to: '/app/devices' },
    ],
  },
  {
    label: 'Payroll',
    items: [
      { label: 'Disbursement', icon: 'paid', to: '/app/payroll' },
      // The page is titled Contributions while the rail and the address say
      // Deductions, so search answers to either name.
      {
        label: 'Deductions',
        icon: 'money_off',
        to: '/app/deductions',
        aliases: ['Contributions'],
      },
    ],
  },
  {
    label: 'Communication',
    items: [
      { label: 'Requests', icon: 'mark_email_unread', to: '/app/requests' },
      { label: 'Invite', icon: 'email', to: '/app/employees/invite' },
      { label: 'Announcement', icon: 'announcement', to: '/app/announcements' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Admin Settings', icon: 'settings', to: '/app/admin-settings' },
      // Reads the trail the settings above and the roster pages write, so it
      // sits after them rather than leading the group.
      { label: 'Audit Trail', icon: 'history', to: '/app/audit' },
    ],
  },
]

// Flattened for the header page search: the sidebar's own destinations, in
// sidebar order, with the group name carried for grouping and matching.
const searchablePages = navGroups.flatMap((group) =>
  group.items.map((item) => ({ ...item, group: group.label })),
)

// ─── Nav item state ───────────────────────────────────────────────────────────
function isActive(link) {
  return route.path === link.to
}

/**
 * Outlined glyph for an inactive item, filled for the active one.
 *
 * The `o_` prefix resolves to the material-icons-outlined webfont, registered in
 * quasar.config.js `extras`. This is what lets the rail mark selection by the
 * weight of the icon itself instead of by a highlight block behind it — which
 * matters most when the rail is collapsed and the glyph is all there is.
 */
function navIcon(link) {
  return isActive(link) ? link.icon : `o_${link.icon}`
}

// ─── UI state ─────────────────────────────────────────────────────────────────
// Below 1024px the drawer is an overlay, so it starts closed there; desktop
// (and the 1024px tablet edge, which still keeps the rail in layout) opens it.
const leftDrawerOpen = ref($q.screen.gt.sm)
const contentCardRef = ref(null)
const miniPref = ref(false)
const notifModal = ref(false)
const accountMenu = ref(false)
const issuesDrawerOpen = ref(false)
// The drawer panel itself, for the click-outside dismiss — see
// onIssuesOutsidePointer below.
const issueDrawerRef = ref(null)

// Notification scope. Unread-only is the view people actually want when the
// badge is what brought them here, so it is one click away rather than a mental
// filter applied to a list of six.
const NOTIF_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
]
const notifFilter = ref('all')

const tabsWrapperRef = ref(null)
const workspaceStripWidth = ref(null)
const workspaceStripStyle = computed(() =>
  workspaceStripWidth.value == null ? undefined : { width: `${workspaceStripWidth.value}px` },
)
const navBodyRef = ref(null)
// The element the scroll listener was actually attached to, kept so it can be
// detached on unmount — see the comment in onMounted.
let scrollHintTarget = null
const showOverflowHint = ref(false)

// ─── Company state ────────────────────────────────────────────────────────────
// Seeded from the persisted store so the page's workspace key is already
// settled on the first render; the company list then only confirms or corrects
// it, rather than remounting the page on a normal boot.
const selectedCompany = ref(
  companyStore.company?.id != null ? String(companyStore.company.id) : null,
)
const companyOptions = ref([])
const loadingCompanies = ref(false)

// ─── User state ───────────────────────────────────────────────────────────────
const currentUsername = ref('')
const currentUserPicture = ref('')

// ─── Notifications (WebSocket-powered) ───────────────────────────────────────
const {
  sortedNotifications,
  unreadCount,
  isMarkingAsRead,
  isConnected,
  connectionState,
  markAsRead,
  markAllAsRead,
  reconnect,
  clearNotifications,
  cleanup: cleanupNotifications,
  formatTimeAgo,
} = useNotifications()

// ─── Needs attention (global admin inbox) ─────────────────────────────────────
// The drawer lives here rather than on one page because the reader's job is to
// find the next thing to settle, not to remember which route holds it. The
// summary count feeds the header badge before the drawer has ever been opened;
// the full read runs when it does.
const {
  sections: issueSections,
  sourceErrors: issueSourceErrors,
  loading: issueLoading,
  hasDetails: issueHasDetails,
  lastUpdated: issueLastUpdated,
  badgeCount: issueBadgeCount,
  hasFailures: issueHasFailures,
  allClear: issueAllClear,
  refresh: refreshIssues,
  forceRefresh: forceRefreshIssues,
} = useAdminIssues()

// The socket retries on its own indefinitely now, so "not connected" is not by
// itself worth telling anyone about — the first connect of a page load passes
// through it. What the reader needs told is that a connection was up or
// attempted and is not working: the error / retrying / gave-up trio.
const LIVE_UPDATES_DOWN_STATES = [
  CONNECTION_STATES.ERROR,
  CONNECTION_STATES.RECONNECTING,
  CONNECTION_STATES.GAVE_UP,
]

const liveUpdatesDown = computed(
  () => !isConnected.value && LIVE_UPDATES_DOWN_STATES.includes(connectionState.value),
)

const liveUpdatesLabel = computed(() =>
  connectionState.value === CONNECTION_STATES.GAVE_UP
    ? 'Live updates stopped — retry to reconnect'
    : 'Live updates disconnected — reconnecting…',
)

function retryLiveUpdates() {
  reconnect()
}

// ─── Computed ─────────────────────────────────────────────────────────────────
const avatarInitials = computed(() => {
  const name = currentUsername.value
  if (!name) return '?'
  if (name.includes('@')) return name.slice(0, 2).toUpperCase()
  const parts = name.trim().split(' ').filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
})

const visibleNotifications = computed(() =>
  notifFilter.value === 'unread'
    ? sortedNotifications.value.filter((n) => !n.read)
    : sortedNotifications.value,
)

// The panel is sized to six whole rows (see `.notif__scroll`); nothing else is
// sliced by a half-row. The fade below is the "there is a seventh" cue, and it
// retires once the reader reaches the end of the list.
const NOTIF_VISIBLE_ROWS = 6
const notifAtBottom = ref(false)
const notifHasMore = computed(
  () => visibleNotifications.value.length > NOTIF_VISIBLE_ROWS,
)

function onNotifScroll({ verticalPosition, verticalSize, verticalContainerSize }) {
  notifAtBottom.value = verticalPosition >= verticalSize - verticalContainerSize - 1
}

// A reopened panel or a different scope must not inherit the previous one's
// "I am at the end" — the flag belongs to a reading session, not to the panel.
// A list short enough to fit emits no scroll at all, so nothing re-seeds it.
watch([notifModal, notifFilter], () => {
  notifAtBottom.value = false
})

// The empty state answers the question the current scope raises: an empty
// unread list is good news, an empty inbox is a different sentence, and neither
// is true if the socket is down.
const emptyTitle = computed(() => {
  if (connectionState.value === CONNECTION_STATES.GAVE_UP) return 'Live updates stopped'
  if (!isConnected.value) return 'Reconnecting…'
  return notifFilter.value === 'unread' ? 'Nothing unread' : "You're all caught up"
})

const emptySub = computed(() => {
  // Phrased as waiting only while something is actually waiting: a socket that
  // has given up has no timer pending, so the old line was a promise nothing
  // was keeping.
  if (connectionState.value === CONNECTION_STATES.GAVE_UP) {
    return 'Nothing is being retried. Use Retry above once the connection is back.'
  }
  if (!isConnected.value) return 'Waiting for the connection to come back.'
  return notifFilter.value === 'unread'
    ? 'Everything here has been read.'
    : 'New notifications will appear here as they arrive.'
})

// The header shows the shortest thing that still identifies the account, and
// the menu carries the full address underneath it. When the stored identity is
// an email that means the local part on the bar and the address in the menu;
// when it is already a plain username there is no second line to show.
const displayName = computed(() => {
  const name = currentUsername.value
  if (!name) return 'Account'
  return name.includes('@') ? name.split('@')[0] : name
})

const accountEmail = computed(() =>
  currentUsername.value.includes('@') ? currentUsername.value : '',
)

// Named in the account menu so the workspace the app is currently reading and
// writing is legible even when the switcher has scrolled the active segment
// out of view.
const activeCompanyName = computed(
  () => companyOptions.value.find((c) => c.siteId === selectedCompany.value)?.siteName || '',
)

// A stable key for the routed page. When the workspace changes, Vue remounts
// the page and its onMounted fetch runs against the new company, while the
// shell (and the workspace indicator) stays mounted.
const workspaceKey = computed(() => selectedCompany.value || 'workspace')

// Avatars draw from the design system's categorical ramp rather than a private
// list of pastels, so identity colour is consistent with the rest of the app.
const AVATAR_COLORS = [
  'var(--dash-cat-1)',
  'var(--dash-cat-2)',
  'var(--dash-cat-3)',
  'var(--dash-cat-4)',
  'var(--dash-cat-5)',
  'var(--dash-cat-6)',
]

const avatarColor = computed(() => {
  const name = currentUsername.value || '?'
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
})

// Notification avatars: the composable supplies a Quasar colour name, which is
// no longer part of this design system. Map the few it emits onto status tints
// and fall back to neutral for anything unrecognised.
const NOTIF_TINTS = {
  red: 'var(--dash-critical-mark)',
  negative: 'var(--dash-critical-mark)',
  orange: 'var(--dash-warn-mark)',
  amber: 'var(--dash-warn-mark)',
  warning: 'var(--dash-warn-mark)',
  green: 'var(--dash-good-mark)',
  positive: 'var(--dash-good-mark)',
  blue: 'var(--dash-info-mark)',
  primary: 'var(--dash-info-mark)',
  info: 'var(--dash-info-mark)',
  purple: 'var(--dash-cat-4)',
}

function notifTint(notif) {
  const key = String(notif.iconColor || '').split('-')[0]
  return NOTIF_TINTS[key] ?? 'var(--dash-neutral-mark)'
}

// Wide enough for a title, a two-line reason and a chip without wrapping the
// chip onto its own line; on a phone it takes almost the whole screen, because
// a two-column drawer there would leave neither column readable.
const issuesDrawerWidth = computed(() => {
  const w = $q.screen.width
  if (w < 600) return Math.max(300, Math.round(w * 0.94))
  return 404
})

// The count is the number of known issues; a failed source is not a number, so
// it is named in the label instead of being left to the drawer. A screen-reader
// user otherwise hears "3 open" and has no way to know one check never ran.
const issueAriaLabel = computed(() => {
  if (issueHasFailures.value) {
    return issueBadgeCount.value > 0
      ? `Needs attention — ${issueBadgeCount.value} open, a check failed`
      : 'Needs attention — a check failed'
  }
  return issueBadgeCount.value > 0
    ? `Needs attention — ${issueBadgeCount.value} open`
    : 'Needs attention'
})

// ─── Collapsing the rail ──────────────────────────────────────────────────────
// Offered on tablet and below only (the shared inclusive tablet edge: 1024px
// still counts as tablet, matching the breakpoints above). On desktop there is
// room for the full rail, so trading legible labels for horizontal space nobody
// needs back is a bad deal — and the collapse control is hidden there rather
// than merely disabled.
const canCollapse = useIsTablet()

// ─── Rail geometry ───────────────────────────────────────────────────────────
// Single source for the aside width, the collapsed width and the 16px inset
// the floating card sits inside: the `q-drawer` `:width` / `:mini-width`
// props, the collapse handle's `railEdge` below and the derived card span.
// Quasar writes the same drawer width into the header and page container
// offsets, so these constants stretch both in step with the rail.
const RAIL_WIDTH = 224
const RAIL_MINI_WIDTH = 96
const RAIL_INSET = 16

// The collapse handle straddles the floating card's right edge, not the drawer
// root's: the card is inset 16px by its margin, so 96px mini = 16 + 64 card +
// 16 gap and 224px full = 16 + 192 card + 16 gap.
const railEdge = computed(
  () => (isCollapsed.value ? RAIL_MINI_WIDTH : RAIL_WIDTH) - RAIL_INSET,
)

// The content card is the only scrollport in the shell. Reset it once the
// leaving page has unmounted (after-leave, not a route watcher: resetting while
// the old page is still listening would overwrite its remembered scroll).
function resetContentScroll() {
  if (contentCardRef.value) contentCardRef.value.scrollTop = 0
}

// `miniPref` is what the user asked for; `isCollapsed` is whether it currently
// applies. Keeping the two separate means a tablet user who collapses the rail
// and then rotates to a wider viewport gets the full rail back automatically —
// and still finds it collapsed when they rotate back, rather than having the
// preference silently reset under them.
const isCollapsed = computed(() => miniPref.value && canCollapse.value)

function toggleMini() {
  if (!canCollapse.value) return
  miniPref.value = !miniPref.value
}

// ─── Active indicators ───────────────────────────────────────────────────────
const {
  style: workspaceIndicatorStyle,
  ready: workspaceIndicatorReady,
  refresh: refreshWorkspaceIndicator,
} = useActiveIndicator(tabsWrapperRef, {
  selector: '.workspace--active',
  watchSources: [() => selectedCompany.value, () => companyOptions.value.length],
})

// ─── Notification handlers ────────────────────────────────────────────────────
async function handleMarkAsRead(notif) {
  if (notif.read) return
  try {
    await markAsRead(notif.id)
  } catch {
    toast.error('Could not mark notification as read')
  }
}

async function handleMarkAllRead() {
  try {
    await markAllAsRead()
    toast.success('All notifications marked as read')
  } catch {
    toast.error('Could not mark all as read')
  }
}

// ─── Companies ────────────────────────────────────────────────────────────────
const { fetchCurrentUserCompanies } = useOrganization()

async function fetchCompanies() {
  loadingCompanies.value = true
  try {
    const companiesData = await fetchCurrentUserCompanies()
    if (!Array.isArray(companiesData) || companiesData.length === 0) {
      toast.warning('No companies found for your account')
      return
    }
    companyOptions.value = companiesData.map((company) => ({
      siteId: String(company.company?.id ?? company.company ?? company.id),
      siteName: company.company?.name || company.company_name || `Company ${company.id}`,
      logo: company.company?.logo || company.company_logo || null,
      country: company.company?.country || company.country || '',
      country_name: company.company?.country_name || company.country_name || '',
    }))
    companyStore.setCompanies(companiesData)
  } catch (err) {
    const data = err.response?.data
    console.error('[fetchCompanies] backend error:', data)
    let msg = 'Failed to load companies'
    if (data && typeof data === 'object') {
      const first = Object.values(data)[0]
      msg = Array.isArray(first) ? first[0] : data.detail || data.message || msg
    } else if (typeof data === 'string' && !data.startsWith('<')) {
      msg = data
    }
    toast.error(msg)
  } finally {
    loadingCompanies.value = false
  }
}

function setSelectedCompany(siteId) {
  const match = companyOptions.value.find((opt) => String(opt.siteId) === String(siteId))
  selectedCompany.value = String(siteId)
  if (match) {
    companyStore.setCompany({
      id: match.siteId,
      name: match.siteName,
      logo: match.logo,
      country: match.country,
      country_name: match.country_name,
    })
  } else {
    companyStore.setCompany({
      id: String(siteId),
      name: '',
      logo: null,
      country: '',
      country_name: '',
    })
  }
}

function loadSavedCompany() {
  companyStore.hydrate()
  const savedCompany = companyStore.company
  if (savedCompany) {
    const match = companyOptions.value.find((opt) => String(opt.siteId) === String(savedCompany.id))
    if (match) {
      selectedCompany.value = String(match.siteId)
      return
    }
  }
  if (companyOptions.value.length > 0) setSelectedCompany(companyOptions.value[0].siteId)
}

function onCompanyChange(siteId) {
  const next = String(siteId)
  if (next === selectedCompany.value) return
  setSelectedCompany(siteId)
  // The page is re-keyed by workspaceKey, so it remounts and fetches against
  // the new company without reloading the shell. The notification socket is
  // company-scoped, so drop the old workspace's feed and reconnect.
  clearNotifications()
  reconnect()
  nextTick(() => {
    scrollToActiveTab()
    refreshWorkspaceIndicator()
  })
}

/**
 * A company switch in *another tab*. `setCompany` writes localStorage, and the
 * `storage` event fires only in the tabs that did not make the change, so this
 * is the one path the store cannot see by itself.
 *
 * Lives here, once, rather than per page: hydrating the store is enough, because
 * every page reads the active company through `useCompany().companyId`, which is
 * a computed over it. RequestPage used to carry its own copy of this listener
 * and assign to a private ref — which meant only that page reacted, and only to
 * the cross-tab case.
 */
function onExternalCompanyChange(event) {
  if (event.key !== null && event.key !== 'selectedCompany') return
  companyStore.hydrate()
  const current = companyStore.company
  if (!current) return
  const next = String(current.id)
  if (next === selectedCompany.value) return
  selectedCompany.value = next
  clearNotifications()
  reconnect()
  nextTick(() => {
    scrollToActiveTab()
    refreshWorkspaceIndicator()
  })
}

// ─── Needs-attention drawer ──────────────────────────────────────────────────
function openIssuesDrawer() {
  issuesDrawerOpen.value = true
  // Cache-aware: opening the drawer twice in a minute does not start another
  // full read. The drawer's own Refresh is the explicit bypass.
  refreshIssues()
}

function toggleIssuesDrawer() {
  if (issuesDrawerOpen.value) {
    issuesDrawerOpen.value = false
    return
  }
  openIssuesDrawer()
}

// A click anywhere outside the panel dismisses it. QDrawer only wires that up
// in its modal state (tablet/below, where it paints a backdrop — the backdrop
// lives under `belowBreakpoint` in QDrawer's own render); on desktop this
// drawer is an overlay panel with no backdrop, so an outside click was simply
// lost. The drawer is a reading surface, not a modal: the click still lands
// where it was aimed, it just also closes the inbox. Listened on `pointerdown`
// rather than `click` because the listener is attached for the whole page
// lifetime — on `click`, the very click that opens the drawer would bubble on
// to document and immediately close it again.
function onIssuesOutsidePointer(event) {
  if (!issuesDrawerOpen.value || !$q.screen.gt.sm) return
  const target = event.target
  if (!(target instanceof Element)) return
  // The drawer's root, not the panel alone: the collapse disc on the edge is
  // chrome of this drawer too, and a press on it must reach its own click
  // rather than be pre-closed here and fall through to the page behind.
  const drawerEl = issueDrawerRef.value?.$el?.closest('.issues-drawer')
  if (drawerEl?.contains(target)) return
  // The header button owns its own toggle; closing first would make it reopen.
  if (target.closest('[data-issues-toggle]')) return
  issuesDrawerOpen.value = false
}

function navigateIssue(payload) {
  const to = payload?.to
  if (!to) return
  issuesDrawerOpen.value = false
  router.push(to)
}

// A workspace switch replaces every count in the drawer, so the drawer is
// closed rather than left showing another company's inbox.
watch(selectedCompany, () => {
  issuesDrawerOpen.value = false
})

// Following a link out of the drawer, or using the rail under it, closes it.
// The drawer is a reading surface, not a modal the reader has to dismiss.
watch(
  () => route.fullPath,
  () => {
    issuesDrawerOpen.value = false
  },
)

// Bring the active workspace into view with the least possible sideways travel,
// so the surrounding segments stay in frame. The strip is capped to three
// segments and snaps to each `.workspace` start, so `scrollIntoView({ inline:
// 'start' })` always snapped the active tab to the left edge — switching to a
// late company left the first tabs clipped or entirely off-screen. Scroll only
// when the active tab is not fully visible, and land on a segment start (the
// last one that still shows the whole active tab) so the mandatory snap agrees
// with the target instead of drifting back to the active tab's own edge.
// `scrollLeft` already folds in the `.workspaces__fade` spacer at the end.
function scrollToActiveTab() {
  const strip = tabsWrapperRef.value
  if (!strip) return
  const activeEl = strip.querySelector('.workspace--active')
  if (!activeEl) return

  const borderLeft = strip.clientLeft
  const borderRight = strip.offsetWidth - strip.clientLeft - strip.clientWidth
  const stripRect = strip.getBoundingClientRect()
  const activeRect = activeEl.getBoundingClientRect()
  // A segment is "visible" only when it clears the strip's border, so the
  // right-hand fade never covers the tab it belongs to.
  const visibleStart = stripRect.left + borderLeft
  const visibleEnd = stripRect.right - borderRight
  if (activeRect.left >= visibleStart - 1 && activeRect.right <= visibleEnd + 1) return

  // Snap points are the segments' start edges in scroll-content coordinates,
  // measured relative to the scrollport's content edge (the inner edge of the
  // 1px border), which is where `scroll-snap-align: start` parks a segment.
  // Rect-based on purpose: `offsetLeft` does not track `scrollLeft` once the
  // strip has scrolled, so targets computed from it drifted.
  const snapPoint = (tab) =>
    tab.getBoundingClientRect().left - stripRect.left + strip.scrollLeft - borderLeft
  const starts = [...strip.querySelectorAll('.workspace')].map(snapPoint)
  const maxScroll = Math.max(0, strip.scrollWidth - strip.clientWidth)
  const activeStart = snapPoint(activeEl)
  const activeEnd = activeStart + activeRect.width
  const viewport = strip.clientWidth - borderLeft - borderRight

  // Prefer the furthest-right segment start that still keeps the active tab in
  // frame with it (so the least amount of the earlier tabs scrolls away); a
  // segment wider than the strip falls back to its own start edge.
  const fitting = starts.filter(
    (start) => start <= activeStart && start + viewport >= activeEnd && start <= maxScroll,
  )
  const target = fitting.length
    ? Math.max(...fitting)
    : Math.max(0, Math.min(activeStart, maxScroll))

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  strip.scrollTo({ left: target, behavior: reduceMotion ? 'auto' : 'smooth' })
}

function updateWorkspaceStripWidth() {
  const el = tabsWrapperRef.value
  if (!el || companyOptions.value.length <= 3) {
    workspaceStripWidth.value = null
    return
  }
  const tabs = el.querySelectorAll('.workspace:not(.workspace--loading)')
  if (tabs.length <= 3) {
    workspaceStripWidth.value = null
    return
  }
  const style = window.getComputedStyle(el)
  const wrapperRect = el.getBoundingClientRect()
  const thirdRect = tabs[2].getBoundingClientRect()
  const width =
    thirdRect.right -
    wrapperRect.left +
    el.scrollLeft +
    (parseFloat(style.paddingRight) || 0) +
    (parseFloat(style.borderRightWidth) || 0)
  workspaceStripWidth.value = Math.round(width)
}

function handleWorkspaceResize() {
  updateWorkspaceStripWidth()
  updateOverflowHint()
}

function updateOverflowHint() {
  const el = tabsWrapperRef.value
  if (!el) return
  const hasOverflow = el.scrollWidth > el.clientWidth
  const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
  showOverflowHint.value = hasOverflow && !atEnd
}

function handleImageError() {
  currentUserPicture.value = ''
  // Keep localStorage cache intact so a page refresh may recover a temporary failure
}

// ─── Current user ─────────────────────────────────────────────────────────────
async function loadCurrentUser() {
  const cached = localStorage.getItem('cached_username')
  if (cached) currentUsername.value = cached

  try {
    // From the store, not localStorage: the store is the one thing `clearToken()`
    // empties, so reading around it is how a logged-out shell ends up still
    // showing the previous user's email.
    const token = authStore.token
    if (!token) return
    const payload = JSON.parse(atob(token.split('.')[1]))
    if (payload?.email) {
      currentUsername.value = payload.email
      localStorage.setItem('cached_username', payload.email)
    }
  } catch {
    // keep cached value
  }

  // Primary: fetch avatar from profile endpoint
  try {
    const response = await api.get('/user/check-type/')
    const pictureUrl =
      response.data?.picture_url ||
      response.data?.profile?.picture_url ||
      response.data?.profile?.profile_picture ||
      response.data?.profile?.user?.picture_url ||
      response.data?.user?.picture_url ||
      response.data?.employee?.picture_url ||
      ''
    if (pictureUrl) {
      currentUserPicture.value = pictureUrl
      localStorage.setItem('cached_user_picture', pictureUrl)
      return
    }
  } catch {
    // silent — proceed to fallback
  }

  // Fallback: use cached picture if API fails or returns nothing
  const cachedPicture = localStorage.getItem('cached_user_picture')
  if (cachedPicture) currentUserPicture.value = cachedPicture
}

// ─── Logout ───────────────────────────────────────────────────────────────────
function logout() {
  cleanupNotifications()
  companyStore.clear()
  // Through the store, not around it. This used to delete
  // `localStorage.access_token` by hand and leave the Pinia store still holding
  // the token in memory — which only worked because of the reload two lines
  // down. With `meta.requiresAuth` now live on /app, a logout that leaves
  // `isAuthenticated` true is a logout the route guard does not believe in.
  // `clearToken()` also drops the stored `user` object, which nothing else did.
  authStore.clearToken()
  localStorage.removeItem('username')
  localStorage.removeItem('cached_username')
  localStorage.removeItem('cached_user_picture')
  router.push({ name: 'login' }).then(() => window.location.reload())
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────
onMounted(async () => {
  const token = authStore.token
  if (!token) {
    console.warn('[MainLayout] No access token in the auth store; skipping fetchCompanies')
    loadingCompanies.value = false
  } else {
    await fetchCompanies()
  }
  await nextTick()
  updateWorkspaceStripWidth()
  updateOverflowHint()
  loadSavedCompany()
  await nextTick()
  scrollToActiveTab()
  reconnect() // Re-connect WS now that companyId is resolved
  await loadCurrentUser()

  window.addEventListener('resize', handleWorkspaceResize)
  window.addEventListener('storage', onExternalCompanyChange)
  // Held in a plain variable, not re-read from the template ref on the way out:
  // Vue nulls template refs while unmounting the subtree, which happens *before*
  // onUnmounted runs, so `if (tabsWrapperRef.value)` there is always false and
  // the listener was never actually removed.
  scrollHintTarget = tabsWrapperRef.value
  if (scrollHintTarget) {
    scrollHintTarget.addEventListener('scroll', updateOverflowHint)
  }
  document.addEventListener('pointerdown', onIssuesOutsidePointer, true)
})

onUnmounted(() => {
  cleanupNotifications()
  window.removeEventListener('resize', handleWorkspaceResize)
  window.removeEventListener('storage', onExternalCompanyChange)
  document.removeEventListener('pointerdown', onIssuesOutsidePointer, true)
  if (scrollHintTarget) {
    scrollHintTarget.removeEventListener('scroll', updateOverflowHint)
    scrollHintTarget = null
  }
})
</script>

<style scoped>
/* Hide scrollbars throughout the shell — the drawer and the workspace strip
   both scroll, and visible bars break the flush edges. */
:deep(*) {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
:deep(*::-webkit-scrollbar) {
  display: none;
}

/* ═══ Floating shell ═══════════════════════════════════════════════════════
   The canvas paints behind the drawer, header and page, so the radial glow at
   the top right shows through the 16px gaps rather than being covered by an
   opaque page. .page-shell is transparent for the same reason. */
.shell-layout {
  background: var(--dash-canvas) var(--shell-canvas-glow) no-repeat;
  background-attachment: fixed;
  height: 100vh;
  height: 100dvh;
  min-height: 0 !important;
  overflow: hidden;
}

/* ── Page container and content card ──
   Quasar writes the top offset and the drawer offset onto `.q-page-container`
   as inline styles; everything except the left offset (which keeps tracking the
   drawer width) is overridden here so the content card sits 16px below the
   header bar and 16px in from the right and bottom edges. The card itself is
   the only scrollport: the rail and header never move. */
.q-page-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  box-sizing: border-box;
  padding-top: 96px !important;
  padding-right: 16px !important;
  padding-bottom: 16px !important;
}

.shell-content-card {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background: transparent;
  border: 0;
  box-shadow: none;
  /* Sticky strips inside the card pin to the card's own top edge, not the app
     header's, and page cards step down from the panel surface to the slightly
     tinted inner-card surface with a thin border and no elevation. Dialogs and
     menus are teleported to <body>, so they keep the root (untinted) tokens. */
  --header-h: 0px;
  /* Panels, tables and dashboard cards inside a page wear the same translucent
     glass as the floating header bar, so the page and its surfaces agree. */
  --dash-surface: var(--shell-bar-bg);
  --dash-line: var(--shell-card-border);
  --dash-shadow-xs: none;
  --dash-shadow-sm: none;
}

/* PageShell was sized to the old window-scrolling layout (100vh). Inside the
   card it fills the card instead, so full-height pages such as the Dashboard
   fit their internal scroll regions to the card's height. */
.shell-content-card :deep(.page-shell) {
  /* QPage writes min-height: <viewport - header> inline, which is taller than
     the card by the header offset plus gutters; override it so short pages do
     not force a scrollbar and full-height pages fit the card exactly. */
  min-height: 100% !important;
}
.shell-content-card :deep(.page-shell.full-height) {
  height: 100%;
  min-height: 0 !important;
}
.shell-content-card :deep(.page-shell-container.full-height) {
  height: 100%;
}

/* ── Header ──
   The header itself is only the transparent container: 16px top padding and a
   16px right gutter are part of its box, and its left edge is Quasar's inline
   drawer offset, so the 16px gap from the rail comes from the drawer width
   itself. The bar sits inside and carries the panel chrome, filling the entire
   content column edge to edge. */
.floating-header {
  background: transparent;
  border: 0;
  box-shadow: none;
  color: var(--dash-ink);
  padding: 16px 16px 0 0;
  z-index: 1001;
}

.floating-header__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin: 0;
  height: 64px;
  padding: 0 16px;
  border-radius: var(--shell-panel-radius);
  background: var(--shell-bar-bg);
  backdrop-filter: var(--shell-bar-blur);
  -webkit-backdrop-filter: var(--shell-bar-blur);
  border: 1px solid var(--shell-panel-border);
  box-shadow: var(--shell-bar-shadow);
}

.app-header__menu {
  color: var(--dash-ink-2);
  flex-shrink: 0;
}

/* ── Workspace switcher ──
   One inset track holding every workspace, sized to its contents and capped at
   the space the bar can spare. Selection is the only raised surface in it, so
   the eye finds the active workspace by elevation before it reads a word. */
.workspaces {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  padding: 4px;
  border: 1px solid transparent;
  border-radius: 16px;
  background: transparent;
  overflow-x: auto;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
}

/* Selection is one surface that slides between workspace segments — the tab
   pill. It sits behind the buttons (which stay the interactive, focusable
   elements) and is positioned in the strip's scroll-content coordinates so it
   travels with the row when the strip scrolls. */
.workspaces__indicator {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  width: var(--indicator-width);
  height: var(--indicator-height);
  border-radius: 12px;
  background: var(--shell-tab-active-bg);
  box-shadow: var(--shell-nav-active-ring);
  opacity: var(--indicator-opacity);
  pointer-events: none;
  transform: translate3d(var(--indicator-x), var(--indicator-y), 0);
  will-change: transform, width, height;
}
.workspaces__indicator.is-ready {
  transition:
    transform var(--dash-slow) var(--dash-ease),
    width var(--dash-slow) var(--dash-ease),
    height var(--dash-slow) var(--dash-ease),
    opacity var(--dash-fast) var(--dash-ease);
}

.workspace {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
  scroll-snap-align: start;
  max-width: 180px;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--shell-tab-ink);
  font-size: var(--wg-t-sm);
  font-weight: 500;
  font-family: inherit;
  letter-spacing: -0.005em;
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}

.workspace:hover {
  background: var(--shell-nav-hover);
  color: var(--shell-tab-active-bg);
}
body.body--dark .workspace:hover {
  color: #fff;
}
.workspace:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px transparent,
    0 0 0 4px var(--dash-accent-ring);
}

/* The chip's navy surface and lift live on `.workspaces__indicator`; the
   active button only changes ink. Keeping the font weight unchanged means the
   button keeps its width while the indicator travels between segments. */
.workspace--active,
.workspace--active:hover {
  background: transparent;
  color: var(--shell-tab-active-ink);
}

.workspace--loading {
  cursor: default;
  color: var(--dash-ink-3);
}

/* 16px, not 17: the logo is the tallest thing in a segment, so it sets the
   height of the whole control — at 16 the track lands on exactly 34px, the same
   as the bell button and the avatar cluster beside it. */
.workspace__logo {
  width: 16px;
  height: 16px;
  border-radius: var(--dash-r-xs);
  object-fit: cover;
  flex-shrink: 0;
}
.workspace__logo--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--dash-n-100);
  color: var(--dash-ink-3);
}
.workspace--active .workspace__logo--fallback {
  background: rgba(255, 255, 255, 0.16);
  color: var(--shell-tab-active-ink);
}

.workspace__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Fades against the track, not the header, since the overflow happens inside
   the track now. */
.workspaces__fade {
  position: sticky;
  right: -4px;
  z-index: 2;
  align-self: stretch;
  width: 28px;
  margin-left: -28px;
  flex-shrink: 0;
  pointer-events: none;
  background: linear-gradient(to right, transparent, var(--shell-panel-bg) 65%);
}

/* Search lives inside the right cluster, so the free space sits between the
   company strip and the utility group. The strip shrinks and scrolls to absorb
   the slack; the cluster's own gap spaces the search beside the theme switch. */
.app-header__search {
  flex-shrink: 0;
}

/* ── Right cluster ── */
.app-header__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.app-header__rule {
  width: 1px;
  height: 22px;
  background: var(--dash-line);
}

.icon-btn {
  position: relative;
  color: var(--dash-ink-3);
  width: 34px;
  height: 34px;
  border-radius: var(--dash-r-md);
  transition:
    color var(--dash-fast) var(--dash-ease),
    background var(--dash-fast) var(--dash-ease);
}
.icon-btn:hover {
  color: var(--dash-ink);
  background: var(--dash-n-50);
}

/* ── Theme switch ──────────────────────────────────────────────────────────
   Two cells over a soft pill track with one sliding thumb. The active cell's
   icon carries the accent ink; inactive sits back in muted ink. Styled once
   here via `.theme-switch__cell .q-icon` so it follows the panel tokens in
   both themes. Phones get the compact icon button instead (below 768px) so
   the theme control stays reachable without crowding the workspace strip. */
.theme-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0;
  padding: 3px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-pill);
  background: var(--dash-n-100);
  flex-shrink: 0;
}

.theme-switch__thumb {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 28px;
  height: 28px;
  border-radius: var(--dash-r-pill);
  background: var(--shell-panel-bg);
  border: 1px solid var(--dash-line);
  box-shadow: var(--dash-shadow-sm);
  pointer-events: none;
  transform: translate3d(0, 0, 0);
  transition: transform var(--dash-slow) var(--dash-ease);
}

.theme-switch__thumb--dark {
  transform: translate3d(28px, 0, 0);
}

.theme-switch__cell {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dash-r-pill);
  background: transparent;
  color: var(--dash-ink-3);
  cursor: pointer;
  transition:
    color var(--dash-fast) var(--dash-ease),
    background var(--dash-fast) var(--dash-ease);
}

.theme-switch__cell .q-icon {
  font-size: 1rem;
  transition:
    color var(--dash-fast) var(--dash-ease),
    transform var(--dash-fast) var(--dash-ease);
}

.theme-switch__cell:hover {
  color: var(--dash-ink-2);
}

.theme-switch__cell:focus-visible {
  outline: 2px solid var(--dash-accent);
  outline-offset: 1px;
}

.theme-switch__cell.is-active {
  color: var(--dash-brand-ink);
}

.theme-switch__cell.is-active .q-icon {
  color: var(--dash-brand-ink);
  transform: scale(1.05);
}

/* The sun and moon keep their own colours in both themes and states. The moon
   uses the filled glyph so the whole crescent is `#8fa7ff`. Placed after the
   active rule so these win at the same specificity. */
.theme-switch__cell .q-icon.theme-switch__icon--sun,
.theme-toggle-compact .q-icon.theme-switch__icon--sun {
  color: #f5b544;
}
.theme-switch__cell .q-icon.theme-switch__icon--moon,
.theme-toggle-compact .q-icon.theme-switch__icon--moon {
  color: #8fa7ff;
}

@media (prefers-reduced-motion: reduce) {
  .theme-switch__thumb,
  .theme-switch__cell .q-icon {
    transition: none;
  }
}

/* Hidden from 768 up, where the two-cell pill takes over. */
.theme-toggle-compact {
  display: none;
}

/* A failed check is not a count, so it tints the glyph rather than claiming a
   number in the badge. The count stays readable beside it. */
.icon-btn--alert,
.icon-btn--alert:hover {
  color: var(--dash-warn-mark);
}

/* Count badge with a surface-coloured ring, so it stays legible where it
   overlaps the bell glyph. */
.icon-btn__badge {
  position: absolute;
  top: 2px;
  right: 1px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: var(--dash-r-pill);
  background: var(--dash-critical-mark);
  border: 2px solid var(--shell-panel-bg);
  color: #fff;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  line-height: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

/* Opposite corner from `icon-btn__badge`, and a dot rather than a glyph: it
   answers "is the feed live" and nothing more, so it needs no reading. The
   surface-coloured ring keeps it legible over the bell's own strokes. */
.icon-btn__offline {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 9px;
  height: 9px;
  border-radius: var(--dash-r-pill);
  background: var(--dash-warn-mark);
  border: 2px solid var(--shell-panel-bg);
}

/* ── Account control ── */
.account {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 3px 6px 3px 3px;
  border: 0;
  border-radius: var(--dash-r-md);
  background: transparent;
  font-family: inherit;
  cursor: pointer;
  transition: background var(--dash-fast) var(--dash-ease);
}
.account:hover,
.account--open {
  background: var(--dash-n-50);
}
.account:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--shell-panel-bg),
    0 0 0 4px var(--dash-accent-ring);
}

.account__avatar {
  flex-shrink: 0;
}

.account__initials {
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.02em;
}

.account__name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink-2);
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.account:hover .account__name,
.account--open .account__name {
  color: var(--dash-ink);
}

.account__chevron {
  color: var(--dash-ink-4);
  flex-shrink: 0;
  transition:
    transform var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.account:hover .account__chevron {
  color: var(--dash-ink-3);
}
.account--open .account__chevron {
  transform: rotate(180deg);
  color: var(--dash-ink-3);
}

/* ── Account menu ── */
.acct {
  width: 248px;
  background: var(--shell-panel-bg);
}

.acct__head {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 14px;
}

.acct__avatar {
  flex-shrink: 0;
}

.acct__id {
  min-width: 0;
}

.acct__name {
  margin: 0;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acct__email {
  margin: 2px 0 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The workspace every request on the page is scoped to, restated where it can't
   be scrolled out of sight. */
.acct__scope {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 7px 0 0;
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acct__foot {
  padding: 6px;
  border-top: 1px solid var(--dash-line);
  background: var(--dash-n-25);
}

.acct__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 8px;
  border: 0;
  border-radius: var(--dash-r-sm);
  background: transparent;
  color: var(--dash-ink-2);
  font-family: inherit;
  font-size: var(--wg-t-sm);
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.acct__item:hover {
  background: var(--dash-n-100);
  color: var(--dash-ink);
}

/* ═══ Navigation rail ══════════════════════════════════════════════════════ */
/* The floating card itself (margin, radius, background, border, shadow and
   the flex column that pins the brand above the scrolling list) is painted by
   the unscoped `.q-drawer__content.floating-drawer` block at the bottom of
   this file. Quasar moves the `class` attribute onto `.q-drawer__content`,
   outside this component's scope, so a scoped `:deep` rule here would never
   match. This file only lays out what goes inside the card. */

/* The needs-attention drawer is the same surface as the rail, on the other
   edge. It shares the wash below rather than inventing a second navy, so the
   two furniture surfaces read as one shell. */
.issues-drawer :deep(.q-drawer__content) {
  position: relative;
  display: flex;
  flex-direction: column;
  /* The collapse disc straddles this edge, so unlike the rail's content this
     one must not clip its children. Nothing else can escape: `.issues` is the
     panel and `.issues__body` scrolls inside it. */
  overflow: visible;
  border-left: 1px solid var(--nav-line);
}

.issues-drawer :deep(.q-drawer__content) {
  background-image: var(--nav-wash, none);
}

.issues-drawer.q-drawer {
  box-shadow: -18px 0 40px rgba(16, 31, 45, 0.26);
}

/* ── Brand ──────────────────────────────────────────────────────────────────
   A masthead, not a line of text: the mark bare on the navy beside a two-line
   lockup that names the product and then what this particular surface is. Padding is horizontal only so `min-height` can hold the block to exactly
   the header's height and the two line up across the seam. */
.app-nav__brand {
  display: flex;
  align-items: center;
  gap: 11px;
  /* Left padding is not 16px by taste: a 28.4px-wide mark starting at 18px puts
     its centre at 32.2px, and the nav icon column's centre is at 32.5px, so the
     masthead and the rail below it share one vertical axis. */
  padding: 0 16px 0 18px;
  border-bottom: 1px solid var(--nav-line);
  flex-shrink: 0;
  min-height: var(--header-h);
}
/* Collapsed: the mark centred, with no rule beneath — the rail reads as one
   continuous surface with a column of glyphs. The collapse handle is no longer
   part of this block; it rides the rail's edge. */
.app-nav__brand--mini {
  justify-content: center;
  padding: 0 4px;
  border-bottom: none;
}

/* No tile — the mark sits bare on the navy, which is what it was drawn for.
   The asset is trimmed to the glyph, so this box IS the mark's visual size and
   there is no transparent padding to compensate for. Height is what is set;
   width follows the mark's own 1.09:1 aspect, giving 28.4px.

   26px rather than something nearer the wordmark's own size because the text
   beside it is now two lines: the mark has to span that block to read as part
   of the same lockup, not as a glyph parked next to the first line. */
.app-nav__mark {
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.app-nav__mark img {
  display: block;
  height: 100%;
  width: auto;
  /* The asset is the white glyph; darken it on the light-mode white rail. */
  filter: brightness(0);
}
body.body--dark .app-nav__mark img {
  filter: none;
}
/* Collapsed, the mark sits alone in the narrower rail; the smaller height keeps
   it from reading oversized against the glyph column below. */
.app-nav__brand--mini .app-nav__mark {
  height: 24px;
}

.app-nav__lockup {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

/* Dropped from 19px: the second line now shares the masthead's weight, so the
   word no longer has to shout to hold it alone, and 16px sits in proportion to
   the 26px mark beside it. */
.app-nav__wordmark {
  font-size: var(--wg-t-md);
  line-height: 1.15;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--nav-ink);
  white-space: nowrap;
}

/* The second line does the work the wordmark used to do alone — it says which
   surface of the product this is, and gives the lockup a base to sit on so the
   masthead reads as a block rather than as one floating word. */
.app-nav__tagline {
  font-size: var(--wg-t-2xs);
  line-height: 1.2;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: var(--nav-ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* A solid accent disc straddling the rail's edge, centred on the border line so
   half of it sits on the navy and half on the page. It appears on tablet only,
   which is where the rail is being touched rather than clicked, so it has to
   look like a button you can hit — a bare chevron tucked inside the masthead
   reads as decoration at that size.

   `left` comes from `railEdge` in the script and is nudged back by half the
   disc; `top` is half the header's height, which is where the masthead's own
   centre line falls, so the handle lines up with the wordmark beside it. Both
   axes are then corrected by the translate. It is the only saturated thing on
   the rail, which is what makes a 26px disc findable at all. */
.app-nav__collapse.q-btn {
  position: fixed;
  top: calc(var(--header-h) / 2);
  transform: translate(-50%, -50%);
  z-index: 2001;
  width: 26px;
  height: 26px;
  min-width: 26px;
  min-height: 26px;
  padding: 0;
  color: var(--nav-disc-ink);
  background: var(--nav-disc-bg);
  border: 1px solid var(--nav-disc-border);
  /* The ring is the rail's own surface, so the disc reads as punched through the
     edge rather than laid over it. */
  box-shadow: var(--nav-disc-shadow);
  /* Rides the drawer's own open/collapse animation. */
  transition:
    left 0.24s var(--dash-ease),
    filter var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}
/* The chevron is the whole content of a 26px disc, so it is sized here rather
   than left to the `size` prop, which also drives the button's own box. */
.app-nav__collapse :deep(.q-icon) {
  font-size: var(--wg-t-md);
}
/* Quasar tints round buttons on hover through this overlay; the disc is already
   a solid fill, so the tint would only muddy it. */
.app-nav__collapse :deep(.q-focus-helper) {
  display: none;
}
.app-nav__collapse.q-btn:hover {
  filter: var(--nav-disc-hover-filter);
  box-shadow: var(--nav-disc-shadow-hover);
}
.app-nav__collapse.q-btn:active {
  transform: translate(-50%, -50%) scale(0.92);
}

/* ── Needs-attention handle ──────────────────────────────────────────────────
   The rail's counterpart on the right edge: a navy tab that stays put while the
   page scrolls, with the count that made the reader look. Hidden while the
   drawer is open, and on tablet/below where the header button is the handle. */
.issues-tab {
  position: fixed;
  top: 50%;
  right: 0;
  z-index: 2001;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  min-width: 30px;
  padding: 10px 7px 12px;
  border: 1px solid var(--issues-tab-border);
  border-right: 0;
  border-radius: 10px 0 0 10px;
  background: var(--issues-tab-bg);
  color: var(--issues-tab-ink);
  font-family: inherit;
  cursor: pointer;
  box-shadow: var(--issues-tab-shadow);
  transform: translateY(-50%);
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}

.issues-tab:hover {
  background: var(--nav-hover);
  color: var(--nav-ink);
}

.issues-tab--alert,
.issues-tab--alert:hover {
  color: var(--dash-warn-mark);
}

.issues-tab:focus-visible {
  outline: 2px solid var(--nav-accent);
  outline-offset: 2px;
}

.issues-tab__icon-wrap {
  position: relative;
  display: flex;
}

.issues-tab__badge {
  position: absolute;
  top: -8px;
  right: -4px;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border: 2px solid var(--nav-bg);
  border-radius: 999px;
  background: var(--dash-critical-mark);
  color: #fff;
  font-size: 0.5625rem;
  font-weight: 600;
  line-height: 12px;
  font-variant-numeric: tabular-nums;
}

.issues-tab__badge--alert {
  background: var(--dash-warn-mark);
  color: #3b2500;
}

.issues-tab__label {
  color: inherit;
  font-size: 0.59375rem;
  font-weight: 600;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  writing-mode: vertical-rl;
  text-orientation: mixed;
}

/* ── Needs-attention collapse disc ───────────────────────────────────────────
   The rail's collapse handle, mirrored onto the drawer's inner edge: same 26px
   disc, same gradient and navy ring, so the two furniture surfaces read as one
   family. Absolutely placed against the content box — which is the panel
   itself since the height rules went in — so it centres on the panel at any
   height, a short inbox or one capped at 70vh. The disc is the mirror image of
   the rail's: it points off-screen to the right, the direction the drawer
   collapses. */
.issues-collapse.q-btn {
  position: absolute;
  top: 50%;
  left: 0;
  transform: translate(-50%, -50%);
  z-index: 2;
  width: 26px;
  height: 26px;
  min-width: 26px;
  min-height: 26px;
  padding: 0;
  color: var(--nav-disc-ink);
  background: var(--nav-disc-bg);
  border: 1px solid var(--nav-disc-border);
  /* The ring is the drawer's own surface, so the disc reads as punched through
     the edge rather than laid over it. */
  box-shadow: var(--nav-disc-shadow);
  transition:
    filter var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}
/* The chevron is the whole content of a 26px disc, so it is sized here rather
   than left to the `size` prop, which also drives the button's own box. */
.issues-collapse :deep(.q-icon) {
  font-size: var(--wg-t-md);
}
/* Quasar tints round buttons on hover through this overlay; the disc is already
   a solid fill, so the tint would only muddy it. Same as the rail's disc. */
.issues-collapse :deep(.q-focus-helper) {
  display: none;
}
.issues-collapse.q-btn:hover {
  filter: var(--nav-disc-hover-filter);
  box-shadow: var(--nav-disc-shadow-hover);
}
.issues-collapse.q-btn:active {
  transform: translate(-50%, -50%) scale(0.92);
}
.issues-collapse.q-btn:focus-visible {
  outline: 2px solid var(--nav-accent);
  outline-offset: 2px;
}

/* ── Groups ── */
.app-nav__body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 12px 0 8px;
}
/* Collapsed, the rail is a single centred column of glyphs. */
.app-nav__body--mini {
  padding: 10px 0 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

/* The gap between groups is the rail's main height budget: five of them at the
   old 18px cost 72px on their own, which was most of what pushed the twelfth
   item off a laptop screen. A group is already read as a group by its label and
   by the items sitting flush under it — the separation only has to be larger
   than the 1px between rows, not four times a row's own margin. */
.nav-group {
  margin-bottom: 11px;
  width: 100%;
}
.nav-group:last-child {
  margin-bottom: 0;
}

/* Sentence case, matching the rest of the system. Uppercase letter-spaced
   section headers are the clearest single tell of an older dashboard.

   `line-height` is set rather than left to the default: at 11px the inherited
   1.5 leaves ~5px of half-leading above and below a label that has no
   descenders to use it, so each of the five headers was silently taller than it
   looked. Tightening it to 1.25 and halving the margin below buys back a row's
   worth of height across the rail without the labels reading as cramped —
   they sit closer to the items they name, which is the pairing that matters. */
.nav-group__label {
  margin: 0 0 4px;
  padding: 0 18px;
  font-size: var(--wg-t-2xs);
  line-height: 1.25;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--shell-nav-group-ink);
  white-space: nowrap;
}

.nav-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.app-nav__body--mini .nav-list {
  display: flex;
  flex-direction: column;
  align-items: center;
}

/* ── Items ──────────────────────────────────────────────────────────────────
   Selection is the row itself: a filled, hairline-ringed block with the icon
   (outlined when inactive, filled when active — see navIcon()) and label both
   in white, the label stepping up to semibold. Hover is a whisper of wash. */
.nav-item {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  width: calc(100% - 16px);
  min-height: 38px;
  padding: 6px 12px;
  margin: 0 8px 2px;
  box-sizing: border-box;
  border: none;
  background: transparent;
  border-radius: 12px;
  color: var(--shell-nav-ink);
  font-family: inherit;
  font-size: var(--wg-t-sm);
  text-decoration: none;
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}

/* Collapsed: a circular hit area, so the hover surface is a disc centred on the
   glyph rather than a wide rounded rectangle in a 72px card.

   Held at 44px even though the glyph inside is only 19px: collapsing is offered
   at tablet width and below, where the rail is being touched rather than
   clicked. */
.nav-item--mini {
  width: 44px;
  height: 44px;
  min-height: 0;
  padding: 0;
  margin: 0 auto 2px;
  gap: 0;
  justify-content: center;
  border-radius: 12px;
}

.nav-item:hover {
  background: var(--shell-nav-hover);
  color: var(--dash-ink);
}

/* Selection is the row itself — no travelling indicator: the active row paints
   its own fill and hairline ring, which stays put in both expanded and
   collapsed forms. */
.nav-item--active,
.nav-item--active:hover {
  background: var(--shell-nav-active-bg);
  color: var(--shell-nav-active-ink);
  box-shadow: var(--shell-nav-active-ring);
}
/* Active glyphs take the same ink as the label so the row reads as one block. */
.nav-item--active .nav-item__icon {
  color: var(--shell-nav-active-ink);
}

.nav-item:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--dash-accent-ring);
}

/* Idle glyphs sit a step below their labels, so a scan of the rail reads as a
   list of words with icons supporting them rather than two columns competing.
   Hover and selection bring them back up. */
.nav-item__icon {
  flex-shrink: 0;
  color: inherit;
  opacity: 0.85;
  transition:
    color var(--dash-fast) var(--dash-ease),
    opacity var(--dash-fast) var(--dash-ease);
}
.nav-item:hover .nav-item__icon {
  opacity: 1;
}
/* Beats the hover rule above, which would otherwise dim an active row's glyph
   on the way past it. */
.nav-item--active:hover .nav-item__icon {
  color: var(--shell-nav-active-ink);
  opacity: 1;
}

.nav-item__label {
  min-width: 0;
  font-size: var(--wg-t-sm);
  font-weight: 400;
  letter-spacing: -0.006em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: inherit;
}
.nav-item--active .nav-item__label {
  font-weight: 600;
}

/* ── Breathing room, when the screen has the height to spend ─────────────────
   The metrics above are the *compact* set, sized so all twelve items clear the
   fold on a short laptop (a 1366×768 panel leaves roughly 660px of viewport).
   On anything taller that set leaves a slab of empty rail under the last item
   and a list that reads tighter than it needs to.

   So the compact values are the floor and this restores the comfortable ones
   once there is room: the rail comes to ~686px here against ~629px compact,
   which fits a 700px viewport with the last item clear and still leaves a
   modest, deliberate-looking margin below it rather than a third of a column.

   Keyed on viewport *height*, because height is the constraint being spent —
   width has nothing to do with whether the twelfth item fits. The width half of
   the query keeps this off the narrow breakpoint below, which tunes the same
   properties for its own reasons and should keep winning there. */
@media (min-width: 1025px) and (min-height: 700px) {
  .nav-group {
    margin-bottom: 12px;
  }
  .nav-group__label {
    margin: 0 0 4px;
  }
  .nav-item {
    min-height: 38px;
    padding: 7px 12px;
  }
}

/* ═══ Notifications ════════════════════════════════════════════════════════
   The old panel gave every row a blue card, a saturated icon block, an outlined
   Urgent pill and a dot — four signals for two facts, and with everything
   unread the whole panel turned blue. Here the row is a row: read items recede,
   unread items sit on a barely-there wash with one dot, and colour appears only
   as a soft tint behind the glyph. */
.notif {
  /* One row is a title line + two message lines + 23px of padding + the rule.
     Rows are locked to this and the viewport below is a whole number of them,
     so the list never ends by slicing a row mid-sentence. */
  --notif-row-h: 84px;
  width: 392px;
  max-width: 94vw;
  /* One menu-offset tighter than Quasar's own cap, so the list shrinks and
     scrolls before the menu is forced to clip the panel. */
  max-height: calc(100vh - 80px);
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--shell-panel-bg);
}

.notif__head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 3px 5px 3px 14px;
}

.notif__title {
  margin: 0;
  font-size: var(--wg-t-base);
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--dash-ink);
}

.notif__head-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.notif__link {
  color: var(--dash-accent);
  font-weight: 500;
}

/* A tinted strip rather than an outlined banner: it sits directly above the
   scope row's hairline, and two hard edges stacked that close read as a defect
   in the menu rather than as a notice. */
.notif__offline {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px 7px 16px;
  background: var(--dash-warn-bg);
  color: var(--dash-warn);
}

.notif__offline-icon {
  flex-shrink: 0;
  color: var(--dash-warn-mark);
}

.notif__offline-text {
  flex: 1;
  min-width: 0;
  font-size: var(--wg-t-xs);
  line-height: 1.35;
}

.notif__offline-retry {
  flex-shrink: 0;
}

.notif__icon-btn {
  color: var(--dash-ink-4);
}
.notif__icon-btn:hover {
  color: var(--dash-ink-2);
}

/* ── Scope row ── */
.notif__tools {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 10px 11px 16px;
  border-bottom: 1px solid var(--dash-line);
}

.notif__filters {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--dash-line);
  border-radius: 9px;
  background: var(--dash-n-100);
}

.notif__filter {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dash-ink-3);
  font-family: inherit;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}
.notif__filter:hover {
  color: var(--dash-ink);
}
.notif__filter--active,
.notif__filter--active:hover {
  background: var(--shell-panel-bg);
  color: var(--dash-ink);
  font-weight: 600;
  box-shadow: var(--dash-shadow-sm);
}

.notif__filter-n {
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dash-accent);
}

/* ── List ── */
.notif__scroll {
  flex: 1 1 auto;
  min-height: 0;
  height: calc(6 * var(--notif-row-h));
  width: 100%;
}

/* Six whole rows is the open panel; an empty one keeps its old height rather
   than reserving 504px of surface for nothing. */
.notif__scroll--empty {
  height: 320px;
}

/* Quasar's thumb is 20% black, which reads as decoration rather than as "there
   is more" — it is the only scroll affordance this panel has. */
.notif__scroll :deep(.q-scrollarea__thumb) {
  opacity: 0.32;
}
.notif__scroll :deep(.q-scrollarea__thumb:hover) {
  opacity: 0.5;
}

.notif__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.notif__item {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 11px;
  min-height: var(--notif-row-h);
  padding: 11px 16px 12px;
  border-bottom: 1px solid var(--dash-line-soft);
  cursor: pointer;
  transition: background var(--dash-fast) var(--dash-ease);
}
.notif__item:last-child {
  border-bottom: none;
}
.notif__item:hover {
  background: var(--dash-n-50);
}

/* A wash faint enough that six unread rows still read as a list rather than a
   blue block, with the dot doing the actual work. Read rows are the ones that
   change: their text steps back a level, so emphasis falls out of the item
   losing weight rather than the unread one shouting. */
.notif__item--unread {
  background: var(--dash-accent-wash);
}
.notif__item--unread:hover {
  background: var(--dash-accent-wash-strong);
}

.notif__item:not(.notif__item--unread) .notif__item-title {
  color: var(--dash-ink-2);
  font-weight: 500;
}
.notif__item:not(.notif__item--unread) .notif__icon {
  opacity: 0.6;
}

/* Colour arrives as a tint of itself behind the glyph — `currentColor` at low
   alpha on an underlay — so the category still reads without six saturated
   blocks stacked down the panel. */
.notif__icon {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--dash-r-md);
  flex-shrink: 0;
}
.notif__icon::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: currentColor;
  opacity: 0.11;
}
.notif__icon .q-icon {
  position: relative;
}

.notif__body {
  flex: 1;
  min-width: 0;
}

/* Title and time share a baseline row, so the timestamp stops being a third
   line under every message. */
.notif__line {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.notif__item-title {
  margin: 0;
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
  letter-spacing: -0.006em;
}

.notif__time {
  flex-shrink: 0;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* Two lines of the message, then an ellipsis. The full text is in the record the
   row links to; the panel's job is to let you scan six of them. */
.notif__item-text {
  margin: 3px 0 0;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  /* Reserve both clamped lines even when the message is one, so a short
     sentence cannot make its row shorter than the rest. */
  min-height: 2.9em;
}

/* Soft tint, no outline: an outlined red pill repeated down the panel was the
   loudest thing in it. It rides the title row rather than the body, because a
   third line under the message would make flagged rows taller than the others
   and the whole-row viewport could no longer land on a row edge. */
.notif__flag {
  display: inline-block;
  flex-shrink: 0;
  align-self: center;
  margin: 0;
  padding: 1px 7px;
  border-radius: var(--dash-r-pill);
  background: var(--dash-critical-bg);
  color: var(--dash-critical);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.01em;
}

/* Sits on the title row's optical centre, level with the timestamp beside it,
   rather than on the icon's centre lower down. */
.notif__dot {
  width: 6px;
  height: 6px;
  margin-top: 7px;
  border-radius: 50%;
  background: var(--dash-accent);
  flex-shrink: 0;
}

.notif__empty {
  min-height: 320px;
}

/* The seventh row dissolving into the panel's edge. Not a shadow — a clipped
   sentence is what started this, so the cut row fades instead of ending on a
   hard line. Drawn only while there is something below and the reader has not
   reached the end; `notif--more` carries both. */
.notif--more::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 14px;
  background: linear-gradient(to top, var(--shell-panel-bg), transparent);
  pointer-events: none;
}

/* ═══ Responsive ═══════════════════════════════════════════════════════════ */
@media (max-width: 1024px) {
  /* The rail stays in layout at this width (1024 is the last desktop width),
     so the bar just tightens its own interior for the narrower column. */
  .floating-header__bar {
    gap: 10px;
    padding: 0 12px;
  }
  .workspace {
    max-width: 148px;
    font-size: var(--wg-t-xs);
    padding: 0 10px;
    gap: 6px;
  }
  .app-nav__body {
    padding: 10px 0 6px;
  }
  .nav-group {
    margin-bottom: 9px;
  }
  .app-nav__brand:not(.app-nav__brand--mini) {
    gap: 10px;
    padding: 0 14px 0 16px;
  }
  .app-nav__brand:not(.app-nav__brand--mini) .app-nav__mark {
    height: 24px;
  }
  .app-nav__wordmark {
    font-size: var(--wg-t-base);
  }
  .app-nav__tagline {
    font-size: var(--wg-t-2xs);
  }
  .nav-item__label {
    font-size: var(--wg-t-xs);
  }
}

/* The user's email is the first thing to go when the bar gets tight — the
   avatar still identifies the account, and the tooltip still names it. */
@media (max-width: 900px) {
  .account__name,
  .account__chevron,
  .app-header__rule {
    display: none;
  }
  .account {
    padding: 3px;
  }
}

/* Under 768 the bar carries the menu button, the company strip, the compact
   theme toggle and the avatar: the alert bell would crowd the strip out. */
@media (max-width: 767px) {
  .app-header__right .icon-btn:not(.theme-toggle-compact):not(.page-search-trigger) {
    display: none;
  }
  .app-header__right .theme-toggle-compact {
    display: inline-flex;
  }
  .theme-switch {
    display: none;
  }
  .floating-header__bar {
    padding: 0 10px;
  }
}

/* Under 1024px the rail is an overlay, so it no longer offsets the header or
   the content container: both get the same 16px gutter on the left instead.
   The .98 catches fractional CSS widths (browser zoom, DPR scaling) that sit
   just under 1024; keep in step with QDrawer's `:breakpoint="1023.98"`. */
@media (max-width: 1023.98px) {
  .floating-header {
    left: 0 !important;
    padding-left: 16px;
  }
  .q-page-container {
    padding-left: 16px !important;
  }
}

@media (min-width: 1440px) {
  .workspace {
    max-width: 200px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .workspaces {
    scroll-behavior: auto;
  }
}
</style>

<style>
/* Tooltips inside the dark rail. Unscoped because Quasar teleports QTooltip to
   the body, out of this component's scope. */
.nav-tooltip {
  background: #1c3346;
  color: #fff;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  border-radius: var(--dash-r-sm);
  padding: 5px 10px;
  box-shadow: var(--dash-shadow-lg);
}

/* Same for the notification and account menus' popup surfaces. */
.notif-menu,
.account-menu {
  border-radius: var(--dash-r-lg) !important;
  border: 1px solid var(--dash-line);
  box-shadow: var(--dash-shadow-lg) !important;
  overflow: hidden;
}

/* ── Needs-attention drawer height ────────────────────────────────────────────
   Unscoped on purpose: these rules must not depend on this component's scoped
   `data-v-…` attribute landing on the drawer's root element — a prod bundle and
   a dev bundle hash that id differently, and a stale page holding one while the
   stylesheet carries the other would silently drop every rule here. The panel
   fits its content at every size — no breakpoint — and never takes more than
   70% of the window. Past that the list scrolls inside it. */
.issues-drawer.q-drawer {
  bottom: auto;
  height: auto;
}

/* Quasar's `.fit` makes the content `height: 100%`; against an auto-height
   aside that would just be `auto`, stated so nothing is stretched. */
.issues-drawer.q-drawer .q-drawer__content {
  height: auto;
}

/* The ceiling belongs on the column that owns the scrolling body, because it
   is a definite, viewport-derived length — further out, the body would have no
   height to scroll within and the overflow would be clipped. 70% leaves the
   window visibly breathing below a long inbox on any monitor; `dvh` keeps
   mobile browser chrome from hiding the last row, `vh` is the fallback. */
.issues-drawer.q-drawer .issues {
  height: auto;
  max-height: 70vh;
  max-height: 70dvh;
}

/* ── Floating navigation drawer ──────────────────────────────────────────────
   Unscoped for the same reason as the drawer rules above: Quasar renders the
   `<aside class="q-drawer">` itself, and — importantly — moves the `class`
   passed to `<q-drawer class="app-nav floating-drawer">` onto the inner
   `.q-drawer__content` div, not onto the aside. So every selector here targets
   `.q-drawer__content.floating-drawer` and matches the element that actually
   carries the class; targeting `.floating-drawer.q-drawer` would never match.

   Two things Quasar does that would break the card if left alone:
   1. `.q-drawer__content` carries the `fit` class, whose width/height are
      `100% !important` — the card's inset and `calc(100% - 32px)` size have to
      beat that with `!important` or the margin pushes the card out of view.
   2. `.q-drawer__content` also gets Quasar's `scroll` class (overflow: auto).
      The inner `.app-nav__body` owns the scrolling, so the outer box only
      clips the rounded corners and lays out as a flex column so the body can
      take the remaining height. */
.q-drawer--left:has(> .q-drawer__content.floating-drawer) {
  background: transparent;
  border: 0;
  box-shadow: none;
}

.q-drawer__content.floating-drawer {
  display: flex;
  flex-direction: column;
  width: auto !important;
  height: calc(100% - 32px) !important;
  margin: 16px;
  box-sizing: border-box;
  padding-top: 0;
  border-radius: var(--shell-panel-radius);
  background: var(--shell-panel-bg);
  border: 1px solid var(--shell-panel-border);
  box-shadow: var(--shell-panel-shadow);
  overflow: hidden;
}

/* ── Page transition ─────────────────────────────────────────────────────────
   Unscoped because the transition classes land on the routed page's root
   element, which lives outside this component's template scope. Opacity and
   transform only — both compositor-only, so swapping pages never triggers
   layout or paint work. `out-in` keeps one page in the DOM during a swap. */
.page-enter-active {
  transition:
    opacity 150ms linear,
    transform 180ms var(--dash-ease);
}
.page-leave-active {
  transition:
    opacity 90ms linear,
    transform 90ms var(--dash-ease);
}
.page-enter-from {
  opacity: 0;
  transform: translate3d(0, 6px, 0);
}
.page-leave-to {
  opacity: 0;
  transform: translate3d(0, -3px, 0);
}

@media (prefers-reduced-motion: reduce) {
  .page-enter-active,
  .page-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
