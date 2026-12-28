import type { RemoteResult, TypertRemoteContribution, TypertRemoteNamespace } from '@deepseek-ai/dsh-typert-protocol';
import type { ClearCacheResult, CloudocCitation, CloudocListRequest, CloudocListResult, CloudocProbeReport, CloudocProviderId, CloudocPublicSettings, CloudocReadRequest, CloudocReadResult, CloudocSaveSettingsInput, CloudocSearchRequest, CloudocSetupActionRequest, CloudocSetupActionResult, CloudocUpdateReport } from '../shared/protocol.js';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface TypertRemoteMap {
        'cloudoc/probeProviders': (force?: boolean) => Promise<RemoteResult<CloudocProbeReport>>;
        'cloudoc/listCloudocNodes': (request: CloudocListRequest) => Promise<RemoteResult<CloudocListResult>>;
        'cloudoc/searchCloudocNodes': (request: CloudocSearchRequest) => Promise<RemoteResult<CloudocListResult>>;
        'cloudoc/readCloudocContent': (request: CloudocReadRequest) => Promise<RemoteResult<CloudocReadResult>>;
        'cloudoc/getCloudocSettings': () => Promise<RemoteResult<CloudocPublicSettings>>;
        'cloudoc/saveCloudocSettings': (input: CloudocSaveSettingsInput) => Promise<RemoteResult<CloudocPublicSettings>>;
        'cloudoc/clearCloudocCache': (provider?: CloudocProviderId) => Promise<RemoteResult<ClearCacheResult>>;
        'cloudoc/setSessionCitations': (sessionId: string, citations: CloudocCitation[]) => Promise<RemoteResult<{
            count: number;
        }>>;
        'cloudoc/runCloudocSetupAction': (request: CloudocSetupActionRequest) => Promise<RemoteResult<CloudocSetupActionResult>>;
        'cloudoc/checkCloudocUpdates': (force?: boolean) => Promise<RemoteResult<CloudocUpdateReport>>;
    }
    interface TypertRemoteNamespaceMap {
        cloudoc: TypertRemoteNamespace<'cloudoc'>;
    }
}
export interface CloudocApi {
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
export declare const cloudocRemote: TypertRemoteContribution;
//# sourceMappingURL=remote.d.ts.map