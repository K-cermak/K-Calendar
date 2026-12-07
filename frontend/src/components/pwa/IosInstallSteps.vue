<script setup lang="ts">
import { Share, SquarePlus } from '@lucide/vue'

/** How to add the app to the Home Screen in iOS Safari, worded for every iOS version (SPEC 12). */
</script>

<template>
  <ol class="flex flex-col gap-2 text-label">
    <li class="flex items-start gap-2">
      <Share :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />
      {{ $t('settings.device.iosShare') }}
    </li>
    <li class="flex items-start gap-2">
      <SquarePlus :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />
      {{ $t('settings.device.iosAdd') }}
    </li>
  </ol>
</template>
