import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react'
import {
  citationKey,
  MAX_CITATIONS_PER_MESSAGE,
  type CloudocCitation,
  type CloudocNode,
  type CloudocNodeKind,
  type CloudocProviderError,
  type CloudocProviderFilter,
  type CloudocView,
} from '../shared/protocol.js'
import { detectHashTrigger } from './CloudocComposerBar.js'
import { CloudocMentionPopover, isDrillableContainer, type BreadcrumbItem } from './CloudocMentionPopover.js'
import { defaultTranslator, type Translator } from './i18n.js'
import type { CloudocApi } from './remote.js'

export interface CloudocNativeOverlayProps {
  api: Pick<CloudocApi, 'listCloudocNodes' | 'searchCloudocNodes' | 'setSessionCitations'>
  sessionId?: string
  enabled?: boolean
  debounceMs?: number
  onOpenSettings?: () => void
  onInsertNativeReference?: (node: CloudocNode, query: string) => boolean
  t?: Translator
}

function readTextBeforeCaret(editor: HTMLElement): string {
  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0)
    if (editor.contains(range.endContainer)) {
      try {
        const preRange = document.createRange()
        preRange.selectNodeContents(editor)
        preRange.setEnd(range.endContainer, range.endOffset)
        return preRange.toString()
      } catch {
        // fallback below
      }
    }
  }
  return editor.textContent ?? ''
}

function selectTrailingCharsBeforeCaret(editor: HTMLElement, charCount: number): Range | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const caret = sel.getRangeAt(0)
  if (!editor.contains(caret.endContainer)) return null

  // Fast path: caret is directly inside a text node with enough characters before it
  if (caret.endContainer.nodeType === Node.TEXT_NODE && caret.endOffset >= charCount) {
    const r = document.createRange()
    r.setStart(caret.endContainer, caret.endOffset - charCount)
    r.setEnd(caret.endContainer, caret.endOffset)
    return r
  }

  // General path: walk text nodes backwards from caret
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    nodes.push(current as Text)
    current = walker.nextNode()
  }
  if (nodes.length === 0) return null

  let remaining = charCount
  let endNode: Text | null = null
  let endOffset = 0
  let startNode: Text | null = null
  let startOffset = 0

  for (let i = nodes.length - 1; i >= 0; i -= 1) {
    const node = nodes[i]
    const len = node.data.length
    if (!endNode) {
      if (node === caret.endContainer) {
        endNode = node
        endOffset = caret.endOffset
      } else if (caret.endContainer.contains(node) || i === nodes.length - 1) {
        endNode = node
        endOffset = len
      } else {
        continue
      }
    }
    const avail = node === endNode ? endOffset : len
    if (avail >= remaining) {
      startNode = node
      startOffset = avail - remaining
      break
    }
    remaining -= avail
  }

  if (!startNode || !endNode) return null
  const range = document.createRange()
  range.setStart(startNode, startOffset)
  range.setEnd(endNode, endOffset)
  return range
}

function findLastHashTokenRange(editor: HTMLElement, tokenLength: number, query?: string): Range | null {
  const expected = `#${query ?? ''}`
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    nodes.push(current as Text)
    current = walker.nextNode()
  }
  if (nodes.length === 0) return null

  const fullText = nodes.map((n) => n.data).join('')
  let matchStart = -1
  let matchEnd = -1

  if (expected.length > 0) {
    const idx = fullText.lastIndexOf(expected)
    if (idx >= 0) {
      matchStart = idx
      matchEnd = idx + expected.length
    }
  }
  if (matchStart < 0) {
    const hashIdx = fullText.lastIndexOf('#')
    if (hashIdx >= 0) {
      matchStart = hashIdx
      matchEnd = Math.min(fullText.length, hashIdx + Math.max(1, tokenLength))
    }
  }
  if (matchStart < 0 || matchEnd <= matchStart) return null

  let pos = 0
  let startNode: Text | null = null
  let startOffset = 0
  let endNode: Text | null = null
  let endOffset = 0

  for (const node of nodes) {
    const len = node.data.length
    const nextPos = pos + len
    if (!startNode && matchStart >= pos && matchStart <= nextPos) {
      startNode = node
      startOffset = matchStart - pos
    }
    if (!endNode && matchEnd >= pos && matchEnd <= nextPos) {
      endNode = node
      endOffset = matchEnd - pos
      break
    }
    pos = nextPos
  }

  if (!startNode || !endNode) return null
  const range = document.createRange()
  range.setStart(startNode, startOffset)
  range.setEnd(endNode, endOffset)
  return range
}

