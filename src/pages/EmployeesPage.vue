<template>
  <PageShell>
    <div class="emp-page">
      <!-- ── Page header: identity and the one primary action ────────────── -->
      <header class="emp-head">
        <div class="emp-head__titles">
          <h1 class="emp-head__title">Employees</h1>
          <p class="emp-head__sub">
            {{ headcountSummary }}
          </p>
        </div>
        <q-btn
          v-if="canAddEmployee"
          unelevated
          no-caps
          icon="add"
          label="Add employee"
          class="btn-primary"
          @click="openAddModal"
        />
      </header>

      <!-- ── List card ──────────────────────────────────────────────────── -->
      <section class="dash-panel emp-list">
        <!-- The toolbar becomes the selection bar when rows are picked, rather
             than a second bar pushing the list down. One row, two states. -->
        <div class="emp-toolbar" :class="{ 'emp-toolbar--selecting': hasSelection }">
          <template v-if="!hasSelection">
            <q-input
              ref="searchRef"
              v-model="searchTerm"
              placeholder="Search name, email, role or status"
              dense
              outlined
              clearable
              class="emp-search dash-field"
              @update:model-value="onSearchInput"
              @focus="searchFocused = true"
              @blur="searchFocused = false"
            >
              <template v-slot:prepend>
                <q-icon name="search" size="18px" />
              </template>
              <!-- Press / to jump here. Hidden once the field has focus or text,
                   so the hint never sits on top of what you are typing. -->
              <template v-slot:append>
                <kbd v-if="showSearchHint" class="emp-kbd">/</kbd>
              </template>
            </q-input>

            <!-- No floating labels: a Quasar stacked label needs ~44px of
                 height and these fields are 34px, so the label and the value
                 were overlapping. Each option label is self-describing instead
                 ("All statuses", "All Sites", "Name A–Z") and a leading icon
                 says which dimension it controls. -->
            <div class="emp-filters">
              <q-select
                v-model="statusFilter"
                :options="statusOptions"
                emit-value
                map-options
                dense
                outlined
                hide-bottom-space
                :popup-content-class="'emp-popup'"
                class="emp-filter dash-field"
                aria-label="Filter by status"
              >
                <template v-slot:prepend>
                  <q-icon name="o_filter_alt" size="16px" />
                </template>
              </q-select>

              <q-select
                v-model="roleFilter"
                :options="roleFilterOptions"
                emit-value
                map-options
                dense
                outlined
                hide-bottom-space
                :popup-content-class="'emp-popup'"
                class="emp-filter dash-field"
                aria-label="Filter by role"
              >
                <template v-slot:prepend>
                  <q-icon name="o_group" size="16px" />
                </template>
              </q-select>

              <!-- Payout group, resolved from each employee's active contract —
                   the same source the Schedule and Attendance filters use. -->
              <q-select
                v-if="payrollGroupOptions.length"
                v-model="payrollGroupFilter"
                :options="payrollGroupSelectOptions"
                emit-value
                map-options
                dense
                outlined
                hide-bottom-space
                :popup-content-class="'emp-popup'"
                class="emp-filter emp-filter--wide dash-field"
                aria-label="Filter by payout group"
              >
                <template v-slot:prepend>
                  <q-icon name="o_groups" size="16px" />
                </template>
              </q-select>

              <q-select
                v-model="sortBy"
                :options="sortOptions"
                emit-value
                map-options
                dense
                outlined
                hide-bottom-space
                :popup-content-class="'emp-popup'"
                class="emp-filter emp-filter--wide dash-field"
                aria-label="Sort order"
              >
                <template v-slot:prepend>
                  <q-icon name="o_swap_vert" size="16px" />
                </template>
              </q-select>
            </div>

            <span class="emp-toolbar__count">
              {{ filteredEmployees.length }}
              {{ filteredEmployees.length === 1 ? 'result' : 'results' }}
            </span>
          </template>

          <template v-else>
            <span class="emp-toolbar__selected">
              <q-icon name="check_circle" size="17px" />
              {{ selectedEmployees.length }} selected
            </span>
            <div class="emp-toolbar__actions">
              <q-btn
                outline
                no-caps
                dense
                icon="o_assignment"
                label="Assign payroll profile"
                class="btn-outline"
                @click="handleBulkAssignDialog"
              />
              <q-btn
                outline
                no-caps
                dense
                icon="o_block"
                label="Terminate"
                class="btn-outline btn-outline--danger"
                @click="handleBulkTerminateDialog"
              />
              <q-btn
                flat
                dense
                no-caps
                label="Clear"
                class="btn-quiet"
                @click="selectedEmployees = []"
              />
            </div>
          </template>
        </div>

        <!-- What is currently narrowing the list, and how to undo it. Without
             this, a filter left set three visits ago reads as "we have no
             employees". -->
        <div v-if="!hasSelection && activeFilters.length" class="emp-applied">
          <span class="emp-applied__label">Filtered by</span>
          <button
            v-for="f in activeFilters"
            :key="f.key"
            type="button"
            class="emp-applied__chip"
            @click="clearFilter(f.key)"
          >
            <span class="emp-applied__chip-text">{{ f.label }}</span>
            <q-icon name="close" size="13px" />
          </button>
          <q-btn
            flat
            dense
            no-caps
            size="11px"
            label="Clear all"
            class="btn-quiet"
            @click="clearFilters"
          />
        </div>

        <!-- Cards at 1024px and below, table above. The table needs ~1000px with three
             leave types configured; below that width it would scroll sideways and
             hide columns behind a gesture. -->
        <EmployeeCardList
          v-if="isTablet"
          v-model:selected="selectedEmployees"
          :employees="paginatedEmployees"
          :loading="loading || resolvingGroups"
          :contracts="employeeContracts"
          :company-id="companyId"
          :status-lookup="employmentStatusLookup"
          :leave-types="leaveTypes"
          :loading-contract-ids="loadingContractIds"
          :loading-balance-ids="loadingBalanceIds"
          :is-filtered="activeFilters.length > 0"
          :can-add="canAddEmployee"
          @clear-filters="clearFilters"
          @add="openAddModal"
          @view="viewEmployee"
          @edit="editEmployee"
          @assign="handleOpenAssignDialog"
          @edit-contract="handleOpenEditContract"
          @change-status="openStatusDialog"
          @restore="confirmRestore"
          @view-photo="viewEmployeePhoto"
          @add-leave-balance="openLeaveBalanceModal"
          @add-cto-balance="openCtoBalanceModal"
          @view-cto-transactions="openCtoTransactionsModal"
          @leave-accrual="openLeaveAccrualModal"
          @assign-allowance="openAllowanceModal"
          @identity-documents="openIdentityDocumentsModal"
        />
        <EmployeeTable
          v-else
          v-model:selected="selectedEmployees"
          :employees="paginatedEmployees"
          :loading="loading || resolvingGroups"
          :contracts="employeeContracts"
          :company-id="companyId"
          :status-lookup="employmentStatusLookup"
          :leave-types="leaveTypes"
          :loading-contract-ids="loadingContractIds"
          :loading-balance-ids="loadingBalanceIds"
          :is-filtered="activeFilters.length > 0"
          :can-add="canAddEmployee"
          @clear-filters="clearFilters"
          @add="openAddModal"
          @view="viewEmployee"
          @edit="editEmployee"
          @assign="handleOpenAssignDialog"
          @edit-contract="handleOpenEditContract"
          @change-status="openStatusDialog"
          @restore="confirmRestore"
          @view-photo="viewEmployeePhoto"
          @add-leave-balance="openLeaveBalanceModal"
          @add-cto-balance="openCtoBalanceModal"
          @view-cto-transactions="openCtoTransactionsModal"
          @leave-accrual="openLeaveAccrualModal"
          @assign-allowance="openAllowanceModal"
          @identity-documents="openIdentityDocumentsModal"
        />

        <footer v-if="filteredEmployees.length > 0" class="emp-foot">
          <div class="emp-foot__left">
            <span class="emp-foot__range dash-num">
              {{ (employeePage - 1) * employeePageSize + 1 }}–{{
                Math.min(employeePage * employeePageSize, filteredEmployees.length)
              }}
              of {{ filteredEmployees.length }}
            </span>
            <q-select
              v-model="employeePageSize"
              :options="pageSizeOptions.map((n) => ({ label: `${n} per page`, value: n }))"
              option-label="label"
              option-value="value"
              emit-value
              map-options
              dense
              outlined
              class="emp-foot__size dash-field"
              @update:model-value="onPageSizeChange"
            />
          </div>
          <q-pagination
            v-model="employeePage"
            :max="totalPages"
            :max-pages="isTablet ? 3 : 6"
            boundary-numbers
            direction-links
            :ripple="false"
            icon-prev="chevron_left"
            icon-next="chevron_right"
            icon-first="first_page"
            icon-last="last_page"
            class="emp-pager"
            @update:model-value="onPageChange"
          />
        </footer>
      </section>
    </div>

    <!-- Modals -->
    <EmployeeAddModal
      v-model="showAddModal"
      :role-options="roleOptions"
      :saving="savingEmployee"
      :uploading-avatar="uploadingAvatar"
      @submit="addEmployee"
      @cancel="cancelAdd"
      @avatar-select="handleAvatarSelect"
      @avatar-remove="removeAvatar"
    />

    <EmployeeEditModal
      v-model="showEditModal"
      :employee="selectedEmployee"
      :role-options="roleOptions"
      :saving="savingEmployee"
      :uploading-avatar="uploadingAvatar"
      @submit="saveEmployee"
      @cancel="cancelEdit"
      @avatar-select="handleEditAvatarSelect"
      @avatar-remove="removeEditAvatar"
    />

    <EmployeeViewModal
      v-model="showViewModal"
      :employee="selectedEmployee"
      :status-lookup="employmentStatusLookup"
    />

    <!-- The row menu's Cancel action. A bespoke input dialog rather than
         ConfirmDialog, because the decision is *which* status to apply and the
         confirm chrome cannot collect one. -->
    <EmployeeStatusDialog
      v-model="showStatusDialog"
      :employee="employeeStatusTarget"
      :statuses="employmentStatuses"
      :status-lookup="employmentStatusLookup"
      :loading-statuses="loadingEmploymentStatuses"
      :current-status="currentEmploymentStatus"
      :loading-current-status="loadingCurrentStatus"
      :loading="updatingStatus"
      @confirm="updateEmployeeStatus"
    />

    <!-- Bulk terminate. The shared confirm chrome, worded for the batch;
         `bulkTerminateConfirm` being null is what closes it. -->
    <ConfirmDialog
      :model-value="Boolean(bulkTerminateConfirm)"
      :confirm="bulkTerminateConfirm"
      :loading="bulkTerminating"
      @update:model-value="bulkTerminateConfirm = null"
      @confirm="commitBulkTerminate"
    />

    <EmployeeRestoreDialog
      v-model="showRestoreDialog"
      :employee="employeeToRestore"
      :loading="restoring"
      @confirm="restoreEmployee"
    />

    <AttendanceEmployeePhotoViewer v-model="showPhotoViewer" :image-url="selectedPhotoUrl" />

    <EmployeeAssignContractDialog
      v-model="assignDialog"
      :form="assignForm"
      :assigning="assigning"
      :employee="selectedAssignEmployee"
      :contract-type-options="contractTypeOptions"
      :positions="positions"
      :departments="departments"
      :eligibility-objects="selectedEligibilityObjectsData"
      :is-renewing="isRenewing"
      :all-eligibility-options="eligibilityOptions"
      :contribution-options="contributions"
      :payroll-group-options="payrollGroups"
      @update:field="updateAssignField"
      @contract-type-change="onContractTypeChange"
      @submit="handleAssignSubmit"
    />

    <EmployeeEditContractDialog
      v-model="editContractDialog"
      :form="editContractForm"
      :saving="savingContract"
      :employee="selectedEditEmployee"
      :positions="positions"
      :departments="departments"
      :payroll-group-options="payrollGroups"
      :all-eligibility-options="eligibilityOptions"
      :contribution-options="contributions"
      :holiday-pay-type-options="holidayTypes"
      @update:field="updateEditContractField"
      @submit="handleEditContractSubmit"
    />

    <EmployeeUpdateContractConfirmDialog
      v-model="showContractUpdateConfirm"
      :employee="selectedEditEmployee"
      :loading="savingContract"
      @confirm="submitContractUpdate"
    />

    <EmployeeAssignPayrollConfirmDialog
      v-model="showAssignConfirm"
      :form="assignForm"
      :employee="selectedAssignEmployee"
      :is-renewing="isRenewing"
      :employee-count="pendingAssignIds.length"
      :contract-type-options="contractTypeOptions"
      :positions="positions"
      :departments="departments"
      :payroll-group-options="payrollGroups"
      :loading="assigning"
      @confirm="confirmAssignSubmit"
    />

    <EmployeeLeaveBalanceModal
      v-model="showLeaveBalanceModal"
      :employee="selectedBalanceEmployee"
      :leave-type-options="leaveTypes"
      :current-balances="selectedEmployeeLeaveBalances"
      :loading-leave-types="loadingLeaveTypes"
      :submitting="submittingLeave"
      @submit="handleLeaveBalanceSubmit"
      @cancel="showLeaveBalanceModal = false"
    />

    <EmployeeCtoBalanceModal
      v-model="showCtoBalanceModal"
      :employee="selectedBalanceEmployee"
      :submitting="submittingCto"
      @submit="handleAddCtoBalance"
      @cancel="showCtoBalanceModal = false"
    />

    <EmployeeCtoTransactionsDialog
      v-model="showCtoTransactionsModal"
      :employee="selectedCtoTransactionsEmployee"
    />

    <EmployeeAllowanceModal v-model="showAllowanceModal" :employee="selectedAllowanceEmployee" />

    <EmployeeIdentityDocumentsDialog
      v-model="showIdentityDocumentsModal"
      :employee="selectedIdentityDocumentsEmployee"
    />

    <EmployeeLeaveAccrualDialog
      v-model="showLeaveAccrualModal"
      :employee="selectedLeaveAccrualEmployee"
    />
  </PageShell>
