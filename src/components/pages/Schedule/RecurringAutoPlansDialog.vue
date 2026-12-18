<template>
  <q-dialog
    :model-value="modelValue"
    persistent
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <RecurringAutoPlanForm
      v-if="view === 'edit' && editingPlan"
      :key="editingPlan.id"
      :plan="editingPlan"
      :employees="employees"
      :plans="plans"
      :schedule="scheduleFor(editingPlan)"
      :saving="saving"
      @submit="requestSave"
      @cancel="backToList"
    />

    <q-card v-else class="dash-modal dash-modal--lg">
      <q-card-section class="dash-modal__head">
        <div class="dash-modal__head-main">
          <span class="dash-modal__head-icon"><q-icon name="o_autorenew" size="20px" /></span>
          <div class="dash-modal__head-titles">
            <div class="dash-modal__title">Automatic plans</div>
            <div class="dash-modal__sub">
              Recurring schedules that generate their own shifts each night
            </div>
          </div>
        </div>
        <q-btn flat round dense icon="close" aria-label="Close" @click="close" />
      </q-card-section>

      <q-card-section class="dash-modal__body">
        <div v-if="loading && !plans.length" class="plans-state">
          <q-spinner size="28px" class="plans-spinner" />
          <span>Loading automatic plans…</span>
        </div>

        <div v-else-if="loadError" class="plans-state">
          <span class="dash-featured-icon"><q-icon name="o_error_outline" size="20px" /></span>
          <p class="dash-empty__title">Could not load automatic plans</p>
          <p class="dash-empty__sub">{{ loadError }}</p>
          <q-btn flat no-caps label="Try again" class="dash-modal__cancel" @click="reload" />
        </div>

        <template v-else-if="!plans.length">
          <div class="dash-empty">
            <span class="dash-featured-icon"><q-icon name="o_autorenew" size="20px" /></span>
            <p class="dash-empty__title">No automatic plans yet</p>
            <p class="dash-empty__sub">
              Turn on “Generate shifts automatically” when you add a recurring schedule.
            </p>
          </div>
        </template>

        <template v-else>
          <p class="plans-intro">{{ AUTO_PLAN_GENERATION_NOTE }}</p>

          <div class="plans-list">
            <article v-for="plan in plans" :key="plan.id" class="plan-row">
              <div class="plan-row__main">
                <div class="plan-row__top">
                  <span class="plan-row__name">{{ planName(plan) }}</span>
                  <span
                    class="plan-status"
                    :class="planIsActive(plan) ? 'plan-status--on' : 'plan-status--off'"
                  >
                    {{ planIsActive(plan) ? 'Active' : 'Inactive' }}
                  </span>
                  <span v-if="templateWarning(plan)" class="plan-status plan-status--warn">
                    {{ templateWarning(plan) }}
                  </span>
                </div>

                <div class="plan-row__meta">
                  <span><q-icon name="o_event" size="14px" /> {{ planWindowLabel(plan) }}</span>
                  <span><q-icon name="o_group" size="14px" /> {{ planRosterSummary(plan) }}</span>
                </div>

                <p class="plan-row__roster">{{ rosterPreview(plan) }}</p>
              </div>

              <q-btn
                flat
                round
                dense
                icon="more_horiz"
                aria-label="Plan actions"
                class="plan-row__menu"
              >
                <q-menu anchor="bottom right" self="top right">
                  <q-list dense style="min-width: 170px">
                    <q-item clickable v-close-popup @click="editPlan(plan)">
                      <q-item-section side><q-icon name="o_edit" size="16px" /></q-item-section>
                      <q-item-section>Edit</q-item-section>
                    </q-item>

                    <q-item
                      v-if="planIsActive(plan)"
                      clickable
                      v-close-popup
                      @click="askDeactivate(plan)"
                    >
                      <q-item-section side
                        ><q-icon name="o_pause_circle_outline" size="16px"
                      /></q-item-section>
                      <q-item-section>Deactivate</q-item-section>
                    </q-item>

                    <q-item v-else clickable v-close-popup @click="activate(plan)">
                      <q-item-section side
                        ><q-icon name="o_play_circle_outline" size="16px"
                      /></q-item-section>
                      <q-item-section>Activate</q-item-section>
                    </q-item>

                    <q-item clickable v-close-popup @click="askDelete(plan)">
                      <q-item-section side
                        ><q-icon name="o_delete_outline" size="16px" color="negative"
                      /></q-item-section>
                      <q-item-section>Delete</q-item-section>
                    </q-item>
                  </q-list>
                </q-menu>
              </q-btn>
            </article>
          </div>
        </template>
      </q-card-section>

      <q-card-actions class="dash-modal__foot plans-foot">
        <span class="plans-foot__hint">
          Create one from Add schedule → Recurring schedule.
        </span>
        <q-btn flat no-caps label="Close" class="dash-modal__cancel" @click="close" />
      </q-card-actions>
    </q-card>
  </q-dialog>

  <ConfirmDialog
    v-model="showConfirm"
    :confirm="confirm"
    :loading="saving"
    @confirm="commitPending"
  />
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import RecurringAutoPlanForm from './RecurringAutoPlanForm.vue'
import { useRecurringAutoPlans } from '@/composables/page/useRecurringAutoPlans'
import { useToast } from '@/composables/useToast'
import { extractErrorMessage } from '@/composables/utils/http'
import {
  AUTO_PLAN_GENERATION_NOTE,
  planEmployeeNames,
  planEmployeeUuids,
  planIsActive,
  planMembers,
  planName,
  planRosterSummary,
  planTemplateWarning,
  planWindowLabel,
  sameId,
} from '@/composables/utils/recurringAutoPlans'
import {
  buildPlanDeactivateConfirm,
  buildPlanDeleteConfirm,
  buildPlanRosterConfirm,
} from './autoPlanConfirm'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  // The company roster, for the editor's picker.
  employees: { type: Array, default: () => [] },
  // Used to preview the plan's weekday pattern and to flag a template that has
  // been deactivated since the plan was created.
  recurringSchedules: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:modelValue'])

