<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    persistent
  >
    <q-card class="dash-modal dash-modal--lg la">
      <q-card-section class="dash-modal__head">
        <div class="dash-modal__head-main">
          <q-avatar size="38px" class="dash-modal__head-icon">
            <q-icon name="event_repeat" size="22px" />
          </q-avatar>
          <div class="dash-modal__head-titles">
            <div class="dash-modal__title">Leave accrual</div>
            <div class="dash-modal__sub">{{ employeeLine }}</div>
          </div>
        </div>
        <q-btn icon="close" flat round dense aria-label="Close" @click="close" />
      </q-card-section>

      <q-form ref="formRef" class="dash-modal__form" @submit="submit">
        <q-card-section class="dash-modal__body">
          <div v-if="fetching" class="la-state">
            <q-spinner size="20px" />
            <span>Loading accrual setup…</span>
          </div>

          <div v-else-if="loadError" class="la-state la-state--error">
            <q-icon name="o_error_outline" size="20px" />
            <span>Could not load this employee's leave accrual.</span>
            <q-btn flat dense no-caps label="Try again" class="la-retry" @click="load" />
          </div>

          <template v-else>
            <!-- The fact that makes this dialog worth opening: a config is the
                 only thing that produces credits, so empty is not "neutral". -->
            <p class="la-notice">
              <q-icon name="o_info" size="17px" />
              <span>
                A leave accrual config is the only source of monthly and annual leave credits.
                Without one configured here, this employee receives none.
              </span>
            </p>

            <div class="dash-modal__group">
              <div class="dash-modal__group-head">
                <p class="dash-modal__group-label">
                  Configured<span v-if="configs.length" class="dash-num">
                    ({{ configs.length }})</span
                  >
                </p>
              </div>

              <ul v-if="configs.length" class="la-list">
                <li
                  v-for="row in configs"
                  :key="row.id"
                  class="la-row"
                  :class="{ 'la-row--off': !row.isEnabled }"
                >
                  <span class="la-row__body">
                    <span class="la-row__name">{{ row.leaveTypeName }}</span>
                    <span class="la-row__meta">{{ accrualSummary(row) }}</span>
                    <span v-if="row.notes" class="la-row__notes">{{ row.notes }}</span>
                  </span>

                  <span v-if="!row.isEnabled" class="dash-chip la-row__chip">Off</span>

                  <div class="la-row__actions">
                    <q-btn
                      flat
                      round
                      dense
                      size="13px"
                      icon="o_edit"
                      class="la-row__icon"
                      :disable="savingId === row.id || deletingId === row.id"
                      :aria-label="`Edit the ${row.leaveTypeName} accrual`"
                      @click="startEdit(row)"
                    />
                    <q-toggle
                      :model-value="row.isEnabled"
                      size="sm"
                      :loading="savingId === row.id"
                      :aria-label="
                        row.isEnabled
                          ? `Stop crediting ${row.leaveTypeName}`
                          : `Start crediting ${row.leaveTypeName}`
                      "
                      @update:model-value="(value) => toggleEnabled(row, value)"
                    />
                    <q-btn
                      flat
                      round
                      dense
                      size="13px"
                      icon="o_delete"
                      class="la-row__icon la-row__icon--danger"
                      :disable="savingId === row.id || deletingId === row.id"
                      :aria-label="`Remove the ${row.leaveTypeName} accrual`"
                      @click="askRemove(row)"
                    />
                  </div>
                </li>
              </ul>

              <div v-else class="la-empty">
                <span class="dash-featured-icon">
                  <q-icon name="o_event_repeat" size="18px" />
                </span>
                <p class="la-empty__title">No accrual configured</p>
                <p class="la-empty__sub">
                  This employee receives no monthly or annual leave credits until one is added
                  below.
                </p>
              </div>
            </div>

            <div class="dash-modal__group">
              <div class="dash-modal__group-head">
                <p class="dash-modal__group-label">
                  {{ isEditing ? 'Edit accrual' : 'Add an accrual' }}
                </p>
              </div>

              <!-- Nothing left to add: either the company has no balance-keeping
                   type at all, or every one of them is configured here already. -->
              <p v-if="formLocked" class="la-notice">
                <q-icon name="o_info" size="17px" />
                <span>{{ lockedNotice }}</span>
              </p>

              <div v-else class="dash-modal__grid">
                <label class="dash-modal__field dash-modal__span-2">
                  <span class="dash-modal__field-label"
                    >Leave type<span class="dash-modal__req">*</span></span
                  >
                  <q-select
                    v-model="form.leave_type_id"
                    :options="availableTypes"
                    option-value="id"
                    option-label="name"
                    emit-value
                    map-options
                    outlined
                    dense
                    :disable="isEditing"
                    :loading="loadingLeaveTypes"
                    :rules="[leaveTypeRule]"
                    hide-bottom-space
                    class="dash-field"
                    popup-content-class="dash-popup dash-popup--modal"
                  />
                  <span v-if="isEditing" class="dash-modal__field-hint">
                    One config per leave type, so the type cannot be changed after it is created.
                    Remove this one and add another instead.
                  </span>
                </label>

                <div class="dash-modal__field">
                  <span class="dash-modal__field-label"
                    >Cycle<span class="dash-modal__req">*</span></span
                  >
                  <q-btn-toggle
                    v-model="form.grant_type"
                    :options="GRANT_TYPES"
                    class="la-mode"
                    no-caps
                    unelevated
                    color="white"
                    text-color="grey-8"
                    toggle-color="primary"
                    role="group"
                    aria-label="Credit cycle"
                  />
                  <span class="dash-modal__field-hint">{{ cadenceHint }}</span>
                </div>

                <label class="dash-modal__field">
                  <span class="dash-modal__field-label"
                    >Days per cycle<span class="dash-modal__req">*</span></span
                  >
                  <q-input
                    v-model.number="form.grant_amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    outlined
                    dense
                    :rules="[amountRule]"
                    hide-bottom-space
                    class="dash-field"
                  />
                  <span class="dash-modal__field-hint">
                    Credited in full each cycle — no weekly-hours proration. Capped by the leave
                    type's policy max balance.
                  </span>
                </label>

                <label class="dash-modal__field">
                  <span class="dash-modal__field-label"
                    >Start date<span class="dash-modal__req">*</span></span
                  >
                  <q-input
                    v-model="form.start_date"
                    mask="####-##-##"
                    outlined
                    dense
                    placeholder="YYYY-MM-DD"
                    :rules="[dateRule]"
                    hide-bottom-space
                    class="dash-field"
                  >
                    <template v-slot:append>
                      <q-icon name="o_event" size="18px" class="cursor-pointer">
                        <q-popup-proxy transition-show="scale" transition-hide="scale">
                          <q-date v-model="form.start_date" mask="YYYY-MM-DD" />
                        </q-popup-proxy>
                      </q-icon>
                    </template>
                  </q-input>
                  <span class="dash-modal__field-hint">
                    The first eligibility date. Credits are stamped with the current month, never
                    backdated.
                  </span>
                </label>

                <div class="dash-modal__field">
                  <span class="dash-modal__field-label">Enabled</span>
                  <div class="la-toggle-row">
                    <q-toggle
                      v-model="form.is_enabled"
                      size="sm"
                      aria-label="Credit this leave type each cycle"
                    />
                    <span class="la-toggle-row__text">
                      {{
                        form.is_enabled
                          ? 'Credits this leave type each cycle'
                          : 'Kept, but skipped each cycle'
                      }}
                    </span>
                  </div>
                  <span class="dash-modal__field-hint">
                    Off keeps the settings and stops the credits.
                  </span>
                </div>

                <label class="dash-modal__field dash-modal__span-2">
                  <span class="dash-modal__field-label">Notes</span>
                  <q-input
                    v-model="form.notes"
                    type="textarea"
                    rows="2"
                    maxlength="500"
                    outlined
                    dense
                    hide-bottom-space
                    class="dash-field"
                  />
                </label>
              </div>
            </div>
          </template>
        </q-card-section>

        <q-card-actions class="dash-modal__foot">
          <q-btn flat no-caps label="Close" class="dash-modal__cancel" @click="close" />
          <q-btn
            v-if="isEditing"
            flat
            no-caps
            label="Cancel edit"
            class="dash-modal__cancel"
            @click="cancelEdit"
          />
          <q-btn
            no-caps
            type="submit"
            unelevated
            :icon="isEditing ? 'o_check' : 'o_add'"
            :label="isEditing ? 'Save changes' : 'Add accrual'"
            class="dash-modal__submit"
            :loading="savingCreate || Boolean(savingId)"
            :disable="fetching || loadError || formLocked"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>

  <ConfirmDialog
    v-model="showRemoveConfirm"
    :confirm="removeConfirm"
    :loading="Boolean(deletingId)"
    @confirm="commitRemove"
  />
