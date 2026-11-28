import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { locales, type Locale } from '@/locales'

type MessageSchema = typeof en

const byCode = new Map(locales.map((locale) => [locale.code, locale]))

// English is bundled as the fallback; every other language is its own chunk, precached by the
// service worker so switching works offline.
const loaders = import.meta.glob<MessageSchema>(['./locales/*.json', '!./locales/en.json'], {
  import: 'default',
})

/** Picks the plural form for a count: forms follow the order of the locale's categories. */
export function pluralIndex(locale: Locale, count: number, forms: number): number {
  const { plurals } = locale
  let index = plurals.indexOf(new Intl.PluralRules(locale.code).select(Math.abs(count)))
  // Categories reached only by fractions or huge numbers (French "many" for millions) are left out.
  if (index < 0) index = plurals.includes('other') ? plurals.indexOf('other') : plurals.length - 1
  return Math.min(index, forms - 1)
}

export const i18n = createI18n<[MessageSchema], string, false>({
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  messages: { en },
  pluralRules: Object.fromEntries(
    locales.map((locale) => [
      locale.code,
      (count: number, forms: number) => pluralIndex(locale, count, forms),
    ]),
  ),
})

// The device says "no" or "nn" for Norwegian; the app has Bokmål.
const languageAliases: Record<string, string> = { no: 'nb', nn: 'nb' }

function maximize(tag: string): Intl.Locale | undefined {
  try {
    const locale = new Intl.Locale(tag).maximize()
    const language = languageAliases[locale.language]
    return language ? new Intl.Locale(language, { region: locale.region }).maximize() : locale
  } catch {
    return undefined
  }
}

function matchOne(tag: string): string | undefined {
  const exact = locales.find((locale) => locale.code.toLowerCase() === tag.toLowerCase())
  if (exact) return exact.code
  const wanted = maximize(tag)
  if (!wanted) return undefined
  // Maximizing fills in script and region, so "zh-TW" and "zh-Hant" meet as zh-Hant-TW and "pt"
  // becomes pt-Latn-BR.
  const candidates = locales
    .map((locale) => ({ code: locale.code, full: maximize(locale.code)! }))
    .filter(({ full }) => full.language === wanted.language)
  const best =
    candidates.find(({ full }) => full.script === wanted.script && full.region === wanted.region) ??
    candidates.find(({ full }) => full.script === wanted.script) ??
    candidates[0]
  return best?.code
}

/** The first of the preferred languages the app has, matched as SPEC 11 describes, or English. */
export function matchLocale(preferred: readonly string[]): string {
  for (const tag of preferred) {
    const code = matchOne(tag)
    if (code) return code
  }
  return 'en'
}

/** The language "system" stands for on this device. */
export function deviceLocale(): string {
  return matchLocale(navigator.languages)
}

/** Whether the language is written right to left. */
export function isRtl(code: string): boolean {
  return byCode.get(code)?.rtl === true
}

let requested = 'en'

/**
 * Switches the interface language. "system", no choice or a language the app does not have
 * follow the device.
 */
export async function applyLocale(code: string | undefined): Promise<void> {
  const locale = code && byCode.has(code) ? code : deviceLocale()
  requested = locale
  if (!i18n.global.availableLocales.includes(locale)) {
    const load = loaders[`./locales/${locale}.json`]
    if (!load) return
    try {
      i18n.global.setLocaleMessage(locale, await load())
    } catch {
      // Not cached yet and offline: the current language stays until the next start.
      return
    }
  }
  // A quicker later switch has already won.
  if (requested !== locale) return
  i18n.global.locale.value = locale
  document.documentElement.lang = locale
  document.documentElement.dir = isRtl(locale) ? 'rtl' : 'ltr'
}
