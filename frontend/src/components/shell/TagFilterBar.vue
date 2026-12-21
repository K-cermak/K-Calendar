<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { X } from '@lucide/vue'
import { tagsQuery } from '@/api/calendar'
import { colorVar } from '@/palette'
import { useUiStore } from '@/stores/ui'

/**
 * The tags the calendar is filtered by, above it, each one removable: with the drawer or the
 * sidebar closed, a filter would otherwise leave events missing without a word (SPEC 7).
 */
const ui = useUiStore()
const tags = useQuery(tagsQuery)
const active = computed(() => (tags.data.value ?? []).filter((t) => ui.tagFilter.includes(t.id)))
</script>

<template>
  <div
    v-if="active.length"
    role="group"
    :aria-label="$t('tags.filterLabel')"
    class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2"
    data-testid="tag-filter-bar"
  >
    <button
      v-for="tag in active"
      :key="tag.id"
      type="button"
      class="cal-tag ui-press ui-hit cursor-pointer"
      :style="{ '--tag-color': colorVar(tag.color) }"
      :aria-label="$t('tags.removeFilter', { name: tag.name })"
      @click="ui.toggleTag(tag.id)"
    >
      <span class="cal-tag-marker" />{{ tag.name }}
      <X :size="12" class="text-muted" aria-hidden="true" />
    </button>
    <button type="button" class="ui-hit text-label text-accent" @click="ui.tagFilter = []">
      {{ $t('tags.clearFilter') }}
    </button>
  </div>
</template>