</template>

<script setup>
import PageShell from '@/components/layout/PageShell.vue'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useIsTablet } from '@/composables/useBreakpoint'
import { useEmployees } from '@/composables/page/useEmployees'
import { useRolesAndPositions } from '@/composables/page/useRolesAndPositions'
import { useEmployeePayoutGroup } from '@/composables/page/useEmployeePayoutGroup'
import { useCompany } from '@/composables/page/useCompany'
import { extractErrorMessage } from '@/composables/utils/http'
import {
  WORK_HOURS_BOUNDS,
  WORK_HOURS_ELIGIBILITY_NAMES,
  eligibilitiesForPayType,
  hasEligibility,
  normaliseWorkHours,
  withWorkHoursType,
  workHoursDefaultFor,
  workHoursError,
  workHoursTypeOf,
} from '@/composables/utils/contractTerms'
import { useAdminContracts } from '@/composables/admin/useAdminContracts'
import { useAdminContractTypes } from '@/composables/admin/useAdminContractTypes'
import { useAdminPositions } from '@/composables/admin/useAdminPositions'
import { useAdminDepartments } from '@/composables/admin/useAdminDepartments'
import { useAdminPayrollGroups } from '@/composables/admin/useAdminPayrollGroups'
import { useEmployeeBalances } from '@/composables/page/useEmployeeBalances'
import { useLoadedToast } from '@/composables/useLoadedToast'

import EmployeeTable from '@/components/pages/Employees/EmployeeTable.vue'
import EmployeeCardList from '@/components/pages/Employees/EmployeeCardList.vue'
import EmployeeAddModal from '@/components/pages/Employees/EmployeeAddModal.vue'
import EmployeeEditModal from '@/components/pages/Employees/EmployeeEditModal.vue'
import EmployeeViewModal from '@/components/pages/Employees/EmployeeViewModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { buildTerminateConfirm } from 'src/composables/utils/confirmWording'
import EmployeeStatusDialog from '@/components/pages/Employees/EmployeeStatusDialog.vue'
import EmployeeRestoreDialog from '@/components/pages/Employees/EmployeeRestoreDialog.vue'
import EmployeeAssignContractDialog from '@/components/pages/Employees/EmployeeAssignContractDialog.vue'
import EmployeeEditContractDialog from '@/components/pages/Employees/EmployeeEditContractDialog.vue'
import EmployeeUpdateContractConfirmDialog from '@/components/pages/Employees/EmployeeUpdateContractConfirmDialog.vue'
import EmployeeAssignPayrollConfirmDialog from '@/components/pages/Employees/EmployeeAssignPayrollConfirmDialog.vue'
import AttendanceEmployeePhotoViewer from '@/components/pages/Attendance/AttendanceEmployeePhotoViewer.vue'
import EmployeeLeaveBalanceModal from '@/components/pages/Employees/EmployeeLeaveBalanceModal.vue'
import EmployeeCtoBalanceModal from '@/components/pages/Employees/EmployeeCtoBalanceModal.vue'
import EmployeeCtoTransactionsDialog from '@/components/pages/Employees/EmployeeCtoTransactionsDialog.vue'
import EmployeeAllowanceModal from '@/components/pages/Employees/EmployeeAllowanceModal.vue'
import EmployeeLeaveAccrualDialog from '@/components/pages/Employees/EmployeeLeaveAccrualDialog.vue'
import EmployeeIdentityDocumentsDialog from '@/components/pages/Employees/EmployeeIdentityDocumentsDialog.vue'

import { useToast } from '@/composables/useToast'
import { useEmploymentStatuses } from '@/composables/page/useEmploymentStatuses'

// Shared accessors — these were duplicated verbatim between this page and
// EmployeeTable, which meant the two could disagree about the same record.
import {
  getFullName,
  getEmail,
  getRole,
  getPhoneNumber,
  employmentStatusIdOf,
  isInternRole,
} from '@/composables/utils/employee'
import {
  EMPLOYEE_STATUS_CATEGORY_FILTERS,
  employmentStatusCategoryLabel,
  employmentStatusCategoryOf,
  employmentStatusLabelOf,
} from '@/composables/utils/employmentStatuses'
import { createRequestToken } from '@/composables/utils/requestToken'

const isTablet = useIsTablet()
const toast = useToast()
const { notifyLoaded } = useLoadedToast()

// ─── Composables ──────────────────────────────────────────────────────────────
const {
  employees,
  loading,
  saving: savingEmployee,
  fetchEmployees: fetchEmployeesList,
  fetchEmployee,
  addEmployee: addEmployeeApi,
  updateEmployee,
  uploadEmployeeAvatar,
  terminateEmployee: terminateEmployeeApi,
  setEmployeeStatus: setEmployeeStatusApi,
  restoreEmployee: restoreEmployeeApi,
} = useEmployees()

// The row menu's Cancel action offers the company's own employment statuses, and
// the list also labels every row: the employee payload carries the status as a
// pk, which only the catalogue can turn into a name and a category. It is read
// once per visit (five-minute cache) rather than per row. The employee's current
// status is still a separate single-record read for the dialog.
const {
  statuses: employmentStatuses,
  statusLookup: employmentStatusLookup,
  loading: loadingEmploymentStatuses,
  fetchEmploymentStatuses,
  fetchEmploymentStatus,
} = useEmploymentStatuses()

/**
 * Category-aware status readings for this page.
 *
 * The table, card list, row menu and view modal all receive `statusLookup` and
 * call the same helpers, so a label, its chip tone and the actions it allows
 * cannot disagree. Before the catalogue lands (or if it fails) both helpers fall
 * back to the code/flag heuristics in `getStatus`, which is what the page used
 * before it knew about categories.
 */
const statusCategoryOf = (employee) =>
  employmentStatusCategoryOf(employee, employmentStatusLookup.value)
const statusLabelOf = (employee) => employmentStatusLabelOf(employee, employmentStatusLookup.value)
const isSeparated = (employee) => statusCategoryOf(employee) === 'separated'

const { userRoles, fetchUserRoles } = useRolesAndPositions()
// Payout group comes from each employee's active contract. The cache is shared
// with the Schedule and Attendance pages.
const {
  resolving: resolvingGroups,
  groupIdFor,
  inlineGroupId,
  ensure: ensurePayoutGroups,
  invalidate: invalidatePayoutGroups,
} = useEmployeePayoutGroup()
const { companyId } = useCompany()

const {
  assignDialog,
  assigning,
  assignForm,
  openAssignDialog,
  assignContract,
  bulkAssignContract,
  updateEmploymentContract,
  parseEligibilities,
  fetchEmployeeContractList,
  contractAssigned,
  resetContractAssigned,
  holidayTypes,
  fetchHolidayTypes,
  activeContract,
  isRenewing,
  fetchActiveContract,
} = useAdminContracts()

const {
  contractTypes: contractTypeOptions,
  fetchContractTypes,
  eligibilities: eligibilityOptions,
  fetchEligibilities: fetchEligibilityOptions,
  contributions,
  fetchContributions,
  fetchCompanyMultipliersForForm,
  companyMultipliers,
  PHILIPPINES_DEFAULT_MULTIPLIERS: defaultMultipliers,
} = useAdminContractTypes()

const { positions, fetchPositions } = useAdminPositions()
const { departments, fetchDepartments } = useAdminDepartments()
const { payrollGroups, fetchPayrollGroups } = useAdminPayrollGroups()

const {
  leaveTypes,
  loadingLeaveTypes,
  fetchLeaveTypes,
  fetchEmployeeBalances,
  writeLeaveBalance,
  addCtoBalance,
  submittingLeave,
  submittingCto,
  balancesRevision,
} = useEmployeeBalances()

const selectedEligibilityObjectsData = ref([])

// ─── Local UI state ───────────────────────────────────────────────────────────
const filteredEmployees = ref([])
const searchTerm = ref('')
const sortBy = ref('A-Z')
const payrollGroupFilter = ref(null)
const statusFilter = ref('all')
const roleFilter = ref('all')
const searchRef = ref(null)
const searchFocused = ref(false)
const employeeContracts = ref({})
const loadingContractIds = ref(new Set())
const loadingBalanceIds = ref(new Set())
const payTypeAutoFilled = ref(false)
const selectedEmployees = ref([])
const bulkAssignEmployeeIds = ref([])
const selectedAssignEmployee = ref(null)
// Assigning a payroll profile posts straight through and the terms it writes
// become what payroll runs on, so the submit is gated behind a recap of the
// details rather than landing on the first click. The ids are snapshotted
// because the write clears the live selection out from under the confirm, and
// the recap must still be able to say how many employees it is about — and the
// handler must know which ids to send — after that happens.
const showAssignConfirm = ref(false)
const pendingAssignIds = ref([])
// Edit-contract state: the form is prefilled from the employee's active
// contract and the PATCH is gated behind the "Save & Recalculate" warning.
const editContractDialog = ref(false)
const showContractUpdateConfirm = ref(false)
const selectedEditEmployee = ref(null)
const editingContractId = ref(null)
const savingContract = ref(false)
const editContractForm = ref(_emptyEditContractForm())
// Pagination state
const employeePage = ref(1)
const employeePageSize = ref(20)
const pageSizeOptions = [10, 20, 50]

function onContractTypeChange(contractTypeId) {
  assignForm.value.contract_type_id = contractTypeId

  const selectedType = contractTypeOptions.value.find((ct) => ct.id === contractTypeId)
  if (selectedType && selectedType.eligibilities) {
    const eligs = eligibilityOptions.value.filter((el) =>
      hasEligibility(selectedType.eligibilities, el.id),
    )
    selectedEligibilityObjectsData.value = eligs
    assignForm.value.eligibilities = [...selectedType.eligibilities]
  } else {
    selectedEligibilityObjectsData.value = []
    assignForm.value.eligibilities = []
  }
  if (selectedType?.pay_type) {
    assignForm.value.pay_type = selectedType.pay_type
  } else {
    assignForm.value.pay_type = null
  }
  // A contract type can carry CTO alongside a daily pay type (legacy rows), and
  // the checkbox that would clear it is hidden for anything but monthly — so
  // reconcile the ids to the pay type before they reach the payload.
  assignForm.value.eligibilities = eligibilitiesForPayType(
    assignForm.value.eligibilities,
    assignForm.value.pay_type,
    eligibilityOptions.value,
  )
  // The type owns the starting work-hours mode, and the select may override it
  // afterwards the same way it may override the other eligibilities. Normalise
  // immediately: a type carrying both ids is a contradiction the select cannot
  // display, so it is reduced to the mode that wins the tie.
  const workHoursType = workHoursTypeOf(assignForm.value.eligibilities, eligibilityOptions.value)
  assignForm.value.work_hours_type = workHoursType
  assignForm.value.eligibilities = withWorkHoursType(
    assignForm.value.eligibilities,
    workHoursType,
    eligibilityOptions.value,
  )
  assignForm.value.work_hours_per_week = workHoursDefaultFor(assignForm.value.pay_type)
  if (!assignForm.value.rate || assignForm.value.rate < 100) {
    assignForm.value.rate = 100
  }

  // Populate contributions from contract type
  if (selectedType?.contributions?.length) {
    assignForm.value.contributions = [...selectedType.contributions]
  } else {
    assignForm.value.contributions = []
  }

  // Populate multipliers from contract type
  const mKeys = [
    'overtime_multiplier',
    'special_holiday_multiplier',
    'regular_holiday_multiplier',
    'night_diff_multiplier',
    'regular_holiday_ot_multiplier',
    'special_holiday_ot_multiplier',
    'undertime_multiplier',
  ]
  for (const key of mKeys) {
    assignForm.value[key] = selectedType?.[key] ?? null
  }

  // Derive holiday_pay_types from contract type flags
  const codes = []
  if (selectedType) {
    const matchCode = (flag, hint) => {
      if (!flag) return
      const ht = holidayTypes.value.find(
        (h) => h.code?.toLowerCase().includes(hint) || h.name?.toLowerCase().includes(hint),
      )
      if (ht?.code) codes.push(ht.code)
    }
    matchCode(selectedType.regular_holiday_enabled, 'regular')
    matchCode(selectedType.special_holiday_enabled, 'special')
  }
  assignForm.value.holiday_pay_types = codes
}

