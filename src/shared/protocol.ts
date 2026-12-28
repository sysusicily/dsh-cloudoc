/**
 * Shared protocol types and pure helpers for `@sysusicily/dsh-cloudoc`.
 */

export type CloudocProviderId = 'qqdocs' | 'wps' | 'feishu' | 'dingtalk'

export type CloudocProviderFilter = CloudocProviderId | 'all'

export type CloudocView = 'my_docs' | 'recent' | 'starred' | 'shared'

export type CloudocNodeKind = 'folder' | 'doc' | 'sheet' | 'slide' | 'wiki' | 'other'

export type CloudocConnectionState =
  | 'connected'
  | 'unconfigured'
  | 'unauthenticated'
  | 'missing_cli'
  | 'rate_limited'
  | 'error'

export type FeishuTransportMode = 'cli' | 'mcp'

export const ALL_PROVIDER_IDS: readonly CloudocProviderId[] = ['qqdocs', 'wps', 'feishu', 'dingtalk'] as const
export const MAX_CITATIONS_PER_MESSAGE = 8
export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000
export const DEFAULT_SEARCH_CACHE_TTL_MS = 60 * 1000
export const DEFAULT_MAX_CONTENT_CHARS = 12_000

export interface CloudocNode {
  provider: CloudocProviderId
  id: string
  parentId: string | null
  kind: CloudocNodeKind
  title: string
  url?: string
  updatedAt?: number
  pathLabel?: string
  driveId?: string
}

export interface CloudocCitation {
  provider: CloudocProviderId
  id: string
  kind: CloudocNodeKind
  title: string
  url?: string
  pathLabel?: string
}

export interface CloudocProviderError {
  provider: CloudocProviderId
  code: 'unconfigured' | 'unauthenticated' | 'missing_cli' | 'rate_limited' | 'timeout' | 'upstream_error'
  message: string
  actionUrl?: string
}

export interface CloudocListRequest {
  provider: CloudocProviderFilter
  parentId?: string | null
  driveId?: string
  view?: CloudocView
  cursor?: string
  forceRefresh?: boolean
}

export interface CloudocSearchRequest {
  provider: CloudocProviderFilter
  query: string
  view?: CloudocView
  forceRefresh?: boolean
}

export interface CloudocListResult {
  items: CloudocNode[]
  nextCursor?: string
  stale: boolean
  cachedAt?: number
  providerErrors: CloudocProviderError[]
}

export interface CloudocReadRequest {
  provider: CloudocProviderId
  id: string
  url?: string
  /** Optional 0-based character offset for agent-driven segmented reading (defaults to 0). */
  offset?: number
  /** Optional explicit chunk size; omit to return full content without forced truncation. */
  maxChars?: number
}

export interface CloudocReadResult {
  provider: CloudocProviderId
  id: string
  title?: string
  url?: string
  format: 'markdown' | 'plain'
  content: string
  truncated: boolean
  totalChars: number
  offset?: number
  nextOffset?: number
  hasMore?: boolean
  warnings?: string[]
}

export interface CloudocAccountProfile {
  id: string
  label: string
  corpId?: string
  corpName?: string
  userId?: string
  userName?: string
  isCurrent?: boolean
}

export interface CloudocProviderStatus {
  provider: CloudocProviderId
  state: CloudocConnectionState
  transport: string
  accountLabel?: string
  profiles?: CloudocAccountProfile[]
  cliVersion?: string
  quotaHint?: string
  quotaWarning?: boolean
  message?: string
  actionUrl?: string
  installCommand?: string
  checkedAt: number
}

export interface CloudocProbeReport {
  providers: CloudocProviderStatus[]
  cacheEntries: number
  checkedAt: number
}

