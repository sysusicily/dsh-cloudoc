import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CloudocConfigStore } from '../src/host/config.js'
import type { ExecFileFn } from '../src/host/provider.js'
import { CloudocUpdateService, compareSemver, extractSemver } from '../src/host/updates.js'

const tempDirs: string[] = []

function makeStore(): CloudocConfigStore {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-updates-'))
  tempDirs.push(dir)
  return new CloudocConfigStore({ profileDir: dir, env: {} })
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('Automatic Version & Update Detection (WPS / Tencent Docs / Feishu)', () => {
  it('extracts and compares semantic versions accurately', () => {
    expect(extractSemver('kdocs-cli v2.9.0 — 金山文档')).toBe('2.9.0')
    expect(compareSemver('2.10.0', '2.9.0')).toBeGreaterThan(0)
    expect(compareSemver('2.9.0', '2.9.0')).toBe(0)
    expect(compareSemver('1.2.3', '1.3.0')).toBeLessThan(0)
  })

  it('detects WPS kdocs-cli update, Feishu npm newer release, and Tencent Docs MCP schema change, and caches for 24h', async () => {
    let now = 1_700_000_000_000
    const store = makeStore()
    store.saveSettings({ qqdocs: { token: 'qq_tok_123456' } })
    // Seed an earlier Tencent Docs MCP snapshot to verify schema-change detection
    store.saveMcpSnapshot('qqdocs-mcp', {
      serverVersion: '1.0.0',
      toolNames: ['query_space_node'],
      updatedAt: now - 100_000,
    })

    const execMock = vi.fn<ExecFileFn>(async (cmd, args) => {
      if (cmd.includes('kdocs-cli') && args[0] === 'version') {
        return { stdout: 'kdocs-cli v2.9.0\n', stderr: '', exitCode: 0 }
      }
      if (cmd.includes('kdocs-cli') && args[0] === 'upgrade' && args[1] === '--check') {
        return {
          stdout: JSON.stringify({ current: '2.9.0', latest_version: '2.10.1', has_update: true }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (cmd.includes('lark-cli') && args[0] === '--version') {
        return { stdout: 'lark-cli 1.1.0\n', stderr: '', exitCode: 0 }
      }
      if (cmd === 'dws' && args[0] === '--version') {
        return { stdout: 'dws version v1.0.70\n', stderr: '', exitCode: 0 }
      }
      if (cmd === 'dws' && args[0] === 'upgrade' && args[1] === '--check') {
        return { stdout: '当前 v1.0.70，最新发布 1.0.74', stderr: '', exitCode: 0 }
      }
      return { stdout: '', stderr: '', exitCode: 0 }
    })

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes('docs.qq.com/openapi/mcp')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string }
        if (body.method === 'initialize') {
          return new Response(
            JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { serverInfo: { version: '1.1.0' } } }),
          )
        }
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              tools: [{ name: 'query_space_node' }, { name: 'search_space_file' }],
            },
          }),
        )
      }
      if (url.includes('registry.npmjs.org/@larksuite/cli/latest')) {
        return new Response(JSON.stringify({ version: '1.3.0' }))
      }
      if (url.includes('registry.npmjs.org/dingtalk-workspace-cli/latest')) {
        return new Response(JSON.stringify({ version: '1.0.74' }))
      }
      return new Response('{}', { status: 404 })
    }) as unknown as typeof fetch

    const service = new CloudocUpdateService({
      configStore: store,
      execFile: execMock,
      fetchImpl: fetchMock,
      now: () => now,
    })

    const first = await service.checkAll(false)
    expect(first.fromCache).toBe(false)

    const qq = first.updates.find((u) => u.provider === 'qqdocs')!
    expect(qq.status).toBe('schema_changed')
    expect(qq.hasUpdate).toBe(true)
    expect(qq.addedTools).toEqual(['search_space_file'])

    const wps = first.updates.find((u) => u.provider === 'wps')!
    expect(wps.status).toBe('update_available')
    expect(wps.currentVersion).toBe('2.9.0')
    expect(wps.latestVersion).toBe('2.10.1')
    expect(wps.canAutoUpgrade).toBe(true)

    const feishu = first.updates.find((u) => u.provider === 'feishu')!
    expect(feishu.status).toBe('update_available')
    expect(feishu.currentVersion).toBe('1.1.0')
    expect(feishu.latestVersion).toBe('1.3.0')
    expect(feishu.canAutoUpgrade).toBe(true)

    const dingtalk = first.updates.find((u) => u.provider === 'dingtalk')!
    expect(dingtalk.status).toBe('update_available')
    expect(dingtalk.currentVersion).toBe('1.0.70')
    expect(dingtalk.latestVersion).toBe('1.0.74')
    expect(dingtalk.canAutoUpgrade).toBe(true)

    // Within 24h window -> returns cached report without re-calling network/CLI
    const callsBeforeCache = execMock.mock.calls.length
    now += 60 * 60 * 1000 // +1 hour
    const cached = await service.checkAll(false)
    expect(cached.fromCache).toBe(true)
    expect(execMock.mock.calls.length).toBe(callsBeforeCache)

    // Force check bypasses 24h cache
    const forced = await service.checkAll(true)
    expect(forced.fromCache).toBe(false)
    expect(execMock.mock.calls.length).toBeGreaterThan(callsBeforeCache)
  })
})
