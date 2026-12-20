<template>
  <div class="table-section">
    <div class="table-header">
      <div class="table-title-section">
        <h2 class="table-title">Holiday types</h2>
        <p class="table-subtitle">Kinds of holiday, and how each one is covered automatically</p>
      </div>
      <div class="table-actions">
        <q-btn
          color="primary"
          label="Add holiday type"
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
      <template v-else-if="!filteredHolidayTypes.length">
        <div class="dash-empty ht-empty">
          <span class="dash-featured-icon"><q-icon name="o_celebration" size="20px" /></span>
          <p class="dash-empty__title">
            {{ searchQuery ? 'No holiday types match' : 'No holiday types yet' }}
          </p>
          <p class="dash-empty__sub">
            {{
              searchQuery
                ? `Nothing here is called “${searchQuery}”.`
                : 'Add the kinds of holiday your calendar carries — regular, special non-working, special working.'
            }}
          </p>
          <q-btn
            v-if="!searchQuery"
            label="Add holiday type"
            icon="add"
            class="dash-modal__submit ht-empty__btn"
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
        aria-label="Holiday types table"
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
          :rows="filteredHolidayTypes"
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
                <span v-if="props.row.description" class="ht-desc">{{
                  props.row.description
                }}</span>
              </q-td>

              <!-- The code is what a Holiday names to attach itself, so it is
                   set in the same face it is typed in elsewhere. -->
              <q-td key="code" :props="props" class="table-body-cell">
                <code class="ht-code">{{ props.row.code || '—' }}</code>
              </q-td>

              <q-td key="auto" :props="props" class="table-body-cell">
                <span
                  class="status-badge"
                  :class="`ht-auto--${autoApplyFor(props.row).key}`"
                  :title="autoApplyFor(props.row).hint"
                >
                  {{ autoApplyFor(props.row).label }}
                </span>
              </q-td>

              <!-- The chain itself, not a count: which leave is tried first is
                   the fact somebody opens this table to check. -->
              <q-td key="sources" :props="props" class="table-body-cell">
                <button
                  type="button"
                  class="ht-chain-cell"
                  :class="{ 'ht-chain-cell--none': !summaryFor(props.row).enabled }"
                  @click="openPolicies(props.row)"
                  :aria-label="`Leave sources for ${props.row.name}`"
                >
                  <span class="ht-chain-primary">{{
                    chainLabelFor(props.row) || 'No sources'
                  }}</span>
                  <span class="ht-chain-secondary">{{ chainDetailFor(props.row) }}</span>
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
                        <q-item-section>Edit holiday type</q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item"
                        @click="openPolicies(props.row)"
                      >
                        <q-item-section side
                          ><q-icon name="low_priority" size="16px"
                        /></q-item-section>
                        <q-item-section>Leave sources</q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item dropdown-item-danger"
                        @click="openDeleteHolidayType(props.row)"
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
      <q-card class="dash-modal dash-modal--md">
        <q-card-section class="dash-modal__head">
          <div class="dash-modal__head-main">
            <q-avatar size="38px" class="dash-modal__head-icon">
              <q-icon name="celebration" size="22px" />
            </q-avatar>
            <div class="dash-modal__head-titles">
              <div class="dash-modal__title">
                {{ editing ? 'Edit holiday type' : 'Add holiday type' }}
              </div>
              <div class="dash-modal__sub">A kind of holiday, and what it grants</div>
            </div>
          </div>
          <q-btn icon="close" flat round dense aria-label="Close" v-close-popup />
        </q-card-section>

        <q-form @submit.prevent="submit" class="dash-modal__form">
          <q-card-section class="dash-modal__body">
            <div class="dash-modal__group">
              <p class="dash-modal__group-label">Holiday type</p>

              <label class="dash-modal__field">
                <span class="dash-modal__field-label">
                  Name<span class="dash-modal__req">*</span>
                </span>
                <q-input
                  :model-value="form.name"
                  outlined
                  dense
                  hide-bottom-space
                  class="dash-field"
                  placeholder="Special Non-Working Holiday"
                  @update:model-value="onNameInput"
                >
                  <template v-slot:prepend><q-icon name="label" size="18px" /></template>
                </q-input>
              </label>

              <label class="dash-modal__field">
                <span class="dash-modal__field-label">
                  Code<span class="dash-modal__req">*</span>
                </span>
                <q-input
                  :model-value="form.code"
                  outlined
                  dense
                  hide-bottom-space
                  class="dash-field ht-code-field"
                  placeholder="special"
                  @update:model-value="onCodeInput"
                >
                  <template v-slot:prepend><q-icon name="tag" size="18px" /></template>
                </q-input>
                <span class="dash-modal__field-hint">
                  <template v-if="editing">
                    Holidays already attached to this type name it by its code — changing it
                    detaches them.
                  </template>
                  <template v-else>
                    A holiday attaches itself to this type by code, so it has to stay stable. It is
                    unique within the company.
                  </template>
                </span>
                <span class="ht-suggestions">
                  <button
                    v-for="suggestion in codeSuggestions"
                    :key="suggestion.value"
                    type="button"
                    class="ht-suggestion"
                    :class="{ 'is-active': form.code === suggestion.value }"
                    :title="suggestion.hint"
                    @click="useSuggestedCode(suggestion.value)"
                  >
                    {{ suggestion.label }}
                  </button>
                </span>
              </label>

              <label class="dash-modal__field">
                <span class="dash-modal__field-label">Description</span>
                <q-input
                  v-model="form.description"
                  type="textarea"
                  rows="2"
                  outlined
                  dense
                  hide-bottom-space
                  class="dash-field"
                  placeholder="When this kind of holiday applies"
                />
              </label>
            </div>

            <div class="dash-modal__group">
              <p class="dash-modal__group-label">Auto generation</p>
              <p class="ht-mode-intro">
                What a holiday of this kind creates when it is added to the calendar.
              </p>

              <!-- One card per mode, each carrying its own sentence. The three
                   differ in what they do to an employee's balance, and a label
                   alone ("Attendance"? "Leave type"?) does not say that. -->
              <div class="ht-mode" role="radiogroup" aria-label="Auto generation mode">
                <label
                  v-for="mode in autoGenerationModes"
                  :key="mode.value"
                  class="ht-mode__option"
                  :class="{ 'ht-mode__option--on': form.auto_generation_mode === mode.value }"
                >
                  <input
                    v-model="form.auto_generation_mode"
                    type="radio"
                    name="holiday-auto-generation-mode"
                    :value="mode.value"
                    class="ht-mode__radio"
                  />
                  <span class="ht-mode__main">
                    <span class="ht-mode__label">{{ mode.label }}</span>
                    <span class="ht-mode__desc">{{ mode.description }}</span>
                  </span>
                </label>
              </div>

              <!-- Editing cannot fix an empty chain from here — the sources live
                   in their own dialog — so the problem is named rather than the
                   save refused. -->
              <p v-if="editingWithoutSources" class="ht-mode__warning">
                <q-icon name="o_warning" size="15px" />
                <span>
                  This type has no enabled leave source, so holidays of it will grant nothing. Add
                  one from <strong>Leave sources</strong> in the row menu.
                </span>
              </p>
            </div>

            <!-- ── First source, on create only ───────────────────────────────
                 The create endpoint saves the type and its policies in one
                 atomic call, so `leave_type` has to carry its first source here.
                 Editing goes through the leave-sources dialog, which has the
                 whole chain in front of it — adding here would append a
                 duplicate rather than change what is already set. -->
            <div v-if="!editing" class="dash-modal__group">
              <p class="dash-modal__group-label">
                First leave source
                <span v-if="needsFirstSource" class="dash-modal__req">*</span>
              </p>

              <label v-if="needsFirstSource" class="dash-modal__field">
                <span class="dash-modal__field-label">Leave type</span>
                <q-select
                  v-model="policyDraft.leave_type"
                  :options="leaveTypeOptions"
                  option-value="value"
                  option-label="label"
                  emit-value
                  map-options
                  outlined
                  dense
                  options-dense
                  :loading="loadingLeaveTypes"
                  hide-bottom-space
                  class="dash-field"
                  popup-content-class="dash-popup dash-popup--modal"
                >
                  <template v-slot:prepend><q-icon name="event_note" size="18px" /></template>
                  <template v-slot:no-option>
                    <q-item>
                      <q-item-section class="text-grey-7">
                        No leave types in this company yet
                      </q-item-section>
                    </q-item>
                  </template>
                </q-select>
                <span class="dash-modal__field-hint">
                  It becomes the first link in the chain. Add the rest from the row menu.
                </span>
              </label>

              <p v-else class="ht-hint">{{ sourceNotNeededNote }}</p>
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

    <!-- ── Leave sources ────────────────────────────────────────────────────-->
    <HolidayTypePoliciesDialog
      ref="policiesDialogRef"
      v-model="policiesDialog"
      :holiday-type="policiesFor"
      :policies="policies"
      :leave-types="leaveTypes"
      :loading="loadingPolicies"
      :loading-leave-types="loadingLeaveTypes"
      :saving="savingPolicy"
      :busy-policy-id="busyPolicyId"
      @assign="handleAssign"
      @toggle="handleToggle"
      @move="handleMove"
      @remove="handleRemove"
    />

    <!-- ── Confirmations ────────────────────────────────────────────────────
         Two questions this panel asks, both through the shared chrome so they
         read like the confirms on Requests and Schedule rather than like Quasar's
         stock box. The wording is in `holidayConfirm.js`. -->
    <ConfirmDialog
      v-model="showDeleteConfirm"
      :confirm="deleteConfirm"
      :loading="isDeletingType"
      @confirm="commitDeleteHolidayType"
    />
    <ConfirmDialog
      v-model="showRemoveConfirm"
      :confirm="removeConfirm"
      :loading="isRemovingSource"
      @confirm="commitRemoveSource"
    />
  </div>
