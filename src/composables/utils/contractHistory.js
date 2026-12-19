/**
 * Contract audit-log rows, as the audit page reads them.
 *
 * `GET /audit/contracts/history/` answers the newer audit-log family (the same
 * family attendance belongs to) with one `EmploymentContractAuditLog` entry per
 * saved change to somebody's contract:
 *
 *   { id, contract, contract_ref, employee_id, employee_name, company, user,
 *     updater_name, action, action_display, reason, changes, details, pay_type,
 *     rate, start_date, end_date, is_enabled, is_primary, ip_address, created_at,
 *     updated_at }
 *
 * ── This is not the shift payload ─────────────────────────────────────────────
 * There is no before/after pair and no `shift_date`. The entry classifies itself:
 * `action` is `create` / `update` / `renew` / `terminate` and `action_display`
 * is the server's wording ("Contract Created", "Contract Renewed", …). It says
 * what moved through `changes`, a field-level diff written `{ field: { from, to } }`,
 * and says why through `reason` (a machine-readable code, e.g. `employee_terminated`).
 *
 * So the row is built from the shared shape in `auditRows.js` with its readers
 * replaced: the change comes from `action`, the move from `changes` (falling back
 * to the reason when the diff is empty), the recorded stamp from `created_at`, and
 * the key from the real `id` this payload carries. Everything else about the row —
 * the person, the stamp's day and time split, the sort keys — is the shared reading.
 *
 * ── Two dates, two shapes ─────────────────────────────────────────────────────
 *   - `start_date` (and `end_date`) is a `format: date` calendar day — a bare
 *     `YYYY-MM-DD`, which `longLabel` reads as a day rather than as UTC midnight.
 *     It is the date the row is filed under: the date filter, the "Date" sort and
 *     the per-day grouping all use it. A row without one falls back to the local
 *     day of `created_at`, so an entry is never undated.
 *   - `created_at` is a true instant (ISO with a zone), so it is printed through
 *     `formatDateTime()`, which renders it in the reader's own timezone. It is the
 *     honest "Recorded" stamp: an audit entry is immutable, so the entry's own
 *     creation time is what the trail recorded, not `updated_at` — which arrives
 *     here as a pre-formatted display string, like its siblings on the other
 *     endpoints, and is left to the server's own formatting for nothing else.
 *
 * ── `changes` and `reason` ───────────────────────────────────────────────────
 * `changes` is the field-level diff: `{ field: { from, to } }` (the documented
 * shape; a value without the pair is rendered as-is). Read as one move line —
 * every changed field joined with `·` in payload order, each as `Field: from → to`
 * — because the row's move cell has room for one line and the first changed field
 * is rarely the only one that moved. A change whose diff is empty falls back to
 * the reason (humanised, or `details` when both are blank), so a create or a
 * termination still says something rather than rendering the empty-move label.
 *
 * The vocabulary itself — the chip labels, the filter options, the column names —
 * lives in `composables/utils/auditSources.js`, like every other source's.
 */

import { formatDateTime } from 'src/composables/utils/format'
import { AUDIT_SORTS, buildAuditEntry, instantDay, searchText, text } from 'src/composables/utils/auditRows'
import { auditSource } from 'src/composables/utils/auditSources'

const SOURCE = auditSource('contracts')

/**
 * The payload's action to this source's change-kind key.
 *
 * The enum is lower-cased (`create` / `update` / `renew` / `terminate`); the
 * lookup upper-cases it so a backend that serialises the enum in upper case
 * still lands on the same chip.
 */
const ACTION_KINDS = {
  CREATE: 'created',
  UPDATE: 'updated',
  RENEW: 'renewed',
  TERMINATE: 'terminated',
}

/** `employee_terminated` → "Employee terminated". */
function humanise(value) {
  const raw = text(value)
  if (!raw) return ''
  return raw.replace(/[_-]+/g, ' ').replace(/^./, (character) => character.toUpperCase())
}

/**
 * How this entry reads.
 *
 * The server names every action it can produce and sends the label with it
 * (`action_display`); this only maps the four the app can colour. An action the
 * enum grows beyond them still renders — neutral tone, falling back to the
 * server's own label — because hiding a recorded change is the worse failure.
 */
export function contractActionKind(entry) {
  const key = ACTION_KINDS[text(entry?.action).toUpperCase()]
  if (key) return SOURCE.changeKinds[key]
  return {
    ...SOURCE.changeKinds.other,
    label: text(entry?.action_display) || humanise(entry?.action) || SOURCE.changeKinds.other.label,
  }
}

/** One side of a diff pair, never printing an object's guts or a bare null. */
function diffValue(value) {
  if (value == null || value === '') return '—'
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return String(value).trim()
}

/** `is_enabled` / `pay_type` / `rate` → "Is enabled", "Pay type", "Rate". */
function fieldLabel(field) {
  return humanise(field)
}

/**
 * `changes` as one readable move line, or '' when there is nothing to show.
 *
 * The documented shape is `{ field: { from, to } }`; an entry that only carries
 * the new value (`{ field: value }`) renders as the value, since the absence of
 * `from` is a first write rather than a missing side. A `to` of `null`/`''` is
 * the `—` the record ended up without that value, not silence.
 */
