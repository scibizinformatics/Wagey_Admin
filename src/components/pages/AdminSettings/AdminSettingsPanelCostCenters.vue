<template>
  <div class="table-section">
    <div class="table-header">
      <div class="table-title-section">
        <h2 class="table-title">Cost Centers</h2>
        <p class="table-subtitle">Manage payroll cost centers and bank accounts</p>
      </div>
      <div class="table-actions">
        <q-btn
          color="primary"
          label="Add cost center"
          icon="add"
          class="add-btn"
          @click="openCostCenterDialog"
        />
      </div>
    </div>

    <div class="modern-table-container">
      <!-- Built from the live `costCenterColumns`, so the placeholder shares the
           real table's columns, labels and alignment. -->
      <template v-if="loadingCostCenters">
        <TableSkeleton :columns="costCenterColumns" :min-width="tableMinWidth" />
      </template>
      <template v-else-if="!filteredCostCenters.length">
        <div class="dash-empty">
          <span class="dash-featured-icon"
            ><q-icon name="o_account_balance_wallet" size="20px"
          /></span>
          <p class="dash-empty__title">
            {{ searchQuery ? 'No cost centers match' : 'No cost centers yet' }}
          </p>
          <p class="dash-empty__sub">
            {{
              searchQuery
                ? `Nothing here is called “${searchQuery}”.`
                : 'Cost centres carry what each part of the business costs.'
            }}
          </p>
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
        aria-label="Cost centers table"
        @pointerenter="measurePannable"
        @pointerdown.capture="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @scroll.passive.capture="onScroll"
      >
        <StickyTableHead
          v-if="!loadingCostCenters"
          :columns="costCenterColumns"
          :scroll-left="headerScrollLeft"
          :min-width="tableMinWidth"
          :sort-by="sortBy"
          :descending="descending"
          @update:sort="onSort"
        />
        <q-table
          :rows="filteredCostCenters"
          :columns="costCenterColumns"
          row-key="id"
          flat
          no-data-label="No cost centers found"
          wrap-cells
          hide-header
          class="dash-qtable settings-table"
          hide-pagination
          :rows-per-page-options="[0]"
          :pagination="tablePagination"
          @update:pagination="onPaginationUpdate"
        >
          <template v-slot:body="props">
            <q-tr class="table-body-row">
              <q-td key="name" :props="props" class="table-body-cell"
                ><span class="item-name">{{ props.row.name }}</span></q-td
              >
              <q-td key="bank_accounts" :props="props" class="table-body-cell">
                <div v-if="props.row.bank_accounts && props.row.bank_accounts.length">
                  <q-chip
                    v-for="(bank, idx) in props.row.bank_accounts.slice(0, 2)"
                    :key="idx"
                    dense
                    size="sm"
                    color="blue-1"
                    text-color="blue-8"
                    :label="bank.bank_name || bank.bank_account_name"
                    class="permission-chip"
                  />
                  <q-chip
                    v-if="props.row.bank_accounts.length > 2"
                    dense
                    size="sm"
                    color="grey-3"
                    text-color="grey-8"
                    :label="`+${props.row.bank_accounts.length - 2}`"
                    class="permission-chip"
                  />
                </div>
                <span v-else class="text-grey-5">No bank accounts</span>
              </q-td>
              <q-td key="is_active" :props="props" class="table-body-cell">
                <div
                  :class="[
                    'status-badge',
                    props.row.is_active ? 'status-active' : 'status-inactive',
                  ]"
                >
                  {{ props.row.is_active ? 'Active' : 'Inactive' }}
                </div>
              </q-td>
              <q-td key="actions" :props="props" class="table-body-cell actions-cell">
                <q-btn flat round dense icon="more_horiz" class="action-menu-btn">
                  <q-menu anchor="bottom right" self="top right" class="action-dropdown">
                    <q-list dense style="min-width: 150px">
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item"
                        @click="editCostCenter(props.row)"
                      >
                        <q-item-section side><q-icon name="edit" size="16px" /></q-item-section>
                        <q-item-section>Edit cost center</q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        class="dropdown-item dropdown-item-danger"
                        @click="deleteCostCenter(props.row)"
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

    <q-dialog v-model="costCenterDialog" persistent>
      <q-card class="dash-modal dash-modal--md">
        <q-card-section class="dash-modal__head">
          <div class="dash-modal__head-main">
            <q-avatar size="38px" class="dash-modal__head-icon"
              ><q-icon name="account_balance" size="22px"
            /></q-avatar>
            <div class="dash-modal__head-titles">
              <div class="dash-modal__title">
                {{ editingCostCenter ? 'Edit cost center' : 'Add Cost Center' }}
              </div>
              <div class="dash-modal__sub">Manage payroll cost centers and bank accounts</div>
            </div>
          </div>
          <q-btn icon="close" flat round dense aria-label="Close" v-close-popup />
        </q-card-section>
        <q-card-section class="dash-modal__body">
          <div class="form-section-label">Basic Information</div>
          <div class="row q-col-gutter-md q-mb-md">
            <div class="col-12">
              <label class="dash-modal__field">
                <span class="dash-modal__field-label"
                  >Cost Center Name<span class="dash-modal__req">*</span></span
                >
                <q-input
                  v-model="costCenterForm.name"
                  outlined
                  dense
                  hide-bottom-space
                  class="dash-field"
                >
                  <template v-slot:prepend><q-icon name="label" size="18px" /></template>
                </q-input>
              </label>
            </div>
            <div class="col-12">
              <q-toggle
                v-model="costCenterForm.is_active"
                label="Active"
                color="primary"
                class="brand-toggle"
              />
            </div>
          </div>
          <div class="form-section-label">Bank Accounts</div>
          <div
            v-for="(bank, idx) in costCenterForm.bank_accounts"
            :key="idx"
            class="q-mb-md"
            style="border: 1px solid var(--dash-line); border-radius: 10px; padding: 14px 14px 8px"
          >
            <div class="row q-col-gutter-sm items-center q-mb-xs">
              <div class="col text-caption text-weight-medium text-grey-7">
                Bank Account {{ idx + 1 }}
              </div>
              <div class="col-auto">
                <q-btn
                  flat
                  round
                  dense
                  icon="remove_circle_outline"
                  color="negative"
                  size="sm"
                  @click="removeBankAccount(idx)"
                  :disable="costCenterForm.bank_accounts.length === 1"
                />
              </div>
            </div>
            <div class="row q-col-gutter-sm">
              <div class="col-12 col-sm-6">
                <label class="dash-modal__field">
                  <span class="dash-modal__field-label">Bank Name</span>
                  <q-input
                    v-model="bank.bank_name"
                    outlined
                    dense
                    hide-bottom-space
                    class="dash-field"
                  />
                </label>
              </div>
              <div class="col-12 col-sm-6">
                <label class="dash-modal__field">
                  <span class="dash-modal__field-label">Account Name</span>
                  <q-input
                    v-model="bank.bank_account_name"
                    outlined
                    dense
                    hide-bottom-space
                    class="dash-field"
                  />
                </label>
              </div>
              <div class="col-12 col-sm-6">
                <label class="dash-modal__field">
                  <span class="dash-modal__field-label">Account Number</span>
                  <q-input
                    v-model="bank.bank_account_number"
                    outlined
                    dense
                    hide-bottom-space
                    class="dash-field"
                  />
                </label>
              </div>
              <div class="col-12 col-sm-6 flex items-center">
                <q-toggle
                  v-model="bank.is_active"
                  label="Active"
                  color="primary"
                  dense
                  class="brand-toggle"
                />
              </div>
            </div>
          </div>
          <q-btn
            flat
            color="primary"
            icon="add"
            label="Add Bank Account"
            class="q-mb-sm"
            @click="addBankAccount"
          />
        </q-card-section>
        <q-card-actions class="dash-modal__foot">
          <q-btn flat no-caps label="Cancel" class="dash-modal__cancel" v-close-popup />
          <q-btn
            :label="editingCostCenter ? 'Update' : 'Save'"
            no-caps
            class="dash-modal__submit"
            :loading="savingCostCenter"
            @click="saveCostCenter"
          />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script setup>
