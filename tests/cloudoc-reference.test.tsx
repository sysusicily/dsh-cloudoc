// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearCloudocRefUrls,
  CLOUDOC_REF_STYLE_ID,
  CLOUDOC_USER_TEXT_NODE_ID,
  CloudocReference,
  cloudocReferenceRule,
  nextCloudocMention,
  rememberCloudocRefUrl,
} from '../src/shell/CloudocReference.js'
import { apply } from '../src/shell/index.js'

afterEach(() => {
  cleanup()
  clearCloudocRefUrls()
  document.getElementById(CLOUDOC_REF_STYLE_ID)?.remove()
})

describe('cloudocReferenceRule & nextCloudocMention', () => {
  it('matches the screenshot citation format and extracts provider, docId, and label', () => {
    const text = '#云文档[Receipt-2721-4533.pdf](qqdocs:bxfMCYKaRwSI) 内容摘要'
    const node = cloudocReferenceRule.match(text, 0)
    expect(node).toEqual({
      id: CLOUDOC_USER_TEXT_NODE_ID,
      start: 0,
      end: '#云文档[Receipt-2721-4533.pdf](qqdocs:bxfMCYKaRwSI)'.length,
      data: {
        provider: 'qqdocs',
        docId: 'bxfMCYKaRwSI',
        label: 'Receipt-2721-4533.pdf',
      },
    })
    expect(nextCloudocMention(text, node!.end)).toBeUndefined()
  })

  it('matches all four supported providers sequentially, including without leading whitespace', () => {
    const text =
      '请看#云文档[文档A](qqdocs:q1)和#云文档[表格B](wps:w_2)、#云文档[Wiki C](feishu:f-3)以及#云文档[汇报D](dingtalk:d:4)谢谢'
    const found = []
    let from = 0
    while (from < text.length) {
      const m = nextCloudocMention(text, from)
      if (!m) break
      found.push({ provider: m.data.provider, docId: m.data.docId, label: m.data.label, raw: text.slice(m.start, m.end) })
      from = m.end
    }
    expect(found).toEqual([
      { provider: 'qqdocs', docId: 'q1', label: '文档A', raw: '#云文档[文档A](qqdocs:q1)' },
      { provider: 'wps', docId: 'w_2', label: '表格B', raw: '#云文档[表格B](wps:w_2)' },
      { provider: 'feishu', docId: 'f-3', label: 'Wiki C', raw: '#云文档[Wiki C](feishu:f-3)' },
      { provider: 'dingtalk', docId: 'd:4', label: '汇报D', raw: '#云文档[汇报D](dingtalk:d:4)' },
    ])
  })

  it('handles brackets inside titles without swallowing surrounding prose or unclosed refs', () => {
    const nested = '前文 #云文档[[v2] 季度报告](feishu:abc_123) 后文'
    const m1 = nextCloudocMention(nested, 0)
    expect(m1?.data).toEqual({ provider: 'feishu', docId: 'abc_123', label: '[v2] 季度报告' })

    const mixed = '#云文档[未闭合 普通文本 #云文档[有效文档](wps:ok_1)'
    const m2 = nextCloudocMention(mixed, 0)
    expect(m2?.data).toEqual({ provider: 'wps', docId: 'ok_1', label: '有效文档' })

    const closedWithoutLink = '#云文档[普通标签] 文本 #云文档[目标](qqdocs:t1)'
    const m3 = nextCloudocMention(closedWithoutLink, 0)
    expect(m3?.data).toEqual({ provider: 'qqdocs', docId: 't1', label: '目标' })
  })

  it('ignores unknown providers, empty titles, multiline spans, and respects from boundary', () => {
    expect(nextCloudocMention('#云文档[Doc](unknown:123)', 0)).toBeUndefined()
    expect(nextCloudocMention('#云文档[](qqdocs:123)', 0)).toBeUndefined()
    expect(nextCloudocMention('#云文档[A\nB](qqdocs:123)', 0)).toBeUndefined()
    expect(nextCloudocMention('#云文档[Doc](qqdocs:1)', 1)).toBeUndefined()
    expect(cloudocReferenceRule.id).toBe('cloudoc')
    expect(cloudocReferenceRule.order).toBe(15)
  })
})

