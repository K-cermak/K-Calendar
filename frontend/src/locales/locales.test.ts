import { baseCompile } from '@intlify/message-compiler'
import { describe, expect, it } from 'vitest'
import { locales } from './index'

// Raw text rather than JSON imports, which the vue-i18n plugin compiles into functions.
const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./*.json', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, text]) => [path.slice(2, -5), JSON.parse(text) as Messages]),
)

type Messages = { [key: string]: string | Messages }

function flatten(messages: Messages, prefix = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(messages).flatMap(([key, value]) =>
      typeof value === 'string'
        ? [[`${prefix}${key}`, value]]
        : Object.entries(flatten(value, `${prefix}${key}.`)),
    ),
  )
}

const placeholders = (message: string) =>
  [...new Set([...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].sort()

const english = flatten(files.en ?? {})

describe('locales', () => {
  it('has a JSON file for every listed locale and no unlisted files', () => {
    expect(Object.keys(files).sort()).toEqual(locales.map((l) => l.code).sort())
  })

  it('lists each code once, sorted by English name', () => {
    const names = locales.map((l) => l.english)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')))
    expect(new Set(locales.map((l) => l.code)).size).toBe(locales.length)
  })

  it('has CLDR plural categories in CLDR order', () => {
    const order = ['zero', 'one', 'two', 'few', 'many', 'other']
    for (const { code, plurals } of locales) {
      const indices = plurals.map((category) => order.indexOf(category))
      expect(indices, code).toEqual([...indices].sort())
      expect(new Set(plurals).size, code).toBe(plurals.length)
    }
  })

  for (const { code, plurals } of locales) {
    describe(code, () => {
      const messages = flatten(files[code] ?? {})

      it('has the same keys as English', () => {
        expect(Object.keys(messages).sort()).toEqual(Object.keys(english).sort())
      })

      it('keeps the placeholders and plural forms of every message', () => {
        for (const [key, message] of Object.entries(messages)) {
          const source = english[key]
          if (source === undefined) continue
          expect(message.trim(), key).not.toBe('')
          expect(placeholders(message), key).toEqual(placeholders(source))
          const forms = message.split('|').length
          expect(forms, key).toBe(source.includes('|') ? plurals.length : 1)
        }
      })

      it('keeps the number in every plural form that stands for more than one number', () => {
        // Russian "one" also covers 21 and 31, so a form without the number would read "every
        // day" for an interval of 21 days.
        const rules = new Intl.PluralRules(code)
        const counts = new Map<string, number>()
        for (let n = 1; n <= 1000; n++) {
          const category = rules.select(n)
          counts.set(category, (counts.get(category) ?? 0) + 1)
        }
        for (const [key, message] of Object.entries(messages)) {
          const source = english[key]
          if (!source?.includes('|')) continue
          const wanted = placeholders(source.split('|').at(-1)!)
          message.split('|').forEach((form, index) => {
            if ((counts.get(plurals[index]!) ?? 0) <= 1) return
            expect(placeholders(form), `${key} (${plurals[index]})`).toEqual(wanted)
          })
        }
      })

      it('compiles every message', () => {
        for (const [key, message] of Object.entries(messages)) {
          const errors: string[] = []
          baseCompile(message, { onError: (error) => errors.push(error.message) })
          expect(errors, key).toEqual([])
        }
      })
    })
  }
})
