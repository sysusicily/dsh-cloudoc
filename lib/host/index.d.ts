/**
 * Host entry point for `@sysusicily/dsh-cloudoc`.
 */
import type { Context } from '@deepseek-ai/cordis';
import { CloudocConfigStore } from './config.js';
import { CloudocRemote, type CloudocRemoteOptions } from './remote.js';
export declare const name = "@sysusicily/dsh-cloudoc";
export declare const inject: readonly [];
export declare function apply(ctx: Context, config?: CloudocRemoteOptions): CloudocRemote;
export default class CloudocPlugin {
    static inject: readonly [];
    readonly remote: CloudocRemote;
    constructor(ctx: Context, config?: CloudocRemoteOptions);
}
export { CloudocConfigStore, CloudocRemote };
export type { CloudocRemoteOptions };
//# sourceMappingURL=index.d.ts.map