watch(
  () => eligibilityOptions.value,
  (newEligs) => {
    if (newEligs.length && assignForm.value.eligibilities.length) {
      const eligs = newEligs.filter((el) => hasEligibility(assignForm.value.eligibilities, el.id))
      selectedEligibilityObjectsData.value = eligs
    }
  },
  { deep: true },
)

watch(
  () => assignForm.value.assignment_mode,
  (newMode) => {
    if (newMode === 'contract_type' && assignForm.value.contract_type_id) {
      onContractTypeChange(assignForm.value.contract_type_id)
    } else if (newMode === 'custom') {
      assignForm.value.contract_type_id = null
      assignForm.value.pay_type = null
      // The work-hours pair is left out of the "everything" default: it is an
      // either/or choice, and Custom terms start with it unset — the same state
      // a new custom contract starts in.
      assignForm.value.work_hours_type = null
      assignForm.value.eligibilities = eligibilityOptions.value
        .filter((e) => !WORK_HOURS_ELIGIBILITY_NAMES.includes(e.name))
        .map((e) => e.id)
      assignForm.value.contributions = []
      assignForm.value.holiday_pay_types = []
      assignForm.value.overtime_multiplier =
        companyMultipliers.value?.overtime_multiplier ?? defaultMultipliers.overtime ?? null
      assignForm.value.special_holiday_multiplier =
        companyMultipliers.value?.special_holiday_multiplier ??
        defaultMultipliers.special_holiday ??
        null
      assignForm.value.regular_holiday_multiplier =
        companyMultipliers.value?.regular_holiday_multiplier ??
        defaultMultipliers.regular_holiday ??
        null
      assignForm.value.night_diff_multiplier =
        companyMultipliers.value?.night_diff_multiplier ?? defaultMultipliers.night_diff ?? null
      assignForm.value.regular_holiday_ot_multiplier =
        companyMultipliers.value?.regular_holiday_ot_multiplier ??
        defaultMultipliers.regular_holiday_ot ??
        null
      assignForm.value.special_holiday_ot_multiplier =
        companyMultipliers.value?.special_holiday_ot_multiplier ??
        defaultMultipliers.special_holiday_ot ??
        null
      assignForm.value.undertime_multiplier =
        companyMultipliers.value?.undertime_multiplier ?? defaultMultipliers.undertime ?? null
    }
  },
)

watch(contractAssigned, (newVal) => {
  if (newVal) {
    refreshEmployees()
    resetContractAssigned()
  }
})

watch(assignDialog, (open) => {
  if (!open) {
    if (bulkAssignEmployeeIds.value.length > 0) {
      bulkAssignEmployeeIds.value = []
    }
    selectedAssignEmployee.value = null
  }
})

// Cleared on the confirmation's own close rather than the form's: the write
// closes the form from underneath it, and a reset there would swap "N
// employees" for a single-employee recap while the confirm is still on screen.
watch(showAssignConfirm, (open) => {
  if (!open) {
    pendingAssignIds.value = []
  }
})

watch(editContractDialog, (open) => {
  if (!open) {
    selectedEditEmployee.value = null
    editingContractId.value = null
    editContractForm.value = _emptyEditContractForm()
  }
})

// Adding employees is turned off for now: the header action and both empty-state
// CTAs are gated on this one flag so the flow can be restored by flipping it,
// rather than by re-deriving where the entry points were.
const canAddEmployee = false

// Modal states
const showAddModal = ref(false)
const showViewModal = ref(false)
const showEditModal = ref(false)
const showStatusDialog = ref(false)
const showRestoreDialog = ref(false)
const selectedEmployee = ref({})
const employeeStatusTarget = ref({})
const currentEmploymentStatus = ref(null)
const loadingCurrentStatus = ref(false)
const employeeToRestore = ref({})
const updatingStatus = ref(false)
const restoring = ref(false)
// One guard for the dialog's current-status read: opening a second employee
// before the first answer lands must not paint the wrong name.
const statusDetailGuard = createRequestToken()
const showPhotoViewer = ref(false)
const selectedPhotoUrl = ref('')

// Balance modals
const showLeaveBalanceModal = ref(false)
const showCtoBalanceModal = ref(false)
const selectedBalanceEmployee = ref(null)
// The CTO ledger opened from the figure itself — read-only, so it keeps its own
// target rather than borrowing the grant modal's `selectedBalanceEmployee`.
const showCtoTransactionsModal = ref(false)
const selectedCtoTransactionsEmployee = ref(null)

// Allowance modal
const showAllowanceModal = ref(false)
const selectedAllowanceEmployee = ref(null)
const showIdentityDocumentsModal = ref(false)
const selectedIdentityDocumentsEmployee = ref(null)

// Leave accrual configs are one employee's recurring credits, so the dialog is
// keyed by the row it was opened from, like the allowance and document dialogs.
const showLeaveAccrualModal = ref(false)
const selectedLeaveAccrualEmployee = ref(null)

/**
 * What the picked employee currently holds, so the balance modal can show a
 * "10 → 5" before a set discards it. `_balance` is the row's lazily-loaded
 * cache; an empty list simply means it has not landed yet, and the modal says
 * less rather than something wrong.
 */
const selectedEmployeeLeaveBalances = computed(
  () => selectedBalanceEmployee.value?._balance?.leaveBalances || [],
)

// Avatar
const avatarFile = ref(null)
const avatarPreview = ref(null)
const editAvatarFile = ref(null)
const editAvatarPreview = ref(null)
const uploadingAvatar = ref(false)

// Form states
const confirmPassword = ref('')
const addForm = ref({
  user: { username: '', email: '', first_name: '', middle_name: '', last_name: '' },
  password: '',
  user_role: null,
  civil_status: '',
  address: '',
  phone_number: '',
  emergency_contact: '',
  birthday: '',
  bank_acct: '',
  timezone: '',
})

const editForm = ref({
  user: { id: 0, username: '', email: '', first_name: '', last_name: '' },
  user_role: null,
  civil_status: '',
  address: '',
  phone_number: '',
  emergency_contact: '',
  birthday: '',
  bank_acct: '',
  timezone: '',
})

// ─── Computed ─────────────────────────────────────────────────────────────────
const roleOptions = computed(() => userRoles.value)
// Feeds the header's "N on record · N active" line. The terminated count went
// with the stats cards — nothing reads it now, and it cost a second pass over
// the whole list on every recompute.
const employeeStats = computed(() => {
  const total = employees.value.length
  const active = employees.value.filter((emp) => statusCategoryOf(emp) === 'active').length
  return { total, active }
})

const totalPages = computed(
  () => Math.ceil((filteredEmployees.value?.length ?? 0) / employeePageSize.value) || 1,
)

const paginatedEmployees = computed(() => {
  if (!filteredEmployees.value) return []
  const start = (employeePage.value - 1) * employeePageSize.value
  return filteredEmployees.value.slice(start, start + employeePageSize.value)
})

const selectedActiveEmployees = computed(() =>
  selectedEmployees.value.filter((emp) => statusCategoryOf(emp) === 'active'),
)

const hasSelection = computed(() => selectedEmployees.value.length > 0)

// ─── Filters ──────────────────────────────────────────────────────────────────
// `sortBy` already had complete sort logic but was never bound to anything, so
// it was unreachable until these options exposed it. The site filter it sat
// beside has since been replaced by payout group, which is the grouping this
// page is actually asked about.
// One option per employment-status category. `separated` is shown as
// "Terminated", which is the word the rest of this page uses for the end of
// employment; matching is by category, so a company status named "Resigned"
// still falls under it.
const statusOptions = [{ label: 'All statuses', value: 'all' }, ...EMPLOYEE_STATUS_CATEGORY_FILTERS]

const sortOptions = [
  { label: 'Name A–Z', value: 'A-Z' },
  { label: 'Name Z–A', value: 'Z-A' },
  { label: 'Recently updated', value: 'Newest' },
  { label: 'Oldest updated', value: 'Oldest' },
]

const DEFAULT_SORT = 'A-Z'

const roleFilterOptions = computed(() => [
  { label: 'All roles', value: 'all' },
  { label: 'Employees', value: 'employee' },
  { label: 'Interns', value: 'intern' },
])

const payrollGroupOptions = computed(() =>
  payrollGroups.value.map((g) => ({ label: g.name, value: g.id })),
)

const payrollGroupSelectOptions = computed(() => [
  { label: 'All payout groups', value: null },
  ...payrollGroupOptions.value,
])

/** Payout group for an employee row: inline if present, else from the cache. */
const employeePayoutGroupId = (emp) => {
  const inline = inlineGroupId(emp)
  return inline !== null ? inline : groupIdFor(emp?.id)
}

/** Everything currently narrowing the list, each individually removable. */
const activeFilters = computed(() => {
  const out = []
  if (searchTerm.value?.trim()) {
    out.push({ key: 'search', label: `“${searchTerm.value.trim()}”` })
  }
  if (statusFilter.value !== 'all') {
    out.push({ key: 'status', label: employmentStatusCategoryLabel(statusFilter.value) })
  }
  if (payrollGroupFilter.value !== null) {
    const group = payrollGroupOptions.value.find((g) => g.value === payrollGroupFilter.value)
    out.push({ key: 'payrollGroup', label: group?.label ?? 'Payout group' })
  }
  if (roleFilter.value !== 'all') {
    out.push({
      key: 'role',
      label:
        roleFilter.value === 'employee'
          ? 'Employees'
          : roleFilter.value === 'intern'
            ? 'Interns'
            : roleFilter.value,
    })
  }
  if (sortBy.value !== DEFAULT_SORT) {
    const sort = sortOptions.find((s) => s.value === sortBy.value)
    out.push({ key: 'sort', label: sort?.label ?? 'Sorted' })
  }
  return out
})

function clearFilter(key) {
  if (key === 'search') searchTerm.value = ''
  if (key === 'status') statusFilter.value = 'all'
  if (key === 'payrollGroup') payrollGroupFilter.value = null
  if (key === 'sort') sortBy.value = DEFAULT_SORT
  if (key === 'role') roleFilter.value = 'all'
  filterEmployees({ resetPage: true })
}

function clearFilters() {
  searchTerm.value = ''
  statusFilter.value = 'all'
  payrollGroupFilter.value = null
  sortBy.value = DEFAULT_SORT
  filterEmployees({ resetPage: true })
}

const headcountSummary = computed(() => {
  const { total, active } = employeeStats.value
  if (!total) return 'No employees on record yet'
  return `${total} on record · ${active} active`
})

// ─── Helper Functions ─────────────────────────────────────────────────────────

function formatPhilippinePhone(number) {
  if (!number) return ''
  let cleaned = number.replace(/\D/g, '')
  if (cleaned.startsWith('0')) cleaned = '+63' + cleaned.slice(1)
  else if (cleaned.startsWith('9')) cleaned = '+63' + cleaned
  else if (cleaned.startsWith('63')) cleaned = '+' + cleaned
  const valid = /^\+639\d{9}$/.test(cleaned)
  return valid ? cleaned : ''
}

// ─── Data fetching ────────────────────────────────────────────────────────────

// Always hits the network (`force: true`) — this is the page's refresh path, so
// it runs on open and after every mutation, and must never be answered from the
// 5-minute list cache in useEmployees.
const fetchEmployees = async ({ silent = false } = {}) => {
  try {
    loading.value = true
    const list = await fetchEmployeesList({ force: true })
    employees.value = list
    // Re-apply the active search / status / group filters instead of dropping
    // back to the unfiltered list: a refresh triggered by a row action must not
    // silently widen what the user is looking at.
    filterEmployees()

    // Clear stale contract / balance caches when the list refreshes. The payout
    // group is read off the same active contract, so it goes stale in lockstep —
    // without this, an assignment that sets a payroll group left the Payout Group
    // column showing the previous resolution.
    delete employeeContracts.value[companyId.value]
    invalidatePayoutGroups(companyId.value)
    employees.value.forEach((emp) => {
      emp._balance = undefined
    })

    // Show table immediately — do not block on heavy per-employee fetches
    loading.value = false
    if (!silent) {
      notifyLoaded('Employees', list.length, { noun: 'employee', nounPlural: 'employees' })
    }

    // Fetch leave types and the first page of contract / balance data in background
    await Promise.all([
      fetchLeaveTypes(companyId.value, { usesBalance: true }).catch(() => {}),
      fetchPageData(),
    ])

    // Re-resolve payout groups only if the filter that needs them is in use.
    if (payrollGroupFilter.value) {
      await ensurePayoutGroups(employees.value.map((emp) => emp.id))
      filterEmployees()
    }
  } catch (err) {
    toast.error(extractErrorMessage(err, 'Failed to fetch employees'))
  } finally {
    loading.value = false
  }
}

