import { Fragment, useEffect, useState, type ReactElement } from 'react'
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

const KIND_ICONS: Record<CloudocNodeKind, string> = {
  folder: '📁',
  doc: '📄',
  sheet: '📊',
  slide: '📽️',
  wiki: '📚',
  other: '📎',
}

const PROVIDER_COLORS: Record<CloudocProviderId, { bg: string; fg: string; label: string }> = {
  qqdocs: { bg: 'rgba(22, 119, 255, 0.14)', fg: '#1677ff', label: '腾讯文档' },
  wps: { bg: 'rgba(224, 82, 43, 0.14)', fg: '#e0522b', label: 'WPS' },
  feishu: { bg: 'rgba(0, 156, 156, 0.14)', fg: '#009c9c', label: '飞书' },
}

export function getOptionElementId(listboxId: string, index: number): string {
  return `${listboxId}-opt-${index}`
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
          background: 'rgba(250, 204, 21, 0.42)',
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

function formatTime(ts?: number): string {
  if (!ts) return '-'
  try {
    return new Date(ts).toLocaleString()
  } catch {
    return '-'
  }
}

export function CloudocMentionPopover(props: CloudocMentionPopoverProps): ReactElement | null {
  const t = props.t ?? defaultTranslator
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 860 : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => setIsNarrow(window.innerWidth < 860)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  if (!props.open) return null

  const isSearching = props.query.trim().length > 0
  const unauthOnly =
    !props.loading &&
    props.items.length === 0 &&
    props.providerErrors.length > 0 &&
    props.providerErrors.every(
      (e) => e.code === 'unconfigured' || e.code === 'unauthenticated' || e.code === 'missing_cli',
    )

  const selectedItem = props.items[props.activeIndex] ?? null
  const liveMessage = props.loading
    ? 'Loading cloud documents'
    : props.stale
      ? t('staleWarning')
      : `${props.items.length} items`

  const platformTabs: Array<{ id: CloudocProviderFilter; label: string }> = [
    { id: 'all', label: t('allPlatforms') },
    { id: 'qqdocs', label: t('qqdocs') },
    { id: 'wps', label: t('wps') },
    { id: 'feishu', label: t('feishu') },
  ]

  const views: Array<{ id: CloudocView; icon: string; label: string }> = [
    { id: 'my_docs', icon: '📁', label: t('viewMyDocs') },
    { id: 'recent', icon: '🕒', label: t('viewRecent') },
    { id: 'starred', icon: '⭐', label: t('viewStarred') },
    { id: 'shared', icon: '👥', label: t('viewShared') },
  ]

  const kindFilters: Array<{ id: CloudocNodeKind | 'all'; label: string }> = [
    { id: 'all', label: t('kindAll') },
    { id: 'folder', label: t('kindFolder') },
    { id: 'doc', label: t('kindDoc') },
    { id: 'sheet', label: t('kindSheet') },
    { id: 'slide', label: t('kindSlide') },
    { id: 'wiki', label: t('kindWiki') },
  ]

  return (
    <div
      data-testid="cloudoc-mention-popover"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 'calc(100% + 8px)',
        background: 'var(--dsh-surface, #ffffff)',
        color: 'var(--dsh-text, #161e2e)',
        border: '1px solid var(--dsh-border, #c9d2e0)',
        borderRadius: 12,
        boxShadow: '0 8px 28px rgba(15, 23, 42, 0.14)',
        overflow: 'hidden',
        zIndex: 40,
      }}
    >
      <div aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}>
        {liveMessage}
      </div>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '8px 12px',
          borderBottom: '1px solid var(--dsh-border, #dfe5ee)',
          background: 'var(--dsh-surface-2, #f7f9fc)',
          flexWrap: 'wrap',
        }}
      >
        <div role="tablist" aria-label="Cloud document platforms" style={{ display: 'flex', gap: 4 }}>
          {platformTabs.map((tab) => {
            const active = props.activePlatform === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`platform-tab-${tab.id}`}
                onClick={() => props.onChangePlatform(tab.id)}
                style={{
                  border: active ? '1px solid var(--dsh-border, #dfe5ee)' : '1px solid transparent',
                  background: active ? 'var(--dsh-surface, #ffffff)' : 'transparent',
                  color: active ? 'var(--dsh-text, #161e2e)' : 'var(--dsh-muted, #5d6a7e)',
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11.5, color: 'var(--dsh-muted, #5d6a7e)' }}>
            {isSearching ? `"${props.query}"` : props.breadcrumbs[props.breadcrumbs.length - 1]?.title ?? t('rootFolder')}
          </span>
          <button
            type="button"
            data-testid="popover-close-btn"
            onClick={props.onClose}
            style={{
              border: '1px solid var(--dsh-border, #c9d2e0)',
              background: 'var(--dsh-surface, #ffffff)',
              color: 'var(--dsh-text, #161e2e)',
              borderRadius: 6,
              padding: '2px 7px',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {t('collapse')}
          </button>
        </div>
      </div>

      {/* Stale Rate-Limit Banner */}
      {props.stale && (
        <div
          data-testid="stale-banner"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 12px',
            background: 'rgba(180, 105, 14, 0.12)',
            color: '#9a5608',
            fontSize: 12,
            borderBottom: '1px solid rgba(180, 105, 14, 0.25)',
          }}
        >
          <span>
            ⚠️ {t('staleWarning')}
            {props.cachedAt ? ` (${formatTime(props.cachedAt)})` : ''}
          </span>
          <button
            type="button"
            data-testid="stale-retry-btn"
            onClick={props.onRetry}
            style={{
              border: '1px solid rgba(180, 105, 14, 0.4)',
              background: '#fff',
              color: '#7a4607',
              borderRadius: 6,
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

      {/* Partial provider failure strip */}
      {!props.stale && props.items.length > 0 && props.providerErrors.length > 0 && (
        <div
          data-testid="provider-error-strip"
          style={{
            padding: '5px 12px',
            fontSize: 11.5,
            background: 'rgba(201, 42, 42, 0.08)',
            color: '#b42318',
            borderBottom: '1px solid rgba(201, 42, 42, 0.18)',
          }}
        >
          {props.providerErrors.map((e) => `${PROVIDER_COLORS[e.provider].label}: ${e.message}`).join(' · ')}
        </div>
      )}

      {/* Three-column body */}
      <div
        data-testid="popover-split-body"
        style={{
          display: 'grid',
          gridTemplateColumns: isNarrow ? '1fr' : '124px 1fr 224px',
          minHeight: 248,
        }}
      >
        {/* Left Quick-View Rail */}
        {!isNarrow && (
          <div
            data-testid="popover-view-rail"
            style={{
              borderRight: '1px solid var(--dsh-border, #dfe5ee)',
              background: 'var(--dsh-surface-2, #f7f9fc)',
              padding: '8px 6px',
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
            }}
          >
            {views.map((v) => {
              const active = props.activeView === v.id
              return (
                <button
                  key={v.id}
                  type="button"
                  data-testid={`view-btn-${v.id}`}
                  onClick={() => props.onChangeView(v.id)}
                  style={{
                    border: 'none',
                    background: active ? 'rgba(59, 91, 219, 0.12)' : 'transparent',
                    color: active ? '#3b5bdb' : 'var(--dsh-muted, #5d6a7e)',
                    fontWeight: active ? 600 : 500,
                    fontSize: 12,
                    textAlign: 'left',
                    padding: '6px 8px',
                    borderRadius: 7,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>{v.icon}</span>
                  <span>{v.label}</span>
                </button>
              )
            })}
          </div>
        )}

        {/* Center List Column */}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Breadcrumbs */}
          <div
            data-testid="popover-breadcrumbs"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '6px 10px',
              fontSize: 11.8,
              color: 'var(--dsh-muted, #5d6a7e)',
              borderBottom: '1px solid var(--dsh-border, #dfe5ee)',
              flexWrap: 'wrap',
            }}
          >
            {isSearching ? (
              <span style={{ fontWeight: 600, color: 'var(--dsh-text, #161e2e)' }}>Search: {props.query}</span>
            ) : (
              props.breadcrumbs.map((crumb, idx) => {
                const isLast = idx === props.breadcrumbs.length - 1
                return (
                  <Fragment key={`${crumb.id ?? 'root'}-${idx}`}>
                    {idx > 0 && <span>/</span>}
                    {isLast ? (
                      <span style={{ fontWeight: 600, color: 'var(--dsh-text, #161e2e)' }}>{crumb.title}</span>
                    ) : (
                      <button
                        type="button"
                        data-testid={`breadcrumb-${idx}`}
                        onClick={() => props.onNavigateBreadcrumb(idx)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#3b5bdb',
                          cursor: 'pointer',
                          padding: '1px 4px',
                          fontSize: 11.8,
                        }}
                      >
                        {crumb.title}
                      </button>
                    )}
                  </Fragment>
                )
              })
            )}
          </div>

          {/* Type Filters */}
          <div
            data-testid="popover-type-filters"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '6px 10px',
              borderBottom: '1px solid var(--dsh-border, #dfe5ee)',
              flexWrap: 'wrap',
            }}
          >
            {kindFilters.map((kf) => {
              const active = props.activeKind === kf.id
              return (
                <button
                  key={kf.id}
                  type="button"
                  data-testid={`kind-filter-${kf.id}`}
                  onClick={() => props.onChangeKind(kf.id)}
                  style={{
                    border: active ? '1px solid rgba(59, 91, 219, 0.4)' : '1px solid var(--dsh-border, #dfe5ee)',
                    background: active ? 'rgba(59, 91, 219, 0.12)' : 'var(--dsh-surface-2, #f7f9fc)',
                    color: active ? '#3b5bdb' : 'var(--dsh-muted, #5d6a7e)',
                    fontSize: 11,
                    fontWeight: active ? 600 : 500,
                    padding: '2px 7px',
                    borderRadius: 999,
                    cursor: 'pointer',
                  }}
                >
                  {kf.label}
                </button>
              )
            })}
          </div>

          {/* Options Listbox */}
          <div
            id={props.listboxId}
            role="listbox"
            aria-label="Cloud document results"
            style={{ maxHeight: 224, overflowY: 'auto', padding: 6 }}
          >
            {props.loading ? (
              <div data-testid="popover-loading" style={{ padding: 6 }}>
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    style={{
                      height: 36,
                      borderRadius: 8,
                      marginBottom: 6,
                      background: 'var(--dsh-surface-3, #eef2f7)',
                    }}
                  />
                ))}
              </div>
            ) : unauthOnly ? (
              <div
                data-testid="popover-unauth"
                style={{ padding: '24px 14px', textAlign: 'center', fontSize: 12.5, color: 'var(--dsh-muted, #5d6a7e)' }}
              >
                <div>{props.providerErrors[0]?.message || t('unauthHint')}</div>
                {props.onOpenSettings && (
                  <button
                    type="button"
                    data-testid="popover-go-settings"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={props.onOpenSettings}
                    style={{
                      marginTop: 10,
                      border: 'none',
                      background: '#3b5bdb',
                      color: '#fff',
                      borderRadius: 7,
                      padding: '5px 12px',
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
                data-testid="popover-empty"
                style={{ padding: '24px 14px', textAlign: 'center', fontSize: 12.5, color: 'var(--dsh-muted, #5d6a7e)' }}
              >
                {t('emptyList')}
              </div>
            ) : (
              props.items.map((item, idx) => {
                const selected = idx === props.activeIndex
                const pColor = PROVIDER_COLORS[item.provider]
                return (
                  <div
                    key={`${item.provider}:${item.id}`}
                    id={getOptionElementId(props.listboxId, idx)}
                    role="option"
                    aria-selected={selected}
                    data-testid={`cloudoc-option-${item.provider}-${item.id}`}
                    onMouseEnter={() => props.onHoverIndex(idx)}
                    onClick={() => props.onSelectNode(item)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '7px 9px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      background: selected ? 'rgba(59, 91, 219, 0.1)' : 'transparent',
                      border: selected ? '1px solid rgba(59, 91, 219, 0.25)' : '1px solid transparent',
                    }}
                  >
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 7,
                        background: 'var(--dsh-surface-3, #eef2f7)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13.5,
                        flexShrink: 0,
                      }}
                    >
                      {KIND_ICONS[item.kind]}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        title={item.title}
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {renderHighlightedTitle(item.title, props.query)}
                      </div>
                      <div
                        style={{
                          fontSize: 11.2,
                          color: 'var(--dsh-muted, #5d6a7e)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        <span
                          style={{
                            background: pColor.bg,
                            color: pColor.fg,
                            padding: '1px 6px',
                            borderRadius: 999,
                            fontSize: 10.5,
                            fontWeight: 600,
                          }}
                        >
                          {pColor.label}
                        </span>
                        <span>{item.pathLabel || formatTime(item.updatedAt)}</span>
                      </div>
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--dsh-muted, #5d6a7e)', flexShrink: 0 }}>
                      {item.kind === 'folder' ? '›' : '↵'}
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Right Metadata Preview Pane */}
        {!isNarrow && (
          <div
            data-testid="popover-preview-pane"
            style={{
              borderLeft: '1px solid var(--dsh-border, #dfe5ee)',
              background: 'var(--dsh-surface-2, #f7f9fc)',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: 12,
            }}
          >
            {selectedItem ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 18 }}>{KIND_ICONS[selectedItem.kind]}</span>
                  <span
                    style={{
                      background: PROVIDER_COLORS[selectedItem.provider].bg,
                      color: PROVIDER_COLORS[selectedItem.provider].fg,
                      padding: '2px 7px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 600,
                    }}
                  >
                    {PROVIDER_COLORS[selectedItem.provider].label}
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.4 }}>{selectedItem.title}</div>
                <div style={{ fontSize: 11.2, color: 'var(--dsh-muted, #5d6a7e)', display: 'grid', gap: 4 }}>
                  <div>ID: <code>{selectedItem.id}</code></div>
                  {selectedItem.pathLabel && <div>Path: {selectedItem.pathLabel}</div>}
                  <div>Updated: {formatTime(selectedItem.updatedAt)}</div>
                </div>
                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button
                    type="button"
                    data-testid="preview-select-btn"
                    onClick={() => props.onSelectNode(selectedItem)}
                    style={{
                      border: 'none',
                      background: '#3b5bdb',
                      color: '#fff',
                      borderRadius: 7,
                      padding: '6px 10px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {selectedItem.kind === 'folder' ? t('enterFolderAction') : t('citeAction')}
                  </button>
                  {selectedItem.url && (
                    <a
                      href={selectedItem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        textAlign: 'center',
                        border: '1px solid var(--dsh-border, #c9d2e0)',
                        background: 'var(--dsh-surface, #ffffff)',
                        color: 'var(--dsh-text, #161e2e)',
                        borderRadius: 7,
                        padding: '5px 10px',
                        fontSize: 11.8,
                        textDecoration: 'none',
                      }}
                    >
                      {t('openOriginal')}
                    </a>
                  )}
                </div>
              </>
            ) : (
              <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--dsh-muted, #5d6a7e)', fontSize: 11.5 }}>
                ↑/↓ 或悬停条目查看文档元数据
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer shortcut bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '5px 12px',
          borderTop: '1px solid var(--dsh-border, #dfe5ee)',
          background: 'var(--dsh-surface-2, #f7f9fc)',
          fontSize: 11,
          color: 'var(--dsh-muted, #5d6a7e)',
        }}
      >
        <span>↑/↓ 移动 · Enter 钻取/引用 · ← 返回上级 · Esc 关闭</span>
        <span>300ms 防抖 · 按需读取正文</span>
      </div>
    </div>
  )
}
