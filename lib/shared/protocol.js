/**
 * Shared protocol types and pure helpers for `@sysusicily/dsh-cloudoc`.
 */
export const ALL_PROVIDER_IDS = ['qqdocs', 'wps', 'feishu', 'dingtalk'];
export const MAX_CITATIONS_PER_MESSAGE = 8;
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_SEARCH_CACHE_TTL_MS = 60 * 1000;
export const DEFAULT_MAX_CONTENT_CHARS = 12_000;
export function maskSecret(value) {
    if (!value)
        return '';
    const trimmed = value.trim();
    if (trimmed.length === 0)
        return '';
    if (trimmed.length <= 6)
        return '••••••';
    return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}
export function citationKey(citation) {
    return `${citation.provider}:${citation.id}`;
}
export function normalizeCitations(citations) {
    const seen = new Set();
    const out = [];
    for (const item of citations) {
        if (!item || !item.provider || !item.id || !item.title)
            continue;
        const key = citationKey(item);
        if (seen.has(key))
            continue;
        seen.add(key);
        out.push({
            provider: item.provider,
            id: item.id,
            kind: item.kind ?? 'doc',
            title: item.title,
            url: item.url,
            pathLabel: item.pathLabel,
        });
        if (out.length >= MAX_CITATIONS_PER_MESSAGE)
            break;
    }
    return out;
}
export function formatCitationsPromptBlock(citations) {
    const clean = normalizeCitations(citations);
    if (clean.length === 0)
        return '';
    const lines = [
        '[Referenced Personal Cloud Documents]',
        'The user attached the following lightweight cloud document citations. Call the `read_cloudoc` tool with `provider` and `id` only when you need to inspect their full contents:',
    ];
    for (const c of clean) {
        const parts = [`- [${c.provider}] ${c.title} (id=${c.id}, kind=${c.kind})`];
        if (c.pathLabel)
            parts.push(`path="${c.pathLabel}"`);
        if (c.url)
            parts.push(`url=${c.url}`);
        lines.push(parts.join(' '));
    }
    return lines.join('\n');
}
//# sourceMappingURL=protocol.js.map