<template>
  <div class="rot-preview">
    <div class="rot-preview__head">
      <span class="dash-modal__group-label">Rotation preview</span>
      <q-btn
        v-if="preview"
        flat
        dense
        no-caps
        size="sm"
        icon="refresh"
        label="Refresh"
        :loading="loading"
        class="rot-preview__refresh"
        @click="$emit('refresh')"
      />
    </div>

    <div v-if="error" class="rot-note rot-note--critical">
      <q-icon name="error_outline" size="16px" />
      <span>{{ error }}</span>
    </div>

    <div v-else-if="loading && !preview" class="rot-note rot-note--info">
      <q-spinner size="16px" />
      <span>Checking which employees can rotate across these sites…</span>
    </div>

    <div v-else-if="!preview" class="rot-note rot-note--info">
      <q-icon name="info_outline" size="16px" />
      <span>Preview the eligible employees before assigning the rotation.</span>
    </div>

    <template v-else>
      <div class="rot-summary">
        <span class="dash-chip dash-chip--info">
          {{ totals.siteCount }} site{{ totals.siteCount === 1 ? '' : 's' }}
        </span>
        <span class="dash-chip">
          {{ totals.positionCount }} position{{ totals.positionCount === 1 ? '' : 's' }}
        </span>
        <span class="dash-chip">{{ totals.requiredSlots }} slots</span>
        <span v-if="totals.employeeCount" class="dash-chip dash-chip--good">
          {{ totals.employeeCount }} eligible
        </span>
        <span v-if="totals.shortage" class="dash-chip dash-chip--warn">
          {{ totals.shortage }} slot{{ totals.shortage === 1 ? '' : 's' }} short
        </span>
        <span v-if="totals.overflow" class="dash-chip dash-chip--warn">
          {{ totals.overflow }} over capacity
        </span>
        <span v-if="totals.excludedCount" class="dash-chip">
          {{ totals.excludedCount }} excluded
        </span>
      </div>

      <!-- Warnings describe what the submit will do, so they sit above the
           employee list the reader is about to act on. -->
      <div
        v-for="(warning, index) in warnings"
        :key="`${warning.type || 'warning'}-${index}`"
        class="rot-note rot-note--warn"
      >
        <q-icon name="warning_amber" size="16px" />
        <span>{{ warning.message }}</span>
      </div>

      <div class="rot-select">
        <span>{{ selected.length }} of {{ totals.employeeCount }} selected</span>
        <q-btn flat dense no-caps size="sm" label="Select all" @click="selectAll" />
        <q-btn
          flat
          dense
          no-caps
          size="sm"
          label="Clear"
          :disable="!selected.length"
          @click="selectNone"
        />
      </div>

      <div
        v-for="position in positions"
        :key="position.position_id"
        class="dash-modal__section rot-position"
      >
        <div class="rot-position__head">
          <span class="rot-position__title">{{ position.position_name }}</span>
          <span
            class="dash-chip"
            :class="position.can_rotate ? 'dash-chip--good' : 'dash-chip--warn'"
          >
            <span class="dash-chip__dot" />
            {{ position.can_rotate ? 'Rotates between sites' : 'Single-site rotation' }}
          </span>
        </div>

        <div class="rot-position__stats">
          <span>{{ position.required_slots }} slots needed</span>
          <span>{{ position.eligible_count }} eligible</span>
          <span v-if="position.shortage" class="rot-position__stat--warn">
            {{ position.shortage }} short
          </span>
          <span v-if="position.overflow" class="rot-position__stat--warn">
            {{ position.overflow }} over capacity
          </span>
        </div>

        <div v-if="position.sites?.length" class="rot-sites">
          <span v-for="site in position.sites" :key="site.site_id" class="rot-site">
            {{ site.site_name }} · {{ site.quantity_needed }} needed ·
            {{ site.expanded_slots }} slot{{ site.expanded_slots === 1 ? '' : 's' }}
          </span>
        </div>

        <div v-if="position.eligible_employees?.length" class="rot-employees">
          <div
            v-for="employee in position.eligible_employees"
            :key="employee.id"
            class="rot-employee"
          >
            <q-checkbox
              :model-value="isSelected(employee.id)"
              :aria-label="employee.full_name"
              dense
              class="rot-employee__check"
              @update:model-value="toggle(employee.id, $event)"
            />
            <span
              class="rot-employee__avatar"
              :style="{ background: getAvatarColor(employee.full_name) }"
              aria-hidden="true"
            >
              {{ getInitials(employee.full_name) }}
            </span>
            <span class="rot-employee__name">{{ employee.full_name }}</span>
            <span v-if="notesFor(employee).length" class="rot-employee__meta">
              {{ notesFor(employee).join(' · ') }}
            </span>
          </div>
        </div>
        <div v-else class="rot-note rot-note--warn">
          <q-icon name="person_off" size="16px" />
          <span>No eligible employee holds this position.</span>
        </div>
      </div>

      <div v-if="excluded.length" class="dash-modal__section rot-excluded">
        <div class="dash-modal__section-title">Excluded employees</div>
        <div v-for="person in excluded" :key="person.id" class="rot-excluded__row">
          <span class="rot-excluded__name">{{ person.full_name }}</span>
          <span class="rot-excluded__reason" :title="person.reason">
            {{ person.message || person.reason }}
          </span>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  eligibleEmployeeIds,
  getAvatarColor,
  getInitials,
  rotatingEmployeeNotes,
  rotatingPreviewTotals,
} from '@/composables/utils/schedule'

