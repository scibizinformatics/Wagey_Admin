import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

/**
 * Tracks the active element inside a positioned container and publishes its
 * rectangle as CSS custom properties for a moving indicator.
 *
 * The indicator itself stays a sibling behind the controls, so focus, pointer
 * targets, and ARIA state remain on the real elements. Measurements are in the
 * container's scroll-content coordinates, which lets the indicator live inside
 * a scrolling strip and travel with its buttons.
 *
 * @param {import('vue').Ref<HTMLElement|null>} containerRef
 * @param {object} options
 * @param {string} options.selector - matches the active child, e.g. `.is-active`
 * @param {Array} [options.watchSources] - refs/getters whose changes move the active child
 */
export function useActiveIndicator(containerRef, { selector, watchSources = [] } = {}) {
  const ready = ref(false)
  const style = reactive({
    '--indicator-x': '0px',
    '--indicator-y': '0px',
    '--indicator-width': '0px',
    '--indicator-height': '0px',
    '--indicator-opacity': '0',
  })

  let observer = null
  let observedContainer = null
  let observedActive = null
  let frame = 0
  let disposed = false
  let mounted = false

  function round(value) {
    return Math.round(value * 100) / 100
  }

  function queryActive() {
    const container = containerRef.value
    if (!container || !selector) return null
    return container.querySelector(selector)
  }

  function ensureObserver() {
    if (observer || typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(() => schedule())
  }

  function observeContainer() {
    const container = containerRef.value
    ensureObserver()
    if (!observer || observedContainer === container) return
    if (observedContainer) observer.unobserve(observedContainer)
    observedContainer = container
    if (container) observer.observe(container)
  }

  function observeActive(active) {
    if (observedActive === active) return
    if (observer && observedActive) observer.unobserve(observedActive)
    observedActive = active
    if (observer && active) observer.observe(active)
  }

  function hide() {
    style['--indicator-opacity'] = '0'
  }

  function measure() {
    frame = 0
    if (disposed) return

    const container = containerRef.value
    const active = queryActive()
    if (!container || !active) {
      hide()
      return
    }

    const containerRect = container.getBoundingClientRect()
    const activeRect = active.getBoundingClientRect()
    if (!activeRect.width || !activeRect.height) {
      hide()
      return
    }

    const x =
      activeRect.left - containerRect.left - container.clientLeft + container.scrollLeft
    const y = activeRect.top - containerRect.top - container.clientTop + container.scrollTop

    style['--indicator-x'] = `${round(x)}px`
    style['--indicator-y'] = `${round(y)}px`
    style['--indicator-width'] = `${round(activeRect.width)}px`
    style['--indicator-height'] = `${round(activeRect.height)}px`
    style['--indicator-opacity'] = '1'

    observeActive(active)

    // Enable transitions only after the first valid rectangle has painted, so
    // the indicator cannot fly in from 0,0 on mount.
    if (!ready.value) {
      nextTick(() => {
        if (disposed || !mounted) return
        requestAnimationFrame(() => {
          if (!disposed && mounted) ready.value = true
        })
      })
    }
  }

  function schedule() {
    if (disposed || frame) return
    frame = requestAnimationFrame(measure)
  }

  function refresh() {
    schedule()
  }

  if (watchSources.length) {
    watch(watchSources, () => schedule(), { flush: 'post' })
  }

  watch(
    containerRef,
    (next, previous) => {
      if (previous && observer) observer.unobserve(previous)
      observedContainer = null
      observedActive = null
      ready.value = false
      hide()
      if (next) {
        observeContainer()
        schedule()
      }
    },
    { flush: 'post' },
  )

  onMounted(() => {
    mounted = true
    observeContainer()
    schedule()
  })

  onBeforeUnmount(() => {
    disposed = true
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    if (observer) {
      observer.disconnect()
      observer = null
    }
    observedContainer = null
    observedActive = null
  })

  return { style, ready, refresh }
}
