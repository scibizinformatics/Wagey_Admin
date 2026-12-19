/**
 * Attendance audit-log rows, as the audit page reads them.
 *
 * `GET /audit/attendance/history/{company_id}/` answers the newer audit-log
 * family with one `AttendanceAuditLog` entry per action taken on an attendance
 * record:
 *
 *   { id, attendance, attendance_uuid, company, employee_id, employee_name,
 *     action, action_display, reason, reason_display, details, ip_address,
 *     shift_start_time, shift_end_time, actual_time_in, actual_time_out,
 *     updater_name, updated_at, created_at }
 *
 * ── This is the audit-log family, and it is not the shift payload ─────────────
 * There is no before/after pair and no `shift_date`. The entry classifies
 * itself — `action` is CREATE / UPDATE / DELETE / REJECTED / SYSTEM_ERROR — and
 * says why through `reason` / `reason_display`. So the row is built from the
 * shared shape in `auditRows.js` with the readers that differ replaced: the
 * change comes from `action`, the recorded stamp from `created_at` and the key
 * from the real `id` this payload carries. Everything else about the row — the
 * person, the stamp's day and time split, the sort keys, the avatar — is the
 * shared reading.
 *
 * ── The two stamps are different shapes and must stay that way ───────────────
 *   - `created_at` is a true instant (ISO with a zone), so it is printed through
 *     `formatDateTime()`, which renders it in the reader's own timezone and
 *     returns an unparseable value verbatim rather than blanking it. Its local
 *     day is what the page's date span filters on.
 *   - `updated_at` arrives already formatted for display. It is not read here:
 *     an audit entry is immutable, so `created_at` is the honest stamp and
 *     re-parsing a display string to get at the same moment would only add a
 *     timezone question.
 *
 * ── Times are wall-clock, not instants ───────────────────────────────────────
 * `shift_start_time` / `shift_end_time` are `format: time` and `actual_time_in`
 * / `actual_time_out` are display strings ("09:38:48 AM"), as on the per-record
 * updates endpoint the attendance dialog already reads. None of them may go
 * through an instant formatter: `clockLabel` trims seconds and leaves every
 * other shape alone.
 *
 * `details` is untyped in the schema — a string today, an object when the
 * backend records a diff — so `detailText` accepts both rather than printing
 * `[object Object]`. `ip_address` is deliberately not carried onto the row: no
 * renderer shows it, and the admin write log is where an address belongs.
 */

import { longLabel } from 'src/composables/utils/calendarDate'
import { formatDateTime } from 'src/composables/utils/format'
import {
  AUDIT_SORTS,
  buildAuditEntry,
  instantDay,
  searchText,
  text,
} from 'src/composables/utils/auditRows'
import { auditSource } from 'src/composables/utils/auditSources'

const SOURCE = auditSource('attendance')

/**
 * The payload's action to this source's change-kind key.
 *
 * `SYSTEM_ERROR` is shown as "System error" rather than "Failed": the entry was
 * written because a write failed, and on an audit screen that is the name the
 * reader is looking for.
 */
const ACTION_KINDS = {
  CREATE: 'created',
  UPDATE: 'updated',
  DELETE: 'removed',
  REJECTED: 'rejected',
  SYSTEM_ERROR: 'failed',
}

/** `cost_center_updated` → "Cost center updated". */
function humanise(value) {
  const raw = text(value)
  if (!raw) return ''
  return raw.replace(/[_-]+/g, ' ').replace(/^./, (character) => character.toUpperCase())
}

/**
 * How this entry reads.
 *
 * The server names every action it can produce and sends the label with it
 * (`action_display`); this only maps the five the app can colour. An action the
 * enum grows beyond them still renders — neutral tone, falling back to the
 * server's own label — because hiding a recorded change is the worse failure.
 */
export function actionKind(entry) {
  const key = ACTION_KINDS[text(entry?.action).toUpperCase()]
  if (key) return SOURCE.changeKinds[key]
  return {
    ...SOURCE.changeKinds.other,
    label: text(entry?.action_display) || SOURCE.changeKinds.other.label,
  }
}

