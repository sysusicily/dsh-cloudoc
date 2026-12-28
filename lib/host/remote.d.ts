import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { type ClearCacheResult, type CloudocCitation, type CloudocListRequest, type CloudocListResult, type CloudocProbeReport, type CloudocProviderId, type CloudocPublicSettings, type CloudocReadRequest, type CloudocReadResult, type CloudocSaveSettingsInput, type CloudocSearchRequest, type CloudocSetupActionRequest, type CloudocSetupActionResult, type CloudocUpdateReport } from '../shared/protocol.js';
import { CloudocConfigStore } from './config.js';
import type { CloudocProvider } from './provider.js';
import { CloudocService } from './service.js';
export interface CloudocRemoteOptions {
    profileDir?: string;
    configStore?: CloudocConfigStore;
    providers?: CloudocProvider[];
    service?: CloudocService;
}
/**
 * Host Typert Remote service (`remote.cloudoc`) for `@sysusicily/dsh-cloudoc`.
 */
export declare class CloudocRemote extends TypertRemoteService {
    readonly configStore: CloudocConfigStore;
    readonly service: CloudocService;
    private readonly sessionCitations;
    private readonly cleanups;
    constructor(ctx: Context, config?: CloudocRemoteOptions);
    getSessionCitations(sessionId: string): CloudocCitation[];
    getSessionCitationsPromptBlock(sessionId: string): string;
    dispose(): void;
    probeProviders(force?: boolean): Promise<CloudocProbeReport>;
    listCloudocNodes(request: CloudocListRequest): Promise<CloudocListResult>;
    searchCloudocNodes(request: CloudocSearchRequest): Promise<CloudocListResult>;
    readCloudocContent(request: CloudocReadRequest): Promise<CloudocReadResult>;
    getCloudocSettings(): Promise<CloudocPublicSettings>;
    saveCloudocSettings(input: CloudocSaveSettingsInput): Promise<CloudocPublicSettings>;
    clearCloudocCache(provider?: CloudocProviderId): Promise<ClearCacheResult>;
    setSessionCitations(sessionId: string, citations: CloudocCitation[]): Promise<{
        count: number;
    }>;
    runCloudocSetupAction(request: CloudocSetupActionRequest): Promise<CloudocSetupActionResult>;
    checkCloudocUpdates(force?: boolean): Promise<CloudocUpdateReport>;
}
//# sourceMappingURL=remote.d.ts.map