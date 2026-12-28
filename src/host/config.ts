import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  DEFAULT_MAX_CONTENT_CHARS,
  maskSecret,
  type CloudocPublicSettings,
  type CloudocSaveSettingsInput,
  type CloudocUpdateReport,
  type FeishuTransportMode,
} from '../shared/protocol.js'

export const DEFAULT_QQDOCS_MCP_ENDPOINT = 'https://docs.qq.com/openapi/mcp'
export const DEFAULT_CACHE_TTL_MINUTES = 5
export const DEFAULT_FEISHU_CACHE_TTL_MINUTES = 15
export const DEFAULT_UPDATE_CHECK_INTERVAL_HOURS = 24

export interface McpSchemaSnapshot {
  serverVersion?: string
  toolNames: string[]
  updatedAt: number
}

export interface CloudocStoredConfig {
  showComposerBar: boolean
  autoCheckUpdates: boolean
  updateCheckIntervalHours: number
  cacheTtlMinutes: number
  maxContentChars: number
  qqdocs: {
    token: string
    endpoint: string
  }
  wps: {
    cliPath: string
  }
  feishu: {
    transport: FeishuTransportMode
    cliPath: string
    appId: string
    appSecret: string
    enableWiki: boolean
    cacheTtlMinutes: number
  }
  dingtalk: {
    cliPath: string
    profile: string
    enableWiki: boolean
  }
  feishuQuota: {
    month: string
    calls: number
  }
  mcpSnapshots: Record<string, McpSchemaSnapshot>
  lastUpdateReport?: CloudocUpdateReport
}