describe('CloudocReference component', () => {
  it('injects distinct teal light/dark highlight styles once and renders non-interactive span by default', () => {
    const raw = '#云文档[Receipt-2721-4533.pdf](qqdocs:bxfMCYKaRwSI)'
    const node = nextCloudocMention(raw, 0)!

    render(<CloudocReference node={node} raw={raw} />)
    render(<CloudocReference node={node} raw={raw} />)

    const styleTags = document.querySelectorAll(`#${CLOUDOC_REF_STYLE_ID}`)
    expect(styleTags.length).toBe(1)
    expect(styleTags[0].textContent).toContain('#0f766e')
    expect(styleTags[0].textContent).toContain('#2dd4bf')
    expect(styleTags[0].textContent).toContain('body[data-ds-dark-theme]')

    const chips = screen.getAllByTitle(raw)
    expect(chips[0].tagName).toBe('SPAN')
    expect(chips[0].className).toBe('dsh-cloudoc-ref-chip')
    expect(chips[0].getAttribute('data-cloudoc-ref')).toBe('qqdocs')
    expect(chips[0].getAttribute('data-cloudoc-doc-id')).toBe('bxfMCYKaRwSI')
    expect(chips[0].textContent).toBe('Receipt-2721-4533.pdf')
  })

  it('renders an interactive button that opens the remembered URL on single click', () => {
    const raw = '#云文档[产品周报 52](qqdocs:doc_1)'
    const node = nextCloudocMention(raw, 0)!
    rememberCloudocRefUrl(raw, 'https://docs.qq.com/doc/1')
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)

    try {
      render(<CloudocReference node={node} raw={raw} interactive={true} />)
      const chip = screen.getByTitle(raw)
      expect(chip.tagName).toBe('BUTTON')

      // Double-click should not trigger navigation
      fireEvent.click(chip, { detail: 2 })
      expect(openSpy).not.toHaveBeenCalled()

      // Single click opens document URL
      fireEvent.click(chip, { detail: 1 })
      expect(openSpy).toHaveBeenCalledWith('https://docs.qq.com/doc/1', '_blank', 'noopener,noreferrer')
    } finally {
      openSpy.mockRestore()
    }
  })
})

describe('shell apply() registration', () => {
  it('registers cloudocReferenceRule and conversation.user.text.node slot when uiConversation is present', async () => {
    const registerRule = vi.fn(() => () => {})
    const registerSlot = vi.fn(() => () => {})
    const injectSlot = vi.fn((_name: string, fn: () => unknown) => fn())
    const effectFns: Array<() => unknown> = []

    const services: Record<string, unknown> = {
      uiConversation: { userText: { register: registerRule } },
      'remote:cloudoc': {},
    }

    const fakeCtx = {
      remote: { $mount: vi.fn(async () => {}), cloudoc: {} },
      locale: { register: vi.fn(() => () => {}), bind: vi.fn(() => (k: string) => k) },
      slots: { inject: injectSlot, register: registerSlot },
      get: (name: string) => services[name],
      effect: (fn: () => unknown) => {
        effectFns.push(fn)
        return fn()
      },
      inject: (_deps: string[], cb: (c: unknown) => void) => {
        cb(fakeCtx)
      },
    }

    await apply(fakeCtx as unknown as Parameters<typeof apply>[0])

    expect(registerRule).toHaveBeenCalledWith(cloudocReferenceRule)
    expect(injectSlot).toHaveBeenCalledWith('conversation.user.text.node', expect.any(Function))
    expect(registerSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'conversation.user.text.node',
        key: CLOUDOC_USER_TEXT_NODE_ID,
        priority: 100,
      }),
      CloudocReference,
    )
    expect(document.getElementById(CLOUDOC_REF_STYLE_ID)).toBeTruthy()
  })
})
