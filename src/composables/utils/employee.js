/**
 * Shared read accessors for an employee record.
 *
 * The API returns employee data in several shapes depending on the endpoint —
 * a role can arrive as `user_role_name`, as `user_role.name`, or nested under
 * `companies[0].user_role` — so every consumer needs the same defensive
 * unwrapping. These lived duplicated in EmployeesPage.vue and EmployeeTable.vue,
 * which meant the page and the table could disagree about an employee's status.
 * They are plain functions rather than a composable: no reactive state, nothing
 * to set up or tear down.
 */

const EM_DASH = '—'

export function getFullName(employee) {
  if (!employee) return 'N/A'
  return (
    `${employee.user?.first_name || ''} ${employee.user?.last_name || ''}`.trim() ||
    employee.user?.username ||
    'N/A'
  )
}

/**
 * Who approved a request, by name.
 *
 * The cash-advance endpoints return `approved_by` as the approver's id, and the
 * table printed it straight out, so an approved row read "by 14". The sibling
 * request endpoints (leave, overtime) return `approved_by_name` beside it, so
 * the name is often already in the payload under a different key — this looks
 * under every spelling in use and unwraps the object form.
 *
 * Returns '' when all that is available is an id. A bare number names nobody, so
 * callers show nothing rather than showing that.
 */
export function getApproverName(record) {
  if (!record) return ''

  const named = record.approved_by_name || record.approver_name || record.approved_by_full_name
  if (named) return String(named).trim()

  const by = record.approved_by ?? record.approver ?? record.approved_by_user
  if (by == null) return ''

  // Some payloads put the name straight in `approved_by`; an id, whether it
  // arrives as 14 or as "14", is not one.
  if (typeof by === 'string') {
    const text = by.trim()
    return /^d+$/.test(text) ? '' : text
  }

  if (typeof by === 'object') {
    const full =
      by.full_name ||
      by.name ||
      `${by.first_name || ''} ${by.last_name || ''}`.trim() ||
      by.username ||
      by.email
    return full ? String(full).trim() : ''
  }

  return ''
}

export function getEmail(employee) {
  return employee?.user?.email || 'N/A'
}

export function getPhoneNumber(employee) {
  return employee?.phone_number || 'N/A'
}

export function getRole(employee) {
  if (!employee) return 'N/A'
  if (employee.user_role_name) return String(employee.user_role_name)
  if (employee.user_role?.name) return String(employee.user_role.name)
  if (employee.companies?.length > 0) {
    const role = employee.companies[0].user_role
    return role?.name ? String(role.name) : 'N/A'
  }
  return 'N/A'
}

/**
 * A status *code* in lowercase. The same field can hold a pk instead (see
 * `employmentStatusIdOf`), and a number has no `.toLowerCase`, so every code
 * comparison goes through here rather than reading the field directly.
 */
