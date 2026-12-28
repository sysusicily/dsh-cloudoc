import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type {
  CloudocNode,
  CloudocNodeKind,
  CloudocProviderError,
  CloudocProviderFilter,
  CloudocProviderId,
  CloudocView,
} from '../shared/protocol.js'
import { defaultTranslator, type Translator } from './i18n.js'

export interface BreadcrumbItem {
  id: string | null
  title: string
  driveId?: string
}

export interface CloudocMentionPopoverProps {
  open: boolean
  listboxId: string
  items: CloudocNode[]
  loading: boolean
  refreshing?: boolean
  stale: boolean
  cachedAt?: number
  providerErrors: CloudocProviderError[]
  query: string
  activePlatform: CloudocProviderFilter
  activeView: CloudocView
  activeKind: CloudocNodeKind | 'all'
  breadcrumbs: BreadcrumbItem[]
  activeIndex: number
  onChangePlatform: (platform: CloudocProviderFilter) => void
  onChangeView: (view: CloudocView) => void
  onChangeKind: (kind: CloudocNodeKind | 'all') => void
  onNavigateBreadcrumb: (index: number) => void
  onHoverIndex: (index: number) => void
  onSelectNode: (node: CloudocNode) => void
  onRetry: () => void
  onClose: () => void
  onOpenSettings?: () => void
  t?: Translator
}

const PROVIDER_META: Record<CloudocProviderId, { fg: string; label: string }> = {
  qqdocs: { fg: '#1677ff', label: '腾讯文档' },
  wps: { fg: '#e0522b', label: 'WPS' },
  feishu: { fg: '#00a396', label: '飞书' },
  dingtalk: { fg: '#0089ff', label: '钉钉' },
}

export function isDrillableContainer(node: Pick<CloudocNode, 'kind' | 'driveId'>): boolean {
  return node.kind === 'folder' || (node.kind === 'wiki' && typeof node.driveId === 'string' && node.driveId.startsWith('wiki:'))
}

export function getOptionElementId(listboxId: string, index: number): string {
  return `${listboxId}-opt-${index}`
}

function PlatformIcon({ id }: { id: CloudocProviderId }): ReactElement {
  if (id === 'qqdocs') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="1.5" y="1.5" width="13" height="13" rx="3.2" fill="#1677ff" />
        <path d="M4.7 5.3h6.6v1.55H8.85v4.55H7.15V6.85H4.7V5.3Z" fill="#ffffff" />
      </svg>
    )
  }
  if (id === 'wps') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M2.2 4.2L4.9 11.8L8 6.8L11.1 11.8L13.8 4.2"
          stroke="#e0522b"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (id === 'dingtalk') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <circle cx="8" cy="8" r="6.5" fill="#0089ff" />
        <path
          d="M5.1 5.2L11.4 7.1L9.2 8.9L10.3 9.4L6.8 12.1L7.7 9.4L5.8 8.8L5.1 5.2Z"
          fill="#ffffff"
        />
      </svg>
    )
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M2.4 5.2L8.6 2.6L13.4 6.2L9.4 8.6L2.4 5.2Z" fill="#00b3a4" />
      <path d="M2.4 5.2L9.4 8.6L6.4 13.3L3.1 10.6L2.4 5.2Z" fill="#1677ff" fillOpacity="0.88" />
    </svg>
  )
}

