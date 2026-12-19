/**
 * Fit-to-content width for an employee column.
 *
 * Every staff table renders the employee's name on one line (`white-space:
 * nowrap`) inside a fixed-layout QTable whose column floor was a hardcoded
 * guess (220–240px). A long name — "Ma. Anjorie Aiezza Garduce", "Maria
 * Christine Joy Guimbaolit" with a chip beside it — is wider than the guess,
 * and because cells do not clip, it spills over the neighbouring column.
 *
 * A fixed layout cannot size a column from its content, and the detached
 * sticky header mirrors the body's column widths, so the floor has to be
 * computed in JS. This module measures the widest name in the current row set
 * with the page's real font and adds the cell's own chrome (avatar, gap,
 * padding, secondary line, optional icon). It returns a *floor*: the hardcoded
 * minimum stays as the baseline and measurement can only raise it.
 *
 * The measurement primitives live in `textColumn.js`; this file keeps the
 * employee-specific floor (avatar, role chip, secondary lines) and re-exports
 * the shared constants for existing importers.
 */

import {
  NAME_FONT,
  NAME_FONT_STRONG,
  SUB_FONT,
  EMAIL_FONT,
  SAFETY,
  longestIn,
  measureTextWidth,
  textColumnFloor,
} from './textColumn.js'

export { NAME_FONT, NAME_FONT_STRONG, SUB_FONT, EMAIL_FONT, measureTextWidth, textColumnFloor }

/**
 * Floor for an employee column, in pixels.
 *
 * @param {Array<string>} names every rendered name in the column (current rows)
 * @param {object} [options]
 * @param {number} [options.base] hardcoded minimum to keep as the floor
 * @param {boolean} [options.strong] name is weight 600 (Employees)
 * @param {number} [options.avatar] avatar diameter; 0 for tables without one
 * @param {number} [options.gap] gap between avatar and text
 * @param {number} [options.pad] horizontal cell padding (left + right)
 * @param {Array<string>} [options.sub] secondary line under the name (role, dept…)
 * @param {Array<string>} [options.extra] text beside the name on the same line (chip, role)
 * @param {number} [options.extraWidth] fixed-width extras beside the name (icons, gaps)
 * @param {Array<string>} [options.line] wider secondary line stacked below (email)
 * @returns {number}
 */
export function employeeColumnFloor(names, options = {}) {
  const {
    base = 0,
    strong = false,
    avatar = 0,
    gap = 10,
    pad = 24,
    sub = [],
    extra = [],
    extraWidth = 0,
    line = [],
  } = options

  const nameFont = strong ? NAME_FONT_STRONG : NAME_FONT
  const nameWidth = longestIn(names, nameFont)
  const subWidth = longestIn(sub, SUB_FONT)
  const extraTextWidth = longestIn(extra, SUB_FONT)
  const lineWidth = longestIn(line, EMAIL_FONT)

  const inline = nameWidth + (extraTextWidth ? extraTextWidth + extraWidth : 0)
  const textBlock = Math.max(inline, subWidth, lineWidth)
  const chrome = (avatar ? avatar + gap : 0) + pad + SAFETY
  const measured = Math.ceil(textBlock + chrome)

  return Math.max(base, measured)
}