export function replaceHashTokenInEditor(
  editor: HTMLElement,
  tokenLength: number,
  replacement: string,
  query?: string,
): boolean {
  const sel = window.getSelection()
  if (!sel) return false

  let targetRange = selectTrailingCharsBeforeCaret(editor, tokenLength)
  if (!targetRange || !targetRange.toString().startsWith('#')) {
    targetRange = findLastHashTokenRange(editor, tokenLength, query)
  }

  editor.focus()

  // Re-verify range after focus() in case Lexical reset selection to offset 0
  if (!targetRange || !targetRange.startContainer.isConnected || !targetRange.toString().startsWith('#')) {
    targetRange = findLastHashTokenRange(editor, tokenLength, query)
  }

  if (targetRange) {
    sel.removeAllRanges()
    sel.addRange(targetRange)
  }

  let applied = false
  try {
    if (typeof document.execCommand === 'function') {
      applied = document.execCommand('insertText', false, replacement)
    }
  } catch {
    applied = false
  }

  if (!applied && targetRange) {
    targetRange.deleteContents()
    const textNode = document.createTextNode(replacement)
    targetRange.insertNode(textNode)
    const after = document.createRange()
    after.setStartAfter(textNode)
    after.collapse(true)
    sel.removeAllRanges()
    sel.addRange(after)
    editor.dispatchEvent(new Event('input', { bubbles: true }))
    applied = true
  }

  return applied
}

export function formatInlineCloudocRef(node: CloudocNode): string {
  return `#云文档[${node.title}](${node.provider}:${node.id}) `
}

/**
 * Zero-footprint overlay mounted inside DSH's `conversation.input.overlay` slot.
 * Listens directly on DeepSeek's native `[data-composer-input]` contentEditable editor
 * and opens the three-column `# 云文档` panel whenever the user types `#`.
 */
const LAST_PLATFORM_STORAGE_KEY = 'dsh-cloudoc:last-platform'

function loadInitialPlatform(): CloudocProviderFilter {
  try {
    const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(LAST_PLATFORM_STORAGE_KEY) : null
    if (saved === 'qqdocs' || saved === 'wps' || saved === 'feishu' || saved === 'dingtalk') return saved
  } catch {
    // Ignore storage access errors
  }
  return 'qqdocs'
}

