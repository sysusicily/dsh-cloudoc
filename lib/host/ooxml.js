import { inflateRawSync } from 'node:zlib';
export const DEFAULT_MAX_ZIP_TOTAL_BYTES = 20 * 1024 * 1024;
export const DEFAULT_MAX_ZIP_ENTRY_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_XLSX_SHEETS = 5;
export function escapeMdCell(val) {
    if (val === null || val === undefined)
        return '';
    let str;
    if (typeof val === 'string') {
        str = val;
    }
    else if (typeof val === 'number' || typeof val === 'boolean') {
        str = String(val);
    }
    else if (Array.isArray(val)) {
        str = val.map((v) => escapeMdCell(v)).filter(Boolean).join(', ');
    }
    else if (typeof val === 'object') {
        const obj = val;
        const inner = obj.text ?? obj.name ?? obj.value ?? obj.title ?? obj.label;
        str = inner !== undefined ? escapeMdCell(inner) : JSON.stringify(obj);
    }
    else {
        str = String(val);
    }
    return str.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
}
export function renderMarkdownTable(headers, rows) {
    if (headers.length === 0 && rows.length === 0)
        return '';
    const colCount = Math.max(headers.length, ...rows.map((r) => r.length));
    if (colCount === 0)
        return '';
    const normHeaders = Array.from({ length: colCount }, (_, i) => escapeMdCell(headers[i] || `Col ${i + 1}`));
    const divider = normHeaders.map(() => '---');
    const lines = [`| ${normHeaders.join(' | ')} |`, `| ${divider.join(' | ')} |`];
    for (const row of rows) {
        const padded = Array.from({ length: colCount }, (_, i) => escapeMdCell(row[i] ?? ''));
        lines.push(`| ${padded.join(' | ')} |`);
    }
    return lines.join('\n');
}
/**
 * Minimal pure-Node ZIP central-directory reader for OOXML (`.docx`, `.xlsx`, `.pptx`)
 * without native/external dependencies, guarded against ZIP bombs.
 */
