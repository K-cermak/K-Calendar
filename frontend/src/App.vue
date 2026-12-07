<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterView } from 'vue-router'
import { setLucideProps } from '@lucide/vue'
import { api, call } from '@/api/client'
import { queryClient } from '@/api/queryClient'
import { meQuery, useMe } from '@/api/session'
import { applyLocale, deviceLocale } from '@/i18n'
import { registerServiceWorker, rememberUser, trackVisualViewport } from '@/pwa'
import { useToastStore } from '@/stores/toast'
import { applyTheme, rememberTheme } from '@/theme'
import { startTextSize } from '@/textSize'
import OfflineBanner from '@/components/OfflineBanner.vue'
import AppToast from '@/components/AppToast.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ScopeDialog from '@/components/ScopeDialog.vue'

setLucideProps({ strokeWidth: 1.6, size: 18 })

const me = useMe()
const toast = useToastStore()
const { t } = useI18n()

onMounted(() => {
  trackVisualViewport()
  startTextSize()
  registerServiceWorker((reload) =>
    toast.pin(t('pwa.updateReady'), { label: t('pwa.reload'), run: reload }),
  )
})

watch(
  () => me.value?.id,
  (id) => {
    if (id !== undefined) void rememberUser(id)
  },
)

// The theme follows the profile and is remembered for the next start (SPEC 11).
watch(
  () => me.value?.theme ?? 'system',
  (theme) => {
    applyTheme(theme)
    rememberTheme(theme)
  },
  { immediate: true },
)

watch(() => me.value?.locale, applyLocale, { immediate: true })

// The server writes e-mails and push notifications in the language "system" picks here, which it
// cannot see itself (SPEC 11). Saved quietly: nothing on screen depends on it.
watch(
  () => me.value && me.value.locale === 'system' && me.value.device_locale !== deviceLocale(),
  async (stale) => {
    if (!stale) return
    const updated = await call(() =>
      api.PATCH('/api/v1/me', { body: { device_locale: deviceLocale() } }),
    ).catch(() => undefined)
    if (updated) queryClient.setQueryData(meQuery.queryKey, updated)
  },
  { immediate: true },
)
</script>

<template>
  <!-- Sticky with an opaque background, although the page never scrolls: iOS 26 Safari fills the
       area under the status bar with a solid colour only next to a fixed or sticky element at the
       top edge, and otherwise lays a soft blur over the top of the page that smears its first
       line of text. -->
  <div class="sticky top-0 flex h-dvh flex-col bg-bg">
    <OfflineBanner />
    <div class="min-h-0 flex-1 overflow-y-auto">
      <RouterView />
    </div>
  </div>
  <ConfirmDialog />
  <ScopeDialog />
  <AppToast />
</template>
