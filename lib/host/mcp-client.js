import { CloudocUpstreamError } from './provider.js';
function parseSseOrJson(rawText, contentType) {
    const trimmed = rawText.trim();
    if (!trimmed) {
        throw new Error('Empty MCP response body');
    }
    if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
        const lines = trimmed.split(/\r?\n/);
        let lastJson;
        for (const line of lines) {
            if (!line.startsWith('data:'))
                continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]')
                continue;
            try {
                lastJson = JSON.parse(payload);
            }
            catch {
                // Ignore non-JSON SSE keepalives
            }
        }
        if (lastJson)
            return lastJson;
        throw new Error('No JSON-RPC frame found in SSE response');
    }
    return JSON.parse(trimmed);
}
/**
 * Lightweight Streamable HTTP MCP client shared by Tencent Docs MCP and WPS Skill Hub MCP.
 */
export class McpHttpClient {
    provider;
    endpoint;
    authorizationHeader;
    actionUrl;
    timeoutMs;
    fetchImpl;
    sessionId;
    nextId = 1;
    constructor(options) {
        this.provider = options.provider;
        this.endpoint = options.endpoint;
        this.authorizationHeader = options.authorizationHeader;
        this.actionUrl = options.actionUrl;
        this.timeoutMs = options.timeoutMs ?? 15_000;
        this.fetchImpl = options.fetchImpl ?? fetch;
    }
    async rpc(method, params) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        const id = this.nextId++;
        const headers = {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Authorization: this.authorizationHeader,
        };
        if (this.sessionId) {
            headers['Mcp-Session-Id'] = this.sessionId;
        }
        try {
            const response = await this.fetchImpl(this.endpoint, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id,
                    method,
                    ...(params !== undefined ? { params } : {}),
                }),
                signal: controller.signal,
            });
            const newSessionId = response.headers.get('mcp-session-id');
            if (newSessionId) {
                this.sessionId = newSessionId;
            }
            if (response.status === 401 || response.status === 403) {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'unauthenticated',
                    status: response.status,
                    message: `Authentication failed (HTTP ${response.status}). Please refresh your personal token.`,
                    actionUrl: this.actionUrl,
                });
            }
            if (response.status === 429) {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'rate_limited',
                    status: 429,
                    message: 'Upstream MCP rate limit exceeded (HTTP 429).',
                });
            }
            if (!response.ok) {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'upstream_error',
                    status: response.status,
                    message: `MCP endpoint returned HTTP ${response.status}.`,
                });
            }
            const contentType = response.headers.get('content-type') ?? '';
            const rawText = await response.text();
            const parsed = parseSseOrJson(rawText, contentType);
            if (parsed.error) {
                const msg = parsed.error.message ?? `MCP JSON-RPC error (${parsed.error.code ?? 'unknown'})`;
                const lower = msg.toLowerCase();
                if (lower.includes('unauth') || lower.includes('token') || lower.includes('forbidden')) {
                    throw new CloudocUpstreamError({
                        provider: this.provider,
                        code: 'unauthenticated',
                        message: msg,
                        actionUrl: this.actionUrl,
                    });
                }
                if (lower.includes('rate') || lower.includes('limit') || lower.includes('quota')) {
                    throw new CloudocUpstreamError({
                        provider: this.provider,
                        code: 'rate_limited',
                        message: msg,
                    });
                }
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'upstream_error',
                    message: msg,
                });
            }
            if (parsed.result === undefined) {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'upstream_error',
                    message: `MCP method "${method}" returned an empty result.`,
                });
            }
            return parsed.result;
        }
        catch (error) {
            if (error instanceof CloudocUpstreamError)
                throw error;
            if (error instanceof Error && error.name === 'AbortError') {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'timeout',
                    message: `MCP request "${method}" timed out after ${this.timeoutMs}ms.`,
                });
            }
            throw new CloudocUpstreamError({
                provider: this.provider,
                code: 'upstream_error',
                message: error instanceof Error ? error.message : String(error),
            });
        }
        finally {
            clearTimeout(timer);
        }
    }
    async initialize() {
        return this.rpc('initialize', {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'dsh-cloudoc', version: '0.1.0' },
        });
    }
    async listTools() {
        const res = await this.rpc('tools/list', {});
        return Array.isArray(res.tools) ? res.tools : [];
    }
    async callTool(name, args) {
        const res = await this.rpc('tools/call', {
            name,
            arguments: args,
        });
        if (res.isError) {
            const errText = extractMcpText(res) || `MCP tool "${name}" returned an error.`;
            const lower = errText.toLowerCase();
            if (lower.includes('401') || lower.includes('unauth') || lower.includes('token')) {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'unauthenticated',
                    message: errText,
                    actionUrl: this.actionUrl,
                });
            }
            if (lower.includes('429') || lower.includes('rate') || lower.includes('quota')) {
                throw new CloudocUpstreamError({
                    provider: this.provider,
                    code: 'rate_limited',
                    message: errText,
                });
            }
            throw new CloudocUpstreamError({
                provider: this.provider,
                code: 'upstream_error',
                message: errText,
            });
        }
        return res;
    }
}
export function extractMcpText(res) {
    if (!Array.isArray(res.content))
        return '';
    return res.content
        .filter((block) => block && typeof block.text === 'string')
        .map((block) => block.text)
        .join('\n')
        .trim();
}
export function extractMcpJson(res) {
    if (res.structuredContent !== undefined)
        return res.structuredContent;
    const text = extractMcpText(res);
    if (!text)
        return undefined;
    try {
        return JSON.parse(text);
    }
    catch {
        return text;
    }
}
//# sourceMappingURL=mcp-client.js.map