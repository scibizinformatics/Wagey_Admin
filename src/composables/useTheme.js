/**
 * Light / dark theme state for the whole app.
 *
 * Quasar owns the switch. `Dark.set(true)` puts `body--dark` on <body>, and that
 * single class is what flips every built-in widget — menus, dialogs, pickers,
 * tables, skeletons, tooltips, checkboxes — as well as the token block in
 * `css/dashboard.scss`. Hand-rolling the mode would mean re-styling ~30 Quasar
 * components and re-deriving Quasar's dark palette from scratch, and it would
 * drift the first time the framework ships a new widget.
 *
 * Why a module-level singleton rather than a Pinia store or a ref per caller:
 * the two things that need the state are never mounted at the same time.
 * `boot/theme.js` runs before the app exists, and the header toggle lives inside
 * MainLayout. A store would need pinia to be installed first (it is, but the
 * ordering is another thing to get wrong), and a per-caller ref would give each
 * caller its own answer. One module, one state, no ordering coupling.
 *
 * Persistence is per browser, not per user: there is no theme endpoint, so a
 * saved choice can only live in localStorage. The key is absent until someone
 * actually touches the toggle, and an absent key is a real third state — it
 * means "follow the OS", not "light". That distinction is why the stored value
 * is `light` | `dark` | `auto` rather than a boolean: a reader who has never
 * chosen gets whatever their OS says, including a live switch when the OS flips
 * at sunset, which is what `Dark`'s `'auto'` mode carries.
 *
 * The two pieces outside the DOM tree that also have to follow are the
 * `<meta name="theme-color">` a mobile browser paints its chrome with, and
 * `color-scheme`, which is what makes native scrollbars, date inputs and
 * autofill agree with the page instead of staying white. Neither is Quasar's
 * job, so a watcher re-syncs them whenever the active mode changes — including
 * when `'auto'` follows the OS on its own.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { Dark } from 'quasar'
import { readStoredJson, writeStored } from 'src/composables/utils/storage'

export const THEME_KEY = 'wagey_theme'
export const THEME_MODES = ['light', 'dark', 'auto']

// Custom properties written on <html> just before a view transition starts and
// read by the `::view-transition-new(root)` clip-path in css/dashboard.scss.
const THEME_REVEAL_VARS = ['--theme-origin-x', '--theme-origin-y', '--theme-reveal-radius']

// Tracks interactive theme changes only — boot, storage sync and OS-driven
// `auto` changes go straight through `applyThemeMode()`. The sequence number
// keeps a skipped transition from clearing the variables of the one that
// replaced it, and `requestedThemeMode` remembers the newest request so rapid
// clicks still land on the right theme and compute toggles from the pending
// answer rather than the stale DOM one.
let themeTransitionSeq = 0
let requestedThemeMode = null
const themeTransitioning = ref(false)

// The two page canvases, kept in step with css/dashboard.scss by being the only
// place outside it that names a background. Used for the mobile chrome bar and
// for the pre-boot paint hint in index.html, which cannot read the tokens.
const THEME_CHROME = { light: '#f4f6f9', dark: '#080c12' }

/**
 * Coerce anything into a mode this app understands. An unknown value from an
 * older build, a hand-edited DevTools entry or a half-written key is treated as
 * "never chosen" rather than allowed through as a colour name.
 *
 * @param {unknown} value
 * @returns {'light'|'dark'|'auto'}
 */
export function normaliseThemeMode(value) {
  return THEME_MODES.includes(value) ? value : 'auto'
}

/**
 * The saved choice, or `null` when the reader has never touched the toggle.
 *
 * `null` and `'auto'` are deliberately different answers here: `null` means the
 * key has never been written, `'auto'` means the reader cleared their choice.
 * Both currently resolve to the same behaviour, but only one of them should be
 * written back on boot.
 *
 * @returns {'light'|'dark'|'auto'|null}
 */
export function storedThemeMode() {
  // Stored as JSON so `readStoredJson` can read it back; `writeStored` only
  // stringifies its argument, hence the `JSON.stringify` at the call site.
  const value = readStoredJson(THEME_KEY, null)
  return THEME_MODES.includes(value) ? value : null
}

/**
 * @param {'light'|'dark'|'auto'|null} mode
 */
