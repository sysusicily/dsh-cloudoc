import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CloudocCache } from '../src/host/cache.js'
import { CloudocConfigStore, resolveProfileDirectory } from '../src/host/config.js'
import { CLOUDOC_CONTEXT_KIND, installCloudocCitationContext, type PreStepDecision } from '../src/host/context.js'
import { extractMcpJson, McpHttpClient } from '../src/host/mcp-client.js'
import { CloudocUpstreamError, type CloudocProvider } from '../src/host/provider.js'
import { CloudocService } from '../src/host/service.js'
import { CloudocRemote } from '../src/host/remote.js'
import {
  createConfigureCloudocToolDefinition,
  createReadCloudocToolDefinition,
  registerCloudocTool,
} from '../src/host/tool.js'
import {
  formatCitationsPromptBlock,
  maskSecret,
  normalizeCitations,
  type CloudocNode,
  type CloudocProviderId,
} from '../src/shared/protocol.js'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

function makeMockProvider(
  id: CloudocProviderId,
  overrides?: Partial<CloudocProvider>,
): CloudocProvider {
  return {
    id,
    async probe() {
      return {
        provider: id,
        state: 'connected',
        transport: 'mock',
        checkedAt: Date.now(),
      }
    },
    async listChildren() {
      return {
        items: [
          {
            provider: id,
            id: `${id}-doc-1`,
            parentId: null,
            kind: 'doc',
            title: `${id} Weekly Report`,
            updatedAt: 1_700_000_000_000,
          },
        ],
      }
    },
    async search({ query }) {
      return {
        items: [
          {
            provider: id,
            id: `${id}-hit-1`,
            parentId: null,
            kind: 'doc',
            title: `${id} Match ${query}`,
            updatedAt: 1_700_000_000_000,
          },
        ],
      }
    },
    async readContent(req) {
      return {
        provider: id,
        id: req.id,
        title: `${id} Doc`,
        format: 'markdown',
        content: 'A'.repeat(200),
        truncated: false,
        totalChars: 200,
      }
    },
    ...overrides,
  }
}