</template>

<script setup>
/**
 * One employee's leave accrual, from the Employees page's 3-dot menu.
 *
 * The API keys a config by (employee, leave type) and rejects a second one for
 * the same pair, so the create picker offers only the balance-keeping types this
 * employee does not already have — the rule is enforced before the round trip
 * (`availableLeaveTypes`) rather than by relaying a 400. The form doubles as the
 * edit form for the same reason: the pair cannot move once it exists, so the
 * type is locked while editing and the other four fields are not.
 *
 * `grant_amount` is a **day count**, not money: it renders through
 * `formatDays` and never through `formatCurrency`. It travels back to the server
 * as a decimal string.
 *
 * Removing a config is irreversible in the sense that stops future credits, so
 * it is gated by the shared confirm chrome (`leaveAccrualConfirm.js`) whose note
 * says exactly what is and is not undone. The write itself (`commitRemove`) is
 * reachable only from that dialog's `@confirm`, so `:loading` covers it and a
 * second click cannot fire it twice.
 *
 * Deliberately does **not** call `invalidateEmployeeBalances()`: saving a config
 * writes no credit, and raising the invalidation signal would promise a balance
 * change the backend has not made yet.
 */
import { computed, ref, watch } from 'vue'
import { useCompany } from 'src/composables/page/useCompany'
import { useEmployeeBalances } from 'src/composables/page/useEmployeeBalances'
import { useEmployeeLeaveAccrual } from 'src/composables/page/useEmployeeLeaveAccrual'
import { todayIso } from 'src/composables/utils/calendarDate'
import { extractErrorMessage } from 'src/composables/utils/http'
import {
  GRANT_TYPES,
  accrualCadenceHint,
  accrualSummary,
  availableLeaveTypes,
  normalizeAccrualConfig,
} from 'src/composables/utils/leaveAccrual'
import { sameId } from 'src/composables/utils/leaveTypes'
import { useToast } from 'src/composables/useToast'
import ConfirmDialog from 'src/components/common/ConfirmDialog.vue'
import { buildRemoveAccrualConfirm } from './leaveAccrualConfirm'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** The employee row the menu was opened from. Its `id` is the UUID the API keys by. */
  employee: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['update:modelValue'])

