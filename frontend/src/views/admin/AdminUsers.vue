<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { Check, Copy, EllipsisVertical, X } from '@lucide/vue'
import { api, call, type AdminUser, type CreatedLink, type PendingInvite } from '@/api/client'
import { useMe } from '@/api/session'
import { useSubmit } from '@/composables/useSubmit'
import { relativeTime } from '@/format'
import { useConfirmStore } from '@/stores/confirm'
import { useToastStore } from '@/stores/toast'
import { iconButton, menuItem } from '@/components/ui/menu'
import UiMenu from '@/components/ui/UiMenu.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiField from '@/components/ui/UiField.vue'
import UiInput from '@/components/ui/UiInput.vue'
import UiNotice from '@/components/ui/UiNotice.vue'

const i18n = useI18n()
const me = useMe()
const confirm = useConfirmStore()
const toast = useToastStore()

const users = useQuery({
  queryKey: ['admin', 'users'],
  queryFn: () => call(() => api.GET('/api/v1/admin/users')),
})
const invites = useQuery({
  queryKey: ['admin', 'invites'],
  queryFn: () => call(() => api.GET('/api/v1/admin/invites')),
})
const loadError = computed(() => users.error.value ?? invites.error.value)

const inviteEmail = ref('')
const link = ref<CreatedLink | null>(null)
const resetLink = ref<{ user: AdminUser; link: CreatedLink } | null>(null)
const copied = ref(false)
const create = useSubmit()
const userAction = useSubmit()

function when(iso: string): string {
  return relativeTime(iso, i18n.locale.value)
}

async function createInvite(): Promise<void> {
  copied.value = false
  await create.run(async () => {
    link.value = await call(() =>
      api.POST('/api/v1/admin/invites', { body: { email: inviteEmail.value.trim() || null } }),
    )
    inviteEmail.value = ''
    await invites.refetch()
  })
}

async function copy(url: string, field: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url)
    copied.value = true
  } catch {
    document.querySelector<HTMLInputElement>(field)?.select()
  }
}

async function revokeInvite(invite: PendingInvite): Promise<void> {
  await create.run(async () => {
    await call(() =>
      api.DELETE('/api/v1/admin/invites/{invite_id}', {
        params: { path: { invite_id: invite.id } },
      }),
    )
    await invites.refetch()
  })
}

// The server enforces both guards (SPEC 6); the menu only reflects them.
const activeAdmins = computed(
  () => (users.data.value ?? []).filter((u) => u.is_admin && u.is_active).length,
)
function isSelf(user: AdminUser): boolean {
  return user.id === me.value?.id
}
function lastAdmin(user: AdminUser): boolean {
  return user.is_admin && user.is_active && activeAdmins.value <= 1
}

type UserChange = { is_admin: boolean } | { is_active: boolean }

function changedText(user: AdminUser, body: UserChange): string {
  const name = { name: user.display_name }
  if ('is_active' in body)
    return i18n.t(body.is_active ? 'admin.users.reactivated' : 'admin.users.deactivated', name)
  return i18n.t(body.is_admin ? 'admin.users.madeAdmin' : 'admin.users.adminRevoked', name)
}

async function updateUser(user: AdminUser, body: UserChange): Promise<void> {
  const ok = await userAction.run(async () => {
    await call(() =>
      api.PATCH('/api/v1/admin/users/{user_id}', { params: { path: { user_id: user.id } }, body }),
    )
    await users.refetch()
  })
  if (!ok) return
  // A deactivation acts at once, with no question first; Undo lets the account in again, though
  // the sessions it ended stay ended.
  const undo =
    'is_active' in body && !body.is_active
      ? { label: i18n.t('common.undo'), run: () => updateUser(user, { is_active: true }) }
      : undefined
  toast.show(changedText(user, body), undo)
}

async function createResetLink(user: AdminUser): Promise<void> {
  copied.value = false
  await userAction.run(async () => {
    const created = await call(() =>
      api.POST('/api/v1/admin/users/{user_id}/reset-link', {
        params: { path: { user_id: user.id } },
      }),
    )
    resetLink.value = { user, link: created }
  })
}

async function resetTotp(user: AdminUser): Promise<void> {
  const sure = await confirm.ask({
    title: i18n.t('admin.users.resetTotpTitle', { name: user.display_name }),
    message: i18n.t('admin.users.resetTotpMessage'),
    confirmLabel: i18n.t('admin.users.resetTotp'),
  })
  if (!sure) return
  await userAction.run(async () => {
    await call(() =>
      api.DELETE('/api/v1/admin/users/{user_id}/totp', { params: { path: { user_id: user.id } } }),
    )
    await users.refetch()
  })
}

async function deleteUser(user: AdminUser): Promise<void> {
  const sure = await confirm.ask({
    title: i18n.t('admin.users.deleteTitle', { name: user.display_name }),
    message: i18n.t('admin.users.deleteMessage'),
    confirmLabel: i18n.t('admin.users.delete'),
    danger: true,
  })
  if (!sure) return
  await userAction.run(async () => {
    await call(() =>
      api.DELETE('/api/v1/admin/users/{user_id}', { params: { path: { user_id: user.id } } }),
    )
    await users.refetch()
  })
}
</script>

