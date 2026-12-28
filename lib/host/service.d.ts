import { type ClearCacheResult, type CloudocListRequest, type CloudocListResult, type CloudocProbeReport, type CloudocProviderId, type CloudocPublicSettings, type CloudocReadRequest, type CloudocReadResult, type CloudocSaveSettingsInput, type CloudocSearchRequest, type CloudocSetupActionRequest, type CloudocSetupActionResult, type CloudocUpdateReport } from '../shared/protocol.js';
import { CloudocCache } from './cache.js';
import { CloudocConfigStore } from './config.js';
import { type CloudocProvider } from './provider.js';
import { CloudocUpdateService } from './updates.js';
export interface CloudocServiceOptions {
    configStore: CloudocConfigStore;
    cache?: CloudocCache;
    providers?: CloudocProvider[];
    updateService?: CloudocUpdateService;
    retryDelaysMs?: number[];
    sleep?: (ms: number) => Promise<void>;
    openExternalUrl?: (url: string) => Promise<{
        ok: boolean;
        message?: string;
    }>;
}
export declare class CloudocService {
    readonly configStore: CloudocConfigStore;
    readonly cache: CloudocCache;
    readonly updateService: CloudocUpdateService;
    private readonly providers;
    private readonly probeCache;
    private readonly retryDelaysMs;
    private readonly sleep;
    private readonly openExternalUrl;
    constructor(options: CloudocServiceOptions);
    checkUpdates(force?: boolean): Promise<CloudocUpdateReport>;
    registerProvider(provider: CloudocProvider): void;
    getProvider(id: CloudocProviderId): CloudocProvider | undefined;
    getPublicSettings(): CloudocPublicSettings;
    saveSettings(input: CloudocSaveSettingsInput): CloudocPublicSettings;
    clearCache(provider?: CloudocProviderId): ClearCacheResult;
    probeAll(force?: boolean): Promise<CloudocProbeReport>;
    private resolveTargetProviders;
    private runWithBackoff;
    listChildren(request: CloudocListRequest): Promise<CloudocListResult>;
    search(request: CloudocSearchRequest): Promise<CloudocListResult>;
    readContent(request: CloudocReadRequest): Promise<CloudocReadResult>;
    runSetupAction(request: CloudocSetupActionRequest): Promise<CloudocSetupActionResult>;
}
//# sourceMappingURL=service.d.ts.map