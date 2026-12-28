// @vitest-environment happy-dom
import type { Context } from '@deepseek-ai/cordis'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CloudocNode } from '../src/shared/protocol.js'
import { CloudocNativeOverlay } from '../src/shell/CloudocNativeOverlay.js'
import {
  clipboardOffsetToDetectOffset,
  CLOUDOC_REFERENCE_SOURCE,
  findHashTokenSpanInDraft,
  insertNativeCloudocReference,
} from '../src/shell/index.js'

afterEach(() => {
  cleanup()
})

const DOCS: CloudocNode[] = [
  { provider: 'qqdocs', id: 'doc_1', parentId: null, kind: 'doc', title: '产品周报 52', url: 'https://docs.qq.com/doc/1' },
  { provider: 'wps', id: 'fld_1', parentId: null, kind: 'folder', title: '2026 Q4' },
]

function setCaretAtEnd(el: HTMLElement): void {
  const sel = window.getSelection()
  if (!sel) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  sel.removeAllRanges()
  sel.addRange(range)
}

describe('CloudocNativeOverlay inside DSH native [data-composer-card]', () => {
  it('stays invisible until # is typed in native [data-composer-input], opens popover, and replaces #query on select', async () => {
    const api = {
      listCloudocNodes: vi.fn(async () => ({ items: DOCS, stale: false, providerErrors: [] })),
      searchCloudocNodes: vi.fn(async ({ query }: { query: string }) => ({
        items: DOCS.filter((d) => d.title.includes(query)),
        stale: false,
        providerErrors: [],
      })),
      setSessionCitations: vi.fn(async (_sid: string, citations: unknown[]) => ({ count: citations.length })),
    }

    render(
      <div data-composer-card="">
        <div data-composer-overlay="">
          <CloudocNativeOverlay api={api} sessionId="sess-1" debounceMs={5} />
        </div>
        <div data-composer-input="" data-testid="native-dsh-input" contentEditable={true} suppressContentEditableWarning />
      </div>,
    )

    // Popover is closed (zero visual footprint) initially
    expect(screen.queryByTestId('cloudoc-mention-popover')).toBeNull()

    const editor = screen.getByTestId('native-dsh-input')
    editor.textContent = '请帮我总结 #'
    setCaretAtEnd(editor)
    fireEvent.input(editor)

    // Popover opens right inside native overlay
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_1')).toBeTruthy())

    // Pressing Enter intercepts native submit and replaces `#` with formatted cloudoc ref
    const submitBubbleSpy = vi.fn()
    editor.addEventListener('keydown', submitBubbleSpy)
    fireEvent.keyDown(editor, { key: 'Enter', isComposing: false })

    await waitFor(() => expect(screen.queryByTestId('cloudoc-mention-popover')).toBeNull())
    expect(submitBubbleSpy).not.toHaveBeenCalled()
    expect(editor.textContent).toContain('#云文档[产品周报 52](qqdocs:doc_1)')
    expect(editor.textContent?.trim()).toBe('请帮我总结 #云文档[产品周报 52](qqdocs:doc_1)')
    expect(api.setSessionCitations).toHaveBeenCalledWith(
      'sess-1',
      expect.arrayContaining([expect.objectContaining({ provider: 'qqdocs', id: 'doc_1' })]),
    )
  })

  it('cleanly replaces # without leaving a trailing # even when caret resets to offset 0 on mouse click', async () => {
    const api = {
      listCloudocNodes: vi.fn(async () => ({ items: DOCS, stale: false, providerErrors: [] })),
      searchCloudocNodes: vi.fn(async () => ({ items: DOCS, stale: false, providerErrors: [] })),
      setSessionCitations: vi.fn(async () => ({ count: 1 })),
    }

    render(
      <div data-composer-card="">
        <div data-composer-overlay="">
          <CloudocNativeOverlay api={api} sessionId="sess-2" debounceMs={5} />
        </div>
        <div data-composer-input="" data-testid="native-dsh-input" contentEditable={true} suppressContentEditableWarning />
      </div>,
    )

    const editor = screen.getByTestId('native-dsh-input')
    editor.textContent = '#'
    setCaretAtEnd(editor)
    fireEvent.input(editor)

    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_1')).toBeTruthy())

    // Simulate Lexical resetting selection to offset 0 before click handler runs
    const sel = window.getSelection()!
    const collapsedAtStart = document.createRange()
    collapsedAtStart.setStart(editor.firstChild!, 0)
    collapsedAtStart.collapse(true)
    sel.removeAllRanges()
    sel.addRange(collapsedAtStart)

    fireEvent.click(screen.getByTestId('cloudoc-option-qqdocs-doc_1'))
    await waitFor(() => expect(screen.queryByTestId('cloudoc-mention-popover')).toBeNull())

    expect(editor.textContent?.trim()).toBe('#云文档[产品周报 52](qqdocs:doc_1)')
    expect(editor.textContent?.endsWith('#')).toBe(false)
  })

  it('prefers native DSH ReferenceChip insertion when onInsertNativeReference succeeds', async () => {
    const api = {
      listCloudocNodes: vi.fn(async () => ({ items: DOCS, stale: false, providerErrors: [] })),
      searchCloudocNodes: vi.fn(async () => ({ items: DOCS, stale: false, providerErrors: [] })),
      setSessionCitations: vi.fn(async () => ({ count: 1 })),
    }
    const onInsertNativeReference = vi.fn(() => true)

    render(
      <div data-composer-card="">
        <div data-composer-overlay="">
          <CloudocNativeOverlay
            api={api}
            sessionId="sess-native"
            debounceMs={5}
            onInsertNativeReference={onInsertNativeReference}
          />
        </div>
        <div data-composer-input="" data-testid="native-dsh-input" contentEditable={true} suppressContentEditableWarning />
      </div>,
    )

    const editor = screen.getByTestId('native-dsh-input')
    editor.textContent = '帮我看看 #'
    setCaretAtEnd(editor)
    fireEvent.input(editor)

    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_1')).toBeTruthy())
    fireEvent.click(screen.getByTestId('cloudoc-option-qqdocs-doc_1'))

    await waitFor(() => expect(screen.queryByTestId('cloudoc-mention-popover')).toBeNull())
    expect(onInsertNativeReference).toHaveBeenCalledWith(DOCS[0], '')
    // Native path handled Lexical update; raw DOM fallback was NOT invoked
    expect(editor.textContent).toBe('帮我看看 #')
  })

  it('auto-revalidates aged cache in the background and supports manual refresh button', async () => {
    const NEW_DOC: CloudocNode = {
      provider: 'qqdocs',
      id: 'doc_new',
      parentId: null,
      kind: 'doc',
      title: '11月向上级汇报',
      url: 'https://docs.qq.com/doc/new',
    }
    const listCloudocNodes = vi.fn(async (req: { forceRefresh?: boolean }) => {
      if (req.forceRefresh) {
        return { items: [DOCS[0], NEW_DOC], stale: false, cachedAt: Date.now(), providerErrors: [] }
      }
      // Return a 30-second-old cached result containing only the old doc
      return { items: [DOCS[0]], stale: false, cachedAt: Date.now() - 30_000, providerErrors: [] }
    })

    const api = {
      listCloudocNodes,
      searchCloudocNodes: vi.fn(async () => ({ items: [], stale: false, providerErrors: [] })),
      setSessionCitations: vi.fn(async () => ({ count: 0 })),
    }

    render(
      <div data-composer-card="">
        <div data-composer-overlay="">
          <CloudocNativeOverlay api={api} sessionId="sess-swr" debounceMs={5} />
        </div>
        <div data-composer-input="" data-testid="native-dsh-input" contentEditable={true} suppressContentEditableWarning />
      </div>,
    )

    const editor = screen.getByTestId('native-dsh-input')
    editor.textContent = '#'
    setCaretAtEnd(editor)
    fireEvent.input(editor)

    // Newly uploaded doc arrives via silent background revalidation (forceRefresh: true)
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_new')).toBeTruthy())
    expect(listCloudocNodes).toHaveBeenCalledWith(expect.objectContaining({ forceRefresh: false }))
    expect(listCloudocNodes).toHaveBeenCalledWith(expect.objectContaining({ forceRefresh: true }))

    // Manual refresh button triggers an explicit forceRefresh: true call
    const callsBefore = listCloudocNodes.mock.calls.length
    fireEvent.click(screen.getByTestId('popover-refresh-btn'))
    await waitFor(() => expect(listCloudocNodes.mock.calls.length).toBeGreaterThan(callsBefore))
    expect(listCloudocNodes).toHaveBeenLastCalledWith(expect.objectContaining({ forceRefresh: true }))
  })
})

