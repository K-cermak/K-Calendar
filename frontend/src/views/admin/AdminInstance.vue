<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { api, call } from '@/api/client'
import UiNotice from '@/components/ui/UiNotice.vue'

const status = useQuery({
  queryKey: ['admin', 'status'],
  queryFn: () => call(() => api.GET('/api/v1/admin/status')),
})
</script>

<template>
  <UiNotice v-if="status.error.value" tone="error">{{ $t('errors.unknown') }}</UiNotice>

  <section v-if="status.data.value" class="flex flex-col gap-3" data-testid="instance-status">
    <h2 class="ui-section-title">{{ $t('admin.status.title') }}</h2>
    <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
      <dt class="text-muted">{{ $t('admin.status.version') }}</dt>
      <dd class="ui-numeric font-mono">{{ status.data.value.version }}</dd>
      <dt class="text-muted">{{ $t('admin.status.users') }}</dt>
      <dd class="ui-numeric font-mono">{{ status.data.value.user_count }}</dd>
      <dt class="text-muted">{{ $t('admin.status.email') }}</dt>
      <dd>
        {{ $t(status.data.value.smtp_configured ? 'admin.status.yes' : 'admin.status.no') }}
      </dd>
      <dt class="text-muted">{{ $t('admin.status.push') }}</dt>
      <dd>
        {{ $t(status.data.value.push_configured ? 'admin.status.yes' : 'admin.status.no') }}
      </dd>
      <dt class="text-muted">{{ $t('admin.status.oidc') }}</dt>
      <dd>
        {{ $t(status.data.value.oidc_configured ? 'admin.status.yes' : 'admin.status.no') }}
      </dd>
      <dt class="text-muted">{{ $t('admin.status.passwordLogin') }}</dt>
      <dd>
        {{ $t(status.data.value.password_login_enabled ? 'admin.status.on' : 'admin.status.off') }}
      </dd>
    </dl>
  </section>
</template>