</template>

<script setup>
/**
 * Holiday types for the active company.
 *
 * The panel owns all three composables rather than letting the dialog hold its
 * own: every write to the chain has to refresh both the dialog's list and the
 * summary the table column prints. The leave types are here for the same
 * reason — the create dialog's first source and the chain dialog's picker both
 * offer them, and they are what resolves a policy's leave-type name.
 *
 * The dated holidays that attach to these types are a separate resource with
 * their own panel — `AdminSettingsPanelHolidays`, in the Holiday group beside
 * this one. Nothing here creates one: a holiday needs a type to exist, and this
 * panel is the one that makes types.
 */
import { computed, inject, onMounted, ref, watch } from 'vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import HolidayTypePoliciesDialog from './HolidayTypePoliciesDialog.vue'
import { useStickyTable, resolveFluidColumns } from 'src/composables/useStickyTable'
import { buildHolidayPolicyRemoveConfirm, buildHolidayTypeDeleteConfirm } from './holidayConfirm.js'
import { useAdminHolidayTypes } from '@/composables/admin/useAdminHolidayTypes'
import { useAdminHolidayPolicies } from '@/composables/admin/useAdminHolidayPolicies'
import { useAdminLeaveTypes } from '@/composables/admin/useAdminLeaveTypes'
import { useCompany } from '@/composables/page/useCompany'
import {
  HOLIDAY_AUTO_GENERATION_MODES,
  HOLIDAY_CODE_SUGGESTIONS,
  autoApplyState,
  emptyHolidayPolicyDraft,
  policyChainLabel,
  slugifyCode,
  summarizeHolidayPolicies,
  usesLeaveSources,
} from '@/composables/utils/holidayTypes'