function NodeKindIcon({ kind }: { kind: CloudocNodeKind }): ReactElement {
  if (kind === 'folder') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path
          d="M2.5 5.4C2.5 4.35 3.35 3.5 4.4 3.5H7.65C8.18 3.5 8.68 3.72 9.04 4.12L10.15 5.3H15.6C16.65 5.3 17.5 6.15 17.5 7.2V14.6C17.5 15.65 16.65 16.5 15.6 16.5H4.4C3.35 16.5 2.5 15.65 2.5 14.6V5.4Z"
          fill="#f6c453"
        />
        <path
          d="M2.5 7.4C2.5 6.85 2.95 6.4 3.5 6.4H16.5C17.05 6.4 17.5 6.85 17.5 7.4V14.6C17.5 15.65 16.65 16.5 15.6 16.5H4.4C3.35 16.5 2.5 15.65 2.5 14.6V7.4Z"
          fill="#f8cf68"
        />
      </svg>
    )
  }
  if (kind === 'sheet') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="2.5" width="14" height="15" rx="2.6" fill="#10b981" />
        <path d="M6.2 7.2H13.8M6.2 10.2H13.8M6.2 13.2H13.8M9.5 7.2V13.2" stroke="#ffffff" strokeWidth="1.25" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'slide') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="2.5" width="14" height="15" rx="2.6" fill="#f97316" />
        <rect x="6.2" y="6.8" width="7.6" height="5.4" rx="1" stroke="#ffffff" strokeWidth="1.35" />
        <path d="M8.4 14.2H11.6" stroke="#ffffff" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'wiki') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="2.5" width="14" height="15" rx="2.6" fill="#8b5cf6" />
        <path
          d="M6.4 7.2L7.9 13L10 8.8L12.1 13L13.6 7.2"
          stroke="#ffffff"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (kind === 'doc') {
    return (
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
        <rect x="3" y="2.5" width="14" height="15" rx="2.6" fill="#3b82f6" />
        <path d="M6.5 7.3H13.5M6.5 10.2H13.5M6.5 13.1H10.8" stroke="#ffffff" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3" y="2.5" width="14" height="15" rx="2.6" fill="#64748b" />
      <path d="M6.8 7.5H13.2M6.8 10.5H13.2M6.8 13.5H10.6" stroke="#ffffff" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

function BreadcrumbFolderIcon(): ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0, color: '#64748b' }}>
      <path
        d="M2 4.4C2 3.63 2.63 3 3.4 3H6.1L7.3 4.3H12.6C13.37 4.3 14 4.93 14 5.7V11.6C14 12.37 13.37 13 12.6 13H3.4C2.63 13 2 12.37 2 11.6V4.4Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ExternalLinkIcon(): ReactElement {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M9.5 2.5H13.5V6.5M13.2 2.8L7.5 8.5M12 9.2V12.2C12 12.92 11.42 13.5 10.7 13.5H3.8C3.08 13.5 2.5 12.92 2.5 12.2V5.3C2.5 4.58 3.08 4 3.8 4H6.8"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function CloseIcon(): ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.2 4.2L11.8 11.8M11.8 4.2L4.2 11.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function RefreshIcon({ spinning }: { spinning?: boolean }): ReactElement {
  return (
    <svg
      width="13.5"
      height="13.5"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      style={{
        flexShrink: 0,
        transform: spinning ? 'rotate(180deg)' : 'none',
        transition: 'transform 0.35s ease',
      }}
    >
      <path
        d="M13.2 8A5.2 5.2 0 1 1 11.65 4.3L13.4 6M13.4 2.8V6H10.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ViewIcon({ view, active }: { view: CloudocView; active: boolean }): ReactElement {
  const color = active ? '#2563eb' : 'currentColor'
  if (view === 'my_docs') {
    return (
      <svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0, color }}>
        <path
          d="M2.2 4.5C2.2 3.73 2.83 3.1 3.6 3.1H6.2L7.35 4.4H12.4C13.17 4.4 13.8 5.03 13.8 5.8V11.5C13.8 12.27 13.17 12.9 12.4 12.9H3.6C2.83 12.9 2.2 12.27 2.2 11.5V4.5Z"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (view === 'recent') {
    return (
      <svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0, color }}>
        <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.35" />
        <path d="M8 4.9V8.1L10.3 9.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (view === 'starred') {
    return (
      <svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0, color }}>
        <path
          d="M8 2.4L9.75 5.95L13.65 6.52L10.82 9.27L11.49 13.16L8 11.32L4.51 13.16L5.18 9.27L2.35 6.52L6.25 5.95L8 2.4Z"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  return (
    <svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{ flexShrink: 0, color }}>
      <circle cx="6.2" cy="5.7" r="2.2" stroke="currentColor" strokeWidth="1.3" />
      <path d="M2.4 12.6C2.7 10.6 4.2 9.5 6.2 9.5C8.2 9.5 9.7 10.6 10 12.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="11.2" cy="6.2" r="1.6" stroke="currentColor" strokeWidth="1.25" />
      <path d="M10.7 9.6C12.1 9.8 13.3 10.7 13.6 12.3" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  )
}