function statusCode(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

/**
 * Termination can be recorded in three places, and any one of them counts.
 * Anything else is treated as active.
 */
export function getStatus(employee) {
  if (!employee) return 'N/A'
  // A company can name its own statuses ("Resigned", "On leave"), and the row
  // carries the label once one has been applied. Reading it first keeps a status
  // the code fallbacks below have never heard of from rendering as "Active".
  const label = employee.status_name ?? employee.companies?.[0]?.status_name
  if (typeof label === 'string' && label.trim()) return label.trim()
  if (statusCode(employee.status) === 'terminated') return 'Terminated'
  if (employee.is_active === false) return 'Terminated'
  if (statusCode(employee.companies?.[0]?.employment_status) === 'terminated') return 'Terminated'
  return 'Active'
}

/**
 * The employment-status pk the employee is on, or `null` when the row carries
 * only a code.
 *
 * `companies[0].employment_status` is the status **id**, not its code — the
 * backend's schema types the whole `companies` block as a plain string because
 * it is a serializer method field, so nothing documents that, and a label can
 * only be recovered by reading the status itself
 * (`GET …/employment-statuses/{pk}/`). `status` is the id on payloads written
 * by the status-change endpoints, with `status_code` beside it. An object form
 * ({ id }) is accepted too, because the block's shape is undocumented.
 *
 * `null` means "no pk here", never "active": callers keep their code/name
 * fallbacks rather than inventing a status.
 */
export function employmentStatusIdOf(employee) {
  if (!employee) return null

  const block = employee.companies?.[0]
  for (const raw of [block?.employment_status, employee.status]) {
    if (raw && typeof raw === 'object') {
      if (raw.id != null && /^\d+$/.test(String(raw.id).trim())) return Number(raw.id)
      continue
    }
    const text = raw == null ? '' : String(raw).trim()
    if (/^\d+$/.test(text)) return Number(text)
  }

  return null
}

export function isTerminated(employee) {
  return getStatus(employee) === 'Terminated'
}

/**
 * Whether an employee's role names an internship.
 *
 * Roles are free text set per company, so there is no enum to test against.
 * These four spellings are what the Employees page has always matched, and
 * keeping the test here means Attendance cannot disagree with it about who is
 * an intern. An employee with no readable role is not an intern.
 */
const INTERN_ROLE_HINTS = ['intern', 'training', 'apprentice', 'stagiaire']

export function isInternRole(employee) {
  const role = getRole(employee).toLowerCase()
  return INTERN_ROLE_HINTS.some((hint) => role.includes(hint))
}

export function getInitials(name) {
  if (!name || name === 'N/A') return '?'
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

/**
 * Resolve an employee's contract pay type from the page-level contract cache,
 * which is keyed by company and then by employee id.
 *
 * The cache holds each employee's *active* contract (from
 * `/user/employee/{company}/{employee}/active-contract/`). A `null` entry means
 * "resolved: this employee has no active contract"; a missing entry means it has
 * not been fetched yet. Both render as "No Contract".
 */
export function getContract(employee, contracts, companyId) {
  if (!employee || !companyId) return 'N/A'

  const companyContracts = contracts?.[companyId]
  if (!companyContracts) return 'No Contract'

  const contract = companyContracts[employee.id]
  if (!contract) return 'No Contract'

  // Tolerate a wrapped list, in case the endpoint ever returns one.
  const record = Array.isArray(contract) ? contract[0] : contract

  // Never fall through to a bare `undefined` — that renders as an empty chip
  // styled as though a contract existed.
  return record?.pay_type || record?.contract?.name || record?.name || 'No Contract'
}

export function hasContract(employee, contracts, companyId) {
  return getContract(employee, contracts, companyId) !== 'No Contract'
}

export function getLeaveBalanceForType(employee, leaveTypeId) {
  const balances = employee?._balance?.leaveBalances || []
  const match = balances.find((b) => b.leave_type_id === leaveTypeId || b.id === leaveTypeId)
  if (!match) return EM_DASH
  return match.balance ?? match.days ?? match.hours ?? 0
}

export function getCtoBalance(employee) {
  let cto = employee?._balance?.ctoBalance
  if (cto === null || cto === undefined || cto === '') return EM_DASH

  // Object form: { remaining: "7.00", ... }
  if (typeof cto === 'object') {
    cto = cto.remaining ?? cto.hours ?? null
  }

  return cto !== null && cto !== undefined ? `${cto}h` : EM_DASH
}

/**
 * Leave types ordered by how much `employees` actually uses them.
 *
 * The Employees table can only afford a few leave columns at a given width, and
 * slicing `leaveTypes` in arrival order meant the columns that survived were
 * whichever the endpoint happened to list first — not the ones anybody holds a
 * balance against. Ranking first lets the width budget spend itself on real
 * data. The budget itself is untouched, and the card list still shows every
 * type, so nothing becomes unreachable.
 *
 * Tiers, most used first:
 *   2 — at least one employee holds a balance above zero
 *   1 — at least one employee has a ledger row that reads zero
 *   0 — nobody has a ledger row for this type
 *
 * Each tier is read through `getLeaveBalanceForType`, the same function that
 * renders the cell, so "has a ledger row" and "reads zero" are never decided
 * twice by two readings of the payload. CTO is deliberately not consulted: it
 * suffixes its value (`'7h'`), so it is not the bare figure these tiers compare.
 *
 * Ties fall back to the incoming order, so a company with no balances anywhere
 * ranks exactly as it did before this existed.
 *
 * @param {Array<{id: number|string}>} leaveTypes
 * @param {Array<object>} employees - the rows actually on screen
 * @returns {Array} the same type objects, ordered
 */
export function rankLeaveTypesByUse(leaveTypes, employees) {
  if (!Array.isArray(leaveTypes) || !leaveTypes.length) return []

  const rows = Array.isArray(employees) ? employees : []

  return leaveTypes
    .map((type, index) => ({
      type,
      index,
      tier: rows.reduce((worst, emp) => {
        const value = getLeaveBalanceForType(emp, type.id)
        if (value === EM_DASH) return worst
        return Math.max(worst, Number(value) > 0 ? 2 : 1)
      }, 0),
    }))
    .sort((a, b) => b.tier - a.tier || a.index - b.index)
    .map((entry) => entry.type)
}

/**
 * Identity colour for an avatar, from the design system's categorical ramp.
 * Hashed off the name so a person keeps the same colour across reloads.
 */
const AVATAR_COLORS = [
  'var(--dash-cat-1)',
  'var(--dash-cat-2)',
  'var(--dash-cat-3)',
  'var(--dash-cat-4)',
  'var(--dash-cat-5)',
  'var(--dash-cat-6)',
]

export function getAvatarColor(name) {
  if (!name) return AVATAR_COLORS[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

/**
 * Collapse a person's name to a comparison key: lowercased, trimmed, and with
 * internal runs of whitespace reduced to one space. "  Jane   SMITH " and
 * "Jane Smith" are the same person written twice.
 *
 * Exported for the callers that key their *own* maps by name and then have to
 * agree with `buildEmployeeNameIndex` about which rows are the same person — the
 * access-cards page's per-card hours total is one. Without the same key, "Jane
 * SMITH" in the roster and "jane smith" in a tap payload would total separately.
 *
 * @param {unknown} name
 * @returns {string}
 */
export function nameKey(name) {
  return String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * Index employee records by display name, for payloads that identify a person
 * by name and nothing else.
 *
 * The audit trail's assignment history is the case this exists for: it carries
 * `employee_name` with no id, so the only way to put a face beside it is to
 * match the name against the employee list.
 *
 * A name shared by two employees maps to `null` rather than to whichever record
 * was seen first. That is the whole reason this is a builder and not a `find`
 * inside the component: on an audit screen, showing one colleague's photograph
 * against another's actions is a worse failure than showing no photograph, and
 * a first-match lookup makes exactly that mistake silently. Callers treat a
 * `null` — and a miss — the same way, by falling back to initials.
 *
 * @param {Array} employees  raw employee records, as `useEmployees` returns them
 * @returns {Map<string, object|null>}
 */
export function buildEmployeeNameIndex(employees) {
  const index = new Map()
  for (const employee of Array.isArray(employees) ? employees : []) {
    const key = nameKey(getFullName(employee))
    // `getFullName` answers 'N/A' for a record with no name at all; indexing
    // that would make every unnamed employee the same person.
    if (!key || key === 'n/a') continue
    index.set(key, index.has(key) ? null : employee)
  }
  return index
}

/**
 * Everything needed to draw one avatar for a named person: the photograph when
 * the name resolves to exactly one employee who has one, and the initials and
 * identity colour to fall back on when it does not.
 *
 * @param {Map<string, object|null>|null} index  from `buildEmployeeNameIndex`
 * @param {string} name
 */
export function avatarFor(index, name) {
  const match = index?.get(nameKey(name)) ?? null
  return {
    pictureUrl: match?.user?.picture_url || '',
    initials: getInitials(name),
    color: getAvatarColor(name),
  }
}

/**
 * The employee record a name resolves to, or null.
 *
 * The same lookup `avatarFor` makes, exposed for callers that need the record
 * rather than a face — the access-cards page needs the *id*, because its payload
 * names a card's holder and carries nothing to write back with. It makes the
 * same call for the same reason: a name shared by two employees answers null
 * (see `buildEmployeeNameIndex`), and assigning a card to the wrong colleague
 * because their names match is worse than starting from an empty field.
 *
 * @param {Map<string, object|null>|null} index  from `buildEmployeeNameIndex`
 * @param {string} name
 */
export function employeeByName(index, name) {
  return index?.get(nameKey(name)) ?? null
}

/**
 * Does this name belong to somebody in the indexed employee list?
 *
 * Membership, not identity — a name shared by two employees indexes to `null`
 * (see `buildEmployeeNameIndex`), and that is still a "yes" here: we cannot say
 * *which* colleague it is, but we can say the name is one of this company's.
 * That distinction is why this asks the Map with `has` rather than reading the
 * value out; `avatarFor` deliberately makes the opposite call, because drawing
 * the wrong face is worse than drawing none.
 *
 * The audit trail uses this to keep another workspace's rows off the table: its
 * payload names a person and carries no company, so the roster is the only
 * thing that can say whether an entry belongs here.
 *
 * @param {Map<string, object|null>|null} index  from `buildEmployeeNameIndex`
 * @param {string} name
 */
export function hasEmployeeName(index, name) {
  return Boolean(index?.has(nameKey(name)))
}
