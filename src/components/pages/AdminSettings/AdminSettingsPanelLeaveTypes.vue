<template>
  <div class="table-section">
    <div class="table-header">
      <div class="table-title-section">
        <h2 class="table-title">Leave types</h2>
        <p class="table-subtitle">What can be filed, and how its balances behave</p>
      </div>
      <div class="table-actions">
        <q-btn
          color="primary"
          label="Add leave type"
          icon="add"
          class="add-btn"
          @click="openDialog"
        />
      </div>
    </div>

    <div class="modern-table-container">
      <!-- Built from the live `columns`, so the placeholder shares the real
           table's columns, labels and alignment. -->
      <template v-if="loading">
        <TableSkeleton :columns="columns" :min-width="tableMinWidth" />
      </template>
      <template v-else-if="!filteredLeaveTypes.length">
        <!-- A header strip over an empty grid reads as a table that failed to
             load; the centred state says which of the two it is and, when the
             search is what hid the rows, offers the way back. -->
        <div class="dash-empty lt-empty">
          <span class="dash-featured-icon"><q-icon name="o_event_busy" size="20px" /></span>
          <p class="dash-empty__title">
            {{ searchQuery ? 'No leave types match' : 'No leave types yet' }}
          </p>
          <p class="dash-empty__sub">
            {{
              searchQuery
                ? `Nothing here is called “${searchQuery}”.`
                : 'Add the leave your people can file — sick leave, vacation, and any statutory leave you carry.'
            }}
          </p>
          <q-btn
            v-if="!searchQuery"
            label="Add leave type"
            icon="add"
            class="dash-modal__submit lt-empty__btn"
            unelevated
            @click="openDialog"
          />
        </div>
      </template>
      <div
        v-else
        ref="scrollEl"
        class="dash-sticky-table dash-scroll-x--reveal"
        :class="{
          'is-pannable': pannable,
          'is-scrolling': scrolling,
          'is-dragging': dragging,
        }"
        :style="{ '--dash-grid-min': `${tableMinWidth}px` }"
        role="region"
        aria-label="Leave types table"
        @pointerenter="measurePannable"
        @pointerdown.capture="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @scroll.passive.capture="onScroll"
      >
        <StickyTableHead
          v-if="!loading"
          :columns="columns"
          :scroll-left="headerScrollLeft"
          :min-width="tableMinWidth"
        />
        <q-table
          :rows="filteredLeaveTypes"
          :columns="columns"
          row-key="id"
          flat
          wrap-cells
          hide-header
          class="dash-qtable settings-table"
          hide-pagination
          :rows-per-page-options="[0]"
        >
          <template v-slot:body="props">
            <q-tr class="table-body-row">
              <q-td key="name" :props="props" class="table-body-cell">
                <span class="item-name">{{ props.row.name }}</span>
                <span v-if="props.row.description" class="lt-desc">{{
                  props.row.description
                }}</span>
              </q-td>

              <q-td key="attributes" :props="props" class="table-body-cell">
                <div class="lt-chips">
                  <span
                    v-for="chip in attributesFor(props.row)"
                    :key="chip.key"
                    class="lt-chip"
                    :class="`lt-chip--${chip.tone}`"
                    >{{ chip.label }}</span
                  >
                </div>
              </q-td>

              <!-- The policy count opens the dialog that changes it, so the
                   figure and the way to act on it are the same control. -->
              <q-td key="policies" :props="props" class="table-body-cell">
                <button
                  v-if="summaryFor(props.row).hasAny"
                  type="button"
                  class="lt-policy-cell"
                  @click="openPolicies(props.row)"
                  :aria-label="`Policy settings for ${props.row.name}`"
                >
                  <span class="lt-policy-primary">
                    {{ summaryFor(props.row).total }}
                    {{ summaryFor(props.row).total === 1 ? 'policy' : 'policies' }}
                  </span>
                  <span class="lt-policy-secondary">{{ detailFor(props.row) }}</span>
                </button>
                <button
                  v-else
                  type="button"
                  class="lt-policy-cell lt-policy-cell--none"
                  @click="openPolicies(props.row)"
                  :aria-label="`Add policy settings for ${props.row.name}`"
                >
                  <span class="lt-policy-primary">No settings</span>
                  <span class="lt-policy-secondary">No cap, no fallback</span>
                </button>
              </q-td>

              <q-td key="actions" :props="props" class="table-body-cell actions-cell">
                <q-btn flat round dense icon="more_horiz" class="action-menu-btn">
                  <q-menu anchor="bottom right" self="top right" class="action-dropdown">
                    <q-list dense style="min-width: 170px">
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item"
                        @click="openEditDialog(props.row)"
                      >
                        <q-item-section side><q-icon name="edit" size="16px" /></q-item-section>
                        <q-item-section>Edit leave type</q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item"
                        @click="openPolicies(props.row)"
                      >
                        <q-item-section side><q-icon name="rule" size="16px" /></q-item-section>
                        <q-item-section>Policy settings</q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item dropdown-item-danger"
                        @click="deleteLeaveType(props.row)"
                      >
                        <q-item-section side
                          ><q-icon name="delete" size="16px" color="negative"
                        /></q-item-section>
                        <q-item-section>Delete</q-item-section>
                      </q-item>
                    </q-list>
                  </q-menu>
                </q-btn>
              </q-td>
            </q-tr>
          </template>
        </q-table>
      </div>
    </div>

    <!-- ── Add / edit ───────────────────────────────────────────────────────-->
    <q-dialog v-model="dialog" persistent>
      <q-card class="dash-modal dash-modal--lg">
        <q-card-section class="dash-modal__head">
          <div class="dash-modal__head-main">
            <q-avatar size="38px" class="dash-modal__head-icon">
              <q-icon name="event_busy" size="22px" />
            </q-avatar>
            <div class="dash-modal__head-titles">
              <div class="dash-modal__title">
                {{ editing ? 'Edit leave type' : 'Add leave type' }}
              </div>
              <div class="dash-modal__sub">What can be filed, and how it behaves</div>
            </div>
          </div>
          <q-btn icon="close" flat round dense aria-label="Close" v-close-popup />
        </q-card-section>

        <q-form @submit.prevent="submit" class="dash-modal__form">
          <q-card-section class="dash-modal__body">
            <div class="dash-modal__group">
              <p class="dash-modal__group-label">Leave type</p>
              <div class="dash-modal__grid">
                <label class="dash-modal__field dash-modal__span-2">
                  <span class="dash-modal__field-label">
                    Name<span class="dash-modal__req">*</span>
                  </span>
                  <q-input
                    v-model="form.name"
                    outlined
                    dense
                    hide-bottom-space
                    class="dash-field"
                    placeholder="Sick Leave"
                  >
                    <template v-slot:prepend><q-icon name="label" size="18px" /></template>
                  </q-input>
                </label>

                <label class="dash-modal__field dash-modal__span-2">
                  <span class="dash-modal__field-label">Description</span>
                  <q-input
                    v-model="form.description"
                    type="textarea"
                    rows="2"
                    outlined
                    dense
                    hide-bottom-space
                    class="dash-field"
                    placeholder="When and how this leave is used"
                  />
                </label>

                <label class="dash-modal__field">
                  <span class="dash-modal__field-label">Funded by</span>
                  <q-select
                    v-model="form.funder"
                    :options="funderOptions"
                    option-value="value"
                    option-label="label"
                    emit-value
                    map-options
                    outlined
                    dense
                    options-dense
                    hide-bottom-space
                    class="dash-field"
                    popup-content-class="dash-popup dash-popup--modal"
                  >
                    <template v-slot:prepend
                      ><q-icon name="account_balance" size="18px"
                    /></template>
                  </q-select>
                  <span class="dash-modal__field-hint">
                    Who pays for the days taken — the employer, unless a government or insurance
                    scheme carries them.
                  </span>
                </label>
              </div>
            </div>

            <div class="dash-modal__group">
              <p class="dash-modal__group-label">How it behaves</p>
              <div class="toggles-grid">
                <div v-for="toggle in behaviourToggles" :key="toggle.field" class="toggle-item">
                  <q-toggle
                    :model-value="form[toggle.field]"
                    color="primary"
                    size="md"
                    class="brand-toggle"
                    :aria-label="toggle.label"
                    @update:model-value="setToggle(toggle.field, $event)"
                  />
                  <div class="toggle-label-group">
                    <div class="toggle-label">{{ toggle.label }}</div>
                    <div class="toggle-hint">{{ toggle.hint }}</div>
                  </div>
                </div>
              </div>
            </div>
          </q-card-section>

          <q-card-actions class="dash-modal__foot">
            <q-btn flat no-caps label="Cancel" class="dash-modal__cancel" v-close-popup />
            <q-btn
              :label="editing ? 'Update' : 'Save'"
              type="submit"
              no-caps
              unelevated
              class="dash-modal__submit"
              :loading="saving"
            />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>

    <!-- ── Policies ─────────────────────────────────────────────────────────-->
    <LeaveTypePoliciesDialog
      ref="policiesDialogRef"
      v-model="policiesDialog"
      :leave-type="policiesFor"
      :policies="policies"
      :departments="departments"
      :leave-types="leaveTypes"
      :loading="loadingPolicies"
      :loading-departments="loadingDepartments"
      :saving="savingPolicy"
      :busy-policy-id="busyPolicyId"
      @save="handleSavePolicy"
      @remove="handleRemovePolicy"
    />

    <!-- Delete gate. Reached only from the policies dialog's row action, and the
         write itself lives in `commitRemovePolicy`, so `:loading` blocks a
         second click. Editing is not gated: nothing is lost by it. -->
    <ConfirmDialog
      v-model="confirmOpen"
      :confirm="confirm"
      :loading="confirmBusy"
      @confirm="commitRemovePolicy"
    />
  </div>
