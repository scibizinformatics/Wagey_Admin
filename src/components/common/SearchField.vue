<template>
  <div ref="rootRef" class="search-field">
    <span class="search-field__icon" aria-hidden="true">
      <q-icon name="o_search" size="17px" />
    </span>
    <input
      ref="inputRef"
      :value="text"
      type="search"
      class="search-field__input"
      :placeholder="placeholder"
      :aria-label="ariaLabel || placeholder"
      :aria-controls="panelId"
      :aria-expanded="open"
      aria-autocomplete="list"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      @focus="openPanel"
      @input="onInput"
      @keydown="onKeydown"
    />
    <button
      v-if="text"
      type="button"
      class="search-field__clear"
      aria-label="Clear search"
      @mousedown.prevent
      @click="clear"
    >
      <q-icon name="close" size="15px" />
    </button>
    <span v-else-if="hint" class="search-field__hint" aria-hidden="true">{{ hint }}</span>

    <Teleport to="body">
      <transition name="search-field-pop">
        <div
          v-if="open"
          :id="panelId"
          ref="panelRef"
          class="search-field__panel"
          :style="panelStyle"
          role="listbox"
          aria-label="Search suggestions"
          @mousedown.prevent
        >
          <div v-if="filtered.length" class="search-field__groups">
            <template v-for="group in grouped" :key="group.label">
              <p v-if="group.label" class="search-field__group-label">{{ group.label }}</p>
              <button
                v-for="item in group.items"
                :key="item.key"
                type="button"
                role="option"
                class="search-field__row"
                :class="{ 'is-active': item.key === activeKey }"
                :aria-selected="item.key === activeKey"
                @mouseenter="activeKey = item.key"
                @click="pick(item)"
              >
                <span class="search-field__row-icon">
                  <q-icon :name="item.icon" size="16px" />
                </span>
                <span class="search-field__row-text">
                  <span class="search-field__row-label">{{ item.label }}</span>
                  <span v-if="item.sub" class="search-field__row-group">{{ item.sub }}</span>
                </span>
                <q-icon
                  v-if="item.key === activeKey"
                  name="keyboard_return"
                  size="15px"
                  class="search-field__row-enter"
                />
              </button>
            </template>
          </div>
          <div v-else class="search-field__empty">
            <span class="search-field__empty-icon">
              <q-icon name="o_search_off" size="18px" />
            </span>
            <p class="search-field__empty-title">No matches for “{{ text.trim() }}”</p>
            <p class="search-field__empty-sub">Try a different keyword.</p>
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<script setup>
/**
 * Page-level search field with a suggestions dropdown, matching the header's
 * PageSearch field. Pages pass the keywords they can suggest; the panel filters
 * them by the typed text, so a search bar on any page answers with matching
 * records while it still filters the list underneath.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: 'Search' },
  ariaLabel: { type: String, default: '' },
  /** Strings, or objects: { label, sub?, value?, keywords?, group?, icon? } */
  suggestions: { type: Array, default: () => [] },
  /** Optional keyboard hint (e.g. "/") shown while the field is empty. */
  hint: { type: String, default: '' },
  /** Delay before emitting typed text (ms), for pages that fetch on search. */
  debounce: { type: [Number, String], default: 0 },
})

const emit = defineEmits(['update:modelValue', 'select', 'clear'])

const rootRef = ref(null)
const inputRef = ref(null)
const panelRef = ref(null)
const open = ref(false)
const text = ref(props.modelValue ?? '')
const activeKey = ref(null)
const panelStyle = ref({})
const panelId = `search-field-${Math.random().toString(36).slice(2, 9)}`

let debounceTimer = null

watch(
  () => props.modelValue,
  (value) => {
    text.value = value ?? ''
  },
)

const delay = computed(() => Number(props.debounce) || 0)

const normalized = computed(() => {
  const seen = new Set()
  const out = []
  for (const raw of props.suggestions || []) {
    const item =
      typeof raw === 'string'
        ? { label: raw }
        : raw && typeof raw === 'object'
          ? raw
          : null
    if (!item) continue
    const label = String(item.label ?? '').trim()
    if (!label) continue
    const key = String(item.value ?? label)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      key,
      label,
      value: item.value ?? label,
      sub: item.sub ? String(item.sub) : '',
      group: item.group ? String(item.group) : '',
      icon: item.icon || 'o_search',
      iconColor: item.iconColor || '',
      keywords: `${label} ${item.sub ?? ''} ${item.keywords ?? ''}`.toLowerCase(),
    })
  }
  return out
})

const filtered = computed(() => {
  const term = text.value.trim().toLowerCase()
  if (!term) return normalized.value
  return normalized.value.filter((item) => item.keywords.includes(term))
})

const grouped = computed(() => {
  const groups = []
  for (const item of filtered.value) {
    let group = groups.find((g) => g.label === item.group)
    if (!group) {
      group = { label: item.group, items: [] }
      groups.push(group)
    }
    group.items.push(item)
  }
  return groups
})

const flat = computed(() => grouped.value.flatMap((g) => g.items))

watch(filtered, () => {
  activeKey.value = flat.value[0]?.key ?? null
})

function onInput(event) {
  text.value = event.target.value
  const value = text.value ?? ''
  if (delay.value > 0) {
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => emit('update:modelValue', value), delay.value)
  } else {
    emit('update:modelValue', value)
  }
  if (!open.value) openPanel()
}