const toast = useToast()
const { companyId } = useCompany()
const { leaveTypes, loadingLeaveTypes, fetchLeaveTypes } = useEmployeeBalances()
const {
  fetching,
  savingCreate,
  savingId,
  deletingId,
  fetchConfigs,
  createConfig,
  updateConfig,
  deleteConfig,
} = useEmployeeLeaveAccrual()

const formRef = ref(null)
const configs = ref([])
const loadError = ref(false)
const editingId = ref(null)

const form = ref(emptyForm())

const removeTarget = ref(null)
const showRemoveConfirm = ref(false)

const employeeName = computed(
  () =>
    `${props.employee?.user?.first_name || ''} ${props.employee?.user?.last_name || ''}`.trim() ||
    props.employee?.full_name ||
    props.employee?.user?.username ||
    'Unknown',
)

const employeePosition = computed(
  () => props.employee?.companies?.[0]?.position?.name || props.employee?.position?.name || '',
)

const employeeLine = computed(() =>
  employeePosition.value ? `${employeeName.value} · ${employeePosition.value}` : employeeName.value,
)

/** The balance-keeping types this employee does not already have a config for. */
const availableTypes = computed(() => {
  const options = availableLeaveTypes(leaveTypes.value, configs.value, editingId.value)
  if (!isEditing.value) return options

  // The row being edited is already excluded from `configs` by
  // `availableLeaveTypes`, but its type may also be missing from the live
  // leave-type list — retired since the config was made, or no longer marked as
  // keeping a balance. A disabled select with no matching option renders blank,
  // so the row's own type is re-added for display; the write never sends it.
  const current = configs.value.find((row) => sameId(row.id, editingId.value))
  if (!current || options.some((type) => sameId(type.id, current.leaveTypeId))) return options
  return [{ id: current.leaveTypeId, name: current.leaveTypeName }, ...options]
})

const isEditing = computed(() => editingId.value !== null)

/** Nothing left to add, so the form is replaced by an explanation. */
const formLocked = computed(() => !isEditing.value && availableTypes.value.length === 0)