<template>
  <UiNotice v-if="loadError" tone="error">{{ $t('errors.unknown') }}</UiNotice>

  <section class="flex flex-col gap-4">
    <h2 class="ui-section-title">{{ $t('admin.invite.title') }}</h2>
    <p class="text-muted">{{ $t('admin.invite.description') }}</p>
    <form @submit.prevent="createInvite">
      <UiField :label="$t('admin.invite.email')" for="invite-email">
        <div class="ui-input-row">
          <UiInput id="invite-email" v-model="inviteEmail" type="email" autocomplete="off" />
          <UiButton type="submit" variant="primary" :loading="create.pending.value">
            {{ $t('admin.invite.create') }}
          </UiButton>
        </div>
      </UiField>
    </form>
    <UiNotice v-if="create.error.value" tone="error">{{ create.error.value }}</UiNotice>
    <div v-if="link" class="flex flex-col gap-2">
      <div class="ui-input-row">
        <UiInput id="invite-link" :model-value="link.url" readonly data-testid="invite-link" />
        <UiButton
          :aria-label="$t('admin.invite.copy')"
          icon-only
          @click="copy(link.url, '#invite-link')"
        >
          <Check v-if="copied" class="text-success" />
          <Copy v-else />
        </UiButton>
      </div>
      <p class="ui-meta">{{ $t('admin.invite.once', { when: when(link.expires_at_utc) }) }}</p>
      <p v-if="link.emailed" class="text-label text-success">{{ $t('admin.invite.emailed') }}</p>
    </div>
    <ul v-if="invites.data.value?.length" class="border border-line">
      <li
        v-for="invite in invites.data.value"
        :key="invite.id"
        class="flex items-center gap-3 px-3 py-2 not-first:border-t not-first:border-line"
      >
        <span class="min-w-0 flex-1 truncate">
          {{ invite.email ?? $t('admin.invite.anyone') }}
        </span>
        <span class="ui-meta">
          {{ $t('admin.invite.expires', { when: when(invite.expires_at_utc) }) }}
        </span>
        <UiButton
          variant="ghost"
          size="sm"
          icon-only
          class="ui-hit"
          :aria-label="$t('admin.invite.revoke')"
          @click="revokeInvite(invite)"
        >
          <X :size="16" />
        </UiButton>
      </li>
    </ul>
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="ui-section-title">{{ $t('admin.users.title') }}</h2>
    <ul class="border border-line" data-testid="users">
      <li
        v-for="user in users.data.value"
        :key="user.id"
        class="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 not-first:border-t not-first:border-line"
      >
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="truncate font-medium">{{ user.display_name }}</span>
          <span class="truncate text-label text-muted">{{ user.email }}</span>
          <span v-if="user.last_seen_at_utc" class="ui-meta">
            {{ $t('admin.users.lastSeen', { when: when(user.last_seen_at_utc) }) }}
          </span>
        </div>
        <!-- On a phone the badges get a line of their own, so the e-mail keeps the width. -->
        <div
          v-if="user.is_admin || user.totp_enabled || !user.is_active"
          class="order-last flex basis-full flex-wrap gap-1.5 sm:order-none sm:basis-auto"
          data-testid="user-badges"
        >
          <span v-if="user.is_admin" class="ui-badge">{{ $t('admin.users.admin') }}</span>
          <span v-if="user.totp_enabled" class="ui-badge">{{ $t('admin.users.twoStep') }}</span>
          <span v-if="!user.is_active" class="ui-badge ui-badge--error">
            {{ $t('admin.users.inactive') }}
          </span>
        </div>
        <UiMenu
          :label="$t('admin.users.actions', { name: user.display_name })"
          :trigger-class="[iconButton]"
          testid="user-actions"
        >
          <template #trigger><EllipsisVertical :size="18" /></template>
          <DropdownMenuItem
            :class="menuItem"
            :disabled="!user.is_active"
            @select="createResetLink(user)"
          >
            {{ $t('admin.users.resetLink') }}
          </DropdownMenuItem>
          <DropdownMenuItem v-if="user.totp_enabled" :class="menuItem" @select="resetTotp(user)">
            {{ $t('admin.users.resetTotp') }}
          </DropdownMenuItem>
          <DropdownMenuSeparator class="ui-menu-separator" />
          <DropdownMenuItem
            :class="menuItem"
            :disabled="user.is_admin && (isSelf(user) || lastAdmin(user))"
            @select="updateUser(user, { is_admin: !user.is_admin })"
          >
            {{ $t(user.is_admin ? 'admin.users.revokeAdmin' : 'admin.users.makeAdmin') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuItem"
            :disabled="user.is_active && (isSelf(user) || lastAdmin(user))"
            @select="updateUser(user, { is_active: !user.is_active })"
          >
            {{ $t(user.is_active ? 'admin.users.deactivate' : 'admin.users.reactivate') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="[menuItem, 'text-danger']"
            :disabled="isSelf(user) || lastAdmin(user)"
            @select="deleteUser(user)"
          >
            {{ $t('admin.users.delete') }}
          </DropdownMenuItem>
        </UiMenu>
      </li>
    </ul>
    <UiNotice v-if="userAction.error.value" tone="error">{{ userAction.error.value }}</UiNotice>
    <div v-if="resetLink" class="flex flex-col gap-2" data-testid="reset-link">
      <p class="text-muted">
        {{ $t('admin.users.resetLinkFor', { name: resetLink.user.display_name }) }}
      </p>
      <div class="ui-input-row">
        <UiInput id="reset-link" :model-value="resetLink.link.url" readonly />
        <UiButton
          :aria-label="$t('admin.invite.copy')"
          icon-only
          @click="copy(resetLink.link.url, '#reset-link')"
        >
          <Check v-if="copied" class="text-success" />
          <Copy v-else />
        </UiButton>
      </div>
      <p class="ui-meta">
        {{ $t('admin.users.resetOnce', { when: when(resetLink.link.expires_at_utc) }) }}
      </p>
    </div>
  </section>
</template>