const props = defineProps({
  preview: { type: Object, default: null },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
  // Employee UUIDs the user has left checked. The parent owns this so the
  // submit can send exactly what the panel shows.
  selected: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:selected', 'refresh'])

const positions = computed(() =>
  Array.isArray(props.preview?.positions) ? props.preview.positions : [],
)
const warnings = computed(() =>
  Array.isArray(props.preview?.warnings) ? props.preview.warnings.filter((w) => w?.message) : [],
)
const excluded = computed(() =>
  Array.isArray(props.preview?.excluded) ? props.preview.excluded : [],
)
const totals = computed(() => rotatingPreviewTotals(props.preview))

function isSelected(id) {
  return props.selected.includes(String(id))
}

function toggle(id, checked) {
  const key = String(id)
  const next = props.selected.filter((value) => value !== key)
  if (checked) next.push(key)
  emit('update:selected', next)
}

function selectAll() {
  emit('update:selected', eligibleEmployeeIds(props.preview))
}

function selectNone() {
  emit('update:selected', [])
}

function notesFor(employee) {
  return rotatingEmployeeNotes(employee)
}
</script>

<style scoped>
.rot-preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rot-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rot-preview__refresh {
  color: var(--dash-brand);
}
.rot-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.rot-note {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 9px 11px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-xs);
  line-height: 1.5;
}
.rot-note .q-icon {
  margin-top: 1px;
  flex: none;
}
.rot-note--info {
  background: var(--dash-info-bg);
  border-color: var(--dash-info-line);
  color: var(--dash-info);
}
.rot-note--warn {
  background: var(--dash-warn-bg);
  border-color: var(--dash-warn-line);
  color: var(--dash-warn);
}
.rot-note--critical {
  background: var(--dash-critical-bg);
  border-color: var(--dash-critical-line);
  color: var(--dash-critical);
}
.rot-select {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink-2);
}
.rot-select > span {
  margin-right: auto;
}
.rot-position {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rot-position__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.rot-position__title {
  font-size: var(--wg-t-sm);
  font-weight: 600;
  color: var(--dash-ink);
}
.rot-position__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
}
.rot-position__stat--warn {
  color: var(--dash-warn);
  font-weight: 500;
}
.rot-sites {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.rot-site {
  padding: 2px 7px;
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-sm);
  background: var(--dash-n-50);
  color: var(--dash-ink-2);
  font-size: var(--wg-t-2xs);
}
.rot-employees {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rot-employee {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
}
.rot-employee__check {
  flex: none;
}
.rot-employee__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  flex: none;
  border-radius: 50%;
  color: #fff;
  font-size: 0.59375rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.rot-employee__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--wg-t-xs);
  color: var(--dash-ink);
}
.rot-employee__meta {
  margin-left: auto;
  flex: none;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
  font-variant-numeric: tabular-nums;
}
.rot-excluded {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rot-excluded__row {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.rot-excluded__name {
  font-size: var(--wg-t-xs);
  color: var(--dash-ink);
}
.rot-excluded__reason {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
  line-height: 1.45;
}
</style>
