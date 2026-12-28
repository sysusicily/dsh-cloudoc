export declare const DEFAULT_MAX_ZIP_TOTAL_BYTES: number;
export declare const DEFAULT_MAX_ZIP_ENTRY_BYTES: number;
export declare const DEFAULT_MAX_XLSX_SHEETS = 5;
export declare function escapeMdCell(val: unknown): string;
export declare function renderMarkdownTable(headers: string[], rows: string[][]): string;
/**
 * Minimal pure-Node ZIP central-directory reader for OOXML (`.docx`, `.xlsx`, `.pptx`)
 * without native/external dependencies, guarded against ZIP bombs.
 */
export declare function readZipEntries(buffer: Buffer, options?: {
    maxTotalBytes?: number;
    maxEntryBytes?: number;
}): Map<string, Buffer>;
export declare function decodeXmlEntities(xml: string): string;
export declare function extractOoxmlText(ext: string, buffer: Buffer, options?: {
    maxTotalBytes?: number;
    maxEntryBytes?: number;
    maxSheets?: number;
}): string;
//# sourceMappingURL=ooxml.d.ts.map