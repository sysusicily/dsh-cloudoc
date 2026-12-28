// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CloudocProbeReport, CloudocPublicSettings } from '../src/shared/protocol.js'
import { CloudocMentionPopover } from '../src/shell/CloudocMentionPopover.js'
import { CloudocSettingsPage } from '../src/shell/CloudocSettingsPage.js'
import { startGuidedSetupChat } from '../src/shell/index.js'
import type { CloudocApi } from '../src/shell/remote.js'
import { buildGuidedSetupPrompt } from '../src/shell/setup-prompts.js'

afterEach(() => {
  cleanup()
})

function makeSettings(): CloudocPublicSettings {
  return {
    showComposerBar: true,
    autoCheckUpdates: true,
    cacheTtlMinutes: 5,
    maxContentChars: 12000,
    qqdocs: { hasToken: true, maskedToken: 'td_l••••••••9a2f', endpoint: 'https://docs.qq.com/openapi/mcp' },
    wps: {
      cliPath: 'kdocs-cli',
    },
    feishu: {
      transport: 'cli',
      cliPath: 'lark-cli',
      hasAppId: false,
      maskedAppId: '',
      hasAppSecret: false,
      maskedAppSecret: '',
      enableWiki: true,
      cacheTtlMinutes: 15,
    },
    dingtalk: {
      cliPath: 'dws',
      profile: '',
      enableWiki: true,
    },
  }
}

function makeProbe(): CloudocProbeReport {
  return {
    providers: [
      { provider: 'qqdocs', state: 'connected', transport: 'Remote HTTP MCP', checkedAt: Date.now() },
      { provider: 'wps', state: 'missing_cli', transport: 'kdocs-cli', checkedAt: Date.now() },
      { provider: 'feishu', state: 'unconfigured', transport: 'lark-cli (BYO)', checkedAt: Date.now() },
      {
        provider: 'dingtalk',
        state: 'connected',
        transport: 'dws CLI (Enterprise User OAuth)',
        accountLabel: '张三 · 星辰科技',
        profiles: [
          { id: 'dingA:u1', label: '张三 · 蓝海集团', corpId: 'dingA', corpName: '蓝海集团', userId: 'u1', userName: '张三', isCurrent: true },
          { id: 'dingB:u2', label: '张三 · 星辰科技', corpId: 'dingB', corpName: '星辰科技', userId: 'u2', userName: '张三', isCurrent: false },
        ],
        checkedAt: Date.now(),
      },
    ],
    cacheEntries: 7,
    checkedAt: Date.now(),
  }
}