function clear() {
  clearTimeout(debounceTimer)
  text.value = ''
  activeKey.value = null
  emit('update:modelValue', '')
  emit('clear')
  inputRef.value?.focus()
  open.value = true
  positionPanel()
}

function pick(item) {
  clearTimeout(debounceTimer)
  const value = String(item.value ?? item.label)
  text.value = value
  emit('update:modelValue', value)
  emit('select', item)
  open.value = false
  inputRef.value?.blur()
}

function onKeydown(event) {
  const items = flat.value
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!items.length) return
    const index = items.findIndex((i) => i.key === activeKey.value)
    activeKey.value = items[(index + 1) % items.length].key
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (!items.length) return
    const index = items.findIndex((i) => i.key === activeKey.value)
    activeKey.value = items[(index - 1 + items.length) % items.length].key
  } else if (event.key === 'Enter') {
    const active = items.find((i) => i.key === activeKey.value)
    if (active) {
      event.preventDefault()
      pick(active)
    }
  } else if (event.key === 'Escape') {
    event.preventDefault()
    open.value = false
    inputRef.value?.blur()
  }
}

function positionPanel() {
  const rect = rootRef.value?.getBoundingClientRect()
  if (!rect) return
  const gap = 8
  const width = Math.min(rect.width, window.innerWidth - 24)
  const maxLeft = Math.max(12, window.innerWidth - width - 12)
  panelStyle.value = {
    top: `${Math.round(rect.bottom + gap)}px`,
    left: `${Math.round(Math.min(Math.max(12, rect.left), maxLeft))}px`,
    width: `${Math.round(width)}px`,
  }
}

function openPanel() {
  if (open.value) return
  open.value = true
  nextTick(positionPanel)
}

function onPointerDown(event) {
  if (!open.value) return
  const target = event.target
  if (rootRef.value?.contains(target)) return
  if (panelRef.value?.contains(target)) return
  open.value = false
}

function onViewportChange() {
  if (open.value) positionPanel()
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
  } else {
    window.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('resize', onViewportChange)
    window.removeEventListener('scroll', onViewportChange, true)
  }
})

onBeforeUnmount(() => {
  clearTimeout(debounceTimer)
  window.removeEventListener('pointerdown', onPointerDown, true)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})

defineExpose({
  focus: () => inputRef.value?.focus(),
  blur: () => inputRef.value?.blur(),
  select: () => inputRef.value?.select(),
})
</script>

<style scoped>
.search-field {
  position: relative;
  display: flex;
  align-items: center;
  flex: 0 1 320px;
  width: 320px;
  max-width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 8px 0 12px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-n-50);
  transition:
    border-color var(--dash-fast) var(--dash-ease),
    background var(--dash-fast) var(--dash-ease),
    box-shadow var(--dash-fast) var(--dash-ease);
}

.search-field:focus-within {
  border-color: var(--dash-focus-ring);
  background: var(--dash-surface);
  box-shadow: 0 0 0 3px var(--dash-accent-ring);
}

.search-field__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--dash-ink-3);
}

.search-field:focus-within .search-field__icon {
  color: var(--dash-focus-ring);
}

.search-field__input {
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

.search-field__input:focus-visible {
  outline: none;
  box-shadow: none;
}

.search-field__input::placeholder {
  color: var(--dash-ink-4);
}

.search-field__input::-webkit-search-cancel-button,
.search-field__input::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
}

.search-field__clear {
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

.search-field__clear:hover {
  background: var(--dash-n-300);
}

.search-field__hint {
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

.search-field:focus-within .search-field__hint {
  display: none;
}

/* Teleported to body so panel clipping by a card or table wrapper cannot cut it. */
.search-field__panel {
  position: fixed;
  box-sizing: border-box;
  z-index: 2000;
  max-height: min(360px, calc(100vh - 160px));
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-lg);
  background: var(--dash-surface);
  box-shadow: var(--dash-shadow-lg);
}

.search-field__groups {
  display: flex;
  flex-direction: column;
}

.search-field__group-label {
  margin: 0;
  padding: 8px 10px 4px;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.search-field__row {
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

.search-field__row.is-active {
  background: var(--dash-accent-bg);
}

.search-field__row-icon {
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

.search-field__row.is-active .search-field__row-icon {
  background: var(--dash-surface);
  color: var(--dash-accent);
}

.search-field__row-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1 1 auto;
}

.search-field__row-label {
  overflow: hidden;
  font-size: var(--wg-t-sm);
  font-weight: 500;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-field__row-group {
  overflow: hidden;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-2xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search-field__row-enter {
  flex-shrink: 0;
  color: var(--dash-accent);
}

.search-field__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 26px 18px 22px;
  text-align: center;
}

.search-field__empty-icon {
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

.search-field__empty-title {
  margin: 0;
  color: var(--dash-ink);
  font-size: var(--wg-t-sm);
  font-weight: 600;
}

.search-field__empty-sub {
  margin: 4px 0 0;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-xs);
}

.search-field-pop-enter-active,
.search-field-pop-leave-active {
  transition:
    opacity var(--dash-fast) var(--dash-ease),
    transform var(--dash-fast) var(--dash-ease);
}

.search-field-pop-enter-from,
.search-field-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
  .search-field,
  .search-field__row,
  .search-field-pop-enter-active,
  .search-field-pop-leave-active {
    transition: none;
  }
}
</style>