export function CloudocNativeOverlay(props: CloudocNativeOverlayProps): ReactElement | null {
  const t = props.t ?? defaultTranslator
  const debounceMs = props.debounceMs ?? 300
  const listboxId = useId()

  const anchorRef = useRef<HTMLSpanElement | null>(null)
  const popoverWrapRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<HTMLElement | null>(null)
  const isComposingRef = useRef(false)
  const requestSeqRef = useRef(0)
  const citationsRef = useRef<CloudocCitation[]>([])

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [tokenLength, setTokenLength] = useState(1)
  const [activePlatform, setActivePlatform] = useState<CloudocProviderFilter>(() => loadInitialPlatform())
  const [activeView, setActiveView] = useState<CloudocView>('my_docs')
  const [activeKind, setActiveKind] = useState<CloudocNodeKind | 'all'>('all')
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ id: null, title: t('rootFolder') }])
  const [activeIndex, setActiveIndex] = useState(0)

  const [rawItems, setRawItems] = useState<CloudocNode[]>([])
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [stale, setStale] = useState(false)
  const [cachedAt, setCachedAt] = useState<number | undefined>(undefined)
  const [providerErrors, setProviderErrors] = useState<CloudocProviderError[]>([])
  const [refreshTick, setRefreshTick] = useState(0)

  const currentCrumb = breadcrumbs[breadcrumbs.length - 1] ?? { id: null, title: t('rootFolder') }

  const visibleItems = useMemo(() => {
    if (activeKind === 'all') return rawItems
    return rawItems.filter((item) => item.kind === activeKind)
  }, [rawItems, activeKind])

  const openRef = useRef(open)
  const visibleItemsRef = useRef(visibleItems)
  const rawItemsRef = useRef(rawItems)
  const activeIndexRef = useRef(activeIndex)
  const queryRef = useRef(query)
  const breadcrumbsRef = useRef(breadcrumbs)
  const tokenLengthRef = useRef(tokenLength)

  openRef.current = open
  visibleItemsRef.current = visibleItems
  rawItemsRef.current = rawItems
  activeIndexRef.current = activeIndex
  queryRef.current = query
  breadcrumbsRef.current = breadcrumbs
  tokenLengthRef.current = tokenLength

  useEffect(() => {
    if (activeIndex >= visibleItems.length) {
      setActiveIndex(0)
    }
  }, [visibleItems.length, activeIndex])

  const handleSelectNode = useCallback(
    (node: CloudocNode) => {
      if (isDrillableContainer(node)) {
        setBreadcrumbs((prev) => [...prev, { id: node.id, title: node.title, driveId: node.driveId }])
        setActiveIndex(0)
        setRefreshTick(0)
        return
      }

      const insertedNatively = props.onInsertNativeReference?.(node, queryRef.current) === true
      if (!insertedNatively) {
        const editor = editorRef.current
        if (editor) {
          replaceHashTokenInEditor(editor, tokenLengthRef.current, formatInlineCloudocRef(node), queryRef.current)
        }
      }

      const key = citationKey(node)
      const prev = citationsRef.current
      if (!prev.some((c) => citationKey(c) === key)) {
        const next = [
          ...prev,
          {
            provider: node.provider,
            id: node.id,
            kind: node.kind,
            title: node.title,
            url: node.url,
            pathLabel: node.pathLabel,
          },
        ].slice(-MAX_CITATIONS_PER_MESSAGE)
        citationsRef.current = next
        if (props.sessionId) {
          void props.api.setSessionCitations(props.sessionId, next).catch(() => {})
        }
      }

      setOpen(false)
      setQuery('')
    },
    [props.api, props.sessionId, props.onInsertNativeReference],
  )

  const handleSelectNodeRef = useRef(handleSelectNode)
  handleSelectNodeRef.current = handleSelectNode

  // Attach listeners to DeepSeek's native `[data-composer-input]` inside the same `[data-composer-card]`
  useEffect(() => {
    if (props.enabled === false) {
      setOpen(false)
      return
    }
    const anchor = anchorRef.current
    if (!anchor) return
    const card = anchor.closest('[data-composer-card]') ?? anchor.parentElement?.parentElement ?? document.body

    const evaluateEditor = (editor: HTMLElement) => {
      if (isComposingRef.current) return
      const text = readTextBeforeCaret(editor)
      const trig = detectHashTrigger(text)
      if (trig) {
        setOpen(true)
        setQuery(trig.query)
        setTokenLength(trig.query.length + 1)
        setActiveIndex(0)
        setRefreshTick(0)
      } else if (openRef.current) {
        setOpen(false)
        setQuery('')
      }
    }

    let boundEditor: HTMLElement | null = null

    const onInput = () => {
      if (boundEditor) evaluateEditor(boundEditor)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter' || e.key === 'Escape') return
      if (boundEditor) evaluateEditor(boundEditor)
    }
    const onCompStart = () => {
      isComposingRef.current = true
    }
    const onCompEnd = () => {
      isComposingRef.current = false
      if (boundEditor) evaluateEditor(boundEditor)
    }
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (!openRef.current) return
      const composing = e.isComposing === true || e.keyCode === 229 || (isComposingRef.current && e.isComposing !== false)
      if (composing) return

      const items = visibleItemsRef.current
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        setOpen(false)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (items.length > 0) setActiveIndex((prev) => (prev + 1) % items.length)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (items.length > 0) setActiveIndex((prev) => (prev - 1 + items.length) % items.length)
      } else if (e.key === 'ArrowLeft' && queryRef.current.trim() === '' && breadcrumbsRef.current.length > 1) {
        e.preventDefault()
        e.stopImmediatePropagation()
        setBreadcrumbs((prev) => prev.slice(0, -1))
        setActiveIndex(0)
      } else if (e.key === 'Enter' && items.length > 0) {
        e.preventDefault()
        e.stopImmediatePropagation()
        const chosen = items[activeIndexRef.current]
        if (chosen) handleSelectNodeRef.current(chosen)
      }
    }

    const bind = (el: HTMLElement) => {
      if (boundEditor === el) return
      unbind()
      boundEditor = el
      editorRef.current = el
      el.addEventListener('input', onInput)
      el.addEventListener('keyup', onKeyUp)
      el.addEventListener('compositionstart', onCompStart)
      el.addEventListener('compositionend', onCompEnd)
      el.addEventListener('keydown', onKeyDownCapture, true)
    }

    const unbind = () => {
      if (!boundEditor) return
      boundEditor.removeEventListener('input', onInput)
      boundEditor.removeEventListener('keyup', onKeyUp)
      boundEditor.removeEventListener('compositionstart', onCompStart)
      boundEditor.removeEventListener('compositionend', onCompEnd)
      boundEditor.removeEventListener('keydown', onKeyDownCapture, true)
      boundEditor = null
      editorRef.current = null
    }

    const locate = () => {
      const found = card.querySelector<HTMLElement>('[data-composer-input]')
      if (found) bind(found)
    }
    locate()

    const observer = new MutationObserver(() => {
      if (!boundEditor || !boundEditor.isConnected) locate()
    })
    observer.observe(card, { childList: true, subtree: true })

    const onOutsidePointerDown = (e: PointerEvent) => {
      if (!openRef.current) return
      const target = e.target as Node | null
      if (!target) return
      if (popoverWrapRef.current?.contains(target)) return
      if (boundEditor?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onOutsidePointerDown)

    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', onOutsidePointerDown)
      unbind()
    }
  }, [props.enabled])

  // Fetch cloud docs when popover is open (with silent background SWR revalidation for stale caches)
  useEffect(() => {
    if (!open) {
      setRefreshing(false)
      return
    }

    const seq = ++requestSeqRef.current
    const trimmedQuery = query.trim()
    const delay = trimmedQuery.length > 0 ? debounceMs : 0
    const manualForceRefresh = refreshTick > 0
    const swrThresholdMs = activePlatform === 'feishu' ? 60_000 : 5_000

    const fetchPage = (forceRefresh: boolean) =>
      trimmedQuery.length > 0
        ? props.api.searchCloudocNodes({
            provider: activePlatform,
            query: trimmedQuery,
            view: activeView,
            forceRefresh,
          })
        : props.api.listCloudocNodes({
            provider: activePlatform,
            parentId: currentCrumb.id,
            driveId: currentCrumb.driveId,
            view: activeView,
            forceRefresh,
          })

    const timer = setTimeout(() => {
      if (manualForceRefresh && rawItemsRef.current.length > 0) {
        setRefreshing(true)
      } else {
        setLoading(true)
        setRefreshing(false)
      }

      void fetchPage(manualForceRefresh)
        .then((res) => {
          if (seq !== requestSeqRef.current) return
          setRawItems(res.items)
          setStale(res.stale)
          setCachedAt(res.cachedAt)
          setProviderErrors(res.providerErrors)
          setLoading(false)
          setRefreshing(false)

          // Silent background refresh when host returned a cached directory older than swrThresholdMs
          const isAgedCache =
            !manualForceRefresh &&
            trimmedQuery.length === 0 &&
            res.providerErrors.length === 0 &&
            typeof res.cachedAt === 'number' &&
            Date.now() - res.cachedAt >= swrThresholdMs

          if (isAgedCache) {
            setRefreshing(true)
            void fetchPage(true)
              .then((fresh) => {
                if (seq !== requestSeqRef.current) return
                setRawItems(fresh.items)
                setStale(fresh.stale)
                setCachedAt(fresh.cachedAt)
                setProviderErrors(fresh.providerErrors)
                setRefreshing(false)
              })
              .catch(() => {
                if (seq !== requestSeqRef.current) return
                setRefreshing(false)
              })
          }
        })
        .catch((err) => {
          if (seq !== requestSeqRef.current) return
          setRawItems([])
          setStale(false)
          setProviderErrors([
            {
              provider: activePlatform === 'all' ? 'qqdocs' : activePlatform,
              code: 'upstream_error',
              message: err instanceof Error ? err.message : String(err),
            },
          ])
          setLoading(false)
          setRefreshing(false)
        })
    }, delay)

    return () => clearTimeout(timer)
  }, [open, query, activePlatform, activeView, currentCrumb.id, currentCrumb.driveId, debounceMs, refreshTick, props.api])

  if (props.enabled === false) return null

  return (
    <div ref={popoverWrapRef} data-testid="cloudoc-native-overlay" style={{ position: 'relative', width: '100%' }}>
      <span ref={anchorRef} hidden />
      <CloudocMentionPopover
        open={open}
        listboxId={listboxId}
        items={visibleItems}
        loading={loading}
        refreshing={refreshing}
        stale={stale}
        cachedAt={cachedAt}
        providerErrors={providerErrors}
        query={query}
        activePlatform={activePlatform}
        activeView={activeView}
        activeKind={activeKind}
        breadcrumbs={breadcrumbs}
        activeIndex={activeIndex}
        onChangePlatform={(p) => {
          const next = p === 'all' ? 'qqdocs' : p
          setActivePlatform(next)
          try {
            window.localStorage?.setItem(LAST_PLATFORM_STORAGE_KEY, next)
          } catch {
            // Ignore storage access errors
          }
          setBreadcrumbs([{ id: null, title: t('rootFolder') }])
          setActiveIndex(0)
          setRefreshTick(0)
        }}
        onChangeView={(v) => {
          setActiveView(v)
          setBreadcrumbs([{ id: null, title: t('rootFolder') }])
          setActiveIndex(0)
          setRefreshTick(0)
        }}
        onChangeKind={(k) => {
          setActiveKind(k)
          setActiveIndex(0)
        }}
        onNavigateBreadcrumb={(idx) => {
          setBreadcrumbs((prev) => prev.slice(0, idx + 1))
          setActiveIndex(0)
          setRefreshTick(0)
        }}
        onHoverIndex={setActiveIndex}
        onSelectNode={handleSelectNode}
        onRetry={() => setRefreshTick((n) => n + 1)}
        onClose={() => setOpen(false)}
        onOpenSettings={
          props.onOpenSettings
            ? () => {
                setOpen(false)
                props.onOpenSettings?.()
              }
            : undefined
        }
        t={t}
      />
    </div>
  )
}