export function currentYearMonth(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

export function createDefaultConfig(): CloudocStoredConfig {
  return {
    showComposerBar: true,
    autoCheckUpdates: true,
    updateCheckIntervalHours: DEFAULT_UPDATE_CHECK_INTERVAL_HOURS,
    cacheTtlMinutes: DEFAULT_CACHE_TTL_MINUTES,
    maxContentChars: DEFAULT_MAX_CONTENT_CHARS,
    qqdocs: {
      token: '',
      endpoint: DEFAULT_QQDOCS_MCP_ENDPOINT,
    },
    wps: {
      cliPath: 'kdocs-cli',
    },
    feishu: {
      transport: 'cli',
      cliPath: 'lark-cli',
      appId: '',
      appSecret: '',
      enableWiki: true,
      cacheTtlMinutes: DEFAULT_FEISHU_CACHE_TTL_MINUTES,
    },
    dingtalk: {
      cliPath: 'dws',
      profile: '',
      enableWiki: true,
    },
    feishuQuota: {
      month: currentYearMonth(),
      calls: 0,
    },
    mcpSnapshots: {},
  }
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function cleanString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.trim() : fallback
}

function mergeConfig(base: CloudocStoredConfig, raw: Partial<CloudocStoredConfig>): CloudocStoredConfig {
  return {
    showComposerBar: typeof raw.showComposerBar === 'boolean' ? raw.showComposerBar : base.showComposerBar,
    autoCheckUpdates: typeof raw.autoCheckUpdates === 'boolean' ? raw.autoCheckUpdates : base.autoCheckUpdates,
    updateCheckIntervalHours: clampNumber(raw.updateCheckIntervalHours, base.updateCheckIntervalHours, 1, 168),
    cacheTtlMinutes: clampNumber(raw.cacheTtlMinutes, base.cacheTtlMinutes, 1, 120),
    maxContentChars: clampNumber(raw.maxContentChars, base.maxContentChars, 1_000, 100_000),
    qqdocs: {
      token: cleanString(raw.qqdocs?.token, base.qqdocs.token),
      endpoint: cleanString(raw.qqdocs?.endpoint, base.qqdocs.endpoint) || DEFAULT_QQDOCS_MCP_ENDPOINT,
    },
    wps: {
      cliPath: cleanString(raw.wps?.cliPath, base.wps.cliPath) || 'kdocs-cli',
    },
    feishu: {
      transport:
        raw.feishu?.transport === 'mcp' ? 'mcp' : raw.feishu?.transport === 'cli' ? 'cli' : base.feishu.transport,
      cliPath: cleanString(raw.feishu?.cliPath, base.feishu.cliPath) || 'lark-cli',
      appId: cleanString(raw.feishu?.appId, base.feishu.appId),
      appSecret: cleanString(raw.feishu?.appSecret, base.feishu.appSecret),
      enableWiki: typeof raw.feishu?.enableWiki === 'boolean' ? raw.feishu.enableWiki : base.feishu.enableWiki,
      cacheTtlMinutes: clampNumber(raw.feishu?.cacheTtlMinutes, base.feishu.cacheTtlMinutes, 1, 180),
    },
    dingtalk: {
      cliPath: cleanString(raw.dingtalk?.cliPath, base.dingtalk.cliPath) || 'dws',
      profile: cleanString(raw.dingtalk?.profile, base.dingtalk.profile),
      enableWiki: typeof raw.dingtalk?.enableWiki === 'boolean' ? raw.dingtalk.enableWiki : base.dingtalk.enableWiki,
    },
    feishuQuota: {
      month: cleanString(raw.feishuQuota?.month, base.feishuQuota.month) || currentYearMonth(),
      calls: clampNumber(raw.feishuQuota?.calls, base.feishuQuota.calls, 0, 10_000_000),
    },
    mcpSnapshots:
      raw.mcpSnapshots && typeof raw.mcpSnapshots === 'object' ? { ...base.mcpSnapshots, ...raw.mcpSnapshots } : base.mcpSnapshots,
    lastUpdateReport: raw.lastUpdateReport ?? base.lastUpdateReport,
  }
}

export function resolveProfileDirectory(ctx?: unknown): string {
  const envDir = process.env.DSH_CLOUDOC_PROFILE_DIR
  if (envDir && envDir.trim().length > 0) return envDir.trim()

  if (ctx && typeof ctx === 'object') {
    const getter = ctx as { get?: (name: string, required?: boolean) => unknown }
    try {
      const profileCtx =
        typeof getter.get === 'function'
          ? (getter.get('profileContext', false) as { dir?: unknown } | undefined)
          : (ctx as { profileContext?: { dir?: unknown } }).profileContext
      if (typeof profileCtx?.dir === 'string' && profileCtx.dir.trim().length > 0) {
        return join(profileCtx.dir.trim(), 'dsh-cloudoc')
      }
    } catch {
      // Ignore missing Cordis injected service
    }
    try {
      const maybeBase =
        typeof getter.get === 'function'
          ? getter.get('baseDir', false)
          : (ctx as { baseDir?: unknown }).baseDir
      if (typeof maybeBase === 'string' && maybeBase.trim().length > 0) {
        return join(maybeBase.trim(), 'dsh-cloudoc')
      }
    } catch {
      // Ignore missing Cordis injected service
    }
  }

  const dshHome = process.env.DSH_HOME
  if (dshHome && dshHome.trim().length > 0) {
    const profile =
      process.env.DSH_PROFILE && process.env.DSH_PROFILE.trim().length > 0
        ? process.env.DSH_PROFILE.trim()
        : 'default'
    return join(dshHome.trim(), 'profiles', profile, 'dsh-cloudoc')
  }

  return join(homedir(), '.dsh', 'plugins', 'dsh-cloudoc')
}

export class CloudocConfigStore {
  readonly filePath: string
  private readonly env: NodeJS.ProcessEnv
  private state: CloudocStoredConfig

  constructor(options?: { profileDir?: string; filePath?: string; env?: NodeJS.ProcessEnv }) {
    this.env = options?.env ?? process.env
    const baseDir = options?.profileDir ?? resolveProfileDirectory()
    this.filePath = options?.filePath ?? join(baseDir, 'dsh-cloudoc.json')
    this.state = this.loadFromDisk()
  }

  private loadFromDisk(): CloudocStoredConfig {
    const defaults = createDefaultConfig()
    if (!existsSync(this.filePath)) return defaults
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<CloudocStoredConfig>
      return mergeConfig(defaults, parsed)
    } catch {
      return defaults
    }
  }

  private persist(): void {
    const dir = dirname(this.filePath)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const serialized = `${JSON.stringify(this.state, null, 2)}\n`
    writeFileSync(this.filePath, serialized, { encoding: 'utf8', mode: 0o600 })
    try {
      chmodSync(this.filePath, 0o600)
    } catch {
      // Ignore on filesystems that do not support POSIX chmod
    }
  }

  /**
   * Returns effective config with environment variable overrides applied.
   * NEVER expose this directly across RPC boundaries.
   */
  getEffectiveConfig(): CloudocStoredConfig {
    const qqToken = this.env.DSH_CLOUDOC_QQDOCS_TOKEN?.trim() || this.env.TENCENT_DOCS_TOKEN?.trim()
    const feishuAppId = this.env.DSH_CLOUDOC_FEISHU_APP_ID?.trim()
    const feishuAppSecret = this.env.DSH_CLOUDOC_FEISHU_APP_SECRET?.trim()
    const dingtalkProfile = this.env.DSH_CLOUDOC_DINGTALK_PROFILE?.trim()
    const dingtalkCliPath = this.env.DSH_CLOUDOC_DINGTALK_CLI_PATH?.trim()

    return {
      ...this.state,
      qqdocs: {
        ...this.state.qqdocs,
        token: qqToken || this.state.qqdocs.token,
      },
      feishu: {
        ...this.state.feishu,
        appId: feishuAppId || this.state.feishu.appId,
        appSecret: feishuAppSecret || this.state.feishu.appSecret,
      },
      dingtalk: {
        ...this.state.dingtalk,
        cliPath: dingtalkCliPath || this.state.dingtalk.cliPath,
        profile: dingtalkProfile || this.state.dingtalk.profile,
      },
    }
  }

  /**
   * Safe redacted projection for Shell UI and logs.
   */
  getPublicSettings(): CloudocPublicSettings {
    const eff = this.getEffectiveConfig()
    return {
      showComposerBar: eff.showComposerBar,
      autoCheckUpdates: eff.autoCheckUpdates,
      cacheTtlMinutes: eff.cacheTtlMinutes,
      maxContentChars: eff.maxContentChars,
      qqdocs: {
        hasToken: eff.qqdocs.token.length > 0,
        maskedToken: maskSecret(eff.qqdocs.token),
        endpoint: eff.qqdocs.endpoint,
      },
      wps: {
        cliPath: eff.wps.cliPath,
      },
      feishu: {
        transport: eff.feishu.transport,
        cliPath: eff.feishu.cliPath,
        hasAppId: eff.feishu.appId.length > 0,
        maskedAppId: maskSecret(eff.feishu.appId),
        hasAppSecret: eff.feishu.appSecret.length > 0,
        maskedAppSecret: maskSecret(eff.feishu.appSecret),
        enableWiki: eff.feishu.enableWiki,
        cacheTtlMinutes: eff.feishu.cacheTtlMinutes,
      },
      dingtalk: {
        cliPath: eff.dingtalk.cliPath,
        profile: eff.dingtalk.profile,
        enableWiki: eff.dingtalk.enableWiki,
      },
    }
  }

  saveSettings(input: CloudocSaveSettingsInput): CloudocPublicSettings {
    const patch: Partial<CloudocStoredConfig> = {}
    if (input.showComposerBar !== undefined) patch.showComposerBar = input.showComposerBar
    if (input.autoCheckUpdates !== undefined) patch.autoCheckUpdates = input.autoCheckUpdates
    if (input.cacheTtlMinutes !== undefined) patch.cacheTtlMinutes = input.cacheTtlMinutes
    if (input.maxContentChars !== undefined) patch.maxContentChars = input.maxContentChars

    if (input.qqdocs) {
      patch.qqdocs = {
        token: input.qqdocs.token !== undefined ? input.qqdocs.token.trim() : this.state.qqdocs.token,
        endpoint: input.qqdocs.endpoint !== undefined ? input.qqdocs.endpoint.trim() : this.state.qqdocs.endpoint,
      }
    }
    if (input.wps) {
      patch.wps = {
        cliPath: input.wps.cliPath !== undefined ? input.wps.cliPath.trim() : this.state.wps.cliPath,
      }
    }
    if (input.feishu) {
      patch.feishu = {
        transport: input.feishu.transport ?? this.state.feishu.transport,
        cliPath: input.feishu.cliPath !== undefined ? input.feishu.cliPath.trim() : this.state.feishu.cliPath,
        appId: input.feishu.appId !== undefined ? input.feishu.appId.trim() : this.state.feishu.appId,
        appSecret: input.feishu.appSecret !== undefined ? input.feishu.appSecret.trim() : this.state.feishu.appSecret,
        enableWiki: input.feishu.enableWiki ?? this.state.feishu.enableWiki,
        cacheTtlMinutes: input.feishu.cacheTtlMinutes ?? this.state.feishu.cacheTtlMinutes,
      }
    }
    if (input.dingtalk) {
      patch.dingtalk = {
        cliPath: input.dingtalk.cliPath !== undefined ? input.dingtalk.cliPath.trim() : this.state.dingtalk.cliPath,
        profile: input.dingtalk.profile !== undefined ? input.dingtalk.profile.trim() : this.state.dingtalk.profile,
        enableWiki: input.dingtalk.enableWiki ?? this.state.dingtalk.enableWiki,
      }
    }

    this.state = mergeConfig(this.state, patch)
    if (input.qqdocs || input.wps || input.feishu || input.dingtalk) {
      this.state = { ...this.state, lastUpdateReport: undefined }
    }
    this.persist()
    return this.getPublicSettings()
  }

  getFeishuMonthlyCalls(month: string = currentYearMonth()): number {
    if (this.state.feishuQuota.month !== month) return 0
    return this.state.feishuQuota.calls
  }

  incrementFeishuMonthlyCalls(delta = 1, month: string = currentYearMonth()): number {
    const base = this.state.feishuQuota.month === month ? this.state.feishuQuota.calls : 0
    const next = Math.max(0, base + delta)
    this.state = {
      ...this.state,
      feishuQuota: { month, calls: next },
    }
    this.persist()
    return next
  }

  getMcpSnapshot(key: string): McpSchemaSnapshot | undefined {
    return this.state.mcpSnapshots[key]
  }

  saveMcpSnapshot(key: string, snapshot: McpSchemaSnapshot): void {
    this.state = {
      ...this.state,
      mcpSnapshots: {
        ...this.state.mcpSnapshots,
        [key]: snapshot,
      },
    }
    this.persist()
  }

  getLastUpdateReport(): CloudocUpdateReport | undefined {
    return this.state.lastUpdateReport
  }

  saveLastUpdateReport(report: CloudocUpdateReport): void {
    this.state = {
      ...this.state,
      lastUpdateReport: report,
    }
    this.persist()
  }

  clearLastUpdateReport(): void {
    if (!this.state.lastUpdateReport) return
    this.state = {
      ...this.state,
      lastUpdateReport: undefined,
    }
    this.persist()
  }
}
