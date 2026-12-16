import { reactive, ref } from 'vue'
import { useCompany } from 'src/composables/page/useCompany'
import { useAdminContracts } from 'src/composables/admin/useAdminContracts'

/**
 * Resolves which department an employee belongs to.
 *
 * An employee's department lives on their active employment contract, not on
 * the employee roster row:
 *   /user/employee/{companyId}/{employeeId}/active-contract/ -> department
 *
 * Mirrors `useEmployeePayoutGroup`: the cache is module-level and keyed by
 * company, definitive "no department" answers are cached as `null`, and
 * requests are batched only when a caller actually needs the mapping.
 */

/** { [companyId]: { [employeeId]: departmentId | null } } — reactive for computeds. */
const cacheByCompany = reactive({})

/** { [companyId]: { [employeeId]: Promise } } — plain, never rendered. */
const inflight = {}

export function useEmployeeDepartment() {
  const { companyId } = useCompany()
  const { fetchActiveContract } = useAdminContracts()

  const resolving = ref(false)

  const bucketFor = (cid) => {
    if (!cacheByCompany[cid]) cacheByCompany[cid] = {}
    return cacheByCompany[cid]
  }

  const normalise = (candidate) => {
    if (candidate === null || candidate === undefined || candidate === '') return null
    // `department` can arrive as { id, name } rather than a bare id.
    return typeof candidate === 'object' ? (candidate.id ?? null) : candidate
  }

  /**
   * Department already present on a record, when the payload happens to carry
   * one. Costs nothing and skips the request entirely when the API adds it.
   */
  function inlineDepartmentId(record) {
    if (!record) return null
    const employee =
      record.employee && typeof record.employee === 'object' ? record.employee : record
    const block = employee.companies?.[0] || {}
    return normalise(
      employee.department_id ??
        employee.department ??
        block.department_id ??
        block.department ??
        employee.active_contract?.department_id ??
        employee.active_contract?.department ??
        employee.contract?.department_id ??
        employee.contract?.department ??
        null,
    )
  }

  function departmentIdFromContract(contract) {
    if (!contract) return null
    const record = Array.isArray(contract) ? contract[0] : contract
    if (!record) return null
    const nested = record.contract && typeof record.contract === 'object' ? record.contract : record
    return normalise(
      nested.department_id ??
        nested.department ??
        record.department_id ??
        record.department ??
        null,
    )
  }

  /** Cached department id for an employee, or null when unknown / not yet resolved. */
  function departmentIdFor(employeeId) {
    const cid = companyId.value
    if (!cid || !employeeId) return null
    return cacheByCompany[cid]?.[employeeId] ?? null
  }

  /** True once we have an answer — including a definitive "no department". */
  function isResolved(employeeId) {
    const cid = companyId.value
    return cid ? cacheByCompany[cid]?.[employeeId] !== undefined : false
  }

  /**
   * Fill the cache for the given employee ids. Batched so a large roster does
   * not open hundreds of simultaneous requests; call it lazily, only when a
   * department-filtered list is actually needed.
   */
  async function ensure(employeeIds = [], concurrency = 20) {
    const cid = companyId.value
    if (!cid) return

    const bucket = bucketFor(cid)
    if (!inflight[cid]) inflight[cid] = {}

    const pending = [...new Set(employeeIds.filter(Boolean))].filter(
      (id) => bucket[id] === undefined && !inflight[cid][id],
    )
    if (!pending.length) return

    resolving.value = true
    try {
      for (let i = 0; i < pending.length; i += concurrency) {
        const batch = pending.slice(i, i + concurrency)

        await Promise.all(
          batch.map((id) => {
            // fetchActiveContract resolves to null on a 404 (no active contract).
            const req = Promise.resolve(fetchActiveContract(id))
              .then((data) => departmentIdFromContract(data))
              .catch(() => null)
              .then((departmentId) => {
                bucket[id] = departmentId
                delete inflight[cid][id]
              })
            inflight[cid][id] = req
            return req
          }),
        )
      }
    } finally {
      resolving.value = false
    }
  }

  /** Drop a company's cache — after contract changes, say. */
  function invalidate(cid = companyId.value) {
    if (cid && cacheByCompany[cid]) delete cacheByCompany[cid]
  }

  return {
    resolving,
    departmentIdFor,
    isResolved,
    inlineDepartmentId,
    ensure,
    invalidate,
  }
}
