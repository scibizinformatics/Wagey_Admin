<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    persistent
  >
    <q-card
      class="dash-modal"
      :class="newSchedule.scheduleType === 'rotating' ? 'dash-modal--lg' : 'dash-modal--md'"
    >
      <q-card-section class="dash-modal__head">
        <div class="dash-modal__head-main">
          <span class="dash-modal__head-icon"><q-icon name="event_available" size="20px" /></span>
          <div class="dash-modal__head-titles">
            <div class="dash-modal__title">Add new schedule</div>
            <div class="dash-modal__sub">
              {{
                newSchedule.scheduleType === 'recurring' && newSchedule.autoPlan
                  ? 'Let the system generate this recurring pattern'
                  : 'Place one or more shifts on the calendar'
              }}
            </div>
          </div>
        </div>
        <q-btn flat round dense icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>
      <q-form @submit.prevent="onSubmit" class="dash-modal__form">
        <q-card-section class="dash-modal__body">
          <!-- Schedule Type Selection -->
          <label class="dash-modal__field">
            <span class="dash-modal__field-label">Schedule type</span>
            <q-select
              :model-value="newSchedule.scheduleType"
              @update:model-value="updateField('scheduleType', $event)"
              :options="[
                { label: 'One-time schedule', value: 'one-time' },
                { label: 'Recurring schedule', value: 'recurring' },
                { label: 'Rotating schedule', value: 'rotating' },
              ]"
              option-value="value"
              option-label="label"
              outlined
              emit-value
              map-options
              class="dash-field form-field full-width"
              dense
              hide-bottom-space
              popup-content-class="dash-popup dash-popup--modal"
            >
              <template #hint>Choose whether this is a single schedule or repeats weekly</template>
            </q-select>
          </label>

          <!-- Employee Selection — rotating assignments derive their roster from
               the preview instead, so the manual picker is not shown there. -->
          <label v-if="newSchedule.scheduleType !== 'rotating'" class="dash-modal__field">
            <span class="dash-modal__field-label">Select employees</span>
            <q-select
              ref="employeeSelectRef"
              :model-value="newSchedule.userIds"
              @update:model-value="updateField('userIds', $event)"
              :options="filteredEmployeeOptions"
              option-value="value"
              option-label="label"
              outlined
              emit-value
              map-options
              multiple
              use-chips
              use-input
              input-debounce="0"
              @filter="filterEmployees"
              class="dash-field form-field full-width"
              :rules="[(val) => (val && val.length > 0) || 'At least one employee is required']"
              :loading="loadingEmployees"
              dense
              hide-bottom-space
              popup-content-class="dash-popup dash-popup--modal"
            >
              <template #no-option>
                <q-item>
                  <q-item-section class="text-grey">No employees found</q-item-section>
                </q-item>
              </template>
            </q-select>
          </label>

          <!-- Rotating only, and deliberately right under the employees it
               applies to: the rotation spreads the picked people across these
               sites, so the two fields are read together. For rotating, the
               preview is what picks the people, so this is the first field. -->
          <label v-if="newSchedule.scheduleType === 'rotating'" class="dash-modal__field">
            <span class="dash-modal__field-label">Select sites</span>
            <q-select
              :model-value="newSchedule.rotatingSites"
              @update:model-value="updateField('rotatingSites', $event)"
              :options="siteOptions"
              option-value="value"
              option-label="label"
              outlined
              emit-value
              map-options
              multiple
              use-chips
              class="dash-field form-field full-width"
              :rules="[(val) => (val && val.length > 0) || 'At least one site is required']"
              dense
              hide-bottom-space
              popup-content-class="dash-popup dash-popup--modal"
            >
              <template #hint>The sites this rotation covers</template>
              <template #no-option>
                <q-item>
                  <q-item-section class="text-grey">No sites found</q-item-section>
                </q-item>
              </template>
            </q-select>
          </label>

          <!-- One-Time: Multi-date picker + Shift rows -->
          <template v-if="newSchedule.scheduleType === 'one-time'">
            <ScheduleRangeCalendar
              :model-value="oneTimeRange"
              @update:model-value="onOneTimeRangeChange"
              title="Select dates"
              empty-text="No dates selected yet — pick a start and end date"
            />

            <!-- Shift rows -->
            <div
              v-for="(shift, index) in newSchedule.oneTimeShifts"
              :key="index"
              class="dash-modal__group shift-row"
            >
              <div class="dash-modal__group-head">
                <span class="row-label">
                  <q-icon name="schedule" size="16px" />
                  Shift {{ index + 1 }}
                </span>
                <q-btn
                  v-if="newSchedule.oneTimeShifts.length > 1"
                  flat
                  dense
                  round
                  icon="close"
                  size="sm"
                  @click="removeShift(index)"
                  class="remove-btn"
                />
              </div>
              <div class="shift-fields">
                <label class="dash-modal__field">
                  <span class="dash-modal__field-label">Shift template</span>
                  <q-select
                    :model-value="shift.shiftTemplate"
                    @update:model-value="updateShift(index, 'shiftTemplate', $event)"
                    :options="shiftTemplateOptions"
                    option-value="value"
                    option-label="label"
                    outlined
                    dense
                    emit-value
                    map-options
                    clearable
                    class="dash-field form-field full-width"
                    :rules="[(val) => !!val || 'Shift template is required']"
                    hide-bottom-space
                    popup-content-class="dash-popup dash-popup--modal"
                  >
                    <template #option="scope">
                      <q-item v-bind="scope.itemProps" style="min-width: 0; max-width: 100%">
                        <q-item-section>
                          <template v-if="scope.opt.label && scope.opt.label.includes(' / ')">
                            <q-item-label
                              v-for="(part, i) in scope.opt.label.split(' / ')"
                              :key="i"
                              style="font-size: var(--wg-t-sm); line-height: 1.5"
                              >{{ part }}</q-item-label
                            >
                          </template>
                          <q-item-label
                            v-else
                            style="
                              white-space: nowrap;
                              overflow: hidden;
                              text-overflow: ellipsis;
                              font-size: var(--wg-t-sm);
                            "
                            >{{ scope.opt.label }}</q-item-label
                          >
                        </q-item-section>
                      </q-item>
                    </template>
                  </q-select>
                </label>
              </div>
            </div>
          </template>

          <!-- Recurring: Date Range -->
          <template v-if="newSchedule.scheduleType === 'recurring'">
            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Use recurring template</span>
              <q-select
                :model-value="newSchedule.recurringSchedule"
                @update:model-value="onRecurringTemplateChange"
                :options="recurringScheduleOptions"
                option-value="value"
                option-label="label"
                outlined
                emit-value
                map-options
                class="dash-field form-field full-width"
                clearable
                dense
                hide-bottom-space
                popup-content-class="dash-popup dash-popup--modal"
              >
                <template #hint>Select a template to auto-fill schedule details</template>
              </q-select>
            </label>

            <ScheduleRangeCalendar
              :model-value="recurringRange"
              @update:model-value="onRecurringRangeChange"
              :occurrence-weekdays="occurrenceWeekdays"
              title="Schedule dates"
              empty-text="No dates selected yet — pick the first and last day this schedule runs"
              unit-label="shift"
              unit-label-plural="shifts"
            />

            <!-- A template that cannot produce any shifts is the same problem in
                 both modes, so it is stated before the opt-in switch. -->
            <q-banner v-if="recurringTemplateIssue" class="error-banner">
              <template #avatar>
                <q-icon name="error" />
              </template>
              <strong>This template cannot generate shifts.</strong><br />
              {{ recurringTemplateIssue }}
            </q-banner>

            <q-banner v-if="recurringTemplateWarning" class="warning-banner">
              <template #avatar>
                <q-icon name="warning" />
              </template>
              {{ recurringTemplateWarning }}
            </q-banner>

            <!-- Opt-in automation. Off is the existing behaviour: the template's
                 rules are expanded into shifts now. On hands generation to the
                 backend, which fills the grid a month at a time from tonight. -->
            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Generate shifts automatically</span>
              <q-toggle
                :model-value="newSchedule.autoPlan"
                :disable="
                  !newSchedule.recurringSchedule ||
                  Boolean(existingAutoPlan) ||
                  Boolean(autoPlanTemplateIssue) ||
                  Boolean(recurringTemplateIssue)
                "
                label="Create an automatic plan instead of placing shifts now"
                class="auto-plan-toggle"
                @update:model-value="updateField('autoPlan', $event)"
              />
              <span class="dash-modal__field-hint">
                <template v-if="!newSchedule.recurringSchedule">
                  Choose a recurring template first.
                </template>
                <template v-else-if="recurringTemplateIssue">
                  This template cannot generate shifts yet.
                </template>
                <template v-else-if="autoPlanTemplateIssue">
                  This template cannot be automated yet.
                </template>
                <template v-else-if="existingAutoPlan">
                  Already automated — edit the plan from Automatic plans.
                </template>
                <template v-else>
                  The plan runs from the dates above and can be edited from Automatic plans.
                </template>
              </span>
            </label>

            <q-banner v-if="autoPlanTemplateIssue" class="warning-banner">
              <template #avatar>
                <q-icon name="warning" />
              </template>
              <strong>This template cannot be automated.</strong><br />
              {{ autoPlanTemplateIssue }}
            </q-banner>

            <q-banner v-if="autoPlanError" class="error-banner">
              <template #avatar>
                <q-icon name="error" />
              </template>
              <strong>Could not create the automatic plan.</strong><br />
              {{ autoPlanError }}
            </q-banner>

            <div v-if="newSchedule.autoPlan" class="auto-plan-note">
              <div class="auto-plan-note__row">
                <q-icon name="o_nights_stay" size="15px" />
                <span>Shifts are generated each night, one month at a time.</span>
              </div>
              <div class="auto-plan-note__row">
                <q-icon name="o_event_busy" size="15px" />
                <span>Nothing is generated for today or earlier.</span>
              </div>
              <div class="auto-plan-note__row">
                <q-icon name="o_verified_user" size="15px" />
                <span>Attendance, leave and holiday shifts are never replaced.</span>
              </div>
            </div>

            <q-banner v-if="existingAutoPlan" class="warning-banner">
              <template #avatar>
                <q-icon name="warning" />
              </template>
              <strong>This template already has an automatic plan.</strong><br />
              {{ existingAutoPlanLabel }} — edit it from Automatic plans.
              <div class="auto-plan-banner__action">
                <q-btn
                  flat
                  no-caps
                  dense
                  label="Manage automatic plans"
                  class="auto-plan-banner__btn"
                  @click="emit('open-auto-plans')"
                />
              </div>
            </q-banner>

            <q-banner
              v-if="newSchedule.autoPlan && employeePlanConflicts.length"
              class="warning-banner"
            >
              <template #avatar>
                <q-icon name="warning" />
              </template>
              <strong>Already in another plan</strong><br />
              {{ employeePlanConflictLabel }}
              <div class="auto-plan-banner__action">
                <q-btn
                  flat
                  no-caps
                  dense
                  label="Manage automatic plans"
                  class="auto-plan-banner__btn"
                  @click="emit('open-auto-plans')"
                />
              </div>
            </q-banner>

            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Department</span>
              <q-select
                :model-value="newSchedule.department"
                @update:model-value="updateField('department', $event)"
                :options="departmentOptions"
                option-value="value"
                option-label="label"
                outlined
                emit-value
                map-options
                class="dash-field form-field full-width"
                clearable
                dense
                hide-bottom-space
                popup-content-class="dash-popup dash-popup--modal"
              />
            </label>

            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Repeat every (weeks)</span>
              <q-input
                :model-value="newSchedule.repeatInterval"
                @update:model-value="updateField('repeatInterval', $event)"
                type="number"
                outlined
                min="1"
                class="dash-field form-field full-width"
                dense
                hide-bottom-space
              >
                <template #hint>1 = every week, 2 = every other week, etc.</template>
              </q-input>
            </label>

            <q-checkbox
              :model-value="newSchedule.isRotating"
              @update:model-value="updateField('isRotating', $event)"
              label="This is a rotating schedule"
              class="full-width"
            />
          </template>

          <!-- Rotating: Date Range + Details -->
          <template v-if="newSchedule.scheduleType === 'rotating'">
            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Weekdays</span>
              <q-select
                :model-value="newSchedule.weekdays"
                @update:model-value="updateField('weekdays', $event)"
                :options="[
                  { label: 'Monday', value: 'monday' },
                  { label: 'Tuesday', value: 'tuesday' },
                  { label: 'Wednesday', value: 'wednesday' },
                  { label: 'Thursday', value: 'thursday' },
                  { label: 'Friday', value: 'friday' },
                  { label: 'Saturday', value: 'saturday' },
                  { label: 'Sunday', value: 'sunday' },
                ]"
                option-value="value"
                option-label="label"
                outlined
                emit-value
                map-options
                multiple
                use-chips
                class="dash-field form-field full-width"
                :rules="[(val) => (val && val.length > 0) || 'Select at least one weekday']"
                dense
                hide-bottom-space
                popup-content-class="dash-popup dash-popup--modal"
              >
                <template #hint>The calendar fills in the days these weekdays land on</template>
              </q-select>
            </label>

            <ScheduleRangeCalendar
              :model-value="recurringRange"
              @update:model-value="onRecurringRangeChange"
              :occurrence-weekdays="occurrenceWeekdays"
              title="Rotation dates"
              empty-text="No dates selected yet — pick the first and last day of the rotation"
              unit-label="shift"
              unit-label-plural="shifts"
            />

            <label class="dash-modal__field">
              <span class="dash-modal__field-label">24-hour shift template</span>
              <q-select
                :model-value="newSchedule.rotatingShiftTemplate"
                @update:model-value="updateField('rotatingShiftTemplate', $event)"
                :options="rotatingShiftTemplateOptions"
                option-value="value"
                option-label="label"
                outlined
                emit-value
                map-options
                class="dash-field form-field full-width"
                :rules="[(val) => !!val || 'Shift template is required']"
                dense
                hide-bottom-space
                popup-content-class="dash-popup dash-popup--modal"
              >
                <template #hint>The round-the-clock template this rotation cycles through</template>
                <template #no-option>
                  <q-item>
                    <q-item-section class="text-grey">No 24-hour templates found</q-item-section>
                  </q-item>
                </template>
              </q-select>
            </label>

            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Rotation mode</span>
              <q-select
                :model-value="newSchedule.rotationMode"
                @update:model-value="updateField('rotationMode', $event)"
                :options="rotationModeOptions"
                option-value="value"
                option-label="label"
                outlined
                emit-value
                map-options
                class="dash-field form-field full-width"
                dense
                hide-bottom-space
                popup-content-class="dash-popup dash-popup--modal"
              >
                <template #hint>{{ rotationModeDescription }}</template>
              </q-select>
            </label>

            <div class="rot-force">
              <q-checkbox
                :model-value="newSchedule.rotatingForce"
                @update:model-value="updateField('rotatingForce', $event)"
                label="Override protected attendance dates"
                dense
              />
              <div class="rot-force__hint">
                Off, dates with worked or approved attendance are skipped. Approved leave is never
                overridden.
              </div>
            </div>

            <div class="dash-modal__group">
              <q-btn
                outline
                no-caps
                icon="fact_check"
                label="Preview eligible employees"
                class="rot-preview-btn"
                :loading="previewingRotating"
                @click="$emit('preview-rotating')"
              />
              <RotatingAssignmentPreview
                :preview="rotatingPreview"
                :loading="previewingRotating"
                :error="rotatingPreviewError"
                :selected="rotatingSelectedIds"
                @update:selected="$emit('update:rotatingSelectedIds', $event)"
                @refresh="$emit('preview-rotating')"
              />
            </div>
          </template>

          <!-- Conflict Warning -->
          <q-banner v-if="conflictWarning" class="warning-banner">
            <template #avatar>
              <q-icon name="warning" />
            </template>
            <strong>Schedule Conflict Detected!</strong><br />
            This employee already has a schedule on the selected date/time.
          </q-banner>

          <!-- Actions -->
        </q-card-section>

        <q-card-actions class="dash-modal__foot">
          <q-btn
            flat
            label="Cancel"
            @click="$emit('update:modelValue', false)"
            class="dash-modal__cancel"
          />
          <q-btn
            type="submit"
            :label="
              newSchedule.scheduleType === 'recurring'
                ? newSchedule.autoPlan
                  ? 'Create automatic plan'
                  : 'Create Recurring Schedule'
                : newSchedule.scheduleType === 'rotating'
                  ? 'Assign rotation'
                  : 'Add schedule'
            "
            unelevated
            class="dash-modal__submit"
            :loading="checkingConflict"
            :disable="rotatingSubmitDisabled"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import ScheduleRangeCalendar from './ScheduleRangeCalendar.vue'