const props = defineProps({
  searchQuery: { type: String, default: '' },
})

const { companyId } = useCompany()

const {
  holidayTypes,
  loading,
  saving,
  dialog,
  editing,
  form,
  fetchHolidayTypes,
  holidayTypeById,
  openDialog,
  openEditDialog,
  saveHolidayType,
  deleteHolidayType,
} = useAdminHolidayTypes()

const {
  policies,
  loading: loadingPolicies,
  saving: savingPolicy,
  busyPolicyId,
  fetchPolicies,
  assignPolicy,
  setPolicyEnabled,
  movePolicy,
  deletePolicy,
} = useAdminHolidayPolicies()

// Only the list is used from here; this panel never opens the leave-type
// dialogs, which the Leave types section owns.
const { leaveTypes, loading: loadingLeaveTypes, fetchLeaveTypes } = useAdminLeaveTypes()

const codeSuggestions = HOLIDAY_CODE_SUGGESTIONS

// Widths are pixel floors sized to the content (a long chain like
// "Vacation Leave → Unpaid Leave" on one line, the longest code); the grid
// scrolls horizontally rather than clipping, and the first column absorbs
// spare width.
const columns = [
  {
    name: 'name',
    label: 'Holiday type',
    field: 'name',
    align: 'left',
    minWidth: 240,
    width: 240,
  },
  { name: 'code', label: 'Code', field: 'code', align: 'left', minWidth: 140, width: 140 },
  { name: 'auto', label: 'Auto generation', field: 'auto', align: 'left', minWidth: 160, width: 160 },
  {
    name: 'sources',
    label: 'Leave sources',
    field: 'sources',
    align: 'left',
    minWidth: 240,
    width: 240,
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

// ─── Table ──────────────────────────────────────────────────────────────────

const registerSearchOptions = inject('adminSettingsSearchOptions', null)
registerSearchOptions?.('holiday-types', () =>
  holidayTypes.value
    .map((type) => ({
      label: type.name || '',
      sub: [type.code, type.description].filter(Boolean).join(' · '),
      keywords: [type.code, type.description].filter(Boolean).join(' '),
      icon: 'o_category',
    }))
    .filter((item) => item.label),
)

const filteredHolidayTypes = computed(() => {
  const query = (props.searchQuery || '').trim().toLowerCase()
  if (!query) return holidayTypes.value
  return holidayTypes.value.filter(
    (type) =>
      type.name.toLowerCase().includes(query) ||
      type.code.toLowerCase().includes(query) ||
      type.description.toLowerCase().includes(query) ||
      type.policies.some((policy) => (policy.leaveTypeName || '').toLowerCase().includes(query)),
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
} = useStickyTable(() => [loading.value, filteredHolidayTypes.value.length])

function autoApplyFor(type) {
  return autoApplyState(type)
}

function summaryFor(type) {
  return summarizeHolidayPolicies(type.policies)
}

function chainLabelFor(type) {
  return policyChainLabel(type.policies)
}

function chainDetailFor(type) {
  const summary = summaryFor(type)
  // The chain is reported under every mode, but "Grants nothing" beside an
  // Attendance badge reads as a contradiction — it is the chain that grants
  // nothing, not the type.
  if (!usesLeaveSources(type.autoGenerationMode)) {
    return summary.hasAny ? 'Not used by this mode' : 'Not used'
  }
  if (!summary.hasAny) return 'Grants nothing'
  const parts = [`${summary.enabled} enabled`]
  if (summary.disabled) parts.push(`${summary.disabled} off`)
  return parts.join(' · ')
}

// ─── Add / edit dialog ──────────────────────────────────────────────────────

const policyDraft = ref(emptyHolidayPolicyDraft())

watch(dialog, (open) => {
  if (open) policyDraft.value = emptyHolidayPolicyDraft()
})

// The three modes and their sentences, from the derivation module — the table
// badge and this chooser read the same descriptors, so they cannot disagree.
const autoGenerationModes = HOLIDAY_AUTO_GENERATION_MODES

/** `leave_type` is the only mode whose create body carries a leave source. */
const needsFirstSource = computed(
  () => !editing.value && usesLeaveSources(form.value.auto_generation_mode),
)

/**
 * A type being edited into `leave_type` while its chain is empty.
 *
 * Named rather than refused: the chain is edited in another dialog, and a form
 * that could not be saved until the reader left it would be the worse trade.
 */
const editingWithoutSources = computed(() => {
  if (!editing.value || !usesLeaveSources(form.value.auto_generation_mode)) return false
  const type = form.value.id == null ? null : holidayTypeById(form.value.id)
  return summarizeHolidayPolicies(type?.policies).enabled === 0
})

/** What the source section says when the chosen mode does not use it. */
const sourceNotNeededNote = computed(() =>
  form.value.auto_generation_mode === 'attendance'
    ? 'No leave source is needed — the day is marked as paid attendance for monthly employees instead.'
    : 'No leave source is needed — holidays of this type generate nothing.',
)

const leaveTypeOptions = computed(() =>
  leaveTypes.value.map((type) => ({ value: type.id, label: type.name })),
)

/**
 * The code follows the name until an admin types one themselves.
 *
 * It is a stable identifier a Holiday points at, so it must not keep tracking
 * the name after that — renaming "Special" to "Special non-working" would
 * otherwise re-code the type and orphan every holiday attached to it.
 */
function onNameInput(value) {
  form.value.name = value
  if (!form.value.code_touched) form.value.code = slugifyCode(value)
}

function onCodeInput(value) {
  form.value.code = value
  form.value.code_touched = true
}

function useSuggestedCode(code) {
  form.value.code = code
  form.value.code_touched = true
}

async function submit() {
  // The draft is passed whenever the mode reads the chain, incomplete or not:
  // `saveHolidayType` validates it and says what is missing. Dropping it here
  // for a missing leave type is what used to report "Holiday type created"
  // about a type with no source attached, and the other two modes must not
  // carry a source at all.
  const draft = needsFirstSource.value ? policyDraft.value : null
  await saveHolidayType(draft)
}

// ─── Leave sources dialog ───────────────────────────────────────────────────

const policiesDialog = ref(false)
const policiesFor = ref(null)
const policiesDialogRef = ref(null)

async function openPolicies(type) {
  policiesFor.value = type
  policiesDialog.value = true
  await Promise.all([fetchPolicies(type.id), ensureLeaveTypes()])
}

/** Re-read the list so the table's chain column matches the dialog's. */
async function refreshAfterChainWrite(typeId) {
  await fetchHolidayTypes()
  policiesFor.value = holidayTypeById(typeId) || policiesFor.value
}

async function handleAssign(draft) {
  const typeId = policiesFor.value?.id
  const saved = await assignPolicy(typeId, draft)
  if (!saved) return
  policiesDialogRef.value?.resetDraft()
  await refreshAfterChainWrite(typeId)
}

async function handleToggle({ policy, isEnabled }) {
  const typeId = policiesFor.value?.id
  await setPolicyEnabled(typeId, policy, isEnabled)
  await refreshAfterChainWrite(typeId)
}

async function handleMove({ policy, direction }) {
  const typeId = policiesFor.value?.id
  await movePolicy(typeId, policy, direction)
  await refreshAfterChainWrite(typeId)
}

// ─── Confirmations ───────────────────────────────────────────────────────────
//
// Two questions this panel asks, each in three parts: a `pending` ref holding the
// row the question was asked about, a computed confirm object that describes it,
// and a `commit*` that does the write. The snapshot is the point — the table and
// the chain dialog under the confirm are live, so a confirm that re-read its
// subject could describe one row while deleting another.

const showDeleteConfirm = ref(false)
const pendingDeleteType = ref(null)
const isDeletingType = ref(false)

const deleteConfirm = computed(() =>
  pendingDeleteType.value ? buildHolidayTypeDeleteConfirm(pendingDeleteType.value) : null,
)

const showRemoveConfirm = ref(false)
const pendingRemovePolicy = ref(null)
const isRemovingSource = ref(false)

const removeConfirm = computed(() =>
  pendingRemovePolicy.value ? buildHolidayPolicyRemoveConfirm(pendingRemovePolicy.value) : null,
)

// Cancel is the only exit the shared confirm offers and it clears nothing by
// itself, so a frozen write describing a row nobody agreed to would outlive the
// dialog that asked about it. Cleared on the close rather than on the write.
watch(showDeleteConfirm, (open) => {
  if (open || isDeletingType.value) return
  pendingDeleteType.value = null
})

watch(showRemoveConfirm, (open) => {
  if (open || isRemovingSource.value) return
  pendingRemovePolicy.value = null
})

/** Opens the question. The write lives in `commitDeleteHolidayType`, below. */
function openDeleteHolidayType(type) {
  pendingDeleteType.value = type
  showDeleteConfirm.value = true
}

async function commitDeleteHolidayType() {
  const pending = pendingDeleteType.value
  if (!pending || isDeletingType.value) return

  isDeletingType.value = true
  try {
    await deleteHolidayType(pending)
  } finally {
    // Cleared either way: the composable's toast says whether it landed, and a
    // row still on screen after a confirmed delete is a backend problem, not
    // something this dialog should stay open to explain.
    isDeletingType.value = false
    showDeleteConfirm.value = false
    pendingDeleteType.value = null
  }
}

function handleRemove(policy) {
  pendingRemovePolicy.value = policy
  showRemoveConfirm.value = true
}

async function commitRemoveSource() {
  const policy = pendingRemovePolicy.value
  const typeId = policiesFor.value?.id
  if (!policy || isRemovingSource.value) return

  isRemovingSource.value = true
  try {
    await deletePolicy(typeId, policy)
    await refreshAfterChainWrite(typeId)
  } finally {
    isRemovingSource.value = false
    showRemoveConfirm.value = false
    pendingRemovePolicy.value = null
  }
}

// ─── Lookups ────────────────────────────────────────────────────────────────

/** Leave types are only needed by the two source pickers, so they load on demand. */
async function ensureLeaveTypes() {
  if (leaveTypes.value.length) return leaveTypes.value
  return fetchLeaveTypes()
}

// Picking leave-type generation is what reveals the first-source picker, so
// that is the moment to load its options. Editing never shows the picker.
watch(
  () => form.value.auto_generation_mode,
  (mode) => {
    if (!editing.value && usesLeaveSources(mode)) ensureLeaveTypes()
  },
)

// Ids from the previous workspace mean nothing in the next one.
watch(companyId, () => {
  policiesDialog.value = false
  policiesFor.value = null
  fetchHolidayTypes()
})

onMounted(fetchHolidayTypes)
</script>

<style scoped lang="scss">
@import './AdminSettingsPanelShared.scss';

/* A description wraps to the column's full width so every word stays readable.
   `white-space: normal` overrides QTable's default `q-table--no-wrap`. */
.ht-desc {
  white-space: normal;
  margin-top: 2px;
  font-size: var(--wg-t-2xs);
  line-height: 1.35;
  color: var(--dash-ink-4);
}

.ht-code {
  display: inline-block;
  padding: 2px 7px;
  border-radius: var(--dash-r-sm);
  background: var(--dash-n-50);
  border: 1px solid var(--dash-line);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-2);
  white-space: nowrap;
  vertical-align: middle;
}

/* Four states now, and only the warn one is a warning: a type set to
   leave-type generation with nothing behind it looks configured and does
   nothing. Attendance is a real, working mode that moves no leave credits, so
   it takes the info tone rather than the good one. */
.ht-auto--on {
  background: var(--dash-good-bg);
  border-color: var(--dash-good-line);
  color: var(--dash-good);
}

.ht-auto--attendance {
  background: var(--dash-info-bg);
  border-color: var(--dash-info-line);
  color: var(--dash-info);
}

.ht-auto--no-source {
  background: var(--dash-warn-bg);
  border-color: var(--dash-warn-line);
  color: var(--dash-warn);
}

.ht-auto--off {
  background: var(--dash-neutral-bg);
  border-color: var(--dash-neutral-line);
  color: var(--dash-neutral);
}

.ht-chain-cell {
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

.ht-chain-cell:hover .ht-chain-primary {
  text-decoration: underline;
}

.ht-chain-cell:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--dash-accent-ring);
}

.ht-chain-primary {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  color: var(--dash-ink);
  white-space: nowrap;
}

.ht-chain-secondary {
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-4);
}

.ht-chain-cell--none .ht-chain-primary {
  font-weight: 400;
  color: var(--dash-ink-3);
}

.ht-code-field :deep(.q-field__native) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

/* ── Auto generation mode ─────────────────────────────────────────────────── */
.ht-mode-intro {
  margin: 0 0 8px;
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-4);
}

