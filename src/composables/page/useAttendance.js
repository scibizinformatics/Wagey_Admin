import { ref } from 'vue'
import { api } from 'src/boot/axios'
import { useCompany } from 'src/composables/page/useCompany'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { BASE } from 'src/composables/utils/http'
import { rowMatchesEmployee } from 'src/composables/utils/attendance'

// ── Month cache ──────────────────────────────────────────────────────────────
// The endpoint is keyed by year/month and always answers with a whole month, so
// the same month is asked for over and over: stepping a day at a time, and —
// worse — every time a date range is redrawn, since a span is assembled from one
// request per calendar month it touches. Widening a range by a week re-fetched
// months that were already on screen. Cached responses make that instant, and
// overlapping spans only pay for the months they add.
//
// Keyed by company as well as month so switching workspace cannot serve another
// company's attendance, and by the query params so a cost-centre-filtered month
// is never mistaken for the unfiltered one.
const monthCache = new Map()
// Concurrent callers for the same month share one request rather than racing.
// Range mode leans on this: two spans that overlap, or a re-render mid-fetch,
// would otherwise issue the same month twice.
const inflight = new Map()

const CACHE_TTL_MS = 2 * 60 * 1000 // 2 minutes
// Enough for a year of browsing either side of today. `Map` iterates in
// insertion order and reads re-insert, so trimming the front evicts the
// least-recently-used month.
const MAX_CACHED_MONTHS = 24

// ── Server-side employee narrowing ───────────────────────────────────────────
// The endpoint answers with a whole company-month, which is most of what makes a
// date range slow: reviewing one person over two weeks still downloads every
// punch every colleague made across those months.
//
// Whether it accepts `?employee=` is not something the payload contract says, so
// it is probed rather than assumed:
//   null  — untried, send it and see
//   false — proven to do nothing (or rejected outright); stop sending it
//
// Proving it matters in both directions. If the filter works the payload
// collapses to one person's rows. If it does not, the param has to be dropped
// again — left on, it would put every employee in their own cache entry for a
// response that holds the whole company anyway, so switching employee inside the
// same range would re-download a month already in hand.
let employeeFilterSupported = null

/** A response holding somebody else's rows is proof the filter did nothing. */
function filterWasIgnored(rows, wanted) {
  return rows.some((row) => !rowMatchesEmployee(row, wanted))
}

/** Params in a fixed order, so `{a,b}` and `{b,a}` are one cache entry. */
function paramsKey(params) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
}

/** The endpoint answers with a bare array, `{results,count}` or `{data,total}`. */
function normaliseMonth(payload) {
  if (Array.isArray(payload)) return { data: payload, total: payload.length }
  if (Array.isArray(payload?.results)) {
    return { data: payload.results, total: payload.count ?? payload.results.length }
  }
  if (Array.isArray(payload?.data)) {
    return { data: payload.data, total: payload.total ?? payload.data.length }
  }
  return { data: [], total: 0 }
}

function readCache(key) {
  const hit = monthCache.get(key)
  if (!hit) return null
  if (Date.now() - hit.timestamp > CACHE_TTL_MS) {
    monthCache.delete(key)
    return null
  }
  // Re-insert to mark it as most recently used.
  monthCache.delete(key)
  monthCache.set(key, hit)
  return hit
}

function writeCache(key, result) {
  monthCache.set(key, { ...result, timestamp: Date.now() })
  while (monthCache.size > MAX_CACHED_MONTHS) {
    monthCache.delete(monthCache.keys().next().value)
  }
}

/**
 * Drop cached months so the next fetch goes to the network. Called after every
 * write below — an edited punch has to show up immediately, and a two-minute
 * TTL is far too long to wait to see your own change.
 *
 * @param {string|number} [companyId] Limit the purge to one company.
 */
export function invalidateAttendanceCache(companyId) {
  if (companyId == null) {
    monthCache.clear()
    return
  }
  const prefix = `${companyId}|`
  for (const key of [...monthCache.keys()]) {
    if (key.startsWith(prefix)) monthCache.delete(key)
  }
}