function KbdCap({ children }: { children: string }): ReactElement {
  return (
    <kbd
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 20,
        height: 19,
        padding: '0 5px',
        borderRadius: 5,
        background: 'var(--dsh-surface, #ffffff)',
        border: '1px solid var(--dsh-border, #e2e8f0)',
        boxShadow: '0 1px 0 rgba(15, 23, 42, 0.05)',
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
        fontSize: 10.5,
        fontWeight: 500,
        color: '#475569',
        lineHeight: 1,
      }}
    >
      {children}
    </kbd>
  )
}

function renderHighlightedTitle(title: string, query: string): ReactElement {
  const q = query.trim()
  if (!q) return <>{title}</>
  const idx = title.toLowerCase().indexOf(q.toLowerCase())
  if (idx === -1) return <>{title}</>
  return (
    <>
      {title.slice(0, idx)}
      <mark
        data-testid="search-highlight"
        style={{
          background: 'rgba(250, 204, 21, 0.36)',
          color: 'inherit',
          padding: '0 2px',
          borderRadius: 3,
        }}
      >
        {title.slice(idx, idx + q.length)}
      </mark>
      {title.slice(idx + q.length)}
    </>
  )
}

function formatCompactDate(ts?: number): string {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    const now = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    if (y === now.getFullYear()) {
      return `${m}/${day}`
    }
    return `${y}/${m}/${day}`
  } catch {
    return ''
  }
}

