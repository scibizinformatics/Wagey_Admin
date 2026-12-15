<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="$emit('update:modelValue', $event)"
    persistent
  >
    <q-card class="dash-modal dash-modal--sm">
      <q-card-section class="dash-modal__head">
        <div class="dash-modal__head-main">
          <span class="dash-modal__head-icon">
            <q-icon name="o_picture_as_pdf" size="20px" />
          </span>
          <div class="dash-modal__head-titles">
            <div class="dash-modal__title">Schedule summary PDF</div>
            <div class="dash-modal__sub">Employee schedule matrix for a month</div>
          </div>
        </div>
        <q-btn flat round dense icon="close" @click="$emit('update:modelValue', false)" />
      </q-card-section>

      <q-form @submit.prevent="onSubmit" class="dash-modal__form">
        <q-card-section class="dash-modal__body">
          <div class="summary-period">
            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Month</span>
              <q-select
                v-model="form.month"
                :options="monthOptions"
                option-value="value"
                option-label="label"
                emit-value
                map-options
                outlined
                dense
                hide-bottom-space
                class="dash-field full-width"
                popup-content-class="dash-popup dash-popup--modal"
              />
            </label>
            <label class="dash-modal__field">
              <span class="dash-modal__field-label">Year</span>
              <q-input
                v-model.number="form.year"
                type="number"
                min="2000"
                max="2100"
                outlined
                dense
                hide-bottom-space
                class="dash-field full-width"
                :rules="[yearRule]"
              />
            </label>
          </div>

          <label class="dash-modal__field">
            <span class="dash-modal__field-label">Department</span>
            <q-select
              v-model="form.department"
              :options="departmentOptions"
              option-value="value"
              option-label="label"
              emit-value
              map-options
              clearable
              outlined
              dense
              hide-bottom-space
              class="dash-field full-width"
              placeholder="All departments"
              popup-content-class="dash-popup dash-popup--modal"
            />
          </label>

          <label class="dash-modal__field">
            <span class="dash-modal__field-label">Employee</span>
            <q-select
              v-model="form.employee"
              :options="filteredEmployeeOptions"
              option-value="value"
              option-label="label"
              emit-value
              map-options
              clearable
              outlined
              dense
              use-input
              input-debounce="0"
              hide-bottom-space
              class="dash-field full-width"
              placeholder="All employees"
              :loading="loadingEmployees"
              popup-content-class="dash-popup dash-popup--modal"
              @filter="filterEmployees"
            >
              <template #no-option>
                <q-item>
                  <q-item-section class="text-grey">No employees found</q-item-section>
                </q-item>
              </template>
            </q-select>
          </label>

          <label class="dash-modal__field">
            <span class="dash-modal__field-label">Cutoff</span>
            <q-input
              v-model.trim="form.cutoff"
              outlined
              dense
              hide-bottom-space
              class="dash-field full-width"
              placeholder="All cutoffs"
              :rules="[cutoffRule]"
            />
            <span class="dash-modal__field-hint">
              Leave blank for every cutoff of the month. Enter a cutoff number (e.g. 1) or a date
              (YYYY-MM-DD).
            </span>
          </label>
        </q-card-section>

        <q-card-actions class="dash-modal__foot">
          <q-btn
            flat
            label="Cancel"
            class="dash-modal__cancel"
            @click="$emit('update:modelValue', false)"
          />
          <q-btn
            type="submit"
            label="Download PDF"
            unelevated
            icon="o_download"
            class="dash-modal__submit"
            :loading="loading"
            :disable="loading"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  departmentOptions: { type: Array, default: () => [] },
  employeeOptions: { type: Array, default: () => [] },
  defaultMonth: { type: Number, default: 1 },
  defaultYear: { type: Number, default: new Date().getFullYear() },
  loading: { type: Boolean, default: false },
  loadingEmployees: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'download'])

const monthOptions = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
].map((label, index) => ({ label, value: index + 1 }))

const form = reactive({
  month: 1,
  year: new Date().getFullYear(),
  department: null,
  employee: null,
  cutoff: '',
})

const filteredEmployeeOptions = ref(props.employeeOptions)

watch(
  () => props.employeeOptions,
  (options) => {
    filteredEmployeeOptions.value = options
  },
)

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    form.month = Number(props.defaultMonth) || 1
    form.year = Number(props.defaultYear) || new Date().getFullYear()
    form.department = null
    form.employee = null
    form.cutoff = ''
    filteredEmployeeOptions.value = props.employeeOptions
  },
)

function filterEmployees(val, update) {
  update(() => {
    const term = String(val ?? '')
      .trim()
      .toLowerCase()
    filteredEmployeeOptions.value = term
      ? props.employeeOptions.filter((option) =>
          String(option.label ?? '')
            .toLowerCase()
            .includes(term),
        )
      : props.employeeOptions
  })
}

function yearRule(value) {
  const year = Number(value)
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) return true
  return 'Enter a year between 2000 and 2100.'
}

function cutoffRule(value) {
  const text = String(value ?? '').trim()
  if (!text) return true
  if (/^[1-9]\d*$/.test(text)) return true
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    const valid =
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    return valid || 'Enter a valid cutoff date.'
  }
  return 'Use a cutoff number or a date in YYYY-MM-DD format.'
}

function onSubmit() {
  if (props.loading) return
  emit('download', {
    month: Number(form.month),
    year: Number(form.year),
    department: form.department ?? null,
    employee: form.employee ?? null,
    cutoff: form.cutoff ? form.cutoff.trim() : null,
  })
}
</script>

<style scoped>
.summary-period {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px;
  gap: 12px;
}
</style>
