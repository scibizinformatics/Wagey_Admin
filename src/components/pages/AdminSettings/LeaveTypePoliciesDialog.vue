<template>
  <q-dialog :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="dash-modal dash-modal--xl">
      <q-card-section class="dash-modal__head">
        <div class="dash-modal__head-main">
          <q-avatar size="38px" class="dash-modal__head-icon">
            <q-icon name="rule" size="22px" />
          </q-avatar>
          <div class="dash-modal__head-titles">
            <div class="dash-modal__title">Policy settings</div>
            <div class="dash-modal__sub">{{ leaveType?.name || 'Leave type' }}</div>
          </div>
        </div>
        <q-btn icon="close" flat round dense aria-label="Close" v-close-popup />
      </q-card-section>

      <q-card-section class="dash-modal__body">
        <!-- ── Add / edit ──────────────────────────────────────────────────── -->
        <div ref="formGroup" class="dash-modal__group">
          <p class="dash-modal__group-label">{{ editing ? 'Edit policy' : 'Add a policy' }}</p>

          <div class="dash-modal__grid">
            <label class="dash-modal__field dash-modal__span-2">
              <span class="dash-modal__field-label">Departments</span>
              <q-select
                ref="firstField"
                v-model="draft.departments"
                :options="departmentOptions"
                option-value="value"
                option-label="label"
                emit-value
                map-options
                multiple
                use-chips
                clearable
                outlined
                dense
                options-dense
                :loading="loadingDepartments"
                hide-bottom-space
                class="dash-field"
                popup-content-class="dash-popup dash-popup--modal"
              >
                <template v-slot:prepend><q-icon name="corporate_fare" size="18px" /></template>
                <template v-slot:no-option>
                  <q-item>
                    <q-item-section class="text-grey-7">
                      No departments in this company yet
                    </q-item-section>
                  </q-item>
                </template>
              </q-select>
              <span class="dash-modal__field-hint">
                Leave this empty and the policy applies company-wide, to every department.
              </span>
            </label>

            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Maximum balance</span>
              <q-input
                v-model="draft.max_balance"
                type="number"
                min="0"
                step="0.5"
                placeholder="No cap"
                outlined
                dense
                hide-bottom-space
                class="dash-field"
              >
                <template v-slot:prepend><q-icon name="vertical_align_top" size="18px" /></template>
              </q-input>
              <span class="dash-modal__field-hint">Leave empty for no cap.</span>
            </label>

            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Fallback leave type</span>
              <q-select
                v-model="draft.fallback_leave_type"
                :options="fallbackOptions"
                option-value="value"
                option-label="label"
                emit-value
                map-options
                clearable
                outlined
                dense
                options-dense
                hide-bottom-space
                class="dash-field"
                popup-content-class="dash-popup dash-popup--modal"
              >
                <template v-slot:prepend><q-icon name="o_swap_horiz" size="18px" /></template>
                <template v-slot:no-option>
                  <q-item>
                    <q-item-section class="text-grey-7">
                      No other paid leave type draws from a balance
                    </q-item-section>
                  </q-item>
                </template>
              </q-select>
              <span class="dash-modal__field-hint">
                A paid leave type that draws from a balance — used once this type's credits run out.
              </span>
            </label>

            <div class="dash-modal__field">
              <span class="dash-modal__field-label">Auto CTO</span>
              <q-btn-toggle
                v-model="autoCtoValue"
                :options="AUTO_CTO_OPTIONS"
                class="ltp-toggle"
                no-caps
                unelevated
                color="white"
                text-color="grey-8"
                toggle-color="primary"
                role="group"
                aria-label="Allow automatic CTO from this leave type"
              />
              <span class="dash-modal__field-hint">
                Not configured leaves the field unanswered — neither on nor off.
              </span>
            </div>
          </div>

          <!-- The rule in a sentence, built from the same draft the fields
               above hold, so the reader can check what they are about to save
               without re-reading four controls. -->
          <p class="ltp-preview">
            <q-icon name="o_info" size="15px" />
            <span>{{ previewSentence }}</span>
          </p>

          <div class="ltp-add-actions">
            <q-btn
              v-if="editing"
              flat
              no-caps
              label="Cancel edit"
              class="dash-modal__cancel ltp-cancel-btn"
              @click="resetDraft"
            />
            <q-btn
              :label="editing ? 'Save changes' : 'Add policy'"
              :icon="editing ? 'o_check' : 'add'"
              class="dash-modal__submit ltp-add-btn"
              unelevated
              :loading="submitBusy"
              :disable="submitBusy"
              @click="submit"
            />
          </div>
        </div>

        <!-- ── Existing ────────────────────────────────────────────────────── -->
        <div class="dash-modal__group">
          <div class="dash-modal__group-head">
            <p class="dash-modal__group-label">Current policies</p>
            <span v-if="summary.hasAny" class="ltp-count">{{ summaryLine }}</span>
          </div>

          <div v-if="loading" class="ltp-state">
            <q-spinner size="18px" color="primary" />
            <span>Loading policies…</span>
          </div>

          <div v-else-if="!policies.length" class="ltp-state ltp-state--empty">
            <q-icon name="o_rule" size="20px" />
            <span>
              No policies yet — this leave type has no cap, no fallback and no auto-CTO setting.
            </span>
          </div>

          <!-- `dash-scroll-x` so five columns stay reachable on a narrow screen:
               the last cell holds two nowrap buttons and cannot squeeze. Same
               container and drawn track the Admin Settings panels use. -->
          <div v-else class="dash-scroll-x">
            <table class="ltp-table">
              <thead>
                <tr>
                  <th>Applies to</th>
                  <th>Maximum balance</th>
                  <th>Falls back to</th>
                  <th>Auto CTO</th>
                  <th class="ltp-actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="policy in sortedPolicies" :key="policy.id ?? policyKey(policy)">
                  <td>
                    <span class="ltp-scope" :class="{ 'ltp-scope--wide': policy.companyWide }">
                      {{ policyScopeLabel(policy) }}
                    </span>
                  </td>
                  <td>{{ formatMaxBalance(policy.maxBalance) }}</td>
                  <td class="ltp-muted">{{ policy.fallbackLeaveTypeName || '—' }}</td>
                  <td class="ltp-muted">{{ autoCtoLabel(policy) }}</td>
                  <td class="ltp-actions">
                    <q-btn
                      flat
                      round
                      dense
                      icon="o_edit"
                      size="sm"
                      class="ltp-icon-btn"
                      :disable="busyPolicyId === policy.id"
                      :aria-label="`Edit the ${policyScopeLabel(policy)} policy`"
                      @click="startEdit(policy)"
                    />
                    <q-btn
                      flat
                      round
                      dense
                      icon="o_delete"
                      size="sm"
                      color="negative"
                      class="ltp-icon-btn"
                      :disable="busyPolicyId === policy.id"
                      :loading="busyPolicyId === policy.id"
                      :aria-label="`Delete the ${policyScopeLabel(policy)} policy`"
                      @click="$emit('remove', policy)"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p class="ltp-note">
            A department policy overrides the company-wide one for the departments it names; accrual
            is configured per employee.
          </p>
        </div>
      </q-card-section>

      <q-card-actions class="dash-modal__foot">
        <q-btn flat label="Close" class="dash-modal__cancel" v-close-popup />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
