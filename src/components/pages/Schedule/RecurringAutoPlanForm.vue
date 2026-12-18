<template>
  <q-card class="dash-modal dash-modal--lg">
    <q-card-section class="dash-modal__head">
      <div class="dash-modal__head-main">
        <q-btn flat round dense icon="arrow_back" aria-label="Back to plans" @click="emit('cancel')" />
        <div class="dash-modal__head-titles">
          <div class="dash-modal__title">Edit automatic plan</div>
          <div class="dash-modal__sub">{{ subtitle }}</div>
        </div>
      </div>
    </q-card-section>

    <q-card-section class="dash-modal__body">
      <ScheduleRangeCalendar
        :model-value="range"
        title="Plan window"
        empty-text="No dates selected yet — pick the first and last day this plan runs"
        unit-label="generated day"
        unit-label-plural="generated days"
        :occurrence-weekdays="weekdays"
        @update:model-value="range = $event"
      />

      <label class="dash-modal__field">
        <span class="dash-modal__field-label">
          Employees in this plan<span class="dash-modal__req">*</span>
        </span>
        <q-select
          :model-value="employeeIds"
          :options="filteredOptions"
          option-value="value"
          option-label="label"
          outlined
          emit-value
          map-options
          multiple
          use-chips
          use-input
          input-debounce="0"
          class="dash-field full-width"
          dense
          hide-bottom-space
          popup-content-class="dash-popup dash-popup--modal"
          @update:model-value="employeeIds = $event"
          @filter="filterOptions"
        >
          <template #no-option>
            <q-item>
              <q-item-section class="text-grey">No employees found</q-item-section>
            </q-item>
          </template>
        </q-select>
        <span class="dash-modal__field-hint">
          Someone already in another plan has to be removed from that plan first.
        </span>
      </label>

      <div class="plan-form__toggle">
        <q-toggle
          v-model="isActive"
          label="Active — generate shifts each night"
          class="auto-plan-toggle"
        />
        <span class="dash-modal__field-hint">
          An inactive plan stays listed and keeps its shifts, but adds nothing new.
        </span>
      </div>

      <div class="plan-form__note">
        <q-icon name="o_autorenew" size="16px" />
        <span>{{ AUTO_PLAN_GENERATION_NOTE }}</span>
      </div>
    </q-card-section>

    <q-card-actions class="dash-modal__foot">
      <q-btn flat no-caps label="Cancel" class="dash-modal__cancel" @click="emit('cancel')" />
      <q-btn
        unelevated
        no-caps
        label="Save plan"
        class="dash-modal__submit"
        :loading="saving"
        @click="submit"
      />
    </q-card-actions>
  </q-card>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import ScheduleRangeCalendar from './ScheduleRangeCalendar.vue'
import { useToast } from '@/composables/useToast'
import {
  AUTO_PLAN_GENERATION_NOTE,
  planEmployeeUuids,
  planIsActive,
  planMembers,
  planName,
  planRosterOptions,
} from '@/composables/utils/recurringAutoPlans'
import { recurringWeekdays } from '@/composables/utils/recurringSchedules'

const props = defineProps({
  plan: { type: Object, required: true },
  // The company roster, used to build the picker. Plan members missing from it
  // (terminated, or no longer in this company) are still shown — see below.
  employees: { type: Array, default: () => [] },
  // Every plan for the company, so someone already in another one is disabled.
  plans: { type: Array, default: () => [] },
  // The recurring schedule this plan drives, for the weekday preview.
  schedule: { type: Object, default: null },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['submit', 'cancel'])

const toast = useToast()

const range = ref({
  from: props.plan?.start_date || '',
  to: props.plan?.end_date || '',
})
const employeeIds = ref(planEmployeeUuids(props.plan))
const isActive = ref(planIsActive(props.plan))

// The head names the template only. The window is the thing being edited, so
// repeating the saved dates here would sit next to a calendar showing different
// ones and read as a second, contradictory answer.
const subtitle = computed(() => planName(props.plan))
const weekdays = computed(() => recurringWeekdays(props.schedule))

/**
 * Roster options keyed by employee UUID.
 *
 * A plan can outlive the roster it was built from: someone terminated after
 * being added is no longer in `useEmployees`, and dropping them from the options
 * would leave their UUID rendered as a raw chip and silently keep sending it.
 * They are re-added here with a caption instead, so the row stays legible and
 * the admin can decide to remove them.
 */
const rosterOptions = computed(() => {
  const options = planRosterOptions(props.employees, props.plans, props.plan?.id)
  const known = new Set(options.map((option) => String(option.value)))

  for (const member of planMembers(props.plan)) {
    const uuid = member?.employee_id
    if (!uuid || known.has(String(uuid))) continue
    known.add(String(uuid))
    options.push({
      label: member.full_name || 'Employee',
      value: String(uuid),
      caption: 'Not in the current employee list',
    })
  }

  return options
})

const filteredOptions = ref([])

watch(rosterOptions, (options) => (filteredOptions.value = options), { immediate: true })

function filterOptions(value, update) {
  update(() => {
    const needle = String(value || '')
      .trim()
      .toLowerCase()
    filteredOptions.value = needle
      ? rosterOptions.value.filter((option) => option.label.toLowerCase().includes(needle))
      : rosterOptions.value
  })
}

function submit() {
  if (!range.value.from || !range.value.to) {
    toast.warning('Pick the first and last day this plan runs.')
    return
  }
  if (range.value.to < range.value.from) {
    toast.warning('The end date cannot be earlier than the start date.')
    return
  }
  if (!employeeIds.value.length) {
    toast.warning('Add at least one employee to the plan.')
    return
  }

  emit('submit', {
    start_date: range.value.from,
    end_date: range.value.to,
    is_active: isActive.value,
    employee_ids: employeeIds.value.map(String),
  })
}
</script>

<style scoped>
.full-width {
  width: 100%;
}

.plan-form__toggle {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.plan-form__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--dash-info-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-info-bg);
  color: var(--dash-info);
  font-size: var(--wg-t-xs);
  line-height: 1.55;
}

.plan-form__note .q-icon {
  margin-top: 2px;
  flex: none;
}

/* The toggle's truthy state reads --q-primary; map it to the app's navy the
   same way the date/time pickers are re-pointed, rather than leaving a stock
   Quasar blue next to the dialog's own action colour. */
.auto-plan-toggle {
  --q-primary: var(--dash-brand);
}
</style>