describe('insertNativeCloudocReference & detect-coordinate mapping', () => {
  it('maps clipboard offsets accurately across 0, 1, and multiple chips including leading command chip', () => {
    expect(clipboardOffsetToDetectOffset(7, [])).toBe(7)

    const chip1 = '#云文档[文档A](wps:1)'
    const draft1 = `${chip1} #方案`
    const span1 = findHashTokenSpanInDraft(draft1, '方案', [{ offset: 0, length: chip1.length }])
    // detectText = "\uFFFC #方案" => "#" at 2, end at 5
    expect(span1).toEqual({ start: 2, end: 5 })

    // With leading /goal command chip + 2 cloudoc chips
    const cmd = '/goal'
    const chip2 = '#云文档[文档B](qqdocs:2)'
    const draft2 = `${cmd} ${chip1} ${chip2} #`
    const chips = [
      { offset: 0, length: cmd.length },
      { offset: cmd.length + 1, length: chip1.length },
      { offset: cmd.length + 1 + chip1.length + 1, length: chip2.length },
    ]
    // detectText = "\uFFFC \uFFFC \uFFFC #" => "#" at 6, end at 7
    expect(findHashTokenSpanInDraft(draft2, '', chips)).toEqual({ start: 6, end: 7 })

    // Middle-of-sentence caret picks the `#` right before the caret, not a later `#`
    const draftMid = '前面 #方案 后面 #其他'
    expect(findHashTokenSpanInDraft(draftMid, '方案', [], 6)).toEqual({ start: 3, end: 6 })
  })

  it('inserts a native ReferenceChip via DSH SessionInput.insertReference and restores focus', () => {
    const chip1 = '#云文档[已有](wps:0)'
    const insertReference = vi.fn(() => true)
    const focus = vi.fn()
    const actx = { id: 'scope-1' }

    const services: Record<string, unknown> = {
      inputTriggers: { registerSource: vi.fn() },
      sessions: { scope: vi.fn((sid: string) => (sid === 'sess-1' ? actx : undefined)) },
      conversation: {
        input: {
          for: vi.fn(() => ({
            state: {
              getSnapshot: () => ({
                draft: `${chip1} #周报`,
                draftRev: 7,
                phase: 'plain',
                occurrences: [{ offset: 0, length: chip1.length }],
              }),
            },
            caretSpan: () => ({ start: 5, end: 5 }),
            insertReference,
            focus,
          })),
        },
      },
    }
    const fakeCtx = { get: (name: string) => services[name] } as unknown as Context

    const ok = insertNativeCloudocReference(fakeCtx, 'sess-1', DOCS[0], '周报')
    expect(ok).toBe(true)
    expect(insertReference).toHaveBeenCalledWith(
      {
        source: CLOUDOC_REFERENCE_SOURCE,
        ref: '#云文档[产品周报 52](qqdocs:doc_1)',
        label: '产品周报 52',
        appearance: 'file',
        clipboardText: '#云文档[产品周报 52](qqdocs:doc_1)',
      },
      { start: 2, end: 5, draftRev: 7 },
    )
    expect(focus).toHaveBeenCalledTimes(1)
  })
})