/**
 * The balance settings one leave type carries, and the form that edits them.
 *
 * A policy is a setting, not a grant: it says who the rule covers, how much
 * balance it may hold, which type takes over when that balance runs out, and
 * whether automatic CTO may draw on it. Nothing here creates credits — accrual
 * is configured per employee, outside this dialog.
 *
 * State is owned by the panel rather than here, for the same reason
 * `SitePositionRequirementsDialog` does it that way: the panel's table prints a
 * summary of the same policies, so a write made in here has to refresh the list
 * the column reads. A second composable instance would leave the column showing
 * pre-write figures until a reload.
 *
 * Validation and the scope-conflict courtesy check live in the composable and
 * raise their own toasts, so this form never repeats them: a draft that cannot
 * be saved is refused there, with the sentence the panel would have written.
 */
import { computed, nextTick, ref, watch } from 'vue'
import {
  emptyPolicyDraft,
  fallbackLeaveTypeOptions,
  formatDays,
  formatMaxBalance,
  policyScopeLabel,
  policyToDraft,
  summarizePolicies,
} from '@/composables/utils/leaveTypes'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** The normalized leave type these policies belong to. */
  leaveType: { type: Object, default: null },
  /** Normalized policies for `leaveType`, from `useAdminLeavePolicies`. */
  policies: { type: Array, default: () => [] },
  departments: { type: Array, default: () => [] },
  /** The company's normalized leave types, for the fallback picker. */
  leaveTypes: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  loadingDepartments: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  /** The row whose edit or delete is in flight, for that row's spinner. */
  busyPolicyId: { type: [Number, String], default: null },
})