import { ref, computed, inject, onMounted } from 'vue'
import TableSkeleton from '@/components/common/TableSkeleton.vue'
import StickyTableHead from '@/components/common/StickyTableHead.vue'
import { useStickyTable, resolveFluidColumns } from 'src/composables/useStickyTable'
import { useAdminCostCenters } from '@/composables/admin/useAdminCostCenters'

const props = defineProps({
  searchQuery: { type: String, default: '' },
})

const {
  costCenters,
  loading: loadingCostCenters,
  saving: savingCostCenter,
  dialog: costCenterDialog,
  editing: editingCostCenter,
  form: costCenterForm,
  fetchCostCenters,
  openDialog: openCostCenterDialog,
  openEditDialog: editCostCenter,
  addBankAccount,
  removeBankAccount,
  saveCostCenter,
  deleteCostCenter,
} = useAdminCostCenters()

// Widths are pixel floors sized to the content; the grid scrolls horizontally
// rather than clipping, and the first column absorbs spare width.
const costCenterColumns = ref([
  {
    name: 'name',
    label: 'Name',
    field: 'name',
    align: 'left',
    minWidth: 200,
    width: 200,
    sortable: true,
  },
  {
    name: 'bank_accounts',
    label: 'Bank Accounts',
    field: 'bank_accounts',
    align: 'left',
    minWidth: 240,
    width: 240,
  },
  {
    name: 'is_active',
    label: 'Status',
    field: 'is_active',
    align: 'center',
    minWidth: 112,
    width: 112,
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
])

const tableMinWidth = resolveFluidColumns(costCenterColumns.value)

const filteredCostCenters = computed(() => {
  if (!props.searchQuery) return costCenters.value
  const q = props.searchQuery.toLowerCase()
  return costCenters.value.filter((c) => (c.name || '').toLowerCase().includes(q))
})

const registerSearchOptions = inject('adminSettingsSearchOptions', null)
registerSearchOptions?.('cost-centers', () =>
  costCenters.value
    .map((c) => ({ label: c.name || '', sub: 'Cost center', icon: 'o_savings' }))
    .filter((item) => item.label),
)

const sortBy = ref('')
const descending = ref(false)

const tablePagination = computed(() => ({
  sortBy: sortBy.value || null,
  descending: descending.value,
  page: 1,
  rowsPerPage: 0,
}))

function onSort({ sortBy: nextSortBy, descending: nextDescending }) {
  sortBy.value = nextSortBy || ''
  descending.value = Boolean(nextDescending)
}

function onPaginationUpdate(value) {
  onSort({ sortBy: value?.sortBy || '', descending: value?.descending })
}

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
} = useStickyTable(() => [loadingCostCenters.value, filteredCostCenters.value.length])

onMounted(fetchCostCenters)
</script>

<style scoped lang="scss">
@import './AdminSettingsPanelShared.scss';
</style>