export function useAttendance() {
  const { companyId } = useCompany()

  const attendanceData = ref([])
  const loading = ref(false)
  // Counted rather than a plain flag: a date range issues one request per month
  // it spans, and the first to come back would otherwise clear the spinner while
  // the rest were still in the air.
  //
  // The counter is per-instance while `inflight` and `monthCache` are shared at
  // module scope, so an instance that *joins* someone else's in-flight month has
  // to count that wait itself — otherwise it awaits a real network round trip
  // with `loading` still false and renders an empty table instead of a skeleton.
  // `track()` is what both paths go through.
  let pendingRequests = 0
  const creating = ref(false)
  const updating = ref(false)
  const acknowledging = ref(false)

  // Guards every write to `attendanceData` below. The date picker can be
  // clicked through faster than the endpoint answers, and the month cache means
  // a later request often resolves first — so an earlier response could land
  // last and publish the wrong day. AttendancePage already guards its *own*
  // commits this way; this covers the composable's, which land first and are
  // therefore the ones left on screen when the page then declines to overwrite
  // them.
  const commitGuard = createRequestToken()

  /** Hold the spinner up for the lifetime of `promise`, however it settles. */
  function track(promise) {
    pendingRequests += 1
    loading.value = true
    return promise.finally(() => {
      pendingRequests -= 1
      if (pendingRequests === 0) loading.value = false
    })
  }

  // ─── Fetch ────────────────────────────────────────────────────────────────

  /**
   * One month from the cache, from an in-flight request for the same month, or
   * from the network — in that order.
   *
   * Callers get their own array. The cached one is handed out to everybody, and
   * the attendance page sorts and de-duplicates what it receives.
   */
  function loadMonth(cid, year, month, params, force) {
    const url = `${BASE}/attendance/company/${cid}/${year}/${month}/`
    const copy = (result) => ({ data: result.data.slice(), total: result.total })
    const keyFor = (p) => `${cid}|${year}-${month}|${paramsKey(p)}`

    const wanted = params.employee
    const probing = wanted != null && wanted !== '' && employeeFilterSupported !== false

    const sent = { ...params }
    if (!probing) delete sent.employee

    const key = keyFor(sent)
    // Where an ignored filter's response belongs: it is the whole month.
    const unfilteredKey = probing ? keyFor({ ...params, employee: undefined }) : key

    if (!force) {
      const cached = readCache(key) ?? (probing ? readCache(unfilteredKey) : null)
      if (cached) return Promise.resolve(copy(cached))

      const pending = inflight.get(key)
      // Someone else is already asking for exactly this month. Wait on their
      // request rather than issuing a second one, but count the wait.
      if (pending) return track(pending).then(copy)
    }

    const request = api
      .get(url, { params: sent })
      .then((response) => {
        const result = normaliseMonth(response.data)

        if (probing && filterWasIgnored(result.data, wanted)) {
          employeeFilterSupported = false
          writeCache(unfilteredKey, result)
          return result
        }

        writeCache(key, result)
        return result
      })
      .catch((error) => {
        // A filter the server refuses outright must not take the month down with
        // it — drop the probe for good and ask again the way that always worked.
        const status = error?.response?.status
        if (probing && status >= 400 && status < 500) {
          employeeFilterSupported = false
          const fallback = { ...params }
          delete fallback.employee
          return api.get(url, { params: fallback }).then((response) => {
            const result = normaliseMonth(response.data)
            writeCache(unfilteredKey, result)
            return result
          })
        }
        throw error
      })
      .finally(() => {
        inflight.delete(key)
      })

    inflight.set(key, request)
    return track(request).then(copy)
  }

  /**
   * Fetch attendance records for a given year/month, optionally filtered by a specific date.
   * @param {string} year
   * @param {string} month
   * @param {object}  [params] - Extra query params (date, cost_center, issue, page, limit …)
   * @param {string}  [params.date] - Optional date filter e.g. '2026-03-27'
   * @param {string}  [params.issue] - Narrow to records needing attention: 'flagged'
   *   (flagged=True), 'suspicious' (is_suspicious=True) or 'all' (either). Omit it
   *   for every record — note 'all' means either flag, not "unfiltered", so an
   *   absent value is what asks for the whole month. Each value keys its own cache
   *   entry; callers narrow the rows locally as well (`matchesIssueFilter`), since a
   *   backend that ignores an unknown param would otherwise answer in full.
   * @param {object}  [options]
   * @param {boolean} [options.force]  - Skip the cache and re-read from the server.
   * @param {boolean} [options.commit] - Publish the rows to `attendanceData`.
   *   A date range fetches one month per call and assembles them itself; letting
   *   each one land in the shared ref made the table re-filter, re-sort and
   *   re-derive its locked-shift set once per month, over a set that grew with
   *   every arrival, before being replaced by the assembled span anyway.
   */
  async function fetchAttendance(year, month, params = {}, { force = false, commit = true } = {}) {
    if (!companyId.value) throw new Error('Company ID not found')

    const token = commit ? commitGuard.next() : null
    const { data } = await loadMonth(companyId.value, year, month, params, force)
    // The caller still gets its rows either way; only publishing is skipped.
    if (commit && commitGuard.isCurrent(token)) attendanceData.value = data
    return data
  }

  /**
   * Fetch attendance records for a specific date. Faster than fetching a full month.
   * @param {string}  date - YYYY-MM-DD e.g. '2026-03-27'
   * @param {object}  [params] - Extra query params (cost_center, issue, page, limit …)
   * @param {string}  [params.issue] - 'flagged' | 'suspicious' | 'all'; see
   *   `fetchAttendance` for what each means.
   * @param {object}  [options]
   * @param {boolean} [options.force] - Skip the cache and re-read from the server.
   */
  async function fetchAttendanceByDate(date, params = {}, { force = false } = {}) {
    if (!companyId.value) throw new Error('Company ID not found')
    if (!date) throw new Error('Date is required')

    const [year, month] = date.split('-')
    const token = commitGuard.next()
    const result = await loadMonth(companyId.value, year, month, { date, ...params }, force)

    if (commitGuard.isCurrent(token)) attendanceData.value = result.data
    return result
  }

  /**
   * Every identifier one employee answers to, as strings.
   *
   * The roster, the per-date route and the monthly route do not name the same
   * person with the same field: the schedule grid keys its groups on the numeric
   * `employee.id`, while the attendance dialog holds the uuid its employee select
   * stores. A lookup comparing one spelling therefore matches nothing and says
   * nothing — which is how a rest day's assignment id went missing.
   */
  function employeeKeysOf(...values) {
    const keys = new Set()
    const add = (value) => {
      if (value == null || value === '') return
      if (typeof value === 'object') {
        add(value.uuid)
        add(value.id)
        add(value.employee_id)
        return
      }
      keys.add(String(value))
    }
    values.forEach(add)
    return keys
  }

  /** Does this row belong to an employee named by any of `keys`? */
  function rowBelongsTo(row, keys) {
    if (!keys.size) return false
    for (const key of employeeKeysOf(row?.employee_id, row?.employee)) {
      if (keys.has(key)) return true
    }
    return false
  }

  /**
   * Fetch the scheduled record for a specific employee on a date.
   *
   * Two endpoints, because they answer different questions. The per-date route
   * (`/organization/scheduled/{company}/{date}/`) is the working-shift list the
   * add dialog was built against — it does not carry a scheduled rest day / day
   * off. Day-offs live on the monthly schedule response instead, and a manual
   * punch filed against one needs that row's assignment id, or the backend
   * rejects the write with
   * "assignment_id is required when using time_in/time_out."
   *
   * The day-off lookup is deliberately non-fatal: a failure there must not take
   * the working shifts down with it, so it degrades to `[]`.
   *
   * @param {string} employeeId – either id the employee answers to; see `employeeKeysOf`
   * @param {string} date  – YYYY-MM-DD
   * @param {Array}  [rosterKeys] – the other ids that employee answers to, from the roster
   */
  async function fetchEmployeeSchedule(employeeId, date, rosterKeys = []) {
    if (!companyId.value || !employeeId || !date) return null

    const wanted = employeeKeysOf(employeeId, ...rosterKeys)

    const response = await api.get(`${BASE}/organization/scheduled/${companyId.value}/${date}/`)

    const list = Array.isArray(response.data)
      ? response.data
      : (response.data.data ?? response.data.schedules ?? [])

    const shifts = list.filter((s) => rowBelongsTo(s, wanted))
    // A day-off row whose assignment is already in the working list would offer
    // the same shift twice. Compare on every id spelling the two endpoints use.
    const known = new Set(
      shifts
        .map((s) => s.employee_assignment_id ?? s.assignment_id ?? s.employee_assignment?.id ?? s.id)
        .filter((id) => id != null)
        .map(String),
    )
    const dayOffs = (await fetchDayOffAssignments(employeeId, date, wanted)).filter(
      (row) => row.assignment_id == null || !known.has(String(row.assignment_id)),
    )

    return [...shifts, ...dayOffs]
  }

  /**
   * A scheduled rest day / day off for one employee on one date, read from the
   * monthly schedule response and normalised to the per-date endpoint's shape.
   *
   * The monthly endpoint groups rows per employee (`{ employee, schedules }`),
   * but a flat list of schedule rows is also in circulation, so both are read.
   * Only off rows are returned — working shifts already come from the per-date
   * endpoint, and duplicating them here would offer the same shift twice.
   *
   * The route documents **no** query params, so the employee filter is a
   * request, not a guarantee: an empty narrowed answer is retried without it and
   * narrowed here instead. Otherwise a day off would vanish whenever the param
   * is ignored, or honoured under a spelling this one is not.
   *
   * Daily pay matters here: a rest-day punch is paid differently from a regular
   * shift, so the row has to carry its own assignment id rather than borrowing
   * a colleague's or a neighbouring shift's.
   *
   * @param {string} employeeId – kept for the narrowed request and the row shape
   * @param {string} date – YYYY-MM-DD
   * @param {Set<string>} wanted – every id this employee answers to
   */
  async function fetchDayOffAssignments(employeeId, date, wanted) {
    try {
      const url = `${BASE}/organization/schedules/company/monthly/`
      const baseParams = {
        company: companyId.value,
        start_date: date,
        end_date: date,
        page_size: 200,
      }

      // Narrowed first (one employee's rows), then broad. The broad pass is only
      // paid for when the narrowed one answered nothing, which is the one case
      // where it can add anything.
      let results = []
      for (const params of [{ ...baseParams, employee_id: employeeId }, baseParams]) {
        const response = await api.get(url, { params })
        const payload = response.data ?? {}
        results = Array.isArray(payload) ? payload : (payload.results ?? payload.data ?? [])
        if (!Array.isArray(results)) results = []
        if (results.length) break
      }
      if (!results.length) return []

      const out = []

      for (const item of results) {
        // Grouped shape: one employee with a `schedules` array. Flat shape: the
        // item is itself a schedule row. Only the grouped shape is scoped by an
        // employee, so the two are told apart before anything is read off them.
        const scheduleList = item?.schedules ?? item?.schedule ?? item?.schedule_list
        const grouped = Array.isArray(scheduleList)
        const flatDate = item?.date ?? item?.schedule_date
        const rows = grouped ? scheduleList : flatDate ? [item] : []

        // The group's owner answers to whichever spelling this deployment chose:
        // a nested uuid, a numeric employee id, or simply `id` on the group.
        const ownerKeys = grouped
          ? employeeKeysOf(item?.employee, item?.employee_id, item?.id)
          : employeeKeysOf(item?.employee, item?.employee_id)
        // A server that ignores `employee_id` answers for everyone; drop the
        // other employees rather than filing their day off onto this one.
        if (ownerKeys.size && ![...ownerKeys].some((key) => wanted.has(key))) continue

        const employeeName =
          item?.employee?.full_name ||
          item?.employee?.name ||
          item?.employee_name ||
          item?.full_name ||
          null

        for (const row of rows) {
          if (!row) continue

          // Leave is read before day off, exactly as the schedule grid does: a
          // row can carry both flags, and a leave day is not a rest day.
          const isLeave = row.is_leave === true
          const isOff =
            !isLeave &&
            (row.is_off === true ||
              row.is_day_off === true ||
              row.status === 'day_off' ||
              String(row.shift_type_name || '')
                .toLowerCase()
                .includes('day off'))
          if (!isOff) continue

          // A row dated outside the requested day is not this day's off.
          const rowDate = String(row.date ?? row.schedule_date ?? '').slice(0, 10)
          if (rowDate && rowDate !== date) continue

          // The same fallback chain `getAssignmentId` uses, minus the last step:
          // `employee_assignment.schedule.id` is the *schedule* id (the payload
          // shows assignment 180772 over schedule 69930), so sending it as an
          // assignment id would file the punch against the wrong row.
          const assignmentId =
            row.employee_assignment_id ??
            row.assignment_id ??
            row.employee_assignment?.id ??
            null

          out.push({
            employee_id: employeeId,
            employee_name: employeeName,
            position_name: row.shift_type_name || 'Day off',
            site_name: row.site_name ?? row.site?.name ?? null,
            schedule_date: rowDate || date,
            start_time: null,
            end_time: null,
            status: 'day off',
            is_off: true,
            employee_assignment_id: assignmentId,
            assignment_id: assignmentId,
          })
        }
      }

      return out
    } catch {
      // A missing day-off row is a thinner dialog, not a broken one.
      return []
    }
  }

  // ─── Create ───────────────────────────────────────────────────────────────

  /**
   * Log a single time-in or time-out punch.
   * @param {object} payload – { source, employee_id, timestamp, site_id?, cost_center? }
   */
  async function logAttendance(payload) {
    creating.value = true
    try {
      const response = await api.post(`${BASE}/attendance/log/${companyId.value}/`, payload)
      invalidateAttendanceCache(companyId.value)
      return response.data
    } finally {
      creating.value = false
    }
  }

  // ─── Update ───────────────────────────────────────────────────────────────

  /**
   * Update an attendance record (time_in, time_out, cost_center …).
   * @param {string|number} recordId
   * @param {object} payload
   */
  async function updateAttendance(recordId, payload) {
    updating.value = true
    try {
      const response = await api.put(
        `${BASE}/attendance/log-update/${companyId.value}/${recordId}/`,
        payload,
      )
      invalidateAttendanceCache(companyId.value)
      return response.data
    } finally {
      updating.value = false
    }
  }

  /**
   * Mark a flagged or suspicious punch as reviewed and settled.
   *
   * The record keeps its flag and its reason — acknowledging says an admin has
   * looked at it, not that the anomaly did not happen — so the caller still has
   * to refetch to pick up `acknowledged_by` / `acknowledged_at`.
   *
   * @param {string|number} recordId
   * @param {boolean} [acknowledged] Pass false to withdraw an acknowledgement.
   */
  async function acknowledgeAttendance(recordId, acknowledged = true) {
    if (!companyId.value) throw new Error('Company ID not found')
    if (!recordId) throw new Error('Attendance record ID is required')

    acknowledging.value = true
    try {
      const response = await api.patch(
        `${BASE}/attendance/log/${companyId.value}/${recordId}/acknowledge/`,
        { acknowledged },
      )
      invalidateAttendanceCache(companyId.value)
      return response.data
    } finally {
      acknowledging.value = false
    }
  }

  return {
    // state
    attendanceData,
    loading,
    creating,
    updating,
    acknowledging,
    // methods
    fetchAttendance,
    fetchAttendanceByDate,
    fetchEmployeeSchedule,
    logAttendance,
    updateAttendance,
    acknowledgeAttendance,
    invalidateCache: () => invalidateAttendanceCache(companyId.value),
  }
}
