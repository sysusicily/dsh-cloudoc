import type { CloudocNode, CloudocProviderError, CloudocProviderId, CloudocProviderStatus, CloudocReadRequest, CloudocReadResult, CloudocView } from '../shared/protocol.js';
export type CloudocErrorCode = CloudocProviderError['code'];
export declare class CloudocUpstreamError extends Error {
    readonly provider: CloudocProviderId;
    readonly code: CloudocErrorCode;
    readonly status?: number;
    readonly actionUrl?: string;
    constructor(options: {
        provider: CloudocProviderId;
        code: CloudocErrorCode;
        message: string;
        status?: number;
        actionUrl?: string;
    });
    toProviderError(): CloudocProviderError;
}
export interface ProviderListOptions {
    parentId?: string | null;
    driveId?: string;
    view: CloudocView;
    cursor?: string;
}
export interface ProviderListPage {
    items: CloudocNode[];
    nextCursor?: string;
}
export interface ProviderSearchOptions {
    query: string;
    view?: CloudocView;
}
export interface CloudocProvider {
    readonly id: CloudocProviderId;
    probe(): Promise<CloudocProviderStatus>;
    listChildren(options: ProviderListOptions): Promise<ProviderListPage>;
    search(options: ProviderSearchOptions): Promise<ProviderListPage>;
    readContent(request: CloudocReadRequest): Promise<CloudocReadResult>;
    getCacheTtlMs?(): number | undefined;
    installCli?(): Promise<{
        ok: boolean;
        message: string;
    }>;
    loginCli?(): Promise<{
        ok: boolean;
        message: string;
    }>;
    logoutCli?(): Promise<{
        ok: boolean;
        message: string;
    }>;
    upgradeCli?(): Promise<{
        ok: boolean;
        message: string;
    }>;
}
export interface ExecFileResult {
    stdout: string;
    stderr: string;
    exitCode: number;
}
export type ExecFileFn = (command: string, args: string[], options?: {
    timeoutMs?: number;
    env?: NodeJS.ProcessEnv;
    stdin?: string;
}) => Promise<ExecFileResult>;
/**
 * Resolve bare CLI names (such as `kdocs-cli` or `lark-cli`) across common user install
 * directories like `~/.local/bin` even when GUI/daemon hosts launch with a minimal PATH.
 */
export declare function resolveCliBinary(command: string, env?: NodeJS.ProcessEnv): {
    binary: string;
    env: NodeJS.ProcessEnv;
};
/**
 * Safe subprocess execution helper: always uses `execFile` with explicit argument arrays
 * and `shell: false` to prevent command injection.
 */
export declare const execFileSafe: ExecFileFn;
export declare function truncateContent(text: string, maxChars: number): {
    content: string;
    truncated: boolean;
    totalChars: number;
};
//# sourceMappingURL=provider.d.ts.map