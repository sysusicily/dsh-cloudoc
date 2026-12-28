import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { citationKey, MAX_CITATIONS_PER_MESSAGE, } from '../shared/protocol.js';
import { detectHashTrigger } from './CloudocComposerBar.js';
import { CloudocMentionPopover, isDrillableContainer } from './CloudocMentionPopover.js';
import { defaultTranslator } from './i18n.js';
function readTextBeforeCaret(editor) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (editor.contains(range.endContainer)) {
            try {
                const preRange = document.createRange();
                preRange.selectNodeContents(editor);
                preRange.setEnd(range.endContainer, range.endOffset);
                return preRange.toString();
            }
            catch {
                // fallback below
            }
        }
    }
    return editor.textContent ?? '';
}
function selectTrailingCharsBeforeCaret(editor, charCount) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0)
        return null;
    const caret = sel.getRangeAt(0);
    if (!editor.contains(caret.endContainer))
        return null;
    // Fast path: caret is directly inside a text node with enough characters before it
    if (caret.endContainer.nodeType === Node.TEXT_NODE && caret.endOffset >= charCount) {
        const r = document.createRange();
        r.setStart(caret.endContainer, caret.endOffset - charCount);
        r.setEnd(caret.endContainer, caret.endOffset);
        return r;
    }
    // General path: walk text nodes backwards from caret
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let current = walker.nextNode();
    while (current) {
        nodes.push(current);
        current = walker.nextNode();
    }
    if (nodes.length === 0)
        return null;
    let remaining = charCount;
    let endNode = null;
    let endOffset = 0;
    let startNode = null;
    let startOffset = 0;
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const node = nodes[i];
        const len = node.data.length;
        if (!endNode) {
            if (node === caret.endContainer) {
                endNode = node;
                endOffset = caret.endOffset;
            }
            else if (caret.endContainer.contains(node) || i === nodes.length - 1) {
                endNode = node;
                endOffset = len;
            }
            else {
                continue;
            }
        }
        const avail = node === endNode ? endOffset : len;
        if (avail >= remaining) {
            startNode = node;
            startOffset = avail - remaining;
            break;
        }
        remaining -= avail;
    }
    if (!startNode || !endNode)
        return null;
    const range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
}
function findLastHashTokenRange(editor, tokenLength, query) {
    const expected = `#${query ?? ''}`;
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let current = walker.nextNode();
    while (current) {
        nodes.push(current);
        current = walker.nextNode();
    }
    if (nodes.length === 0)
        return null;
    const fullText = nodes.map((n) => n.data).join('');
    let matchStart = -1;
    let matchEnd = -1;
    if (expected.length > 0) {
        const idx = fullText.lastIndexOf(expected);
        if (idx >= 0) {
            matchStart = idx;
            matchEnd = idx + expected.length;
        }
    }
    if (matchStart < 0) {
        const hashIdx = fullText.lastIndexOf('#');
        if (hashIdx >= 0) {
            matchStart = hashIdx;
            matchEnd = Math.min(fullText.length, hashIdx + Math.max(1, tokenLength));
        }
    }
    if (matchStart < 0 || matchEnd <= matchStart)
        return null;
    let pos = 0;
    let startNode = null;
    let startOffset = 0;
    let endNode = null;
    let endOffset = 0;
    for (const node of nodes) {
        const len = node.data.length;
        const nextPos = pos + len;
        if (!startNode && matchStart >= pos && matchStart <= nextPos) {
            startNode = node;
            startOffset = matchStart - pos;
        }
        if (!endNode && matchEnd >= pos && matchEnd <= nextPos) {
            endNode = node;
            endOffset = matchEnd - pos;
            break;
        }
        pos = nextPos;
    }
    if (!startNode || !endNode)
        return null;
    const range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
}
export function replaceHashTokenInEditor(editor, tokenLength, replacement, query) {
    const sel = window.getSelection();
    if (!sel)
        return false;
    let targetRange = selectTrailingCharsBeforeCaret(editor, tokenLength);
    if (!targetRange || !targetRange.toString().startsWith('#')) {
        targetRange = findLastHashTokenRange(editor, tokenLength, query);
    }
    editor.focus();
    // Re-verify range after focus() in case Lexical reset selection to offset 0
    if (!targetRange || !targetRange.startContainer.isConnected || !targetRange.toString().startsWith('#')) {
        targetRange = findLastHashTokenRange(editor, tokenLength, query);
    }
    if (targetRange) {
        sel.removeAllRanges();
        sel.addRange(targetRange);
    }
    let applied = false;
    try {
        if (typeof document.execCommand === 'function') {
            applied = document.execCommand('insertText', false, replacement);
        }
    }
    catch {
        applied = false;
    }
    if (!applied && targetRange) {
        targetRange.deleteContents();
        const textNode = document.createTextNode(replacement);
        targetRange.insertNode(textNode);
        const after = document.createRange();
        after.setStartAfter(textNode);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        applied = true;
    }
    return applied;
}
export function formatInlineCloudocRef(node) {
    return `#云文档[${node.title}](${node.provider}:${node.id}) `;
}
/**
 * Zero-footprint overlay mounted inside DSH's `conversation.input.overlay` slot.
 * Listens directly on DeepSeek's native `[data-composer-input]` contentEditable editor
 * and opens the three-column `# 云文档` panel whenever the user types `#`.
 */
