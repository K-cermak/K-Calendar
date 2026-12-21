<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import UiButton from '@/components/ui/UiButton.vue'
import UiField from '@/components/ui/UiField.vue'
import UiInput from '@/components/ui/UiInput.vue'
import UiNotice from '@/components/ui/UiNotice.vue'

/** The fields for a new account, shared by setup, invite acceptance and registration. */
const props = defineProps<{
  submitLabel: string
  pending: boolean
  error: string | null
  /** The code of the server's error, to show it under the field it is about. */
  errorCode?: string | null
  fixedEmail?: string | null
}>()

const emit = defineEmits<{ submit: [] }>()

const email = defineModel<string>('email', { required: true })
const displayName = defineModel<string>('displayName', { required: true })
const password = defineModel<string>('password', { required: true })

const { t } = useI18n()
type Field = 'name' | 'email' | 'password'
const FIELD_OF: Record<string, Field> = {
  display_name_required: 'name',
  invalid_email: 'email',
  email_taken: 'email',
  password_too_short: 'password',
}

const attempted = ref(false)
const emailValue = computed(() => props.fixedEmail ?? email.value)
// The browser's own check of an e-mail address, as type="email" knows it.
const emailValid = ref(true)
watch(
  emailValue,
  () =>
    void nextTick(() => {
      const input = document.getElementById('account-email') as HTMLInputElement | null
      emailValid.value = input?.validity.valid ?? true
    }),
  { immediate: true },
)

/** What is wrong with each field, as far as this form can tell before the server does. */
const problems = computed<Partial<Record<Field, string>>>(() => {
  const found: Partial<Record<Field, string>> = {}
  if (attempted.value && !displayName.value.trim()) found.name = t('errors.display_name_required')
  if (attempted.value && !props.fixedEmail && (!email.value.trim() || !emailValid.value))
    found.email = t('errors.invalid_email')
  if ((attempted.value || password.value.length > 0) && password.value.length < 10)
    found.password = t('errors.password_too_short')
  const field = props.errorCode ? FIELD_OF[props.errorCode] : undefined
  if (field && props.error && !found[field]) found[field] = props.error
  return found
})
// An error the server sent about one field shows under it, not in the box below.
const formError = computed(() =>
  props.errorCode && FIELD_OF[props.errorCode] ? null : props.error,
)

function submit(): void {
  attempted.value = true
  const first = (['name', 'email', 'password'] as const).find((field) => problems.value[field])
  if (first) {
    document.getElementById(`account-${first}`)?.focus()
    return
  }
  emit('submit')
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <UiField :label="$t('account.displayName')" for="account-name" :error="problems.name">
      <UiInput
        id="account-name"
        v-model="displayName"
        autocomplete="name"
        maxlength="100"
        :invalid="!!problems.name"
        required
      />
    </UiField>
    <UiField :label="$t('account.email')" for="account-email" :error="problems.email">
      <UiInput
        id="account-email"
        :model-value="emailValue"
        type="email"
        autocomplete="username"
        :disabled="!!fixedEmail"
        :invalid="!!problems.email"
        required
        @update:model-value="email = $event"
      />
    </UiField>
    <UiField
      :label="$t('account.password')"
      for="account-password"
      :hint="$t('account.passwordHint')"
      :error="problems.password"
    >
      <UiInput
        id="account-password"
        v-model="password"
        type="password"
        autocomplete="new-password"
        :invalid="!!problems.password"
        required
      />
    </UiField>
    <!-- Room for a captcha, between the fields and the result of submitting them. -->
    <slot />
    <UiNotice v-if="formError" tone="error">{{ formError }}</UiNotice>
    <UiButton type="submit" variant="primary" :loading="pending">{{ submitLabel }}</UiButton>
  </form>
</template>