function persistThemeMode(mode) {
  writeStored(THEME_KEY, mode ? JSON.stringify(mode) : null)
}

/**
 * Push a mode into Quasar and re-sync the browser chrome around it.
 *
 * @param {'light'|'dark'|'auto'} mode
 * @returns {'light'|'dark'|'auto'} the normalised mode that was applied
 */
export function applyThemeMode(mode) {
  const next = normaliseThemeMode(mode)
  Dark.set(next === 'auto' ? 'auto' : next === 'dark')
  syncThemeChrome(Dark.isActive)
  return next
}

/**
 * @param {boolean} isDark
 */
function syncThemeChrome(isDark) {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  // Native controls, scrollbars and autofill read this, not our tokens.
  root.style.colorScheme = isDark ? 'dark' : 'light'

  // Painted behind <body>, so the blank moment before mount and any overscroll
  // bounce are the page's colour rather than white. Cleared rather than set to
  // the light value so the stylesheet owns the light canvas.
  root.style.backgroundColor = isDark ? THEME_CHROME.dark : ''

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.setAttribute('content', isDark ? THEME_CHROME.dark : THEME_CHROME.light)
  }
}

/**
 * @returns {boolean}
 */
function prefersDarkScheme() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * @returns {boolean}
 */
function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * @param {'light'|'dark'|'auto'} mode
 * @returns {boolean}
 */
function modeResolvesDark(mode) {
  return mode === 'auto' ? prefersDarkScheme() : mode === 'dark'
}

/**
 * The theme a click is about to land on, including a transition that was
 * requested but whose update callback has not painted yet. Without this, two
 * clicks inside one transition would both read the old `Dark.isActive` and
 * toggle to the same colour instead of toggling twice.
 *
 * @returns {boolean}
 */
function effectiveIsDark() {
  return requestedThemeMode === null ? Dark.isActive : modeResolvesDark(requestedThemeMode)
}

/**
 * Resolve the centre of the control that asked for the change, or the viewport
 * centre when there is no element to anchor to. The radius reaches the
 * farthest corner so the circle covers the whole screen on arrival.
 *
 * @param {Event|Element|null|undefined} origin
 * @returns {{ x: number, y: number, radius: number }}
 */
function resolveThemeOrigin(origin) {
  const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0
  let x = viewportWidth / 2
  let y = viewportHeight / 2

  if (origin) {
    const hasElement = typeof Element !== 'undefined' && origin instanceof Element
    const element = hasElement
      ? origin
      : origin.currentTarget instanceof Element
        ? origin.currentTarget
        : origin.target instanceof Element
          ? origin.target
          : null

    if (element) {
      const rect = element.getBoundingClientRect()
      x = rect.left + rect.width / 2
      y = rect.top + rect.height / 2
    } else if (Number.isFinite(origin.clientX) && Number.isFinite(origin.clientY)) {
      x = origin.clientX
      y = origin.clientY
    }
  }

  x = Math.max(0, Math.min(viewportWidth, x))
  y = Math.max(0, Math.min(viewportHeight, y))
  const radius = Math.ceil(
    Math.hypot(Math.max(x, viewportWidth - x), Math.max(y, viewportHeight - y)),
  )
  return { x, y, radius }
}

/**
 * @param {Event|Element|null|undefined} origin
 */
function setThemeRevealVars(origin) {
  const { x, y, radius } = resolveThemeOrigin(origin)
  const root = document.documentElement
  root.style.setProperty('--theme-origin-x', `${x}px`)
  root.style.setProperty('--theme-origin-y', `${y}px`)
  root.style.setProperty('--theme-reveal-radius', `${radius}px`)
}

function clearThemeRevealVars() {
  const root = document.documentElement
  for (const name of THEME_REVEAL_VARS) root.style.removeProperty(name)
}

/**
 * @returns {boolean}
 */
function canAnimateThemeChange() {
  return (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !prefersReducedMotion()
  )
}

/**
 * Apply an interactive theme change, using a circular view transition from the
 * originating control when the browser supports it and the reader has not
 * asked for reduced motion. Everything else falls back to the synchronous
 * switch this module has always done.
 *
 * @param {'light'|'dark'|'auto'} mode
 * @param {Event|Element|null|undefined} origin
 */