const emit = defineEmits(['update:modelValue', 'save', 'remove'])

const draft = ref(emptyPolicyDraft())
/** The policy being edited, or null while the form creates a new one. */
const editing = ref(null)
const formGroup = ref(null)
/** The form's first control, focused when an edit starts — see `startEdit`. */
const firstField = ref(null)

/**
 * Auto CTO as the toggle reads it.
 *
 * The field has three states and a plain select holding `null` renders as
 * *nothing selected* — indistinguishable from a control that never loaded. The
 * toggle carries all three as words, and the mapping keeps `null` out of the
 * segments so a segment click is always a decision the admin actually made.
 */
const AUTO_CTO_OPTIONS = [
  { label: 'Not configured', value: 'unset' },
  { label: 'Yes', value: 'yes' },
  { label: 'No', value: 'no' },
]

const autoCtoValue = computed({
  get() {
    if (draft.value.allows_auto_cto === true) return 'yes'
    if (draft.value.allows_auto_cto === false) return 'no'
    return 'unset'
  },
  set(next) {
    if (next === 'yes') draft.value.allows_auto_cto = true
    else if (next === 'no') draft.value.allows_auto_cto = false
    else draft.value.allows_auto_cto = null
  },
})

const departmentOptions = computed(() =>
  props.departments.map((department) => ({ value: department.id, label: department.name })),
)

const fallbackOptions = computed(() =>
  fallbackLeaveTypeOptions(props.leaveTypes, props.leaveType?.id),
)

const summary = computed(() => summarizePolicies(props.policies))

const summaryLine = computed(() => {
  const { total, companyWide, departmentsCovered } = summary.value
  const parts = [`${total} ${total === 1 ? 'policy' : 'policies'}`]
  if (companyWide) parts.push('company-wide')
  if (departmentsCovered) {
    parts.push(`${departmentsCovered} ${departmentsCovered === 1 ? 'department' : 'departments'}`)
  }
  return parts.join(' · ')
})

/**
 * Company-wide policies first, then department-scoped ones: the widest rule is
 * the one that applies unless something narrower overrides it, so it reads as
 * the baseline the rest are exceptions to.
 */
const sortedPolicies = computed(() =>
  [...props.policies].sort((a, b) => {
    if (a.companyWide !== b.companyWide) return a.companyWide ? -1 : 1
    return policyScopeLabel(a).localeCompare(policyScopeLabel(b))
  }),
)

/** A stable key for a policy the server has not given an id to yet. */
function policyKey(policy) {
  return String((policy.departmentIds || []).join('.'))
}

/** A balance figure the admin actually typed, as opposed to a blank field. */
function isBlank(value) {
  return value === null || value === undefined || value === ''
}

function autoCtoLabel(policy) {
  if (policy.allowsAutoCto === true) return 'On'
  if (policy.allowsAutoCto === false) return 'Off'
  // Null is "the question was never answered", which is not the same as "off".
  return 'Not set'
}

/**
 * The named scope, plus whether it takes a plural verb.
 *
 * Several departments are a plural subject, so the preview says "Operations and
 * Finance have no cap" rather than the other way round. The set is compared as
 * strings because the multi-select hands back numeric option values while
 * `policyToDraft` occasionally sees an id that arrived as text.
 */
