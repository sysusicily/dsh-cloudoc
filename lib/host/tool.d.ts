import { type CloudocProviderId } from '../shared/protocol.js';
import type { CloudocService } from './service.js';
/**
 * Structural subset of DSH 0.4+ Host ToolDefinition (`@deepseek-ai/dsh-tools`)
 * so this plugin stays decoupled from host-internal tool packages while satisfying
 * `assertToolDefinition` and `assertSupportedJsonSchema`.
 */
export interface HostToolContentBlock {
    type: 'text';
    text: string;
}
export interface HostToolOutputSpec {
    schema: Record<string, unknown>;
    render(args: unknown, value: unknown): HostToolContentBlock[];
}
export interface HostToolDefinition {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    output: HostToolOutputSpec;
    execute(args: unknown): Promise<Record<string, unknown>>;
}
declare const CONFIGURE_ACTIONS: readonly ["probe", "open_auth_page", "save_credentials", "install_cli", "login_cli", "logout_cli", "clear_config", "upgrade_cli", "test_connection"];
export type ConfigureCloudocAction = (typeof CONFIGURE_ACTIONS)[number];
export interface ReadCloudocToolArgs {
    provider: CloudocProviderId;
    id: string;
    url?: string;
    offset?: number;
    maxChars?: number;
}
export interface ConfigureCloudocToolArgs {
    action: ConfigureCloudocAction;
    provider?: CloudocProviderId;
    qqdocsToken?: string;
    feishuAppId?: string;
    feishuAppSecret?: string;
    feishuEnableWiki?: boolean;
    dingtalkProfile?: string;
    dingtalkEnableWiki?: boolean;
    force?: boolean;
}
export declare function validateReadCloudocArgs(args: unknown): ReadCloudocToolArgs;
export declare function validateConfigureCloudocArgs(args: unknown): ConfigureCloudocToolArgs;
export declare function createReadCloudocToolDefinition(service: CloudocService): HostToolDefinition;
export declare function createConfigureCloudocToolDefinition(service: CloudocService): HostToolDefinition;
export declare function registerCloudocTool(ctx: unknown, tool: HostToolDefinition): (() => void) | undefined;
export {};
//# sourceMappingURL=tool.d.ts.map