</template>

<script setup>
/**
 * Leave types for the active company.
 *
 * The panel owns both composables rather than letting the policies dialog hold
 * its own: writing a policy has to refresh the list *and* the row summary the
 * table prints, and two instances would leave the column stale until a reload.
 * Same reason the departments lookup lives here — the policies dialog offers it
 * and nothing else in the panel does.
 */
import { computed, inject, onMounted, ref, watch } from 'vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LeaveTypePoliciesDialog from './LeaveTypePoliciesDialog.vue'
import { useStickyTable, resolveFluidColumns } from 'src/composables/useStickyTable'
import { buildLeavePolicyDeleteConfirm } from './leavePolicyConfirm.js'
import { useAdminLeaveTypes } from '@/composables/admin/useAdminLeaveTypes'
import { useAdminLeavePolicies } from '@/composables/admin/useAdminLeavePolicies'
import { useAdminDepartments } from '@/composables/admin/useAdminDepartments'
import { useCompany } from '@/composables/page/useCompany'
import {
  FUNDERS,
  defaultUsesBalance,
  leaveTypeAttributes,
  policySettingsLabel,
  summarizePolicies,
} from '@/composables/utils/leaveTypes'

const props = defineProps({
  searchQuery: { type: String, default: '' },
})

const { companyId } = useCompany()

