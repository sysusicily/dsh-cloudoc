import { zh, type LocaleKey } from './locales.js'

export type Translator = (key: LocaleKey) => string

export function createTranslator(lookup: (key: LocaleKey) => string | undefined): Translator {
  return (key: LocaleKey) => lookup(key) || zh[key] || key
}

export const defaultTranslator: Translator = (key) => zh[key] || key