const scope = computed(() => {
  const wanted = new Set((draft.value.departments || []).map(String))
  const names = departmentOptions.value
    .filter((option) => wanted.has(String(option.value)))
    .map((option) => option.label)

  if (!names.length) return { label: 'Everyone in the company', plural: false }
  if (names.length === 1) return { label: names[0], plural: false }
  return {
    label: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`,
    plural: true,
  }
})

/** The fallback's name, looked up across every type rather than only the
 * pickable ones — a policy saved before its fallback stopped qualifying still
 * has to be described truthfully. */
function leaveTypeNameById(id) {
  if (id == null) return ''
  const match = (props.leaveTypes || []).find((type) => String(type.id) === String(id))
  return match?.name || ''
}

const previewSentence = computed(() => {
  const { label, plural } = scope.value
  const name = props.leaveType?.name || 'this leave type'
  const cap = draft.value.max_balance

  let capClause
  if (isBlank(cap) || !Number.isFinite(Number(cap))) {
    capClause = `${label} ${plural ? 'have' : 'has'} no cap on ${name}.`
  } else {
    const days = formatDays(cap)
    const unit = days === '1' ? 'day' : 'days'
    capClause = `${label} ${plural ? 'are' : 'is'} capped at ${days} ${unit} of ${name}.`
  }

  const fallbackName = leaveTypeNameById(draft.value.fallback_leave_type)
  const fallbackClause = fallbackName ? `Unused balance falls back to ${fallbackName}.` : ''

  let autoCtoClause = ''
  if (draft.value.allows_auto_cto === true) autoCtoClause = 'Auto CTO is on.'
  else if (draft.value.allows_auto_cto === false) autoCtoClause = 'Auto CTO is off.'

  return [capClause, fallbackClause, autoCtoClause].filter(Boolean).join(' ')
})

// ─── Edit / submit ──────────────────────────────────────────────────────────

/**
 * Which spinner the submit shows.
 *
 * Creating and updating report through different refs on the composable —
 * `saving` covers a create, `busyPolicyId` covers the row being updated — so the
 * form watches both. Otherwise "Save changes" would accept a second click with
 * no sign that the first one is still in flight.
 */
const submitBusy = computed(
  () => props.saving || (editing.value != null && props.busyPolicyId === editing.value.id),
)

async function startEdit(policy) {
  editing.value = policy
  draft.value = policyToDraft(policy)
  await nextTick()
  // The table can be taller than the body, so an edit started from a row further
  // down has to bring the form back into view — otherwise the click looks like
  // it only disabled a button. `nearest` leaves an already-visible form alone.
  formGroup.value?.scrollIntoView({ block: 'nearest' })
  // The form sits *before* the table in the DOM, so without this the focus stays
  // on the row's edit button and Tab moves on past the form entirely. Focusing
  // the first control also lands the caret where the admin is about to type.
  firstField.value?.focus?.()
}

/** Back to creating, with the abandoned edit dropped. */
function resetDraft() {
  draft.value = emptyPolicyDraft()
  editing.value = null
}

function submit() {
  if (submitBusy.value) return
  // `policy` is null on create: the panel names the leave type from the row it
  // opened, and the composable picks the endpoint from whether an id came back.
  emit('save', { policy: editing.value, draft: { ...draft.value } })
}

// A fresh form each time the dialog opens, so a draft abandoned on one leave
// type is not offered on the next.
watch(
  () => props.modelValue,
  (open) => {
    if (open) resetDraft()
    // Closing leaves nothing in edit mode: the next opening starts on a new
    // policy, and a row that was mid-edit has already been refetched by then.
    else editing.value = null
  },
)

defineExpose({ resetDraft })
</script>

<style scoped lang="scss">
@import './AdminSettingsPanelShared.scss';

.ltp-preview {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 0;
  padding: 9px 11px;
  background: var(--dash-n-25);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-xs);
  line-height: 1.5;
  color: var(--dash-ink-2);
}

.ltp-preview .q-icon {
  flex: none;
  margin-top: 1px;
  color: var(--dash-ink-4);
}

.ltp-add-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
}

.ltp-add-btn {
  height: 34px;
  padding: 0 16px;
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-sm);
  font-weight: 500;
  text-transform: none;
}

/* Leaving an edit is a way out, not a second action, so it keeps the quiet
   weight of the footer's Cancel rather than competing with the submit. */
.ltp-cancel-btn {
  height: 34px;
  font-size: var(--wg-t-sm);
}

/* Three segments in a form where every other control is a Quasar field: the
   shape says "one of these three", which a select opened over a list does not.
   `bg-primary` is overridden because QBtn compiles `toggle-color` to that
   utility, and the stock primary is not the app's navy. */
.ltp-toggle {
  display: inline-flex;
  flex-wrap: nowrap;
  gap: 2px;
  align-self: flex-start;
  padding: 3px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-n-100);
  box-shadow: none;
}

.ltp-toggle :deep(.q-btn) {
  height: 28px;
  min-height: 28px;
  padding: 0 12px;
  border-radius: var(--dash-r-sm) !important;
  background: transparent !important;
  color: var(--dash-ink-3) !important;
  font-size: var(--wg-t-xs);
  font-weight: 500;
  text-transform: none;
  box-shadow: none;
}

.ltp-toggle :deep(.q-btn.bg-white) {
  background: transparent !important;
  color: var(--dash-ink-3) !important;
}

.ltp-toggle :deep(.q-btn.bg-white:hover) {
  color: var(--dash-ink-2) !important;
}

.ltp-toggle :deep(.q-btn.bg-primary) {
  background: var(--dash-surface) !important;
  color: var(--dash-ink) !important;
  font-weight: 600;
  box-shadow: var(--dash-shadow-xs) !important;
}

.ltp-toggle :deep(.q-btn:focus-visible) {
  outline: none;
  box-shadow:
    0 0 0 2px var(--dash-canvas),
    0 0 0 4px var(--dash-accent-ring) !important;
}

.ltp-count {
  font-size: var(--wg-t-2xs);
  font-weight: 500;
  color: var(--dash-ink-3);
  font-variant-numeric: tabular-nums;
}

.ltp-state {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 12px;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}

.ltp-state--empty {
  justify-content: center;
  text-align: center;
  border: 1px dashed var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-n-25);
  color: var(--dash-ink-4);
}

.ltp-table {
  width: 100%;
  /* Below the modal's narrowest width the five columns would otherwise crush the
     scope label into one character per line; `dash-scroll-x` above carries the
     overflow, and this keeps the columns readable while it does. */
  min-width: 460px;
  border-collapse: collapse;
}

.ltp-table th {
  padding: 10px 10px 8px;
  text-align: left;
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  color: var(--dash-ink-4);
  border-bottom: 1px solid var(--dash-line);
}

.ltp-table td {
  padding: 9px 10px;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
  border-bottom: 1px solid var(--dash-line-soft);
  vertical-align: middle;
}

.ltp-table tbody tr:last-child td {
  border-bottom: none;
}

.ltp-table th.ltp-actions-head {
  text-align: right;
}

/* Icon-only, so the cell holds the two buttons on the row's own line and does
   not widen the table for the word "Actions". Kept as a table cell — a `td`
   set to `flex` stops participating in the row's border and height. */
.ltp-table td.ltp-actions {
  text-align: right;
  white-space: nowrap;
}

.ltp-actions .ltp-icon-btn + .ltp-icon-btn {
  margin-left: 2px;
}

.ltp-icon-btn {
  color: var(--dash-ink-4);
}

.ltp-icon-btn:hover {
  color: var(--dash-ink);
}

.ltp-scope {
  font-weight: 500;
  color: var(--dash-ink);
}

/* The company-wide rule is the baseline the others are exceptions to, so it is
   named in the quieter weight rather than competing with the departments. */
.ltp-scope--wide {
  font-weight: 400;
  color: var(--dash-ink-3);
}

.ltp-muted {
  color: var(--dash-ink-3);
}

.ltp-note {
  margin: 0;
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-4);
}

@media (max-width: 599px) {
  .ltp-add-actions {
    flex-direction: column-reverse;
    align-items: stretch;
  }

  .ltp-add-btn {
    width: 100%;
  }
}
</style>
