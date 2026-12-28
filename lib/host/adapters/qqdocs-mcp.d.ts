import type { CloudocProviderStatus, CloudocReadRequest, CloudocReadResult } from '../../shared/protocol.js';
import type { CloudocConfigStore } from '../config.js';
import { type CloudocProvider, type ProviderListOptions, type ProviderListPage, type ProviderSearchOptions } from '../provider.js';
export declare const QQDOCS_MCP_AUTH_URL = "https://docs.qq.com/open/auth/mcp.html";
export interface QqdocsMcpAdapterOptions {
    configStore: CloudocConfigStore;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
}
/**
 * Tencent Docs personal edition adapter backed by the official remote Streamable HTTP MCP
 * (`https://docs.qq.com/openapi/mcp`). Strictly passes the personal token in `Authorization`.
 */
export declare class QqdocsMcpAdapter implements CloudocProvider {
    readonly id: "qqdocs";
    private readonly configStore;
    private readonly fetchImpl?;
    private readonly timeoutMs?;
    private discovered?;
    constructor(options: QqdocsMcpAdapterOptions);
    private createClient;
    private resolveDiscovered;
    private ensureTools;
    upgradeCli(): Promise<{
        ok: boolean;
        message: string;
    }>;
    probe(): Promise<CloudocProviderStatus>;
    listChildren(options: ProviderListOptions): Promise<ProviderListPage>;
    search(options: ProviderSearchOptions): Promise<ProviderListPage>;
    readContent(request: CloudocReadRequest): Promise<CloudocReadResult>;
}
//# sourceMappingURL=qqdocs-mcp.d.ts.map