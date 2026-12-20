<template>
  <div v-if="inline" ref="fieldWrapRef" class="page-search">
    <span class="page-search__icon" aria-hidden="true">
      <q-icon name="o_search" size="17px" />
    </span>
    <input
      ref="inputRef"
      v-model="query"
      type="search"
      class="page-search__input"
      placeholder="Search pages…"
      aria-label="Search pages"
      aria-controls="page-search-results"
      :aria-expanded="open"
      aria-autocomplete="list"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      @focus="openPanel"
      @input="openPanel"
      @keydown="onKeydown"
      @blur="onFieldBlur"
    />
    <button
      v-if="query"
      type="button"
      class="page-search__clear"
      aria-label="Clear search"
      @mousedown.prevent
      @click="clearQuery"
    >
      <q-icon name="close" size="15px" />
    </button>
    <span v-else class="page-search__hint" aria-hidden="true">/</span>

    <transition name="page-search-pop">
      <div
        v-if="open"
        id="page-search-results"
        class="page-search__panel"
        role="listbox"
        aria-label="Pages"
        @mousedown.prevent
      >
        <div v-if="results.length" class="page-search__groups">
          <template v-for="group in visibleGroups" :key="group.label">
            <p class="page-search__group-label">{{ group.label }}</p>
            <button
              v-for="page in group.pages"
              :key="page.to"
              type="button"
              role="option"
              class="page-search__row"
              :class="{ 'is-active': page.to === activeTo }"
              :aria-selected="page.to === activeTo"
              @mouseenter="setActive(page.to)"
              @click="go(page)"
            >
              <span class="page-search__row-icon">
                <q-icon :name="page.icon" size="17px" />
              </span>
              <span class="page-search__row-text">
                <span class="page-search__row-label">{{ page.label }}</span>
                <span class="page-search__row-group">{{ page.group }}</span>
              </span>
              <q-icon
                v-if="page.to === activeTo"
                name="keyboard_return"
                size="15px"
                class="page-search__row-enter"
              />
            </button>
          </template>
        </div>
        <div v-else class="page-search__empty">
          <span class="page-search__empty-icon">
            <q-icon name="o_search_off" size="18px" />
          </span>
          <p class="page-search__empty-title">No pages match “{{ trimmedQuery }}”</p>
          <p class="page-search__empty-sub">Try a section name like payroll or workforce.</p>
        </div>
      </div>
    </transition>
  </div>

  <q-btn
    v-else
    flat
    round
    dense
    class="icon-btn page-search-trigger"
    icon="o_search"
    aria-label="Search pages"
    @click="openPalette"
  />

  <q-dialog
    v-model="paletteOpen"
    transition-show="fade"
    transition-hide="fade"
    class="page-search-dialog"
  >
    <div class="page-search-palette" role="dialog" aria-label="Search pages">
      <div class="page-search-palette__field">
        <span class="page-search__icon" aria-hidden="true">
          <q-icon name="o_search" size="19px" />
        </span>
        <input
          ref="paletteInputRef"
          v-model="query"
          type="search"
          class="page-search__input page-search__input--lg"
          placeholder="Search pages…"
          aria-label="Search pages"
          aria-controls="page-search-palette-results"
          aria-autocomplete="list"
          role="combobox"
          autocomplete="off"
          spellcheck="false"
          @input="onQueryChange"
          @keydown="onKeydown"
        />
        <button
          type="button"
          class="page-search-palette__close"
          aria-label="Close search"
          @click="paletteOpen = false"
        >
          <q-icon name="close" size="18px" />
        </button>
      </div>

      <div
        id="page-search-palette-results"
        class="page-search-palette__body"
        role="listbox"
        aria-label="Pages"
      >
        <div v-if="results.length" class="page-search__groups">
          <template v-for="group in visibleGroups" :key="group.label">
            <p class="page-search__group-label">{{ group.label }}</p>
            <button
              v-for="page in group.pages"
              :key="page.to"
              type="button"
              role="option"
              class="page-search__row"
              :class="{ 'is-active': page.to === activeTo }"
              :aria-selected="page.to === activeTo"
              @mouseenter="setActive(page.to)"
              @click="go(page)"
            >
              <span class="page-search__row-icon">
                <q-icon :name="page.icon" size="17px" />
              </span>
              <span class="page-search__row-text">
                <span class="page-search__row-label">{{ page.label }}</span>
                <span class="page-search__row-group">{{ page.group }}</span>
              </span>
              <q-icon
                v-if="page.to === activeTo"
                name="keyboard_return"
                size="15px"
                class="page-search__row-enter"
              />
            </button>
          </template>
        </div>
        <div v-else class="page-search__empty">
          <span class="page-search__empty-icon">
            <q-icon name="o_search_off" size="20px" />
          </span>
          <p class="page-search__empty-title">No pages match “{{ trimmedQuery }}”</p>
          <p class="page-search__empty-sub">Try a section name like payroll or workforce.</p>
        </div>
      </div>
    </div>
  </q-dialog>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuasar } from 'quasar'

