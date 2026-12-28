import { type CloudocAccountProfile, type CloudocNodeKind, type CloudocProviderStatus, type CloudocReadRequest, type CloudocReadResult } from '../../shared/protocol.js';
import type { CloudocConfigStore } from '../config.js';
import { extractOoxmlText } from '../ooxml.js';
import { type CloudocProvider, type ExecFileFn, type ProviderListOptions, type ProviderListPage, type ProviderSearchOptions } from '../provider.js';
export { extractOoxmlText };
export declare const DWS_INSTALL_COMMAND = "npm install -g dingtalk-workspace-cli@latest";
export declare const DINGTALK_ADMIN_CONSOLE_URL = "https://open-dev.dingtalk.com/";
export declare const MAX_DINGTALK_DOWNLOAD_BYTES: number;
export interface DingtalkDwsAdapterOptions {
    configStore: CloudocConfigStore;
    execFile?: ExecFileFn;
    timeoutMs?: number;
}
interface DwsErrorClassification {
    message: string;
    isAdminBlocked: boolean;
    isNoEnterprise: boolean;
    isAuthError: boolean;
    isRateLimited: boolean;
}
export declare function formatDwsError(rawText: string): DwsErrorClassification;
export declare function mapDingtalkKind(rawType: unknown, title: string, rawExt?: unknown): CloudocNodeKind;
export declare function parseDwsProfiles(payload: unknown): CloudocAccountProfile[];
/**
 * DingTalk enterprise-identity user document adapter powered exclusively by official
 * `dws` CLI (`DingTalk-Real-AI/dingtalk-workspace-cli`).
 *
 * Only supports users who already belong to an existing DingTalk enterprise and isolates
 * multi-enterprise sessions by forwarding `--profile <corpId:userId>` per invocation.
 */
export declare class DingtalkDwsAdapter implements CloudocProvider {
    readonly id: "dingtalk";
    private readonly configStore;
    private readonly execFile;
    private readonly timeoutMs;
    constructor(options: DingtalkDwsAdapterOptions);
    private getCliPath;
    private getConfiguredProfile;
    private withProfileArgs;
    private ensureExecutablePermission;
    private runDws;
    listProfiles(): Promise<CloudocAccountProfile[]>;
    installCli(): Promise<{
        ok: boolean;
        message: string;
    }>;
    loginCli(): Promise<{
        ok: boolean;
        message: string;
    }>;
    logoutCli(): Promise<{
        ok: boolean;
        message: string;
    }>;
    upgradeCli(): Promise<{
        ok: boolean;
        message: string;
    }>;
    probe(): Promise<CloudocProviderStatus>;
    listChildren(options: ProviderListOptions): Promise<ProviderListPage>;
    search(options: ProviderSearchOptions): Promise<ProviderListPage>;
    private inspectFileInfo;
    private readAdoc;
    private readAxls;
    private readAitable;
    private readMind;
    private readWhiteboard;
    private readStoredFile;
    readContent(request: CloudocReadRequest): Promise<CloudocReadResult>;
}
//# sourceMappingURL=dingtalk-dws.d.ts.map