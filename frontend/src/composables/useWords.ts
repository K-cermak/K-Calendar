import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMe } from '@/api/session'
import { formatDate, formatTime, parseDate, parseDateTime } from '@/dates'
import { WEEKDAYS, type Weekday, type Words } from '@/recurrence'
import type { ReminderWords } from '@/reminders'

type Translate = Words['t']

function useTranslate(): Translate {
  const i18n = useI18n()
  return (key, values, plural) =>
    plural === undefined ? i18n.t(key, values ?? {}) : i18n.t(key, values ?? {}, plural)
}

/** A date that falls on `day`: Monday 2024-01-01 and the days after it, to name weekdays by. */
export function weekdayDate(day: Weekday) {
  return parseDate('2024-01-01').add({ days: WEEKDAYS.indexOf(day) })
}

/** The words repeat rules are told in, in the user's language. */
export function useRepeatWords() {
  const i18n = useI18n()
  const t = useTranslate()
  return computed<Words>(() => ({
    t,
    weekday: (day) => formatDate(weekdayDate(day), i18n.locale.value, { weekday: 'long' }),
    date: (iso) => formatDate(parseDate(iso), i18n.locale.value, { day: 'numeric', month: 'long' }),
  }))
}

/** The words reminders are told in, in the user's language and time format. */
export function useReminderWords() {
  const i18n = useI18n()
  const me = useMe()
  const t = useTranslate()
  return computed<ReminderWords>(() => ({
    t,
    time: (value) =>
      formatTime(
        parseDateTime(`2000-01-01T${value}`),
        i18n.locale.value,
        me.value?.time_format ?? '24',
      ),
  }))
}
