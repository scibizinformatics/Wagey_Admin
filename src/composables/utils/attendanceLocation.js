/**
 * Site-radius status for one attendance record, read from its audit flag.
 *
 * The attendance list already carries `flagged` / `flagged_reason`, and the
 * backend sets them when a punch falls outside its site's geofence — the reason
 * reads "time in - outside site radius". The Audit dialog prints those same two
 * fields, so this reading cannot disagree with it, and nothing here measures
 * anything: the server's flag is the authority.
 *
 * Only a radius flag turns the pin red. A record flagged for some other reason
 * stays green, and a record with no punch at all reports `none`, because a leave
 * or rest day has no captured location and would otherwise wear a green pin
 * claiming a place nobody ever punched from.
 */

// The backend composes the wording itself ("time in - outside site radius") and
// it is not an enum, so both spellings are matched rather than one literal. A
// reason this test misses stays green, which is the same answer as an unflagged
// record — never a false accusation.
const RADIUS_FLAG = /radius|geofence/i

function reasonText(row) {
  return typeof row?.flagged_reason === 'string' ? row.flagged_reason.trim() : ''
}

/** A row with neither punch has no captured location to mark. */
function hasPunch(row) {
  return Boolean(row?.time_in || row?.time_out)
}

/**
 * Red/green/none for one attendance record.
 *
 * @param {object} row attendance record from the list payload
 * @returns {{ state: 'inside'|'outside'|'none', reason: string }}
 */
export function attendanceLocationOf(row) {
  if (!hasPunch(row)) return { state: 'none', reason: '' }

  const reason = reasonText(row)

  // `flagged` is required on the list payload, but an omitted field must not be
  // read as outside: only an explicit flag can accuse a punch.
  if (row?.flagged === true && RADIUS_FLAG.test(reason)) {
    return { state: 'outside', reason }
  }

  // Green keeps the non-radius reason when there is one, so the tooltip can say
  // why the row is flagged in the Audit column while its pin is green.
  return { state: 'inside', reason: row?.flagged === true ? reason : '' }
}

/** Short state wording shared by the tooltip and the screen-reader label. */
export function attendanceLocationLabel(location) {
  if (location?.state === 'outside') return 'Outside the site radius'
  if (location?.state === 'inside') return 'No site-radius flag'
  return ''
}

/**
 * The audit reason behind a red pin, or what a green pin is actually saying.
 *
 * Green is not a claim that GPS was captured: an unmeasured punch is unflagged
 * too, so the wording says "no flag" rather than "inside".
 */
export function attendanceLocationTooltip(location) {
  if (location?.state === 'outside') {
    return `Flagged in the audit trail: ${location.reason || 'outside site radius'}.`
  }

  if (location?.state === 'inside') {
    if (location.reason) {
      return `No site-radius flag. This record is flagged for another reason: ${location.reason}.`
    }
    return 'No site-radius flag on this attendance.'
  }

  return ''
}