/* One card per mode rather than a select, because each mode has a sentence to
   carry and a select would hide two of them behind a popup. The sentence is the
   point: the modes differ in what they do to a leave balance. */
.ht-mode {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ht-mode__option {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 11px;
  background: var(--dash-surface);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-md);
  cursor: pointer;
  transition:
    background var(--dash-fast) var(--dash-ease),
    border-color var(--dash-fast) var(--dash-ease);
}

.ht-mode__option:hover {
  background: var(--dash-n-25);
}

.ht-mode__option--on {
  border-color: var(--dash-accent);
  background: var(--dash-accent-bg);
}

.ht-mode__option:focus-within {
  box-shadow: 0 0 0 3px var(--dash-accent-ring);
}

.ht-mode__radio {
  flex: none;
  width: 15px;
  height: 15px;
  margin: 2px 0 0;
  accent-color: var(--dash-accent);
  cursor: pointer;
}

.ht-mode__main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.ht-mode__label {
  font-size: var(--wg-t-sm);
  font-weight: 500;
  line-height: 1.35;
  color: var(--dash-ink);
}

.ht-mode__desc {
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-3);
}

.ht-mode__option--on .ht-mode__desc {
  color: var(--dash-ink-2);
}

.ht-mode__warning {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin: 8px 0 0;
  padding: 9px 11px;
  background: var(--dash-warn-bg);
  border: 1px solid var(--dash-warn-line);
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-warn);
}