/**
 * Header page search.
 *
 * Wide screens get an inline field that drops a results panel under the bar;
 * narrow screens get an icon that opens a centred palette. Both share one
 * index, one filter and one keyboard model, so typing "contributions" lands
 * on Deductions from either form.
 *
 * Scope is the sidebar only: the `navGroups` destinations handed in by
 * MainLayout. Dynamic detail routes and Admin Settings sub-tabs are deliberately
 * absent — the search answers "where in the console is that page", not "what
 * record".
 */
const props = defineProps({
  /** Flattened sidebar destinations: { label, group, icon, to, aliases? } */
  pages: { type: Array, default: () => [] },
})

const $q = useQuasar()
const router = useRouter()
const route = useRoute()

// The inline field needs 320px beside the three-tab-wide workspace strip and
// the right cluster. Below that the strip would be squeezed under three tabs
// (it is sized to three tabs), so the icon trigger opens the centred palette
// instead. 1140 is the breakpoint where 3 tablet-width workspace tabs (148px
// each) + the field + the right cluster first fit inside the bar; every width
// below it (1024 tablet included) gets the icon trigger.
const inline = computed(() => $q.screen.width >= 1140)

const query = ref('')
const open = ref(false)
const paletteOpen = ref(false)
const activeIndex = ref(0)
const fieldWrapRef = ref(null)
const inputRef = ref(null)
const paletteInputRef = ref(null)

const trimmedQuery = computed(() => query.value.trim().toLowerCase())

function matchesText(page) {
  const q = trimmedQuery.value
  if (!q) return true
  const haystack = [page.label, page.group, ...(page.aliases || [])].join(' ').toLowerCase()
  return haystack.includes(q)
}

const results = computed(() => props.pages.filter(matchesText))

const visibleGroups = computed(() => {
  const groups = []
  for (const page of results.value) {
    let group = groups.find((g) => g.label === page.group)
    if (!group) {
      group = { label: page.group, pages: [] }
      groups.push(group)
    }
    group.pages.push(page)
  }
  return groups
})

const flatResults = computed(() => visibleGroups.value.flatMap((g) => g.pages))

const activeTo = computed(() => flatResults.value[activeIndex.value]?.to ?? null)

// Typing narrows the list, so the highlight goes back to the best match.
watch(query, () => {
  activeIndex.value = 0
})

// A route change is the destination reached; the panel has done its job.
watch(
  () => route.fullPath,
  () => {
    open.value = false
    paletteOpen.value = false
  },
)

function onQueryChange() {
  activeIndex.value = 0
}

function openPanel() {
  open.value = true
}

function clearQuery() {
  query.value = ''
  activeIndex.value = 0
  inputRef.value?.focus()
  openPanel()
}

function onFieldBlur() {
  // The panel handles its own mousedown with preventDefault so option clicks
  // never blur the field first; any other blur is a real dismissal.
  open.value = false
}

function openPalette() {
  paletteOpen.value = true
  nextTick(() => {
    paletteInputRef.value?.focus()
    paletteInputRef.value?.select()
  })
}

function setActive(to) {
  const idx = flatResults.value.findIndex((p) => p.to === to)
  if (idx >= 0) activeIndex.value = idx
}

function go(page) {
  if (!page) return
  open.value = false
  paletteOpen.value = false
  query.value = ''
  if (route.path !== page.to) router.push(page.to)
}

function onKeydown(event) {
  const count = flatResults.value.length
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!count) return
    activeIndex.value = (activeIndex.value + 1) % count
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (!count) return
    activeIndex.value = (activeIndex.value - 1 + count) % count
  } else if (event.key === 'Enter') {
    event.preventDefault()
    go(flatResults.value[activeIndex.value])
  } else if (event.key === 'Escape') {
    event.preventDefault()
    if (paletteOpen.value) {
      paletteOpen.value = false
    } else {
      open.value = false
      inputRef.value?.blur()
    }
  }
}

function onOutsidePointer(event) {
  if (!open.value) return
  const target = event.target
  if (!(target instanceof Element)) return
  if (fieldWrapRef.value?.contains(target)) return
  open.value = false
}

function onGlobalKeydown(event) {
  // "/" focuses the inline field the way a command palette does — but only
  // when nobody is typing into something else.
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  const target = event.target
  if (target instanceof Element) {
    const tag = target.tagName
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    ) {
      return
    }
  }
  if (!inline.value) return
  if (paletteOpen.value) return
  event.preventDefault()
  inputRef.value?.focus()
  open.value = true
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer, true)
  document.addEventListener('keydown', onGlobalKeydown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  document.removeEventListener('keydown', onGlobalKeydown)
})
</script>

<style scoped>
/* Inline field in the header's right cluster, directly before the theme switch.
   Same 320px width as the results panel below it, so the field and the panel
   share one edge and one width. */
