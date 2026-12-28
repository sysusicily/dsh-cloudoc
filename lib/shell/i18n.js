import { zh } from './locales.js';
export function createTranslator(lookup) {
    return (key) => lookup(key) || zh[key] || key;
}
export const defaultTranslator = (key) => zh[key] || key;
//# sourceMappingURL=i18n.js.map