// Row actions (the 3-dots menu) all mutate server-side state that the table
// renders — employment status, the active contract behind the Payout Group
// column, leave / CTO balances — so each one re-reads the list rather than
// patching a row in place. Silent: the action's own toast is the feedback.
const refreshEmployees = async () => {
  try {
    await fetchEmployees({ silent: true })
  } catch {
    // fetchEmployees already surfaces its own error toast.
  }
}

const fetchBalances = async (employeeList, concurrency = 20) => {
  if (!employeeList?.length) return
  if (!companyId.value) return

  try {
    for (let i = 0; i < employeeList.length; i += concurrency) {
      const batch = employeeList.slice(i, i + concurrency)
      const promises = batch.map((emp) =>
        fetchEmployeeBalances(companyId.value, emp.id)
          .then((data) => ({ status: 'fulfilled', emp, data }))
          .catch(() => ({ status: 'rejected', emp, data: null })),
      )
      const results = await Promise.all(promises)
      results.forEach((res) => {
        if (res.status === 'fulfilled') {
          res.emp._balance = res.data
        } else {
          res.emp._balance = null
        }
      })
    }
    filteredEmployees.value = [...filteredEmployees.value]
  } catch {
    // Silent - balances remain as null
  }
}

// Sourced from the *active-contract* endpoint, not the contracts list endpoint.
// The list returns every contract an employee has ever held in no guaranteed
// order, so reading it meant the column showed whichever contract happened to be
// first — a freshly assigned or renewed contract never appeared. `active-contract`
// answers "which one is current?" server-side. See useEmployeePayoutGroup.js,
// which resolves payout groups from the same endpoint for the same reason.
const fetchContracts = async (employeeList, concurrency = 20) => {
  if (!employeeList?.length) return
  if (!companyId.value) return

  if (!employeeContracts.value[companyId.value]) {
    employeeContracts.value[companyId.value] = {}
  }

  try {
    for (let i = 0; i < employeeList.length; i += concurrency) {
      const batch = employeeList.slice(i, i + concurrency)
      const promises = batch.map((emp) =>
        // Resolves to null on 404 (no active contract) rather than throwing.
        Promise.resolve(fetchActiveContract(emp.id))
          .then((data) => ({ status: 'fulfilled', empId: emp.id, data }))
          .catch(() => ({ status: 'rejected', empId: emp.id, data: null })),
      )
      const results = await Promise.all(promises)
      results.forEach((res) => {
        // Cache the null too: "resolved, no contract" has to be distinguishable
        // from "not fetched yet", or every page visit re-requests these.
        if (res.status === 'fulfilled') {
          employeeContracts.value[companyId.value][res.empId] = res.data ?? null
        }
      })
    }
    filteredEmployees.value = [...filteredEmployees.value]
  } catch {
    // Silent - contracts remain as "No Contract"
  }
}

const runPageDataFetch = async () => {
  const pageEmps = paginatedEmployees.value
  if (!pageEmps.length) return

  const uncachedContract = pageEmps.filter((emp) => {
    const companyContracts = employeeContracts.value[companyId.value]
    // `null` means "resolved: no active contract" — only `undefined` is unfetched.
    return companyContracts?.[emp.id] === undefined
  })

  const uncachedBalance = pageEmps.filter((emp) => emp._balance === undefined)

  if (!uncachedContract.length && !uncachedBalance.length) return

  // Mark IDs as loading
  uncachedContract.forEach((e) => loadingContractIds.value.add(e.id))
  uncachedBalance.forEach((e) => loadingBalanceIds.value.add(e.id))

  try {
    await Promise.all([
      uncachedContract.length ? fetchContracts(uncachedContract) : Promise.resolve(),
      uncachedBalance.length ? fetchBalances(uncachedBalance) : Promise.resolve(),
    ])
  } catch {
    // Silent
  } finally {
    // Clear loading state
    uncachedContract.forEach((e) => loadingContractIds.value.delete(e.id))
    uncachedBalance.forEach((e) => loadingBalanceIds.value.delete(e.id))
  }
}

// Serialized rather than deduplicated. Each call computes its work list from
// whatever rows are visible *at the moment it runs*, so an earlier in-flight
// fetch can never answer for a page the user has since changed — that dedup was
// why searching showed rows with no contract: the search's fetch was dropped in
// favour of the initial page-1 fetch, which had already resolved page 1 only.
let pageDataChain = Promise.resolve()

const fetchPageData = () => {
  // The trailing catch keeps one failed round from poisoning the chain (and from
  // surfacing as an unhandled rejection) — the next call still runs.
  pageDataChain = pageDataChain.then(runPageDataFetch, runPageDataFetch).catch(() => {})
  return pageDataChain
}

const fetchRoles = async () => {
  try {
    await fetchUserRoles()
  } catch {
    /* silent */
  }
}

// `fetchSites` is gone with the site filter it populated — sites were fetched on
// every page load purely to fill that dropdown, and nothing else here used them.

const fetchEmployeeDetails = async (employeeId) => {
  try {
    return await fetchEmployee(employeeId)
  } catch {
    toast.error('Failed to fetch employee details')
    return null
  }
}

// ─── Add Employee ─────────────────────────────────────────────────────────────

async function addEmployee(formData) {
  try {
    const formattedPhone = formatPhilippinePhone(formData.phone_number)
    const formattedEmergency = formatPhilippinePhone(formData.emergency_contact)

    if (!formattedPhone) {
      return toast.warning('Invalid phone number format. Please use +639XXXXXXXXX or 09XXXXXXXXX.')
    }

    const payload = {
      username: formData.user.username,
      email: formData.user.email,
      password: formData.password,
      first_name: formData.user.first_name,
      middle_name: formData.user.middle_name || '',
      last_name: formData.user.last_name,
      flow: 'admin',
      civil_status: formData.civil_status || '',
      address: formData.address || '',
      phone_number: formattedPhone,
      emergency_contact: formattedEmergency,
      birthday: formData.birthday || null,
      bank_acct: formData.bank_acct || '',
      timezone: formData.timezone || '',
      last_date_updated: new Date().toISOString(),
      user_role: formData.user_role?.id ? parseInt(formData.user_role.id) : null,
      status: 'active',
    }

    Object.keys(payload).forEach((key) => {
      if (payload[key] === '' || payload[key] === undefined || payload[key] === null) {
        delete payload[key]
      }
    })

    const newEmployee = await addEmployeeApi(payload)

    if (avatarFile.value && newEmployee.id) {
      try {
        uploadingAvatar.value = true
        const uploadResponse = await uploadEmployeeAvatar(newEmployee.id, avatarFile.value)
        await fetchEmployees()
        const picture_url = uploadResponse?.user?.picture_url || uploadResponse?.picture_url || null
        if (picture_url) {
          const index = employees.value.findIndex((emp) => emp.id === newEmployee.id)
          if (index !== -1 && employees.value[index].user) {
            employees.value[index].user.picture_url = picture_url
            filteredEmployees.value = [...employees.value]
          }
        }
        toast.success('Employee and profile picture added successfully!')
      } catch {
        await fetchEmployees()
        toast.warning('Employee created but profile picture upload failed')
      } finally {
        uploadingAvatar.value = false
      }
    } else {
      await fetchEmployees()
      toast.success('Employee added successfully!')
    }

    resetAddForm()
    showAddModal.value = false
  } catch (error) {
    toast.error(addEmployeeErrorMessage(error), { timeout: 5000 })
  }
}

// ─── Save Employee (Edit) ─────────────────────────────────────────────────────

const saveEmployee = async (formData) => {
  try {
    const formattedPhone = formatPhilippinePhone(formData.phone_number)
    const formattedEmergency = formatPhilippinePhone(formData.emergency_contact)

    if (!formattedPhone) {
      return toast.warning('Invalid phone number format. Please use +639XXXXXXXXX or 09XXXXXXXXX.')
    }

    // The employee PATCH serializer is flat: the user fields sit at the top level
    // and the role is `user_role` (an integer id). A nested `user` object and
    // `user_role_id` are silently ignored by DRF, so sending those reported
    // success while nothing changed.
    //
    // The modal falls back to the detail payload's role when its name does not
    // match an option, which can leave a bare name string in the field. Resolve
    // that back to an id rather than letting `undefined` drop the key and no-op
    // the save again.
    const role = formData.user_role
    const roleId =
      role?.id ??
      (typeof role === 'string'
        ? roleOptions.value.find((option) => option.name?.toLowerCase() === role.toLowerCase())?.id
        : null)

    if (!roleId) {
      return toast.warning('Select a role before saving.')
    }

    // The role belongs to the employee's company *membership*, not to the
    // employee row, and this endpoint has no working way to write it. Both
    // plausible keys were tried against staging:
    //
    //   - top-level `user_role` — an integer, and writable according to the
    //     PATCH schema — validates, saves 200, and is then dropped by the view.
    //     That is the silent no-op this form used to report as success.
    //   - `companies: [{ company_id, user_role }]` — the same membership key the
    //     terminate / restore paths use for `employment_status` — crashes the
    //     view with a 500, so the membership update accepts no role key either.
    //
    // So the value is still sent (create uses it, and it costs nothing here),
    // but do NOT add the `companies` entry back until the backend supports one:
    // it fails the entire save, taking the name / email / phone edits with it.
    // The verification below reports the role honestly in the meantime.
    const roleIdInt = parseInt(roleId, 10)

    const payload = {
      first_name: formData.user.first_name,
      last_name: formData.user.last_name,
      user_role: roleIdInt,
      civil_status: formData.civil_status,
      address: formData.address,
      phone_number: formattedPhone,
      emergency_contact: formattedEmergency,
      birthday: formData.birthday || null,
      bank_acct: formData.bank_acct,
      timezone: formData.timezone,
    }

    // The backend's uniqueness check for these fields does not exclude the
    // employee being edited — it compares against the whole user table — so
    // re-sending an unchanged value is rejected as "already taken" and the
    // whole save 400s. Only send identity fields that actually changed.
    const originalUser = selectedEmployee.value?.user || {}

    if (formData.user.username !== (originalUser.username || '')) {
      payload.username = formData.user.username
    }
    if (formData.user.email !== (originalUser.email || '')) {
      payload.email = formData.user.email
    }

    // The detail serializer (`CustomUserRead`) carries no middle name, so the
    // field opens blank even when one is stored. Sending that blank would clear
    // it; only send a value the admin actually entered or changed.
    const originalMiddle = originalUser.middle_name ?? ''
    if ((formData.user.middle_name || '') !== originalMiddle) {
      payload.middle_name = formData.user.middle_name || ''
    }

    const updatedEmployee = await updateEmployee(selectedEmployee.value.id, payload)

    if (editAvatarFile.value && selectedEmployee.value.id) {
      try {
        uploadingAvatar.value = true
        const uploadResponse = await uploadEmployeeAvatar(
          selectedEmployee.value.id,
          editAvatarFile.value,
        )
        await fetchEmployees()
        const picture_url = uploadResponse?.user?.picture_url || uploadResponse?.picture_url || null
        if (picture_url) {
          const index = employees.value.findIndex((emp) => emp.id === selectedEmployee.value.id)
          if (index !== -1 && employees.value[index].user) {
            employees.value[index].user.picture_url = picture_url
            filteredEmployees.value = [...employees.value]
          }
        }
      } catch {
        toast.warning('Employee updated but profile picture upload failed')
        const index = employees.value.findIndex((emp) => emp.id === updatedEmployee.id)
        if (index !== -1) employees.value[index] = updatedEmployee
        filterEmployees()
      } finally {
        uploadingAvatar.value = false
      }
    } else {
      const index = employees.value.findIndex((emp) => emp.id === updatedEmployee.id)
      if (index !== -1) employees.value[index] = updatedEmployee
      filterEmployees()
    }

    showEditModal.value = false
    await refreshEmployees()

    // A 200 is not proof the role was written — the membership silently kept its
    // old role for a whole round of saves while this page toasted "updated
    // successfully". Compare what came back against what was selected and say so
    // when they disagree, instead of leaving the toast to contradict the table.
    const savedId = selectedEmployee.value?.id
    const expectedRole = (
      roleOptions.value.find((option) => String(option.id) === String(roleId))?.name || ''
    )
      .trim()
      .toLowerCase()
    const savedRoleName = [employees.value.find((emp) => emp.id === savedId), updatedEmployee]
      .map((record) => (record ? getRole(record) || '' : ''))
      .map((name) => name.trim())
      .find((name) => name && name !== 'N/A')

    if (expectedRole && savedRoleName && savedRoleName.toLowerCase() !== expectedRole) {
      toast.error(
        `Employee details saved, but the role is still "${savedRoleName}" — this endpoint does not support changing a role.`,
        { timeout: 6000 },
      )
    } else {
      toast.success(`Employee ${getFullName(selectedEmployee.value)} updated successfully.`)
    }
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Failed to update employee'))
  }
}