import RotatingAssignmentPreview from './RotatingAssignmentPreview.vue'
import { ROTATION_MODE_OPTIONS, rotationModeHint } from '@/composables/utils/schedule'
import { planRosterSummary, planWindowLabel } from '@/composables/utils/recurringAutoPlans'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  newSchedule: {
    type: Object,
    default: () => ({
      userIds: [],
      selectedDates: [],
      oneTimeShifts: [{ shiftTemplate: null }],
      scheduleType: 'one-time',
      recurringStartDate: null,
      recurringEndDate: null,
      recurringSchedule: null,
      department: null,
      repeatInterval: 1,
      isRotating: false,
      // Opt-in: off keeps the existing "expand the rules now" behaviour.
      autoPlan: false,
      rotatingSites: [],
      rotatingShiftTemplate: null,
      rotationMode: 'daily',
      rotatingForce: false,
    }),
  },
  filteredEmployeeOptions: { type: Array, default: () => [] },
  siteOptions: { type: Array, default: () => [] },
  shiftTemplateOptions: { type: Array, default: () => [] },
  // Rotating schedules assign a 24-hour template, a different list from the
  // plain shift templates the one-time flow picks from.
  rotatingShiftTemplateOptions: { type: Array, default: () => [] },
  recurringScheduleOptions: { type: Array, default: () => [] },
  departmentOptions: { type: Array, default: () => [] },
  // The plan already attached to the chosen template, if any. One plan per
  // recurring schedule is an API rule, so the toggle is unavailable and the
  // admin is pointed at the management dialog instead of a refused POST.
  existingAutoPlan: { type: Object, default: null },
  // Selected employees who already belong to another plan, derived by the page.
  employeePlanConflicts: { type: Array, default: () => [] },
  // Why the chosen recurring template cannot carry a plan (usually: it has no
  // company, or belongs to another one). Derived by the page from the template
  // payload so the form does not have to know the company read.
  autoPlanTemplateIssue: { type: String, default: '' },
  // A plan-create failure, kept on screen until the form changes.
  autoPlanError: { type: String, default: '' },
  // A template-level problem that blocks both modes (no weekday rules).
  recurringTemplateIssue: { type: String, default: '' },
  // Advisory configuration that will silently reduce what is generated
  // (inactive template, shift types with no site).
  recurringTemplateWarning: { type: String, default: '' },
  conflictWarning: { type: Boolean, default: false },
  checkingConflict: { type: Boolean, default: false },
  loadingEmployees: { type: Boolean, default: false },
  // Rotating assignment is preview-then-submit: the page owns the preview
  // payload and the checked employee UUIDs so the POST sends exactly what the
  // panel showed.
  rotatingPreview: { type: Object, default: null },
  previewingRotating: { type: Boolean, default: false },
  rotatingPreviewError: { type: String, default: '' },
  rotatingSelectedIds: { type: Array, default: () => [] },
})

