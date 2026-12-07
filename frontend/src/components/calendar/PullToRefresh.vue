<script setup lang="ts">
import { computed } from 'vue'
import { PULL_THRESHOLD, type PullPhase } from '@/composables/usePullToRefresh'

/** The spinner of pulling a list down to load it again; it slides out from the list's top. */
const props = defineProps<{ distance: number; phase: PullPhase }>()
const armed = computed(() => props.distance >= PULL_THRESHOLD)
// The box starts hidden above the list, its height plus its shadow above where it shows.
const HIDDEN = -48
</script>

<template>
  <div
    v-if="phase !== 'idle'"
    class="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center"
    aria-hidden="true"
    data-testid="pull-to-refresh"
    :data-phase="phase"
  >
    <div
      class="grid size-10 place-items-center border border-line bg-bg shadow-float"
      :class="[
        armed || phase === 'refreshing' ? 'text-ink' : 'text-muted',
        phase !== 'pulling' &&
          'transition-[translate,opacity] duration-(--motion) ease-out motion-reduce:transition-opacity',
      ]"
      :style="{
        translate: `0 ${HIDDEN + distance}px`,
        opacity: phase === 'refreshing' ? 1 : Math.min(1, distance / 40),
      }"
    >
      <!-- While pulled, the arc turns with the finger instead of spinning on its own. -->
      <span
        class="ui-spinner"
        :style="
          phase === 'pulling' ? { animation: 'none', rotate: `${distance * 4}deg` } : undefined
        "
      />
    </div>
  </div>
</template>
