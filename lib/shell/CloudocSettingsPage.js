import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { defaultTranslator } from './i18n.js';
import { buildGuidedSetupPrompt } from './setup-prompts.js';
const KDOCS_INSTALL_CMD = 'curl -fsSL https://raw.githubusercontent.com/kdocs-app/kdocs-skill/master/scripts/setup.sh -o /tmp/setup.sh && bash /tmp/setup.sh';
const LARK_CLI_INSTALL_CMD = 'npm install -g @larksuite/cli@latest';
const LARK_REDIRECT_URI = 'http://localhost:3000/callback';
function statusBadgeStyle(state, probing) {
    if (probing) {
        return { bg: 'rgba(59, 91, 219, 0.12)', fg: '#3b5bdb', label: '◌ 探测中…' };
    }
    switch (state) {
        case 'connected':
            return { bg: 'rgba(11, 135, 91, 0.14)', fg: '#0b875b', label: '● 已连接' };
        case 'missing_cli':
            return { bg: 'rgba(180, 105, 14, 0.14)', fg: '#b4690e', label: '● 缺少 CLI' };
        case 'unauthenticated':
            return { bg: 'rgba(201, 42, 42, 0.14)', fg: '#c92a2a', label: '● 待登录 / Token 失效' };
        case 'rate_limited':
            return { bg: 'rgba(180, 105, 14, 0.14)', fg: '#b4690e', label: '● 限流中' };
        case 'error':
            return { bg: 'rgba(201, 42, 42, 0.14)', fg: '#c92a2a', label: '● 连接异常' };
        case 'unconfigured':
        default:
            return { bg: 'rgba(100, 116, 139, 0.14)', fg: '#5d6a7e', label: '● 未配置' };
    }
}
function StepRow(props) {
    return (_jsxs("div", { style: {
            border: props.done ? '1px solid rgba(11, 135, 91, 0.35)' : '1px solid var(--dsh-border, #dfe5ee)',
            background: props.done ? 'rgba(11, 135, 91, 0.05)' : 'var(--dsh-surface-2, #f7f9fc)',
            borderRadius: 9,
            padding: '9px 11px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minWidth: 0,
            overflow: 'hidden',
            boxSizing: 'border-box',
        }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, minWidth: 0 }, children: [_jsx("span", { style: {
                            width: 19,
                            height: 19,
                            borderRadius: '50%',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                            fontWeight: 700,
                            background: props.done ? '#0b875b' : 'rgba(59, 91, 219, 0.14)',
                            color: props.done ? '#ffffff' : '#3b5bdb',
                            flexShrink: 0,
                        }, children: props.done ? '✓' : props.index }), _jsx("span", { style: { minWidth: 0 }, children: props.title })] }), _jsx("div", { style: { paddingLeft: 26, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }, children: props.children })] }));
}
function CopyLine(props) {
    const isCopied = props.copiedKey === props.id;
    return (_jsxs("div", { style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            minWidth: 0,
            maxWidth: '100%',
            overflow: 'hidden',
            boxSizing: 'border-box',
            background: 'var(--dsh-surface-3, #eef2f7)',
            border: '1px solid var(--dsh-border, #dfe5ee)',
            borderRadius: 7,
            padding: '4px 7px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 11.2,
        }, children: [_jsx("span", { title: props.text, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }, children: props.text }), _jsx("button", { type: "button", "data-testid": `copy-${props.id}`, onClick: () => props.onCopy(props.id, props.text), style: {
                    border: '1px solid var(--dsh-border, #c9d2e0)',
                    background: isCopied ? '#0b875b' : 'var(--dsh-surface, #ffffff)',
                    color: isCopied ? '#ffffff' : 'inherit',
                    borderRadius: 5,
                    padding: '2px 7px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                }, children: isCopied ? '已复制 ✓' : '复制' })] }));
}
function CommandInstallLine(props) {
    return (_jsxs("div", { style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            minWidth: 0,
            maxWidth: '100%',
            overflow: 'hidden',
            boxSizing: 'border-box',
            background: 'var(--dsh-surface-3, #eef2f7)',
            border: '1px solid var(--dsh-border, #dfe5ee)',
            borderRadius: 7,
            padding: '4px 7px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 11.2,
        }, children: [_jsx("span", { title: props.text, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }, children: props.text }), _jsx("button", { type: "button", "data-testid": props.testId, disabled: props.busy, onClick: props.onInstall, style: {
                    border: 'none',
                    background: props.accent,
                    color: '#ffffff',
                    borderRadius: 5,
                    padding: '3px 9px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: props.busy ? 'wait' : 'pointer',
                    flexShrink: 0,
                }, children: props.busy ? '安装中…' : '安装' })] }));
}
function UpdateStrip(props) {
    const { info } = props;
    if (!info)
        return null;
    const isUpdate = info.hasUpdate || info.status === 'update_available' || info.status === 'schema_changed';
    const isOk = info.status === 'up_to_date';
    return (_jsxs("div", { "data-testid": `update-strip-${info.provider}`, style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '6px 9px',
            borderRadius: 7,
            fontSize: 11.5,
            background: isUpdate
                ? 'rgba(59, 91, 219, 0.1)'
                : isOk
                    ? 'rgba(11, 135, 91, 0.08)'
                    : 'var(--dsh-surface-2, #f7f9fc)',
            border: isUpdate ? '1px solid rgba(59, 91, 219, 0.28)' : '1px solid var(--dsh-border, #dfe5ee)',
            color: isUpdate ? '#2646b8' : isOk ? '#0b875b' : 'var(--dsh-muted, #5d6a7e)',
        }, children: [_jsxs("div", { style: { minWidth: 0, flex: 1 }, children: [_jsxs("span", { style: { fontWeight: 600 }, children: [isUpdate ? '⬆ ' : isOk ? '✓ ' : 'ℹ ', info.target, info.currentVersion ? ` (${info.currentVersion})` : ''] }), info.message && _jsx("div", { style: { fontSize: 11, opacity: 0.9 }, children: info.message })] }), info.status === 'update_available' && info.canAutoUpgrade && (_jsx("button", { type: "button", "data-testid": `upgrade-${info.provider}-btn`, disabled: props.busy, onClick: props.onUpgrade, style: {
                    border: 'none',
                    background: '#3b5bdb',
                    color: '#fff',
                    borderRadius: 6,
                    padding: '3px 9px',
                    fontSize: 11.2,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                }, children: props.busy ? '升级中…' : '一键升级' })), info.status === 'schema_changed' && (_jsx("button", { type: "button", "data-testid": `refresh-schema-${info.provider}-btn`, disabled: props.busy, onClick: props.onRefreshSchema, style: {
                    border: '1px solid rgba(59, 91, 219, 0.35)',
                    background: '#fff',
                    color: '#2646b8',
                    borderRadius: 6,
                    padding: '3px 8px',
                    fontSize: 11.2,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                }, children: "\u5237\u65B0\u80FD\u529B" }))] }));
}
function SetupMethodTabs(props) {
    return (_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }, children: [_jsx("div", { style: {
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--dsh-muted, #64748b)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                }, children: _jsx("span", { children: "\u914D\u7F6E\u65B9\u5F0F\uFF08\u4E8C\u9009\u4E00\uFF09" }) }), _jsxs("div", { role: "tablist", "aria-label": "\u9009\u62E9\u914D\u7F6E\u65B9\u5F0F", "data-testid": `setup-mode-tabs-${props.provider}`, style: {
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 4,
                    padding: 3,
                    borderRadius: 9,
                    background: 'var(--dsh-surface-3, #eef2f7)',
                    border: '1px solid var(--dsh-border, #dfe5ee)',
                    minWidth: 0,
                }, children: [_jsxs("button", { type: "button", role: "tab", "aria-selected": props.mode === 'ai', "data-testid": `mode-ai-${props.provider}`, onClick: () => props.onChange('ai'), style: {
                            border: 'none',
                            borderRadius: 7,
                            height: 30,
                            padding: '0 6px',
                            fontSize: 12,
                            fontWeight: props.mode === 'ai' ? 700 : 500,
                            background: props.mode === 'ai' ? 'var(--dsh-surface, #ffffff)' : 'transparent',
                            color: props.mode === 'ai' ? props.accentColor : 'var(--dsh-muted, #5d6a7e)',
                            boxShadow: props.mode === 'ai' ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            whiteSpace: 'nowrap',
                            minWidth: 0,
                            overflow: 'hidden',
                            transition: 'background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease',
                        }, children: [_jsx("span", { children: "\u2728 AI \u5F15\u5BFC" }), _jsx("span", { style: {
                                    fontSize: 10,
                                    fontWeight: 700,
                                    padding: '1px 5px',
                                    borderRadius: 999,
                                    flexShrink: 0,
                                    background: props.mode === 'ai' ? `${props.accentColor}1a` : 'rgba(100, 116, 139, 0.14)',
                                    color: props.mode === 'ai' ? props.accentColor : 'var(--dsh-muted, #5d6a7e)',
                                }, children: "\u63A8\u8350" })] }), _jsx("button", { type: "button", role: "tab", "aria-selected": props.mode === 'manual', "data-testid": `mode-manual-${props.provider}`, onClick: () => props.onChange('manual'), style: {
                            border: 'none',
                            borderRadius: 7,
                            height: 30,
                            padding: '0 6px',
                            fontSize: 12,
                            fontWeight: props.mode === 'manual' ? 700 : 500,
                            background: props.mode === 'manual' ? 'var(--dsh-surface, #ffffff)' : 'transparent',
                            color: props.mode === 'manual' ? 'var(--dsh-fg, #1e293b)' : 'var(--dsh-muted, #5d6a7e)',
                            boxShadow: props.mode === 'manual' ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            minWidth: 0,
                            overflow: 'hidden',
                            transition: 'background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease',
                        }, children: "\uD83D\uDEE0\uFE0F \u624B\u52A8\u914D\u7F6E" })] })] }));
}
function AiGuidedSetupPanel(props) {
    return (_jsxs("div", { "data-testid": `ai-panel-${props.provider}`, style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 10,
            minHeight: 278,
            boxSizing: 'border-box',
            padding: '11px 12px',
            borderRadius: 10,
            background: props.softBg,
            border: `1px solid ${props.borderColor}`,
        }, children: [_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 8 }, children: [_jsx("div", { style: { fontSize: 12, fontWeight: 600, color: 'var(--dsh-fg, #1e293b)' }, children: "AI \u5C06\u5728\u5BF9\u8BDD\u4E2D\u81EA\u52A8\u5E26\u4F60\u5B8C\u6210\u4EE5\u4E0B\u6D41\u7A0B\uFF1A" }), _jsx("ol", { style: {
                            margin: 0,
                            paddingLeft: 18,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            fontSize: 11.8,
                            color: 'var(--dsh-muted, #475569)',
                            lineHeight: 1.5,
                        }, children: props.steps.map((step, idx) => (_jsx("li", { children: step }, idx))) })] }), _jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 8 }, children: [_jsxs("button", { type: "button", "data-testid": `ai-setup-${props.provider}-btn`, disabled: props.busy, onClick: props.onStartAi, style: {
                            width: '100%',
                            border: 'none',
                            background: props.accent,
                            color: '#ffffff',
                            borderRadius: 8,
                            padding: '8px 12px',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: props.busy ? 'wait' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                        }, children: [_jsx("span", { children: "\u2728" }), _jsx("span", { children: props.busy ? '正在拉起 AI 引导对话…' : 'AI 一键引导配置' })] }), _jsxs("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", "data-testid": `ai-test-${props.provider}-btn`, disabled: props.testing, onClick: props.onTest, style: {
                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                    background: 'var(--dsh-surface, #ffffff)',
                                    borderRadius: 7,
                                    padding: '4px 9px',
                                    fontSize: 11.5,
                                    cursor: 'pointer',
                                }, children: props.testing ? '测试中…' : '测试试拉目录' }), props.extraAction] })] })] }));
}
function ProbingProviderPanel(props) {
    return (_jsxs("div", { "data-testid": `probing-panel-${props.provider}`, style: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            minHeight: 334,
            boxSizing: 'border-box',
            padding: '20px 14px',
            borderRadius: 10,
            background: 'var(--dsh-surface-2, #f8fafc)',
            border: '1px dashed var(--dsh-border, #d8e0ec)',
            textAlign: 'center',
        }, children: [_jsx("span", { "aria-hidden": "true", style: {
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    border: `2.5px solid ${props.accentColor}30`,
                    borderTopColor: props.accentColor,
                    animation: 'cloudoc-spin 0.8s linear infinite',
                    display: 'inline-block',
                } }), _jsx("div", { style: { fontSize: 12.8, fontWeight: 600, color: 'var(--dsh-fg, #0f172a)' }, children: "\u6B63\u5728\u63A2\u6D4B\u8FDE\u63A5\u72B6\u6001\u2026" }), _jsx("div", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #64748b)', lineHeight: 1.5 }, children: "\u6B63\u5728\u68C0\u67E5\u672C\u5730\u51ED\u636E\u4E0E\u4E91\u7AEF\u8FDE\u901A\u6027\uFF0C\u8BF7\u7A0D\u5019" })] }));
}
function ConnectedProviderPanel(props) {
    return (_jsxs("div", { "data-testid": `connected-panel-${props.provider}`, style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
            minHeight: 334,
            boxSizing: 'border-box',
            padding: '13px 12px',
            borderRadius: 10,
            background: 'rgba(11, 135, 91, 0.05)',
            border: '1px solid rgba(11, 135, 91, 0.25)',
        }, children: [_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 10 }, children: [_jsxs("div", { style: {
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            color: '#0b875b',
                            fontSize: 12.8,
                            fontWeight: 700,
                        }, children: [_jsx("span", { style: {
                                    width: 20,
                                    height: 20,
                                    borderRadius: '50%',
                                    background: '#0b875b',
                                    color: '#ffffff',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 11,
                                    flexShrink: 0,
                                }, children: "\u2713" }), _jsx("span", { children: "\u5DF2\u5B8C\u6210\u914D\u7F6E\u5E76\u8FDE\u63A5\u6210\u529F" })] }), _jsxs("div", { style: { fontSize: 12, color: 'var(--dsh-muted, #475569)', lineHeight: 1.5 }, children: ["\u73B0\u5728\u53EF\u4EE5\u76F4\u63A5\u5728 DeepSeek \u5BF9\u8BDD\u6846\u4E2D\u8F93\u5165 ", _jsx("code", { children: "#" }), " \u68C0\u7D22\u548C\u5F15\u7528\u8BE5\u5E73\u53F0\u7684\u4E2A\u4EBA\u4E91\u6587\u6863\u3002"] }), _jsx("div", { style: {
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            padding: '9px 10px',
                            borderRadius: 8,
                            background: 'var(--dsh-surface, #ffffff)',
                            border: '1px solid var(--dsh-border, #e2e8f0)',
                            fontSize: 11.8,
                        }, children: props.details.map((row) => (_jsxs("div", { style: {
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                minWidth: 0,
                            }, children: [_jsx("span", { style: { color: 'var(--dsh-muted, #64748b)', flexShrink: 0 }, children: row.label }), _jsx("span", { title: row.value, style: {
                                        color: 'var(--dsh-fg, #0f172a)',
                                        fontWeight: 500,
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        minWidth: 0,
                                    }, children: row.value })] }, row.label))) })] }), _jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 8 }, children: [_jsxs("div", { style: { display: 'flex', gap: 8, flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", "data-testid": `test-${props.provider}-btn`, disabled: props.testing || props.clearing, onClick: props.onTest, style: {
                                    flex: 1,
                                    border: '1px solid var(--dsh-border, #cbd5e1)',
                                    background: 'var(--dsh-surface, #ffffff)',
                                    color: 'var(--dsh-fg, #0f172a)',
                                    borderRadius: 7,
                                    padding: '6px 10px',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: props.testing ? 'wait' : 'pointer',
                                }, children: props.testing ? '测试中…' : '测试试拉目录' }), _jsx("button", { type: "button", "data-testid": `clear-${props.provider}-btn`, disabled: props.clearing || props.testing, onClick: props.onClear, style: {
                                    flex: 1,
                                    border: '1px solid rgba(201, 42, 42, 0.35)',
                                    background: 'rgba(201, 42, 42, 0.06)',
                                    color: '#c92a2a',
                                    borderRadius: 7,
                                    padding: '6px 10px',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: props.clearing ? 'wait' : 'pointer',
                                }, children: props.clearing ? '清除中…' : '清除配置并重配' })] }), _jsx("div", { style: { fontSize: 11, color: 'var(--dsh-muted, #64748b)' }, children: "\u5982\u9700\u66F4\u6362\u8D26\u53F7\u6216\u91CD\u65B0\u6388\u6743\uFF0C\u70B9\u51FB\u300C\u6E05\u9664\u914D\u7F6E\u5E76\u91CD\u914D\u300D\u5373\u53EF\u56DE\u5230\u914D\u7F6E\u5F15\u5BFC\u754C\u9762\u3002" })] })] }));
}
function ToggleSwitch(props) {
    return (_jsxs("span", { style: {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            width: 38,
            height: 22,
            borderRadius: 999,
            background: props.checked ? '#1e293b' : '#cbd5e1',
            transition: 'background 0.18s ease',
            flexShrink: 0,
            cursor: 'pointer',
        }, children: [_jsx("input", { type: "checkbox", "data-testid": props.testId, checked: props.checked, onChange: (e) => props.onChange(e.target.checked), style: {
                    position: 'absolute',
                    inset: 0,
                    opacity: 0,
                    margin: 0,
                    cursor: 'pointer',
                    width: '100%',
                    height: '100%',
                } }), _jsx("span", { "aria-hidden": "true", style: {
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: '#ffffff',
                    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.2)',
                    transform: props.checked ? 'translateX(19px)' : 'translateX(3px)',
                    transition: 'transform 0.18s ease',
                    pointerEvents: 'none',
                } })] }));
}
export function CloudocSettingsPage(props) {
    const t = props.t ?? defaultTranslator;
    const [settings, setSettings] = useState(null);
    const [probeReport, setProbeReport] = useState(null);
    const [updateReport, setUpdateReport] = useState(null);
    const [probing, setProbing] = useState(true);
    const [initialLoadDone, setInitialLoadDone] = useState(false);
    const [checkingUpdates, setCheckingUpdates] = useState(false);
    const [busyAction, setBusyAction] = useState(null);
    const [copiedKey, setCopiedKey] = useState(null);
    const [notice, setNotice] = useState('');
    const [actionResults, setActionResults] = useState({});
    const [qqToken, setQqToken] = useState('');
    const [feishuTransport, setFeishuTransport] = useState('cli');
    const [feishuAppId, setFeishuAppId] = useState('');
    const [feishuAppSecret, setFeishuAppSecret] = useState('');
    const [feishuEnableWiki, setFeishuEnableWiki] = useState(true);
    const [setupModes, setSetupModes] = useState({
        qqdocs: 'ai',
        wps: 'ai',
        feishu: 'ai',
    });
    const [viewportWidth, setViewportWidth] = useState(() => typeof window !== 'undefined' ? window.innerWidth : 1200);
    useEffect(() => {
        if (typeof window === 'undefined')
            return;
        const onResize = () => setViewportWidth(window.innerWidth);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    const setProviderMode = (provider, mode) => {
        setSetupModes((prev) => ({ ...prev, [provider]: mode }));
    };
    const refreshAll = useCallback(async (forceProbe) => {
        setProbing(true);
        try {
            const [cfgRes, probeRes] = await Promise.allSettled([
                props.api.getCloudocSettings(),
                props.api.probeProviders(forceProbe),
            ]);
            if (cfgRes.status === 'fulfilled') {
                setSettings(cfgRes.value);
                setFeishuTransport(cfgRes.value.feishu.transport);
                setFeishuEnableWiki(cfgRes.value.feishu.enableWiki);
            }
            if (probeRes.status === 'fulfilled') {
                setProbeReport(probeRes.value);
            }
            else if (cfgRes.status === 'rejected') {
                setNotice(`状态探测失败：${probeRes.reason instanceof Error ? probeRes.reason.message : String(probeRes.reason)}`);
            }
        }
        finally {
            setProbing(false);
            setInitialLoadDone(true);
        }
    }, [props.api]);
    const refreshUpdates = useCallback(async (force) => {
        setCheckingUpdates(true);
        try {
            const report = await props.api.checkCloudocUpdates(force);
            setUpdateReport(report);
            if (force) {
                const count = report.updates.filter((u) => u.hasUpdate).length;
                setNotice(count > 0 ? `检测完成：发现 ${count} 项 CLI / MCP 更新` : '检测完成：所有平台 CLI / MCP 均为最新');
            }
        }
        catch {
            // Non-fatal
        }
        finally {
            setCheckingUpdates(false);
        }
    }, [props.api]);
    useEffect(() => {
        void refreshAll(false).then(() => {
            void refreshUpdates(false);
        });
    }, [refreshAll, refreshUpdates]);
    const getStatus = (id) => probeReport?.providers.find((p) => p.provider === id);
    const getUpdate = (id) => updateReport?.updates.find((u) => u.provider === id);
    const handleCopy = (id, text) => {
        void navigator.clipboard?.writeText(text).catch(() => { });
        setCopiedKey(id);
        setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1500);
    };
    const handleSetupAction = async (provider, action) => {
        const busyKey = `${provider}:${action}`;
        setBusyAction(busyKey);
        try {
            const result = await props.api.runCloudocSetupAction({ provider, action });
            setActionResults((prev) => ({ ...prev, [provider]: result }));
            setNotice(result.message);
            if (result.status) {
                setProbeReport((prev) => {
                    const nextStatus = result.status;
                    if (!prev) {
                        return { providers: [nextStatus], cacheEntries: 0, checkedAt: Date.now() };
                    }
                    const exists = prev.providers.some((p) => p.provider === nextStatus.provider);
                    return {
                        ...prev,
                        providers: exists
                            ? prev.providers.map((p) => (p.provider === nextStatus.provider ? nextStatus : p))
                            : [...prev.providers, nextStatus],
                        checkedAt: Date.now(),
                    };
                });
            }
            await refreshAll(false);
            if (action === 'clear_config' || action === 'login_cli' || action === 'logout_cli') {
                void refreshUpdates(true);
            }
        }
        finally {
            setBusyAction(null);
        }
    };
    const handleStartGuidedSetup = async (provider) => {
        const busyKey = `${provider}:ai_setup`;
        setBusyAction(busyKey);
        try {
            const statusLabel = statusBadgeStyle(getStatus(provider)?.state).label;
            if (props.onStartGuidedSetup) {
                const res = await props.onStartGuidedSetup(provider, statusLabel);
                if (res && typeof res === 'object' && 'message' in res && res.message) {
                    setNotice(res.message);
                }
                else {
                    setNotice('已发起 AI 一键引导配置，请在对话窗口按提示逐步完成。');
                }
                return;
            }
            // Standalone fallback when mounted without DSH host callback
            const prompt = buildGuidedSetupPrompt(provider, { statusLabel });
            try {
                await navigator.clipboard?.writeText(prompt);
            }
            catch {
                // Ignore clipboard rejection
            }
            setNotice('已复制 AI 引导配置提示词，请粘贴到 DeepSeek 对话框中发送即可开始。');
        }
        finally {
            setBusyAction(null);
        }
    };
    const handleSaveGlobal = async (patch) => {
        const next = await props.api.saveCloudocSettings(patch);
        setSettings(next);
        setNotice(t('saved'));
    };
    const handleClearCache = async () => {
        const res = await props.api.clearCloudocCache();
        setNotice(`已清理 ${res.cleared} 条缓存`);
        await refreshAll(false);
    };
    const qqStatus = getStatus('qqdocs');
    const wpsStatus = getStatus('wps');
    const feishuStatus = getStatus('feishu');
    const availableUpdatesCount = (updateReport?.updates ?? []).filter((u) => u.hasUpdate).length;
    const isInitialProbing = !initialLoadDone && probeReport === null;
    const connectedCount = [qqStatus, wpsStatus, feishuStatus].filter((s) => s?.state === 'connected').length;
    const wpsCliInstalled = wpsStatus?.state !== 'missing_cli' && Boolean(wpsStatus?.cliVersion || wpsStatus?.state === 'connected' || wpsStatus?.state === 'unauthenticated');
    return (_jsxs("div", { "data-testid": "cloudoc-settings-page", style: { padding: 20, maxWidth: 1120, margin: '0 auto', boxSizing: 'border-box', scrollbarGutter: 'stable' }, children: [_jsx("style", { children: `@keyframes cloudoc-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } @keyframes cloudoc-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.95; } }` }), _jsxs("div", { style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    marginBottom: 14,
                }, children: [_jsxs("div", { children: [_jsx("h2", { style: { margin: '0 0 4px', fontSize: 18 }, children: t('title') }), _jsx("div", { style: { fontSize: 12.5, color: 'var(--dsh-muted, #5d6a7e)' }, children: t('subtitle') })] }), _jsxs("div", { style: { display: 'flex', gap: 8, flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", "data-testid": "settings-check-updates", disabled: checkingUpdates, onClick: () => void refreshUpdates(true), style: {
                                    border: availableUpdatesCount > 0 ? '1px solid #3b5bdb' : '1px solid var(--dsh-border, #c9d2e0)',
                                    background: availableUpdatesCount > 0 ? 'rgba(59, 91, 219, 0.1)' : 'var(--dsh-surface, #ffffff)',
                                    color: availableUpdatesCount > 0 ? '#2646b8' : 'inherit',
                                    borderRadius: 8,
                                    padding: '6px 12px',
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }, children: checkingUpdates
                                    ? '检查更新中…'
                                    : availableUpdatesCount > 0
                                        ? `检查更新 (${availableUpdatesCount} 项可用)`
                                        : '检查更新' }), _jsx("button", { type: "button", "data-testid": "settings-probe-all", disabled: probing, onClick: () => void refreshAll(true), style: {
                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                    background: 'var(--dsh-surface, #ffffff)',
                                    borderRadius: 8,
                                    padding: '6px 12px',
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }, children: probing ? '探测中…' : t('probeAll') }), _jsxs("button", { type: "button", "data-testid": "settings-clear-cache", onClick: () => void handleClearCache(), style: {
                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                    background: 'var(--dsh-surface, #ffffff)',
                                    borderRadius: 8,
                                    padding: '6px 12px',
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }, children: [t('clearCache'), " (", probeReport?.cacheEntries ?? 0, ")"] })] })] }), _jsxs("div", { "data-testid": "setup-progress-bar", style: {
                    border: '1px solid var(--dsh-border, #dfe5ee)',
                    borderRadius: 11,
                    padding: '10px 14px',
                    background: 'var(--dsh-surface, #ffffff)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    flexWrap: 'wrap',
                    marginBottom: 14,
                    fontSize: 12.5,
                }, children: [_jsx("strong", { children: isInitialProbing
                            ? '我的云文档接入进度：正在探测连接状态…'
                            : `我的云文档接入进度：${connectedCount} / 3 个平台已连接` }), _jsx("div", { style: {
                            flex: 1,
                            minWidth: 160,
                            height: 8,
                            borderRadius: 999,
                            background: 'var(--dsh-surface-3, #eef2f7)',
                            overflow: 'hidden',
                        }, children: _jsx("div", { style: {
                                height: '100%',
                                width: isInitialProbing ? '35%' : `${Math.round((connectedCount / 3) * 100)}%`,
                                background: isInitialProbing
                                    ? 'linear-gradient(90deg, #93c5fd, #3b5bdb)'
                                    : 'linear-gradient(90deg, #1677ff, #0b875b)',
                                animation: isInitialProbing ? 'cloudoc-pulse 1.2s ease-in-out infinite' : undefined,
                                transition: 'width 0.2s ease',
                            } }) }), _jsx("span", { style: { color: 'var(--dsh-muted, #5d6a7e)' }, children: probing
                            ? '正在检测各平台本地凭据与连通性，请稍候…'
                            : (_jsxs(_Fragment, { children: ["\u6BCF\u4E2A\u5E73\u53F0\u5747\u652F\u6301\u300C\u2728 AI \u5F15\u5BFC\u300D\u6216\u300C\u624B\u52A8\u914D\u7F6E\u300D\u4EFB\u9009\u5176\u4E00\uFF0C\u5B8C\u6210\u540E\u5373\u53EF\u5728\u5BF9\u8BDD\u4E2D\u8F93\u5165 ", _jsx("code", { children: "#" }), " \u4F7F\u7528"] })) })] }), notice && (_jsx("div", { "data-testid": "settings-notice", style: {
                    marginBottom: 12,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(59, 91, 219, 0.1)',
                    color: '#3b5bdb',
                    fontSize: 12.5,
                }, children: notice })), _jsxs("div", { style: {
                    display: 'grid',
                    gridTemplateColumns: viewportWidth >= 900 ? 'repeat(3, minmax(0, 1fr))' : 'minmax(0, 1fr)',
                    gap: 14,
                    marginBottom: 16,
                    alignItems: 'stretch',
                }, children: [_jsxs("div", { "data-testid": "provider-card-qqdocs", style: {
                            border: '1px solid var(--dsh-border, #dfe5ee)',
                            borderTop: '3px solid #1677ff',
                            borderRadius: 12,
                            padding: 15,
                            background: 'var(--dsh-surface, #ffffff)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                            minWidth: 0,
                            boxSizing: 'border-box',
                        }, children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, children: [_jsx("strong", { children: "\u817E\u8BAF\u6587\u6863 \u00B7 \u5B98\u65B9\u8FDC\u7A0B MCP" }), _jsx("span", { "data-testid": "status-badge-qqdocs", style: {
                                            background: statusBadgeStyle(qqStatus?.state, probing).bg,
                                            color: statusBadgeStyle(qqStatus?.state, probing).fg,
                                            padding: '2px 8px',
                                            borderRadius: 999,
                                            fontSize: 11.5,
                                            fontWeight: 600,
                                        }, children: statusBadgeStyle(qqStatus?.state, probing).label })] }), _jsx("div", { style: { fontSize: 12, color: 'var(--dsh-muted, #5d6a7e)', minHeight: 36, lineHeight: 1.5 }, children: "\u514D\u4F01\u4E1A \u00B7 \u514D\u5B89\u88C5 CLI \u00B7 \u514D\u5EFA\u5E94\u7528\uFF08\u514D\u8D39\u7EA6 2,000 \u6B21/\u5929\uFF09" }), isInitialProbing ? (_jsx(ProbingProviderPanel, { provider: "qqdocs", accentColor: "#1677ff" })) : qqStatus?.state === 'connected' ? (_jsx(ConnectedProviderPanel, { provider: "qqdocs", details: [
                                    { label: '接入方式', value: qqStatus.transport || 'Remote HTTP MCP' },
                                    { label: '当前能力', value: qqStatus.accountLabel || '腾讯文档个人 MCP' },
                                    {
                                        label: '个人 Token',
                                        value: settings?.qqdocs.maskedToken || '已安全保存在本地（0600）',
                                    },
                                    ...(qqStatus.quotaHint ? [{ label: '免费额度', value: qqStatus.quotaHint }] : []),
                                ], testing: busyAction === 'qqdocs:test_connection', clearing: busyAction === 'qqdocs:clear_config', onTest: () => void handleSetupAction('qqdocs', 'test_connection'), onClear: () => void handleSetupAction('qqdocs', 'clear_config') })) : (_jsxs(_Fragment, { children: [_jsx(SetupMethodTabs, { provider: "qqdocs", mode: setupModes.qqdocs, accentColor: "#1677ff", onChange: (mode) => setProviderMode('qqdocs', mode) }), setupModes.qqdocs === 'ai' ? (_jsx(AiGuidedSetupPanel, { provider: "qqdocs", accent: "linear-gradient(90deg, #1677ff, #3b5bdb)", softBg: "rgba(22, 119, 255, 0.05)", borderColor: "rgba(22, 119, 255, 0.22)", steps: [
                                            '打开腾讯文档 MCP 官方授权页，遇 QQ / 微信扫码登录自动暂停等你确认',
                                            '协助生成并安全写入个人 Token（本地 0600 文件，不回显明文）',
                                            '自动试拉个人文档根目录并验证可被 # 检索',
                                        ], busy: busyAction === 'qqdocs:ai_setup', testing: busyAction === 'qqdocs:test_connection', onStartAi: () => void handleStartGuidedSetup('qqdocs'), onTest: () => void handleSetupAction('qqdocs', 'test_connection') })) : (_jsxs("div", { "data-testid": "manual-panel-qqdocs", style: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 278 }, children: [_jsxs(StepRow, { index: 1, done: Boolean(settings?.qqdocs.hasToken), title: "\u83B7\u53D6\u4E2A\u4EBA MCP Token", children: [_jsx("div", { children: "\u7528\u4E2A\u4EBA QQ / \u5FAE\u4FE1\u6253\u5F00\u5B98\u65B9\u6388\u6743\u9875\u751F\u6210\u5E76\u590D\u5236 Token\uFF1A" }), _jsx("a", { href: "https://docs.qq.com/open/auth/mcp.html", target: "_blank", rel: "noopener noreferrer", style: {
                                                            display: 'inline-block',
                                                            alignSelf: 'flex-start',
                                                            background: '#1677ff',
                                                            color: '#fff',
                                                            borderRadius: 6,
                                                            padding: '4px 10px',
                                                            fontSize: 11.8,
                                                            fontWeight: 600,
                                                            textDecoration: 'none',
                                                        }, children: "\u6253\u5F00\u817E\u8BAF\u6587\u6863 MCP \u6388\u6743\u9875 \u2197" })] }), _jsxs(StepRow, { index: 2, done: false, title: "\u7C98\u8D34 Token \u5E76\u4FDD\u5B58\u9A8C\u8BC1", children: [_jsxs("div", { style: { color: 'var(--dsh-muted, #5d6a7e)' }, children: ["\u76F4\u63A5\u586B\u539F\u59CB Token\uFF08\u65E0\u9700\u624B\u52A0 ", _jsx("code", { children: "Bearer" }), " \u524D\u7F00\uFF09", settings?.qqdocs.hasToken ? ` · 当前：${settings.qqdocs.maskedToken}` : ''] }), _jsx("input", { type: "password", "data-testid": "qqdocs-token-input", value: qqToken, placeholder: settings?.qqdocs.hasToken ? '输入新 Token 以覆盖' : '粘贴腾讯文档个人 Token', onChange: (e) => setQqToken(e.target.value), style: {
                                                            width: '100%',
                                                            boxSizing: 'border-box',
                                                            padding: '6px 8px',
                                                            borderRadius: 7,
                                                            border: '1px solid var(--dsh-border, #c9d2e0)',
                                                        } }), _jsxs("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", "data-testid": "save-qqdocs-btn", onClick: async () => {
                                                                    await props.api.saveCloudocSettings({ qqdocs: { token: qqToken } });
                                                                    setQqToken('');
                                                                    setNotice('腾讯文档 Token 已保存，正在探测连接…');
                                                                    await handleSetupAction('qqdocs', 'test_connection');
                                                                }, style: {
                                                                    border: 'none',
                                                                    background: '#1677ff',
                                                                    color: '#fff',
                                                                    borderRadius: 7,
                                                                    padding: '5px 11px',
                                                                    fontSize: 12,
                                                                    fontWeight: 600,
                                                                    cursor: 'pointer',
                                                                }, children: "\u4FDD\u5B58\u5E76\u9A8C\u8BC1" }), _jsx("button", { type: "button", "data-testid": "test-qqdocs-btn", disabled: busyAction === 'qqdocs:test_connection', onClick: () => void handleSetupAction('qqdocs', 'test_connection'), style: {
                                                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                                                    background: 'var(--dsh-surface, #ffffff)',
                                                                    borderRadius: 7,
                                                                    padding: '5px 10px',
                                                                    fontSize: 12,
                                                                    cursor: 'pointer',
                                                                }, children: busyAction === 'qqdocs:test_connection' ? '测试中…' : '测试试拉目录' })] })] })] }))] })), _jsxs("div", { style: { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }, children: [actionResults.qqdocs && (_jsx("div", { "data-testid": "result-qqdocs", style: {
                                            fontSize: 11.8,
                                            padding: '6px 9px',
                                            borderRadius: 7,
                                            background: actionResults.qqdocs.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                                            color: actionResults.qqdocs.ok ? '#0b875b' : '#c92a2a',
                                        }, children: actionResults.qqdocs.message })), _jsx(UpdateStrip, { info: getUpdate('qqdocs'), busy: busyAction === 'qqdocs:upgrade_cli' || busyAction === 'qqdocs:test_connection', onUpgrade: async () => {
                                            await handleSetupAction('qqdocs', 'upgrade_cli');
                                            await refreshUpdates(true);
                                        }, onRefreshSchema: async () => {
                                            await handleSetupAction('qqdocs', 'upgrade_cli');
                                            await refreshUpdates(true);
                                        } })] })] }), _jsxs("div", { "data-testid": "provider-card-wps", style: {
                            border: '1px solid var(--dsh-border, #dfe5ee)',
                            borderTop: '3px solid #e0522b',
                            borderRadius: 12,
                            padding: 15,
                            background: 'var(--dsh-surface, #ffffff)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                            minWidth: 0,
                            boxSizing: 'border-box',
                        }, children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, children: [_jsx("strong", { children: "WPS \u91D1\u5C71\u6587\u6863 \u00B7 \u4E2A\u4EBA\u7248" }), _jsx("span", { "data-testid": "status-badge-wps", style: {
                                            background: statusBadgeStyle(wpsStatus?.state, probing).bg,
                                            color: statusBadgeStyle(wpsStatus?.state, probing).fg,
                                            padding: '2px 8px',
                                            borderRadius: 999,
                                            fontSize: 11.5,
                                            fontWeight: 600,
                                        }, children: statusBadgeStyle(wpsStatus?.state, probing).label })] }), _jsxs("div", { style: { fontSize: 12, color: 'var(--dsh-muted, #5d6a7e)', minHeight: 36, lineHeight: 1.5 }, children: ["\u514D\u4F01\u4E1A \u00B7 \u5B98\u65B9 ", _jsx("code", { children: "kdocs-cli" }), "\uFF08\u7CFB\u7EDF\u94A5\u5319\u4E32 Keychain \u5B58\u50A8\uFF09"] }), isInitialProbing ? (_jsx(ProbingProviderPanel, { provider: "wps", accentColor: "#e0522b" })) : wpsStatus?.state === 'connected' ? (_jsx(ConnectedProviderPanel, { provider: "wps", details: [
                                    { label: '接入方式', value: wpsStatus.transport || 'kdocs-cli (Keychain)' },
                                    { label: '个人账号', value: wpsStatus.accountLabel || 'WPS 个人账号 (Keychain)' },
                                    { label: 'CLI 版本', value: wpsStatus.cliVersion || 'kdocs-cli' },
                                ], testing: busyAction === 'wps:test_connection', clearing: busyAction === 'wps:clear_config', onTest: () => void handleSetupAction('wps', 'test_connection'), onClear: () => void handleSetupAction('wps', 'clear_config') })) : (_jsxs(_Fragment, { children: [_jsx(SetupMethodTabs, { provider: "wps", mode: setupModes.wps, accentColor: "#e0522b", onChange: (mode) => setProviderMode('wps', mode) }), setupModes.wps === 'ai' ? (_jsx(AiGuidedSetupPanel, { provider: "wps", accent: "linear-gradient(90deg, #e0522b, #d9480f)", softBg: "rgba(224, 82, 43, 0.05)", borderColor: "rgba(224, 82, 43, 0.22)", steps: [
                                            '检测本地 kdocs-cli，未安装时经你确认后自动完成安装',
                                            '唤起浏览器登录 WPS 个人账号（遇扫码暂停等你操作），凭据加密存入系统钥匙串',
                                            '自动试拉个人金山文档根目录并验证可被 # 检索',
                                        ], busy: busyAction === 'wps:ai_setup', testing: busyAction === 'wps:test_connection', onStartAi: () => void handleStartGuidedSetup('wps'), onTest: () => void handleSetupAction('wps', 'test_connection') })) : (_jsxs("div", { "data-testid": "manual-panel-wps", style: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 278 }, children: [_jsx(StepRow, { index: 1, done: wpsCliInstalled, title: "\u68C0\u6D4B / \u5B89\u88C5\u5B98\u65B9 kdocs-cli", children: wpsCliInstalled ? (_jsxs("div", { style: { color: '#0b875b' }, children: ["\u5DF2\u5C31\u7EEA\uFF1A", wpsStatus?.cliVersion || 'kdocs-cli', "\uFF08\u65E0\u9700\u4F01\u4E1A\u8BA4\u8BC1\uFF09"] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { children: ["\u672A\u68C0\u6D4B\u5230\u672C\u5730 ", _jsx("code", { children: "kdocs-cli" }), "\uFF0C\u70B9\u51FB\u76F4\u63A5\u5B89\u88C5\uFF1A"] }), _jsx(CommandInstallLine, { text: KDOCS_INSTALL_CMD, testId: "install-wps-cli-btn", busy: busyAction === 'wps:install_cli', accent: "#e0522b", onInstall: () => void handleSetupAction('wps', 'install_cli') })] })) }), _jsxs(StepRow, { index: 2, done: false, title: "\u4E00\u952E\u4E2A\u4EBA\u8D26\u53F7\u6D4F\u89C8\u5668\u767B\u5F55", children: [_jsx("div", { style: { color: 'var(--dsh-muted, #5d6a7e)' }, children: "\u70B9\u51FB\u4E0B\u65B9\u6309\u94AE\u4F1A\u81EA\u52A8\u5524\u8D77\u6D4F\u89C8\u5668\u767B\u5F55 WPS \u4E2A\u4EBA\u8D26\u53F7\uFF0C\u51ED\u636E\u52A0\u5BC6\u4FDD\u5B58\u5728\u7CFB\u7EDF\u94A5\u5319\u4E32\u3002" }), _jsxs("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", "data-testid": "wps-login-btn", disabled: busyAction === 'wps:login_cli', onClick: () => void handleSetupAction('wps', 'login_cli'), style: {
                                                                    border: 'none',
                                                                    background: '#e0522b',
                                                                    color: '#fff',
                                                                    borderRadius: 7,
                                                                    padding: '5px 11px',
                                                                    fontSize: 12,
                                                                    fontWeight: 600,
                                                                    cursor: 'pointer',
                                                                }, children: busyAction === 'wps:login_cli' ? '等待浏览器授权…' : '浏览器登录 WPS' }), _jsx("button", { type: "button", "data-testid": "test-wps-btn", disabled: busyAction === 'wps:test_connection', onClick: () => void handleSetupAction('wps', 'test_connection'), style: {
                                                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                                                    background: 'var(--dsh-surface, #ffffff)',
                                                                    borderRadius: 7,
                                                                    padding: '5px 10px',
                                                                    fontSize: 12,
                                                                    cursor: 'pointer',
                                                                }, children: busyAction === 'wps:test_connection' ? '测试中…' : '测试试拉目录' })] })] })] }))] })), _jsxs("div", { style: { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }, children: [actionResults.wps && (_jsx("div", { "data-testid": "result-wps", style: {
                                            fontSize: 11.8,
                                            padding: '6px 9px',
                                            borderRadius: 7,
                                            background: actionResults.wps.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                                            color: actionResults.wps.ok ? '#0b875b' : '#c92a2a',
                                        }, children: actionResults.wps.message })), _jsx(UpdateStrip, { info: getUpdate('wps'), busy: busyAction === 'wps:upgrade_cli' || busyAction === 'wps:test_connection', onUpgrade: async () => {
                                            await handleSetupAction('wps', 'upgrade_cli');
                                            await refreshUpdates(true);
                                        }, onRefreshSchema: () => void handleSetupAction('wps', 'test_connection') })] })] }), _jsxs("div", { "data-testid": "provider-card-feishu", style: {
                            border: '1px solid var(--dsh-border, #dfe5ee)',
                            borderTop: '3px solid #009c9c',
                            borderRadius: 12,
                            padding: 15,
                            background: 'var(--dsh-surface, #ffffff)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                            minWidth: 0,
                            boxSizing: 'border-box',
                        }, children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, children: [_jsx("strong", { children: "\u98DE\u4E66\u6587\u6863 \u00B7 \u4E2A\u4EBA BYO" }), _jsx("span", { "data-testid": "status-badge-feishu", style: {
                                            background: statusBadgeStyle(feishuStatus?.state, probing).bg,
                                            color: statusBadgeStyle(feishuStatus?.state, probing).fg,
                                            padding: '2px 8px',
                                            borderRadius: 999,
                                            fontSize: 11.5,
                                            fontWeight: 600,
                                        }, children: statusBadgeStyle(feishuStatus?.state, probing).label })] }), _jsxs("div", { style: { fontSize: 12, color: 'var(--dsh-muted, #5d6a7e)', minHeight: 36, lineHeight: 1.5 }, children: ["\u514D\u8425\u4E1A\u6267\u7167 \u00B7 \u4E2A\u4EBA\u81EA\u5EFA\u5E94\u7528 + ", _jsx("code", { children: "user_access_token" }), "\uFF0815 \u5206\u949F\u7F13\u5B58\u9632\u9650\u6D41\uFF09"] }), isInitialProbing ? (_jsx(ProbingProviderPanel, { provider: "feishu", accentColor: "#009c9c" })) : feishuStatus?.state === 'connected' ? (_jsx(ConnectedProviderPanel, { provider: "feishu", details: [
                                    { label: '接入方式', value: feishuStatus.transport || 'lark-cli (user_access_token)' },
                                    { label: '个人账号', value: feishuStatus.accountLabel || '飞书个人账号 (BYO)' },
                                    {
                                        label: 'App ID',
                                        value: settings?.feishu.maskedAppId || '已安全保存在本地（0600）',
                                    },
                                    { label: '知识库 Wiki', value: settings?.feishu.enableWiki ? '已启用' : '未启用' },
                                    ...(feishuStatus.quotaHint ? [{ label: '月度额度', value: feishuStatus.quotaHint }] : []),
                                ], testing: busyAction === 'feishu:test_connection', clearing: busyAction === 'feishu:clear_config', onTest: () => void handleSetupAction('feishu', 'test_connection'), onClear: () => void handleSetupAction('feishu', 'clear_config') })) : (_jsxs(_Fragment, { children: [_jsx(SetupMethodTabs, { provider: "feishu", mode: setupModes.feishu, accentColor: "#009c9c", onChange: (mode) => setProviderMode('feishu', mode) }), setupModes.feishu === 'ai' ? (_jsx(AiGuidedSetupPanel, { provider: "feishu", accent: "linear-gradient(90deg, #009c9c, #0b875b)", softBg: "rgba(0, 156, 156, 0.05)", borderColor: "rgba(0, 156, 156, 0.22)", steps: [
                                            '打开飞书开放平台：先确认处于免费「企业/团队」身份（免营业执照），再建自建应用并开通 drive:drive:readonly',
                                            '自动保存 App 凭证（0600）、安装 lark-cli 并仅申请最小只读权限完成 OAuth 授权',
                                            '自动试拉个人飞书云文档根目录并验证可被 # 检索',
                                        ], busy: busyAction === 'feishu:ai_setup', testing: busyAction === 'feishu:test_connection', onStartAi: () => void handleStartGuidedSetup('feishu'), onTest: () => void handleSetupAction('feishu', 'test_connection') })) : (_jsxs("div", { "data-testid": "manual-panel-feishu", style: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, minHeight: 278 }, children: [_jsxs(StepRow, { index: 1, done: Boolean(settings?.feishu.hasAppId && settings?.feishu.hasAppSecret), title: "\u521B\u5EFA\u4E2A\u4EBA\u81EA\u5EFA\u5E94\u7528\u5E76\u914D\u56DE\u8C03\u4E0E\u6743\u9650", children: [_jsxs("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }, children: [_jsx("a", { href: "https://open.feishu.cn/app", target: "_blank", rel: "noopener noreferrer", style: {
                                                                    background: '#009c9c',
                                                                    color: '#fff',
                                                                    borderRadius: 6,
                                                                    padding: '3px 9px',
                                                                    fontSize: 11.5,
                                                                    fontWeight: 600,
                                                                    textDecoration: 'none',
                                                                }, children: "\u6253\u5F00\u98DE\u4E66\u5F00\u653E\u5E73\u53F0 \u2197" }), _jsxs("span", { style: { color: 'var(--dsh-muted, #5d6a7e)' }, children: ["\u8BF7\u5148\u5207\u6362\u5230\u514D\u8D39\u300C\u4F01\u4E1A/\u56E2\u961F\u300D\u8EAB\u4EFD\uFF08\u7EAF\u4E2A\u4EBA\u7248\u4F1A\u88AB 21001 \u7B56\u7565\u62E6\u622A\uFF09\uFF0C\u5F00\u901A", ' ', _jsx("code", { children: "drive:drive:readonly" }), " \u5E76\u53D1\u5E03\u7248\u672C"] })] }), _jsx("div", { children: "\u5B89\u5168\u8BBE\u7F6E \u2192 \u91CD\u5B9A\u5411 URL\uFF1A" }), _jsx(CopyLine, { text: LARK_REDIRECT_URI, id: "feishu-redirect", copiedKey: copiedKey, onCopy: handleCopy }), _jsx("input", { type: "text", "data-testid": "feishu-appid-input", value: feishuAppId, placeholder: settings?.feishu.hasAppId ? `App ID (${settings.feishu.maskedAppId})` : '填入 App ID (cli_xxxx)', onChange: (e) => setFeishuAppId(e.target.value), style: {
                                                            width: '100%',
                                                            boxSizing: 'border-box',
                                                            padding: '5px 8px',
                                                            borderRadius: 7,
                                                            border: '1px solid var(--dsh-border, #c9d2e0)',
                                                        } }), _jsx("input", { type: "password", "data-testid": "feishu-secret-input", value: feishuAppSecret, placeholder: settings?.feishu.hasAppSecret ? `App Secret (${settings.feishu.maskedAppSecret})` : '填入 App Secret', onChange: (e) => setFeishuAppSecret(e.target.value), style: {
                                                            width: '100%',
                                                            boxSizing: 'border-box',
                                                            padding: '5px 8px',
                                                            borderRadius: 7,
                                                            border: '1px solid var(--dsh-border, #c9d2e0)',
                                                        } }), _jsxs("label", { style: { fontSize: 11.5 }, children: [_jsx("input", { type: "checkbox", checked: feishuEnableWiki, onChange: (e) => setFeishuEnableWiki(e.target.checked) }), ' ', "\u540C\u65F6\u6D4F\u89C8\u77E5\u8BC6\u5E93 Wiki\uFF08\u9700 ", _jsx("code", { children: "wiki:wiki:readonly" }), "\uFF09"] }), _jsx("button", { type: "button", "data-testid": "save-feishu-btn", onClick: async () => {
                                                            await props.api.saveCloudocSettings({
                                                                feishu: {
                                                                    transport: feishuTransport,
                                                                    enableWiki: feishuEnableWiki,
                                                                    ...(feishuAppId ? { appId: feishuAppId } : {}),
                                                                    ...(feishuAppSecret ? { appSecret: feishuAppSecret } : {}),
                                                                },
                                                            });
                                                            setFeishuAppId('');
                                                            setFeishuAppSecret('');
                                                            setNotice('飞书 App 凭证已安全保存（0600）');
                                                            await refreshAll(true);
                                                        }, style: {
                                                            alignSelf: 'flex-start',
                                                            border: 'none',
                                                            background: '#009c9c',
                                                            color: '#fff',
                                                            borderRadius: 7,
                                                            padding: '5px 11px',
                                                            fontSize: 12,
                                                            fontWeight: 600,
                                                            cursor: 'pointer',
                                                        }, children: "\u4FDD\u5B58 App \u51ED\u8BC1" })] }), _jsxs(StepRow, { index: 2, done: false, title: "\u5B89\u88C5 lark-cli \u5E76\u6388\u6743\u4E2A\u4EBA\u8EAB\u4EFD", children: [_jsx(CommandInstallLine, { text: LARK_CLI_INSTALL_CMD, testId: "install-feishu-cli-btn", busy: busyAction === 'feishu:install_cli', accent: "#009c9c", onInstall: () => void handleSetupAction('feishu', 'install_cli') }), _jsxs("div", { style: { display: 'flex', gap: 6, flexWrap: 'wrap' }, children: [_jsx("button", { type: "button", "data-testid": "feishu-login-btn", disabled: busyAction === 'feishu:login_cli', onClick: () => void handleSetupAction('feishu', 'login_cli'), style: {
                                                                    border: 'none',
                                                                    background: '#009c9c',
                                                                    color: '#fff',
                                                                    borderRadius: 7,
                                                                    padding: '5px 11px',
                                                                    fontSize: 12,
                                                                    fontWeight: 600,
                                                                    cursor: 'pointer',
                                                                }, children: busyAction === 'feishu:login_cli' ? '等待浏览器授权…' : '浏览器登录飞书' }), _jsx("button", { type: "button", "data-testid": "test-feishu-btn", disabled: busyAction === 'feishu:test_connection', onClick: () => void handleSetupAction('feishu', 'test_connection'), style: {
                                                                    border: '1px solid var(--dsh-border, #c9d2e0)',
                                                                    background: 'var(--dsh-surface, #ffffff)',
                                                                    borderRadius: 7,
                                                                    padding: '5px 10px',
                                                                    fontSize: 12,
                                                                    cursor: 'pointer',
                                                                }, children: busyAction === 'feishu:test_connection' ? '测试中…' : '测试试拉目录' })] })] })] }))] })), _jsxs("div", { style: { marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }, children: [actionResults.feishu && (_jsx("div", { "data-testid": "result-feishu", style: {
                                            fontSize: 11.8,
                                            padding: '6px 9px',
                                            borderRadius: 7,
                                            background: actionResults.feishu.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                                            color: actionResults.feishu.ok ? '#0b875b' : '#c92a2a',
                                        }, children: actionResults.feishu.message })), _jsx(UpdateStrip, { info: getUpdate('feishu'), busy: busyAction === 'feishu:upgrade_cli' || busyAction === 'feishu:test_connection', onUpgrade: async () => {
                                            await handleSetupAction('feishu', 'upgrade_cli');
                                            await refreshUpdates(true);
                                        }, onRefreshSchema: () => void handleSetupAction('feishu', 'test_connection') })] })] })] }), settings && (_jsxs("div", { "data-testid": "cloudoc-global-settings", style: {
                    border: '1px solid var(--dsh-border, #dfe5ee)',
                    borderRadius: 12,
                    background: 'var(--dsh-surface, #ffffff)',
                    overflow: 'hidden',
                }, children: [_jsxs("div", { style: {
                            padding: '11px 16px',
                            borderBottom: '1px solid var(--dsh-border, #edf1f7)',
                            display: 'flex',
                            alignItems: 'baseline',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                        }, children: [_jsx("strong", { style: { fontSize: 13.5, color: 'var(--dsh-fg, #0f172a)' }, children: "\u504F\u597D\u8BBE\u7F6E" }), _jsxs("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #64748b)' }, children: ["\u63A7\u5236\u8F93\u5165\u6846 ", _jsx("code", { children: "#" }), " \u5524\u8D77\u3001\u7248\u672C\u68C0\u6D4B\u4E0E\u7F13\u5B58\u7B56\u7565"] })] }), _jsxs("div", { style: {
                            display: 'grid',
                            gridTemplateColumns: viewportWidth >= 760 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
                            gap: 12,
                            padding: 14,
                        }, children: [_jsxs("label", { style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    padding: '10px 12px',
                                    borderRadius: 9,
                                    background: 'var(--dsh-surface-2, #f8fafc)',
                                    border: '1px solid var(--dsh-border, #e6ecf4)',
                                    cursor: 'pointer',
                                }, children: [_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }, children: [_jsx("span", { style: { fontSize: 12.8, fontWeight: 600, color: 'var(--dsh-fg, #0f172a)' }, children: t('showComposerBar') }), _jsxs("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #64748b)' }, children: ["\u5728\u5BF9\u8BDD\u8F93\u5165\u6846\u952E\u5165 ", _jsx("code", { children: "#" }), " \u65F6\u5F39\u51FA\u4E91\u6587\u6863\u68C0\u7D22\u6D6E\u5C42"] })] }), _jsx(ToggleSwitch, { testId: "toggle-composer-bar", checked: settings.showComposerBar, onChange: (checked) => void handleSaveGlobal({ showComposerBar: checked }) })] }), _jsxs("label", { style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    padding: '10px 12px',
                                    borderRadius: 9,
                                    background: 'var(--dsh-surface-2, #f8fafc)',
                                    border: '1px solid var(--dsh-border, #e6ecf4)',
                                    cursor: 'pointer',
                                }, children: [_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }, children: [_jsx("span", { style: { fontSize: 12.8, fontWeight: 600, color: 'var(--dsh-fg, #0f172a)' }, children: "\u81EA\u52A8\u68C0\u6D4B CLI / MCP \u66F4\u65B0" }), _jsx("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #64748b)' }, children: "\u6BCF 24 \u5C0F\u65F6\u9759\u9ED8\u68C0\u67E5\u5404\u5E73\u53F0\u5DE5\u5177\u7248\u672C\u4E0E\u80FD\u529B\u53D8\u66F4" })] }), _jsx(ToggleSwitch, { testId: "toggle-auto-check-updates", checked: settings.autoCheckUpdates, onChange: (checked) => void handleSaveGlobal({ autoCheckUpdates: checked }) })] }), _jsxs("label", { style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    padding: '10px 12px',
                                    borderRadius: 9,
                                    background: 'var(--dsh-surface-2, #f8fafc)',
                                    border: '1px solid var(--dsh-border, #e6ecf4)',
                                }, children: [_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }, children: [_jsx("span", { style: { fontSize: 12.8, fontWeight: 600, color: 'var(--dsh-fg, #0f172a)' }, children: t('cacheTtlLabel') }), _jsx("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #64748b)' }, children: "\u7F13\u5B58\u4E91\u7AEF\u76EE\u5F55\u5217\u8868\uFF0C\u964D\u4F4E\u63A5\u53E3\u9891\u6B21\u4E0E\u9650\u6D41\u98CE\u9669" })] }), _jsxs("select", { "data-testid": "select-cache-ttl", value: settings.cacheTtlMinutes, onChange: (e) => void handleSaveGlobal({ cacheTtlMinutes: Number(e.target.value) }), style: {
                                            padding: '5px 10px',
                                            borderRadius: 7,
                                            border: '1px solid var(--dsh-border, #cbd5e1)',
                                            background: 'var(--dsh-surface, #ffffff)',
                                            color: 'var(--dsh-fg, #0f172a)',
                                            fontSize: 12,
                                            fontWeight: 500,
                                            cursor: 'pointer',
                                            flexShrink: 0,
                                        }, children: [_jsx("option", { value: 1, children: "1 \u5206\u949F" }), _jsx("option", { value: 5, children: "5 \u5206\u949F\uFF08\u63A8\u8350\uFF09" }), _jsx("option", { value: 15, children: "15 \u5206\u949F\uFF08\u7701\u6D41\uFF09" })] })] }), _jsxs("label", { style: {
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    padding: '10px 12px',
                                    borderRadius: 9,
                                    background: 'var(--dsh-surface-2, #f8fafc)',
                                    border: '1px solid var(--dsh-border, #e6ecf4)',
                                }, children: [_jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }, children: [_jsx("span", { style: { fontSize: 12.8, fontWeight: 600, color: 'var(--dsh-fg, #0f172a)' }, children: t('maxCharsLabel') }), _jsx("span", { style: { fontSize: 11.5, color: 'var(--dsh-muted, #64748b)' }, children: "\u5355\u7BC7\u4E91\u6587\u6863\u6309\u9700\u8BFB\u5165\u4E0A\u4E0B\u6587\u7684\u6700\u5927\u5B57\u7B26\u6570" })] }), _jsxs("select", { "data-testid": "select-max-chars", value: settings.maxContentChars, onChange: (e) => void handleSaveGlobal({ maxContentChars: Number(e.target.value) }), style: {
                                            padding: '5px 10px',
                                            borderRadius: 7,
                                            border: '1px solid var(--dsh-border, #cbd5e1)',
                                            background: 'var(--dsh-surface, #ffffff)',
                                            color: 'var(--dsh-fg, #0f172a)',
                                            fontSize: 12,
                                            fontWeight: 500,
                                            cursor: 'pointer',
                                            flexShrink: 0,
                                        }, children: [_jsx("option", { value: 6000, children: "6,000 \u5B57\u7B26" }), _jsx("option", { value: 12000, children: "12,000 \u5B57\u7B26" }), _jsx("option", { value: 24000, children: "24,000 \u5B57\u7B26" })] })] })] })] }))] }));
}
//# sourceMappingURL=CloudocSettingsPage.js.map