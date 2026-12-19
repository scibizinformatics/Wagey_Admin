import { computed } from 'vue'
import { useQuasar } from 'quasar'

/**
 * The console's tablet edge, inclusive.
 *
 * Quasar's `$q.screen.lt.md` is true only strictly below 1024px, so a 1024px-wide
 * tablet (iPad landscape, a Surface standing upright) landed on the desktop branch:
 * the full rail took a large slice of the viewport and the tables were handed roughly
 * 760px to fit in. The product's tablet layout — card lists instead of tables,
 * compact toolbars, a collapsible rail — starts one pixel earlier, so the edge
 * lives here as a single number instead of being repeated as `lt.md` in every
 * component.
 *
 * CSS cannot read this constant. Its media queries are `max-width: 1024px` and
 * have to stay in step by hand; both sides mean "tablet at 1024 and below,
 * desktop from 1025".
 */
export const TABLET_MAX_WIDTH = 1024

/** True at tablet width and below, including exactly 1024px. */
export function useIsTablet() {
  const $q = useQuasar()
  return computed(() => $q.screen.width <= TABLET_MAX_WIDTH)
}
