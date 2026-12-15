import { ref } from 'vue'
import { api } from 'src/boot/axios'
import { useCompany } from 'src/composables/page/useCompany'
import { BASE } from 'src/composables/utils/http'
import { createRequestToken } from 'src/composables/utils/requestToken'
import { normalizeHolidays } from 'src/composables/utils/holidays'
import {
  filenameFromContentDisposition,
  scheduleSummaryFilename,
  scheduleSummaryPdfPath,
} from 'src/composables/utils/schedule'

export function useSchedule() {
  const { companyId } = useCompany()

  const schedules = ref([])
  const loading = ref(false)
  const saving = ref(false)
  const schedulePagination = ref({
    page: 1,
    page_size: 20,
    count: 0,
    next: null,
    previous: null,
  })

  // Both fetchers below publish into the same `schedules` ref, and both are
  // driven by the week arrows — which a person clicks through faster than the
  // endpoint answers. One guard covers both, so whichever week was asked for
  // last is the one that renders, whatever order the responses arrive in.
  const commitGuard = createRequestToken()

  // ─── Monthly schedule grid ────────────────────────────────────────────────

  /**
   * Fetch company monthly schedule.
   * @param {object} [params] - Extra query params e.g. { start_date: '2026-03-01', end_date: '2026-03-15' }
   */
  async function fetchMonthlySchedules(params = {}) {
    loading.value = true
    const token = commitGuard.next()
    try {
      const response = await api.get(`${BASE}/organization/schedules/company/monthly/`, {
        params: { company: companyId.value, ...params },
      })
      const data = response.data.data ?? response.data ?? []
      const rows = Array.isArray(data) ? data : []
      // Superseded: hand the rows back to whoever asked, but do not publish them.
      if (!commitGuard.isCurrent(token)) return rows
      schedules.value = rows
      return schedules.value
    } finally {
      loading.value = false
    }
  }

  /**
   * Fetch schedules for a specific date range.
   * @param {string} startDate - YYYY-MM-DD
   * @param {string} endDate   - YYYY-MM-DD
   * @param {object} [params]  - Extra query params
   */
  async function fetchScheduleByDateRange(startDate, endDate, params = {}) {
    loading.value = true
    const token = commitGuard.next()
    try {
      const response = await api.get(`${BASE}/organization/schedules/company/monthly/`, {
        params: { company: companyId.value, start_date: startDate, end_date: endDate, ...params },
      })
      const data = response.data ?? {}
      const rows = Array.isArray(data.results) ? data.results : []
      if (!commitGuard.isCurrent(token)) return rows
      schedules.value = rows
      schedulePagination.value = {
        page: params.page || 1,
        page_size: params.page_size || 20,
        count: data.count || 0,
        next: data.next || null,
        previous: data.previous || null,
      }
      return schedules.value
    } finally {
      loading.value = false
    }
  }

  // ─── Assignments ──────────────────────────────────────────────────────────

  /**
   * Assign a one-time shift to one or more employees.
   * @param {object} payload
   */
  async function assignShift(payload) {
    saving.value = true
    try {
      const response = await api.post(`${BASE}/organization/assignments/assign/`, payload)
      return response.data
    } catch (error) {
      console.error('assignShift error:', error.response?.data)
      throw error
    } finally {
      saving.value = false
    }
  }

  /**
   * Reassign (patch) an existing assignment.
   * @param {object} payload
   */
  async function reassignShift(payload) {
    saving.value = true
    try {
      const response = await api.patch(`${BASE}/organization/assignments/reassign/`, payload)
      return response.data
    } finally {
      saving.value = false
    }
  }

  /**
   * Cancel an assignment by its ID.
   * @param {string|number} assignmentId
   */
  async function cancelAssignment(assignmentId) {
    const response = await api.patch(`${BASE}/organization/assignments/${assignmentId}/cancel/`, {
      status: 'cancelled',
    })
    return response.data
  }

  // ─── Day-offs ─────────────────────────────────────────────────────────────

  /**
   * Assign a day-off.
   * @param {{ employee_id: string, company_id: number, date: string, site_id: number }} payload
   */
  async function assignDayOff(payload) {
    saving.value = true
    try {
      const response = await api.patch(`${BASE}/organization/assignments/assign-off/`, payload)
      return response.data
    } catch (error) {
      console.error('assignDayOff error:', error.response?.data)
      throw error
    } finally {
      saving.value = false
    }
  }

  // ─── Leave ────────────────────────────────────────────────────────────────

  /**
   * Apply leave on behalf of an employee (admin action).
   * @param {object} payload - { employee_id, leave_type, start_date, end_date, hours, reason, company_id }
   */
  async function applyLeaveForEmployee(payload) {
    saving.value = true
    try {
      const response = await api.post(`${BASE}/attendance/leave/apply-for-employee/`, {
        ...payload,
        status: 'approved',
      })
      return response.data
    } catch (error) {
      console.error('applyLeaveForEmployee error:', error.response?.data)
      throw error
    } finally {
      saving.value = false
    }
  }

  /** Fetch leave types for the company. */
  async function fetchLeaveTypes() {
    const response = await api.get(`${BASE}/attendance/leave-types/`, {
      params: { company: companyId.value },
    })
    return response.data.data ?? response.data ?? []
  }

  /**
   * The company's holidays, for the grid's day-header and leave-chip overlay.
   *
   * **A second read of a resource `useAdminHolidays` also reads, and on purpose.**
   * That one is the admin surface, where a failed fetch is a management failure
   * worth a toast; this one is a calendar overlay on a scheduling board, where a
   * lookup that fails must not nag a scheduler and the grid should simply carry
   * on rendering what it already knows. They share no cache for the same reason:
   * the admin panel writes holidays and the board does not, so a shared one would
   * need an invalidation signal the board has no reason to know about.
   *
   * `leave-types` above is read this way twice as well — here and in
   * `useAdminLeaveTypes` — so this is the file's normal shape rather than a
   * departure from it.
   *
   * The payload carries no holiday fields, so the overlay is matched by date
   * alone: see `holidayForDate` in `composables/utils/holidays.js`.
   *
   * @returns {Promise<Array>} normalized rows; `[]` when there are none, when the
   *   company is unresolved, or when the read failed. Never throws.
   */
  async function fetchHolidays() {
    if (!companyId.value) return []
    const askedFor = String(companyId.value)
    try {
      const response = await api.get(`${BASE}/attendance/holidays/company/${companyId.value}/`)
      const rows = normalizeHolidays(response.data)
      // The company is in the path, but a row naming another one means the list
      // is not scoped the way it was asked for. Dropping it keeps a workspace
      // switch from painting one calendar onto another's grid.
      return rows.filter(
        (holiday) => holiday.companyId == null || String(holiday.companyId) === askedFor,
      )
    } catch (error) {
      console.error('Error fetching holidays for the schedule:', error)
      return []
    }
  }

  /**
   * Delete a leave record.
   * @param {string|number} leaveId
   */
  async function deleteLeave(leaveId) {
    const response = await api.delete(`${BASE}/attendance/leaves/${leaveId}/`)
    return response.data
  }

  /** Fetch shift type templates for the company. */
  async function fetchShiftTemplates() {
    const response = await api.get(`${BASE}/organization/shift-type-templates-list/`, {
      params: { company: companyId.value },
    })
    return response.data.data ?? response.data ?? []
  }

  /**
   * Fetch the 24-hour shift type templates — the ones a rotating schedule
   * assigns, sent as `shift_template_24h_id` in the assign-rotating preview and
   * submit. Separate list from `fetchShiftTemplates`, whose plain templates
   * back the one-time and quick-add flows.
   */
  async function fetchShiftTemplates24h() {
    const response = await api.get(`${BASE}/organization/shift-type-templates-24h-list/`, {
      params: { company: companyId.value },
    })
    return response.data.data ?? response.data ?? []
  }

  /**
   * Fetch employees for a specific payroll group and site.
   * @param {number|string} companyId
   * @param {number|string} payrollGroupId
   * @param {number|string} siteId
   */
  async function fetchEmployeesByPayrollSite(companyId, payrollGroupId, siteId) {
    const response = await api.get(
      `${BASE}/user/companies/${companyId}/employees/by-payroll-site/${payrollGroupId}/${siteId}/`,
    )
    return response.data ?? []
  }

  /**
   * Read-only preview for a rotating assignment: which employees can rotate
   * across the chosen sites, what each position needs, and which existing
   * assignments a submit would replace.
   *
   * `weekdays` and `force` are sent here for the same reason they are sent to
   * the POST — the preview's existing-assignment counts are computed from them,
   * so previewing with different values would promise a different batch than the
   * submit performs.
   */
  async function previewRotatingAssignment({
    siteIds = [],
    shiftTemplate24hId = null,
    startDate = null,
    endDate = null,
    weekdays = [],
    force = false,
  } = {}) {
    const params = {
      // Comma-separated preserves the ring order, which drives the rotation.
      site_ids: siteIds.join(','),
      shift_template_24h_id: shiftTemplate24hId,
      start_date: startDate,
      end_date: endDate,
      force: force ? 'true' : 'false',
      include: 'existing_assignments',
    }
    // An omitted filter means "every day", which is the documented default; the
    // empty string would ask for the same thing but read as a filter that failed.
    if (weekdays.length) params.weekdays = weekdays.join(',')

    const response = await api.get(
      `${BASE}/organization/assignments/assign-rotating/eligible-employees/`,
      { params },
    )
    return response.data ?? {}
  }

  /**
   * Create or replace the rotating assignments the preview described.
   *
   * The endpoint answers 200 even when an item fails, so the caller has to read
   * `results[]` for `status: 'error'` rather than relying on the HTTP status.
   * @param {{force: boolean, items: Array<object>}} payload
   */
  async function assignRotating(payload) {
    saving.value = true
    try {
      const response = await api.post(`${BASE}/organization/assignments/assign-rotating/`, payload)
      return response.data ?? {}
    } catch (error) {
      console.error('assignRotating error:', error.response?.data)
      throw error
    } finally {
      saving.value = false
    }
  }

  /**
   * Decode a blob error body so `extractErrorMessage` can read the server's
   * JSON message. With `responseType: 'blob'` a 400 arrives as a Blob rather
   * than an object, which the shared formatter would otherwise ignore.
   */
  async function hydrateBlobError(error) {
    const data = error?.response?.data
    if (typeof Blob === 'undefined' || !(data instanceof Blob)) return
    try {
      const text = await data.text()
      let parsed = text
      try {
        parsed = JSON.parse(text)
      } catch {
        // keep the raw text
      }
      error.response.data = parsed
    } catch {
      // leave the original error untouched
    }
  }

  /**
   * Download the employee schedule summary PDF for a month.
   *
   * `cutoff` is either a 1-based cutoff number or a YYYY-MM-DD date inside the
   * month; omitting it renders every cutoff. The server normally supplies the
   * filename via Content-Disposition, with a fallback built to the documented
   * naming scheme.
   */
  async function downloadScheduleSummaryPdf({
    month,
    year,
    department = null,
    employee = null,
    cutoff = null,
    departmentLabel = '',
    employeeLabel = '',
  } = {}) {
    const url = scheduleSummaryPdfPath(companyId.value, { month, year })
    if (!url) throw new Error('Select a valid month and year.')

    const params = {}
    if (department != null && department !== '') params.department = department
    if (employee != null && employee !== '') params.employee = employee
    const cutoffText = String(cutoff ?? '').trim()
    if (cutoffText) params.cutoff = cutoffText

    try {
      const response = await api.get(url, { params, responseType: 'blob' })
      const blob =
        typeof Blob !== 'undefined' && response.data instanceof Blob
          ? response.data
          : new Blob([response.data], { type: 'application/pdf' })
      const headers = response.headers || {}
      const disposition =
        (typeof headers.get === 'function' ? headers.get('content-disposition') : null) ||
        headers['content-disposition'] ||
        ''
      const filename =
        filenameFromContentDisposition(disposition) ||
        scheduleSummaryFilename({
          year,
          month,
          cutoff: cutoffText,
          department: departmentLabel,
          employee: employeeLabel,
        })

      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = filename
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      return filename
    } catch (error) {
      await hydrateBlobError(error)
      throw error
    }
  }

  /**
   * Fetch schedules for a single employee in a date range.
   * @param {string} startDate - YYYY-MM-DD
   * @param {string} endDate   - YYYY-MM-DD
   * @param {string|number} employeeId
   */
  async function fetchEmployeeSchedule(startDate, endDate, employeeId) {
    const response = await api.get(`${BASE}/organization/schedules/company/monthly/`, {
      params: {
        company: companyId.value,
        start_date: startDate,
        end_date: endDate,
        employee_id: employeeId,
        page_size: 100,
      },
    })
    return response.data ?? {}
  }

  /**
   * Assign employees to a recurring schedule by expanding the template rules
   * into individual dated entries and posting to the existing /assign/ endpoint.
   *
   * @param {{
   *   company_id: number,
   *   employee_ids: string[],
   *   recurring_id: number,
   *   start_date: string,   // YYYY-MM-DD
   *   end_date: string,     // YYYY-MM-DD
   *   rules: Array<{ weekday: string, shift_type?: number, shift_template?: number }>
   * }} payload
   */
  async function assignRecurringSchedule(payload) {
    saving.value = true
    try {
      const { company_id, employee_ids, recurring_id, start_date, end_date, rules } = payload

      // Map weekday names to JS getDay() values (0 = Sunday … 6 = Saturday)
      const WEEKDAY_MAP = {
        sunday: 0,
        monday: 1,
        tuesday: 2,
        wednesday: 3,
        thursday: 4,
        friday: 5,
        saturday: 6,
      }

      const start = new Date(start_date + 'T00:00:00')
      const end = new Date(end_date + 'T00:00:00')

      // Expand every rule across the full date range
      const schedules = []
      for (const rule of rules) {
        const targetDay = WEEKDAY_MAP[rule.weekday?.toLowerCase()]
        if (targetDay === undefined) continue

        const cursor = new Date(start)
        // Advance cursor to the first occurrence of this weekday on or after start
        const diff = (targetDay - cursor.getDay() + 7) % 7
        cursor.setDate(cursor.getDate() + diff)

        while (cursor <= end) {
          const dateStr =
            `${cursor.getFullYear()}-` +
            `${String(cursor.getMonth() + 1).padStart(2, '0')}-` +
            `${String(cursor.getDate()).padStart(2, '0')}`

          const entry = { date: dateStr, recurring_id }
          if (rule.shift_type) entry.shift_type_id = rule.shift_type
          else if (rule.shift_template) entry.shift_template_id = rule.shift_template

          schedules.push(entry)
          cursor.setDate(cursor.getDate() + 7)
        }
      }

      if (!schedules.length) {
        throw new Error(
          'No dates could be generated for the selected recurring template and date range.',
        )
      }

      const response = await api.post(`${BASE}/organization/assignments/assign/`, {
        company_id,
        employee_ids,
        schedules,
      })
      return response.data
    } catch (error) {
      console.error('assignRecurringSchedule error:', error.response?.data)
      throw error
    } finally {
      saving.value = false
    }
  }

  return {
    // state
    schedules,
    loading,
    saving,
    schedulePagination,
    // methods
    fetchMonthlySchedules,
    fetchScheduleByDateRange,
    assignShift,
    reassignShift,
    cancelAssignment,
    assignDayOff,
    applyLeaveForEmployee,
    fetchLeaveTypes,
    fetchHolidays,
    deleteLeave,
    fetchShiftTemplates,
    fetchShiftTemplates24h,
    assignRecurringSchedule,
    fetchEmployeeSchedule,
    fetchEmployeesByPayrollSite,
    previewRotatingAssignment,
    assignRotating,
    downloadScheduleSummaryPdf,
  }
}
