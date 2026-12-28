import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEISHU_FREE_MONTHLY_QUOTA, FeishuPersonalAdapter } from '../src/host/adapters/feishu-personal.js'
import { CloudocConfigStore } from '../src/host/config.js'
import type { ExecFileFn } from '../src/host/provider.js'

const tempDirs: string[] = []

function makeStore(): CloudocConfigStore {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-feishu-'))
  tempDirs.push(dir)
  return new CloudocConfigStore({ profileDir: dir, env: {} })
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('Phase 3 — FeishuPersonalAdapter', () => {
  it('reports unconfigured guidance when lark-cli and BYO credentials are absent', async () => {
    const execMock: ExecFileFn = vi.fn(async () => {
      const err = new Error('ENOENT') as NodeJS.ErrnoException
      err.code = 'ENOENT'
      throw err
    })
    const adapter = new FeishuPersonalAdapter({ configStore: makeStore(), execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('unconfigured')
    expect(status.actionUrl).toContain('open.feishu.cn')
    expect(adapter.getCacheTtlMs()).toBe(15 * 60 * 1000)
  })

  it('recognizes the identities.user status returned by current lark-cli versions', async () => {
    const store = makeStore()
    store.saveSettings({ feishu: { appId: 'cli_123456', appSecret: 'sec_999999' } })
    const execMock: ExecFileFn = vi.fn(async () => ({
      stdout: JSON.stringify({
        identity: 'user',
        verified: true,
        identities: {
          user: { status: 'ready', available: true, verified: true, userName: '用户506078' },
        },
      }),
      stderr: '',
      exitCode: 0,
    }))
    const adapter = new FeishuPersonalAdapter({ configStore: store, execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('connected')
    expect(status.accountLabel).toBe('用户506078')
  })

  it('lists personal drive lazily, gracefully degrades when wiki permission is denied, and flags quota warning', async () => {
    const store = makeStore()
    store.saveSettings({ feishu: { appId: 'cli_123456', appSecret: 'sec_999999', enableWiki: true } })

    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      if (args[0] === 'auth') {
        return { stdout: JSON.stringify({ authenticated: true, user: 'Alice' }), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'drive' && args[1] === 'files' && args[2] === 'list') {
        expect(args).toContain('--as')
        expect(args).toContain('user')
        return {
          stdout: JSON.stringify({
            data: {
              files: [
                { token: 'fld_fs', name: '技术资料', type: 'folder', url: 'https://feishu.cn/drive/folder/fld_fs' },
                { token: 'docx_fs', name: '架构设计', type: 'docx', url: 'https://feishu.cn/docx/docx_fs' },
              ],
            },
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'wiki') {
        return { stdout: '', stderr: 'Permission denied: wiki:wiki:readonly missing', exitCode: 1 }
      }
      if (args[0] === 'drive' && args[1] === '+search') {
        expect(args).toContain('--as')
        expect(args).toContain('user')
        return {
          stdout: JSON.stringify({ data: { files: [{ token: 'docx_fs', name: '架构设计', type: 'docx' }] } }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'docs' && args[1] === '+fetch') {
        expect(args).toContain('--as')
        expect(args).toContain('user')
        return {
          stdout: JSON.stringify({ data: { title: '架构设计', markdown: '# 飞书架构文档' } }),
          stderr: '',
          exitCode: 0,
        }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new FeishuPersonalAdapter({
      configStore: store,
      execFile: execMock,
      initialMonthlyCalls: Math.floor(FEISHU_FREE_MONTHLY_QUOTA * 0.85),
    })

    const status = await adapter.probe()
    expect(status.state).toBe('connected')
    expect(status.quotaWarning).toBe(true)

    // Wiki error is swallowed so personal drive list still succeeds
    const page = await adapter.listChildren({ parentId: null, view: 'my_docs' })
    expect(page.items).toHaveLength(2)
    expect(page.items[0]).toMatchObject({ provider: 'feishu', id: 'fld_fs', kind: 'folder' })
    expect(page.items[1]).toMatchObject({ provider: 'feishu', id: 'docx_fs', kind: 'doc' })

    const search = await adapter.search({ query: '架构' })
    expect(search.items[0]?.id).toBe('docx_fs')

    const read = await adapter.readContent({ provider: 'feishu', id: 'docx_fs' })
    expect(read.content).toBe('# 飞书架构文档')
  })

  it('classifies HTTP 429 frequency errors as rate_limited and persists monthly quota across store reloads', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-feishu-persist-'))
    tempDirs.push(dir)
    const store1 = new CloudocConfigStore({ profileDir: dir, env: {} })
    const execMock: ExecFileFn = vi.fn(async () => ({
      stdout: '',
      stderr: 'HTTP 429 frequency limit exceeded',
      exitCode: 1,
    }))
    const adapter1 = new FeishuPersonalAdapter({ configStore: store1, execFile: execMock })
    await expect(adapter1.search({ query: 'test' })).rejects.toMatchObject({ code: 'rate_limited' })

    // Reloading config store from disk retains persisted monthly call count
    const store2 = new CloudocConfigStore({ profileDir: dir, env: {} })
    expect(store2.getFeishuMonthlyCalls()).toBe(1)
  })

  it('syncs app credentials via stdin, requests minimal readonly scopes, and explains 21001 policy block clearly', async () => {
    const store = makeStore()
    store.saveSettings({ feishu: { appId: 'cli_new_app', appSecret: 'sec_new_secret', enableWiki: true } })

    const calls: Array<{ args: string[]; stdin?: string }> = []
    const execMock: ExecFileFn = vi.fn(async (_cmd, args, opts) => {
      calls.push({ args, stdin: opts?.stdin })
      if (args[0] === 'auth' && args[1] === 'status') {
        return { stdout: JSON.stringify({ appId: 'cli_old_app' }), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'config' && args[1] === 'init') {
        return { stdout: '{"ok":true}', stderr: '', exitCode: 0 }
      }
      if (args[0] === 'auth' && args[1] === 'login') {
        return {
          stdout: JSON.stringify({
            ok: false,
            error: {
              type: 'policy',
              subtype: 'access_denied',
              code: 21001,
              message: 'The requested scope is blocked by data security policy.',
            },
          }),
          stderr: '',
          exitCode: 3,
        }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new FeishuPersonalAdapter({ configStore: store, execFile: execMock })
    const loginRes = await adapter.loginCli()

    expect(loginRes.ok).toBe(false)
    expect(loginRes.message).toContain('21001')
    expect(loginRes.message).toContain('企业/团队')
    // Must sync config via --app-secret-stdin and never pass --recommend
    const initCall = calls.find((c) => c.args[0] === 'config' && c.args[1] === 'init')
    expect(initCall?.args).toContain('--app-secret-stdin')
    expect(initCall?.stdin).toBe('sec_new_secret\n')
    const loginCall = calls.find((c) => c.args[0] === 'auth' && c.args[1] === 'login')
    expect(loginCall?.args).toContain('--scope')
    expect(loginCall?.args).not.toContain('--recommend')
  })

  it('upgrades lark-cli via official `lark-cli update --json` without clearing credentials or login state', async () => {
    const store = makeStore()
    store.saveSettings({ feishu: { appId: 'cli_keep_me', appSecret: 'sec_keep_me' } })
    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      if (args[0] === 'update' && args[1] === '--json') {
        return { stdout: '{"ok":true}', stderr: '', exitCode: 0 }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new FeishuPersonalAdapter({ configStore: store, execFile: execMock })
    const res = await adapter.upgradeCli()
    expect(res.ok).toBe(true)
    expect(res.message).toContain('授权')
    expect(store.getEffectiveConfig().feishu.appId).toBe('cli_keep_me')
    expect(store.getEffectiveConfig().feishu.appSecret).toBe('sec_keep_me')
  })
})