describe('Phase 0 — Core Cache, Config, MCP Client, Service, and Tool', () => {
  it('caches values with TTL and supports stale lookup after expiry', () => {
    let now = 1_000
    const cache = new CloudocCache({ defaultTtlMs: 5_000, now: () => now })
    cache.set('k1', { items: [1, 2] })

    expect(cache.getFresh('k1')?.value).toEqual({ items: [1, 2] })
    now += 6_000
    expect(cache.getFresh('k1')).toBeUndefined()
    expect(cache.getStale('k1')?.expired).toBe(true)
    expect(cache.getStale('k1')?.value).toEqual({ items: [1, 2] })
    expect(cache.clear('k')).toBe(1)
    expect(cache.size()).toBe(0)
  })

  it('persists config with 0600 mode and redacts secrets in public settings', () => {
    const dir = makeTempDir()
    const store = new CloudocConfigStore({ profileDir: dir, env: {} })
    const pub = store.saveSettings({
      cacheTtlMinutes: 15,
      maxContentChars: 24_000,
      qqdocs: { token: 'td_secret_token_12345678' },
      feishu: { appId: 'cli_abcdef123456', appSecret: 'sec_xyz987654321' },
    })

    expect(pub.cacheTtlMinutes).toBe(15)
    expect(pub.maxContentChars).toBe(24_000)
    expect(pub.qqdocs.hasToken).toBe(true)
    expect(pub.qqdocs.maskedToken).not.toContain('secret_token')
    expect(pub.qqdocs.maskedToken).toBe(maskSecret('td_secret_token_12345678'))
    expect(pub.feishu.maskedAppSecret).not.toContain('xyz987')

    if (process.platform !== 'win32') {
      const mode = statSync(store.filePath).mode & 0o777
      expect(mode).toBe(0o600)
    }

    // Env override works without leaking raw token in public settings
    const envStore = new CloudocConfigStore({
      profileDir: dir,
      env: {
        DSH_CLOUDOC_QQDOCS_TOKEN: 'env_override_token_9999',
        DSH_CLOUDOC_DINGTALK_PROFILE: 'dingEnvCorp:u99',
        DSH_CLOUDOC_DINGTALK_CLI_PATH: '/custom/bin/dws',
      },
    })
    expect(envStore.getEffectiveConfig().qqdocs.token).toBe('env_override_token_9999')
    expect(envStore.getPublicSettings().qqdocs.maskedToken).toBe(maskSecret('env_override_token_9999'))
    expect(envStore.getEffectiveConfig().dingtalk.profile).toBe('dingEnvCorp:u99')
    expect(envStore.getEffectiveConfig().dingtalk.cliPath).toBe('/custom/bin/dws')
    expect(envStore.getPublicSettings().dingtalk).toEqual({
      cliPath: '/custom/bin/dws',
      profile: 'dingEnvCorp:u99',
      enableWiki: true,
    })
  })

  it('retries 429 rate limits and falls back to stale cache when exhausted', async () => {
    let now = 10_000
    const dir = makeTempDir()
    const configStore = new CloudocConfigStore({ profileDir: dir, env: {} })
    const cache = new CloudocCache({ defaultTtlMs: 1_000, now: () => now })

    let callCount = 0
    const qqProvider = makeMockProvider('qqdocs', {
      async listChildren() {
        callCount += 1
        if (callCount === 1) {
          return {
            items: [
              {
                provider: 'qqdocs',
                id: 'doc-cached',
                parentId: null,
                kind: 'doc',
                title: 'Cached Weekly',
              },
            ],
          }
        }
        throw new CloudocUpstreamError({
          provider: 'qqdocs',
          code: 'rate_limited',
          status: 429,
          message: 'Too many requests',
        })
      },
    })

    const sleep = vi.fn(async () => {})
    const service = new CloudocService({
      configStore,
      cache,
      providers: [qqProvider],
      retryDelaysMs: [10, 20],
      sleep,
    })

    const first = await service.listChildren({ provider: 'qqdocs', parentId: null, view: 'my_docs' })
    expect(first.stale).toBe(false)
    expect(first.items[0].id).toBe('doc-cached')

    // Cache hit within TTL
    const second = await service.listChildren({ provider: 'qqdocs', parentId: null, view: 'my_docs' })
    expect(second.stale).toBe(false)
    expect(callCount).toBe(1)

    // Expire cache -> triggers 429 -> retries -> stale fallback
    now += 5_000
    const third = await service.listChildren({ provider: 'qqdocs', parentId: null, view: 'my_docs' })
    expect(sleep).toHaveBeenCalledTimes(2)
    expect(third.stale).toBe(true)
    expect(third.items[0].id).toBe('doc-cached')
    expect(third.providerErrors[0]?.code).toBe('rate_limited')
  })

  it('isolates single-provider failure when querying all providers concurrently', async () => {
    const dir = makeTempDir()
    const configStore = new CloudocConfigStore({ profileDir: dir, env: {} })
    const qq = makeMockProvider('qqdocs')
    const wps = makeMockProvider('wps', {
      async listChildren() {
        throw new CloudocUpstreamError({
          provider: 'wps',
          code: 'unauthenticated',
          message: 'WPS token expired',
        })
      },
    })
    const feishu = makeMockProvider('feishu', {
      async listChildren() {
        throw new CloudocUpstreamError({
          provider: 'feishu',
          code: 'unconfigured',
          message: 'Not configured',
        })
      },
    })

    const service = new CloudocService({
      configStore,
      providers: [qq, wps, feishu],
      retryDelaysMs: [],
    })

    const res = await service.listChildren({ provider: 'all', view: 'my_docs' })
    expect(res.items.map((n: CloudocNode) => n.provider)).toEqual(['qqdocs'])
    // unconfigured is silenced in `all` mode; unauthenticated is surfaced
    expect(res.providerErrors).toHaveLength(1)
    expect(res.providerErrors[0]).toMatchObject({ provider: 'wps', code: 'unauthenticated' })
  })

  it('parses SSE and JSON responses and classifies HTTP 401/429 in McpHttpClient', async () => {
    const sseFetch = vi.fn(async () => {
      return new Response(
        'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"{\\"ok\\":true}"}]}}\n\n',
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      )
    }) as unknown as typeof fetch

    const client = new McpHttpClient({
      provider: 'qqdocs',
      endpoint: 'https://docs.qq.com/openapi/mcp',
      authorizationHeader: 'raw_token',
      actionUrl: 'https://docs.qq.com/open/auth/mcp.html',
      fetchImpl: sseFetch,
    })

    const callRes = await client.callTool('query_space_node', { parent_id: '' })
    expect(extractMcpJson(callRes)).toEqual({ ok: true })
    expect(sseFetch).toHaveBeenCalledWith(
      'https://docs.qq.com/openapi/mcp',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'raw_token' }),
      }),
    )

    const unauthClient = new McpHttpClient({
      provider: 'qqdocs',
      endpoint: 'https://docs.qq.com/openapi/mcp',
      authorizationHeader: 'bad',
      actionUrl: 'https://docs.qq.com/open/auth/mcp.html',
      fetchImpl: (async () => new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch,
    })
    await expect(unauthClient.listTools()).rejects.toMatchObject({
      code: 'unauthenticated',
      actionUrl: 'https://docs.qq.com/open/auth/mcp.html',
    })
  })

  it('validates read_cloudoc tool arguments, returns full untruncated content by default, supports agent chunking via offset/maxChars, and deduplicates citations', async () => {
    const dir = makeTempDir()
    const configStore = new CloudocConfigStore({ profileDir: dir, env: {} })
    const longContent = 'B'.repeat(25_000)
    const service = new CloudocService({
      configStore,
      providers: [
        makeMockProvider('qqdocs', {
          readContent: async (req) => ({
            provider: 'qqdocs',
            id: req.id,
            format: 'markdown',
            content: longContent,
            truncated: false,
            totalChars: longContent.length,
          }),
        }),
        makeMockProvider('dingtalk', {
          readContent: async (req) => ({
            provider: 'dingtalk',
            id: req.id,
            title: '钉钉企业文档',
            format: 'markdown',
            content: 'D'.repeat(15_000),
            truncated: false,
            totalChars: 15_000,
          }),
        }),
      ],
    })
    const tool = createReadCloudocToolDefinition(service)

    await expect(tool.execute({ provider: 'unknown', id: '1' })).rejects.toThrow(/provider/)
    await expect(tool.execute({ provider: 'qqdocs', id: '' })).rejects.toThrow(/non-empty/)

    // Default read returns FULL untruncated document (no forced 12,000-char cutoff)
    const full = (await tool.execute({ provider: 'qqdocs', id: 'doc-1' })) as {
      ok: boolean
      truncated: boolean
      content: string
      totalChars: number
      hasMore: boolean
    }
    expect(full.ok).toBe(true)
    expect(full.truncated).toBe(false)
    expect(full.hasMore).toBe(false)

    // DingTalk read_cloudoc works end-to-end (full default + explicit offset/maxChars chunking)
    const dingFull = (await tool.execute({ provider: 'dingtalk', id: 'ding-node-1' })) as {
      ok: boolean
      provider: string
      content: string
      truncated: boolean
      hasMore: boolean
    }
    expect(dingFull.ok).toBe(true)
    expect(dingFull.provider).toBe('dingtalk')
    expect(dingFull.content.length).toBe(15_000)
    expect(dingFull.truncated).toBe(false)
    expect(dingFull.hasMore).toBe(false)

    const dingChunk = (await tool.execute({
      provider: 'dingtalk',
      id: 'ding-node-1',
      offset: 5_000,
      maxChars: 4_000,
    })) as { ok: boolean; content: string; truncated: boolean; hasMore: boolean; nextOffset?: number }
    expect(dingChunk.ok).toBe(true)
    expect(dingChunk.content.length).toBe(4_000)
    expect(dingChunk.truncated).toBe(true)
    expect(dingChunk.hasMore).toBe(true)
    expect(dingChunk.nextOffset).toBe(9_000)
    expect(full.totalChars).toBe(25_000)
    expect(full.content.length).toBe(25_000)

    // Explicit offset + maxChars supports DeepSeek Agent segmented reading
    const seg1 = (await tool.execute({ provider: 'qqdocs', id: 'doc-1', offset: 0, maxChars: 100 })) as {
      ok: boolean
      truncated: boolean
      content: string
      totalChars: number
      offset: number
      nextOffset: number
      hasMore: boolean
    }
    expect(seg1.ok).toBe(true)
    expect(seg1.truncated).toBe(true)
    expect(seg1.content.length).toBe(100)
    expect(seg1.offset).toBe(0)
    expect(seg1.nextOffset).toBe(100)
    expect(seg1.hasMore).toBe(true)

    const normalized = normalizeCitations([
      { provider: 'qqdocs', id: '1', kind: 'doc', title: 'Doc 1' },
      { provider: 'qqdocs', id: '1', kind: 'doc', title: 'Doc 1 Duplicate' },
      { provider: 'wps', id: '2', kind: 'sheet', title: 'Sheet 2' },
    ])
    expect(normalized).toHaveLength(2)
    expect(formatCitationsPromptBlock(normalized)).toContain('read_cloudoc')
  })

  it('executes guided setup actions (login_cli, test_connection) via CloudocService', async () => {
    const dir = makeTempDir()
    const configStore = new CloudocConfigStore({ profileDir: dir, env: {} })
    const loginCli = vi.fn(async () => ({ ok: true, message: 'Logged in' }))
    const service = new CloudocService({
      configStore,
      providers: [makeMockProvider('wps', { loginCli })],
    })

    const loginRes = await service.runSetupAction({ provider: 'wps', action: 'login_cli' })
    expect(loginCli).toHaveBeenCalledTimes(1)
    expect(loginRes.ok).toBe(true)

    const testRes = await service.runSetupAction({ provider: 'wps', action: 'test_connection' })
    expect(testRes.ok).toBe(true)
    expect(testRes.sampleCount).toBe(1)
    expect(testRes.sampleTitles).toEqual(['wps Weekly Report'])
  })

  it('returns structured error with settings guidance when read_cloudoc hits an unauthenticated provider', async () => {
    const dir = makeTempDir()
    const configStore = new CloudocConfigStore({ profileDir: dir, env: {} })
    const unauthProvider = makeMockProvider('qqdocs', {
      async readContent() {
        throw new CloudocUpstreamError({
          provider: 'qqdocs',
          code: 'unauthenticated',
          status: 401,
          message: 'Token expired',
          actionUrl: 'https://docs.qq.com/open/auth/mcp.html',
        })
      },
    })
    const service = new CloudocService({ configStore, providers: [unauthProvider] })
    const tool = createReadCloudocToolDefinition(service)

    const res = (await tool.execute({ provider: 'qqdocs', id: 'doc-1' })) as {
      ok: boolean
      error: { code: string; message: string; actionUrl?: string }
    }
    expect(res.ok).toBe(false)
    expect(res.error.code).toBe('unauthenticated')
    expect(res.error.message).toContain('settings panel')
    expect(res.error.actionUrl).toBe('https://docs.qq.com/open/auth/mcp.html')
  })

  it('injects attached session citations into agent/pre-step once and skips when empty', async () => {
    let registeredListener:
      | ((payload: { step?: number; agent?: { session?: { id?: string } } }, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>)
      | undefined
    const mockCtx = {
      on(event: string, listener: typeof registeredListener) {
        if (event === 'agent/pre-step') registeredListener = listener
        return () => {}
      },
    }

    const store = new Map<string, Array<{ provider: 'qqdocs'; id: string; kind: 'doc'; title: string }>>([
      ['s-1', [{ provider: 'qqdocs', id: 'd1', kind: 'doc', title: '项目周报' }]],
    ])
    installCloudocCitationContext(mockCtx, {
      getSessionCitations: (sid) => store.get(sid) ?? [],
      clearSessionCitations: (sid) => {
        store.delete(sid)
      },
    })

    expect(registeredListener).toBeDefined()
    const baseDecision: PreStepDecision = { kind: 'allow', messages: [] }

    // First step injects citation block and clears stored citations
    const res1 = await registeredListener!({ step: 0, agent: { session: { id: 's-1' } } }, async () => baseDecision)
    expect(res1.messages).toHaveLength(1)
    expect(res1.messages[0].source?.kind).toBe(CLOUDOC_CONTEXT_KIND)
    expect(res1.messages[0].content[0].text).toContain('read_cloudoc')
    expect(res1.messages[0].content[0].text).toContain('项目周报')

    // Subsequent step without new citations leaves decision untouched
    const res2 = await registeredListener!({ step: 0, agent: { session: { id: 's-1' } } }, async () => baseDecision)
    expect(res2.messages).toHaveLength(0)
  })

  it('safely handles strict Cordis ctx proxies that throw on un-injected property reads', () => {
    const strictCtx = new Proxy(
      {
        get(name: string, required?: boolean) {
          if (required !== false) throw new Error(`cannot get property "${name}" without inject`)
          return undefined
        },
      },
      {
        get(target, prop) {
          if (prop === 'get') return target.get
          throw new Error(`cannot get property "${String(prop)}" without inject`)
        },
      },
    )

    expect(() => resolveProfileDirectory(strictCtx)).not.toThrow()
    const tool = createReadCloudocToolDefinition(
      new CloudocService({ configStore: new CloudocConfigStore({ profileDir: makeTempDir(), env: {} }) }),
    )
    expect(() => registerCloudocTool(strictCtx, tool)).not.toThrow()
  })

  it('supports configure_cloudoc host tool for probe, redacted save_credentials, login_cli, and test_connection', async () => {
    const dir = makeTempDir()
    const configStore = new CloudocConfigStore({ profileDir: dir, env: {} })
    const installCli = vi.fn(async () => ({ ok: true, message: 'kdocs-cli installed' }))
    const loginCli = vi.fn(async () => ({ ok: true, message: 'WPS OAuth ok' }))
    const openExternalUrl = vi.fn(async () => ({ ok: true }))
    const service = new CloudocService({
      configStore,
      providers: [
        makeMockProvider('qqdocs'),
        makeMockProvider('wps', { installCli, loginCli }),
        makeMockProvider('feishu'),
        makeMockProvider('dingtalk'),
      ],
      updateService: {
        checkAll: vi.fn(async () => ({ updates: [], checkedAt: Date.now(), fromCache: false })),
      } as never,
      openExternalUrl,
    })
    const tool = createConfigureCloudocToolDefinition(service)

    // Validation errors
    await expect(tool.execute({ action: 'invalid' })).rejects.toThrow(/action/)
    await expect(tool.execute({ action: 'test_connection' })).rejects.toThrow(/provider/)
    await expect(tool.execute({ action: 'save_credentials', provider: 'qqdocs' })).rejects.toThrow(/qqdocsToken/)

    // Probe all
    const probeRes = (await tool.execute({ action: 'probe' })) as {
      ok: boolean
      providers: Array<{ provider: string }>
    }
    expect(probeRes.ok).toBe(true)
    expect(probeRes.providers).toHaveLength(4)

    // Save DingTalk enterprise profile (non-intrusive per-plugin profile isolation)
    const saveDingtalk = (await tool.execute({
      action: 'save_credentials',
      provider: 'dingtalk',
      dingtalkProfile: 'dingCorp1:u100',
      dingtalkEnableWiki: true,
    })) as { ok: boolean; settings: { dingtalk: { profile: string; enableWiki: boolean } } }
    expect(saveDingtalk.ok).toBe(true)
    expect(saveDingtalk.settings.dingtalk.profile).toBe('dingCorp1:u100')
    expect(saveDingtalk.settings.dingtalk.enableWiki).toBe(true)

    // Save Tencent Docs token (strips accidental Bearer prefix & never leaks raw token)
    const rawToken = 'qq_secret_token_987654321'
    const saveQq = (await tool.execute({
      action: 'save_credentials',
      provider: 'qqdocs',
      qqdocsToken: `Bearer ${rawToken}`,
    })) as { ok: boolean; sampleCount?: number; settings: { qqdocs: { hasToken: boolean; maskedToken: string } } }
    expect(saveQq.ok).toBe(true)
    expect(saveQq.sampleCount).toBe(1)
    expect(saveQq.settings.qqdocs.hasToken).toBe(true)
    expect(JSON.stringify(saveQq)).not.toContain(rawToken)
    expect(configStore.getEffectiveConfig().qqdocs.token).toBe(rawToken)

    // Save Feishu BYO credentials (redacted)
    const saveFeishu = (await tool.execute({
      action: 'save_credentials',
      provider: 'feishu',
      feishuAppId: 'cli_a1b2c3d4e5',
      feishuAppSecret: 'feishu_super_secret_xyz',
      feishuEnableWiki: true,
    })) as { ok: boolean; settings: { feishu: { hasAppId: boolean; hasAppSecret: boolean } } }
    expect(saveFeishu.ok).toBe(true)
    expect(saveFeishu.settings.feishu.hasAppId).toBe(true)
    expect(saveFeishu.settings.feishu.hasAppSecret).toBe(true)
    expect(JSON.stringify(saveFeishu)).not.toContain('feishu_super_secret_xyz')

    // WPS explains kdocs-cli OS Keychain flow on save_credentials, and delegates login_cli
    const saveWps = (await tool.execute({ action: 'save_credentials', provider: 'wps' })) as {
      ok: boolean
      message: string
    }
    expect(saveWps.ok).toBe(false)
    expect(saveWps.message).toContain('kdocs-cli')

    const openQq = (await tool.execute({ action: 'open_auth_page', provider: 'qqdocs' })) as { ok: boolean }
    expect(openQq.ok).toBe(true)
    expect(openExternalUrl).toHaveBeenCalledWith('https://docs.qq.com/open/auth/mcp.html')

    const openFeishu = (await tool.execute({ action: 'open_auth_page', provider: 'feishu' })) as { ok: boolean }
    expect(openFeishu.ok).toBe(true)
    expect(openExternalUrl).toHaveBeenCalledWith('https://open.feishu.cn/app')

    const installWps = (await tool.execute({ action: 'install_cli', provider: 'wps' })) as { ok: boolean }
    expect(installWps.ok).toBe(true)
    expect(installCli).toHaveBeenCalledTimes(1)

    const loginWps = (await tool.execute({ action: 'login_cli', provider: 'wps' })) as { ok: boolean }
    expect(loginWps.ok).toBe(true)
    expect(loginCli).toHaveBeenCalledTimes(1)

    const clearQq = (await tool.execute({ action: 'clear_config', provider: 'qqdocs' })) as {
      action: string
      settings: { qqdocs: { hasToken: boolean } }
    }
    expect(clearQq.action).toBe('clear_config')
    expect(clearQq.settings.qqdocs.hasToken).toBe(false)
    expect(configStore.getEffectiveConfig().qqdocs.token).toBe('')

    // Verify DSH 0.4+ ToolDefinition compliance (`parameters` + `output { schema, render }`, no unsupported JSON schema keywords)
    const readTool = createReadCloudocToolDefinition(service)
    const allowedKeywords = new Set([
      'type',
      'oneOf',
      'properties',
      'required',
      'additionalProperties',
      'items',
      'enum',
      'const',
      'description',
      'title',
      'default',
      'examples',
    ])
    for (const def of [readTool, tool]) {
      expect(def.parameters).toBeTruthy()
      expect((def as unknown as Record<string, unknown>).inputSchema).toBeUndefined()
      expect(typeof def.output?.render).toBe('function')
      expect(def.output?.schema?.type).toBe('object')
      const props = (def.parameters.properties ?? {}) as Record<string, Record<string, unknown>>
      for (const propSchema of Object.values(props)) {
        for (const key of Object.keys(propSchema)) {
          expect(allowedKeywords.has(key)).toBe(true)
        }
      }
      const rendered = def.output.render({}, { ok: true })
      expect(rendered).toEqual([{ type: 'text', text: expect.stringContaining('"ok": true') }])
    }
  })

  it('ensures every CloudocRemote @Remote method uses plain identifier parameters for DSH Typert Gateway', () => {
    const remoteMethodNames = [
      'probeProviders',
      'listCloudocNodes',
      'searchCloudocNodes',
      'readCloudocContent',
      'getCloudocSettings',
      'saveCloudocSettings',
      'clearCloudocCache',
      'setSessionCitations',
      'runCloudocSetupAction',
      'checkCloudocUpdates',
    ] as const

    for (const methodName of remoteMethodNames) {
      const fn = CloudocRemote.prototype[methodName]
      expect(typeof fn).toBe('function')
      const source = Function.prototype.toString.call(fn)
      const open = source.indexOf('(')
      const close = source.indexOf(')', open + 1)
      expect(open).toBeGreaterThan(-1)
      expect(close).toBeGreaterThan(open)
      const body = source.slice(open + 1, close).trim()
      if (body.length > 0) {
        const parts = body.split(',').map((p) => p.trim())
        for (const part of parts) {
          expect(part).toMatch(/^[$A-Z_a-z][$\w]*$/u)
        }
      }
    }
  })

  it('shares config directory across profiles and migrates legacy per-profile credentials without losing tokens', () => {
    const dshHome = makeTempDir()
    const env = { DSH_HOME: dshHome }

    // Different profileContext dirs should resolve to the same shared directory
    const webCtx = { profileContext: { dir: join(dshHome, 'profiles', 'web') } }
    const desktopCtx = { profileContext: { dir: join(dshHome, 'profiles', 'desktop') } }
    const sharedDir = resolveProfileDirectory(webCtx, env)
    expect(sharedDir).toBe(join(dshHome, 'plugins', 'dsh-cloudoc'))
    expect(resolveProfileDirectory(desktopCtx, env)).toBe(sharedDir)

    // Explicit env override still takes precedence
    expect(resolveProfileDirectory(desktopCtx, { ...env, DSH_CLOUDOC_PROFILE_DIR: '/custom/cloudoc' })).toBe(
      '/custom/cloudoc',
    )

    // Prepare legacy web config (older, has real token) and desktop config (newer, empty token)
    const webLegacyFile = join(dshHome, 'profiles', 'web', 'dsh-cloudoc', 'dsh-cloudoc.json')
    const desktopLegacyFile = join(dshHome, 'profiles', 'desktop', 'dsh-cloudoc', 'dsh-cloudoc.json')
    mkdirSync(join(dshHome, 'profiles', 'web', 'dsh-cloudoc'), { recursive: true })
    mkdirSync(join(dshHome, 'profiles', 'desktop', 'dsh-cloudoc'), { recursive: true })

    writeFileSync(
      webLegacyFile,
      JSON.stringify({
        qqdocs: { token: 'legacy-web-qq-token-123456', endpoint: 'https://docs.qq.com/openapi/mcp' },
        feishu: { appId: 'cli_web_app', appSecret: 'sec_web_app' },
        cacheTtlMinutes: 10,
      }),
      'utf8',
    )
    writeFileSync(
      desktopLegacyFile,
      JSON.stringify({
        qqdocs: { token: '', endpoint: 'https://docs.qq.com/openapi/mcp' },
        feishu: { appId: '', appSecret: '' },
        cacheTtlMinutes: 15,
      }),
      'utf8',
    )

    const olderTime = new Date('2026-12-30T06:00:00Z')
    const newerTime = new Date('2027-01-01T12:00:00Z')
    utimesSync(webLegacyFile, olderTime, olderTime)
    utimesSync(desktopLegacyFile, newerTime, newerTime)

    // First load on shared dir migrates and persists into shared dsh-cloudoc.json
    const store = new CloudocConfigStore({ profileDir: sharedDir, env })
    expect(store.filePath).toBe(join(sharedDir, 'dsh-cloudoc.json'))
    expect(existsSync(store.filePath)).toBe(true)

    const eff = store.getEffectiveConfig()
    expect(eff.qqdocs.token).toBe('legacy-web-qq-token-123456')
    expect(eff.feishu.appId).toBe('cli_web_app')
    expect(eff.feishu.appSecret).toBe('sec_web_app')
    expect(eff.cacheTtlMinutes).toBe(15)

    // Clearing token later persists to shared file and is NOT overwritten by legacy files on reload
    store.saveSettings({ qqdocs: { token: '' } })
    const reloaded = new CloudocConfigStore({ profileDir: sharedDir, env })
    expect(reloaded.getEffectiveConfig().qqdocs.token).toBe('')
  })
})
