import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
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
import {
  CloudocMentionPopover,
  getOptionElementId,
  isDrillableContainer,
  type BreadcrumbItem,
} from './CloudocMentionPopover.js'
import { defaultTranslator, type Translator } from './i18n.js'
import type { CloudocApi } from './remote.js'

export interface CloudocComposerSubmitPayload {
  text: string
  citations: CloudocCitation[]
}

export interface CloudocComposerBarProps {
  api: Pick<CloudocApi, 'listCloudocNodes' | 'searchCloudocNodes' | 'setSessionCitations'>
  sessionId?: string
  visible?: boolean
  debounceMs?: number
  onSubmit?: (payload: CloudocComposerSubmitPayload) => void
  onOpenSettings?: () => void
  t?: Translator
}

/**
 * Detect an active `#query` trigger at the end of `text` ONLY when `#` is at
 * start-of-string or immediately preceded by whitespace (never mid-word or URL fragments like `https://a.com#top`).
 */
export function detectHashTrigger(text: string): { query: string; startIndex: number } | null {
  const match = /(?:^|\s)#([\p{L}\p{N}_:-]*)$/iu.exec(text)
  if (!match) return null
  const hashIndex = text.lastIndexOf('#')
  return { query: match[1], startIndex: hashIndex }
}

/** @deprecated Kept as alias for backwards compatibility; triggers on `#`. */
export const detectAtTrigger = detectHashTrigger

const KIND_ICONS: Record<CloudocNodeKind, string> = {
  folder: '📁',
  doc: '📄',
  sheet: '📊',
  slide: '📽️',
  wiki: '📚',
  other: '📎',
}

