import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Fragment, useEffect, useState } from 'react';
import { defaultTranslator } from './i18n.js';
const KIND_ICONS = {
    folder: '📁',
    doc: '📄',
    sheet: '📊',
    slide: '📽️',
    wiki: '📚',
    other: '📎',
};
const PROVIDER_COLORS = {
    qqdocs: { bg: 'rgba(22, 119, 255, 0.14)', fg: '#1677ff', label: '腾讯文档' },
    wps: { bg: 'rgba(224, 82, 43, 0.14)', fg: '#e0522b', label: 'WPS' },
    feishu: { bg: 'rgba(0, 156, 156, 0.14)', fg: '#009c9c', label: '飞书' },
};
export function getOptionElementId(listboxId, index) {
    return `${listboxId}-opt-${index}`;
}
function renderHighlightedTitle(title, query) {
    const q = query.trim();
    if (!q)
        return _jsx(_Fragment, { children: title });
    const idx = title.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1)
        return _jsx(_Fragment, { children: title });
    return (_jsxs(_Fragment, { children: [title.slice(0, idx), _jsx("mark", { "data-testid": "search-highlight", style: {
                    background: 'rgba(250, 204, 21, 0.42)',
                    color: 'inherit',
                    padding: '0 2px',
                    borderRadius: 3,
                }, children: title.slice(idx, idx + q.length) }), title.slice(idx + q.length)] }));
}
function formatTime(ts) {
    if (!ts)
        return '-';
    try {
        return new Date(ts).toLocaleString();
    }
    catch {
        return '-';
    }
}
export function CloudocMentionPopover(props) {
    const t = props.t ?? defaultTranslator;
    const [isNarrow, setIsNarrow] = useState(() => typeof window !== 'undefined' ? window.innerWidth < 860 : false);
    useEffect(() => {
        if (typeof window === 'undefined')
            return;
        const onResize = () => setIsNarrow(window.innerWidth < 860);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    if (!props.open)
        return null;
    const isSearching = props.query.trim().length > 0;
    const unauthOnly = !props.loading &&
        props.items.length === 0 &&
        props.providerErrors.length > 0 &&
        props.providerErrors.every((e) => e.code === 'unconfigured' || e.code === 'unauthenticated' || e.code === 'missing_cli');
    const selectedItem = props.items[props.activeIndex] ?? null;
    const liveMessage = props.loading
        ? 'Loading cloud documents'
        : props.stale
            ? t('staleWarning')
            : `${props.items.length} items`;
    const platformTabs = [
        { id: 'all', label: t('allPlatforms') },
        { id: 'qqdocs', label: t('qqdocs') },
        { id: 'wps', label: t('wps') },
        { id: 'feishu', label: t('feishu') },
    ];
    const views = [
        { id: 'my_docs', icon: '📁', label: t('viewMyDocs') },
        { id: 'recent', icon: '🕒', label: t('viewRecent') },
        { id: 'starred', icon: '⭐', label: t('viewStarred') },
        { id: 'shared', icon: '👥', label: t('viewShared') },
    ];
    const kindFilters = [
        { id: 'all', label: t('kindAll') },
        { id: 'folder', label: t('kindFolder') },
        { id: 'doc', label: t('kindDoc') },
        { id: 'sheet', label: t('kindSheet') },
        { id: 'slide', label: t('kindSlide') },
        { id: 'wiki', label: t('kindWiki') },
    ];
    return (_jsxs("div", { "data-testid": "cloudoc-mention-popover", style: {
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
        }, children: [_jsx("div", { "aria-live": "polite", style: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }, children: liveMessage }), _jsxs("div", { style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 12px',
                    borderBottom: '1px solid var(--dsh-border, #dfe5ee)',
                    background: 'var(--dsh-surface-2, #f7f9fc)',
                    flexWrap: 'wrap',
                }, children: [_jsx("div", { role: "tablist", "aria-label": "Cloud document platforms", style: { display: 'flex', gap: 4 }, children: platformTabs.map((tab) => {
                            const active = props.activePlatform === tab.id;
                            return (_jsx("button", { type: "button", role: "tab", "aria-selected": active, "data-testid": `platform-tab-${tab.id}`, onClick: () => props.onChangePlatform(tab.id), style: {
                                    border: active ? '1px solid var(--dsh-border, #dfe5ee)' : '1px solid transparent',
                                    background: active ? 'var(--dsh-surface, #ffffff)' : 'transparent',
                                    color: active ? 'var(--dsh-text, #161e2e)' : 'var(--dsh-muted, #5d6a7e)',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    padding: '3px 9px',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                }, children: tab.label }, tab.id));
                        }) }), _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 8 }, children: [_jsx("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #5d6a7e)' }, children: isSearching ? `"${props.query}"` : props.breadcrumbs[props.breadcrumbs.length - 1]?.title ?? t('rootFolder') }), _jsx("button", { type: "button", "data-testid": "popover-close-btn", onClick: props.onClose, style: {
                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                    background: 'var(--dsh-surface, #ffffff)',
                                    color: 'var(--dsh-text, #161e2e)',
                                    borderRadius: 6,
                                    padding: '2px 7px',
                                    fontSize: 11,
                                    cursor: 'pointer',
                                }, children: t('collapse') })] })] }), props.stale && (_jsxs("div", { "data-testid": "stale-banner", style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 12px',
                    background: 'rgba(180, 105, 14, 0.12)',
                    color: '#9a5608',
                    fontSize: 12,
                    borderBottom: '1px solid rgba(180, 105, 14, 0.25)',
                }, children: [_jsxs("span", { children: ["\u26A0\uFE0F ", t('staleWarning'), props.cachedAt ? ` (${formatTime(props.cachedAt)})` : ''] }), _jsx("button", { type: "button", "data-testid": "stale-retry-btn", onClick: props.onRetry, style: {
                            border: '1px solid rgba(180, 105, 14, 0.4)',
                            background: '#fff',
                            color: '#7a4607',
                            borderRadius: 6,
                            padding: '2px 8px',
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                        }, children: t('retry') })] })), !props.stale && props.items.length > 0 && props.providerErrors.length > 0 && (_jsx("div", { "data-testid": "provider-error-strip", style: {
                    padding: '5px 12px',
                    fontSize: 11.5,
                    background: 'rgba(201, 42, 42, 0.08)',
                    color: '#b42318',
                    borderBottom: '1px solid rgba(201, 42, 42, 0.18)',
                }, children: props.providerErrors.map((e) => `${PROVIDER_COLORS[e.provider].label}: ${e.message}`).join(' · ') })), _jsxs("div", { "data-testid": "popover-split-body", style: {
                    display: 'grid',
                    gridTemplateColumns: isNarrow ? '1fr' : '124px 1fr 224px',
                    minHeight: 248,
                }, children: [!isNarrow && (_jsx("div", { "data-testid": "popover-view-rail", style: {
                            borderRight: '1px solid var(--dsh-border, #dfe5ee)',
                            background: 'var(--dsh-surface-2, #f7f9fc)',
                            padding: '8px 6px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 3,
                        }, children: views.map((v) => {
                            const active = props.activeView === v.id;
                            return (_jsxs("button", { type: "button", "data-testid": `view-btn-${v.id}`, onClick: () => props.onChangeView(v.id), style: {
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
                                }, children: [_jsx("span", { children: v.icon }), _jsx("span", { children: v.label })] }, v.id));
                        }) })), _jsxs("div", { style: { display: 'flex', flexDirection: 'column', minWidth: 0 }, children: [_jsx("div", { "data-testid": "popover-breadcrumbs", style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '6px 10px',
                                    fontSize: 11.8,
                                    color: 'var(--dsh-muted, #5d6a7e)',
                                    borderBottom: '1px solid var(--dsh-border, #dfe5ee)',
                                    flexWrap: 'wrap',
                                }, children: isSearching ? (_jsxs("span", { style: { fontWeight: 600, color: 'var(--dsh-text, #161e2e)' }, children: ["Search: ", props.query] })) : (props.breadcrumbs.map((crumb, idx) => {
                                    const isLast = idx === props.breadcrumbs.length - 1;
                                    return (_jsxs(Fragment, { children: [idx > 0 && _jsx("span", { children: "/" }), isLast ? (_jsx("span", { style: { fontWeight: 600, color: 'var(--dsh-text, #161e2e)' }, children: crumb.title })) : (_jsx("button", { type: "button", "data-testid": `breadcrumb-${idx}`, onClick: () => props.onNavigateBreadcrumb(idx), style: {
                                                    border: 'none',
                                                    background: 'transparent',
                                                    color: '#3b5bdb',
                                                    cursor: 'pointer',
                                                    padding: '1px 4px',
                                                    fontSize: 11.8,
                                                }, children: crumb.title }))] }, `${crumb.id ?? 'root'}-${idx}`));
                                })) }), _jsx("div", { "data-testid": "popover-type-filters", style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '6px 10px',
                                    borderBottom: '1px solid var(--dsh-border, #dfe5ee)',
                                    flexWrap: 'wrap',
                                }, children: kindFilters.map((kf) => {
                                    const active = props.activeKind === kf.id;
                                    return (_jsx("button", { type: "button", "data-testid": `kind-filter-${kf.id}`, onClick: () => props.onChangeKind(kf.id), style: {
                                            border: active ? '1px solid rgba(59, 91, 219, 0.4)' : '1px solid var(--dsh-border, #dfe5ee)',
                                            background: active ? 'rgba(59, 91, 219, 0.12)' : 'var(--dsh-surface-2, #f7f9fc)',
                                            color: active ? '#3b5bdb' : 'var(--dsh-muted, #5d6a7e)',
                                            fontSize: 11,
                                            fontWeight: active ? 600 : 500,
                                            padding: '2px 7px',
                                            borderRadius: 999,
                                            cursor: 'pointer',
                                        }, children: kf.label }, kf.id));
                                }) }), _jsx("div", { id: props.listboxId, role: "listbox", "aria-label": "Cloud document results", style: { maxHeight: 224, overflowY: 'auto', padding: 6 }, children: props.loading ? (_jsx("div", { "data-testid": "popover-loading", style: { padding: 6 }, children: [0, 1, 2].map((i) => (_jsx("div", { style: {
                                            height: 36,
                                            borderRadius: 8,
                                            marginBottom: 6,
                                            background: 'var(--dsh-surface-3, #eef2f7)',
                                        } }, i))) })) : unauthOnly ? (_jsxs("div", { "data-testid": "popover-unauth", style: { padding: '24px 14px', textAlign: 'center', fontSize: 12.5, color: 'var(--dsh-muted, #5d6a7e)' }, children: [_jsx("div", { children: props.providerErrors[0]?.message || t('unauthHint') }), props.onOpenSettings && (_jsx("button", { type: "button", "data-testid": "popover-go-settings", onMouseDown: (e) => e.preventDefault(), onClick: props.onOpenSettings, style: {
                                                marginTop: 10,
                                                border: 'none',
                                                background: '#3b5bdb',
                                                color: '#fff',
                                                borderRadius: 7,
                                                padding: '5px 12px',
                                                fontSize: 12,
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                            }, children: t('goSettings') }))] })) : props.items.length === 0 ? (_jsx("div", { "data-testid": "popover-empty", style: { padding: '24px 14px', textAlign: 'center', fontSize: 12.5, color: 'var(--dsh-muted, #5d6a7e)' }, children: t('emptyList') })) : (props.items.map((item, idx) => {
                                    const selected = idx === props.activeIndex;
                                    const pColor = PROVIDER_COLORS[item.provider];
                                    return (_jsxs("div", { id: getOptionElementId(props.listboxId, idx), role: "option", "aria-selected": selected, "data-testid": `cloudoc-option-${item.provider}-${item.id}`, onMouseEnter: () => props.onHoverIndex(idx), onClick: () => props.onSelectNode(item), style: {
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 10,
                                            padding: '7px 9px',
                                            borderRadius: 8,
                                            cursor: 'pointer',
                                            background: selected ? 'rgba(59, 91, 219, 0.1)' : 'transparent',
                                            border: selected ? '1px solid rgba(59, 91, 219, 0.25)' : '1px solid transparent',
                                        }, children: [_jsx("span", { style: {
                                                    width: 26,
                                                    height: 26,
                                                    borderRadius: 7,
                                                    background: 'var(--dsh-surface-3, #eef2f7)',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    fontSize: 13.5,
                                                    flexShrink: 0,
                                                }, children: KIND_ICONS[item.kind] }), _jsxs("div", { style: { minWidth: 0, flex: 1 }, children: [_jsx("div", { title: item.title, style: {
                                                            fontSize: 13,
                                                            fontWeight: 600,
                                                            whiteSpace: 'nowrap',
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                        }, children: renderHighlightedTitle(item.title, props.query) }), _jsxs("div", { style: {
                                                            fontSize: 11.2,
                                                            color: 'var(--dsh-muted, #5d6a7e)',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            gap: 6,
                                                            whiteSpace: 'nowrap',
                                                            overflow: 'hidden',
                                                            textOverflow: 'ellipsis',
                                                        }, children: [_jsx("span", { style: {
                                                                    background: pColor.bg,
                                                                    color: pColor.fg,
                                                                    padding: '1px 6px',
                                                                    borderRadius: 999,
                                                                    fontSize: 10.5,
                                                                    fontWeight: 600,
                                                                }, children: pColor.label }), _jsx("span", { children: item.pathLabel || formatTime(item.updatedAt) })] })] }), _jsx("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #5d6a7e)', flexShrink: 0 }, children: item.kind === 'folder' ? '›' : '↵' })] }, `${item.provider}:${item.id}`));
                                })) })] }), !isNarrow && (_jsx("div", { "data-testid": "popover-preview-pane", style: {
                            borderLeft: '1px solid var(--dsh-border, #dfe5ee)',
                            background: 'var(--dsh-surface-2, #f7f9fc)',
                            padding: 12,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            fontSize: 12,
                        }, children: selectedItem ? (_jsxs(_Fragment, { children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 6 }, children: [_jsx("span", { style: { fontSize: 18 }, children: KIND_ICONS[selectedItem.kind] }), _jsx("span", { style: {
                                                background: PROVIDER_COLORS[selectedItem.provider].bg,
                                                color: PROVIDER_COLORS[selectedItem.provider].fg,
                                                padding: '2px 7px',
                                                borderRadius: 999,
                                                fontSize: 11,
                                                fontWeight: 600,
                                            }, children: PROVIDER_COLORS[selectedItem.provider].label })] }), _jsx("div", { style: { fontSize: 13, fontWeight: 700, lineHeight: 1.4 }, children: selectedItem.title }), _jsxs("div", { style: { fontSize: 11.2, color: 'var(--dsh-muted, #5d6a7e)', display: 'grid', gap: 4 }, children: [_jsxs("div", { children: ["ID: ", _jsx("code", { children: selectedItem.id })] }), selectedItem.pathLabel && _jsxs("div", { children: ["Path: ", selectedItem.pathLabel] }), _jsxs("div", { children: ["Updated: ", formatTime(selectedItem.updatedAt)] })] }), _jsxs("div", { style: { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }, children: [_jsx("button", { type: "button", "data-testid": "preview-select-btn", onClick: () => props.onSelectNode(selectedItem), style: {
                                                border: 'none',
                                                background: '#3b5bdb',
                                                color: '#fff',
                                                borderRadius: 7,
                                                padding: '6px 10px',
                                                fontSize: 12,
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                            }, children: selectedItem.kind === 'folder' ? t('enterFolderAction') : t('citeAction') }), selectedItem.url && (_jsx("a", { href: selectedItem.url, target: "_blank", rel: "noopener noreferrer", style: {
                                                textAlign: 'center',
                                                border: '1px solid var(--dsh-border, #c9d2e0)',
                                                background: 'var(--dsh-surface, #ffffff)',
                                                color: 'var(--dsh-text, #161e2e)',
                                                borderRadius: 7,
                                                padding: '5px 10px',
                                                fontSize: 11.8,
                                                textDecoration: 'none',
                                            }, children: t('openOriginal') }))] })] })) : (_jsx("div", { style: { margin: 'auto', textAlign: 'center', color: 'var(--dsh-muted, #5d6a7e)', fontSize: 11.5 }, children: "\u2191/\u2193 \u6216\u60AC\u505C\u6761\u76EE\u67E5\u770B\u6587\u6863\u5143\u6570\u636E" })) }))] }), _jsxs("div", { style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '5px 12px',
                    borderTop: '1px solid var(--dsh-border, #dfe5ee)',
                    background: 'var(--dsh-surface-2, #f7f9fc)',
                    fontSize: 11,
                    color: 'var(--dsh-muted, #5d6a7e)',
                }, children: [_jsx("span", { children: "\u2191/\u2193 \u79FB\u52A8 \u00B7 Enter \u94BB\u53D6/\u5F15\u7528 \u00B7 \u2190 \u8FD4\u56DE\u4E0A\u7EA7 \u00B7 Esc \u5173\u95ED" }), _jsx("span", { children: "300ms \u9632\u6296 \u00B7 \u6309\u9700\u8BFB\u53D6\u6B63\u6587" })] })] }));
}
//# sourceMappingURL=CloudocMentionPopover.js.map