function _emptyEditContractForm() {
  return {
    pay_type: null,
    rate: '',
    work_hours_per_week: null,
    position: null,
    department: null,
    payroll_group: null,
    // Mirror of the `Work Hours Flexible` / `Work Hours Strict` eligibility ids
    // in `eligibilities`; kept in step by `updateEditContractField`.
    work_hours_type: null,
    eligibilities: [],
    contributions: [],
    holiday_pay_types: [],
    overtime_multiplier: null,
    special_holiday_multiplier: null,
    regular_holiday_multiplier: null,
    night_diff_multiplier: null,
    regular_holiday_ot_multiplier: null,
    special_holiday_ot_multiplier: null,
    undertime_multiplier: null,
  }
}

const updateEditContractField = ({ field, value }) => {
  editContractForm.value[field] = value
  // Switching away from monthly hides the CTO checkbox without clearing its id;
  // drop it here so the payload matches what the form shows.
  if (field === 'pay_type') {
    editContractForm.value.eligibilities = eligibilitiesForPayType(
      editContractForm.value.eligibilities,
      value,
      eligibilityOptions.value,
    )
    // A newly picked type owns the starting weekly hours: daily is an eight-hour
    // day, monthly and hourly start full-time. Only a person's pick does this —
    // prefilling from the contract must not overwrite a stored 40.
    if (value) editContractForm.value.work_hours_per_week = workHoursDefaultFor(value)
  }
  // The work-hours select is the only writer of that mode. Both ids are removed
  // and the chosen one put back, so `eligibilities` cannot end up carrying a
  // strict and a flexible id at once.
  if (field === 'work_hours_type') {
    editContractForm.value.eligibilities = withWorkHoursType(
      editContractForm.value.eligibilities,
      value,
      eligibilityOptions.value,
    )
  }
}

/**
 * Resolve the employee's active contract, using the page's lazy contract cache
 * first and falling back to a live fetch. `null` means "resolved: no active
 * contract" — that employee has nothing to edit.
 */
async function resolveActiveContractForEdit(employee) {
  const companyContracts = employeeContracts.value[companyId.value]
  let contract = companyContracts?.[employee.id]
  if (contract === undefined) {
    contract = await fetchActiveContract(employee.id)
    if (contract) {
      employeeContracts.value[companyId.value] = employeeContracts.value[companyId.value] ?? {}
      employeeContracts.value[companyId.value][employee.id] = contract
    }
  }
  return contract
}

/**
 * The PATCH wants the employment contract's `id`, which the active-contract
 * payload normally carries. If it does not, resolve it from the contracts-list
 * endpoint, preferring a record that looks like the active one.
 */
async function resolveEditContractId(employee, contract) {
  if (contract.id != null) return contract.id
  const list = await fetchEmployeeContractList(employee.id)
  const match = list.find((c) => c.rate === contract.rate) ?? list[0]
  return match?.id ?? null
}

async function handleOpenEditContract(employee) {
  if (!companyId.value) {
    toast.warning('Please select a company first')
    return
  }

  const contract = await resolveActiveContractForEdit(employee)
  if (!contract) {
    toast.warning(`${getFullName(employee)} has no active contract to edit`)
    return
  }

  if (!positions.value.length) await fetchPositions()
  if (!departments.value.length) await fetchDepartments()
  if (!payrollGroups.value.length) await fetchPayrollGroups()
  if (!eligibilityOptions.value.length) await fetchEligibilityOptions()
  if (!contributions.value.length) await fetchContributions()
  if (!holidayTypes.value.length) await fetchHolidayTypes()

  const contractId = await resolveEditContractId(employee, contract)
  if (contractId == null) {
    toast.error('Could not resolve the contract id for this employee')
    return
  }

  // A contract stored as daily + CTO would otherwise be unrenewable: the
  // checkbox is hidden, so the form can only ever send the id back. The
  // work-hours mode is normalised in the same pass — a legacy row carrying both
  // ids cannot be shown by an either/or select, so it is reduced to the mode
  // that wins the tie. Otherwise the select would display one mode while the
  // payload went on carrying both.
  const eligibilities = eligibilitiesForPayType(
    parseEligibilities(contract.eligibilities),
    contract.pay_type,
    eligibilityOptions.value,
  )
  const workHoursType = workHoursTypeOf(eligibilities, eligibilityOptions.value)

  selectedEditEmployee.value = employee
  editingContractId.value = contractId
  editContractForm.value = {
    pay_type: contract.pay_type ?? null,
    rate: contract.rate ?? '',
    // A stored 8 (or blank) under a monthly/hourly profile is the old default,
    // not a part-time week; the form opens on the real 48-hour default.
    work_hours_per_week: normaliseWorkHours(
      contract.pay_type,
      contract.work_hours_per_week ?? null,
    ),
    position: contract.position ?? null,
    department: contract.department ?? null,
    payroll_group: contract.payroll_group_id ?? contract.payroll_group ?? null,
    work_hours_type: workHoursType,
    eligibilities: withWorkHoursType(eligibilities, workHoursType, eligibilityOptions.value),
    contributions: (contract.contributions ?? []).map((c) => c.id ?? c),
    holiday_pay_types: contract.holiday_pay_types ?? [],
    overtime_multiplier: contract.overtime_multiplier ?? null,
    special_holiday_multiplier: contract.special_holiday_multiplier ?? null,
    regular_holiday_multiplier: contract.regular_holiday_multiplier ?? null,
    night_diff_multiplier: contract.night_diff_multiplier ?? null,
    regular_holiday_ot_multiplier: contract.regular_holiday_ot_multiplier ?? null,
    special_holiday_ot_multiplier: contract.special_holiday_ot_multiplier ?? null,
    undertime_multiplier: contract.undertime_multiplier ?? null,
  }
  editContractDialog.value = true
}

function handleEditContractSubmit() {
  const f = editContractForm.value
  if (!f.pay_type) {
    toast.error('Pay type is required')
    return
  }
  const rateNum = parseFloat(f.rate)
  if (isNaN(rateNum) || rateNum < 0) {
    toast.error('Rate cannot be negative')
    return
  }
  if (rateNum < 100) {
    toast.error('Rate must be at least ₱100')
    return
  }
  const hoursNum = f.work_hours_per_week ? Number(f.work_hours_per_week) : null
  const { min: minHours, max: maxHours } = WORK_HOURS_BOUNDS
  if (hoursNum !== null && (hoursNum < minHours || hoursNum > maxHours)) {
    toast.error(workHoursError())
    return
  }
  if (!f.department) {
    toast.error('Department is required')
    return
  }
  const mKeys = [
    'overtime_multiplier',
    'special_holiday_multiplier',
    'regular_holiday_multiplier',
    'night_diff_multiplier',
    'regular_holiday_ot_multiplier',
    'special_holiday_ot_multiplier',
    'undertime_multiplier',
  ]
  for (const key of mKeys) {
    const val = f[key]
    if (val !== null && val !== undefined && val !== '' && parseFloat(val) < 0) {
      toast.error(`${key.replace(/_/g, ' ')} cannot be negative`)
      return
    }
  }
  showContractUpdateConfirm.value = true
}

async function submitContractUpdate() {
  const employee = selectedEditEmployee.value
  const contractId = editingContractId.value
  const f = editContractForm.value
  if (!employee || !contractId) {
    toast.error('Could not resolve the contract to update')
    showContractUpdateConfirm.value = false
    return
  }

  // The eligibilities guard below drops the CTO id by resolving it against the
  // payroll-eligibilities list; without the list it silently passes CTO
  // through. Fetch once instead of letting the payload carry what the form
  // does not show.
  if (!eligibilityOptions.value.length) await fetchEligibilityOptions()

  const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
  const payload = {
    pay_type: f.pay_type,
    rate: num(f.rate),
    work_hours_per_week: num(f.work_hours_per_week),
    payroll_group: f.payroll_group ?? null,
    position: f.position ?? null,
    department: f.department ?? null,
    overtime_multiplier: num(f.overtime_multiplier),
    special_holiday_multiplier: num(f.special_holiday_multiplier),
    regular_holiday_multiplier: num(f.regular_holiday_multiplier),
    night_diff_multiplier: num(f.night_diff_multiplier),
    regular_holiday_ot_multiplier: num(f.regular_holiday_ot_multiplier),
    special_holiday_ot_multiplier: num(f.special_holiday_ot_multiplier),
    undertime_multiplier: num(f.undertime_multiplier),
    // Final guard: the form is already reconciled on pay-type change, but the
    // payload is the last place before the backend sees it.
    eligibilities: eligibilitiesForPayType(f.eligibilities, f.pay_type, eligibilityOptions.value),
    contributions: f.contributions ?? [],
    holiday_pay_types: f.holiday_pay_types ?? [],
  }
  // TEMP DIAGNOSTIC (contract 213 daily CTO rejection) — remove once confirmed.
  console.log(
    '[cto-fix] patch pay_type:',
    payload.pay_type,
    '| form eligibilities:',
    f.eligibilities,
    '| payload eligibilities:',
    payload.eligibilities,
    '| catalogue ids:',
    eligibilityOptions.value.map((e) => e?.id),
  )

  savingContract.value = true
  const { ok, error } = await updateEmploymentContract(contractId, payload)
  savingContract.value = false

  if (ok) {
    toast.success('Contract updated successfully')
    showContractUpdateConfirm.value = false
    editContractDialog.value = false
    // Patch the cached active contract so the row's Contract chip reflects the
    // new terms immediately, then let the list re-read the truth.
    const cache = employeeContracts.value[companyId.value]
    if (cache?.[employee.id]) {
      cache[employee.id] = { ...cache[employee.id], ...payload }
    }
    selectedEditEmployee.value = null
    editingContractId.value = null
    await refreshEmployees()
  } else {
    showContractUpdateConfirm.value = false
    toast.error(extractErrorMessage(error, 'Failed to update contract'))
  }
}

async function handleOpenAssignDialog(employee) {
  if (!contractTypeOptions.value.length) {
    await fetchContractTypes()
  }
  if (!eligibilityOptions.value.length) {
    await fetchEligibilityOptions()
  }
  if (!positions.value.length) {
    await fetchPositions()
  }
  if (!payrollGroups.value.length) {
    await fetchPayrollGroups()
  }
  if (!holidayTypes.value.length) {
    await fetchHolidayTypes()
  }
  if (!contributions.value.length) {
    await fetchContributions()
  }
  if (!companyMultipliers.value) {
    await fetchCompanyMultipliersForForm()
  }
  selectedAssignEmployee.value = employee
  await openAssignDialog(employee)

  // Populate defaults for new custom assignment
  if (!activeContract.value && assignForm.value.assignment_mode === 'custom') {
    // Every eligibility except the work-hours pair: those two are an either/or
    // choice, and "select everything" would send a strict *and* a flexible id.
    // A new contract starts with the mode unset, which is what the contract-type
    // admin form allows and what the select can express.
    assignForm.value.eligibilities = eligibilityOptions.value
      .filter((e) => !WORK_HOURS_ELIGIBILITY_NAMES.includes(e.name))
      .map((e) => e.id)
    assignForm.value.contributions = contributions.value.map((c) => c.id)
    assignForm.value.overtime_multiplier =
      companyMultipliers.value?.overtime_multiplier ?? defaultMultipliers.overtime ?? null
    assignForm.value.special_holiday_multiplier =
      companyMultipliers.value?.special_holiday_multiplier ??
      defaultMultipliers.special_holiday ??
      null
    assignForm.value.regular_holiday_multiplier =
      companyMultipliers.value?.regular_holiday_multiplier ??
      defaultMultipliers.regular_holiday ??
      null
    assignForm.value.night_diff_multiplier =
      companyMultipliers.value?.night_diff_multiplier ?? defaultMultipliers.night_diff ?? null
    assignForm.value.regular_holiday_ot_multiplier =
      companyMultipliers.value?.regular_holiday_ot_multiplier ??
      defaultMultipliers.regular_holiday_ot ??
      null
    assignForm.value.special_holiday_ot_multiplier =
      companyMultipliers.value?.special_holiday_ot_multiplier ??
      defaultMultipliers.special_holiday_ot ??
      null
    assignForm.value.undertime_multiplier =
      companyMultipliers.value?.undertime_multiplier ?? defaultMultipliers.undertime ?? null
  }

  // Sync eligibility display when pre-filled from existing contract
  if (activeContract.value && assignForm.value.eligibilities.length) {
    // A legacy daily + CTO contract would otherwise be unrenewable: the CTO
    // checkbox is hidden, so the form could only ever send the id back.
    assignForm.value.eligibilities = eligibilitiesForPayType(
      assignForm.value.eligibilities,
      assignForm.value.pay_type,
      eligibilityOptions.value,
    )
    const eligs = eligibilityOptions.value.filter((el) =>
      hasEligibility(assignForm.value.eligibilities, el.id),
    )
    selectedEligibilityObjectsData.value = eligs
  }

  // Whatever the form was filled from — a renewed contract's stored terms or a
  // brand-new custom default — the mode on screen is derived from the ids that
  // will actually be sent, and those ids are reduced to exactly one work-hours
  // eligibility. A contract carrying both is unshowable; one carrying neither is
  // the unset state.
  assignForm.value.work_hours_type = workHoursTypeOf(
    assignForm.value.eligibilities,
    eligibilityOptions.value,
  )
  assignForm.value.eligibilities = withWorkHoursType(
    assignForm.value.eligibilities,
    assignForm.value.work_hours_type,
    eligibilityOptions.value,
  )
}