const {
  leaveTypes,
  loading,
  saving,
  dialog,
  editing,
  form,
  fetchLeaveTypes,
  leaveTypeById,
  openDialog,
  openEditDialog,
  saveLeaveType,
  deleteLeaveType,
} = useAdminLeaveTypes()

const {
  policies,
  loading: loadingPolicies,
  saving: savingPolicy,
  busyPolicyId,
  fetchPolicies,
  createPolicy,
  updatePolicy,
  deletePolicy,
} = useAdminLeavePolicies()

const { departments, loading: loadingDepartments, fetchDepartments } = useAdminDepartments()

const funderOptions = FUNDERS

// Widths are pixel floors sized to the content; the grid scrolls horizontally
// rather than clipping, and the first column absorbs spare width.
const columns = [
  { name: 'name', label: 'Leave type', field: 'name', align: 'left', minWidth: 240, width: 240 },
  {
    name: 'attributes',
    label: 'Attributes',
    field: 'attributes',
    align: 'left',
    minWidth: 200,
    width: 200,
  },
  {
    name: 'policies',
    label: 'Settings',
    field: 'policies',
    align: 'left',
    minWidth: 170,
    width: 170,
  },
  {
    name: 'actions',
    label: 'Actions',
    field: 'actions',
    align: 'center',
    minWidth: 72,
    width: 72,
    headerClasses: 'text-right',
  },
]

