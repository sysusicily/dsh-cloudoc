import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DingtalkDwsAdapter, extractOoxmlText, formatDwsError } from '../src/host/adapters/dingtalk-dws.js'
import { CloudocConfigStore } from '../src/host/config.js'
import type { ExecFileFn } from '../src/host/provider.js'

const tempDirs: string[] = []

function makeStore(): CloudocConfigStore {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-cloudoc-dingtalk-'))
  tempDirs.push(dir)
  return new CloudocConfigStore({ profileDir: dir, env: {} })
}

/**
 * Build a minimal valid ZIP archive buffer in memory for OOXML extraction tests.
 */
function buildZipBuffer(entries: Record<string, string | Buffer>): Buffer {
  const localChunks: Buffer[] = []
  const centralChunks: Buffer[] = []
  let offset = 0

  for (const [name, raw] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const content = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, 'utf8')
    const compressed = deflateRawSync(content)

    const local = Buffer.alloc(30 + nameBuf.length)
    local.writeUInt32LE(0x04034b50, 0) // local file header sig
    local.writeUInt16LE(20, 4) // version needed
    local.writeUInt16LE(0, 6) // flags
    local.writeUInt16LE(8, 8) // method: deflate
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(content.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    nameBuf.copy(local, 30)

    const central = Buffer.alloc(46 + nameBuf.length)
    central.writeUInt32LE(0x02014b50, 0) // central dir header sig
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(content.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)

    localChunks.push(local, compressed)
    centralChunks.push(central)
    offset += local.length + compressed.length
  }

  const centralDir = Buffer.concat(centralChunks)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(entries).length, 8)
  eocd.writeUInt16LE(Object.keys(entries).length, 10)
  eocd.writeUInt32LE(centralDir.length, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localChunks, centralDir, eocd])
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('DingTalk Enterprise Adapter (dws CLI)', () => {
  it('detects missing dws CLI binary with install guidance', async () => {
    const store = makeStore()
    const execMock: ExecFileFn = async () => {
      const err = new Error('spawn dws ENOENT') as NodeJS.ErrnoException
      err.code = 'ENOENT'
      throw err
    }

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('missing_cli')
    expect(status.installCommand).toContain('dingtalk-workspace-cli')
    expect(status.message).not.toContain('创建企业')
  })

  it('probes connected enterprise account with multi-profile list and forwards --profile without calling profile switch', async () => {
    const store = makeStore()
    store.saveSettings({ dingtalk: { profile: 'dingCorpB:user02' } })
    const calls: string[][] = []

    const execMock = vi.fn<ExecFileFn>(async (_cmd, args) => {
      calls.push([...args])
      if (args[0] === '--version') {
        return { stdout: 'dws version v1.0.74\n', stderr: '', exitCode: 0 }
      }
      if (args[0] === 'auth' && args[1] === 'status') {
        return {
          stdout: JSON.stringify({
            authenticated: true,
            corpId: 'dingCorpB',
            corpName: '星辰科技',
            userId: 'user02',
            userName: '张三',
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'profile' && args[1] === 'list') {
        return {
          stdout: JSON.stringify({
            profiles: [
              { corpId: 'dingCorpA', corpName: '蓝海集团', userId: 'user01', userName: '张三', isCurrent: true },
              { corpId: 'dingCorpB', corpName: '星辰科技', userId: 'user02', userName: '张三', isCurrent: false },
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'auth' && args[1] === 'login') {
        return { stdout: 'ok', stderr: '', exitCode: 0 }
      }
      if (args[0] === 'auth' && args[1] === 'logout') {
        return { stdout: 'ok', stderr: '', exitCode: 0 }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    })

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('connected')
    expect(status.accountLabel).toBe('张三 · 星辰科技')
    expect(status.transport).toContain('--profile dingCorpB:user02')
    expect(status.profiles).toHaveLength(2)
    expect(status.profiles?.[1].id).toBe('dingCorpB:user02')

    const loginRes = await adapter.loginCli()
    expect(loginRes.ok).toBe(true)

    const logoutRes = await adapter.logoutCli()
    expect(logoutRes.ok).toBe(true)
    expect(logoutRes.message).toContain('dingCorpB:user02')

    // Verify --profile was forwarded on status/login/logout and `profile switch`/`use` was NEVER invoked
    expect(calls.some((a) => a[0] === 'auth' && a[1] === 'status' && a.includes('--profile') && a.includes('dingCorpB:user02'))).toBe(true)
    expect(calls.some((a) => a[0] === 'auth' && a[1] === 'login' && a.includes('--profile') && a.includes('dingCorpB:user02'))).toBe(true)
    expect(calls.some((a) => a[0] === 'auth' && a[1] === 'logout' && a.includes('--profile') && a.includes('dingCorpB:user02'))).toBe(true)
    expect(calls.some((a) => a[0] === 'profile' && (a[1] === 'switch' || a[1] === 'use'))).toBe(false)
  })

  it('classifies enterprise admin CLI whitelist and no-enterprise errors without ever suggesting enterprise creation', async () => {
    const adminErr = formatDwsError('您不在该组织的CLI 授权人员范围内，请联系组织管理员')
    expect(adminErr.isAdminBlocked).toBe(true)
    expect(adminErr.message).toContain('CLI 访问管理')
    expect(adminErr.message).not.toContain('创建企业')
    expect(adminErr.message).not.toContain('新建企业')

    const noOrgErr = formatDwsError('当前账号未加入任何企业组织')
    expect(noOrgErr.isNoEnterprise).toBe(true)
    expect(noOrgErr.message).toContain('仅支持已加入钉钉企业的用户')
    expect(noOrgErr.message).not.toContain('创建企业')

    const store = makeStore()
    const execMock: ExecFileFn = async (_cmd, args) => {
      if (args[0] === '--version') return { stdout: 'dws version v1.0.74', stderr: '', exitCode: 0 }
      if (args[0] === 'auth' && args[1] === 'status') {
        return {
          stdout: '',
          stderr: 'Error: 您不在该组织的CLI 授权人员范围内，请联系组织管理员',
          exitCode: 1,
        }
      }
      if (args[0] === 'profile') return { stdout: '[]', stderr: '', exitCode: 0 }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    }

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })
    const status = await adapter.probe()
    expect(status.state).toBe('error')
    expect(status.message).toContain('CLI 访问管理')
    expect(status.actionUrl).toBe('https://open-dev.dingtalk.com/')
  })

  it('installs and upgrades dws CLI with npm fallback', async () => {
    const store = makeStore()
    const calls: Array<{ cmd: string; args: string[] }> = []
    const execMock: ExecFileFn = async (cmd, args) => {
      calls.push({ cmd, args })
      if (cmd === 'dws' && args[0] === 'upgrade') {
        return { stdout: '', stderr: 'self-upgrade unavailable', exitCode: 1 }
      }
      return { stdout: 'ok', stderr: '', exitCode: 0 }
    }

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })
    const installRes = await adapter.installCli()
    expect(installRes.ok).toBe(true)
    expect(calls[0]).toEqual({ cmd: 'npm', args: ['install', '-g', 'dingtalk-workspace-cli@latest'] })

    const upgradeRes = await adapter.upgradeCli()
    expect(upgradeRes.ok).toBe(true)
    expect(calls.some((c) => c.cmd === 'dws' && c.args[0] === 'upgrade' && c.args[1] === '-y')).toBe(true)
    expect(calls.filter((c) => c.cmd === 'npm').length).toBe(2)
  })

  it('supports all 4 views, hierarchical drill-down (personal folder / wiki space / org drive space), and aggregated search', async () => {
    const store = makeStore()
    store.saveSettings({ dingtalk: { profile: 'ding1:u1', enableWiki: true } })
    const calls: string[][] = []

    const execMock: ExecFileFn = async (_cmd, args) => {
      calls.push([...args])
      if (args[0] === 'drive' && args[1] === 'list' && args.includes('--space-id')) {
        return {
          stdout: JSON.stringify({
            items: [{ dentryUuid: 'org_doc_1', name: '团队制度.adoc', docType: 'adoc' }],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === 'list' && args.includes('--folder')) {
        return {
          stdout: JSON.stringify({
            items: [{ dentryUuid: 'sub_file_1', name: '子目录需求.docx', extension: 'docx' }],
            nextCursor: 'cur_2',
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === 'list') {
        return {
          stdout: JSON.stringify({
            items: [
              { dentryUuid: 'fld_1', name: '项目资料', dentryType: 'folder' },
              { dentryUuid: 'doc_1', name: '季度规划.adoc', docType: 'adoc', modifiedTime: 1730000000000 },
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'wiki' && args[1] === 'space' && args[2] === 'list') {
        const typeIdx = args.indexOf('--type')
        const spaceType = typeIdx >= 0 ? args[typeIdx + 1] : ''
        if (spaceType === 'myWikiSpace') {
          return {
            stdout: JSON.stringify({ spaces: [{ workspaceId: 'ws_my', name: '我的文档空间' }] }),
            stderr: '',
            exitCode: 0,
          }
        }
        if (spaceType === 'orgWikiSpace') {
          return {
            stdout: JSON.stringify({ spaces: [{ workspaceId: 'ws_eng', name: '研发知识库' }] }),
            stderr: '',
            exitCode: 0,
          }
        }
        if (spaceType === 'orgSpace') {
          return {
            stdout: JSON.stringify({ spaces: [{ spaceId: '998877', name: '全员共享盘' }] }),
            stderr: '',
            exitCode: 0,
          }
        }
      }
      if (args[0] === 'wiki' && args[1] === 'node' && args[2] === 'list') {
        return {
          stdout: JSON.stringify({
            nodes: [
              { nodeId: 'wn_folder', name: '架构设计', nodeType: 'folder' },
              { nodeId: 'wn_doc', name: 'RFC-001.adoc', docType: 'adoc' },
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === '+recent') {
        return {
          stdout: JSON.stringify({ items: [{ dentryUuid: 'rec_1', name: '最近会议纪要.adoc', docType: 'adoc' }] }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === '+star-list') {
        return {
          stdout: JSON.stringify({ items: [{ dentryUuid: 'star_1', name: '年度 OKR.axls', docType: 'axls' }] }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'drive' && args[1] === 'search') {
        return {
          stdout: JSON.stringify({
            items: [
              { dentryUuid: 'hit_1', name: '预算表.able', docType: 'able' },
              { dentryUuid: 'hit_1', name: '预算表.able', docType: 'able' }, // duplicate
              { dentryUuid: 'hit_2', name: '架构脑图.amind', docType: 'amind' },
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    }

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })

    // 1. my_docs root includes drive + myWikiSpace
    const myDocs = await adapter.listChildren({ parentId: null, view: 'my_docs' })
    expect(myDocs.items.map((i) => i.id)).toEqual(['fld_1', 'doc_1', 'ws_my'])
    expect(myDocs.items[2].kind).toBe('wiki')
    expect(myDocs.items[2].driveId).toBe('wiki:ws_my')

    // 2. shared root includes orgWikiSpace + orgSpace
    const shared = await adapter.listChildren({ parentId: null, view: 'shared' })
    expect(shared.items.map((i) => ({ id: i.id, kind: i.kind, driveId: i.driveId }))).toEqual([
      { id: 'ws_eng', kind: 'wiki', driveId: 'wiki:ws_eng' },
      { id: '998877', kind: 'folder', driveId: 'space:998877' },
    ])

    // 3. recent & starred
    const recent = await adapter.listChildren({ parentId: null, view: 'recent' })
    expect(recent.items[0].id).toBe('rec_1')
    const starred = await adapter.listChildren({ parentId: null, view: 'starred' })
    expect(starred.items[0].kind).toBe('sheet')

    // 4. drill-down: wiki root (no --folder), wiki subfolder (with --folder), org space root, personal folder
    const wikiRoot = await adapter.listChildren({ parentId: 'ws_eng', driveId: 'wiki:ws_eng', view: 'shared' })
    expect(wikiRoot.items.map((i) => i.id)).toEqual(['wn_folder', 'wn_doc'])
    expect(wikiRoot.items[0].driveId).toBe('wiki:ws_eng')
    const wikiRootCall = calls.find((c) => c[0] === 'wiki' && c[1] === 'node' && !c.includes('--folder'))
    expect(wikiRootCall).toBeTruthy()

    await adapter.listChildren({ parentId: 'wn_folder', driveId: 'wiki:ws_eng', view: 'shared' })
    expect(calls.some((c) => c[0] === 'wiki' && c[1] === 'node' && c.includes('--folder') && c.includes('wn_folder'))).toBe(true)

    const orgFiles = await adapter.listChildren({ parentId: '998877', driveId: 'space:998877', view: 'shared' })
    expect(orgFiles.items[0].id).toBe('org_doc_1')
    expect(orgFiles.items[0].driveId).toBe('space:998877')

    const sub = await adapter.listChildren({ parentId: 'fld_1', view: 'my_docs' })
    expect(sub.items[0].id).toBe('sub_file_1')
    expect(sub.nextCursor).toBe('cur_2')

    // 5. search deduplicates results
    const searchRes = await adapter.search({ query: '预算' })
    expect(searchRes.items.map((i) => i.id)).toEqual(['hit_1', 'hit_2'])
    expect(searchRes.items[0].kind).toBe('sheet')
    expect(searchRes.items[1].kind).toBe('doc')

    // Every single call forwarded --profile ding1:u1
    for (const callArgs of calls) {
      expect(callArgs).toContain('--profile')
      expect(callArgs).toContain('ding1:u1')
    }
  })

  it('reads all DingTalk online cloud document types (.adoc, .axls, .able, .amind, .adraw)', async () => {
    const store = makeStore()
    const execMock: ExecFileFn = async (_cmd, args) => {
      if (args[0] === 'drive' && args[1] === '+info') {
        const nodeId = args[args.indexOf('--node') + 1]
        const map: Record<string, unknown> = {
          id_adoc: { name: '需求评审.adoc', docType: 'adoc', url: 'https://alidocs.dingtalk.com/i/nodes/id_adoc' },
          id_axls: { name: '排期表.axls', docType: 'axls' },
          id_able: { name: '任务追踪.able', docType: 'aitable' },
          id_amind: { name: '产品脑图.amind', docType: 'amind' },
          id_adraw: { name: '系统白板.adraw', docType: 'adraw' },
        }
        return { stdout: JSON.stringify(map[nodeId] ?? {}), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'doc' && args[1] === 'read') {
        return { stdout: JSON.stringify({ title: '需求评审', markdown: '# 需求评审\n\n核心结论' }), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'sheet' && args[1] === 'list') {
        return { stdout: JSON.stringify({ items: [{ sheetId: 's1', name: 'Q1排期' }] }), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'sheet' && args[1] === 'range') {
        return {
          stdout: JSON.stringify({
            hasMore: true,
            cells: [
              [{ value: '事项' }, { value: '负责人' }],
              [{ value: '钉钉文档适配' }, { value: '张三' }],
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'aitable' && args[1] === 'table') {
        return {
          stdout: JSON.stringify({
            items: [
              {
                tableId: 'tbl1',
                name: '研发任务',
                fields: [
                  { fieldId: 'f1', name: '标题' },
                  { fieldId: 'f2', name: '状态' },
                ],
              },
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'aitable' && args[1] === 'record') {
        return {
          stdout: JSON.stringify({
            records: [{ recordId: 'r1', fields: { f1: '实现 dws 适配器', f2: '进行中' } }],
            nextCursor: 'next_page',
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'mind' && args[1] === 'node') {
        return {
          stdout: JSON.stringify({
            nodes: [
              { id: 'm1', text: '产品路线图' },
              { id: 'm2', parentId: 'm1', text: '第一季度' },
              { id: 'm3', parentId: 'm2', text: '钉钉接入' },
            ],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      if (args[0] === 'whiteboard' && args[1] === 'query') {
        return {
          stdout: JSON.stringify({
            pages: [{ title: '架构图', elements: [{ text: 'Shell UI' }, { text: 'Host dws Adapter' }] }],
          }),
          stderr: '',
          exitCode: 0,
        }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    }

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })

    const adoc = await adapter.readContent({ provider: 'dingtalk', id: 'id_adoc' })
    expect(adoc.content).toContain('# 需求评审')

    const axls = await adapter.readContent({ provider: 'dingtalk', id: 'id_axls' })
    expect(axls.content).toContain('## Q1排期')
    expect(axls.content).toContain('| 事项 | 负责人 |')
    expect(axls.content).toContain('| 钉钉文档适配 | 张三 |')
    expect(axls.truncated).toBe(true)
    expect(axls.warnings?.some((w) => w.includes('A1:Z100'))).toBe(true)

    const able = await adapter.readContent({ provider: 'dingtalk', id: 'id_able' })
    expect(able.content).toContain('## 研发任务')
    expect(able.content).toContain('| 标题 | 状态 |')
    expect(able.content).toContain('| 实现 dws 适配器 | 进行中 |')
    expect(able.warnings?.some((w) => w.includes('50 条'))).toBe(true)

    const amind = await adapter.readContent({ provider: 'dingtalk', id: 'id_amind' })
    expect(amind.content).toContain('- 产品路线图')
    expect(amind.content).toContain('  - 第一季度')
    expect(amind.content).toContain('    - 钉钉接入')

    const adraw = await adapter.readContent({ provider: 'dingtalk', id: 'id_adraw' })
    expect(adraw.content).toContain('- 架构图')
    expect(adraw.content).toContain('- Shell UI')
    expect(adraw.content).toContain('- Host dws Adapter')
  })

  it('downloads standard Drive text & OOXML files (.md, .docx, .xlsx, .pptx) into isolated temp dir and always cleans up', async () => {
    const store = makeStore()
    const createdTempDirs: string[] = []

    const docxZip = buildZipBuffer({
      'word/document.xml':
        '<w:document><w:body><w:p><w:r><w:t>Hello &amp; World</w:t></w:r></w:p><w:p><w:r><w:t>第二段内容</w:t></w:r></w:p></w:body></w:document>',
    })
    const xlsxZip = buildZipBuffer({
      'xl/sharedStrings.xml': '<sst><si><t>项目</t></si><si><t>进度</t></si><si><t>完成</t></si></sst>',
      'xl/worksheets/sheet1.xml':
        '<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row><row><c t="inlineStr"><is><t>dws</t></is></c><c t="s"><v>2</v></c></row></sheetData></worksheet>',
    })
    const pptxZip = buildZipBuffer({
      'ppt/slides/slide1.xml': '<p:sld><a:t>封面标题</a:t><a:t>副标题</a:t></p:sld>',
      'ppt/slides/slide2.xml': '<p:sld><a:t>第二页要点</a:t></p:sld>',
    })

    const execMock: ExecFileFn = async (_cmd, args) => {
      if (args[0] === 'drive' && args[1] === '+info') {
        const id = args[args.indexOf('--node') + 1]
        const infoMap: Record<string, unknown> = {
          f_md: { name: 'notes.md', extension: 'md', size: 120 },
          f_docx: { name: 'spec.docx', extension: 'docx', size: docxZip.length },
          f_xlsx: { name: 'metrics.xlsx', extension: 'xlsx', size: xlsxZip.length },
          f_pptx: { name: 'deck.pptx', extension: 'pptx', size: pptxZip.length },
          f_pdf: { name: 'contract.pdf', extension: 'pdf', size: 512_000, url: 'https://alidocs.dingtalk.com/pdf' },
          f_big: { name: 'huge.csv', extension: 'csv', size: 25 * 1024 * 1024 },
          f_png: { name: 'diagram.png', extension: 'png', size: 102_400 },
        }
        return { stdout: JSON.stringify(infoMap[id] ?? {}), stderr: '', exitCode: 0 }
      }
      if (args[0] === 'drive' && args[1] === 'download') {
        const id = args[args.indexOf('--node') + 1]
        const outDir = args[args.indexOf('--output') + 1]
        createdTempDirs.push(outDir)
        if (id === 'f_md') writeFileSync(join(outDir, 'notes.md'), '# Local Note\n\nPlain markdown body.', 'utf8')
        if (id === 'f_docx') writeFileSync(join(outDir, 'spec.docx'), docxZip)
        if (id === 'f_xlsx') writeFileSync(join(outDir, 'metrics.xlsx'), xlsxZip)
        if (id === 'f_pptx') writeFileSync(join(outDir, 'deck.pptx'), pptxZip)
        return { stdout: JSON.stringify({ ok: true }), stderr: '', exitCode: 0 }
      }
      return { stdout: '{}', stderr: '', exitCode: 0 }
    }

    const adapter = new DingtalkDwsAdapter({ configStore: store, execFile: execMock })

    const mdRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_md' })
    expect(mdRes.format).toBe('markdown')
    expect(mdRes.content).toContain('# Local Note')

    const docxRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_docx' })
    expect(docxRes.content).toContain('Hello & World')
    expect(docxRes.content).toContain('第二段内容')

    const xlsxRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_xlsx' })
    expect(xlsxRes.content).toContain('| 项目 | 进度 |')
    expect(xlsxRes.content).toContain('| dws | 完成 |')

    const pptxRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_pptx' })
    expect(pptxRes.content).toContain('## Slide 1')
    expect(pptxRes.content).toContain('封面标题')
    expect(pptxRes.content).toContain('## Slide 2')

    // All temp dirs must be cleaned up unconditionally
    expect(createdTempDirs.length).toBe(4)
    for (const dir of createdTempDirs) {
      expect(existsSync(dir)).toBe(false)
    }

    // PDF, oversized (>20MB), and binary files never trigger download and return metadata + warnings
    const pdfRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_pdf' })
    expect(pdfRes.content).toContain('contract.pdf')
    expect(pdfRes.warnings?.[0]).toContain('PDF')

    const bigRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_big' })
    expect(bigRes.truncated).toBe(true)
    expect(bigRes.warnings?.[0]).toContain('20 MB')

    const pngRes = await adapter.readContent({ provider: 'dingtalk', id: 'f_png' })
    expect(pngRes.warnings?.[0]).toContain('二进制')

    // Download count unchanged after pdf/big/png
    expect(createdTempDirs.length).toBe(4)
    expect(extractOoxmlText('docx', Buffer.from('not-a-zip'))).toBe('')
  })
})
