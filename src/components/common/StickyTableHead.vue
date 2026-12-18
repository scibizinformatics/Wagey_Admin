<template>
  <div class="dash-sticky-table__head" :class="{ 'dash-sticky-table__head--compact': compact }">
    <table
      class="dash-sticky-table__head-grid"
      :style="{
        '--dash-head-scroll': `${scrollLeft}px`,
        '--dash-grid-min': `${minWidth}px`,
      }"
    >
      <thead>
        <tr>
          <slot name="leading" />
          <th
            v-for="col in columns"
            :key="col.name"
            class="dash-sticky-table__th"
            :class="[
              col.headerClasses,
              col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : null,
              {
                'dash-sticky-table__th--sortable': col.sortable,
                'dash-sticky-table__th--sorted': sortBy === col.name,
              },
            ]"
            :style="col.headerStyle || col.style"
            :tabindex="col.sortable ? 0 : undefined"
            :aria-sort="ariaSort(col)"
            @click="onHeaderClick(col)"
            @keydown.enter.prevent="onHeaderClick(col)"
            @keydown.space.prevent="onHeaderClick(col)"
          >
            <span>{{ col.label }}</span>
            <q-tooltip v-if="col.hint" anchor="bottom middle" self="top middle">
              {{ col.hint }}
            </q-tooltip>
            <q-icon
              v-if="col.sortable && sortBy === col.name"
              :name="descending ? 'arrow_downward' : 'arrow_upward'"
              size="13px"
              class="dash-sticky-table__sort-icon"
            />
          </th>
        </tr>
      </thead>
    </table>
  </div>
</template>

<script setup>
/**
 * Detached, sticky column strip for QTables.
 *
 * Rendered as a sibling above <q-table hide-header> instead of inside the table
 * so `position: sticky` pins only the headings to the viewport (the QTable body
 * lives inside its own scrollport and never sticks). The owning table binds
 * `scroll-left` from `useStickyTable()` so this strip mirrors horizontal panning.
 */
const props = defineProps({
  columns: { type: Array, required: true },
  scrollLeft: { type: Number, default: 0 },
  minWidth: { type: [Number, String], default: 0 },
  sortBy: { type: String, default: '' },
  descending: { type: Boolean, default: false },
  compact: { type: Boolean, default: false },
})

const emit = defineEmits(['update:sort'])

function ariaSort(col) {
  if (!col.sortable) return undefined
  if (props.sortBy !== col.name) return 'none'
  return props.descending ? 'descending' : 'ascending'
}

function onHeaderClick(col) {
  if (!col.sortable) return
  const sameColumn = props.sortBy === col.name
  emit('update:sort', {
    sortBy: col.name,
    descending: sameColumn ? !props.descending : false,
  })
}
</script>