const toast = useToast()
const { plans, loading, saving, fetchPlans, updatePlan, deletePlan } = useRecurringAutoPlans()

const view = ref('list')
const editingId = ref(null)
const loadError = ref('')

const showConfirm = ref(false)
const confirm = ref(null)
const pending = ref(null)

const editingPlan = computed(
  () => plans.value.find((plan) => sameId(plan.id, editingId.value)) || null,
)

// Re-read on every open: another admin may have created, paused or deleted a
// plan since this dialog was last shown, and a stale list is what would let the
// add flow offer a template the backend now refuses.
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    view.value = 'list'
    editingId.value = null
    reload()
  },
  { immediate: true },
)

// Cancel is the only way out of a confirm and it clears nothing by itself, so
// the frozen write is dropped when the question leaves the screen.
watch(showConfirm, (open) => {
  if (open) return
  confirm.value = null
  pending.value = null
})

async function reload() {
  loadError.value = ''
  try {
    await fetchPlans()
  } catch (error) {
    loadError.value = extractErrorMessage(error, 'The automatic plans endpoint did not answer.')
  }
}

function close() {
  emit('update:modelValue', false)
}

function scheduleFor(plan) {
  return props.recurringSchedules.find((schedule) => sameId(schedule.id, plan?.recurring)) || null
}

function templateWarning(plan) {
  return planTemplateWarning(plan, props.recurringSchedules)
}

/** First names that fit on one line, plus a count for the rest. */
function rosterPreview(plan) {
  const names = planEmployeeNames(plan)
  if (!names.length) return 'No employees on this plan'
  const shown = names.slice(0, 4).join(', ')
  return names.length > 4 ? `${shown} and ${names.length - 4} more` : shown
}

function editPlan(plan) {
  editingId.value = plan.id
  view.value = 'edit'
}

function backToList() {
  view.value = 'list'
  editingId.value = null
}

// ─── Writes ─────────────────────────────────────────────────────────────────

/**
 * Saving the editor. A roster that loses somebody is gated first, because the
 * API cancels that person's future plan-generated shifts — the one consequence
 * of a "save" that is not visible in the form.
 */
