import type { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import {
  formatCitationsPromptBlock,
  normalizeCitations,
  type ClearCacheResult,
  type CloudocCitation,
  type CloudocListRequest,
  type CloudocListResult,
  type CloudocProbeReport,
  type CloudocProviderId,
  type CloudocPublicSettings,
  type CloudocReadRequest,
  type CloudocReadResult,
  type CloudocSaveSettingsInput,
  type CloudocSearchRequest,
  type CloudocSetupActionRequest,
  type CloudocSetupActionResult,
  type CloudocUpdateReport,
} from '../shared/protocol.js'
import { CloudocConfigStore, resolveProfileDirectory } from './config.js'
import { installCloudocCitationContext } from './context.js'
import type { CloudocProvider } from './provider.js'
import { CloudocService } from './service.js'
import {
  createConfigureCloudocToolDefinition,
  createReadCloudocToolDefinition,
  registerCloudocTool,
} from './tool.js'

export interface CloudocRemoteOptions {
  profileDir?: string
  configStore?: CloudocConfigStore
  providers?: CloudocProvider[]
  service?: CloudocService
}

/**
 * Host Typert Remote service (`remote.cloudoc`) for `@sysusicily/dsh-cloudoc`.
 */
export class CloudocRemote extends TypertRemoteService {
  readonly configStore: CloudocConfigStore
  readonly service: CloudocService
  private readonly sessionCitations = new Map<string, CloudocCitation[]>()
  private readonly cleanups: (() => void)[] = []

  constructor(ctx: Context, config?: CloudocRemoteOptions) {
    super(ctx, 'cloudoc')

    const profileDir = config?.profileDir ?? resolveProfileDirectory(ctx)
    this.configStore = config?.configStore ?? new CloudocConfigStore({ profileDir })
    this.service =
      config?.service ??
      new CloudocService({
        configStore: this.configStore,
        providers: config?.providers ?? [],
      })

    const toolDefs = [
      createReadCloudocToolDefinition(this.service),
      createConfigureCloudocToolDefinition(this.service),
    ]
    const unregisterAll = (targetCtx: unknown): boolean => {
      let registeredAny = false
      for (const toolDef of toolDefs) {
        const unreg = registerCloudocTool(targetCtx, toolDef)
        if (unreg) {
          registeredAny = true
          this.cleanups.push(unreg)
        }
      }
      return registeredAny
    }

    if (!unregisterAll(ctx) && typeof (ctx as { inject?: unknown }).inject === 'function') {
      let registered = false
      ;(ctx as { inject(deps: string[], cb: (subCtx: Context) => void): void }).inject(['tools'], (toolsCtx) => {
        if (registered) return
        if (unregisterAll(toolsCtx)) {
          registered = true
        }
      })
    }

    const unregisterPreStep = installCloudocCitationContext(ctx, {
      getSessionCitations: (sessionId) => this.getSessionCitations(sessionId),
      clearSessionCitations: (sessionId) => {
        this.sessionCitations.delete(sessionId)
      },
    })
    if (unregisterPreStep) {
      this.cleanups.push(unregisterPreStep)
    }

    if (typeof (ctx as { on?: unknown }).on === 'function') {
      ;(ctx as { on(event: string, cb: () => void): void }).on('dispose', () => {
        this.dispose()
      })
    }

    // Non-blocking background auto update check on startup (respects 24h persisted interval)
    if (this.configStore.getEffectiveConfig().autoCheckUpdates) {
      const timer = setTimeout(() => {
        void this.service.checkUpdates(false).catch(() => {})
      }, 3_000)
      timer.unref?.()
      this.cleanups.push(() => clearTimeout(timer))
    }
  }

  getSessionCitations(sessionId: string): CloudocCitation[] {
    return this.sessionCitations.get(sessionId) ?? []
  }

  getSessionCitationsPromptBlock(sessionId: string): string {
    return formatCitationsPromptBlock(this.getSessionCitations(sessionId))
  }

  dispose(): void {
    this.sessionCitations.clear()
    for (const fn of this.cleanups.splice(0)) {
      try {
        fn()
      } catch {
        // Ignore cleanup errors during dispose
      }
    }
  }

  @Remote
  async probeProviders(force?: boolean): Promise<CloudocProbeReport> {
    return this.service.probeAll(Boolean(force))
  }

  @Remote
  async listCloudocNodes(request: CloudocListRequest): Promise<CloudocListResult> {
    return this.service.listChildren(request)
  }

  @Remote
  async searchCloudocNodes(request: CloudocSearchRequest): Promise<CloudocListResult> {
    return this.service.search(request)
  }

  @Remote
  async readCloudocContent(request: CloudocReadRequest): Promise<CloudocReadResult> {
    return this.service.readContent(request)
  }

  @Remote
  async getCloudocSettings(): Promise<CloudocPublicSettings> {
    return this.service.getPublicSettings()
  }

  @Remote
  async saveCloudocSettings(input: CloudocSaveSettingsInput): Promise<CloudocPublicSettings> {
    return this.service.saveSettings(input)
  }

  @Remote
  async clearCloudocCache(provider?: CloudocProviderId): Promise<ClearCacheResult> {
    return this.service.clearCache(provider)
  }

  @Remote
  async setSessionCitations(sessionId: string, citations: CloudocCitation[]): Promise<{ count: number }> {
    const clean = normalizeCitations(citations)
    if (clean.length === 0) {
      this.sessionCitations.delete(sessionId)
    } else {
      this.sessionCitations.set(sessionId, clean)
    }
    return { count: clean.length }
  }

  @Remote
  async runCloudocSetupAction(request: CloudocSetupActionRequest): Promise<CloudocSetupActionResult> {
    return this.service.runSetupAction(request)
  }

  @Remote
  async checkCloudocUpdates(force?: boolean): Promise<CloudocUpdateReport> {
    return this.service.checkUpdates(Boolean(force))
  }
}