const tableMinWidth = resolveFluidColumns(columns)

const behaviourToggles = [
  {
    field: 'is_paid',
    label: 'Paid',
    hint: 'The employee is paid for days taken.',
  },
  {
    field: 'is_cto',
    label: 'Compensatory time off',
    hint: 'Accrued from overtime rather than granted as leave.',
  },
  {
    field: 'is_statutory',
    label: 'Statutory',
    hint: 'Legally mandated, not a company benefit.',
  },
  {
    field: 'is_picture_required',
    label: 'Evidence required',
    hint: 'A photo or certificate must be attached when filing.',
  },
  {
    field: 'is_convertible_to_cash',
    label: 'Convertible to cash',
    hint: 'Unused balance can be paid out.',
  },
  {
    field: 'uses_balance',
    label: 'Draws from a balance',
    hint: 'Keeps a credit ledger per employee. Follows paid and CTO until you set it.',
  },
]

// ─── Table ──────────────────────────────────────────────────────────────────

const registerSearchOptions = inject('adminSettingsSearchOptions', null)
registerSearchOptions?.('leave-types', () =>
  leaveTypes.value
    .map((type) => ({
      label: type.name || '',
      sub: type.description || 'Leave type',
      keywords: type.description || '',
      icon: 'o_event',
    }))
    .filter((item) => item.label),
)

const filteredLeaveTypes = computed(() => {
  const query = (props.searchQuery || '').trim().toLowerCase()
  if (!query) return leaveTypes.value
  return leaveTypes.value.filter(
    (type) =>
      type.name.toLowerCase().includes(query) ||
      type.description.toLowerCase().includes(query) ||
      type.policies.some((policy) =>
        policy.departments.some((department) =>
          (department.name || '').toLowerCase().includes(query),
        ),
      ),
  )
})

const {
  scrollEl,
  dragging,
  scrolling,
  pannable,
  headerScrollLeft,
  measurePannable,
  onScroll,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
} = useStickyTable(() => [loading.value, filteredLeaveTypes.value.length])

function attributesFor(type) {
  return leaveTypeAttributes(type)
}

function summaryFor(type) {
  return summarizePolicies(type.policies)
}

function detailFor(type) {
  return (type.policies || []).map(policySettingsLabel).join(' · ')
}

// ─── Add / edit dialog ──────────────────────────────────────────────────────

/**
 * `uses_balance` follows `is_paid || is_cto` — the server's own default — right
 * up until an admin moves that toggle themselves. Sending the derived value as
 * though it had been chosen would freeze it, so a type later switched to unpaid
 * would keep a ledger nobody asked for.
 */
function setToggle(field, value) {
  form.value[field] = value
  if (field === 'uses_balance') {
    form.value.uses_balance_touched = true
    return
  }
  if (!form.value.uses_balance_touched) {
    form.value.uses_balance = defaultUsesBalance(form.value)
  }
}

/** The create/update body carries the type only — policies have their own
 * endpoint, so a new type starts with no balance settings at all. */
async function submit() {
  await saveLeaveType()
}

// ─── Policies dialog ────────────────────────────────────────────────────────

const policiesDialog = ref(false)
const policiesFor = ref(null)
const policiesDialogRef = ref(null)

async function openPolicies(type) {
  policiesFor.value = type
  policiesDialog.value = true
  await Promise.all([fetchPolicies(type.id), ensureDepartments()])
}

/**
 * The policies dialog's own rows and the table's summary are the same policies,
 * so both are re-read before the dialog closes rather than on next mount.
 */
async function refreshPolicyViews(typeId) {
  await fetchLeaveTypes()
  policiesFor.value = leaveTypeById(typeId) || policiesFor.value
}

async function handleSavePolicy({ policy, draft }) {
  const typeId = policiesFor.value?.id
  const saved = policy ? await updatePolicy(policy, draft) : await createPolicy(typeId, draft)
  if (!saved) return
  policiesDialogRef.value?.resetDraft()
  await refreshPolicyViews(typeId)
}

