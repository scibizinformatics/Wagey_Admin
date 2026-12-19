import { normaliseContractHistory } from 'src/composables/utils/contractHistory'
import { scopeEntriesToCompany } from 'src/composables/utils/auditRows'
import { createHistorySource } from 'src/composables/utils/historySource'

/**
 * Contract audit trail — `GET /audit/contracts/history/`.
 *
 * The sibling of `useAssignmentHistory.js`, and deliberately shaped the same
 * way: the page switches between the two with a dropdown and drives both
 * renderers from one descriptor, so a difference in their public surface would
 * surface as a blank table on one tab rather than as a compile error.
 *
 * All of the fetching — the page walk, the company scoping, the stale-response
 * guard — is `createHistorySource` (`composables/utils/historySource.js`). This
 * file names the endpoint, the normaliser and the error copy.
 *
 * ── It is the audit-log family, not the shift payload ────────────────────────
 * `/audit/contracts/history/` answers `EmploymentContractAuditLog`: `action`,
 * `changes`, `reason`, `created_at` and a real `id`, with `company` on every
 * entry. So the rows are narrowed by the payload's own `company` field, like
 * attendance, rather than against the local roster — the trail denormalises
 * `employee_id` and `employee_name` so a row outlives the contract (and the
 * employee) it describes. And the endpoint is documented as paginated — "returns
 * paginated employment-contract audit log entries, newest first" — so the
 * server's `count` is the company's real total and the header uses it
 * (`countFrom: 'server'`).
 *
 * See `composables/utils/contractHistory.js` for the reading itself, and
 * `composables/utils/auditSources.js` for the vocabulary.
 */
export const useContractHistory = createHistorySource({
  url: '/audit/contracts/history/',
  normalise: normaliseContractHistory,
  scope: (entries, employees, company) => scopeEntriesToCompany(entries, company),
  countFrom: 'server',
  subject: 'the contract history',
  permission: 'the contract history',
})
