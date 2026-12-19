<template>
  <q-page :class="['page-shell', { 'full-height': fullHeight }]">
    <div
      :class="[
        'page-shell-container',
        { 'full-height': fullHeight, 'flex-column': flexColumn, fluid },
      ]"
    >
      <slot />
    </div>
  </q-page>
</template>

<script setup>
defineProps({
  fullHeight: { type: Boolean, default: false },
  flexColumn: { type: Boolean, default: false },
  // Kept for backwards compatibility with existing page templates; the
  // container is now full-width for every page, so the prop is a no-op.
  fluid: { type: Boolean, default: false },
})
</script>

<style scoped>
/* Transparent on purpose: the layout paints the canvas and its radial glow, and
   an opaque page would cover the glow behind the cards. */
.page-shell {
  background: transparent;
  min-height: 100vh;
  padding: 0;
}
.page-shell.full-height {
  height: 100vh;
  overflow: hidden;
}
/* No max-width cap and no outer padding: the container only carries layout when
   a page asks for it (full-height / flex-column). Horizontal breathing room
   comes from the page's own content and the shell card gutters. */
.page-shell-container {
  margin: 0;
}
.page-shell-container.full-height {
  height: 100vh;
}
.page-shell-container.flex-column {
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-sizing: border-box;
}
</style>
