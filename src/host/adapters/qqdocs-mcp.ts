import type {
  CloudocNode,
  CloudocNodeKind,
  CloudocProviderStatus,
  CloudocReadRequest,
  CloudocReadResult,
  CloudocView,
} from '../../shared/protocol.js'
import type { CloudocConfigStore } from '../config.js'
import { extractMcpJson, extractMcpText, McpHttpClient, type McpToolDescriptor } from '../mcp-client.js'
import {
  CloudocUpstreamError,
  type CloudocProvider,
  type ProviderListOptions,
  type ProviderListPage,
  type ProviderSearchOptions,
} from '../provider.js'

export const QQDOCS_MCP_AUTH_URL = 'https://docs.qq.com/open/auth/mcp.html'

export interface QqdocsMcpAdapterOptions {
  configStore: CloudocConfigStore
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

interface DiscoveredTools {
  listTool: string
  recentTool?: string
  searchTool: string
  readTool: string
  rawNames: string[]
}

const DEFAULT_TOOLS: DiscoveredTools = {
  listTool: 'manage.folder_list',
  recentTool: 'manage.recent_online_file',
  searchTool: 'manage.search_file',
  readTool: 'smartcanvas.read',
  rawNames: [],
}

function pickTool(tools: McpToolDescriptor[], candidates: string[], fallback: string): string {
  const names = tools.map((t) => t.name)
  for (const exact of candidates) {
    if (names.includes(exact)) return exact
  }
  for (const needle of candidates) {
    const found = names.find((n) => n.toLowerCase().includes(needle.toLowerCase()))
    if (found) return found
  }
  return fallback
}

function mapQqdocsKind(rawType: unknown, title: string, url?: string): CloudocNodeKind {
  const s = String(rawType ?? '').toLowerCase()
  const lowerTitle = title.toLowerCase()
  const lowerUrl = (url ?? '').toLowerCase()
  if (s.includes('folder') || s.includes('dir') || s === '0') return 'folder'
  if (s.includes('sheet') || s.includes('excel') || lowerTitle.endsWith('.xlsx') || lowerUrl.includes('/sheet/')) {
    return 'sheet'
  }
  if (s.includes('slide') || s.includes('ppt') || lowerTitle.endsWith('.pptx') || lowerUrl.includes('/slide/')) {
    return 'slide'
  }
  if (s.includes('wiki') || s.includes('space')) return 'wiki'
  if (
    s.includes('doc') ||
    s.includes('canvas') ||
    s.includes('word') ||
    s.includes('mind') ||
    s.includes('pdf') ||
    lowerUrl.includes('/doc/') ||
    lowerUrl.includes('/pdf/') ||
    lowerUrl.includes('/form/')
  ) {
    return 'doc'
  }
  return 'other'
}

function parseTimestamp(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val < 10_000_000_000 ? val * 1000 : val
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    const num = Number(val)
    if (Number.isFinite(num)) return num < 10_000_000_000 ? num * 1000 : num
    const parsed = Date.parse(val)
    if (!Number.isNaN(parsed)) return parsed
  }
  return undefined
}