describe('Phase 4 — CloudocSettingsPage & Narrow Viewport Popover', () => {
  it('renders isolated provider cards, updates global settings, and clears cache', async () => {
    let settings = makeSettings()
    let probe = makeProbe()
    const onStartGuidedSetup = vi.fn(async () => ({
      ok: true,
      mode: 'submitted' as const,
      message: '已自动发起 AI 引导配置对话',
    }))
    const api: CloudocApi = {
      probeProviders: vi.fn(async () => probe),
      listCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      searchCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      readCloudocContent: vi.fn(async () => ({
        provider: 'qqdocs',
        id: '1',
        format: 'markdown',
        content: '',
        truncated: false,
        totalChars: 0,
      })),
      getCloudocSettings: vi.fn(async () => settings),
      saveCloudocSettings: vi.fn(async (patch) => {
        settings = {
          ...settings,
          showComposerBar: patch.showComposerBar ?? settings.showComposerBar,
          cacheTtlMinutes: patch.cacheTtlMinutes ?? settings.cacheTtlMinutes,
          maxContentChars: patch.maxContentChars ?? settings.maxContentChars,
          dingtalk: {
            ...settings.dingtalk,
            ...(patch.dingtalk?.profile !== undefined ? { profile: patch.dingtalk.profile } : {}),
            ...(patch.dingtalk?.enableWiki !== undefined ? { enableWiki: patch.dingtalk.enableWiki } : {}),
          },
        }
        return settings
      }),
      clearCloudocCache: vi.fn(async () => ({ cleared: 7, remaining: 0 })),
      setSessionCitations: vi.fn(async () => ({ count: 0 })),
      runCloudocSetupAction: vi.fn(async (req) => {
        if (req.action === 'clear_config' && req.provider === 'qqdocs') {
          settings = {
            ...settings,
            qqdocs: { ...settings.qqdocs, hasToken: false, maskedToken: '' },
          }
          const nextStatus = {
            provider: 'qqdocs' as const,
            state: 'unconfigured' as const,
            transport: 'Remote HTTP MCP',
            checkedAt: Date.now(),
          }
          probe = {
            ...probe,
            providers: probe.providers.map((p) => (p.provider === 'qqdocs' ? nextStatus : p)),
          }
          return {
            provider: req.provider,
            action: req.action,
            ok: true,
            message: '已清除腾讯文档个人 Token 配置，可以重新配置。',
            status: nextStatus,
          }
        }
        return {
          provider: req.provider,
          action: req.action,
          ok: true,
          message:
            req.action === 'login_cli'
              ? 'WPS 个人账号授权成功，凭据已保存至系统钥匙串。'
              : '连接成功，根目录读取到 2 项（如：产品周报、2026 Q4）',
          sampleTitles: ['产品周报', '2026 Q4'],
          sampleCount: 2,
        }
      }),
      checkCloudocUpdates: vi.fn(async () => ({
        updates: [
          {
            provider: 'qqdocs',
            target: 'qqdocs-mcp',
            currentVersion: '12 tools',
            hasUpdate: false,
            canAutoUpgrade: false,
            status: 'up_to_date',
            message: '云端 MCP 已是最新',
            checkedAt: Date.now(),
          },
          {
            provider: 'wps',
            target: 'kdocs-cli',
            currentVersion: '2.9.0',
            latestVersion: '2.10.0',
            hasUpdate: true,
            canAutoUpgrade: true,
            upgradeCommand: 'kdocs-cli upgrade',
            status: 'update_available',
            message: '发现 kdocs-cli 新版本 2.10.0（当前 2.9.0）',
            checkedAt: Date.now(),
          },
          {
            provider: 'feishu',
            target: 'lark-cli',
            hasUpdate: false,
            canAutoUpgrade: true,
            status: 'not_installed',
            message: '尚未安装 lark-cli',
            checkedAt: Date.now(),
          },
        ],
        checkedAt: Date.now(),
        fromCache: false,
      })),
    }

    render(<CloudocSettingsPage api={api} onStartGuidedSetup={onStartGuidedSetup} />)

    await waitFor(() => expect(screen.getByTestId('connected-panel-qqdocs')).toBeTruthy())
    expect(screen.queryByTestId('cloudoc-global-settings')).toBeNull()
    expect(screen.getByTestId('setup-progress-bar').textContent).toContain('2 / 4')
    expect(screen.getByTestId('provider-card-qqdocs')).toBeTruthy()
    expect(screen.getByTestId('provider-card-wps')).toBeTruthy()
    expect(screen.getByTestId('provider-card-feishu')).toBeTruthy()
    expect(screen.getByTestId('provider-card-dingtalk')).toBeTruthy()
    expect(screen.getByTestId('connected-panel-dingtalk')).toBeTruthy()

    // Multi-enterprise DingTalk profile selector persists plugin-scoped profile
    const profileSelect = screen.getByTestId('dingtalk-profile-select') as HTMLSelectElement
    fireEvent.change(profileSelect, { target: { value: 'dingB:u2' } })
    await waitFor(() =>
      expect(api.saveCloudocSettings).toHaveBeenCalledWith({ dingtalk: { profile: 'dingB:u2' } }),
    )

    // Connected provider (qqdocs) renders the connected summary panel instead of setup wizard
    expect(screen.getByTestId('connected-panel-qqdocs')).toBeTruthy()
    expect(screen.queryByTestId('setup-mode-tabs-qqdocs')).toBeNull()
    expect(screen.queryByTestId('ai-panel-qqdocs')).toBeNull()

    // Test connection directly from connected summary panel
    fireEvent.click(screen.getByTestId('test-qqdocs-btn'))
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'qqdocs', action: 'test_connection' }),
    )
    expect(screen.getByTestId('result-qqdocs').textContent).toContain('产品周报')

    // Clearing config returns qqdocs back to the setup wizard so user can reconfigure
    fireEvent.click(screen.getByTestId('clear-qqdocs-btn'))
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'qqdocs', action: 'clear_config' }),
    )
    await waitFor(() => expect(screen.getByTestId('setup-mode-tabs-qqdocs')).toBeTruthy())
    expect(screen.queryByTestId('connected-panel-qqdocs')).toBeNull()
    expect(screen.getByTestId('ai-panel-qqdocs')).toBeTruthy()
    expect(screen.queryByTestId('manual-panel-qqdocs')).toBeNull()

    const aiQqBtn = screen.getByTestId('ai-setup-qqdocs-btn')
    const aiWpsBtn = screen.getByTestId('ai-setup-wps-btn')
    const aiFeishuBtn = screen.getByTestId('ai-setup-feishu-btn')
    expect(aiQqBtn.textContent).toContain('AI 一键引导配置')
    expect(aiQqBtn.textContent).not.toContain('Computer Use')
    expect(aiWpsBtn.textContent).not.toContain('Computer Use')
    expect(aiFeishuBtn.textContent).not.toContain('Computer Use')

    fireEvent.click(aiQqBtn)
    await waitFor(() => expect(onStartGuidedSetup).toHaveBeenCalledWith('qqdocs', expect.any(String)))
    expect(screen.getByTestId('settings-notice').textContent).toContain('AI 引导配置对话')

    fireEvent.click(aiWpsBtn)
    await waitFor(() => expect(onStartGuidedSetup).toHaveBeenCalledWith('wps', expect.any(String)))

    fireEvent.click(aiFeishuBtn)
    await waitFor(() => expect(onStartGuidedSetup).toHaveBeenCalledWith('feishu', expect.any(String)))

    // Switch each card independently to manual setup
    fireEvent.click(screen.getByTestId('mode-manual-qqdocs'))
    fireEvent.click(screen.getByTestId('mode-manual-wps'))
    fireEvent.click(screen.getByTestId('mode-manual-feishu'))
    expect(screen.getByTestId('manual-panel-qqdocs')).toBeTruthy()
    expect(screen.queryByTestId('ai-panel-qqdocs')).toBeNull()

    // Direct CLI install buttons in manual mode for WPS kdocs-cli and Feishu lark-cli
    const installWpsBtn = screen.getByTestId('install-wps-cli-btn')
    expect(installWpsBtn.textContent).toBe('安装')
    fireEvent.click(installWpsBtn)
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'wps', action: 'install_cli' }),
    )

    const installFeishuBtn = screen.getByTestId('install-feishu-cli-btn')
    expect(installFeishuBtn.textContent).toBe('安装')
    fireEvent.click(installFeishuBtn)
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'feishu', action: 'install_cli' }),
    )

    // One-click WPS browser login inside manual mode
    fireEvent.click(screen.getByTestId('wps-login-btn'))
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'wps', action: 'login_cli' }),
    )
    expect(screen.getByTestId('result-wps').textContent).toContain('WPS 个人账号授权成功')

    fireEvent.click(screen.getByTestId('settings-clear-cache'))
    await waitFor(() => expect(api.clearCloudocCache).toHaveBeenCalled())

    // Update strip renders available WPS upgrade and triggers upgrade_cli
    await waitFor(() => expect(screen.getByTestId('upgrade-wps-btn')).toBeTruthy())
    fireEvent.click(screen.getByTestId('upgrade-wps-btn'))
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'wps', action: 'upgrade_cli' }),
    )
  })

  it('builds visible-browser + configure_cloudoc prompts and launches DSH chat via uiWorkspace', async () => {
    const qqPrompt = buildGuidedSetupPrompt('qqdocs')
    expect(qqPrompt).toContain('open_auth_page')
    expect(qqPrompt).toContain('https://docs.qq.com/open/auth/mcp.html')
    expect(qqPrompt).toContain('configure_cloudoc')

    const wpsPrompt = buildGuidedSetupPrompt('wps')
    expect(wpsPrompt).toContain('kdocs-cli')
    expect(wpsPrompt).toContain('install_cli')
    expect(wpsPrompt).toContain('login_cli')
    expect(wpsPrompt).not.toContain('Skill Hub')

    const feishuPrompt = buildGuidedSetupPrompt('feishu')
    expect(feishuPrompt).toContain('open_auth_page')
    expect(feishuPrompt).toContain('https://open.feishu.cn/app')
    expect(feishuPrompt).toContain('http://localhost:3000/callback')
    expect(feishuPrompt).toContain('lark-cli')

    const dingtalkPrompt = buildGuidedSetupPrompt('dingtalk')
    expect(dingtalkPrompt).toContain('dws')
    expect(dingtalkPrompt).toContain('login_cli')
    expect(dingtalkPrompt).toContain('CLI 访问管理')
    expect(dingtalkPrompt).toContain('严禁引导我创建新企业')

    const submit = vi.fn()
    const requestDraftInitialization = vi.fn(() => 'applied')
    const binding = { sessionId: 'sess-1', ctx: { id: 'actx-1' } }
    const openWorkspace = vi.fn(async (_wsId: string, beforeOpen?: (sid: string) => void) => {
      beforeOpen?.('sess-1')
    })

    const mockCtx = {
      get(name: string) {
        if (name === 'uiWorkspace') return { openWorkspace }
        if (name === 'workspaces') return { list: { getSnapshot: () => ({ items: [{ workspaceId: 'ws-1' }] }) } }
        if (name === 'sessions') return { binding: () => binding }
        if (name === 'conversation') {
          return {
            input: {
              requestDraftInitialization,
              for: () => ({
                submit,
                state: { getSnapshot: () => ({ phase: 'plain', draft: qqPrompt }) },
              }),
            },
          }
        }
        return undefined
      },
    }

    const res = await startGuidedSetupChat(mockCtx as never, 'qqdocs', '● 未配置')
    expect(res.ok).toBe(true)
    expect(res.mode).toBe('submitted')
    expect(openWorkspace).toHaveBeenCalledWith('ws-1', expect.any(Function))
    expect(requestDraftInitialization).toHaveBeenCalledWith(
      binding,
      expect.objectContaining({ whenDraftExists: 'replace', prompt: expect.stringContaining('open_auth_page') }),
    )
    expect(submit).toHaveBeenCalledWith('normal', 'click')
  })

  it('keeps view pills visible and wrapped under platform tabs on narrow viewports (< 680px)', () => {
    const origWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { value: 600, configurable: true })

    render(
      <CloudocMentionPopover
        open={true}
        listboxId="narrow-lb"
        items={[{ provider: 'qqdocs', id: 'd1', parentId: null, kind: 'doc', title: 'Narrow Doc' }]}
        loading={false}
        stale={false}
        providerErrors={[]}
        query=""
        activePlatform="qqdocs"
        activeView="my_docs"
        activeKind="all"
        breadcrumbs={[{ id: null, title: '根目录' }]}
        activeIndex={0}
        onChangePlatform={() => {}}
        onChangeView={() => {}}
        onChangeKind={() => {}}
        onNavigateBreadcrumb={() => {}}
        onHoverIndex={() => {}}
        onSelectNode={() => {}}
        onRetry={() => {}}
        onClose={() => {}}
      />,
    )

    expect(screen.queryByTestId('platform-tab-all')).toBeNull()
    expect(screen.getByTestId('platform-tab-dingtalk')).toBeTruthy()
    expect(screen.getByTestId('popover-view-bar')).toBeTruthy()
    expect(screen.getByTestId('view-btn-recent')).toBeTruthy()
    expect(screen.getByTestId('cloudoc-option-qqdocs-d1')).toBeTruthy()

    Object.defineProperty(window, 'innerWidth', { value: origWidth, configurable: true })
  })

  it('clamps height to available viewport space so platform tabs never clip when switching to a 50-item platform', () => {
    const origInnerHeight = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { value: 760, configurable: true })

    const fiftyItems = Array.from({ length: 50 }, (_, i) => ({
      provider: 'wps' as const,
      id: `item_${i}`,
      parentId: null,
      kind: 'folder' as const,
      title: `WPS 文件夹 ${i + 1}`,
    }))

    const { container } = render(
      <div data-composer-card="" data-testid="mock-composer-card">
        <CloudocMentionPopover
          open={true}
          listboxId="wps-lb"
          items={fiftyItems}
          loading={false}
          stale={false}
          providerErrors={[]}
          query=""
          activePlatform="wps"
          activeView="my_docs"
          activeKind="all"
          breadcrumbs={[{ id: null, title: '根目录' }]}
          activeIndex={0}
          onChangePlatform={() => {}}
          onChangeView={() => {}}
          onChangeKind={() => {}}
          onNavigateBreadcrumb={() => {}}
          onHoverIndex={() => {}}
          onSelectNode={() => {}}
          onRetry={() => {}}
          onClose={() => {}}
        />
      </div>,
    )

    const card = container.querySelector('[data-composer-card]') as HTMLElement
    card.getBoundingClientRect = () =>
      ({ top: 320, bottom: 420, height: 100, left: 0, right: 800, width: 800, x: 0, y: 320, toJSON: () => ({}) }) as DOMRect

    fireEvent(window, new Event('resize'))

    const popover = screen.getByTestId('cloudoc-mention-popover')
    expect(screen.getByTestId('platform-tab-wps')).toBeTruthy()
    expect(Number.parseInt(popover.style.maxHeight, 10)).toBeLessThanOrEqual(304)
    expect(popover.style.height).toBe(popover.style.maxHeight)

    Object.defineProperty(window, 'innerHeight', { value: origInnerHeight, configurable: true })
  })

  it('keeps a locked fixed height across 50-item, 1-item, and 0-item tabs so the popover never jumps', () => {
    const manyItems = Array.from({ length: 50 }, (_, idx) => ({
      provider: 'wps' as const,
      id: `wps_${idx}`,
      parentId: null,
      kind: 'doc' as const,
      title: `WPS 文档 ${idx + 1}`,
    }))
    const oneItem = [
      { provider: 'qqdocs' as const, id: 'qq_1', parentId: null, kind: 'doc' as const, title: '6627022023440497000694.pdf' },
    ]
    const baseProps = {
      open: true,
      listboxId: 'stable-height-list',
      loading: false,
      stale: false,
      providerErrors: [],
      query: '',
      activeView: 'my_docs' as const,
      activeKind: 'all' as const,
      breadcrumbs: [{ id: null, title: '根目录' }],
      activeIndex: 0,
      onChangePlatform: vi.fn(),
      onChangeView: vi.fn(),
      onChangeKind: vi.fn(),
      onNavigateBreadcrumb: vi.fn(),
      onHoverIndex: vi.fn(),
      onSelectNode: vi.fn(),
      onRetry: vi.fn(),
      onClose: vi.fn(),
    }

    const { rerender } = render(
      <CloudocMentionPopover {...baseProps} activePlatform="wps" items={manyItems} />,
    )
    const wpsHeight = screen.getByTestId('cloudoc-mention-popover').style.height
    expect(Number.parseInt(wpsHeight, 10)).toBeGreaterThanOrEqual(220)

    rerender(<CloudocMentionPopover {...baseProps} activePlatform="qqdocs" items={oneItem} />)
    expect(screen.getByTestId('cloudoc-mention-popover').style.height).toBe(wpsHeight)

    rerender(<CloudocMentionPopover {...baseProps} activePlatform="feishu" items={[]} />)
    expect(screen.getByTestId('cloudoc-mention-popover').style.height).toBe(wpsHeight)
  })

  it('shows probing state instead of flashing unconfigured while initial probe is pending', async () => {
    let resolveProbe!: (report: CloudocProbeReport) => void
    const pendingProbe = new Promise<CloudocProbeReport>((resolve) => {
      resolveProbe = resolve
    })

    const api: CloudocApi = {
      probeProviders: vi.fn(() => pendingProbe),
      listCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      searchCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      readCloudocContent: vi.fn(async () => ({
        provider: 'qqdocs',
        id: '1',
        format: 'markdown',
        content: '',
        truncated: false,
        totalChars: 0,
      })),
      getCloudocSettings: vi.fn(async () => makeSettings()),
      saveCloudocSettings: vi.fn(async () => makeSettings()),
      clearCloudocCache: vi.fn(async () => ({ cleared: 0, remaining: 0 })),
      setSessionCitations: vi.fn(async () => ({ count: 0 })),
      runCloudocSetupAction: vi.fn(async (req) => ({
        provider: req.provider,
        action: req.action,
        ok: true,
        message: 'ok',
      })),
      checkCloudocUpdates: vi.fn(async () => ({ updates: [], checkedAt: Date.now(), fromCache: true })),
    }

    render(<CloudocSettingsPage api={api} />)

    // While initial probe is still in-flight, cards show probing status instead of "未配置"
    expect(screen.getByTestId('status-badge-qqdocs').textContent).toContain('探测中')
    expect(screen.getByTestId('probing-panel-qqdocs')).toBeTruthy()
    expect(screen.getByTestId('setup-progress-bar').textContent).toContain('正在探测连接状态')
    expect(screen.queryByTestId('setup-mode-tabs-qqdocs')).toBeNull()

    // Once probe resolves, qqdocs transitions directly into the connected view
    resolveProbe(makeProbe())
    await waitFor(() => expect(screen.getByTestId('connected-panel-qqdocs')).toBeTruthy())
    expect(screen.getByTestId('status-badge-qqdocs').textContent).toContain('已连接')
    expect(screen.queryByTestId('probing-panel-qqdocs')).toBeNull()
  })

  it('renders unconnected/admin-blocked DingTalk card with manual install, login, and CLI 访问管理 guidance without enterprise creation copy', async () => {
    const settings = makeSettings()
    const blockedProbe: CloudocProbeReport = {
      providers: [
        { provider: 'qqdocs', state: 'unconfigured', transport: 'Remote HTTP MCP', checkedAt: Date.now() },
        { provider: 'wps', state: 'missing_cli', transport: 'kdocs-cli', checkedAt: Date.now() },
        { provider: 'feishu', state: 'unconfigured', transport: 'lark-cli (BYO)', checkedAt: Date.now() },
        {
          provider: 'dingtalk',
          state: 'error',
          transport: 'dws CLI (Enterprise User OAuth)',
          cliVersion: 'dws version v1.0.74',
          message:
            '当前企业组织尚未开启 CLI 访问权限，或你的账号不在 CLI 授权白名单中。请联系当前企业管理员前往「钉钉开发者后台（open-dev.dingtalk.com）→ 更多 → 基本信息 → CLI 访问管理」开启授权，或在设置页切换至其他已授权企业 Profile。',
          actionUrl: 'https://open-dev.dingtalk.com/',
          checkedAt: Date.now(),
        },
      ],
      cacheEntries: 0,
      checkedAt: Date.now(),
    }

    const api: CloudocApi = {
      probeProviders: vi.fn(async () => blockedProbe),
      listCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      searchCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      readCloudocContent: vi.fn(async () => ({
        provider: 'dingtalk',
        id: '1',
        format: 'markdown',
        content: '',
        truncated: false,
        totalChars: 0,
      })),
      getCloudocSettings: vi.fn(async () => settings),
      saveCloudocSettings: vi.fn(async () => settings),
      clearCloudocCache: vi.fn(async () => ({ cleared: 0, remaining: 0 })),
      setSessionCitations: vi.fn(async () => ({ count: 0 })),
      runCloudocSetupAction: vi.fn(async (req) => ({
        provider: req.provider,
        action: req.action,
        ok: true,
        message: req.action === 'install_cli' ? 'dws CLI 安装成功' : '钉钉企业账号授权成功',
      })),
      checkCloudocUpdates: vi.fn(async () => ({ updates: [], checkedAt: Date.now(), fromCache: true })),
    }

    render(<CloudocSettingsPage api={api} />)

    await waitFor(() => expect(screen.getByTestId('provider-card-dingtalk')).toBeTruthy())
    expect(screen.getByTestId('setup-progress-bar').textContent).toContain('0 / 4')
    expect(screen.getByTestId('error-dingtalk').textContent).toContain('CLI 访问管理')

    // Switch DingTalk card to manual setup and verify install + login buttons
    fireEvent.click(screen.getByTestId('mode-manual-dingtalk'))
    const manualPanel = screen.getByTestId('manual-panel-dingtalk')
    expect(manualPanel.textContent).toContain('CLI 访问管理')
    expect(manualPanel.textContent).not.toContain('创建企业')
    expect(manualPanel.textContent).not.toContain('新建企业')

    fireEvent.click(screen.getByTestId('install-dingtalk-cli-btn'))
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'dingtalk', action: 'install_cli' }),
    )

    fireEvent.click(screen.getByTestId('dingtalk-login-btn'))
    await waitFor(() =>
      expect(api.runCloudocSetupAction).toHaveBeenCalledWith({ provider: 'dingtalk', action: 'login_cli' }),
    )
  })
})
