import { type LocaleKey } from './locales.js';
export type Translator = (key: LocaleKey) => string;
export declare function createTranslator(lookup: (key: LocaleKey) => string | undefined): Translator;
export declare const defaultTranslator: Translator;
//# sourceMappingURL=i18n.d.ts.map