export function readZipEntries(buffer, options) {
    const maxTotalBytes = options?.maxTotalBytes ?? DEFAULT_MAX_ZIP_TOTAL_BYTES;
    const maxEntryBytes = options?.maxEntryBytes ?? DEFAULT_MAX_ZIP_ENTRY_BYTES;
    const entries = new Map();
    // Locate End of Central Directory (EOCD) signature 0x06054b50 from end of buffer
    const minEocd = Math.max(0, buffer.length - 65_557);
    let eocdOffset = -1;
    for (let i = buffer.length - 22; i >= minEocd; i -= 1) {
        if (buffer.readUInt32LE(i) === 0x06054b50) {
            eocdOffset = i;
            break;
        }
    }
    if (eocdOffset < 0)
        return entries;
    const cdSize = buffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    const cdEnd = Math.min(buffer.length, cdOffset + cdSize);
    let offset = cdOffset;
    let totalUncompressed = 0;
    while (offset + 46 <= cdEnd) {
        if (buffer.readUInt32LE(offset) !== 0x02014b50)
            break;
        const method = buffer.readUInt16LE(offset + 10);
        const compressedSize = buffer.readUInt32LE(offset + 20);
        const uncompressedSize = buffer.readUInt32LE(offset + 24);
        const nameLen = buffer.readUInt16LE(offset + 28);
        const extraLen = buffer.readUInt16LE(offset + 30);
        const commentLen = buffer.readUInt16LE(offset + 32);
        const localHeaderOffset = buffer.readUInt32LE(offset + 42);
        const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
        offset += 46 + nameLen + extraLen + commentLen;
        if (name.endsWith('/') ||
            uncompressedSize > maxEntryBytes ||
            totalUncompressed + uncompressedSize > maxTotalBytes) {
            continue;
        }
        if (localHeaderOffset + 30 > buffer.length)
            continue;
        if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50)
            continue;
        const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const dataEnd = dataStart + compressedSize;
        if (dataEnd > buffer.length)
            continue;
        const slice = buffer.subarray(dataStart, dataEnd);
        try {
            const content = method === 0
                ? Buffer.from(slice)
                : method === 8
                    ? inflateRawSync(slice, { maxOutputLength: maxEntryBytes })
                    : null;
            if (content) {
                totalUncompressed += content.length;
                entries.set(name, content);
            }
        }
        catch {
            // Skip corrupt or oversized compressed entry
        }
    }
    return entries;
}
export function decodeXmlEntities(xml) {
    return xml
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
        .replace(/&amp;/g, '&');
}
export function extractOoxmlText(ext, buffer, options) {
    const entries = readZipEntries(buffer, options);
    if (entries.size === 0)
        return '';
    if (ext === 'docx') {
        const docXml = entries.get('word/document.xml')?.toString('utf8');
        if (!docXml)
            return '';
        const paragraphs = docXml.split(/<\/w:p>/i);
        const lines = [];
        for (const para of paragraphs) {
            const runs = Array.from(para.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/gi)).map((m) => decodeXmlEntities(m[1]));
            const joined = runs.join('').trim();
            if (joined.length > 0)
                lines.push(joined);
        }
        return lines.join('\n\n');
    }
    if (ext === 'pptx') {
        const slideKeys = Array.from(entries.keys())
            .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
            .sort((a, b) => {
            const na = Number.parseInt(/slide(\d+)\.xml/i.exec(a)?.[1] ?? '0', 10);
            const nb = Number.parseInt(/slide(\d+)\.xml/i.exec(b)?.[1] ?? '0', 10);
            return na - nb;
        });
        const sections = [];
        for (let i = 0; i < slideKeys.length; i += 1) {
            const xml = entries.get(slideKeys[i])?.toString('utf8') ?? '';
            const texts = Array.from(xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi))
                .map((m) => decodeXmlEntities(m[1]).trim())
                .filter(Boolean);
            if (texts.length > 0) {
                sections.push(`## Slide ${i + 1}\n\n${texts.join('\n')}`);
            }
        }
        return sections.join('\n\n');
    }
    if (ext === 'xlsx') {
        const maxSheets = options?.maxSheets ?? DEFAULT_MAX_XLSX_SHEETS;
        const sharedStrings = [];
        const ssXml = entries.get('xl/sharedStrings.xml')?.toString('utf8');
        if (ssXml) {
            for (const siMatch of ssXml.matchAll(/<si[\s>][\s\S]*?<\/si>/gi)) {
                const parts = Array.from(siMatch[0].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi)).map((m) => decodeXmlEntities(m[1]));
                sharedStrings.push(parts.join(''));
            }
        }
        const sheetKeys = Array.from(entries.keys())
            .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
            .sort((a, b) => {
            const na = Number.parseInt(/sheet(\d+)\.xml/i.exec(a)?.[1] ?? '0', 10);
            const nb = Number.parseInt(/sheet(\d+)\.xml/i.exec(b)?.[1] ?? '0', 10);
            return na - nb;
        })
            .slice(0, maxSheets);
        const sections = [];
        for (let idx = 0; idx < sheetKeys.length; idx += 1) {
            const xml = entries.get(sheetKeys[idx])?.toString('utf8') ?? '';
            const tableRows = [];
            for (const rowMatch of xml.matchAll(/<row[\s>][\s\S]*?<\/row>/gi)) {
                const cells = [];
                for (const cMatch of rowMatch[0].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/gi)) {
                    const attrs = cMatch[1];
                    const body = cMatch[2];
                    const isShared = /\bt=["']s["']/i.test(attrs);
                    const isInline = /\bt=["']inlineStr["']/i.test(attrs);
                    if (isInline) {
                        const txt = Array.from(body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi))
                            .map((m) => decodeXmlEntities(m[1]))
                            .join('');
                        cells.push(txt);
                    }
                    else {
                        const vMatch = /<v>([\s\S]*?)<\/v>/i.exec(body);
                        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
                        if (isShared) {
                            const sIdx = Number.parseInt(rawVal, 10);
                            cells.push(Number.isFinite(sIdx) ? (sharedStrings[sIdx] ?? rawVal) : rawVal);
                        }
                        else {
                            cells.push(rawVal);
                        }
                    }
                }
                if (cells.some((c) => c.trim().length > 0)) {
                    tableRows.push(cells);
                }
                if (tableRows.length >= 100)
                    break;
            }
            if (tableRows.length > 0) {
                const [header, ...bodyRows] = tableRows;
                sections.push(`## Sheet ${idx + 1}\n\n${renderMarkdownTable(header, bodyRows)}`);
            }
        }
        return sections.join('\n\n');
    }
    return '';
}
//# sourceMappingURL=ooxml.js.map