export function CloudocComposerBar(props: CloudocComposerBarProps): ReactElement | null {
  const t = props.t ?? defaultTranslator
  const debounceMs = props.debounceMs ?? 300
  const listboxId = useId()

  const [inputText, setInputText] = useState('')
  const [citations, setCitations] = useState<CloudocCitation[]>([])
  const [limitNotice, setLimitNotice] = useState(false)

  const [open, setOpen] = useState(false)
  const [activePlatform, setActivePlatform] = useState<CloudocProviderFilter>('qqdocs')
  const [activeView, setActiveView] = useState<CloudocView>('my_docs')
  const [activeKind, setActiveKind] = useState<CloudocNodeKind | 'all'>('all')
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ id: null, title: t('rootFolder') }])
  const [activeIndex, setActiveIndex] = useState(0)

  const [rawItems, setRawItems] = useState<CloudocNode[]>([])
  const [loading, setLoading] = useState(false)
  const [stale, setStale] = useState(false)
  const [cachedAt, setCachedAt] = useState<number | undefined>(undefined)
  const [providerErrors, setProviderErrors] = useState<CloudocProviderError[]>([])
  const [refreshTick, setRefreshTick] = useState(0)

  const isComposingRef = useRef(false)
  const requestSeqRef = useRef(0)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const trigger = useMemo(() => detectHashTrigger(inputText), [inputText])
  const query = trigger ? trigger.query : ''
  const currentCrumb = breadcrumbs[breadcrumbs.length - 1] ?? { id: null, title: t('rootFolder') }

  const visibleItems = useMemo(() => {
    if (activeKind === 'all') return rawItems
    return rawItems.filter((item) => item.kind === activeKind)
  }, [rawItems, activeKind])

  useEffect(() => {
    if (activeIndex >= visibleItems.length) {
      setActiveIndex(0)
    }
  }, [visibleItems.length, activeIndex])

  const syncCitations = useCallback(
    (next: CloudocCitation[]) => {
      setCitations(next)
      if (props.sessionId) {
        void props.api.setSessionCitations(props.sessionId, next).catch(() => {})
      }
    },
    [props.api, props.sessionId],
  )

  useEffect(() => {
    if (!open) return

    const seq = ++requestSeqRef.current
    const trimmedQuery = query.trim()
    const delay = trimmedQuery.length > 0 ? debounceMs : 0

    const timer = setTimeout(() => {
      setLoading(true)
      const forceRefresh = refreshTick > 0
      const pending =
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

      void pending
        .then((res) => {
          if (seq !== requestSeqRef.current) return
          setRawItems(res.items)
          setStale(res.stale)
          setCachedAt(res.cachedAt)
          setProviderErrors(res.providerErrors)
          setLoading(false)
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
        })
    }, delay)

    return () => clearTimeout(timer)
  }, [open, query, activePlatform, activeView, currentCrumb.id, currentCrumb.driveId, debounceMs, refreshTick, props.api])

  const handleSelectNode = useCallback(
    (node: CloudocNode) => {
      if (isDrillableContainer(node)) {
        setBreadcrumbs((prev) => [...prev, { id: node.id, title: node.title, driveId: node.driveId }])
        setActiveIndex(0)
        setRefreshTick(0)
        return
      }

      const key = citationKey(node)
      const exists = citations.some((c) => citationKey(c) === key)
      if (!exists) {
        if (citations.length >= MAX_CITATIONS_PER_MESSAGE) {
          setLimitNotice(true)
          setOpen(false)
          return
        }
        setLimitNotice(false)
        syncCitations([
          ...citations,
          {
            provider: node.provider,
            id: node.id,
            kind: node.kind,
            title: node.title,
            url: node.url,
            pathLabel: node.pathLabel,
          },
        ])
      }

      if (trigger) {
        setInputText((prev) => prev.slice(0, trigger.startIndex))
      }
      setOpen(false)
      inputRef.current?.focus()
    },
    [citations, syncCitations, trigger],
  )

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const nativeIsComposing = (e.nativeEvent as { isComposing?: boolean })?.isComposing
    const composing =
      nativeIsComposing === true ||
      e.keyCode === 229 ||
      (isComposingRef.current && nativeIsComposing !== false)
    if (composing) return

    if (e.key === 'Backspace' && inputText === '' && citations.length > 0) {
      e.preventDefault()
      setLimitNotice(false)
      syncCitations(citations.slice(0, -1))
      return
    }

    if (!open) return

    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (visibleItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % visibleItems.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (visibleItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + visibleItems.length) % visibleItems.length)
      }
    } else if (e.key === 'ArrowLeft' && query.trim() === '' && breadcrumbs.length > 1) {
      e.preventDefault()
      setBreadcrumbs((prev) => prev.slice(0, -1))
      setActiveIndex(0)
    } else if (e.key === 'Enter' && visibleItems.length > 0) {
      e.preventDefault()
      const chosen = visibleItems[activeIndex]
      if (chosen) handleSelectNode(chosen)
    }
  }

  const handleSend = () => {
    const trimmed = inputText.trim()
    if (!trimmed && citations.length === 0) return
    props.onSubmit?.({ text: trimmed, citations: [...citations] })
    setInputText('')
    setOpen(false)
    setLimitNotice(false)
    syncCitations([])
  }

  if (props.visible === false) return null

  const activeDescendant =
    open && visibleItems.length > 0 ? getOptionElementId(listboxId, activeIndex) : undefined

  return (
    <div data-testid="cloudoc-composer-bar" style={{ position: 'relative', width: '100%' }}>
      <CloudocMentionPopover
        open={open}
        listboxId={listboxId}
        items={visibleItems}
        loading={loading}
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
          setActivePlatform(p)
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
        onOpenSettings={props.onOpenSettings}
        t={t}
      />

      <div
        style={{
          background: 'var(--dsh-surface, #ffffff)',
          border: '1px solid var(--dsh-border, #c9d2e0)',
          borderRadius: 12,
          padding: '8px 10px',
        }}
      >
        {citations.length > 0 && (
          <div
            data-testid="cloudoc-citation-chips"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}
          >
            {citations.map((chip) => {
              const key = citationKey(chip)
              return (
                <span
                  key={key}
                  data-testid={`citation-chip-${chip.provider}-${chip.id}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '2px 8px',
                    borderRadius: 999,
                    fontSize: 12,
                    border: '1px solid var(--dsh-border, #c9d2e0)',
                    background: 'var(--dsh-surface-2, #f7f9fc)',
                    maxWidth: 260,
                  }}
                >
                  <span
                    title={chip.title}
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {KIND_ICONS[chip.kind]} {chip.title}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${chip.title}`}
                    data-testid={`remove-chip-${chip.provider}-${chip.id}`}
                    onClick={() => {
                      setLimitNotice(false)
                      syncCitations(citations.filter((c) => citationKey(c) !== key))
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--dsh-muted, #5d6a7e)',
                      cursor: 'pointer',
                      padding: '0 2px',
                      fontSize: 13,
                      lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </span>
              )
            })}
          </div>
        )}

        {limitNotice && (
          <div data-testid="citation-limit-notice" style={{ fontSize: 11.5, color: '#b4690e', marginBottom: 5 }}>
            {t('limitReached')}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            data-testid="cloudoc-trigger-btn"
            onClick={() => {
              setOpen((prev) => !prev)
              inputRef.current?.focus()
            }}
            style={{
              border: '1px solid var(--dsh-border, #c9d2e0)',
              background: open ? '#3b5bdb' : 'var(--dsh-surface-2, #f7f9fc)',
              color: open ? '#ffffff' : 'var(--dsh-text, #161e2e)',
              borderRadius: 8,
              padding: '5px 10px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {t('triggerButton')}
          </button>

          <textarea
            ref={inputRef}
            rows={1}
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-activedescendant={activeDescendant}
            aria-autocomplete="list"
            data-testid="cloudoc-composer-input"
            value={inputText}
            placeholder={t('placeholder')}
            onCompositionStart={() => {
              isComposingRef.current = true
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false
              const nextVal = e.currentTarget.value
              setInputText(nextVal)
              const trig = detectHashTrigger(nextVal)
              setOpen(Boolean(trig))
            }}
            onBlur={() => {
              isComposingRef.current = false
            }}
            onChange={(e) => {
              const nextVal = e.target.value
              setInputText(nextVal)
              if (isComposingRef.current) return
              const trig = detectHashTrigger(nextVal)
              setOpen(Boolean(trig))
              setActiveIndex(0)
              setRefreshTick(0)
            }}
            onKeyDown={handleKeyDown}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              resize: 'none',
              background: 'transparent',
              color: 'inherit',
              fontFamily: 'inherit',
              fontSize: 13.5,
              lineHeight: 1.45,
            }}
          />

          {props.onSubmit && (
            <button
              type="button"
              data-testid="cloudoc-send-btn"
              onClick={handleSend}
              style={{
                border: 'none',
                background: '#3b5bdb',
                color: '#fff',
                borderRadius: 8,
                padding: '5px 12px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {t('send')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
