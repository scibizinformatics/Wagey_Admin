/**
 * Fit-to-content width for table columns that render free text on one line.
 *
 * Every staff table renders cell text on one line (`white-space: nowrap`) inside
 * a fixed-layout QTable whose column floor is a hardcoded guess. A value wider
 * than that guess does not clip — it paints over the next column — and because
 * a fixed layout cannot size a column from its content, the floor has to be
 * computed in JS. This module measures the widest value in a column with the
 * page's real font and adds the cell's own chrome (padding, leading avatar,
 * optional fixed extras). It returns a *floor*: the hardcoded minimum stays as
 * the baseline and measurement can only raise it.
 *
 * `employeeColumn.js` builds its employee-specific floor on top of these
 * primitives; the request tables use `textColumnFloor` directly for reasons,
 * notes and status annotations.
 */

export const NAME_FONT = '500 13px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
export const NAME_FONT_STRONG = '600 13px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
export const SUB_FONT = '400 11.5px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
export const EMAIL_FONT = '400 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
/** Body note text: `.note` and `.status-note` in requestGrid.css are 12px / 11px. */
export const NOTE_FONT = '400 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
export const META_FONT = '400 11px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

/**
 * Tracking the dashboard tokens apply to every label (`--dash-tracking` is
 * `-0.012em` on the 13px size). Canvas does not read it from the element, so it
 * is added to the measured width to match what the browser paints.
 */
const TRACKING = -0.012

/** Small slack so sub-pixel rounding never leaves the last glyph at the edge. */
export const SAFETY = 4

let canvasContext = null

function context() {
  if (canvasContext) return canvasContext
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvasContext = canvas.getContext('2d')
  return canvasContext
}

/**
 * Width in pixels of `text` set in `font` (CSS shorthand: `[weight] [size] [family]`).
 * Returns 0 outside the browser or for empty text.
 */
export function measureTextWidth(text, font) {
  const value = String(text ?? '')
  if (!value) return 0
  const ctx = context()
  if (!ctx) return 0
  ctx.font = font
  const size = parseFloat(String(font).match(/(\d+(?:\.\d+)?)px/)?.[1] || '13')
  return ctx.measureText(value).width + TRACKING * size * value.length
}

/** Widest measured width among `values` set in `font`. Exported for callers that combine fonts. */
export function longestIn(values, font) {
  let best = 0
  for (const value of values || []) {
    const text = value == null ? '' : String(value)
    if (!text) continue
    const width = measureTextWidth(text, font)
    if (width > best) best = width
  }
  return best
}

/**
 * Floor for a column whose content is one line of text, in pixels.
 *
 * @param {Array<string>} values every rendered value in the column (current rows)
 * @param {object} [options]
 * @param {number} [options.base] hardcoded minimum to keep as the floor
 * @param {string} [options.font] CSS font shorthand the text is painted with
 * @param {number} [options.avatar] leading avatar diameter; 0 for none
 * @param {number} [options.gap] gap between avatar and text
 * @param {number} [options.pad] horizontal cell padding (left + right)
 * @param {number} [options.extraWidth] fixed-width extras beside the text (chip padding, gaps)
 * @param {Array<string>} [options.stack] wider secondary line stacked below the main value
 * @param {number} [options.max] ceiling: cap the measured width so one outlier row
 *   cannot blow the column out. The cell must clamp its text with an ellipsis
 *   (the full value stays in its `title`) when this is set.
 * @returns {number}
 */
export function textColumnFloor(values, options = {}) {
  const {
    base = 0,
    font = NOTE_FONT,
    avatar = 0,
    gap = 10,
    pad = 24,
    extraWidth = 0,
    stack = [],
    max = Infinity,
  } = options

  const textWidth = longestIn(values, font)
  const stackWidth = longestIn(stack, font)
  const chrome = (avatar ? avatar + gap : 0) + extraWidth + pad + SAFETY
  const measured = Math.max(textWidth, stackWidth) + chrome

  if (measured <= 0) return base
  return Math.min(max, Math.max(base, Math.ceil(measured)))
}