function changeThemeMode(mode, origin) {
  const next = normaliseThemeMode(mode)

  if (!canAnimateThemeChange()) {
    requestedThemeMode = null
    applyThemeMode(next)
    persistThemeMode(next)
    return
  }

  // No visible flip (e.g. switching explicit `dark` to `auto` while the OS is
  // dark): nothing for a circle to reveal, so keep it instant.
  if (modeResolvesDark(next) === effectiveIsDark()) {
    persistThemeMode(next)
    if (requestedThemeMode === null) {
      applyThemeMode(next)
    } else {
      // A transition is already heading to this same visual theme; let it land
      // on the latest mode label instead of re-capturing the page.
      requestedThemeMode = next
    }
    return
  }

  requestedThemeMode = next
  persistThemeMode(next)

  const seq = ++themeTransitionSeq
  themeTransitioning.value = true
  setThemeRevealVars(origin)

  let transition
  try {
    transition = document.startViewTransition(async () => {
      if (seq !== themeTransitionSeq) return
      const pending = requestedThemeMode ?? next
      requestedThemeMode = null
      applyThemeMode(pending)
      // Flush Vue (including the chart option watchers) before the browser
      // takes the "new" snapshot. Do NOT wait on requestAnimationFrame here:
      // rendering is paused while the update callback is pending, so an rAF
      // wait deadlocks until Chromium aborts the transition with TimeoutError.
      await nextTick()
    })
  } catch {
    themeTransitioning.value = false
    requestedThemeMode = null
    clearThemeRevealVars()
    applyThemeMode(next)
    return
  }

  // These promises reject for ordinary churn (a skipped/superseded transition,
  // a hidden tab, a slow update). The `finished` handler below is our cleanup;
  // the catches keep expected aborts out of the console and error overlays.
  if (transition.ready && typeof transition.ready.catch === 'function') {
    transition.ready.catch(() => {})
  }
  if (transition.updateCallbackDone && typeof transition.updateCallbackDone.catch === 'function') {
    transition.updateCallbackDone.catch(() => {})
  }

  const settle = () => {
    if (seq !== themeTransitionSeq) return
    themeTransitioning.value = false
    clearThemeRevealVars()
  }
  transition.finished.then(settle, settle)
}

/**
 * Boot-time setup. Called once from `boot/theme.js`, which is first in the boot
 * array so the class lands before the app mounts and no page renders light and
 * then flips.
 */
export function initTheme() {
  applyThemeMode(storedThemeMode() ?? 'auto')

  // `'auto'` is live: Quasar re-evaluates it when the OS preference changes, so
  // the browser chrome has to follow that too, not only explicit sets.
  watch(
    () => Dark.isActive,
    (isDark) => syncThemeChrome(isDark),
  )

  // A second tab changing the theme must not leave this one half-inverted:
  // localStorage is shared between tabs, the `body--dark` class is not.
  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return
    applyThemeMode(storedThemeMode() ?? 'auto')
  })
}

/**
 * @returns {{
 *   isDark: import('vue').ComputedRef<boolean>,
 *   mode: import('vue').ComputedRef<'light'|'dark'|'auto'>,
 *   isThemeTransitioning: import('vue').Ref<boolean>,
 *   setTheme: (mode: 'light'|'dark'|'auto', origin?: Event|Element|null) => void,
 *   toggleTheme: (origin?: Event|Element|null) => void,
 *   setThemeChrome: () => void,
 * }}
 */
export function useTheme() {
  return {
    isDark: computed(() => Dark.isActive),
    // `Dark.mode` is `true` / `false` / `'auto'`, so it is normalised back into
    // the vocabulary the rest of this module speaks.
    mode: computed(() => {
      if (Dark.mode === 'auto') return 'auto'
      return Dark.isActive ? 'dark' : 'light'
    }),
    isThemeTransitioning: themeTransitioning,
    setTheme(mode, origin) {
      changeThemeMode(mode, origin)
    },
    toggleTheme(origin) {
      changeThemeMode(effectiveIsDark() ? 'light' : 'dark', origin)
    },
    // For anything that paints outside the DOM tree and has to re-read the
    // tokens after a change (the ECharts canvases cannot read CSS at all).
    setThemeChrome() {
      syncThemeChrome(Dark.isActive)
    },
  }
}