export function contractChangeSummary(entry) {
  const changes = entry?.changes
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return ''

  const parts = Object.entries(changes)
    .map(([field, value]) => {
      const label = fieldLabel(field)
      if (value && typeof value === 'object' && ('from' in value || 'to' in value)) {
        return `${label}: ${diffValue(value.from)} → ${diffValue(value.to)}`
      }
      const rendered = diffValue(value)
      return rendered ? `${label}: ${rendered}` : ''
    })
    .filter(Boolean)

  return parts.join(' · ')
}

/**
 * The value before and after the change: `previousValue` / `newValue`.
 *
 * Both halves come from the same summary so the arrow cell can draw them apart.
 * When the diff is empty the reason (or `details`) is the "to" side and the
 * "from" is empty — a create has nothing before it, and a lone note is not
 * formatted as a `from → to` pair when there is no pair.
 */
function readMove(entry) {
  const summary = contractChangeSummary(entry)
  if (summary) {
    const previous = Object.entries(entry?.changes || {})
      .map(([field, value]) =>
        value && typeof value === 'object' && 'from' in value
          ? `${fieldLabel(field)}: ${diffValue(value.from)}`
          : '',
      )
      .filter(Boolean)
      .join(' · ')
    const next = Object.entries(entry?.changes || {})
      .map(([field, value]) => {
        if (value && typeof value === 'object' && 'to' in value) {
          return `${fieldLabel(field)}: ${diffValue(value.to)}`
        }
        return `${fieldLabel(field)}: ${diffValue(value)}`
      })
      .filter(Boolean)
      .join(' · ')
    return { previous, next }
  }

  // No diff: the reason says what happened, `details` is the fallback.
  const fallback = text(entry?.reason)
    ? humanise(entry?.reason)
    : typeof entry?.details === 'string'
      ? entry.details.trim()
      : ''
  return { previous: '', next: fallback }
}

/**
 * One payload entry to the contract row both renderers read.
 *
 * @see buildAuditEntry for the shared row shape and the traps in the payload.
 */
export function normaliseContractEntry(entry, index = 0) {
  const id = entry?.id
  const createdAt = text(entry?.created_at)
  const startDate = text(entry?.start_date)
  // The day the row is filed under: the contract's own start date (a calendar
  // day, `YYYY-MM-DD`) when it has one, else `created_at`'s local day so no entry
  // is undated and the date span still reaches it.
  const dateValue = startDate || instantDay(createdAt)
  const move = readMove(entry)

  return {
    ...buildAuditEntry(entry, index, {
      kinds: SOURCE.changeKinds,
      // The payload classifies itself, so the chip comes from `action`.
      readChange: () => contractActionKind(entry),
      // `start_date` is a real calendar day; `created_at` is a fallback day.
      readDate: () => dateValue,
      // A true instant, so it goes through the app's instant formatter. The
      // shared builder then splits the result into the day and the clock time.
      readStamp: () => formatDateTime(createdAt),
      // The real id, stable across refetches. The composed fallback covers a
      // payload that omitted it.
      readKey: () =>
        id != null
          ? `contract:${id}`
          : `${dateValue}|${text(entry?.employee_name)}|${createdAt}|${index}`,
      readPrevious: () => move.previous,
      readNext: () => move.next,
    }),
    employeeId: text(entry?.employee_id),
    contractRef: text(entry?.contract_ref),
    action: text(entry?.action),
    actionLabel: text(entry?.action_display) || humanise(entry?.action),
    reason: text(entry?.reason),
    reasonLabel: entry?.reason ? humanise(entry?.reason) : '',
    changeSummary: contractChangeSummary(entry),
    startDate,
    endDate: text(entry?.end_date),
  }
}

/** The whole response to rows, in the order the server sent them. */
export function normaliseContractHistory(entries) {
  return (Array.isArray(entries) ? entries : []).map(normaliseContractEntry)
}

/**
 * Does this row match what was typed?
 *
 * The shared haystack covers the person, the editor, both halves of the move and
 * the day the row is filed under. A contract row adds the action's wording (the
 * chip can read "Terminated" while the server's label is "Contract Terminated")
 * and the reason code, so "renew", "terminated" and "employee_terminated" all
 * find the rows they name.
 *
 * @param {object} row   a normalised row
 * @param {string} term  already lowercased and trimmed by the caller
 */
export function matchesContractSearch(row, term) {
  if (!term) return true
  const haystack = [
    searchText(row),
    row.change?.label,
    row.actionLabel,
    row.reason,
    row.reasonLabel,
    row.changeSummary,
    row.contractRef,
  ]
    .filter(Boolean)
    .join(' ')
  return haystack.toLowerCase().includes(term)
}

/**
 * Sort comparators, keyed by the toolbar's sort options.
 *
 * Identical to the shift source's by construction — both re-export `AUDIT_SORTS`
 * from `auditRows.js` — and kept under a per-source name so a contract-only sort
 * option has an obvious place to go without either source growing a boolean
 * parameter. Every comparator falls back to the server's index so unorderable
 * pairs hold a stable position.
 */
export const CONTRACT_SORTS = AUDIT_SORTS