.ht-mode__warning .q-icon {
  flex: none;
  margin-top: 1px;
}

.ht-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.ht-suggestion {
  padding: 2px 8px;
  background: var(--dash-n-50);
  border: 1px solid var(--dash-line);
  border-radius: var(--dash-r-pill);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--wg-t-2xs);
  color: var(--dash-ink-3);
  cursor: pointer;
}

.ht-suggestion:hover {
  border-color: var(--dash-line-strong);
  color: var(--dash-ink);
}

.ht-suggestion.is-active {
  background: var(--dash-brand);
  border-color: var(--dash-brand);
  color: #ffffff;
}

.ht-hint {
  margin: 0;
  font-size: var(--wg-t-2xs);
  line-height: 1.45;
  color: var(--dash-ink-4);
}

.ht-empty {
  padding: 40px 20px;
}

.ht-empty__btn {
  margin-top: 14px;
  height: 34px;
  padding: 0 16px;
  border-radius: var(--dash-r-md);
  font-size: var(--wg-t-sm);
  font-weight: 500;
  text-transform: none;
}

@media (max-width: 1024px) {
  /* The cell's own width is the ceiling here; a fixed 220px cap left the chain
     button wider than its column below the desktop widths. */
  .ht-chain-cell {
    max-width: 100%;
  }
}
</style>