const emit = defineEmits([
  'update:modelValue',
  'update:newSchedule',
  'submit',
  'filter-employees',
  'template-change',
  'open-auto-plans',
  'preview-rotating',
  'update:rotatingSelectedIds',
])

watch(
  () => props.newSchedule.scheduleType,
  (type) => {
    // One emit, not two: two spreads of the same stale props would have the
    // second overwrite the first (switching from an automated recurring form to
    // rotating clears `autoPlan` and seeds `weekdays` in the same tick).
    const patch = {}
    if (type !== 'recurring' && props.newSchedule.autoPlan) patch.autoPlan = false
    if (type === 'rotating' && !(props.newSchedule.weekdays && props.newSchedule.weekdays.length)) {
      patch.weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    }
    if (Object.keys(patch).length) emit('update:newSchedule', { ...props.newSchedule, ...patch })
  },
)

// One plan per recurring schedule is an API rule. Picking a template that is
// already automated turns the opt-in back off rather than letting the form offer
// a create the backend will refuse.
watch(
  () => props.existingAutoPlan,
  (plan) => {
    if (plan && props.newSchedule.autoPlan) {
      emit('update:newSchedule', { ...props.newSchedule, autoPlan: false })
    }
  },
)

// Same for a template the API cannot accept a plan for. Turning the opt-in off
// is more honest than leaving a switch on that the submit will refuse.
watch(
  () => props.autoPlanTemplateIssue,
  (issue) => {
    if (issue && props.newSchedule.autoPlan) {
      emit('update:newSchedule', { ...props.newSchedule, autoPlan: false })
    }
  },
)