.page-search {
  position: relative;
  display: flex;
  align-items: center;
  flex: 0 1 320px;
  width: 320px;
  min-width: 0;
  height: 38px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--dash-line);
  border-radius: 12px;
  background: var(--dash-n-50);
  transition:
    border-color var(--dash-fast) var(--dash-ease),
    background var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}

.page-search:focus-within {
  border-color: var(--dash-focus-ring);
  background: var(--dash-surface);
  box-shadow: 0 0 0 3px var(--dash-accent-ring);
}

.page-search__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--dash-ink-3);
}

.page-search:focus-within .page-search__icon {
  color: var(--dash-focus-ring);
}

.page-search__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--dash-r-pill);
  background: var(--dash-n-200);
  color: var(--dash-ink-2);
  cursor: pointer;
  transition: background var(--dash-fast) var(--dash-ease);
}

.page-search__clear:hover {
  background: var(--dash-n-300);
}

.page-search__input {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  margin: 0 0 0 8px;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--dash-ink);
  font-family: inherit;
  font-size: var(--wg-t-sm);
  line-height: 1.4;
}

.page-search__input::placeholder {
  color: var(--dash-ink-4);
}

/* Type=search paints a native clear button in WebKit; the field is narrow
   enough that the browser's glyph crowds the text. */
.page-search__input::-webkit-search-cancel-button,
.page-search__input::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
}

.page-search__hint {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-xs);
  background: var(--dash-surface);
  color: var(--dash-ink-4);
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  line-height: 1;
}

.page-search:focus-within .page-search__hint {
  display: none;
}

/* Results panel anchored under the field. Fixed because the header bar is
   glass and the panel must clear it without being clipped by it. */
.page-search__panel {
  position: absolute;
  top: calc(100% + 8px);
  /* Right-anchored: the field sits near the right edge of the bar, so the
     panel opens inward rather than overhanging the viewport. */
  right: 0;
  z-index: 1002;
  width: 320px;
  max-width: min(320px, calc(100vw - 40px));
  max-height: min(420px, calc(100vh - 140px));
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  background: var(--dash-surface);
  box-shadow: var(--dash-shadow-lg);
}

.page-search-pop-enter-active,
.page-search-pop-leave-active {
  transition:
    opacity var(--dash-fast) var(--dash-ease),
    transform var(--dash-fast) var(--dash-ease);
}
.page-search-pop-enter-from,
.page-search-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.page-search__groups {
  display: flex;
  flex-direction: column;
}

.page-search__group-label {
  margin: 0;
  padding: 8px 10px 4px;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.page-search__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--dash-r-sm);
  background: transparent;
  color: var(--dash-ink);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--dash-fast) var(--dash-ease);
}

.page-search__row.is-active {
  background: var(--dash-accent-bg);
}

.page-search__row-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-n-100);
  color: var(--dash-ink-2);
}

.page-search__row.is-active .page-search__row-icon {
  background: var(--dash-surface);
  color: var(--dash-accent);
}

.page-search__row-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}

.page-search__row-label {
  overflow: hidden;
  font-size: var(--wg-t-sm);
  font-weight: 500;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.page-search__row-group {
  overflow: hidden;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-2xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.page-search__row-enter {
  flex-shrink: 0;
  color: var(--dash-accent);
}

.page-search__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 26px 18px 22px;
  text-align: center;
}

.page-search__empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  margin-bottom: 10px;
  border-radius: var(--dash-r-md);
  background: var(--dash-n-100);
  color: var(--dash-ink-3);
}

.page-search__empty-title {
  margin: 0;
  color: var(--dash-ink);
  font-size: var(--wg-t-sm);
  font-weight: 600;
}

.page-search__empty-sub {
  margin: 4px 0 0;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-xs);
}

/* ── Narrow-screen trigger + centred palette ────────────────────────────── */
.page-search-trigger {
  flex-shrink: 0;
}

.page-search-palette {
  width: min(560px, calc(100vw - 32px));
  max-height: min(560px, calc(100vh - 96px));
  display: flex;
  flex-direction: column;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  background: var(--dash-surface);
  box-shadow: var(--dash-shadow-lg);
  overflow: hidden;
}

.page-search-palette__field {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--dash-line-soft);
}

.page-search__input--lg {
  margin: 0;
  height: 32px;
  font-size: var(--wg-t-md);
}

.page-search-palette__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--dash-r-sm);
  background: transparent;
  color: var(--dash-ink-3);
  cursor: pointer;
}

.page-search-palette__close:hover {
  background: var(--dash-n-100);
  color: var(--dash-ink);
}

.page-search-palette__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 6px;
}

.page-search__row:focus-visible,
.page-search-palette__close:focus-visible {
  outline: 2px solid var(--dash-accent);
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .page-search,
  .page-search-pop-enter-active,
  .page-search-pop-leave-active,
  .page-search__row {
    transition: none;
  }
}
</style>

<style>
/* The dialog chrome is teleported to body, outside this component's scope. */
.page-search-dialog .q-dialog__inner {
  padding: 24px;
}
</style>