// ─── Policy deletion ────────────────────────────────────────────────────────

const confirm = ref(null)
const confirmOpen = ref(false)
const confirmBusy = ref(false)
/** The row the question was asked about. `buildLeavePolicyDeleteConfirm` returns
 * wording, not the policy, so the write reads its subject from here. */
const pendingRemoval = ref(null)

function handleRemovePolicy(policy) {
  pendingRemoval.value = policy
  confirm.value = buildLeavePolicyDeleteConfirm(policy, policiesFor.value)
  confirmOpen.value = true
}

/** The write. Reached only from the confirm's `@confirm`, so `:loading` can
 * block a second click. */
async function commitRemovePolicy() {
  const policy = pendingRemoval.value
  if (!policy || confirmBusy.value) return

  const typeId = policiesFor.value?.id
  confirmBusy.value = true
  try {
    const removed = await deletePolicy(policy)
    // A refusal is the server's own answer and the composable has already said
    // it; there is nothing to refresh in that case.
    if (removed) await refreshPolicyViews(typeId)
  } finally {
    confirmOpen.value = false
    confirmBusy.value = false
    pendingRemoval.value = null
  }
}

// ─── Lookups ────────────────────────────────────────────────────────────────

/** Departments are only needed by the policies dialog, so they load on demand. */
async function ensureDepartments() {
  if (departments.value.length) return departments.value
  return fetchDepartments()
}

// Ids from the previous workspace mean nothing in the next one, so both
// lookups are dropped and the list re-read when the company changes.
watch(companyId, () => {
  departments.value = []
  policiesDialog.value = false
  policiesFor.value = null
  confirmOpen.value = false
  fetchLeaveTypes()
})

onMounted(fetchLeaveTypes)
</script>

<style scoped lang="scss">
@import './AdminSettingsPanelShared.scss';

/* A description wraps to the column's full width so every word stays readable.
   `white-space: normal` overrides QTable's default `q-table--no-wrap`. */
.lt-desc {
  white-space: normal;
  margin-top: 2px;
  font-size: var(--wg-t-2xs);
  line-height: 1.35;
  color: var(--dash-ink-4);
}

.lt-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-width: 300px;
}

/* A soft tint rather than a saturated outline: these repeat down every row, and
   hard edges on many small elements read as harsh while scrolling. */
.lt-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--dash-r-pill);
  border: 1px solid transparent;
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  white-space: nowrap;
}

.lt-chip--good {
  background: var(--dash-good-bg);
  border-color: var(--dash-good-line);
  color: var(--dash-good);
}

.lt-chip--info {
  background: var(--dash-info-bg);
  border-color: var(--dash-info-line);
  color: var(--dash-info);
}

.lt-chip--warn {
  background: var(--dash-warn-bg);
  border-color: var(--dash-warn-line);
  color: var(--dash-warn);
}

.lt-chip--neutral {
  background: var(--dash-neutral-bg);
  border-color: var(--dash-neutral-line);
  color: var(--dash-neutral);
}

.lt-policy-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px 6px 2px 0;
  background: transparent;
  border: none;
  text-align: left;
  cursor: pointer;
  border-radius: var(--dash-r-sm);
}

.lt-policy-cell:hover .lt-policy-primary {
  text-decoration: underline;
}

.lt-policy-cell:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--dash-accent-ring);
}

.lt-policy-primary {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
}

.lt-policy-secondary {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
}

/* "No settings" is a real answer, not missing data — stated in the quiet ink so
   it does not compete with the rows that have rules to report. */
.lt-policy-cell--none .lt-policy-primary {
  font-weight: 400;
  color: var(--dash-ink-3);
}

.lt-empty {
  padding: 40px 20px;
}

.lt-empty__btn {
  margin-top: 14px;
  height: 34px;
  padding: 0 16px;
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-sm);
  font-weight: 500;
  text-transform: none;
}

@media (max-width: 1024px) {
  .lt-chips {
    max-width: 220px;
  }
}
</style>
