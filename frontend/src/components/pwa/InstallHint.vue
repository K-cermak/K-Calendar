<script setup lang="ts">
import { ref } from 'vue'
import { dismissInstallHint, wantsInstallHint } from '@/pwa'
import UiNotice from '@/components/ui/UiNotice.vue'
import IosInstallSteps from './IosInstallSteps.vue'

/**
 * Asks iOS Safari users to add the app to the Home Screen, where notifications work and the app
 * keeps its own sign-in (SPEC 12). On the sign-in page it comes before the form, so they sign in
 * only once; inside the app it is for those who skipped it. Dismissed in either place, it stays away.
 */
defineProps<{ signIn?: boolean }>()

const shown = ref(wantsInstallHint())

function dismiss(): void {
  dismissInstallHint()
  shown.value = false
}
</script>

<template>
  <UiNotice v-if="shown" tone="info" data-testid="install-hint">
    <div class="flex flex-col gap-2">
      <p v-if="signIn">{{ $t('pwa.installFirst') }}</p>
      <template v-else>
        <p>{{ $t('settings.device.iosIntro') }}</p>
        <IosInstallSteps />
      </template>
      <button
        type="button"
        class="ui-hit cursor-pointer self-start font-medium text-accent"
        @click="dismiss"
      >
        {{ $t('pwa.dismiss') }}
      </button>
    </div>
  </UiNotice>
</template>
