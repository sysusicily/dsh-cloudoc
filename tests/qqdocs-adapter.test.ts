import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QQDOCS_MCP_AUTH_URL, QqdocsMcpAdapter } from '../src/host/adapters/qqdocs-mcp.js'
import { CloudocConfigStore } from '../src/host/config.js'

const tempDirs: string[] = []

function makeStore(token = ''): CloudocConfigStore {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-qq-'))
  tempDirs.push(dir)
  const store = new CloudocConfigStore({ profileDir: dir, env: {} })
  if (token) store.saveSettings({ qqdocs: { token } })
  return store
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('Phase 1 — QqdocsMcpAdapter', () => {
  it('reports unconfigured when no token is saved', async () => {
    const adapter = new QqdocsMcpAdapter({ configStore: makeStore() })
    const status = await adapter.probe()
    expect(status.state).toBe('unconfigured')
    expect(status.actionUrl).toBe(QQDOCS_MCP_AUTH_URL)
  })

  it('uses strict Authorization header, discovers tools, lists folders/docs, searches, and reads content', async () => {
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>
      expect(headers.Authorization).toBe('my_personal_qq_token')
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        id: number
        method: string
        params?: { name?: string; arguments?: Record<string, unknown> }
      }

      if (body.method === 'initialize') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26' } }))
      }
      if (body.method === 'tools/list') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              tools: [
                { name: 'query_space_node' },
                { name: 'search_space_file' },
                { name: 'get_smartcanvas_content' },
              ],
            },
          }),
        )
      }
      if (body.method === 'tools/call' && body.params?.name === 'query_space_node') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    nodes: [
                      { fileId: 'fld_1', title: '2026 Q4', fileType: 'folder', modifyTime: 1735200000 },
                      {
                        fileId: 'doc_1',
                        title: '产品周报',
                        fileType: 'doc',
                        url: 'https://docs.qq.com/doc/1',
                        modifyTime: 1735280000,
                      },
                    ],
                  }),
                },
              ],
            },
          }),
        )
      }
      if (body.method === 'tools/call' && body.params?.name === 'search_space_file') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              structuredContent: {
                files: [
                  {
                    id: 'doc_1',
                    fileName: '产品周报',
                    fileType: 'doc',
                    pathName: '我的文档 / 2026 Q4',
                  },
                ],
              },
            },
          }),
        )
      }
      if (body.method === 'tools/call' && body.params?.name === 'get_smartcanvas_content') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              content: [{ type: 'text', text: '# 产品周报\n\n本周完成了 MVP 开发。' }],
            },
          }),
        )
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch

    const adapter = new QqdocsMcpAdapter({
      configStore: makeStore('my_personal_qq_token'),
      fetchImpl: mockFetch,
    })

    const status = await adapter.probe()
    expect(status.state).toBe('connected')

    const page = await adapter.listChildren({ parentId: null, view: 'my_docs' })
    expect(page.items).toHaveLength(2)
    expect(page.items[0]).toMatchObject({ provider: 'qqdocs', id: 'fld_1', kind: 'folder', title: '2026 Q4' })
    expect(page.items[1]).toMatchObject({ provider: 'qqdocs', id: 'doc_1', kind: 'doc', url: 'https://docs.qq.com/doc/1' })

    const searchRes = await adapter.search({ query: '周报' })
    expect(searchRes.items[0]).toMatchObject({ id: 'doc_1', pathLabel: '我的文档 / 2026 Q4' })

    const readRes = await adapter.readContent({ provider: 'qqdocs', id: 'doc_1' })
    expect(readRes.content).toContain('# 产品周报')
  })

  it('maps HTTP 401 to unauthenticated with auth page link', async () => {
    const adapter = new QqdocsMcpAdapter({
      configStore: makeStore('expired_token'),
      fetchImpl: (async () => new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch,
    })
    const status = await adapter.probe()
    expect(status.state).toBe('unauthenticated')
    expect(status.actionUrl).toBe(QQDOCS_MCP_AUTH_URL)
  })

  it('prefers real Tencent Docs manage.folder_list / manage.recent_online_file / manage.search_file over query_space_node', async () => {
    const calledTools: Array<{ name?: string; args?: Record<string, unknown> }> = []
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        id: number
        method: string
        params?: { name?: string; arguments?: Record<string, unknown> }
      }
      if (body.method === 'initialize') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: {} }))
      }
      if (body.method === 'tools/list') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              tools: [
                { name: 'query_space_node' },
                { name: 'manage.folder_list' },
                { name: 'manage.recent_online_file' },
                { name: 'manage.search_file' },
                { name: 'smartcanvas.read' },
              ],
            },
          }),
        )
      }
      if (body.method === 'tools/call') {
        calledTools.push({ name: body.params?.name, args: body.params?.arguments })
        if (body.params?.name === 'manage.folder_list') {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      list: [
                        { id: 'fld_a', title: '工作文件夹', is_folder: true, modify_time: '1675489796103' },
                        {
                          id: 'pdf_1',
                          title: '说明.pdf',
                          is_folder: false,
                          ext: 'pdf',
                          url: 'https://docs.qq.com/pdf/1',
                        },
                      ],
                    }),
                  },
                ],
              },
            }),
          )
        }
        if (body.params?.name === 'manage.recent_online_file') {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: body.id,
              result: {
                content: [
                  {
                    type: 'text',
                    text: JSON.stringify({
                      files: [{ file_id: 'rec_1', file_name: '最近表格', file_url: 'https://docs.qq.com/sheet/1' }],
                    }),
                  },
                ],
              },
            }),
          )
        }
      }
      return new Response('Not found', { status: 404 })
    }) as unknown as typeof fetch

    const adapter = new QqdocsMcpAdapter({
      configStore: makeStore('live_qq_token'),
      fetchImpl: mockFetch,
    })

    const root = await adapter.listChildren({ parentId: null, view: 'my_docs' })
    expect(calledTools[0]).toEqual({ name: 'manage.folder_list', args: { folder_id: '', start: 0 } })
    expect(root.items[0]).toMatchObject({ id: 'fld_a', kind: 'folder', title: '工作文件夹' })
    expect(root.items[1]).toMatchObject({ id: 'pdf_1', kind: 'doc', url: 'https://docs.qq.com/pdf/1' })

    const recent = await adapter.listChildren({ parentId: null, view: 'recent' })
    expect(calledTools[1]).toEqual({ name: 'manage.recent_online_file', args: { num: 1, count: 20, order_by: 0 } })
    expect(recent.items[0]).toMatchObject({ id: 'rec_1', title: '最近表格', url: 'https://docs.qq.com/sheet/1' })
  })
})
