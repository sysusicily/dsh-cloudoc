import { type CloudocPublicSettings, type CloudocSaveSettingsInput, type CloudocUpdateReport, type FeishuTransportMode } from '../shared/protocol.js';
export declare const DEFAULT_QQDOCS_MCP_ENDPOINT = "https://docs.qq.com/openapi/mcp";
export declare const DEFAULT_CACHE_TTL_MINUTES = 5;
export declare const DEFAULT_FEISHU_CACHE_TTL_MINUTES = 15;
export declare const DEFAULT_UPDATE_CHECK_INTERVAL_HOURS = 24;
export interface McpSchemaSnapshot {
    serverVersion?: string;
    toolNames: string[];
    updatedAt: number;
}
export interface CloudocStoredConfig {
    showComposerBar: boolean;
    autoCheckUpdates: boolean;
    updateCheckIntervalHours: number;
    cacheTtlMinutes: number;
    maxContentChars: number;
    qqdocs: {
        token: string;
        endpoint: string;
    };
    wps: {
        cliPath: string;
    };
    feishu: {
        transport: FeishuTransportMode;
        cliPath: string;
        appId: string;
        appSecret: string;
        enableWiki: boolean;
        cacheTtlMinutes: number;
    };
    dingtalk: {
        cliPath: string;
        profile: string;
        enableWiki: boolean;
    };
    feishuQuota: {
        month: string;
        calls: number;
    };
    mcpSnapshots: Record<string, McpSchemaSnapshot>;
    lastUpdateReport?: CloudocUpdateReport;
}
export declare function currentYearMonth(now?: Date): string;
export declare function createDefaultConfig(): CloudocStoredConfig;
export declare function resolveProfileDirectory(ctx?: unknown): string;
export declare class CloudocConfigStore {
    readonly filePath: string;
    private readonly env;
    private state;
    constructor(options?: {
        profileDir?: string;
        filePath?: string;
        env?: NodeJS.ProcessEnv;
    });
    private loadFromDisk;
    private persist;
    /**
     * Returns effective config with environment variable overrides applied.
     * NEVER expose this directly across RPC boundaries.
     */
    getEffectiveConfig(): CloudocStoredConfig;
    /**
     * Safe redacted projection for Shell UI and logs.
     */
    getPublicSettings(): CloudocPublicSettings;
    saveSettings(input: CloudocSaveSettingsInput): CloudocPublicSettings;
    getFeishuMonthlyCalls(month?: string): number;
    incrementFeishuMonthlyCalls(delta?: number, month?: string): number;
    getMcpSnapshot(key: string): McpSchemaSnapshot | undefined;
    saveMcpSnapshot(key: string, snapshot: McpSchemaSnapshot): void;
    getLastUpdateReport(): CloudocUpdateReport | undefined;
    saveLastUpdateReport(report: CloudocUpdateReport): void;
    clearLastUpdateReport(): void;
}
//# sourceMappingURL=config.d.ts.map