export interface CloudocPublicSettings {
  showComposerBar: boolean
  autoCheckUpdates: boolean
  cacheTtlMinutes: number
  maxContentChars: number
  qqdocs: {
    hasToken: boolean
    maskedToken: string
    endpoint: string
  }
  wps: {
    cliPath: string
  }
  feishu: {
    transport: FeishuTransportMode
    cliPath: string
    hasAppId: boolean
    maskedAppId: string
    hasAppSecret: boolean
    maskedAppSecret: string
    enableWiki: boolean
    cacheTtlMinutes: number
  }
  dingtalk: {
    cliPath: string
    profile: string
    enableWiki: boolean
  }
}

export interface CloudocSaveSettingsInput {
  showComposerBar?: boolean
  autoCheckUpdates?: boolean
  cacheTtlMinutes?: number
  maxContentChars?: number
  qqdocs?: {
    token?: string
    endpoint?: string
  }
  wps?: {
    cliPath?: string
  }
  feishu?: {
    transport?: FeishuTransportMode
    cliPath?: string
    appId?: string
    appSecret?: string
    enableWiki?: boolean
    cacheTtlMinutes?: number
  }
  dingtalk?: {
    cliPath?: string
    profile?: string
    enableWiki?: boolean
  }
}

export interface ClearCacheResult {
  cleared: number
  remaining: number
}

export type CloudocSetupAction =
  | 'open_auth_page'
  | 'install_cli'
  | 'login_cli'
  | 'logout_cli'
  | 'clear_config'
  | 'test_connection'
  | 'upgrade_cli'

export interface CloudocSetupActionRequest {
  provider: CloudocProviderId
  action: CloudocSetupAction
}

export interface CloudocSetupActionResult {
  provider: CloudocProviderId
  action: CloudocSetupAction
  ok: boolean
  message: string
  status?: CloudocProviderStatus
  sampleTitles?: string[]
  sampleCount?: number
}

export type CloudocUpdateStatus =
  | 'up_to_date'
  | 'update_available'
  | 'schema_changed'
  | 'not_installed'
  | 'unconfigured'
  | 'check_failed'

export interface CloudocUpdateInfo {
  provider: CloudocProviderId
  target: string
  currentVersion?: string
  latestVersion?: string
  hasUpdate: boolean
  schemaChanged?: boolean
  addedTools?: string[]
  canAutoUpgrade: boolean
  upgradeCommand?: string
  status: CloudocUpdateStatus
  message?: string
  checkedAt: number
}

export interface CloudocUpdateReport {
  updates: CloudocUpdateInfo[]
  checkedAt: number
  fromCache: boolean
}

export function maskSecret(value?: string): string {
  if (!value) return ''
  const trimmed = value.trim()
  if (trimmed.length === 0) return ''
  if (trimmed.length <= 6) return '••••••'
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`
}

export function citationKey(citation: Pick<CloudocCitation, 'provider' | 'id'>): string {
  return `${citation.provider}:${citation.id}`
}

export function normalizeCitations(citations: CloudocCitation[]): CloudocCitation[] {
  const seen = new Set<string>()
  const out: CloudocCitation[] = []
  for (const item of citations) {
    if (!item || !item.provider || !item.id || !item.title) continue
    const key = citationKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      provider: item.provider,
      id: item.id,
      kind: item.kind ?? 'doc',
      title: item.title,
      url: item.url,
      pathLabel: item.pathLabel,
    })
    if (out.length >= MAX_CITATIONS_PER_MESSAGE) break
  }
  return out
}

export function formatCitationsPromptBlock(citations: CloudocCitation[]): string {
  const clean = normalizeCitations(citations)
  if (clean.length === 0) return ''
  const lines = [
    '[Referenced Personal Cloud Documents]',
    'The user attached the following lightweight cloud document citations. Call the `read_cloudoc` tool with `provider` and `id` only when you need to inspect their full contents:',
  ]
  for (const c of clean) {
    const parts = [`- [${c.provider}] ${c.title} (id=${c.id}, kind=${c.kind})`]
    if (c.pathLabel) parts.push(`path="${c.pathLabel}"`)
    if (c.url) parts.push(`url=${c.url}`)
    lines.push(parts.join(' '))
  }
  return lines.join('\n')
}
