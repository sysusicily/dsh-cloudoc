import type { CloudocUpdateInfo, CloudocUpdateReport } from '../shared/protocol.js';
import type { CloudocConfigStore } from './config.js';
import { type ExecFileFn } from './provider.js';
export declare const LARK_CLI_NPM_LATEST_URL = "https://registry.npmjs.org/@larksuite/cli/latest";
export declare const LARK_MCP_NPM_LATEST_URL = "https://registry.npmjs.org/@larksuiteoapi/lark-mcp/latest";
export declare const DWS_CLI_NPM_LATEST_URL = "https://registry.npmjs.org/dingtalk-workspace-cli/latest";
export interface CloudocUpdateServiceOptions {
    configStore: CloudocConfigStore;
    execFile?: ExecFileFn;
    fetchImpl?: typeof fetch;
    now?: () => number;
}
/**
 * Extract the first semantic version (`X.Y.Z`) from arbitrary CLI stdout.
 */
export declare function extractSemver(text: string): string | undefined;
/**
 * Compare two semver strings. Returns >0 if `a > b`, <0 if `a < b`, 0 if equal.
 */
export declare function compareSemver(a: string, b: string): number;
export declare class CloudocUpdateService {
    private readonly configStore;
    private readonly execFile;
    private readonly fetchImpl;
    private readonly now;
    constructor(options: CloudocUpdateServiceOptions);
    private checkMcpSchemaUpdate;
    checkQqdocs(): Promise<CloudocUpdateInfo>;
    checkWps(): Promise<CloudocUpdateInfo>;
    private fetchNpmLatest;
    checkFeishu(): Promise<CloudocUpdateInfo>;
    checkDingtalk(): Promise<CloudocUpdateInfo>;
    checkAll(force?: boolean): Promise<CloudocUpdateReport>;
}
//# sourceMappingURL=updates.d.ts.map