/** The reason as the server words it, falling back to the raw code. */
export function reasonLabel(entry) {
  return text(entry?.reason_display) || humanise(entry?.reason)
}

/** One value inside `details`, rendered without ever printing an object's guts. */
function detailValue(value) {
  if (value == null) return ''
  if (typeof value === 'object') {
    // The documented field-level diff shape is `{ from, to }` — the same pair an
    // audit reader is looking for — so it reads as the move rather than as JSON.
    if ('from' in value || 'to' in value) {
      const before = value.from == null || value.from === '' ? '—' : String(value.from)
      const after = value.to == null || value.to === '' ? '—' : String(value.to)
      return `${before} → ${after}`
    }
    try {
      return JSON.stringify(value)
    } catch {
      // A circular structure is not worth losing the rest of the details over.
      return ''
    }
  }
  return String(value).trim()
}

/**
 * `details`, whatever shape it arrives in, as one readable line.
 *
 * A plain string is used as sent. An object — the payload's documented "any" —
 * becomes `Field: value · Field: value`, which is how a field-level diff reads,
 * rather than JSON braces in a table cell.
 */
export function detailText(details) {
  if (details == null || details === '') return ''
  if (typeof details === 'string') return details.trim()
  if (Array.isArray(details)) return details.map(detailText).filter(Boolean).join(' · ')
  if (typeof details === 'object') {
    return Object.entries(details)
      .map(([key, value]) => {
        const rendered = detailValue(value)
        return rendered ? `${humanise(key)}: ${rendered}` : ''
      })
      .filter(Boolean)
      .join(' · ')
  }
  return String(details).trim()
}

/**
 * Labelled facts inside `details`, and the flat string they came from.
 *
 * The backend composes `details` as runs — "Date: 2026-11-19 · Note: … ·
 * Reason: reassignment · Source: …" — so printing it verbatim put `Key:`
 * prefixes, an ISO date and a reason repeated in the same cell, then clamped the
 * tail. Parsed once here, both renderers can print the values under their own
 * labels instead.
 *
 * ── Rules worth knowing ──────────────────────────────────────────────────────
 *   - `date` is labelled **Attendance date**, not "Date": the row already shows
 *     when the entry was *recorded* (its `created_at`), and two unlabelled dates
 *     in one row is the ambiguity this cell exists to remove.
 *   - The `Reason:` run is dropped when it says the same thing as the row's own
 *     reason — the cell already carries that as its heading. A `Reason:` that
 *     disagrees is kept, because then it is news. `raw` still holds the original
 *     string for the hover title.
 *   - A run with no `Key:` continues the value before it rather than becoming a
 *     fact with an invented label, and a value containing `·` keeps its place
 *     because only the leading `Key:` form starts a new fact.
 *   - Anything that is not key/value at all becomes a single `note` fact, so a
 *     plain sentence still renders.
 *
 * @param {*}      details the payload's untyped `details` field
 * @param {object} [entry] the raw entry, for its own reason to compare against
 * @returns {{ facts: Array<{key: string, label: string, value: string}>, raw: string }}
 */
export function parseDetails(details, entry = {}) {
  const raw = detailText(details)
  const rowReason = comparable(entry?.reason)
  const rowReasonLabel = comparable(reasonLabel(entry))

  const facts = factsFromValue(details).filter((fact) => {
    if (fact.key !== 'reason') return true
    const value = comparable(fact.value)
    return !(value && (value === rowReason || value === rowReasonLabel))
  })

  return { facts, raw }
}

/** Labels for the facts the payload documents. Unknown keys get their own name. */
const FACT_LABELS = {
  date: 'Attendance date',
  note: 'Note',
  source: 'Source',
  reason: 'Reason',
}