function requestSave(payload) {
  if (saving.value) return
  const plan = editingPlan.value
  if (!plan) return

  const before = new Set(planEmployeeUuids(plan))
  const after = new Set((payload.employee_ids || []).map(String))
  const removedUuids = [...before].filter((uuid) => !after.has(uuid))

  if (!removedUuids.length) {
    commitUpdate(plan, payload)
    return
  }

  const removedNames = planMembers(plan)
    .filter((member) => member?.employee_id && removedUuids.includes(String(member.employee_id)))
    .map((member) => member.full_name || 'Employee')

  pending.value = { type: 'roster', plan, payload, removed: removedUuids.length }
  confirm.value = buildPlanRosterConfirm({ plan, removedNames })
  showConfirm.value = true
}

async function commitUpdate(plan, payload) {
  try {
    await updatePlan(plan.id, payload)
    toast.success('Automatic plan updated')
    backToList()
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Could not update the automatic plan'))
  }
}

function askDeactivate(plan) {
  pending.value = { type: 'deactivate', plan }
  confirm.value = buildPlanDeactivateConfirm(plan)
  showConfirm.value = true
}

function askDelete(plan) {
  pending.value = { type: 'delete', plan }
  confirm.value = buildPlanDeleteConfirm(plan)
  showConfirm.value = true
}

async function activate(plan) {
  try {
    await updatePlan(plan.id, { is_active: true })
    toast.success('Automatic plan activated', { caption: AUTO_PLAN_GENERATION_NOTE })
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Could not activate the automatic plan'))
  }
}

/** The write the confirm was asking about — reachable only from its `@confirm`. */
async function commitPending() {
  if (saving.value) return
  const action = pending.value
  if (!action) return

  try {
    if (action.type === 'delete') {
      await deletePlan(action.plan.id)
      toast.success('Automatic plan deleted', {
        caption: 'Shifts it already generated were kept on the calendar.',
      })
      if (sameId(editingId.value, action.plan.id)) backToList()
    } else if (action.type === 'deactivate') {
      await updatePlan(action.plan.id, { is_active: false })
      toast.success('Automatic plan deactivated', {
        caption: 'Existing shifts stay. No new ones will be generated until you activate it again.',
      })
    } else if (action.type === 'roster') {
      await updatePlan(action.plan.id, action.payload)
      toast.success('Automatic plan updated', {
        caption: `${action.removed} ${action.removed === 1 ? 'employee was' : 'employees were'} removed. Their future auto-generated shifts were cancelled.`,
      })
      backToList()
    }

    showConfirm.value = false
  } catch (error) {
    toast.error(extractErrorMessage(error, 'Could not update the automatic plan'))
  }
}
</script>

<style scoped>
.plans-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 34px 12px;
  text-align: center;
  color: var(--dash-ink-3);
  font-size: var(--wg-t-sm);
}

/* The spinner's default colour is the stock Quasar primary; re-point it to the
   app's navy the same way the date/time pickers are re-pointed. */
.plans-spinner {
  --q-primary: var(--dash-brand);
}

.plans-intro {
  margin: 0;
  font-size: var(--wg-t-xs);
  line-height: 1.5;
  color: var(--dash-ink-3);
}

.plans-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.plan-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 13px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-surface);
}

.plan-row__main {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
  min-width: 0;
}

.plan-row__top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.plan-row__name {
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
}

.plan-row__meta {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-3);
}

.plan-row__meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.plan-row__roster {
  margin: 0;
  font-size: var(--wg-t-xs);
  line-height: 1.45;
  color: var(--dash-ink-4);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.plan-row__menu {
  color: var(--dash-ink-4);
  flex: none;
}

.plan-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--dash-r-pill);
  border: 1px solid var(--dash-line-strong);
  background: var(--dash-n-50);
  color: var(--dash-ink-3);
  font-size: var(--wg-t-2xs);
  font-weight: 600;
  white-space: nowrap;
}

.plan-status--on {
  border-color: var(--dash-good-line);
  background: var(--dash-good-bg);
  color: var(--dash-good);
}

.plan-status--off {
  border-color: var(--dash-line-strong);
  background: var(--dash-n-50);
  color: var(--dash-ink-3);
}

.plan-status--warn {
  border-color: var(--dash-warn-line);
  background: var(--dash-warn-bg);
  color: var(--dash-warn);
}

.dash-modal__foot.plans-foot {
  justify-content: space-between;
  flex-wrap: wrap;
}

.plans-foot__hint {
  flex: 1 1 220px;
  min-width: 0;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
}
</style>
