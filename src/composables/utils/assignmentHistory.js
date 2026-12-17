/**
 * Shift-assignment history rows, as the audit page reads them.
 *
 * `GET /audit/assignment/history/` answers with one entry per saved change to a
 * person's shift on a day:
 *
 *   { updater_name, employee_name, shift_date, new_shift, previous_shift,
 *     updated_at }
 *
 * Everything the page shows is derived here rather than in the table, because
 * the table and the card list at 1024px and below render the same rows and must agree
 * on what each one *says* — which of the two shift names is current, whether the
 * row is an assignment or a removal, and how it sorts. Two renderers deriving
 * that separately is how one change ends up labelled "Reassigned" in the table
 * and "Assigned" in the cards.
 *
 * The readings themselves — stamp parsing, the row shape, the change
 * classification, the roster scoping — live in `composables/utils/auditRows.js`,
 * shared with the contract source. What is left here is the shift vocabulary and
 * the comparators; what is in `composables/utils/auditSources.js` is the wording
 * the renderers show.
 *
 * Re-exports the shared primitives, so a caller that only cares about shifts does
 * not have to know there is a second source.
 */

import { AUDIT_SORTS, buildAuditEntry, searchText } from 'src/composables/utils/auditRows'
import { auditSource, changeKind } from 'src/composables/utils/auditSources'

const SOURCE = auditSource('shifts')

/**
 * Re-exported so a caller that only cares about shifts does not have to know
 * there is a second source. `chipClass` is read by both renderers, and the
 * stamp helpers and the roster scoping are the payload readings this module's
 * header describes.
 */
export {
  chipClass,
  scopeEntriesToRoster,
  splitStamp,
  stampToMs,
} from 'src/composables/utils/auditRows'

/**
 * One payload entry to the shift row both renderers read.
 *
 * The field reads are explicit rather than defaulted, so a reader can see which
 * payload key backs each neutral row key. See `buildAuditEntry`.
 */
export function normaliseAssignmentEntry(entry, index = 0) {
  return buildAuditEntry(entry, index, {
    kinds: SOURCE.changeKinds,
    readPrevious: (e) => readShift(e?.previous_shift),
    readNext: (e) => readShift(e?.new_shift),
    readDate: (e) => readShift(e?.shift_date),
  })
}

function readShift(value) {
  if (value == null) return ''
  return typeof value === 'string' ? value.trim() : String(value).trim()
}

/** The whole response to rows, in the order the server sent them. */
export function normaliseAssignmentHistory(entries) {
  return (Array.isArray(entries) ? entries : []).map(normaliseAssignmentEntry)
}

/**
 * Does this row match what was typed?
 *
 * @param {object} row   a normalised row
 * @param {string} term  already lowercased and trimmed by the caller
 */
export function matchesSearch(row, term) {
  if (!term) return true
  return searchText(row).toLowerCase().includes(term)
}

/**
 * Sort comparators, keyed by the toolbar's sort options.
 *
 * The comparators themselves live in `auditRows.js` (`AUDIT_SORTS`), shared with
 * every other source on the page: the endpoints order the same way, and a copy
 * per source was one tiebreaker away from two tabs disagreeing about equal rows.
 * The `date` option orders by the day the entry concerns, which is a shift date
 * here and something else on another source — the label comes from
 * `auditSources.js`, where each source can say what its own day means.
 */
export const SORTS = AUDIT_SORTS

/** Re-exported so a consumer of the shift source can classify without reaching
 *  for the descriptor itself. */
export { changeKind }
