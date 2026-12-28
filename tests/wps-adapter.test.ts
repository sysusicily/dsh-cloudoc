import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WpsKdocsAdapter } from '../src/host/adapters/wps-kdocs.js'
import { CloudocConfigStore } from '../src/host/config.js'
import type { ExecFileFn } from '../src/host/provider.js'

const tempDirs: string[] = []

function makeStore(): CloudocConfigStore {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-wps-'))
  tempDirs.push(dir)
  return new CloudocConfigStore({ profileDir: dir, env: {} })
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('Phase 2 — WpsKdocsAdapter', () => {
  it('gracefully reports missing_cli when kdocs-cli is not installed', async () => {
    const execMock: ExecFileFn = vi.fn(async () => {
      const err = new Error('spawn ENOENT') as NodeJS.ErrnoException
      err.code = 'ENOENT'
      throw err
    })
    const adapter = new WpsKdocsAdapter({ configStore: makeStore(), execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('missing_cli')
    expect(status.installCommand).toContain('kdocs-skill')
  })

  it('probes authenticated keychain status, lists/searches safely via argument arrays, and reads content', async () => {
    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      if (args[0] === 'version') return { stdout: 'kdocs-cli v2.9.0\n', stderr: '', exitCode: 0 }
      if (args[0] === 'auth' && args[1] === 'status') {
        return { stdout: JSON.stringify({ authenticated: true, user: 'soso' }), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'drive' && args[1] === 'list-my-files') {
        return {
          stdout: JSON.stringify({
            data: {
              items: [
                { id: 'fld_wps', drive_id: '8001', name: '知识归档', type: 'folder', mtime: 1735200000 },
                { id: 'doc_wps', drive_id: '8001', name: '项目规划.otl', type: 'otl', mtime: 1735280000 },
              ],
            },
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === 'search-files') {
        // Verify shell metacharacters are safely passed inside JSON args array, never shell-expanded
        const parsed = JSON.parse(args[3]) as { keyword: string }
        expect(parsed.keyword).toBe('$(rm -rf /); test')
        return {
          stdout: JSON.stringify({
            data: { items: [{ id: 'doc_wps', name: '安全测试.docx', type: 'file', path: '我的云文档' }] },
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === 'read-file') {
        const parsed = JSON.parse(args[3]) as { task_id?: string }
        if (!parsed.task_id) {
          return { stdout: JSON.stringify({ data: { status: 'pending', task_id: 't-1' } }), stderr: '', exitCode: 0 }
        }
        return {
          stdout: JSON.stringify({
            data: { title: '项目规划', content: '# WPS 规划正文', warnings: ['首屏摘要'] },
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new WpsKdocsAdapter({ configStore: makeStore(), execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('connected')
    expect(status.cliVersion).toBe('kdocs-cli v2.9.0')

    const list = await adapter.listChildren({ parentId: null, view: 'my_docs' })
    expect(list.items).toHaveLength(2)
    expect(list.items[0]).toMatchObject({ provider: 'wps', id: 'fld_wps', driveId: '8001', kind: 'folder' })
    expect(list.items[1]).toMatchObject({ provider: 'wps', id: 'doc_wps', kind: 'doc' })

    const search = await adapter.search({ query: '$(rm -rf /); test' })
    expect(search.items[0]?.id).toBe('doc_wps')

    const read = await adapter.readContent({ provider: 'wps', id: 'doc_wps' })
    expect(read.content).toBe('# WPS 规划正文')
    expect(read.warnings).toEqual(['首屏摘要'])
  })

  it('supports loginCli, logoutCli, and upgradeCli via kdocs-cli argument arrays', async () => {
    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      if (args[0] === 'auth' && args[1] === 'login') return { stdout: 'ok', stderr: '', exitCode: 0 }
      if (args[0] === 'auth' && args[1] === 'logout') return { stdout: 'ok', stderr: '', exitCode: 0 }
      if (args[0] === 'upgrade' && args[1] === '--yes') return { stdout: 'upgraded to v2.10.0', stderr: '', exitCode: 0 }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new WpsKdocsAdapter({ configStore: makeStore(), execFile: execMock })
    expect((await adapter.loginCli()).ok).toBe(true)
    expect((await adapter.upgradeCli()).message).toContain('v2.10.0')
    expect((await adapter.logoutCli()).ok).toBe(true)
  })

  it('auto-recovers EACCES on kdocs-cli after self-upgrade instead of falsely reporting unauthenticated', async () => {
    let attempts = 0
    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      if (args[0] === 'version') {
        attempts += 1
        if (attempts === 1) {
          return { stdout: '', stderr: 'spawn EACCES: permission denied', exitCode: 126 }
        }
        return { stdout: '2.10.5', stderr: '', exitCode: 0 }
      }
      if (args[0] === 'auth' && args[1] === 'status') {
        return { stdout: JSON.stringify({ authenticated: true }), stderr: '', exitCode: 0 }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new WpsKdocsAdapter({ configStore: makeStore(), execFile: execMock })
    const status = await adapter.probe()
    expect(attempts).toBe(2)
    expect(status.state).toBe('connected')
    expect(status.cliVersion).toBe('2.10.5')
  })
})
