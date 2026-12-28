import type { CloudocProviderId } from '../shared/protocol.js';
export interface McpToolDescriptor {
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
}
export interface McpToolCallResponse {
    content?: Array<{
        type: string;
        text?: string;
        [key: string]: unknown;
    }>;
    structuredContent?: unknown;
    isError?: boolean;
}
export interface McpHttpClientOptions {
    provider: CloudocProviderId;
    endpoint: string;
    authorizationHeader: string;
    actionUrl?: string;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
}
/**
 * Lightweight Streamable HTTP MCP client shared by Tencent Docs MCP and WPS Skill Hub MCP.
 */
export declare class McpHttpClient {
    private readonly provider;
    private readonly endpoint;
    private readonly authorizationHeader;
    private readonly actionUrl?;
    private readonly timeoutMs;
    private readonly fetchImpl;
    private sessionId?;
    private nextId;
    constructor(options: McpHttpClientOptions);
    private rpc;
    initialize(): Promise<Record<string, unknown>>;
    listTools(): Promise<McpToolDescriptor[]>;
    callTool(name: string, args: Record<string, unknown>): Promise<McpToolCallResponse>;
}
export declare function extractMcpText(res: McpToolCallResponse): string;
export declare function extractMcpJson(res: McpToolCallResponse): unknown;
//# sourceMappingURL=mcp-client.d.ts.map