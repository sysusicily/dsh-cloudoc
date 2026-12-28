// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CloudocNode } from '../src/shared/protocol.js'
import { CloudocNativeOverlay } from '../src/shell/CloudocNativeOverlay.js'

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
    expect(api.setSessionCitations).toHaveBeenCalledWith(
      'sess-1',
      expect.arrayContaining([expect.objectContaining({ provider: 'qqdocs', id: 'doc_1' })]),
    )
  })
})
