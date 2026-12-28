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

  it('lists personal drive lazily, gracefully degrades when wiki permission is denied, and flags quota warning', async () => {
    const store = makeStore()
    store.saveSettings({ feishu: { appId: 'cli_123456', appSecret: 'sec_999999', enableWiki: true } })

    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      if (args[0] === 'auth') {
        return { stdout: JSON.stringify({ authenticated: true, user: 'Alice' }), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'drive' && args[2] === 'list') {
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
        return { stdout: '', stderr: 'Permission denied: wiki:wiki.readonly missing', exitCode: 1 }
      }
      if (args[0] === 'drive' && args[2] === 'search') {
        return {
          stdout: JSON.stringify({ data: { files: [{ token: 'docx_fs', name: '架构设计', type: 'docx' }] } }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'docx' && args[1] === 'read') {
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
})
