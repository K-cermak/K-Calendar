<script setup lang="ts">
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogDescription,
  DialogTitle,
} from 'reka-ui'
import { X } from '@lucide/vue'
import branding from '@branding'
import AppLogo from '@/components/AppLogo.vue'
import { useBackDismiss } from '@/composables/useBackDismiss'
import { useSwipe } from '@/composables/useSwipe'
import { openLayerCount } from '@/history'

const open = defineModel<boolean>('open', { required: true })
// Back on a touch screen closes it (SPEC 11, Interactions).
useBackDismiss(
  () => open.value,
  () => {
    open.value = false
  },
)

// A swipe back towards the left edge, on the drawer or beside it, closes it; not while something
// opened from the drawer lies over it.
useSwipe({
  start: (_x, _y, target) =>
    open.value &&
    openLayerCount() <= 1 &&
    target instanceof Element &&
    !!target.closest('[data-testid="drawer"], [data-testid="drawer-overlay"]'),
  direction: () => -1,
  threshold: () => 80,
  end: (commit) => {
    if (commit) open.value = false
  },
})
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="ui-overlay" data-testid="drawer-overlay" />
      <DialogContent
        class="cal-drawer fixed inset-y-0 left-0 z-50 flex w-[min(300px,85vw)] flex-col overflow-y-auto border-r border-line bg-bg pt-[env(safe-area-inset-top)] shadow-float outline-none"
        data-testid="drawer"
      >
        <div class="flex h-14 shrink-0 items-center justify-between border-b border-line ps-4 pe-2">
          <DialogTitle
            class="flex items-center gap-3 text-[calc(var(--type)*1.0625)] font-semibold tracking-[-0.02em]"
          >
            <AppLogo />
            {{ branding.name }}
          </DialogTitle>
          <DialogDescription class="sr-only">{{ $t('shell.drawerDescription') }}</DialogDescription>
          <button
            type="button"
            class="ui-icon-button"
            :aria-label="$t('common.close')"
            @click="open = false"
          >
            <X />
          </button>
        </div>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