const LAST_PLATFORM_STORAGE_KEY = 'dsh-cloudoc:last-platform';
function loadInitialPlatform() {
    try {
        const saved = typeof window !== 'undefined' ? window.localStorage?.getItem(LAST_PLATFORM_STORAGE_KEY) : null;
        if (saved === 'qqdocs' || saved === 'wps' || saved === 'feishu' || saved === 'dingtalk')
            return saved;
    }
    catch {
        // Ignore storage access errors
    }
    return 'qqdocs';
}
export function CloudocNativeOverlay(props) {
    const t = props.t ?? defaultTranslator;
    const debounceMs = props.debounceMs ?? 300;
    const listboxId = useId();
    const anchorRef = useRef(null);
    const popoverWrapRef = useRef(null);
    const editorRef = useRef(null);
    const isComposingRef = useRef(false);
    const requestSeqRef = useRef(0);
    const citationsRef = useRef([]);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [tokenLength, setTokenLength] = useState(1);
    const [activePlatform, setActivePlatform] = useState(() => loadInitialPlatform());
    const [activeView, setActiveView] = useState('my_docs');
    const [activeKind, setActiveKind] = useState('all');
    const [breadcrumbs, setBreadcrumbs] = useState([{ id: null, title: t('rootFolder') }]);
    const [activeIndex, setActiveIndex] = useState(0);
    const [rawItems, setRawItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [stale, setStale] = useState(false);
    const [cachedAt, setCachedAt] = useState(undefined);
    const [providerErrors, setProviderErrors] = useState([]);
    const [refreshTick, setRefreshTick] = useState(0);
    const currentCrumb = breadcrumbs[breadcrumbs.length - 1] ?? { id: null, title: t('rootFolder') };
    const visibleItems = useMemo(() => {
        if (activeKind === 'all')
            return rawItems;
        return rawItems.filter((item) => item.kind === activeKind);
    }, [rawItems, activeKind]);
    const openRef = useRef(open);
    const visibleItemsRef = useRef(visibleItems);
    const rawItemsRef = useRef(rawItems);
    const activeIndexRef = useRef(activeIndex);
    const queryRef = useRef(query);
    const breadcrumbsRef = useRef(breadcrumbs);
    const tokenLengthRef = useRef(tokenLength);
    openRef.current = open;
    visibleItemsRef.current = visibleItems;
    rawItemsRef.current = rawItems;
    activeIndexRef.current = activeIndex;
    queryRef.current = query;
    breadcrumbsRef.current = breadcrumbs;
    tokenLengthRef.current = tokenLength;
    useEffect(() => {
        if (activeIndex >= visibleItems.length) {
            setActiveIndex(0);
        }
    }, [visibleItems.length, activeIndex]);
    const handleSelectNode = useCallback((node) => {
        if (isDrillableContainer(node)) {
            setBreadcrumbs((prev) => [...prev, { id: node.id, title: node.title, driveId: node.driveId }]);
            setActiveIndex(0);
            setRefreshTick(0);
            return;
        }
        const insertedNatively = props.onInsertNativeReference?.(node, queryRef.current) === true;
        if (!insertedNatively) {
            const editor = editorRef.current;
            if (editor) {
                replaceHashTokenInEditor(editor, tokenLengthRef.current, formatInlineCloudocRef(node), queryRef.current);
            }
        }
        const key = citationKey(node);
        const prev = citationsRef.current;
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
            ].slice(-MAX_CITATIONS_PER_MESSAGE);
            citationsRef.current = next;
            if (props.sessionId) {
                void props.api.setSessionCitations(props.sessionId, next).catch(() => { });
            }
        }
        setOpen(false);
        setQuery('');
    }, [props.api, props.sessionId, props.onInsertNativeReference]);
    const handleSelectNodeRef = useRef(handleSelectNode);
    handleSelectNodeRef.current = handleSelectNode;
    // Attach listeners to DeepSeek's native `[data-composer-input]` inside the same `[data-composer-card]`
    useEffect(() => {
        if (props.enabled === false) {
            setOpen(false);
            return;
        }
        const anchor = anchorRef.current;
        if (!anchor)
            return;
        const card = anchor.closest('[data-composer-card]') ?? anchor.parentElement?.parentElement ?? document.body;
        const evaluateEditor = (editor) => {
            if (isComposingRef.current)
                return;
            const text = readTextBeforeCaret(editor);
            const trig = detectHashTrigger(text);
            if (trig) {
                setOpen(true);
                setQuery(trig.query);
                setTokenLength(trig.query.length + 1);
                setActiveIndex(0);
                setRefreshTick(0);
            }
            else if (openRef.current) {
                setOpen(false);
                setQuery('');
            }
        };
        let boundEditor = null;
        const onInput = () => {
            if (boundEditor)
                evaluateEditor(boundEditor);
        };
        const onKeyUp = (e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter' || e.key === 'Escape')
                return;
            if (boundEditor)
                evaluateEditor(boundEditor);
        };
        const onCompStart = () => {
            isComposingRef.current = true;
        };
        const onCompEnd = () => {
            isComposingRef.current = false;
            if (boundEditor)
                evaluateEditor(boundEditor);
        };
        const onKeyDownCapture = (e) => {
            if (!openRef.current)
                return;
            const composing = e.isComposing === true || e.keyCode === 229 || (isComposingRef.current && e.isComposing !== false);
            if (composing)
                return;
            const items = visibleItemsRef.current;
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                setOpen(false);
            }
            else if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (items.length > 0)
                    setActiveIndex((prev) => (prev + 1) % items.length);
            }
            else if (e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopImmediatePropagation();
                if (items.length > 0)
                    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
            }
            else if (e.key === 'ArrowLeft' && queryRef.current.trim() === '' && breadcrumbsRef.current.length > 1) {
                e.preventDefault();
                e.stopImmediatePropagation();
                setBreadcrumbs((prev) => prev.slice(0, -1));
                setActiveIndex(0);
            }
            else if (e.key === 'Enter' && items.length > 0) {
                e.preventDefault();
                e.stopImmediatePropagation();
                const chosen = items[activeIndexRef.current];
                if (chosen)
                    handleSelectNodeRef.current(chosen);
            }
        };
        const bind = (el) => {
            if (boundEditor === el)
                return;
            unbind();
            boundEditor = el;
            editorRef.current = el;
            el.addEventListener('input', onInput);
            el.addEventListener('keyup', onKeyUp);
            el.addEventListener('compositionstart', onCompStart);
            el.addEventListener('compositionend', onCompEnd);
            el.addEventListener('keydown', onKeyDownCapture, true);
        };
        const unbind = () => {
            if (!boundEditor)
                return;
            boundEditor.removeEventListener('input', onInput);
            boundEditor.removeEventListener('keyup', onKeyUp);
            boundEditor.removeEventListener('compositionstart', onCompStart);
            boundEditor.removeEventListener('compositionend', onCompEnd);
            boundEditor.removeEventListener('keydown', onKeyDownCapture, true);
            boundEditor = null;
            editorRef.current = null;
        };
        const locate = () => {
            const found = card.querySelector('[data-composer-input]');
            if (found)
                bind(found);
        };
        locate();
        const observer = new MutationObserver(() => {
            if (!boundEditor || !boundEditor.isConnected)
                locate();
        });
        observer.observe(card, { childList: true, subtree: true });
        const onOutsidePointerDown = (e) => {
            if (!openRef.current)
                return;
            const target = e.target;
            if (!target)
                return;
            if (popoverWrapRef.current?.contains(target))
                return;
            if (boundEditor?.contains(target))
                return;
            setOpen(false);
        };
        document.addEventListener('pointerdown', onOutsidePointerDown);
        return () => {
            observer.disconnect();
            document.removeEventListener('pointerdown', onOutsidePointerDown);
            unbind();
        };
    }, [props.enabled]);
    // Fetch cloud docs when popover is open (with silent background SWR revalidation for stale caches)
    useEffect(() => {
        if (!open) {
            setRefreshing(false);
            return;
        }
        const seq = ++requestSeqRef.current;
        const trimmedQuery = query.trim();
        const delay = trimmedQuery.length > 0 ? debounceMs : 0;
        const manualForceRefresh = refreshTick > 0;
        const swrThresholdMs = activePlatform === 'feishu' ? 60_000 : 5_000;
        const fetchPage = (forceRefresh) => trimmedQuery.length > 0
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
            });
        const timer = setTimeout(() => {
            if (manualForceRefresh && rawItemsRef.current.length > 0) {
                setRefreshing(true);
            }
            else {
                setLoading(true);
                setRefreshing(false);
            }
            void fetchPage(manualForceRefresh)
                .then((res) => {
                if (seq !== requestSeqRef.current)
                    return;
                setRawItems(res.items);
                setStale(res.stale);
                setCachedAt(res.cachedAt);
                setProviderErrors(res.providerErrors);
                setLoading(false);
                setRefreshing(false);
                // Silent background refresh when host returned a cached directory older than swrThresholdMs
                const isAgedCache = !manualForceRefresh &&
                    trimmedQuery.length === 0 &&
                    res.providerErrors.length === 0 &&
                    typeof res.cachedAt === 'number' &&
                    Date.now() - res.cachedAt >= swrThresholdMs;
                if (isAgedCache) {
                    setRefreshing(true);
                    void fetchPage(true)
                        .then((fresh) => {
                        if (seq !== requestSeqRef.current)
                            return;
                        setRawItems(fresh.items);
                        setStale(fresh.stale);
                        setCachedAt(fresh.cachedAt);
                        setProviderErrors(fresh.providerErrors);
                        setRefreshing(false);
                    })
                        .catch(() => {
                        if (seq !== requestSeqRef.current)
                            return;
                        setRefreshing(false);
                    });
                }
            })
                .catch((err) => {
                if (seq !== requestSeqRef.current)
                    return;
                setRawItems([]);
                setStale(false);
                setProviderErrors([
                    {
                        provider: activePlatform === 'all' ? 'qqdocs' : activePlatform,
                        code: 'upstream_error',
                        message: err instanceof Error ? err.message : String(err),
                    },
                ]);
                setLoading(false);
                setRefreshing(false);
            });
        }, delay);
        return () => clearTimeout(timer);
    }, [open, query, activePlatform, activeView, currentCrumb.id, currentCrumb.driveId, debounceMs, refreshTick, props.api]);
    if (props.enabled === false)
        return null;
    return (_jsxs("div", { ref: popoverWrapRef, "data-testid": "cloudoc-native-overlay", style: { position: 'relative', width: '100%' }, children: [_jsx("span", { ref: anchorRef, hidden: true }), _jsx(CloudocMentionPopover, { open: open, listboxId: listboxId, items: visibleItems, loading: loading, refreshing: refreshing, stale: stale, cachedAt: cachedAt, providerErrors: providerErrors, query: query, activePlatform: activePlatform, activeView: activeView, activeKind: activeKind, breadcrumbs: breadcrumbs, activeIndex: activeIndex, onChangePlatform: (p) => {
                    const next = p === 'all' ? 'qqdocs' : p;
                    setActivePlatform(next);
                    try {
                        window.localStorage?.setItem(LAST_PLATFORM_STORAGE_KEY, next);
                    }
                    catch {
                        // Ignore storage access errors
                    }
                    setBreadcrumbs([{ id: null, title: t('rootFolder') }]);
                    setActiveIndex(0);
                    setRefreshTick(0);
                }, onChangeView: (v) => {
                    setActiveView(v);
                    setBreadcrumbs([{ id: null, title: t('rootFolder') }]);
                    setActiveIndex(0);
                    setRefreshTick(0);
                }, onChangeKind: (k) => {
                    setActiveKind(k);
                    setActiveIndex(0);
                }, onNavigateBreadcrumb: (idx) => {
                    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                    setActiveIndex(0);
                    setRefreshTick(0);
                }, onHoverIndex: setActiveIndex, onSelectNode: handleSelectNode, onRetry: () => setRefreshTick((n) => n + 1), onClose: () => setOpen(false), onOpenSettings: props.onOpenSettings
                    ? () => {
                        setOpen(false);
                        props.onOpenSettings?.();
                    }
                    : undefined, t: t })] }));
}
//# sourceMappingURL=CloudocNativeOverlay.js.map