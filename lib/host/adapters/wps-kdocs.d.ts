import type { CloudocProviderStatus, CloudocReadRequest, CloudocReadResult } from '../../shared/protocol.js';
import type { CloudocConfigStore } from '../config.js';
import { type CloudocProvider, type ExecFileFn, type ProviderListOptions, type ProviderListPage, type ProviderSearchOptions } from '../provider.js';
export declare const KDOCS_INSTALL_COMMAND = "curl -fsSL https://raw.githubusercontent.com/kdocs-app/kdocs-skill/master/scripts/setup.sh -o /tmp/setup.sh && bash /tmp/setup.sh";
export interface WpsKdocsAdapterOptions {
    configStore: CloudocConfigStore;
    execFile?: ExecFileFn;
    timeoutMs?: number;
}
/**
 * WPS KDocs personal edition adapter powered exclusively by official `kdocs-cli`
 * (`kdocs-app/kdocs-skill`, OS Keychain credential storage, no enterprise certification needed).
 */
export declare class WpsKdocsAdapter implements CloudocProvider {
    readonly id: "wps";
    private readonly configStore;
    private readonly execFile;
    private readonly timeoutMs;
    constructor(options: WpsKdocsAdapterOptions);
    private getCliPath;
    private runCli;
    private ensureExecutablePermission;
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
    readContent(request: CloudocReadRequest): Promise<CloudocReadResult>;
}
//# sourceMappingURL=wps-kdocs.d.ts.map