// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CloudocListResult, CloudocNode } from '../src/shared/protocol.js'
import { CloudocComposerBar, detectHashTrigger } from '../src/shell/CloudocComposerBar.js'

afterEach(() => {
  cleanup()
})

const ROOT_NODES: CloudocNode[] = [
  { provider: 'qqdocs', id: 'fld_q4', parentId: null, kind: 'folder', title: '2026 Q4 项目' },
  { provider: 'qqdocs', id: 'doc_weekly', parentId: null, kind: 'doc', title: '产品周报 52', pathLabel: '我的文档' },
  { provider: 'wps', id: 'sheet_budget', parentId: null, kind: 'sheet', title: '2027 预算表', pathLabel: 'WPS' },
]

const SUB_NODES: CloudocNode[] = [
  { provider: 'qqdocs', id: 'doc_plan', parentId: 'fld_q4', kind: 'doc', title: 'Q4 技术方案', pathLabel: '我的文档 / 2026 Q4 项目' },
]

function makeMockApi(overrides?: {
  listCloudocNodes?: (req: unknown) => Promise<CloudocListResult>
  searchCloudocNodes?: (req: unknown) => Promise<CloudocListResult>
}) {
  return {
    listCloudocNodes: vi.fn(
      overrides?.listCloudocNodes ??
        (async (req: { parentId?: string | null }) => ({
          items: req.parentId === 'fld_q4' ? SUB_NODES : ROOT_NODES,
          stale: false,
          providerErrors: [],
        })),
    ),
    searchCloudocNodes: vi.fn(
      overrides?.searchCloudocNodes ??
        (async (req: { query: string }) => ({
          items: ROOT_NODES.filter((n) => n.title.includes(req.query)),
          stale: false,
          providerErrors: [],
        })),
    ),
    setSessionCitations: vi.fn(async (_sid: string, citations: unknown[]) => ({ count: citations.length })),
  }
}