export function CloudocMentionPopover(props: CloudocMentionPopoverProps): ReactElement | null {
  const t = props.t ?? defaultTranslator
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 680 : false,
  )
  const [placement, setPlacement] = useState<{ direction: 'above' | 'below'; height: number }>({
    direction: 'above',
    height: 380,
  })
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => setIsNarrow(window.innerWidth < 680)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Lock popover to a stable viewport-safe height on open/resize so switching tabs or item counts NEVER causes jumping
  useLayoutEffect(() => {
    if (!props.open || typeof window === 'undefined') return
    const updateGeometry = () => {
      const el = popoverRef.current
      if (!el) return
      const anchor = el.closest('[data-composer-card]') ?? el.parentElement
      if (!anchor) return
      const rect = anchor.getBoundingClientRect()
      const viewportH = window.innerHeight || 760
      // Skip clamping in synthetic zero-rect test environments (happy-dom/jsdom)
      if (rect.top === 0 && rect.bottom === 0 && rect.height === 0) return

      const spaceAbove = Math.floor(rect.top - 16)
      const spaceBelow = Math.floor(viewportH - rect.bottom - 16)

      const nextDirection: 'above' | 'below' = spaceAbove >= 260 || spaceAbove >= spaceBelow ? 'above' : 'below'
      const available = nextDirection === 'above' ? spaceAbove : spaceBelow
      const nextHeight = Math.max(220, Math.min(390, available))
      setPlacement((prev) =>
        prev.direction === nextDirection && prev.height === nextHeight
          ? prev
          : { direction: nextDirection, height: nextHeight },
      )
    }

    const onScroll = (e: Event) => {
      if (e.target instanceof Node && popoverRef.current?.contains(e.target)) return
      updateGeometry()
    }

    updateGeometry()
    window.addEventListener('resize', updateGeometry)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('resize', updateGeometry)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [props.open])

  // Keep keyboard-selected row smoothly visible inside scroll container
  useEffect(() => {
    if (!props.open || !listRef.current) return
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[id="${getOptionElementId(props.listboxId, props.activeIndex)}"]`,
    )
    activeEl?.scrollIntoView?.({ block: 'nearest' })
  }, [props.open, props.activeIndex, props.listboxId])

  if (!props.open) return null

  const isSearching = props.query.trim().length > 0
  const unauthOnly =
    !props.loading &&
    props.items.length === 0 &&
    props.providerErrors.length > 0 &&
    props.providerErrors.every(
      (e) => e.code === 'unconfigured' || e.code === 'unauthenticated' || e.code === 'missing_cli',
    )

  const liveMessage = props.loading
    ? 'Loading cloud documents'
    : props.stale
      ? t('staleWarning')
      : `${props.items.length} items`

  // Strictly 4 platforms — NO "All" tab
  const platformTabs: Array<{ id: CloudocProviderId; label: string }> = [
    { id: 'qqdocs', label: t('qqdocs') },
    { id: 'wps', label: t('wps') },
    { id: 'feishu', label: t('feishu') },
    { id: 'dingtalk', label: t('dingtalk') },
  ]

  const views: Array<{ id: CloudocView; label: string }> = [
    { id: 'my_docs', label: '我的文档' },
    { id: 'recent', label: '最近' },
    { id: 'starred', label: '星标' },
    { id: 'shared', label: '共享' },
  ]

  const kindFilters: Array<{ id: CloudocNodeKind | 'all'; label: string }> = [
    { id: 'all', label: '全部' },
    { id: 'folder', label: t('kindFolder') },
    { id: 'doc', label: t('kindDoc') },
    { id: 'sheet', label: t('kindSheet') },
    { id: 'slide', label: t('kindSlide') },
    { id: 'wiki', label: t('kindWiki') },
  ]

  const activePlatformKey: CloudocProviderId =
    props.activePlatform === 'all' ? 'qqdocs' : props.activePlatform
  const activeMeta = PROVIDER_META[activePlatformKey]
  const activeViewLabel = views.find((v) => v.id === props.activeView)?.label ?? '我的文档'

  return (
    <div
      ref={popoverRef}
      data-testid="cloudoc-mention-popover"
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLElement && e.target.closest('a'))) {
          e.preventDefault()
        }
      }}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        ...(placement.direction === 'above'
          ? { bottom: 'calc(100% + 10px)' }
          : { top: 'calc(100% + 10px)' }),
        height: placement.height,
        maxHeight: placement.height,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--dsh-surface, #ffffff)',
        color: 'var(--dsh-text, #0f172a)',
        border: '1px solid var(--dsh-border, #e5e7eb)',
        borderRadius: 14,
        boxShadow: '0 12px 32px -4px rgba(15, 23, 42, 0.1), 0 2px 6px rgba(15, 23, 42, 0.04)',
        overflow: 'hidden',
        zIndex: 50,
      }}
    >
      <div aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}>
        {liveMessage}
      </div>

      {/* Row 1: Pinned Header — Left-aligned Platform Switcher + Prominent View Pills, Close on far right */}
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 14px',
          borderBottom: '1px solid var(--dsh-border, #f1f5f9)',
          background: 'var(--dsh-surface, #ffffff)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: isNarrow ? 8 : 12,
            flexWrap: 'wrap',
            minWidth: 0,
            flex: '1 1 auto',
          }}
        >
          <div
            role="tablist"
            aria-label="Cloud document platforms"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 2,
              padding: 3,
              borderRadius: 9,
              background: 'var(--dsh-surface-3, #f3f5f8)',
              flexShrink: 0,
            }}
          >
            {platformTabs.map((tab) => {
              const active = activePlatformKey === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`platform-tab-${tab.id}`}
                  onClick={() => props.onChangePlatform(tab.id)}
                  style={{
                    border: 'none',
                    background: active ? 'var(--dsh-surface, #ffffff)' : 'transparent',
                    color: active ? 'var(--dsh-text, #0f172a)' : 'var(--dsh-muted, #64748b)',
                    boxShadow: active ? '0 1px 3px rgba(15, 23, 42, 0.08)' : 'none',
                    fontSize: 12.5,
                    fontWeight: active ? 600 : 500,
                    padding: '4px 10px',
                    borderRadius: 7,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: 'nowrap',
                    transition: 'background 0.15s ease, color 0.15s ease',
                  }}
                >
                  <PlatformIcon id={tab.id} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

          {!isNarrow && (
            <span
              aria-hidden="true"
              style={{
                width: 1,
                height: 18,
                background: 'var(--dsh-border, #e2e8f0)',
                flexShrink: 0,
              }}
            />
          )}

          <div
            data-testid="popover-view-bar"
            role="tablist"
            aria-label="Document views"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              flexWrap: 'wrap',
            }}
          >
            {views.map((v) => {
              const active = props.activeView === v.id
              return (
                <button
                  key={v.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`view-btn-${v.id}`}
                  onClick={() => props.onChangeView(v.id)}
                  style={{
                    border: active ? '1px solid #dbeafe' : '1px solid transparent',
                    background: active ? '#eff6ff' : 'transparent',
                    color: active ? '#1d4ed8' : 'var(--dsh-muted, #475569)',
                    fontWeight: active ? 600 : 500,
                    fontSize: 12.5,
                    padding: '4px 10px',
                    borderRadius: 7,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    whiteSpace: 'nowrap',
                    transition: 'background 0.12s ease, color 0.12s ease, border-color 0.12s ease',
                  }}
                >
                  <ViewIcon view={v.id} active={active} />
                  <span>{v.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
            alignSelf: isNarrow ? 'flex-start' : 'center',
          }}
        >
          <button
            type="button"
            data-testid="popover-refresh-btn"
            aria-label="刷新列表"
            title="刷新云端列表"
            disabled={props.loading || props.refreshing}
            onClick={props.onRetry}
            style={{
              border: 'none',
              background: 'transparent',
              color: props.refreshing ? '#2563eb' : 'var(--dsh-muted, #64748b)',
              borderRadius: 6,
              width: 26,
              height: 26,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: props.loading || props.refreshing ? 'default' : 'pointer',
              opacity: props.loading ? 0.5 : 1,
            }}
          >
            <RefreshIcon spinning={props.loading || props.refreshing} />
          </button>
          <button
            type="button"
            data-testid="popover-close-btn"
            aria-label={t('collapse')}
            onClick={props.onClose}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--dsh-muted, #94a3b8)',
              borderRadius: 6,
              width: 26,
              height: 26,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <CloseIcon />
          </button>
        </div>
      </div>

      {/* Row 2: Clean Breadcrumb & Type Filter Strip */}
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '7px 14px',
          borderBottom: '1px solid var(--dsh-border, #f1f5f9)',
          background: 'var(--dsh-surface, #ffffff)',
          flexWrap: 'wrap',
        }}
      >
        <div
          data-testid="popover-breadcrumbs"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: 'var(--dsh-muted, #64748b)',
            minWidth: 0,
            flexWrap: 'wrap',
          }}
        >
          <BreadcrumbFolderIcon />
          {isSearching ? (
            <span style={{ fontWeight: 600, color: 'var(--dsh-text, #0f172a)' }}>
              搜索 “{props.query}”
            </span>
          ) : (
            <>
              <span>{activeViewLabel}</span>
              <span style={{ opacity: 0.45 }}>/</span>
              {props.breadcrumbs.map((crumb, idx) => {
                const isLast = idx === props.breadcrumbs.length - 1
                return (
                  <Fragment key={`${crumb.id ?? 'root'}-${idx}`}>
                    {idx > 0 && <span style={{ opacity: 0.45 }}>/</span>}
                    {isLast ? (
                      <span style={{ fontWeight: 500, color: 'var(--dsh-text, #334155)' }}>{crumb.title}</span>
                    ) : (
                      <button
                        type="button"
                        data-testid={`breadcrumb-${idx}`}
                        onClick={() => props.onNavigateBreadcrumb(idx)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#2563eb',
                          cursor: 'pointer',
                          padding: 0,
                          fontSize: 12,
                          fontWeight: 500,
                        }}
                      >
                        {crumb.title}
                      </button>
                    )}
                  </Fragment>
                )
              })}
            </>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          {kindFilters.map((kf) => {
            const active = props.activeKind === kf.id
            return (
              <button
                key={kf.id}
                type="button"
                data-testid={`kind-filter-${kf.id}`}
                onClick={() => props.onChangeKind(kf.id)}
                style={{
                  border: 'none',
                  background: active ? '#eff4ff' : 'transparent',
                  color: active ? '#2563eb' : 'var(--dsh-muted, #64748b)',
                  borderRadius: 6,
                  padding: '3px 8px',
                  fontSize: 11.5,
                  fontWeight: active ? 600 : 400,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {kf.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Stale Rate-Limit Banner */}
      {props.stale && (
        <div
          data-testid="stale-banner"
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 14px',
            background: '#fffbeb',
            color: '#92400e',
            fontSize: 11.5,
            borderBottom: '1px solid #fde68a',
          }}
        >
          <span>
            {t('staleWarning')}
            {props.cachedAt ? ` (${formatCompactDate(props.cachedAt)})` : ''}
          </span>
          <button
            type="button"
            data-testid="stale-retry-btn"
            onClick={props.onRetry}
            style={{
              border: '1px solid #fcd34d',
              background: '#ffffff',
              color: '#92400e',
              borderRadius: 5,
              padding: '2px 8px',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('retry')}
          </button>
        </div>
      )}

      {/* Compact error strip when items still exist */}
      {!props.stale && props.items.length > 0 && props.providerErrors.length > 0 && (
        <div
          data-testid="provider-error-strip"
          style={{
            flexShrink: 0,
            padding: '6px 14px',
            fontSize: 11.5,
            background: '#fef2f2',
            color: '#b91c1c',
            borderBottom: '1px solid #fecaca',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
          title={props.providerErrors.map((e) => `${PROVIDER_META[e.provider].label}: ${e.message}`).join(' · ')}
        >
          {props.providerErrors.map((e) => `${PROVIDER_META[e.provider].label}: ${e.message}`).join(' · ')}
        </div>
      )}

      {/* Main Scrollable Document List — strictly flex-bounded (minHeight: 0) so header never clips */}
      <div
        ref={listRef}
        id={props.listboxId}
        role="listbox"
        aria-label="My cloud documents"
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          overflowY: 'auto',
          background: 'var(--dsh-surface, #ffffff)',
        }}
      >
        {props.loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 14px', gap: 8 }}>
            {[0, 1, 2, 3, 4].map((n) => (
              <div
                key={n}
                style={{
                  height: 30,
                  borderRadius: 7,
                  background: '#f3f5f8',
                  opacity: 0.9 - n * 0.12,
                }}
              />
            ))}
          </div>
        ) : unauthOnly ? (
          <div
            data-testid="unauth-empty-state"
            style={{
              minHeight: '100%',
              boxSizing: 'border-box',
              textAlign: 'center',
              padding: '28px 20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 600 }}>
              <PlatformIcon id={activePlatformKey} />
              <span>尚未连接 {activeMeta.label}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--dsh-muted, #64748b)', maxWidth: 420, lineHeight: 1.55 }}>
              {props.providerErrors[0]?.message || t('unauthHint')}
            </div>
            {props.onOpenSettings && (
              <button
                type="button"
                data-testid="popover-go-settings"
                onMouseDown={(e) => e.preventDefault()}
                onClick={props.onOpenSettings}
                style={{
                  border: 'none',
                  background: '#2563eb',
                  color: '#ffffff',
                  borderRadius: 8,
                  padding: '6px 14px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('goSettings')}
              </button>
            )}
          </div>
        ) : props.items.length === 0 ? (
          <div
            data-testid="empty-list-state"
            style={{
              minHeight: '100%',
              boxSizing: 'border-box',
              textAlign: 'center',
              padding: '28px 20px',
              color: 'var(--dsh-muted, #64748b)',
              fontSize: 12.5,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            {props.providerErrors.length > 0 ? (
              <>
                <div style={{ color: '#b91c1c', maxWidth: 460, lineHeight: 1.5 }}>
                  {props.providerErrors[0]?.message}
                </div>
                <button
                  type="button"
                  onClick={props.onRetry}
                  style={{
                    border: '1px solid var(--dsh-border, #cbd5e1)',
                    background: 'var(--dsh-surface, #ffffff)',
                    borderRadius: 7,
                    padding: '4px 12px',
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  {t('retry')}
                </button>
              </>
            ) : (
              <div>{t('emptyList')}</div>
            )}
          </div>
        ) : (
          props.items.map((item, idx) => {
            const selected = idx === props.activeIndex
            const isLast = idx === props.items.length - 1
            const dateStr = formatCompactDate(item.updatedAt)
            return (
              <div
                key={`${item.provider}:${item.id}`}
                id={getOptionElementId(props.listboxId, idx)}
                role="option"
                aria-selected={selected}
                data-testid={`cloudoc-option-${item.provider}-${item.id}`}
                onMouseDown={(e) => {
                  if (!(e.target instanceof HTMLElement && e.target.closest('a'))) {
                    e.preventDefault()
                  }
                }}
                onMouseEnter={() => props.onHoverIndex(idx)}
                onClick={() => props.onSelectNode(item)}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 11,
                  height: 40,
                  padding: '0 16px',
                  cursor: 'pointer',
                  background: selected ? '#f2f7ff' : 'transparent',
                  borderBottom: isLast ? 'none' : '1px solid var(--dsh-border, #f3f5f8)',
                  transition: 'background 0.1s ease',
                  boxSizing: 'border-box',
                }}
              >
                {/* Crisp left accent bar on selected row */}
                {selected && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      bottom: 0,
                      width: 3,
                      background: '#3b82f6',
                    }}
                  />
                )}

                <NodeKindIcon kind={item.kind} />

                <div
                  style={{
                    minWidth: 0,
                    flex: 1,
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 8,
                    overflow: 'hidden',
                  }}
                >
                  <span
                    title={item.title}
                    style={{
                      fontSize: 13.2,
                      fontWeight: selected ? 600 : 450,
                      color: 'var(--dsh-text, #1e293b)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {renderHighlightedTitle(item.title, props.query)}
                  </span>
                  {item.pathLabel && (
                    <span
                      style={{
                        fontSize: 11.2,
                        color: 'var(--dsh-muted, #94a3b8)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        flexShrink: 1,
                      }}
                    >
                      {item.pathLabel}
                    </span>
                  )}
                </div>

                {/* Right meta & refined active pill */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  {dateStr && (
                    <span
                      style={{
                        fontSize: 12,
                        color: selected ? '#64748b' : '#94a3b8',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {dateStr}
                    </span>
                  )}
                  {selected && item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={t('openOriginal')}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        color: '#64748b',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 3,
                        borderRadius: 5,
                        textDecoration: 'none',
                      }}
                    >
                      <ExternalLinkIcon />
                    </a>
                  )}
                  {selected && (
                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 500,
                        color: '#2563eb',
                        background: '#ffffff',
                        border: '1px solid #dbeafe',
                        borderRadius: 6,
                        padding: '2px 9px',
                        lineHeight: 1.35,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {isDrillableContainer(item) ? '进入 ›' : '引用 ↵'}
                    </span>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {/* Row 4: Tactile Keyboard Shortcut Footer */}
      <div
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '8px 14px',
          borderTop: '1px solid var(--dsh-border, #eef1f6)',
          background: 'var(--dsh-surface-2, #fafbfc)',
          fontSize: 11.5,
          color: 'var(--dsh-muted, #64748b)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <KbdCap>↑↓</KbdCap>
            <span>选择</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <KbdCap>Enter</KbdCap>
            <span>打开/引用</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <KbdCap>←</KbdCap>
            <span>返回</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <KbdCap>Esc</KbdCap>
            <span>关闭</span>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
          {props.refreshing && (
            <span data-testid="popover-refreshing-label" style={{ color: '#2563eb', fontSize: 11.5 }}>
              刷新中…
            </span>
          )}
          {!props.loading && props.items.length > 0 && <span>{props.items.length} 项</span>}
          {props.onOpenSettings && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={props.onOpenSettings}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#475569',
                fontSize: 11.5,
                fontWeight: 500,
                padding: 0,
                cursor: 'pointer',
              }}
            >
              管理连接
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
