import { CloudocUpstreamError } from './provider.js'
import type { CloudocProviderId } from '../shared/protocol.js'

export interface McpToolDescriptor {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
}

export interface McpToolCallResponse {
  content?: Array<{ type: string; text?: string; [key: string]: unknown }>
  structuredContent?: unknown
  isError?: boolean
}

export interface McpHttpClientOptions {
  provider: CloudocProviderId
  endpoint: string
  authorizationHeader: string
  actionUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

interface JsonRpcResponse<T = unknown> {
  jsonrpc?: string
  id?: number | string
  result?: T
  error?: { code?: number; message?: string; data?: unknown }
}

function parseSseOrJson<T>(rawText: string, contentType: string): JsonRpcResponse<T> {
  const trimmed = rawText.trim()
  if (!trimmed) {
    throw new Error('Empty MCP response body')
  }
  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const lines = trimmed.split(/\r?\n/)
    let lastJson: JsonRpcResponse<T> | undefined
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        lastJson = JSON.parse(payload) as JsonRpcResponse<T>
      } catch {
        // Ignore non-JSON SSE keepalives
      }
    }
    if (lastJson) return lastJson
    throw new Error('No JSON-RPC frame found in SSE response')
  }
  return JSON.parse(trimmed) as JsonRpcResponse<T>
}

/**
 * Lightweight Streamable HTTP MCP client shared by Tencent Docs MCP and WPS Skill Hub MCP.
 */
export class McpHttpClient {
  private readonly provider: CloudocProviderId
  private readonly endpoint: string
  private readonly authorizationHeader: string
  private readonly actionUrl?: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private sessionId?: string
  private nextId = 1

  constructor(options: McpHttpClientOptions) {
    this.provider = options.provider
    this.endpoint = options.endpoint
    this.authorizationHeader = options.authorizationHeader
    this.actionUrl = options.actionUrl
    this.timeoutMs = options.timeoutMs ?? 15_000
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  private async rpc<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    const id = this.nextId++

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: this.authorizationHeader,
    }
    if (this.sessionId) {
      headers['Mcp-Session-Id'] = this.sessionId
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
      })

      const newSessionId = response.headers.get('mcp-session-id')
      if (newSessionId) {
        this.sessionId = newSessionId
      }

      if (response.status === 401 || response.status === 403) {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'unauthenticated',
          status: response.status,
          message: `Authentication failed (HTTP ${response.status}). Please refresh your personal token.`,
          actionUrl: this.actionUrl,
        })
      }
      if (response.status === 429) {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'rate_limited',
          status: 429,
          message: 'Upstream MCP rate limit exceeded (HTTP 429).',
        })
      }
      if (!response.ok) {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'upstream_error',
          status: response.status,
          message: `MCP endpoint returned HTTP ${response.status}.`,
        })
      }

      const contentType = response.headers.get('content-type') ?? ''
      const rawText = await response.text()
      const parsed = parseSseOrJson<T>(rawText, contentType)

      if (parsed.error) {
        const msg = parsed.error.message ?? `MCP JSON-RPC error (${parsed.error.code ?? 'unknown'})`
        const lower = msg.toLowerCase()
        if (lower.includes('unauth') || lower.includes('token') || lower.includes('forbidden')) {
          throw new CloudocUpstreamError({
            provider: this.provider,
            code: 'unauthenticated',
            message: msg,
            actionUrl: this.actionUrl,
          })
        }
        if (lower.includes('rate') || lower.includes('limit') || lower.includes('quota')) {
          throw new CloudocUpstreamError({
            provider: this.provider,
            code: 'rate_limited',
            message: msg,
          })
        }
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'upstream_error',
          message: msg,
        })
      }

      if (parsed.result === undefined) {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'upstream_error',
          message: `MCP method "${method}" returned an empty result.`,
        })
      }

      return parsed.result
    } catch (error) {
      if (error instanceof CloudocUpstreamError) throw error
      if (error instanceof Error && error.name === 'AbortError') {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'timeout',
          message: `MCP request "${method}" timed out after ${this.timeoutMs}ms.`,
        })
      }
      throw new CloudocUpstreamError({
        provider: this.provider,
        code: 'upstream_error',
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      clearTimeout(timer)
    }
  }

  async initialize(): Promise<Record<string, unknown>> {
    return this.rpc<Record<string, unknown>>('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'dsh-cloudoc', version: '0.1.0' },
    })
  }

  async listTools(): Promise<McpToolDescriptor[]> {
    const res = await this.rpc<{ tools?: McpToolDescriptor[] }>('tools/list', {})
    return Array.isArray(res.tools) ? res.tools : []
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolCallResponse> {
    const res = await this.rpc<McpToolCallResponse>('tools/call', {
      name,
      arguments: args,
    })
    if (res.isError) {
      const errText = extractMcpText(res) || `MCP tool "${name}" returned an error.`
      const lower = errText.toLowerCase()
      if (lower.includes('401') || lower.includes('unauth') || lower.includes('token')) {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'unauthenticated',
          message: errText,
          actionUrl: this.actionUrl,
        })
      }
      if (lower.includes('429') || lower.includes('rate') || lower.includes('quota')) {
        throw new CloudocUpstreamError({
          provider: this.provider,
          code: 'rate_limited',
          message: errText,
        })
      }
      throw new CloudocUpstreamError({
        provider: this.provider,
        code: 'upstream_error',
        message: errText,
      })
    }
    return res
  }
}

export function extractMcpText(res: McpToolCallResponse): string {
  if (!Array.isArray(res.content)) return ''
  return res.content
    .filter((block) => block && typeof block.text === 'string')
    .map((block) => block.text as string)
    .join('\n')
    .trim()
}

export function extractMcpJson(res: McpToolCallResponse): unknown {
  if (res.structuredContent !== undefined) return res.structuredContent
  const text = extractMcpText(res)
  if (!text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}
