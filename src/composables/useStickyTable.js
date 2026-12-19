import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createDragScroll, resolveScrollport } from 'src/composables/utils/dragScroll'

/**
 * Shared horizontal-pan + detached-sticky-header behaviour for QTables.
 *
 * The header strip is rendered outside QTable (see StickyTableHead.vue) so
 * `position: sticky` can pin only the column headings to the viewport. This
 * composable owns the scroll mirror, drag-pan state and resize observation.
 *
 * @param {() => Array<unknown>} watchSources reactive values that change the grid
 */
export function useStickyTable(watchSources = () => []) {
  const scrollEl = ref(null)

  const { dragging, onPointerDown, onPointerMove, onPointerUp, onPointerCancel } = createDragScroll(
    () => scrollEl.value,
  )

  const SCROLL_IDLE_MS = 500
  const scrolling = ref(false)
  let scrollIdleTimer = null
  const headerScrollLeft = ref(0)
  const pannable = ref(false)

  function onScroll() {
    const box = resolveScrollport(scrollEl.value)
    headerScrollLeft.value = box?.scrollLeft ?? 0
    scrolling.value = true
    clearTimeout(scrollIdleTimer)
    scrollIdleTimer = setTimeout(() => {
      scrolling.value = false
    }, SCROLL_IDLE_MS)
  }

  function measurePannable() {
    const box = resolveScrollport(scrollEl.value)
    if (!box) {
      pannable.value = false
      headerScrollLeft.value = 0
      return
    }
    pannable.value = box.scrollWidth > box.clientWidth
    // A resize or rail collapse can clamp scrollLeft without firing a scroll;
    // re-sync the strip so it never drifts from the body.
    headerScrollLeft.value = box.scrollLeft
  }

  let scrollResizeObserver = null

  function observeScrollport() {
    const box = resolveScrollport(scrollEl.value)
    if (typeof ResizeObserver === 'undefined' || !box) return
    if (scrollResizeObserver) scrollResizeObserver.disconnect()
    scrollResizeObserver = new ResizeObserver(measurePannable)
    scrollResizeObserver.observe(box)
    if (box.parentElement) scrollResizeObserver.observe(box.parentElement)
    measurePannable()
  }

  onMounted(() => {
    nextTick(observeScrollport)
    window.addEventListener('resize', measurePannable)
  })

  watch(
    watchSources,
    async () => {
      await nextTick()
      observeScrollport()
    },
    { deep: false },
  )

  onBeforeUnmount(() => {
    clearTimeout(scrollIdleTimer)
    window.removeEventListener('resize', measurePannable)
    if (scrollResizeObserver) scrollResizeObserver.disconnect()
  })

  return {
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
  }
}

/**
 * Gives every column matching `style`/`headerStyle` proportional percentages
 * derived from its `width` weight, so a detached header grid and a fixed-layout
 * QTable body keep their columns aligned at every panel width.
 *
 * @param {Array<object>} cols QTable column descriptors with numeric `width`
 * @param {number} reservePx width reserved for a leading fixed column (checkbox,
 *   expander) rendered outside the descriptor list
 */
export function withFluidColumnWidths(cols, reservePx = 0) {
  // `reservePx` is kept for callers that also carry the leading fixed column
  // (`SELECT_WIDTH` styles it directly), but the percentage itself stays a
  // plain percentage in both cases: a `calc((100% - Npx) * frac)` width is
  // treated as invalid/auto by Chrome's fixed table layout and collapses every
  // column to an equal share instead of the proportion given here.
  void reservePx
  const totalWeight = cols.reduce((total, col) => total + (col.width ?? 1), 0)
  for (const col of cols) {
    const fraction = (col.width ?? 1) / totalWeight
    const pct = `${(fraction * 100).toFixed(3)}%`
    col.style = `width: ${pct}`
    col.headerStyle = `width: ${pct}`
  }
  return cols
}

/** Numeric minimum/weight for one column, in pixels. */
function columnMinimum(col) {
  const value = Number(col.minWidth ?? col.width ?? 1)
  return Number.isFinite(value) && value > 0 ? value : 1
}

/**
 * Sum of every column's minimum width plus any reserved leading column. Use as
 * the grid's `min-width` floor so a fluid percentage grid cannot shrink below
 * the width its content needs.
 *
 * @param {Array<object>} cols column descriptors with numeric `minWidth`/`width`
 * @param {number} reservePx width reserved for a leading fixed column
 * @returns {number} the grid floor in pixels
 */
export function columnGridFloor(cols, reservePx = 0) {
  return cols.reduce((floor, col) => floor + columnMinimum(col), reservePx)
}

/**
 * Resolve every column's width from its numeric minimum (`minWidth ?? width`)
 * and return the grid floor: the sum of those minimums plus any reserved
 * leading column. Non-flex columns stay at their minimum width; the primary
 * column (first by default, or `flexName`) gets `width: auto` so all spare
 * table width goes to it instead of inflating every column. Columns are mutated
 * in place so one definition array drives the QTable, header and skeleton.
 *
 * @param {Array<object>} cols column descriptors with numeric `minWidth`/`width`
 * @param {number} reservePx width reserved for a leading fixed column
 * @param {string|null} flexName optional column name to absorb extra width
 * @returns {number} the grid floor in pixels
 */
export function resolveFluidColumns(cols, reservePx = 0, flexName = null) {
  let flexIndex = flexName == null ? 0 : cols.findIndex((col) => col.name === flexName)
  if (flexIndex < 0) flexIndex = 0
  let floor = reservePx
  cols.forEach((col, index) => {
    const min = columnMinimum(col)
    floor += min
    if (index === flexIndex) {
      col.flex = true
      col.style = 'width: auto'
      col.headerStyle = 'width: auto'
    } else {
      col.flex = false
      col.style = `width: ${min}px`
      col.headerStyle = `width: ${min}px`
    }
  })
  return floor
}