async function handleBulkAssignDialog() {
  if (!contractTypeOptions.value.length) await fetchContractTypes()
  if (!eligibilityOptions.value.length) await fetchEligibilityOptions()
  if (!positions.value.length) await fetchPositions()
  if (!payrollGroups.value.length) await fetchPayrollGroups()
  if (!holidayTypes.value.length) await fetchHolidayTypes()
  if (!contributions.value.length) await fetchContributions()
  if (!companyMultipliers.value) await fetchCompanyMultipliersForForm()

  bulkAssignEmployeeIds.value = selectedEmployees.value.map((e) => e.id)
  payTypeAutoFilled.value = false

  assignForm.value = {
    employee_id: null,
    company_id: companyId.value,
    contract_type_id: null,
    assignment_mode: 'custom',
    // Bulk assign creates new terms for everyone selected, so — like the single
    // custom path — the mode starts unset rather than carrying both ids.
    work_hours_type: null,
    pay_type: 'monthly',
    rate: 100,
    work_hours_per_week: 48,
    position: null,
    department: null,
    payroll_group_id: null,
    payroll_group: null,
    eligibilities: eligibilityOptions.value
      .filter((e) => !WORK_HOURS_ELIGIBILITY_NAMES.includes(e.name))
      .map((e) => e.id),
    contributions: contributions.value.map((c) => c.id),
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    holiday_pay_types: [],
    overtime_multiplier:
      companyMultipliers.value?.overtime_multiplier ?? defaultMultipliers.overtime ?? null,
    special_holiday_multiplier:
      companyMultipliers.value?.special_holiday_multiplier ??
      defaultMultipliers.special_holiday ??
      null,
    regular_holiday_multiplier:
      companyMultipliers.value?.regular_holiday_multiplier ??
      defaultMultipliers.regular_holiday ??
      null,
    night_diff_multiplier:
      companyMultipliers.value?.night_diff_multiplier ?? defaultMultipliers.night_diff ?? null,
    regular_holiday_ot_multiplier:
      companyMultipliers.value?.regular_holiday_ot_multiplier ??
      defaultMultipliers.regular_holiday_ot ??
      null,
    special_holiday_ot_multiplier:
      companyMultipliers.value?.special_holiday_ot_multiplier ??
      defaultMultipliers.special_holiday_ot ??
      null,
    undertime_multiplier:
      companyMultipliers.value?.undertime_multiplier ?? defaultMultipliers.undertime ?? null,
    start_date: '',
    end_date: '',
  }
  assignDialog.value = true
}

/**
 * The assign form's submit. Only opens the confirmation — the form has already
 * validated by the time it emits, so the write waits for the second click.
 */
function handleAssignSubmit() {
  pendingAssignIds.value = [...bulkAssignEmployeeIds.value]
  showAssignConfirm.value = true
}

/**
 * The confirmation's confirm, and the only path to the write. Closes itself on
 * the way out either way: on success `assignContract` / `bulkAssignContract`
 * close the form behind it, and on failure the form stays open for a fix with
 * the recap one click away.
 */
async function confirmAssignSubmit() {
  const ids = [...pendingAssignIds.value]
  // Last sender for assign, renew and bulk — all three post from `assignForm`.
  // The pay-type field handler strips the hidden CTO id on change, but a
  // prefilled legacy contract (or an eligibilities list that failed to load,
  // leaving no id for the strip to resolve) can pass CTO through, and the
  // backend answers "LEAVE_CREDITS/OVERTIME_AS_CTO not allowed for daily pay
  // type". Reconcile at the write itself.
  if (!eligibilityOptions.value.length) await fetchEligibilityOptions()
  assignForm.value.eligibilities = eligibilitiesForPayType(
    assignForm.value.eligibilities,
    assignForm.value.pay_type,
    eligibilityOptions.value,
  )
  // TEMP DIAGNOSTIC (contract 213 daily CTO rejection) — remove once confirmed.
  console.log(
    '[cto-fix] assign/renew pay_type:',
    assignForm.value.pay_type,
    '| payload eligibilities:',
    assignForm.value.eligibilities,
    '| catalogue ids:',
    eligibilityOptions.value.map((e) => e?.id),
  )
  if (ids.length > 0) {
    const { successCount, failCount } = await bulkAssignContract(ids)
    showAssignConfirm.value = false
    // A validation failure inside the bulk write returns without closing the
    // form, so the selection is only dropped once the dialog is really gone.
    // Clearing it regardless would leave the user on a form that quietly became
    // a single-employee assign, which is not what they chose.
    if (!assignDialog.value) {
      bulkAssignEmployeeIds.value = []
      selectedEmployees.value = []
    }
    if (successCount > 0) {
      toast.success(`Contract assigned to ${successCount} employee(s)`)
    }
    if (failCount > 0) {
      toast.warning(`${failCount} assignment(s) failed`)
    }
  } else {
    await assignContract()
    showAssignConfirm.value = false
  }
}

/**
 * Bulk terminate — the gate, then the write.
 *
 * Ask first, commit second. `bulkTerminateConfirm` holds the wording built by
 * `buildTerminateConfirm` and is non-null only while the dialog is up, so the
 * `ConfirmDialog` below renders nothing at all otherwise. The write lives in
 * `commitBulkTerminate` rather than inline because the dialog's `loading` has to
 * cover it: while a batch is in flight the action button is held down and the
 * dialog cannot be dismissed, which is what stops a second click writing the
 * same terminations twice.
 */
const bulkTerminateConfirm = ref(null)
const bulkTerminating = ref(false)

function handleBulkTerminateDialog() {
  const active = selectedActiveEmployees.value
  if (active.length === 0) {
    toast.warning('No active employees selected')
    return
  }

  bulkTerminateConfirm.value = buildTerminateConfirm({ count: active.length })
}

async function commitBulkTerminate() {
  const active = selectedActiveEmployees.value
  if (!active.length) {
    bulkTerminateConfirm.value = null
    return
  }

  bulkTerminating.value = true
  try {
    const ids = active.map((e) => e.id)
    const { successCount, failCount } = await bulkTerminateEmployees(ids)
    selectedEmployees.value = []
    if (successCount > 0) {
      toast.success(`${successCount} employee(s) terminated`)
    }
    if (failCount > 0) {
      toast.warning(`${failCount} termination(s) failed`)
    }
  } finally {
    bulkTerminating.value = false
    bulkTerminateConfirm.value = null
  }
}

async function bulkTerminateEmployees(employeeIds) {
  let successCount = 0
  let failCount = 0

  for (const empId of employeeIds) {
    try {
      const emp = employees.value.find((e) => e.id === empId)
      const cid = emp?.companies?.[0]?.company_id
      const payload = cid
        ? { companies: [{ company_id: cid, employment_status: 'terminated' }] }
        : {}
      const response = await terminateEmployeeApi(empId, payload)

      const idx = employees.value.findIndex((e) => e.id === empId)
      if (idx !== -1) {
        employees.value[idx] = { ...response, is_active: false, status: 'terminated' }
      }
      successCount++
    } catch {
      failCount++
    }
  }

  filteredEmployees.value = [...employees.value]
  sortEmployees()

  return { successCount, failCount }
}

/**
 * Why this form does not just call `extractErrorMessage`.
 *
 * The create-employee endpoint refuses on several fields at once — username
 * taken *and* email malformed — and the add modal marks none of them inline, so
 * the toast is the only place a person can read them. `extractErrorMessage`
 * deliberately returns the first field error only, which would hide the rest.
 *
 * The named keys and the shared formatter still do the work at either end: the
 * formatter is what catches a Django HTML error page, a 5xx and a dropped
 * connection, none of which a walk over field names can describe.
 */