function extractNodeArray(payload: unknown): { rows: Record<string, unknown>[]; nextCursor?: string } {
  if (Array.isArray(payload)) {
    return { rows: payload.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') }
  }
  if (!payload || typeof payload !== 'object') return { rows: [] }
  const obj = payload as Record<string, unknown>
  const nested = (obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj)
  const listCandidate =
    nested.nodes ?? nested.files ?? nested.items ?? nested.list ?? nested.records ?? obj.nodes ?? obj.files ?? []
  const rows = Array.isArray(listCandidate)
    ? listCandidate.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    : []
  const cursorRaw = nested.nextCursor ?? nested.next_cursor ?? nested.next_page_token ?? nested.pageToken
  const nextCursor = typeof cursorRaw === 'string' && cursorRaw.length > 0 ? cursorRaw : undefined
  return { rows, nextCursor }
}

function normalizeQqdocsNode(row: Record<string, unknown>, fallbackParentId: string | null): CloudocNode | null {
  const idRaw = row.id ?? row.fileId ?? row.file_id ?? row.nodeId ?? row.node_id ?? row.docId
  if (typeof idRaw !== 'string' && typeof idRaw !== 'number') return null
  const id = String(idRaw).trim()
  if (!id) return null

  const titleRaw = row.title ?? row.name ?? row.fileName ?? row.file_name ?? id
  const title = String(titleRaw).trim() || id
  const urlRaw = row.url ?? row.file_url ?? row.fileUrl ?? row.link ?? row.docUrl ?? row.shareUrl
  const url = typeof urlRaw === 'string' && urlRaw.length > 0 ? urlRaw : undefined
  const isFolder = row.is_folder === true || row.isFolder === true
  const kind: CloudocNodeKind = isFolder
    ? 'folder'
    : mapQqdocsKind(row.type ?? row.fileType ?? row.file_type ?? row.nodeType ?? row.ext ?? row.extension, title, url)
  const parentRaw = row.parentId ?? row.parent_id ?? fallbackParentId
  const parentId = typeof parentRaw === 'string' && parentRaw.trim().length > 0 ? parentRaw.trim() : null
  const pathRaw = row.pathLabel ?? row.pathName ?? row.path_name ?? row.path

  return {
    provider: 'qqdocs',
    id,
    parentId,
    kind,
    title,
    url,
    updatedAt: parseTimestamp(
      row.updatedAt ?? row.modifyTime ?? row.modify_time ?? row.mtime ?? row.lastModifyTime ?? row.last_view_time,
    ),
    pathLabel: typeof pathRaw === 'string' && pathRaw.length > 0 ? pathRaw : undefined,
  }
}

function mapViewToListType(view: CloudocView): string {
  switch (view) {
    case 'recent':
      return 'RECENT'
    case 'starred':
      return 'STAR'
    case 'shared':
      return 'SHARED'
    case 'my_docs':
    default:
      return 'MY_DOC'
  }
}

/**
 * Tencent Docs personal edition adapter backed by the official remote Streamable HTTP MCP
 * (`https://docs.qq.com/openapi/mcp`). Strictly passes the personal token in `Authorization`.
 */
export class QqdocsMcpAdapter implements CloudocProvider {
  readonly id = 'qqdocs' as const
  private readonly configStore: CloudocConfigStore
  private readonly fetchImpl?: typeof fetch
  private readonly timeoutMs?: number
  private discovered?: DiscoveredTools

  constructor(options: QqdocsMcpAdapterOptions) {
    this.configStore = options.configStore
    this.fetchImpl = options.fetchImpl
    this.timeoutMs = options.timeoutMs
  }

  private createClient(): McpHttpClient {
    const cfg = this.configStore.getEffectiveConfig().qqdocs
    if (!cfg.token) {
      throw new CloudocUpstreamError({
        provider: 'qqdocs',
        code: 'unconfigured',
        message: 'Tencent Docs personal MCP token is not configured.',
        actionUrl: QQDOCS_MCP_AUTH_URL,
      })
    }
    return new McpHttpClient({
      provider: 'qqdocs',
      endpoint: cfg.endpoint,
      // Tencent Docs MCP requires the raw personal token in the `Authorization` header.
      authorizationHeader: cfg.token,
      actionUrl: QQDOCS_MCP_AUTH_URL,
      timeoutMs: this.timeoutMs,
      fetchImpl: this.fetchImpl,
    })
  }

  private resolveDiscovered(tools: McpToolDescriptor[]): DiscoveredTools {
    const names = tools.map((t) => t.name)
    return {
      listTool: pickTool(
        tools,
        ['manage.folder_list', 'query_space_node', 'list_space_nodes', 'list_files', 'folder_list'],
        DEFAULT_TOOLS.listTool,
      ),
      recentTool: names.includes('manage.recent_online_file') ? 'manage.recent_online_file' : undefined,
      searchTool: pickTool(
        tools,
        ['manage.search_file', 'search_space_file', 'search_files', 'search_doc', 'search'],
        DEFAULT_TOOLS.searchTool,
      ),
      readTool: pickTool(
        tools,
        [
          'smartcanvas.read',
          'get_smartcanvas_content',
          'read_smartcanvas',
          'get_doc_content',
          'read_doc',
          'read_file',
          'export_doc',
          'smartcanvas',
        ],
        DEFAULT_TOOLS.readTool,
      ),
      rawNames: names,
    }
  }

  private async ensureTools(client: McpHttpClient): Promise<DiscoveredTools> {
    if (this.discovered) return this.discovered
    try {
      const tools = await client.listTools()
      this.discovered = this.resolveDiscovered(tools)
    } catch (error) {
      if (error instanceof CloudocUpstreamError && error.code === 'unauthenticated') {
        throw error
      }
      this.discovered = { ...DEFAULT_TOOLS }
    }
    return this.discovered
  }

  async upgradeCli(): Promise<{ ok: boolean; message: string }> {
    // Cloud-hosted MCP refresh: clear cached tool discovery ONLY; never touch saved personal token
    this.discovered = undefined
    const status = await this.probe()
    if (status.state !== 'connected') {
      return {
        ok: false,
        message: status.message || '刷新腾讯文档云端 MCP 能力失败，请检查网络或 Token 状态。',
      }
    }
    return {
      ok: true,
      message: `已刷新腾讯文档云端 MCP 工具清单（${status.accountLabel || 'connected'}），原有个人授权保持有效。`,
    }
  }

  async probe(): Promise<CloudocProviderStatus> {
    const cfg = this.configStore.getEffectiveConfig().qqdocs
    const now = Date.now()
    if (!cfg.token) {
      return {
        provider: 'qqdocs',
        state: 'unconfigured',
        transport: 'Remote HTTP MCP',
        quotaHint: '免费个人额度约 2,000 次/天',
        message: '尚未配置腾讯文档个人 MCP Token',
        actionUrl: QQDOCS_MCP_AUTH_URL,
        checkedAt: now,
      }
    }

    try {
      const client = this.createClient()
      await client.initialize().catch(() => {})
      const tools = await client.listTools()
      this.discovered = this.resolveDiscovered(tools)
      return {
        provider: 'qqdocs',
        state: 'connected',
        transport: 'Remote HTTP MCP',
        accountLabel: `MCP (${tools.length} tools)`,
        quotaHint: '免费个人额度约 2,000 次/天',
        actionUrl: QQDOCS_MCP_AUTH_URL,
        checkedAt: Date.now(),
      }
    } catch (error) {
      if (error instanceof CloudocUpstreamError) {
        return {
          provider: 'qqdocs',
          state: error.code === 'unauthenticated' ? 'unauthenticated' : error.code === 'rate_limited' ? 'rate_limited' : 'error',
          transport: 'Remote HTTP MCP',
          quotaHint: '免费个人额度约 2,000 次/天',
          message: error.message,
          actionUrl: QQDOCS_MCP_AUTH_URL,
          checkedAt: Date.now(),
        }
      }
      return {
        provider: 'qqdocs',
        state: 'error',
        transport: 'Remote HTTP MCP',
        message: error instanceof Error ? error.message : String(error),
        actionUrl: QQDOCS_MCP_AUTH_URL,
        checkedAt: Date.now(),
      }
    }
  }

  async listChildren(options: ProviderListOptions): Promise<ProviderListPage> {
    const client = this.createClient()
    const tools = await this.ensureTools(client)

    let toolName = tools.listTool
    let args: Record<string, unknown>

    if (options.view === 'recent' && !options.parentId && tools.recentTool) {
      toolName = tools.recentTool
      args = {
        num: options.cursor ? Number(options.cursor) || 1 : 1,
        count: 20,
        order_by: 0,
      }
    } else if (tools.listTool === 'manage.folder_list') {
      args = {
        folder_id: options.parentId ?? '',
        start: options.cursor ? Number(options.cursor) || 0 : 0,
      }
    } else {
      args = {
        listType: mapViewToListType(options.view),
        parentId: options.parentId ?? '',
        limit: 50,
      }
      if (options.cursor) args.cursor = options.cursor
    }

    const res = await client.callTool(toolName, args)
    const parsed = extractMcpJson(res)
    const { rows, nextCursor } = extractNodeArray(parsed)
    const items = rows
      .map((row) => normalizeQqdocsNode(row, options.parentId ?? null))
      .filter((n): n is CloudocNode => n !== null)
    return { items, nextCursor }
  }

  async search(options: ProviderSearchOptions): Promise<ProviderListPage> {
    const client = this.createClient()
    const tools = await this.ensureTools(client)
    const args =
      tools.searchTool === 'manage.search_file'
        ? {
            search_key: options.query,
            size: 20,
            disable_ai_search: true,
          }
        : {
            keyword: options.query,
            limit: 30,
          }
    const res = await client.callTool(tools.searchTool, args)
    const parsed = extractMcpJson(res)
    const { rows, nextCursor } = extractNodeArray(parsed)
    const items = rows
      .map((row) => normalizeQqdocsNode(row, null))
      .filter((n): n is CloudocNode => n !== null)
    return { items, nextCursor }
  }

  async readContent(request: CloudocReadRequest): Promise<CloudocReadResult> {
    const client = this.createClient()
    const tools = await this.ensureTools(client)
    const args =
      tools.readTool === 'smartcanvas.read'
        ? {
            file_id: request.id,
            format: 'mdx',
          }
        : {
            fileId: request.id,
            docId: request.id,
            ...(request.url ? { url: request.url } : {}),
          }
    const res = await client.callTool(tools.readTool, args)
    const parsed = extractMcpJson(res)
    let text = ''
    let title: string | undefined
    if (typeof parsed === 'string') {
      text = parsed
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>
      const candidate = obj.markdown ?? obj.content ?? obj.text ?? (obj.data as Record<string, unknown> | undefined)?.content
      text = typeof candidate === 'string' ? candidate : JSON.stringify(parsed, null, 2)
      if (typeof obj.title === 'string') title = obj.title
    } else {
      text = extractMcpText(res)
    }

    return {
      provider: 'qqdocs',
      id: request.id,
      title,
      url: request.url,
      format: 'markdown',
      content: text,
      truncated: false,
      totalChars: text.length,
    }
  }
}