// A template with no rules produces nothing in either mode, so the automatic
// switch has nothing to automate.
watch(
  () => props.recurringTemplateIssue,
  (issue) => {
    if (issue && props.newSchedule.autoPlan) {
      emit('update:newSchedule', { ...props.newSchedule, autoPlan: false })
    }
  },
)

// ─── Date range selection ───────────────────────────────────────
// All three schedule types pick their dates on the same dual-month calendar.
// One-time hands the parent a flat list of every day in the span; recurring and
// rotating hand it a start/end pair and let the weekday pattern decide which
// days inside that span actually get a shift.

function _toDateStr(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function expandRange(from, to) {
  const out = []
  const cursor = new Date(`${from}T00:00:00`)
  const end = new Date(`${to}T00:00:00`)
  while (cursor <= end) {
    out.push(_toDateStr(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()))
    cursor.setDate(cursor.getDate() + 1)
  }
  return out
}

// One-time keeps the range local because the parent's contract is still the
// flat `selectedDates` list: a finished range expands into it, a half-picked one
// contributes only its start day.
const oneTimeRange = ref({ from: '', to: '' })

function onOneTimeRangeChange(range) {
  oneTimeRange.value = range
  const { from, to } = range
  if (!from) return updateField('selectedDates', [])
  updateField('selectedDates', to ? expandRange(from, to) : [from])
}

// The parent empties selectedDates after a successful submit and when the
// dialog reopens — don't leave a stale half-picked range behind.
watch(
  () => props.newSchedule.selectedDates,
  (dates) => {
    if (!dates || !dates.length) oneTimeRange.value = { from: '', to: '' }
  },
)

watch(
  () => props.modelValue,
  (open) => {
    if (open && !props.newSchedule.selectedDates?.length) {
      oneTimeRange.value = { from: '', to: '' }
    }
  },
)

// Recurring and rotating write straight through to the parent's start/end
// fields. An empty `to` means the range is still half-picked, so the end date
// goes back as null rather than keeping its previous value.
const recurringRange = computed(() => ({
  from: props.newSchedule.recurringStartDate || '',
  to: props.newSchedule.recurringEndDate || '',
}))

function onRecurringRangeChange({ from, to }) {
  emit('update:newSchedule', {
    ...props.newSchedule,
    recurringStartDate: from || null,
    recurringEndDate: to || null,
  })
}

// Which days in the span get a shift: the weekdays the chosen recurring
// template covers, or the ones picked by hand on a rotating schedule. Empty
// until a template is loaded, which the calendar reports as such.
const occurrenceWeekdays = computed(() => {
  const days = props.newSchedule.weekdays
  return Array.isArray(days) ? days : []
})

// Read-only labels for the two advisory banners. Kept as derivations rather
// than assembled in the template so the plan and the conflicting people are
// named the same way the management dialog names them.
const existingAutoPlanLabel = computed(() => {
  const plan = props.existingAutoPlan
  if (!plan) return ''
  return [planWindowLabel(plan), planRosterSummary(plan)].filter(Boolean).join(' · ')
})

const employeePlanConflictLabel = computed(() =>
  props.employeePlanConflicts
    .map((conflict) => `${conflict.name} — ${conflict.planName}`)
    .join('; '),
)

// Rotation modes and the boundary each one applies. The form reads both from
// the same module the preview's labels come from.
const rotationModeOptions = ROTATION_MODE_OPTIONS
const rotationModeDescription = computed(() => rotationModeHint(props.newSchedule.rotationMode))

// A rotating submit with no preview has nothing to send — the roster comes from
// the preview rather than the manual employee picker.
const rotatingSubmitDisabled = computed(
  () => props.newSchedule.scheduleType === 'rotating' && !props.rotatingPreview,
)

// ─── Form helpers ───────────────────────────────────────────────────────────
function updateField(key, value) {
  emit('update:newSchedule', { ...props.newSchedule, [key]: value })
}

// Two statements, so it lives here rather than inline in the template.
function onRecurringTemplateChange(value) {
  updateField('recurringSchedule', value)
  emit('template-change', value)
}

function updateShift(index, field, value) {
  const updated = { ...props.newSchedule }
  updated.oneTimeShifts = [...updated.oneTimeShifts]
  updated.oneTimeShifts[index] = { ...updated.oneTimeShifts[index], [field]: value }
  emit('update:newSchedule', updated)
}

function removeShift(index) {
  const updated = { ...props.newSchedule }
  updated.oneTimeShifts = [...updated.oneTimeShifts]
  updated.oneTimeShifts.splice(index, 1)
  emit('update:newSchedule', updated)
}

function filterEmployees(val, update) {
  emit('filter-employees', val, update)
}

function onSubmit() {
  emit('submit')
}
</script>

<style scoped>
.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.form-field {
  width: 100%;
}
.full-width {
  grid-column: 1 / -1;
}
.warning-banner {
  margin-top: 14px;
  padding: 12px;
  background: var(--dash-warn-bg);
  border: 1px solid var(--dash-warn-line);
  border-radius: var(--dash-r-md);
}
/* A refused plan: a real failure, not a caution. The form body already spaces
   its children, so unlike the older warning banner this carries no margin. */
.error-banner {
  padding: 12px;
  background: var(--dash-critical-bg);
  border: 1px solid var(--dash-critical-line);
  border-radius: var(--dash-r-md);
}
/* The toggle's truthy state reads --q-primary, which is stock Quasar blue
   outside the date/time pickers. Re-point it to the dialog's action colour. */
.auto-plan-toggle {
  --q-primary: var(--dash-brand);
}
.auto-plan-note {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--dash-info-line);
  border-radius: var(--dash-r-md);
  background: var(--dash-info-bg);
  color: var(--dash-info);
  font-size: var(--wg-t-xs);
  line-height: 1.5;
}
.auto-plan-note__row {
  display: flex;
  align-items: flex-start;
  gap: 7px;
}
.auto-plan-note__row .q-icon {
  margin-top: 1px;
  flex: none;
}
.auto-plan-banner__action {
  margin-top: 6px;
}
.auto-plan-banner__btn {
  padding: 0;
  min-height: 0;
  color: var(--dash-warn-mark);
  font-size: var(--wg-t-xs);
  font-weight: 600;
  text-transform: none;
}
.auto-plan-banner__btn:hover {
  text-decoration: underline;
}
.row-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink-2);
}
.remove-btn {
  color: var(--dash-ink-4);
}
.remove-btn:hover {
  color: var(--dash-critical-mark);
  background: var(--dash-critical-bg) !important;
}
.shift-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

/* Rotating form: a full-width action, then the panel it fills. Both are inside
   the body's own gap, so neither carries a margin. */
.rot-preview-btn {
  align-self: flex-start;
  color: var(--dash-brand);
}
.rot-force {
  width: 100%;
}
.rot-force__hint {
  margin-top: -2px;
  padding-left: 40px;
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-3);
}

@media (max-width: 768px) {
  .form-row {
    grid-template-columns: 1fr;
  }
  .full-width {
    grid-column: span 1;
  }
}
</style>