function addEmployeeErrorMessage(error) {
  const data = error?.response?.data
  const named = data?.message || data?.detail || data?.error
  if (named) return String(named)

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const fields = Object.entries(data)
      .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}`)
      .join(' | ')
    if (fields) return fields
  }

  return extractErrorMessage(error, 'Failed to add employee')
}

const resetAddForm = () => {
  addForm.value = {
    user: { username: '', email: '', first_name: '', middle_name: '', last_name: '' },
    password: '',
    user_role: null,
    civil_status: '',
    address: '',
    phone_number: '',
    emergency_contact: '',
    birthday: '',
    bank_acct: '',
    timezone: '',
  }
  confirmPassword.value = ''
  avatarFile.value = null
  avatarPreview.value = null
}

const cancelEdit = () => {
  showEditModal.value = false
  editAvatarFile.value = null
  editAvatarPreview.value = null
  editForm.value = {
    user: { id: 0, username: '', email: '', first_name: '', last_name: '' },
    user_role: null,
    civil_status: '',
    address: '',
    phone_number: '',
    emergency_contact: '',
    birthday: '',
    bank_acct: '',
    timezone: '',
  }
}

/**
 * The row menu's Cancel action, committed.
 *
 * The status is chosen in the dialog; this is the write behind its `confirm`,
 * reachable only from there, so the button's `:loading` covers the request.
 * Which endpoint runs is `setEmployeeStatus`'s call — a separated status takes
 * the separation path (contracts ended, devices deactivated), anything else is
 * a plain status change.
 *
 * The row is re-read rather than patched in place: the status that comes back
 * carries its own name, and the list's `status` field arrives in more than one
 * shape, so guessing what to write into the row would be guessing.
 */
const updateEmployeeStatus = async (status) => {
  const employee = employeeStatusTarget.value
  if (!employee?.id || !status?.id) return

  try {
    updatingStatus.value = true
    await setEmployeeStatusApi(employee.id, status)
    toast.success(`Employee ${getFullName(employee)} is now ${status.name}`)
    showStatusDialog.value = false
    employeeStatusTarget.value = {}
    await refreshEmployees()
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Failed to update employment status'))
  } finally {
    updatingStatus.value = false
  }
}

const restoreEmployee = async () => {
  try {
    restoring.value = true
    const cid = employeeToRestore.value.companies?.[0]?.company_id
    const payload = {
      companies: [{ company_id: cid, employment_status: 'active' }],
      is_active: true,
      status: 'active',
    }
    const response = await restoreEmployeeApi(employeeToRestore.value.id, payload)

    const employeeIndex = employees.value.findIndex((e) => e.id === employeeToRestore.value.id)
    if (employeeIndex !== -1) {
      employees.value[employeeIndex] = { ...response, is_active: true, status: 'active' }
    }
    filterEmployees()

    toast.success(
      `Employee ${getFullName(employeeToRestore.value)} has been restored successfully.`,
    )
    showRestoreDialog.value = false
    employeeToRestore.value = {}
    await refreshEmployees()
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Failed to restore employee'))
  } finally {
    restoring.value = false
  }
}

const handleAvatarSelect = (file) => {
  avatarFile.value = file
  const reader = new FileReader()
  reader.onload = (e) => {
    avatarPreview.value = e.target.result
  }
  reader.readAsDataURL(file)
}

const handleEditAvatarSelect = (file) => {
  editAvatarFile.value = file
  const reader = new FileReader()
  reader.onload = (e) => {
    editAvatarPreview.value = e.target.result
  }
  reader.readAsDataURL(file)
}

const removeAvatar = () => {
  avatarFile.value = null
  avatarPreview.value = null
}

const removeEditAvatar = () => {
  editAvatarFile.value = null
  editAvatarPreview.value = null
}

// Search runs over the whole in-memory list on every keystroke, which is wasted
// work on a few thousand employees. A short debounce keeps typing responsive
// without making the result feel laggy.
let searchTimer = null

function onSearchInput() {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => filterEmployees({ resetPage: true }), 180)
}

const showSearchHint = computed(() => !searchFocused.value && !searchTerm.value && !isTablet.value)

// "/" focuses search, the convention in most tools with a list this long.
// Ignored while the user is already typing somewhere, so it never swallows a
// literal slash.
function onGlobalKey(e) {
  if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  e.preventDefault()
  searchRef.value?.focus()
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKey)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKey)
  clearTimeout(searchTimer)
})

const onPageChange = (newPage) => {
  employeePage.value = newPage
}

const onPageSizeChange = (newSize) => {
  employeePageSize.value = newSize
  employeePage.value = 1
}

// `resetPage` is for user-driven filter changes (typing a search, picking a
// status): the result set is new, so page 1 is where the matches are. A refresh
// or an in-place row patch passes it as false and keeps the reader where they
// were — clamped, so a list that shrank never leaves them on an empty page.
const filterEmployees = ({ resetPage = false } = {}) => {
  let filtered = employees.value

  // Optional-chained because the search field is `clearable`: Quasar sets the
  // model to null rather than '' when the clear button is used.
  if (searchTerm.value?.trim()) {
    const term = searchTerm.value.toLowerCase()
    filtered = filtered.filter((emp) => {
      return (
        (getFullName(emp) || '').toLowerCase().includes(term) ||
        (getEmail(emp) || '').toLowerCase().includes(term) ||
        (getPhoneNumber(emp) || '').toLowerCase().includes(term) ||
        (getRole(emp) || '').toLowerCase().includes(term) ||
        (statusLabelOf(emp) || '').toLowerCase().includes(term) ||
        // The category word too, so searching "inactive" finds somebody whose
        // company calls the status "On leave".
        employmentStatusCategoryLabel(statusCategoryOf(emp)).toLowerCase().includes(term)
      )
    })
  }

  if (statusFilter.value !== 'all') {
    filtered = filtered.filter((emp) => statusCategoryOf(emp) === statusFilter.value)
  }

  // An employee whose group cannot be resolved is excluded while a group is
  // selected — "show me group A" should not fall back to including unknowns.
  if (payrollGroupFilter.value !== null) {
    filtered = filtered.filter(
      (emp) => String(employeePayoutGroupId(emp) ?? '') === String(payrollGroupFilter.value),
    )
  }

  if (roleFilter.value !== 'all') {
    const wantIntern = roleFilter.value === 'intern'
    filtered = filtered.filter((emp) => isInternRole(emp) === wantIntern)
  }

  filteredEmployees.value = filtered
  sortEmployees()

  if (resetPage) {
    employeePage.value = 1
  } else {
    const maxPage = Math.max(1, Math.ceil(filtered.length / employeePageSize.value))
    if (employeePage.value > maxPage) employeePage.value = maxPage
  }
}

const sortEmployees = () => {
  const sorted = [...filteredEmployees.value]

  switch (sortBy.value) {
    case 'Newest':
      sorted.sort((a, b) => {
        const aTerm = isSeparated(a) ? 1 : 0
        const bTerm = isSeparated(b) ? 1 : 0
        if (aTerm !== bTerm) return aTerm - bTerm
        return new Date(b.last_date_updated || 0) - new Date(a.last_date_updated || 0)
      })
      break
    case 'Oldest':
      sorted.sort((a, b) => {
        const aTerm = isSeparated(a) ? 1 : 0
        const bTerm = isSeparated(b) ? 1 : 0
        if (aTerm !== bTerm) return aTerm - bTerm
        return new Date(a.last_date_updated || 0) - new Date(b.last_date_updated || 0)
      })
      break
    case 'A-Z':
      sorted.sort((a, b) => {
        const aTerm = isSeparated(a) ? 1 : 0
        const bTerm = isSeparated(b) ? 1 : 0
        if (aTerm !== bTerm) return aTerm - bTerm
        return getFullName(a).toLowerCase().localeCompare(getFullName(b).toLowerCase())
      })
      break
    case 'Z-A':
      sorted.sort((a, b) => {
        const aTerm = isSeparated(a) ? 1 : 0
        const bTerm = isSeparated(b) ? 1 : 0
        if (aTerm !== bTerm) return aTerm - bTerm
        return getFullName(b).toLowerCase().localeCompare(getFullName(a).toLowerCase())
      })
      break
  }

  filteredEmployees.value = sorted
}

// Modal Actions
const openAddModal = () => {
  resetAddForm()
  addForm.value = {
    user: { username: '', email: '', first_name: '', middle_name: '', last_name: '' },
    password: '',
    user_role: null,
    civil_status: '',
    address: '',
    phone_number: '',
    emergency_contact: '',
    birthday: '',
    bank_acct: '',
    timezone: '',
  }
  showAddModal.value = true
}

const viewEmployeePhoto = (employee) => {
  selectedPhotoUrl.value = employee?.user?.picture_url || ''
  showPhotoViewer.value = true
}

const viewEmployee = async (emp) => {
  const detailed = await fetchEmployeeDetails(emp.id)
  if (detailed) {
    const localEmp = employees.value.find((e) => e.id === emp.id)
    selectedEmployee.value = {
      ...detailed,
      is_active: localEmp?.is_active ?? detailed.is_active,
      status: localEmp?.status ?? detailed.status,
      companies: localEmp?.companies ?? detailed.companies,
    }
    showViewModal.value = true
  }
}

const editEmployee = async (emp) => {
  const detailed = await fetchEmployeeDetails(emp.id)
  if (!detailed) return

  selectedEmployee.value = detailed

  const roleNameFromCompany = detailed.companies?.[0]?.user_role?.name || ''
  const matchingRole =
    roleOptions.value.find(
      (role) =>
        role.name?.toLowerCase() ===
        (detailed.user_role_name || detailed.user_role?.name || roleNameFromCompany).toLowerCase(),
    ) || null

  editForm.value = {
    user: {
      id: detailed.user?.id || 0,
      username: detailed.user?.username || '',
      email: detailed.user?.email || '',
      first_name: detailed.user?.first_name || '',
      middle_name: detailed.user?.middle_name || '',
      last_name: detailed.user?.last_name || '',
    },
    user_role: matchingRole || detailed.user_role || null,
    civil_status: detailed.civil_status || '',
    address: detailed.address || '',
    phone_number: detailed.phone_number || '',
    emergency_contact: detailed.emergency_contact || '',
    birthday: detailed.birthday || '',
    bank_acct: detailed.bank_acct || '',
    timezone: detailed.timezone || '',
  }

  showEditModal.value = true
}

/** Opens the status dialog. The write lives in `updateEmployeeStatus`, above. */
const openStatusDialog = async (emp) => {
  employeeStatusTarget.value = emp
  currentEmploymentStatus.value = null
  loadingCurrentStatus.value = false
  showStatusDialog.value = true
  // A fresh cache answers at once; only a cold or aged-out one costs a request.
  fetchEmploymentStatuses()

  // Claimed on every open, including the no-pk one, so a read still in flight
  // for the previous employee can never land on this one.
  const token = statusDetailGuard.next()

  // The employee's own status, by pk. No pk on the row (a code-only payload) is
  // normal rather than exceptional: the dialog keeps its code/name fallbacks.
  const statusId = employmentStatusIdOf(emp)
  if (statusId == null) return

  loadingCurrentStatus.value = true
  try {
    const status = await fetchEmploymentStatus(statusId)
    if (!statusDetailGuard.isCurrent(token)) return
    currentEmploymentStatus.value = status
  } finally {
    if (statusDetailGuard.isCurrent(token)) loadingCurrentStatus.value = false
  }
}

const confirmRestore = (emp) => {
  employeeToRestore.value = emp
  showRestoreDialog.value = true
}

const cancelAdd = () => {
  showAddModal.value = false
  resetAddForm()
}

// ─── Balance Modal Actions ──────────────────────────────────────────────────

const openLeaveBalanceModal = async (emp) => {
  selectedBalanceEmployee.value = emp
  showLeaveBalanceModal.value = true
  if (!leaveTypes.value.length) {
    await fetchLeaveTypes(companyId.value, { usesBalance: true })
  }
  // The row's balances are loaded lazily for whatever is on screen, so a row
  // opened before that pass landed has none — fetch them here too, since a set
  // that cannot say what it is replacing is the one this modal must not do
  // quietly. Failure is silent: the modal degrades to its wording-only hint.
  if (emp && emp._balance === undefined) {
    const balances = await fetchEmployeeBalances(companyId.value, emp.id)
    if (balances && selectedBalanceEmployee.value?.id === emp.id) {
      const index = employees.value.findIndex((e) => e.id === emp.id)
      if (index !== -1) employees.value[index] = { ...employees.value[index], _balance: balances }
      selectedBalanceEmployee.value = { ...selectedBalanceEmployee.value, _balance: balances }
    }
  }
}

const openCtoBalanceModal = (emp) => {
  selectedBalanceEmployee.value = emp
  showCtoBalanceModal.value = true
}

const openCtoTransactionsModal = (emp) => {
  selectedCtoTransactionsEmployee.value = emp
  showCtoTransactionsModal.value = true
}

const openAllowanceModal = (emp) => {
  selectedAllowanceEmployee.value = emp
  showAllowanceModal.value = true
}

const openIdentityDocumentsModal = (emp) => {
  selectedIdentityDocumentsEmployee.value = emp
  showIdentityDocumentsModal.value = true
}

const openLeaveAccrualModal = (emp) => {
  selectedLeaveAccrualEmployee.value = emp
  showLeaveAccrualModal.value = true
}

/**
 * Grant or correct a leave balance.
 *
 * The modal decides which of the two endpoints this is (`add` tops the balance
 * up, `set` replaces it) and the company comes from the workspace switcher, not
 * from the employee's own company list — a person can belong to more than one,
 * and writing a balance into whichever happened to be first is how a grant
 * lands in the wrong workspace.
 */
const handleLeaveBalanceSubmit = async ({ mode, payload }) => {
  try {
    if (!companyId.value) {
      toast.error('Select a company before granting leave', { icon: 'error' })
      return
    }
    await writeLeaveBalance({ ...payload, company_id: parseInt(companyId.value, 10) }, mode)
    toast.success(mode === 'set' ? 'Leave balance set' : 'Leave balance added', {
      icon: 'check_circle',
    })
    showLeaveBalanceModal.value = false
    // Refresh this row first so the grant shows immediately, then re-read the
    // whole list so the rest of the table is current too.
    const empId = selectedBalanceEmployee.value?.id
    if (empId) {
      const updated = await fetchEmployeeBalances(companyId.value, empId)
      if (updated) {
        const empIndex = employees.value.findIndex((e) => e.id === selectedBalanceEmployee.value.id)
        if (empIndex !== -1) {
          employees.value[empIndex] = { ...employees.value[empIndex], _balance: updated }
          filteredEmployees.value = [...filteredEmployees.value]
        }
      }
    }
    await refreshEmployees()
  } catch (e) {
    const msg = extractErrorMessage(
      e,
      mode === 'set' ? 'Failed to set leave balance' : 'Failed to add leave balance',
    )
    toast.error(msg, { icon: 'error' })
  }
}

const handleAddCtoBalance = async (payload) => {
  try {
    await addCtoBalance(payload)
    toast.success('CTO balance added successfully', { icon: 'check_circle' })
    showCtoBalanceModal.value = false
    // Refresh this row first so the grant shows immediately, then re-read the
    // whole list so the rest of the table is current too.
    const empId = selectedBalanceEmployee.value?.id
    if (empId) {
      const updated = await fetchEmployeeBalances(companyId.value, empId)
      if (updated) {
        const empIndex = employees.value.findIndex((e) => e.id === selectedBalanceEmployee.value.id)
        if (empIndex !== -1) {
          employees.value[empIndex] = { ...employees.value[empIndex], _balance: updated }
          filteredEmployees.value = [...filteredEmployees.value]
        }
      }
    }
    await refreshEmployees()
  } catch (e) {
    const msg = extractErrorMessage(e, 'Failed to add CTO balance')
    toast.error(msg, { icon: 'error' })
  }
}

const updateAssignField = ({ field, value }) => {
  assignForm.value[field] = value

  // The work-hours select is the only writer of that mode. Both ids are removed
  // and the chosen one put back, so `eligibilities` cannot end up carrying a
  // strict and a flexible id at once.
  if (field === 'work_hours_type') {
    assignForm.value.eligibilities = withWorkHoursType(
      assignForm.value.eligibilities,
      value,
      eligibilityOptions.value,
    )
  }

  // Pay type seeds the sensible starting hours — but only when a person picks
  // it. This used to be a watcher on `pay_type`, which also fired while
  // `openAssignDialog` was prefilling from the employee's active contract,
  // overwriting a stored 40 with 48 and posting that back on renew.
  if (field === 'pay_type') {
    // The CTO checkbox only shows for monthly; clear the hidden id so the
    // payload cannot carry "CTO not allowed for daily pay type".
    assignForm.value.eligibilities = eligibilitiesForPayType(
      assignForm.value.eligibilities,
      value,
      eligibilityOptions.value,
    )
    if (value) {
      // Daily is an eight-hour day; monthly and hourly start full-time.
      assignForm.value.work_hours_per_week = workHoursDefaultFor(value)
    }
    if (!assignForm.value.rate || assignForm.value.rate < 100) {
      assignForm.value.rate = 100
    }
  }
}

watch(sortBy, () => {
  sortEmployees()
})

// The status and site selects re-run the whole filter chain. Sort has its own
// watcher above because it only needs to reorder, not re-filter.
watch([statusFilter, payrollGroupFilter, roleFilter], () => {
  filterEmployees({ resetPage: true })
})

// The status catalogue can land after the first render (or after a company
// switch), and it is what turns a row's status pk into a category. Re-apply the
// active filter and sort once it arrives so an Inactive employee cannot sit in an
// "Active" result set that was computed while the catalogue was still empty.
watch(employmentStatusLookup, () => {
  filterEmployees()
})

// Contracts are only fetched once a payout group is actually selected, then
// cached (module-level, shared with the Schedule and Attendance pages).
watch(payrollGroupFilter, async (groupId) => {
  if (!groupId) return
  await ensurePayoutGroups(employees.value.map((emp) => emp.id))
  filterEmployees({ resetPage: true })
})

// Lazy-load contract / balance data for whatever rows are actually on screen.
// Keyed on the visible ids, not on [employeePage, employeePageSize]: searching,
// filtering and sorting all change which employees are rendered without touching
// the page number, and those rows showed a blank Payout Group / Contract column
// because nothing ever fetched them. The id key also makes this idempotent —
// fetchContracts / fetchBalances reassign `filteredEmployees` to re-render, which
// would re-trigger a watcher that keyed on array identity.
const visibleEmployeeKey = computed(() => paginatedEmployees.value.map((emp) => emp.id).join(','))

watch(visibleEmployeeKey, (key) => {
  if (key) fetchPageData()
})

/**
 * Re-read balances when something else in the app says they moved.
 *
 * An approval made on the Request page spends an employee's leave, and that page
 * has no way to reach a row on this one — they are separate routes and this app
 * has no keep-alive, so the approver and the reader of this table are never
 * mounted together. The shared `balancesRevision` counter is how the news
 * crosses that gap: the writer bumps it, and whoever renders balances next
 * refetches.
 *
 * Only the rows on screen are dropped, then handed back to `fetchPageData`, which
 * is the same lazy path a page change or a search already takes. A full
 * `fetchEmployees` would work too, but it throws away the contract cache and
 * re-applies the reader's filters, and none of that is stale here — only the
 * balances are.
 */
watch(balancesRevision, () => {
  paginatedEmployees.value.forEach((emp) => {
    emp._balance = undefined
  })
  fetchPageData()
})

// Runs once on mount (`immediate: true`) and again on every workspace switch, so
// opening the page always re-reads the list from the network rather than showing
// whatever was on screen last time. On a switch the previously loaded rows, the
// contract cache and the payout-group filter are all dropped first — ids from the
// other company mean nothing here.
let initialised = false
watch(
  companyId,
  async (newId, oldId) => {
    if (!newId) return
    if (initialised && newId === oldId) return

    const switchingCompany = initialised
    initialised = true

    if (switchingCompany) {
      employees.value = []
      filteredEmployees.value = []
      employeeContracts.value = {}
      selectedEmployees.value = []
      payrollGroupFilter.value = null
      employeePage.value = 1
    }

    await Promise.all([
      fetchRoles(),
      // Feeds the payout-group filter; replaced fetchSites() here.
      fetchPayrollGroups(),
      fetchContractTypes(),
      fetchDepartments(),
      fetchEligibilityOptions(),
      fetchPositions(),
      fetchHolidayTypes(),
      fetchContributions(),
      // Labels every row's status and gives the filter its three categories.
      // Cached per company, so a revisit costs nothing.
      fetchEmploymentStatuses(),
    ])
    await fetchEmployees()
  },
  { immediate: true },
)
</script>

<style scoped>
/* ============================================================================
   EMPLOYEES PAGE
   ----------------------------------------------------------------------------
   Built on the app design system in src/css/dashboard.scss. Was one monolithic
   white card holding header, stats, table and pagination; it is now three
   stacked regions — page header, KPI tiles, list card — so the page has an
   entry point instead of opening straight into chrome.
   ========================================================================== */
.emp-page {
  display: flex;
  flex-direction: column;
  gap: var(--dash-gap);
}

/* ── Page header ── */
.emp-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.emp-head__titles {
  min-width: 0;
}

.emp-head__title {
  margin: 0;
  font-size: var(--wg-t-xl);
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--dash-ink);
  line-height: 1.2;
}

.emp-head__sub {
  margin: 3px 0 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

/* ── Buttons ── */
.btn-primary {
  height: 38px;
  padding: 0 16px;
  border-radius: var(--dash-r-md);
  background: var(--dash-brand);
  color: #fff;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}
.btn-primary:hover {
  background: var(--dash-brand-hover);
}

.btn-outline {
  height: 32px;
  padding: 0 11px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
}
.btn-outline--danger {
  color: var(--dash-critical);
}

.btn-quiet {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-3);
  padding: 0 8px;
}

/* ── List card ──
   No `overflow: visible` here. It was defeating the `overflow: hidden` that
   clips .dash-panel's rounded corners, so the footer's fill painted square over
   the bottom two while the top two stayed round. Quasar teleports select and
   menu popups to the body, so nothing inside needs to escape the card anyway. */
.emp-list {
  /* Rows and the footer are clipped to the card's radius on all four corners. */
  overflow: clip;
}

/* ── Toolbar ── */
.emp-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dash-line);
  flex-wrap: wrap;
  transition: background var(--dash-fast) var(--dash-ease);
}
/* Selection is a state of the toolbar, marked by a tint, not a second bar. */
.emp-toolbar--selecting {
  background: var(--dash-accent-bg);
  border-bottom-color: var(--dash-info-line);
}

/* Search takes the slack rather than a fixed 320px. At 1024–1280 a fixed search
   plus three fixed filters overflowed the row and wrapped the count onto its
   own line; now search absorbs the difference and the filters keep their size. */
.emp-search {
  flex: 1 1 200px;
  min-width: 0;
  max-width: 340px;
}
.emp-search :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
/* Border and focus ring come from `.dash-field` in the design system. */
.emp-search :deep(.q-field__native) {
  font-size: var(--wg-t-sm);
  color: var(--dash-ink);
}
.emp-search :deep(.q-field__marginal) {
  height: 34px;
  color: var(--dash-ink-4);
}

/* ── Keyboard hint ── */
.emp-kbd {
  font-family: inherit;
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  line-height: 1;
  color: var(--dash-ink-4);
  background: var(--dash-n-100);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-xs);
  padding: 3px 6px;
  min-width: 18px;
  text-align: center;
}

/* ── Filter selects ──
   Compact, label-above-value fields so three of them fit on one line without
   reading as a form. */
.emp-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.emp-filter {
  width: 148px;
  flex-shrink: 0;
}
.emp-filter--wide {
  width: 166px;
}
.emp-filter :deep(.q-field__control) {
  height: 34px;
  min-height: 34px;
  padding: 0 8px 0 10px;
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}
/* No vertical padding games: with the label gone the value is simply centred. */
.emp-filter :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink);
  padding: 0;
  min-height: 34px;
}
.emp-filter :deep(.q-field__marginal) {
  height: 34px;
  min-width: 0;
  padding: 0;
  color: var(--dash-ink-4);
}
.emp-filter :deep(.q-field__prepend) {
  padding-right: 7px;
}
.emp-filter :deep(.q-field__append) {
  padding-left: 2px;
}

.emp-toolbar__count {
  margin-left: auto;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ── Applied filters ── */
.emp-applied {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 9px 16px;
  border-bottom: 1px solid var(--dash-line);
  background: var(--dash-n-25);
}

.emp-applied__label {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-4);
  white-space: nowrap;
}

.emp-applied__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  padding: 3px 7px 3px 9px;
  border-radius: var(--dash-r-sm);
  border: 1px solid var(--dash-line-strong);
  background: var(--dash-surface);
  font-family: inherit;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
  cursor: pointer;
  transition:
    border-color var(--dash-fast) var(--dash-ease),
    color var(--dash-fast) var(--dash-ease);
}
.emp-applied__chip:hover {
  border-color: var(--dash-critical-line);
  color: var(--dash-critical);
}
.emp-applied__chip:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-surface),
    0 0 0 4px var(--dash-accent-ring);
}

.emp-applied__chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.emp-toolbar__selected {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-accent);
  white-space: nowrap;
}

.emp-toolbar__actions {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

/* ── Footer ── */
.emp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 16px;
  border-top: 1px solid var(--dash-line);
  background: var(--dash-n-25);
  flex-wrap: wrap;
}

.emp-foot__left {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.emp-foot__range {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
  white-space: nowrap;
}

.emp-foot__size {
  width: 132px;
}
.emp-foot__size :deep(.q-field__control) {
  height: 32px;
  min-height: 32px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-surface);
}
/* `min-height` + zeroed padding are what let the text centre: Quasar gives the
   native a 28px line-height and 6px of vertical padding, which is exactly the
   40px of a dense control. Squashing the control to 32px without touching the
   native leaves a 40px box stretched inside a 32px one, so the label sits off
   centre. Same treatment as the Attendance, Schedule and Disbursement footers. */
.emp-foot__size :deep(.q-field__native) {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  min-height: 32px;
  padding: 0;
}
.emp-foot__size :deep(.q-field__marginal) {
  height: 32px;
  color: var(--dash-ink-4);
}

.emp-pager :deep(.q-btn) {
  min-width: 30px;
  min-height: 30px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-3);
}
.emp-pager :deep(.q-btn:hover) {
  background: var(--dash-n-100);
  color: var(--dash-ink);
}
.emp-pager :deep(.q-btn--active) {
  background: var(--dash-surface);
  border: 1px solid var(--dash-line-strong);
  color: var(--dash-ink);
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs);
}

/* ============================================================================
   RESPONSIVE
   ----------------------------------------------------------------------------
   Four stages rather than one breakpoint, because three different things need
   to give way at three different widths:

     >= 1280   full table, up to 2-3 leave columns, filters and count inline
     1025-1279 table on a reduced column budget; result count drops
     <= 1024   EmployeeCardList replaces the table entirely — no sideways scroll
     < 640     single-column cards, filters two-up, footer stacks
   ========================================================================== */

/* Laptop: the count is the first thing to go — it is a nicety, and the filters
   are not. */
@media (max-width: 1279px) {
  .emp-toolbar__count {
    display: none;
  }
}

@media (max-width: 1024px) {
  .emp-head__title {
    font-size: var(--wg-t-xl);
  }
  .emp-toolbar {
    padding: 10px 14px;
  }
  /* Search claims its own line so the three filters can share the next one at
     full width instead of one of them being orphaned. */
  .emp-search {
    flex: 1 1 100%;
    max-width: none;
  }
  .emp-filters {
    width: 100%;
  }
  .emp-filter,
  .emp-filter--wide {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
  }
  .emp-applied {
    padding: 9px 14px;
  }
  .emp-foot {
    padding: 10px 14px;
  }
}

@media (max-width: 768px) {
  .emp-head {
    align-items: stretch;
  }
  .emp-head .btn-primary {
    width: 100%;
  }
  /* Bulk actions get their own line and split it evenly, so neither is the
     awkward one that wraps alone. */
  .emp-toolbar__actions {
    width: 100%;
  }
  .emp-toolbar__actions .btn-outline {
    flex: 1;
  }
}

@media (max-width: 640px) {
  /* Three selects side by side stop being tappable at phone width. */
  .emp-filter,
  .emp-filter--wide {
    flex: 1 1 calc(50% - 4px);
  }
  .emp-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .emp-foot__left {
    justify-content: space-between;
  }
  .emp-foot__size {
    width: 124px;
  }
  .emp-pager {
    align-self: center;
  }
}

/* Filter dropdown panels. Unscoped because QSelect teleports its popup to the
   body, out of this component's style scope. */
.emp-popup {
  border-radius: var(--dash-r-md) !important;
  border: 1px solid var(--dash-line);
  box-shadow: var(--dash-shadow-lg) !important;
  padding: 4px;
}
.emp-popup .q-item {
  min-height: 32px;
  padding: 0 9px;
  border-radius: var(--dash-r-sm);
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
}
.emp-popup .q-item:hover {
  background: var(--dash-n-50);
  color: var(--dash-ink);
}
.emp-popup .q-item--active {
  background: var(--dash-accent-bg);
  color: var(--dash-accent);
  font-weight: 600;
}
</style>