describe('CloudocComposerBar & Three-Column # Cloud Doc Popover', () => {
  it('detectHashTrigger matches start-of-string or after whitespace, never mid-word, URL fragment, or @ mention', () => {
    expect(detectHashTrigger('#')).toEqual({ query: '', startIndex: 0 })
    expect(detectHashTrigger('请总结 #周报')).toEqual({ query: '周报', startIndex: 4 })
    expect(detectHashTrigger('https://example.com#section')).toBeNull()
    expect(detectHashTrigger('foo#bar')).toBeNull()
    expect(detectHashTrigger('@file')).toBeNull()
  })

  it('opens popover on #, drills into folders with breadcrumbs, highlights search, and inserts deduplicated chips', async () => {
    const api = makeMockApi()
    const onSubmit = vi.fn()
    render(<CloudocComposerBar api={api} sessionId="s-1" debounceMs={5} onSubmit={onSubmit} />)

    const input = screen.getByTestId('cloudoc-composer-input')
    expect(input.getAttribute('role')).toBe('combobox')
    expect(input.getAttribute('aria-expanded')).toBe('false')

    // URL fragment and @ mention do not open cloudoc popover
    fireEvent.change(input, { target: { value: 'https://example.com#anchor' } })
    expect(screen.queryByTestId('cloudoc-mention-popover')).toBeNull()
    fireEvent.change(input, { target: { value: '@localfile' } })
    expect(screen.queryByTestId('cloudoc-mention-popover')).toBeNull()

    // Trigger # opens popover and loads root nodes (no "all" tab; defaults to qqdocs)
    fireEvent.change(input, { target: { value: '#' } })
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-fld_q4')).toBeTruthy())
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByTestId('platform-tab-all')).toBeNull()
    expect(screen.getByTestId('platform-tab-qqdocs')).toBeTruthy()
    expect(screen.getByTestId('platform-tab-wps')).toBeTruthy()
    expect(screen.getByTestId('platform-tab-feishu')).toBeTruthy()
    expect(screen.getByTestId('popover-view-bar')).toBeTruthy()

    // Drill into folder
    fireEvent.click(screen.getByTestId('cloudoc-option-qqdocs-fld_q4'))
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_plan')).toBeTruthy())
    expect(screen.getByTestId('popover-breadcrumbs').textContent).toContain('2026 Q4 项目')

    // Navigate back to root via breadcrumb
    fireEvent.click(screen.getByTestId('breadcrumb-0'))
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_weekly')).toBeTruthy())

    // Filter by type (sheet)
    fireEvent.click(screen.getByTestId('kind-filter-sheet'))
    expect(screen.queryByTestId('cloudoc-option-qqdocs-doc_weekly')).toBeNull()
    expect(screen.getByTestId('cloudoc-option-wps-sheet_budget')).toBeTruthy()

    // Reset type filter and search with keyword highlight
    fireEvent.click(screen.getByTestId('kind-filter-all'))
    fireEvent.change(input, { target: { value: '#周报' } })
    await waitFor(() => {
      expect(api.searchCloudocNodes).toHaveBeenCalled()
      expect(screen.queryByTestId('cloudoc-option-qqdocs-fld_q4')).toBeNull()
      expect(screen.getByTestId('search-highlight')).toBeTruthy()
    })

    // IME isComposing guard prevents Enter from selecting prematurely
    fireEvent.compositionStart(input, { data: '' })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(screen.queryByTestId('citation-chip-qqdocs-doc_weekly')).toBeNull()
    fireEvent.compositionEnd(input, { data: '周报' })

    // Real Enter selects document and inserts chip
    fireEvent.keyDown(input, { key: 'Enter', isComposing: false })
    await waitFor(() => expect(screen.getByTestId('citation-chip-qqdocs-doc_weekly')).toBeTruthy())

    // Selecting the same document again deduplicates cleanly
    fireEvent.change(input, { target: { value: '#周报' } })
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-doc_weekly')).toBeTruthy())
    fireEvent.click(screen.getByTestId('cloudoc-option-qqdocs-doc_weekly'))
    expect(screen.getAllByTestId('citation-chip-qqdocs-doc_weekly')).toHaveLength(1)

    // Backspace on empty input removes the last chip
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(screen.queryByTestId('citation-chip-qqdocs-doc_weekly')).toBeNull()
  })

  it('discards out-of-order search responses via requestSeq and renders stale banner with retry', async () => {
    let resolveSlow!: (v: CloudocListResult) => void
    const slowPromise = new Promise<CloudocListResult>((r) => {
      resolveSlow = r
    })
    let call = 0
    const api = makeMockApi({
      searchCloudocNodes: async () => {
        call += 1
        if (call === 1) return slowPromise
        return {
          items: [{ provider: 'qqdocs', id: 'fast', parentId: null, kind: 'doc', title: 'Fast Result' }],
          stale: true,
          cachedAt: Date.now(),
          providerErrors: [{ provider: 'qqdocs', code: 'rate_limited', message: '429' }],
        }
      },
    })

    render(<CloudocComposerBar api={api} debounceMs={5} />)
    const input = screen.getByTestId('cloudoc-composer-input')

    fireEvent.change(input, { target: { value: '#slow' } })
    await new Promise((r) => setTimeout(r, 20))
    fireEvent.change(input, { target: { value: '#fast' } })

    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-fast')).toBeTruthy())
    expect(screen.getByTestId('stale-banner')).toBeTruthy()

    // Now resolve earlier slow request — must NOT overwrite the newer fast result
    resolveSlow({
      items: [{ provider: 'qqdocs', id: 'stale_old', parentId: null, kind: 'doc', title: 'Old Slow' }],
      stale: false,
      providerErrors: [],
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('cloudoc-option-qqdocs-stale_old')).toBeNull()
    expect(screen.getByTestId('cloudoc-option-qqdocs-fast')).toBeTruthy()
  })

  it('updates aria-activedescendant on ArrowDown, enforces 8-chip limit, and wires onOpenSettings in unauth state', async () => {
    const nineDocs: CloudocNode[] = Array.from({ length: 9 }, (_, i) => ({
      provider: 'qqdocs',
      id: `d_${i + 1}`,
      parentId: null,
      kind: 'doc',
      title: `Document ${i + 1}`,
    }))
    const api = makeMockApi({
      listCloudocNodes: async () => ({ items: nineDocs, stale: false, providerErrors: [] }),
    })

    render(<CloudocComposerBar api={api} debounceMs={5} />)
    const input = screen.getByTestId('cloudoc-composer-input')

    // Open popover and verify ArrowDown updates aria-activedescendant & aria-selected
    fireEvent.change(input, { target: { value: '#' } })
    await waitFor(() => expect(screen.getByTestId('cloudoc-option-qqdocs-d_1')).toBeTruthy())
    const initialDesc = input.getAttribute('aria-activedescendant')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const secondDesc = input.getAttribute('aria-activedescendant')
    expect(secondDesc).toBeTruthy()
    expect(secondDesc).not.toBe(initialDesc)
    expect(screen.getByTestId('cloudoc-option-qqdocs-d_2').getAttribute('aria-selected')).toBe('true')

    // Attach 8 distinct chips, then attempt 9th -> shows limit notice
    for (let i = 1; i <= 9; i++) {
      fireEvent.change(input, { target: { value: '#' } })
      await waitFor(() => expect(screen.getByTestId(`cloudoc-option-qqdocs-d_${i}`)).toBeTruthy())
      fireEvent.click(screen.getByTestId(`cloudoc-option-qqdocs-d_${i}`))
    }
    expect(screen.getByTestId('citation-limit-notice')).toBeTruthy()
    expect(screen.queryByTestId('citation-chip-qqdocs-d_9')).toBeNull()

    cleanup()

    // Unauthenticated popover displays go-settings button and fires onOpenSettings
    const onOpenSettings = vi.fn()
    const unauthApi = makeMockApi({
      listCloudocNodes: async () => ({
        items: [],
        stale: false,
        providerErrors: [{ provider: 'qqdocs', code: 'unauthenticated', message: '请先授权' }],
      }),
    })
    render(<CloudocComposerBar api={unauthApi} debounceMs={5} onOpenSettings={onOpenSettings} />)
    fireEvent.change(screen.getByTestId('cloudoc-composer-input'), { target: { value: '#' } })
    await waitFor(() => expect(screen.getByTestId('popover-go-settings')).toBeTruthy())
    fireEvent.click(screen.getByTestId('popover-go-settings'))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })
})