const lockedNotice = computed(() =>
  leaveTypes.value.length === 0
    ? 'No leave type in this company keeps a balance, so there is nothing to accrue against. Leave types are set up in Admin settings › Leave types.'
    : 'Every leave type that keeps a balance already has a config for this employee. A type that does not keep a balance cannot receive credits.',
)

const cadenceHint = computed(() => accrualCadenceHint(form.value.grant_type, form.value.start_date))

const removeConfirm = computed(() =>
  removeTarget.value
    ? buildRemoveAccrualConfirm(removeTarget.value, { employeeName: employeeName.value })
    : null,
)

function emptyForm() {
  return {
    leave_type_id: null,
    grant_type: 'monthly',
    grant_amount: null,
    start_date: todayIso(),
    is_enabled: true,
    notes: '',
  }
}

const leaveTypeRule = (val) =>
  (val !== null && val !== undefined && val !== '') || 'Leave type is required'

const amountRule = (val) => {
  if (val === null || val === undefined || val === '') return 'Days per cycle is required'
  const parsed = Number(val)
  if (!Number.isFinite(parsed)) return 'Must be a number'
  return parsed > 0 || 'Must be greater than zero'
}

const dateRule = (val) => {
  if (!val) return 'Start date is required'
  return /^\d{4}-\d{2}-\d{2}$/.test(val) || 'Use YYYY-MM-DD'
}

async function load() {
  if (!companyId.value || !props.employee?.id) {
    configs.value = []
    loadError.value = true
    return
  }
  loadError.value = false
  try {
    const rows = await fetchConfigs(companyId.value, props.employee.id)
    // `null` means a newer fetch already claimed the list; leave it to that one.
    if (rows === null) return
    configs.value = rows.map(normalizeAccrualConfig)
  } catch (e) {
    console.error('[EmployeeLeaveAccrualDialog] load ✖ error', e)
    configs.value = []
    loadError.value = true
  }
}

async function loadTypes() {
  if (!companyId.value) return
  try {
    await fetchLeaveTypes(companyId.value, { usesBalance: true })
  } catch {
    // The select simply stays empty; `formLocked` explains why nothing can be
    // added rather than letting the admin pick from an empty list.
  }
}

function resetForm() {
  form.value = emptyForm()
  editingId.value = null
}

function cancelEdit() {
  resetForm()
  formRef.value?.resetValidation()
}

function startEdit(row) {
  editingId.value = row.id
  form.value = {
    leave_type_id: row.leaveTypeId,
    grant_type: row.grantType === 'annual' ? 'annual' : 'monthly',
    grant_amount: row.grantAmountRaw === '' ? null : Number(row.grantAmountRaw),
    start_date: row.startDate || todayIso(),
    is_enabled: row.isEnabled,
    notes: row.notes,
  }
  formRef.value?.resetValidation()
}

async function submit() {
  const valid = await formRef.value?.validate()
  if (!valid) return
  if (formLocked.value) return
  if (!companyId.value || !props.employee?.id) {
    toast.error('Select a company before setting leave accrual', { icon: 'error' })
    return
  }

  const amount = Number(form.value.grant_amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    toast.error('Days per cycle must be greater than zero', { icon: 'error' })
    return
  }

  const editing = isEditing.value ? editingId.value : null
  const payload = {
    grant_type: form.value.grant_type,
    // Decimal string in both directions, exactly as the endpoint documents it.
    grant_amount: String(amount),
    start_date: form.value.start_date,
    is_enabled: form.value.is_enabled,
    notes: (form.value.notes || '').trim(),
  }

  try {
    if (editing !== null) {
      // `leave_type` and `employee_id` are omitted on purpose: the pair is what
      // the row is keyed by and cannot move.
      await updateConfig(companyId.value, editing, payload)
      toast.success('Leave accrual updated', { icon: 'check_circle' })
    } else {
      await createConfig(companyId.value, {
        employee_id: props.employee.id,
        leave_type: form.value.leave_type_id,
        ...payload,
      })
      toast.success('Leave accrual added', { icon: 'check_circle' })
    }
    cancelEdit()
    await load()
  } catch (e) {
    toast.error(
      extractErrorMessage(
        e,
        editing !== null ? 'Failed to update leave accrual' : 'Failed to add leave accrual',
      ),
      { icon: 'error' },
    )
  }
}