function factKey(key) {
  return text(key)
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

function factLabel(key) {
  return FACT_LABELS[factKey(key)] || humanise(key)
}

/** `Key: value` — the form each run of `details` starts with. */
const DETAIL_RUN = /^([A-Za-z][A-Za-z0-9 _-]{0,30}):\s*(.+)$/

function factsFromString(value) {
  const segments = value
    .split(/\s*(?:·|\n|\|)\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean)

  const facts = []
  for (const segment of segments) {
    const match = segment.match(DETAIL_RUN)
    if (match) {
      facts.push({
        key: factKey(match[1]),
        label: factLabel(match[1]),
        value: match[2].trim(),
      })
      continue
    }

    const previous = facts[facts.length - 1]
    if (previous) previous.value = `${previous.value} · ${segment}`
    else facts.push({ key: 'note', label: factLabel('note'), value: segment })
  }
  return facts
}

function factsFromValue(details) {
  if (details == null || details === '') return []
  if (typeof details === 'string') return factsFromString(details.trim())
  if (Array.isArray(details)) return details.flatMap((item) => factsFromValue(item))
  if (typeof details === 'object') {
    return Object.entries(details)
      .map(([key, value]) => ({
        key: factKey(key),
        label: factLabel(key),
        value: detailValue(value),
      }))
      .filter((fact) => Boolean(fact.value))
  }
  return [{ key: 'note', label: factLabel('note'), value: String(details).trim() }]
}

/** Loose comparison — case and punctuation are not what makes two reasons differ. */
function comparable(value) {
  return text(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// The leading calendar day of a `Date:` value, if it carries one: a bare
// `YYYY-MM-DD`, or the first ten characters of an ISO timestamp.
const ISO_DAY = /^(\d{4}-\d{2}-\d{2})(?=$|[T\s])/

function leadingIsoDay(value) {
  const match = text(value).match(ISO_DAY)
  return match ? match[1] : ''
}

/**
 * One line for the reason cell's second row: the attendance date, then every
 * other fact the payload carried, in the order it carried them.
 *
 * `Source:` is left out — it is a tooltip/card fact on a desktop row — and a
 * `Reason:` that survived parsing (i.e. one that disagrees with the row's own
 * reason) is left out too, because it would read as a second, contradicting
 * note. The raw string is only the fallback for a payload with no structured
 * runs at all.
 */
export function reasonSummary(row) {
  const facts = row?.detailFacts || []
  const parts = [
    text(row?.detailDateLabel),
    ...facts
      .filter((fact) => !['date', 'source', 'reason'].includes(fact.key))
      .map((fact) => fact.value),
  ].filter(Boolean)

  if (parts.length) return parts.join(' · ')
  return text(row?.details)
}

// "09:38:48 AM" — the shape `actual_time_in` arrives in.
const CLOCK_12 = /^(\d{1,2}:\d{2}):\d{2}(?:\.\d+)?\s*([AP]\.?M\.?)?$/i

// "08:00:00", "08:00:00.419000", and the "05:17:03.419Z" the docs example shows
// for a `format: time` field. A wall-clock time, however it was serialised.
const CLOCK_24 = /^(\d{1,2}:\d{2})(?::\d{2})?(?:\.\d+)?Z?$/i

/**
 * A clock time at the precision the table shows, or the value as given.
 *
 * Display-only: seconds are noise beside a shift window, and nothing on the
 * write path ever reads this. A string that is not a clock time at all comes
 * back untouched, so an unexpected shape prints as itself instead of vanishing.
 */
export function clockLabel(value) {
  const raw = text(value)
  if (!raw) return ''

  const twelve = raw.match(CLOCK_12)
  if (twelve) {
    const suffix = (twelve[2] || '').replace(/\./g, '').toUpperCase()
    return suffix ? `${twelve[1]} ${suffix}` : twelve[1]
  }

  const twentyFour = raw.match(CLOCK_24)
  if (twentyFour) return twentyFour[1]

  return raw
}

/**
 * One payload entry to the attendance row both renderers read.
 *
 * @see buildAuditEntry for the shared row shape and the traps in the payload.
 */
export function normaliseAttendanceEntry(entry, index = 0) {
  // `created_at`'s local day — see `instantDay`, shared with the payroll-transfer
  // source, which files entries the same way from its own true instant.
  const day = instantDay(entry?.created_at)
  const id = entry?.id
  const label = reasonLabel(entry)

  // Parsed once here rather than in each renderer: the table, the card and the
  // search haystack must read the same facts, and two parsers is how one of
  // them starts printing `Date: 2026-11-19` again.
  const parsed = parseDetails(entry?.details, entry)
  const dateFact = parsed.facts.find((fact) => fact.key === 'date')
  const isoDay = dateFact ? leadingIsoDay(dateFact.value) : ''
  const dateLabel = dateFact ? (isoDay ? longLabel(isoDay) : dateFact.value) : ''
  const facts = parsed.facts.map((fact) =>
    fact === dateFact && dateLabel ? { ...fact, value: dateLabel } : fact,
  )
  const noteFact = facts.find((fact) => fact.key === 'note')
  const sourceFact = facts.find((fact) => fact.key === 'source')

  return {
    ...buildAuditEntry(entry, index, {
      kinds: SOURCE.changeKinds,
      readChange: () => actionKind(entry),
      readDate: () => day,
      // A true instant, so it goes through the app's instant formatter. The
      // shared builder then splits the result into the day and the clock time.
      readStamp: () => formatDateTime(entry?.created_at),
      // This payload is the one with a real id, so the key is the id and stays
      // stable across refetches. The composed fallback covers a payload that
      // omitted it.
      readKey: () =>
        id != null
          ? `attendance:${id}`
          : `${day}|${text(entry?.employee_name)}|${text(entry?.created_at)}|${index}`,
    }),
    action: text(entry?.action),
    actionLabel: text(entry?.action_display) || humanise(entry?.action),
    reason: text(entry?.reason),
    reasonLabel: label,
    // `details` stays the flat string: it is the search haystack and the hover
    // title. The structured readings below are what the cells render.
    details: parsed.raw,
    detailFacts: facts,
    detailDate: isoDay,
    detailDateLabel: dateLabel,
    detailNote: noteFact?.value || '',
    detailSource: sourceFact?.value || '',
    timeIn: clockLabel(entry?.actual_time_in),
    timeOut: clockLabel(entry?.actual_time_out),
    shiftStart: clockLabel(entry?.shift_start_time),
    shiftEnd: clockLabel(entry?.shift_end_time),
    // Kept for a future link from another page; no renderer shows them today.
    attendanceUuid: text(entry?.attendance_uuid),
    employeeId: text(entry?.employee_id),
  }
}

/** The whole response to rows, in the order the server sent them. */
export function normaliseAttendanceHistory(entries) {
  return (Array.isArray(entries) ? entries : []).map(normaliseAttendanceEntry)
}

/**
 * Does this row match what was typed?
 *
 * The shared haystack already covers the person, the editor, the day and the
 * derived values (empty here); the reason, the details and the times are what
 * this source adds. "leave approved" and "08:02" are both reasonable things to
 * type when hunting for one change, and neither is an employee name.
 *
 * @param {object} row   a normalised row
 * @param {string} term  already lowercased and trimmed by the caller
 */
export function matchesAttendanceSearch(row, term) {
  if (!term) return true
  const haystack = [
    searchText(row),
    row.actionLabel,
    row.reasonLabel,
    row.details,
    row.timeIn,
    row.timeOut,
    row.shiftStart,
    row.shiftEnd,
  ]
    .filter(Boolean)
    .join(' ')
  return haystack.toLowerCase().includes(term)
}

/**
 * Sort comparators, keyed by the toolbar's sort options.
 *
 * The comparators live in `auditRows.js` and are shared with the other two
 * sources; `recorded` orders by `created_at`, the day the same value is filed
 * under.
 */
export const ATTENDANCE_SORTS = AUDIT_SORTS
