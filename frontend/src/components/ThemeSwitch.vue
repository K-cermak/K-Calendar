<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { themes, type Theme } from '@/theme'
import UiSegmented from '@/components/ui/UiSegmented.vue'

const model = defineModel<Theme>({ required: true })
const { t } = useI18n()

// Named, as in the account menu and like the other choices beside it in the profile.
const options = computed(() =>
  themes.map((theme) => ({ value: theme, label: t(`theme.${theme}`) })),
)
</script>

<template>
  <UiSegmented v-model="model" :options="options" :label="$t('theme.label')" />
</template>
