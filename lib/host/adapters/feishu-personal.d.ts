import type { CloudocProviderStatus, CloudocReadRequest, CloudocReadResult } from '../../shared/protocol.js';
import type { CloudocConfigStore } from '../config.js';
import { type CloudocProvider, type ExecFileFn, type ProviderListOptions, type ProviderListPage, type ProviderSearchOptions } from '../provider.js';
export declare const LARK_CLI_INSTALL_COMMAND = "npx @larksuite/cli@latest install && lark-cli auth login --recommend";
export declare const FEISHU_FREE_MONTHLY_QUOTA = 10000;
export interface FeishuPersonalAdapterOptions {
    configStore: CloudocConfigStore;
    execFile?: ExecFileFn;
    timeoutMs?: number;
    initialMonthlyCalls?: number;
}
/**
 * Feishu personal edition BYO adapter backed by official `lark-cli` (`larksuite/cli`)
 * using `user_access_token` mode (no business license required).
 */
export declare class FeishuPersonalAdapter implements CloudocProvider {
    readonly id: "feishu";
    private readonly configStore;
    private readonly execFile;
    private readonly timeoutMs;
    private monthlyCallCount;
    constructor(options: FeishuPersonalAdapterOptions);
    getCacheTtlMs(): number;
    getMonthlyCallCount(): number;
    private buildEnv;
    private runLarkCli;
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
//# sourceMappingURL=feishu-personal.d.ts.map