async function toggleEnabled(row, value) {
  if (!companyId.value || !row?.id) return
  const previous = row.isEnabled
  row.isEnabled = value
  try {
    await updateConfig(companyId.value, row.id, { is_enabled: value })
    toast.success(`${row.leaveTypeName} accrual ${value ? 'enabled' : 'disabled'}`, {
      icon: 'check_circle',
      timeout: 2500,
    })
    await load()
  } catch (e) {
    row.isEnabled = previous
    toast.error(extractErrorMessage(e, 'Failed to update leave accrual'), { icon: 'error' })
  }
}

function askRemove(row) {
  removeTarget.value = row
  showRemoveConfirm.value = true
}

/** The write lives here, reachable only from the confirm dialog's `@confirm`. */
async function commitRemove() {
  const row = removeTarget.value
  if (!row?.id || !companyId.value) return
  try {
    await deleteConfig(companyId.value, row.id)
    toast.success(`${row.leaveTypeName} accrual removed`, { icon: 'check_circle' })
    showRemoveConfirm.value = false
    if (sameId(editingId.value, row.id)) cancelEdit()
    removeTarget.value = null
    await load()
  } catch (e) {
    toast.error(extractErrorMessage(e, 'Failed to remove leave accrual'), { icon: 'error' })
  }
}

function close() {
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      cancelEdit()
      loadError.value = false
      configs.value = []
      loadTypes()
      load()
    } else {
      configs.value = []
      loadError.value = false
      showRemoveConfirm.value = false
      removeTarget.value = null
      cancelEdit()
    }
  },
)

// The dialog can outlive a company switch; re-resolve the workspace rather than
// answering from the one that was open when the menu entry was clicked.
watch(companyId, () => {
  if (!props.modelValue) return
  cancelEdit()
  loadTypes()
  load()
})
</script>

<style scoped>
.la-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 34px 0;
  font-size: var(--wg-t-sm);
  color: var(--dash-ink-3);
}

.la-state--error {
  color: var(--dash-critical);
}

.la-retry {
  color: var(--dash-accent);
  font-weight: 600;
}

/* ── Notices ── */
.la-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  background: var(--dash-n-25);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-xs);
  line-height: 1.5;
  color: var(--dash-ink-2);
}

.la-notice .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--dash-ink-4);
}

/* ── Configured rows ── */
.la-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  overflow: hidden;
}

.la-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--dash-line-soft);
  transition: background 0.12s ease;
}

.la-row:last-child {
  border-bottom: none;
}

.la-row--off {
  background: var(--dash-n-25);
}

.la-row--off .la-row__name,
.la-row--off .la-row__meta {
  color: var(--dash-ink-3);
}

.la-row__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.la-row__name {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.la-row__meta {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.la-row__notes {
  margin-top: 2px;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.la-row__chip {
  flex: none;
}

.la-row__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.la-row__icon {
  color: var(--dash-ink-4);
}
.la-row__icon:hover {
  color: var(--dash-ink);
  background: var(--dash-n-100);
}
.la-row__icon--danger:hover {
  color: var(--dash-critical);
  background: var(--dash-critical-bg);
}

.la-row__actions :deep(.q-toggle) {
  padding-right: 4px;
}

/* ── Empty state ── */
.la-empty {
  padding: 22px 0;
  text-align: center;
}

.la-empty__title {
  margin: 8px 0 2px;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink-2);
}

.la-empty__sub {
  margin: 0 auto;
  max-width: 360px;
  font-size: var(--wg-t-xs);
  line-height: 1.5;
  color: var(--dash-ink-4);
}

/* ── Form controls ── */
.la-mode {
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  overflow: hidden;
}

.la-mode :deep(.q-btn) {
  height: 34px;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  color: var(--dash-ink-2);
}

/* The inactive segment is a `bg-white` utility. Left alone it stays a white
   plate on a dark dialog, with the ink-2 label already light — so it reads as a
   blank chip. Same treatment the other segmented toggles use: the group's own
   border outlines the control, the segments are transparent. */
.la-mode :deep(.q-btn.bg-white) {
  background: transparent !important;
  color: var(--dash-ink-3) !important;
}

.la-mode :deep(.q-btn.bg-white:hover) {
  color: var(--dash-ink-2) !important;
}

.la-mode :deep(.q-btn__content) {
  letter-spacing: 0;
}

.la-toggle-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 34px;
}

.la-toggle-row__text {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
}
</style>
