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
import { computed, nextTick, ref, watch } from 'vue'
import branding from '@branding'
import AppLogo from '@/components/AppLogo.vue'
import { useBackDismiss } from '@/composables/useBackDismiss'
import { reordering } from '@/composables/useReorder'
import { reducedMotion, useSwipe } from '@/composables/useSwipe'
import { openLayerCount } from '@/history'

const open = defineModel<boolean>('open', { required: true })

/*
 * A swipe from the edge pulls the drawer out under the finger, and one back pushes it in, so the
 * gesture shows what it does before the finger lifts (SPEC 11). `pulled` is how much of the
 * drawer is in view, in px, while a finger moves it.
 */
const SETTLE_MS = 240 // --motion
const pulled = ref<number | null>(null)
const settling = ref(false)
// Moved by a finger, the drawer is already where its opening animation would take it.
const swiped = ref(false)
watch(open, (now) => {
  if (!now) swiped.value = false
})

function width(): number {
  return Math.min(300, window.innerWidth * 0.85)
}

/** Follows the finger, with `extent` px of the drawer in view. */
function follow(extent: number): void {
  if (settling.value) return
  swiped.value = true
  open.value = true
  pulled.value = Math.min(Math.max(extent, 0), width())
}

/** The finger has lifted: the drawer slides the rest of the way open, or closed. */
function settle(toOpen: boolean): void {
  if (pulled.value === null || settling.value) return
  const done = () => {
    settling.value = false
    if (toOpen) {
      pulled.value = null
      return
    }
    // Still without an animation of its own, so it is gone at once rather than played out again.
    open.value = false
    void nextTick(() => (pulled.value = null))
  }
  if (reducedMotion()) return done()
  settling.value = true
  pulled.value = toOpen ? width() : 0
  setTimeout(done, SETTLE_MS)
}

const transition = (property: string) =>
  settling.value ? `${property} var(--motion) var(--motion-ease)` : 'none'
const panelStyle = computed(() =>
  pulled.value === null
    ? undefined
    : {
        animation: 'none',
        transform: `translateX(${pulled.value - width()}px)`,
        transition: transition('transform'),
      },
)
const overlayStyle = computed(() =>
  pulled.value === null
    ? undefined
    : { animation: 'none', opacity: pulled.value / width(), transition: transition('opacity') },
)

defineExpose({ follow, settle })

// Back on a touch screen closes it (SPEC 11, Interactions).
useBackDismiss(
  () => open.value,
  () => {
    open.value = false
  },
)

// A swipe back towards the left edge, on the drawer or beside it, closes it; not while something
// opened from the drawer lies over it, or while a finger moves a row of its lists.
useSwipe({
  start: (_x, _y, target) =>
    open.value &&
    openLayerCount() <= 1 &&
    target instanceof Element &&
    !!target.closest('[data-testid="drawer"], [data-testid="drawer-overlay"]'),
  allowed: () => !reordering(),
  direction: () => -1,
  threshold: () => 80,
  move: (distance) => follow(width() - distance),
  end: (commit) => settle(!commit),
})
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay
        class="ui-overlay cal-drawer-overlay"
        :class="swiped && 'is-swiped'"
        :style="overlayStyle"
        data-testid="drawer-overlay"
      />
      <DialogContent
        class="cal-drawer fixed inset-y-0 left-0 z-50 flex w-[min(300px,85vw)] flex-col overflow-y-auto border-r border-line bg-bg pt-[env(safe-area-inset-top)] shadow-float outline-none"
        :class="swiped && 'is-swiped'"
        :style="panelStyle"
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
