import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from 'react'
import type {
  CloudocProbeReport,
  CloudocProviderId,
  CloudocProviderStatus,
  CloudocPublicSettings,
  CloudocSetupAction,
  CloudocSetupActionResult,
  CloudocUpdateInfo,
  CloudocUpdateReport,
  FeishuTransportMode,
} from '../shared/protocol.js'
import { defaultTranslator, type Translator } from './i18n.js'
import type { CloudocApi } from './remote.js'
import { buildGuidedSetupPrompt } from './setup-prompts.js'

export interface GuidedSetupLaunchResult {
  ok: boolean
  mode: 'submitted' | 'prefilled' | 'clipboard'
  message: string
}

export interface CloudocSettingsPageProps {
  api: CloudocApi
  t?: Translator
  onStartGuidedSetup?: (
    provider: CloudocProviderId,
    statusLabel?: string,
  ) => Promise<GuidedSetupLaunchResult> | GuidedSetupLaunchResult | void
}

const KDOCS_INSTALL_CMD =
  'curl -fsSL https://raw.githubusercontent.com/kdocs-app/kdocs-skill/master/scripts/setup.sh -o /tmp/setup.sh && bash /tmp/setup.sh'
const LARK_CLI_INSTALL_CMD = 'npm install -g @larksuite/cli@latest'
const DWS_CLI_INSTALL_CMD = 'npm install -g dingtalk-workspace-cli@latest'
const LARK_REDIRECT_URI = 'http://localhost:3000/callback'

function statusBadgeStyle(
  state?: CloudocProviderStatus['state'],
  probing?: boolean,
): { bg: string; fg: string; label: string } {
  if (probing) {
    return { bg: 'rgba(59, 91, 219, 0.12)', fg: '#3b5bdb', label: '◌ 探测中…' }
  }
  switch (state) {
    case 'connected':
      return { bg: 'rgba(11, 135, 91, 0.14)', fg: '#0b875b', label: '● 已连接' }
    case 'missing_cli':
      return { bg: 'rgba(180, 105, 14, 0.14)', fg: '#b4690e', label: '● 缺少 CLI' }
    case 'unauthenticated':
      return { bg: 'rgba(201, 42, 42, 0.14)', fg: '#c92a2a', label: '● 待登录 / Token 失效' }
    case 'rate_limited':
      return { bg: 'rgba(180, 105, 14, 0.14)', fg: '#b4690e', label: '● 限流中' }
    case 'error':
      return { bg: 'rgba(201, 42, 42, 0.14)', fg: '#c92a2a', label: '● 连接异常' }
    case 'unconfigured':
    default:
      return { bg: 'rgba(100, 116, 139, 0.14)', fg: '#5d6a7e', label: '● 未配置' }
  }
}

function StepRow(props: {
  index: number
  done: boolean
  title: string
  children: ReactNode
}): ReactElement {
  return (
    <div
      style={{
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
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 700, minWidth: 0 }}>
        <span
          style={{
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
          }}
        >
          {props.done ? '✓' : props.index}
        </span>
        <span style={{ minWidth: 0 }}>{props.title}</span>
      </div>
      <div style={{ paddingLeft: 26, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
        {props.children}
      </div>
    </div>
  )
}

function CopyLine(props: {
  text: string
  copiedKey: string | null
  id: string
  onCopy: (id: string, text: string) => void
}): ReactElement {
  const isCopied = props.copiedKey === props.id
  return (
    <div
      style={{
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
      }}
    >
      <span
        title={props.text}
        style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}
      >
        {props.text}
      </span>
      <button
        type="button"
        data-testid={`copy-${props.id}`}
        onClick={() => props.onCopy(props.id, props.text)}
        style={{
          border: '1px solid var(--dsh-border, #c9d2e0)',
          background: isCopied ? '#0b875b' : 'var(--dsh-surface, #ffffff)',
          color: isCopied ? '#ffffff' : 'inherit',
          borderRadius: 5,
          padding: '2px 7px',
          fontSize: 11,
          fontWeight: 600,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        {isCopied ? '已复制 ✓' : '复制'}
      </button>
    </div>
  )
}

function CommandInstallLine(props: {
  text: string
  testId: string
  busy: boolean
  accent: string
  onInstall: () => void
}): ReactElement {
  return (
    <div
      style={{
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
      }}
    >
      <span
        title={props.text}
        style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}
      >
        {props.text}
      </span>
      <button
        type="button"
        data-testid={props.testId}
        disabled={props.busy}
        onClick={props.onInstall}
        style={{
          border: 'none',
          background: props.accent,
          color: '#ffffff',
          borderRadius: 5,
          padding: '3px 9px',
          fontSize: 11,
          fontWeight: 600,
          cursor: props.busy ? 'wait' : 'pointer',
          flexShrink: 0,
        }}
      >
        {props.busy ? '安装中…' : '安装'}
      </button>
    </div>
  )
}

function UpdateStrip(props: {
  info?: CloudocUpdateInfo
  busy: boolean
  onUpgrade: () => void
  onRefreshSchema: () => void
}): ReactElement | null {
  const { info } = props
  if (!info) return null

  const isUpdate = info.hasUpdate || info.status === 'update_available' || info.status === 'schema_changed'
  const isOk = info.status === 'up_to_date'

  return (
    <div
      data-testid={`update-strip-${info.provider}`}
      style={{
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
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <span style={{ fontWeight: 600 }}>
          {isUpdate ? '⬆ ' : isOk ? '✓ ' : 'ℹ '}
          {info.target}
          {info.currentVersion ? ` (${info.currentVersion})` : ''}
        </span>
        {info.message && (
          <div style={{ fontSize: 11, opacity: 0.9, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
            {info.message}
          </div>
        )}
      </div>
      {info.status === 'update_available' && info.canAutoUpgrade && (
        <button
          type="button"
          data-testid={`upgrade-${info.provider}-btn`}
          disabled={props.busy}
          onClick={props.onUpgrade}
          style={{
            border: 'none',
            background: '#3b5bdb',
            color: '#fff',
            borderRadius: 6,
            padding: '3px 9px',
            fontSize: 11.2,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {props.busy ? '升级中…' : '一键升级'}
        </button>
      )}
      {info.status === 'schema_changed' && (
        <button
          type="button"
          data-testid={`refresh-schema-${info.provider}-btn`}
          disabled={props.busy}
          onClick={props.onRefreshSchema}
          style={{
            border: '1px solid rgba(59, 91, 219, 0.35)',
            background: '#fff',
            color: '#2646b8',
            borderRadius: 6,
            padding: '3px 8px',
            fontSize: 11.2,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          刷新能力
        </button>
      )}
    </div>
  )
}

type SetupMethod = 'ai' | 'manual'

function SetupMethodTabs(props: {
  provider: CloudocProviderId
  mode: SetupMethod
  accentColor: string
  onChange: (mode: SetupMethod) => void
}): ReactElement {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--dsh-muted, #64748b)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>配置方式（二选一）</span>
      </div>
      <div
        role="tablist"
        aria-label="选择配置方式"
        data-testid={`setup-mode-tabs-${props.provider}`}
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 4,
          padding: 3,
          borderRadius: 9,
          background: 'var(--dsh-surface-3, #eef2f7)',
          border: '1px solid var(--dsh-border, #dfe5ee)',
          minWidth: 0,
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={props.mode === 'ai'}
          data-testid={`mode-ai-${props.provider}`}
          onClick={() => props.onChange('ai')}
          style={{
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
          }}
        >
          <span>✨ AI 引导</span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              padding: '1px 5px',
              borderRadius: 999,
              flexShrink: 0,
              background: props.mode === 'ai' ? `${props.accentColor}1a` : 'rgba(100, 116, 139, 0.14)',
              color: props.mode === 'ai' ? props.accentColor : 'var(--dsh-muted, #5d6a7e)',
            }}
          >
            推荐
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={props.mode === 'manual'}
          data-testid={`mode-manual-${props.provider}`}
          onClick={() => props.onChange('manual')}
          style={{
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
          }}
        >
          🛠️ 手动配置
        </button>
      </div>
    </div>
  )
}

function AiGuidedSetupPanel(props: {
  provider: CloudocProviderId
  accent: string
  softBg: string
  borderColor: string
  steps: string[]
  busy: boolean
  testing: boolean
  extraAction?: ReactNode
  onStartAi: () => void
  onTest: () => void
}): ReactElement {
  return (
    <div
      data-testid={`ai-panel-${props.provider}`}
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 8,
        boxSizing: 'border-box',
        padding: '10px 11px',
        borderRadius: 9,
        background: props.softBg,
        border: `1px solid ${props.borderColor}`,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 11.8, fontWeight: 600, color: 'var(--dsh-fg, #1e293b)' }}>
          AI 将在对话中自动带你完成以下流程：
        </div>
        <ol
          style={{
            margin: 0,
            paddingLeft: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontSize: 11.5,
            color: 'var(--dsh-muted, #475569)',
            lineHeight: 1.45,
          }}
        >
          {props.steps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button
          type="button"
          data-testid={`ai-setup-${props.provider}-btn`}
          disabled={props.busy}
          onClick={props.onStartAi}
          style={{
            width: '100%',
            border: 'none',
            background: props.accent,
            color: '#ffffff',
            borderRadius: 7,
            padding: '7px 10px',
            fontSize: 12,
            fontWeight: 700,
            cursor: props.busy ? 'wait' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
          }}
        >
          <span>✨</span>
          <span>{props.busy ? '正在拉起 AI 引导对话…' : 'AI 一键引导配置'}</span>
        </button>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid={`ai-test-${props.provider}-btn`}
            disabled={props.testing}
            onClick={props.onTest}
            style={{
              border: '1px solid var(--dsh-border, #c9d2e0)',
              background: 'var(--dsh-surface, #ffffff)',
              borderRadius: 7,
              padding: '4px 8px',
              fontSize: 11.5,
              cursor: 'pointer',
            }}
          >
            {props.testing ? '测试中…' : '测试试拉目录'}
          </button>
          {props.extraAction}
        </div>
      </div>
    </div>
  )
}

function ProbingProviderPanel(props: {
  provider: CloudocProviderId
  accentColor: string
}): ReactElement {
  return (
    <div
      data-testid={`probing-panel-${props.provider}`}
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        minHeight: 190,
        boxSizing: 'border-box',
        padding: '16px 12px',
        borderRadius: 9,
        background: 'var(--dsh-surface-2, #f8fafc)',
        border: '1px dashed var(--dsh-border, #d8e0ec)',
        textAlign: 'center',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 22,
          height: 22,
          borderRadius: '50%',
          border: `2.5px solid ${props.accentColor}30`,
          borderTopColor: props.accentColor,
          animation: 'cloudoc-spin 0.8s linear infinite',
          display: 'inline-block',
        }}
      />
      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--dsh-fg, #0f172a)' }}>
        正在探测连接状态…
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--dsh-muted, #64748b)', lineHeight: 1.45 }}>
        正在检查本地凭据与云端连通性，请稍候
      </div>
    </div>
  )
}

function ConnectedProviderPanel(props: {
  provider: CloudocProviderId
  details: Array<{ label: string; value: string }>
  testing: boolean
  clearing: boolean
  onTest: () => void
  onClear: () => void
}): ReactElement {
  return (
    <div
      data-testid={`connected-panel-${props.provider}`}
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 8,
        boxSizing: 'border-box',
        padding: '10px 11px',
        borderRadius: 9,
        background: 'rgba(11, 135, 91, 0.05)',
        border: '1px solid rgba(11, 135, 91, 0.25)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: '#0b875b',
            fontSize: 12.2,
            fontWeight: 700,
          }}
        >
          <span
            style={{
              width: 18,
              height: 18,
              borderRadius: '50%',
              background: '#0b875b',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 10.5,
              flexShrink: 0,
            }}
          >
            ✓
          </span>
          <span>已完成配置并连接成功</span>
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--dsh-muted, #475569)', lineHeight: 1.4 }}>
          在对话框中输入 <code>#</code> 即可检索和引用该平台云文档。
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            padding: '7px 9px',
            borderRadius: 7,
            background: 'var(--dsh-surface, #ffffff)',
            border: '1px solid var(--dsh-border, #e2e8f0)',
            fontSize: 11.5,
          }}
        >
          {props.details.map((row) => (
            <div
              key={row.label}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                minWidth: 0,
              }}
            >
              <span style={{ color: 'var(--dsh-muted, #64748b)', flexShrink: 0 }}>{row.label}</span>
              <span
                title={row.value}
                style={{
                  color: 'var(--dsh-fg, #0f172a)',
                  fontWeight: 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                }}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-testid={`test-${props.provider}-btn`}
          disabled={props.testing || props.clearing}
          onClick={props.onTest}
          style={{
            flex: 1,
            border: '1px solid var(--dsh-border, #cbd5e1)',
            background: 'var(--dsh-surface, #ffffff)',
            color: 'var(--dsh-fg, #0f172a)',
            borderRadius: 7,
            padding: '5px 8px',
            fontSize: 11.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            cursor: props.testing ? 'wait' : 'pointer',
          }}
        >
          {props.testing ? '测试中…' : '测试试拉目录'}
        </button>
        <button
          type="button"
          data-testid={`clear-${props.provider}-btn`}
          disabled={props.clearing || props.testing}
          onClick={props.onClear}
          style={{
            flex: 1,
            border: '1px solid rgba(201, 42, 42, 0.35)',
            background: 'rgba(201, 42, 42, 0.06)',
            color: '#c92a2a',
            borderRadius: 7,
            padding: '5px 8px',
            fontSize: 11.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            cursor: props.clearing ? 'wait' : 'pointer',
          }}
        >
          {props.clearing ? '清除中…' : '清除配置并重配'}
        </button>
      </div>
    </div>
  )
}

export function CloudocSettingsPage(props: CloudocSettingsPageProps): ReactElement {
  const t = props.t ?? defaultTranslator
  const [settings, setSettings] = useState<CloudocPublicSettings | null>(null)
  const [probeReport, setProbeReport] = useState<CloudocProbeReport | null>(null)
  const [updateReport, setUpdateReport] = useState<CloudocUpdateReport | null>(null)
  const [probing, setProbing] = useState(true)
  const [initialLoadDone, setInitialLoadDone] = useState(false)
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<string>('')
  const [actionResults, setActionResults] = useState<Partial<Record<CloudocProviderId, CloudocSetupActionResult>>>({})

  const [qqToken, setQqToken] = useState('')
  const [feishuTransport, setFeishuTransport] = useState<FeishuTransportMode>('cli')
  const [feishuAppId, setFeishuAppId] = useState('')
  const [feishuAppSecret, setFeishuAppSecret] = useState('')
  const [feishuEnableWiki, setFeishuEnableWiki] = useState(true)
  const [dingtalkProfile, setDingtalkProfile] = useState('')
  const [dingtalkEnableWiki, setDingtalkEnableWiki] = useState(true)
  const [setupModes, setSetupModes] = useState<Record<CloudocProviderId, SetupMethod>>({
    qqdocs: 'ai',
    wps: 'ai',
    feishu: 'ai',
    dingtalk: 'ai',
  })
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200,
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const setProviderMode = (provider: CloudocProviderId, mode: SetupMethod) => {
    setSetupModes((prev) => ({ ...prev, [provider]: mode }))
  }

  const refreshAll = useCallback(
    async (forceProbe: boolean) => {
      setProbing(true)
      try {
        const [cfgRes, probeRes] = await Promise.allSettled([
          props.api.getCloudocSettings(),
          props.api.probeProviders(forceProbe),
        ])
        if (cfgRes.status === 'fulfilled') {
          setSettings(cfgRes.value)
          setFeishuTransport(cfgRes.value.feishu.transport)
          setFeishuEnableWiki(cfgRes.value.feishu.enableWiki)
          setDingtalkProfile(cfgRes.value.dingtalk?.profile ?? '')
          setDingtalkEnableWiki(cfgRes.value.dingtalk?.enableWiki ?? true)
        }
        if (probeRes.status === 'fulfilled') {
          setProbeReport(probeRes.value)
        } else if (cfgRes.status === 'rejected') {
          setNotice(`状态探测失败：${probeRes.reason instanceof Error ? probeRes.reason.message : String(probeRes.reason)}`)
        }
      } finally {
        setProbing(false)
        setInitialLoadDone(true)
      }
    },
    [props.api],
  )

  const refreshUpdates = useCallback(
    async (force: boolean) => {
      setCheckingUpdates(true)
      try {
        const report = await props.api.checkCloudocUpdates(force)
        setUpdateReport(report)
        if (force) {
          const count = report.updates.filter((u) => u.hasUpdate).length
          setNotice(count > 0 ? `检测完成：发现 ${count} 项 CLI / MCP 更新` : '检测完成：所有平台 CLI / MCP 均为最新')
        }
      } catch {
        // Non-fatal
      } finally {
        setCheckingUpdates(false)
      }
    },
    [props.api],
  )

  useEffect(() => {
    void refreshAll(false).then(() => {
      void refreshUpdates(false)
    })
  }, [refreshAll, refreshUpdates])

  const getStatus = (id: CloudocProviderId): CloudocProviderStatus | undefined =>
    probeReport?.providers.find((p) => p.provider === id)

  const getUpdate = (id: CloudocProviderId): CloudocUpdateInfo | undefined =>
    updateReport?.updates.find((u) => u.provider === id)

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {})
    setCopiedKey(id)
    setTimeout(() => setCopiedKey((prev) => (prev === id ? null : prev)), 1500)
  }

  const handleSetupAction = async (provider: CloudocProviderId, action: CloudocSetupAction) => {
    const busyKey = `${provider}:${action}`
    setBusyAction(busyKey)
    try {
      const result = await props.api.runCloudocSetupAction({ provider, action })
      setActionResults((prev) => ({ ...prev, [provider]: result }))
      setNotice(result.message)
      if (result.status) {
        setProbeReport((prev) => {
          const nextStatus = result.status!
          if (!prev) {
            return { providers: [nextStatus], cacheEntries: 0, checkedAt: Date.now() }
          }
          const exists = prev.providers.some((p) => p.provider === nextStatus.provider)
          return {
            ...prev,
            providers: exists
              ? prev.providers.map((p) => (p.provider === nextStatus.provider ? nextStatus : p))
              : [...prev.providers, nextStatus],
            checkedAt: Date.now(),
          }
        })
      }
      await refreshAll(false)
      if (action === 'clear_config' || action === 'login_cli' || action === 'logout_cli') {
        void refreshUpdates(true)
      }
    } finally {
      setBusyAction(null)
    }
  }

  const handleStartGuidedSetup = async (provider: CloudocProviderId) => {
    const busyKey = `${provider}:ai_setup`
    setBusyAction(busyKey)
    try {
      const statusLabel = statusBadgeStyle(getStatus(provider)?.state).label
      if (props.onStartGuidedSetup) {
        const res = await props.onStartGuidedSetup(provider, statusLabel)
        if (res && typeof res === 'object' && 'message' in res && res.message) {
          setNotice(res.message)
        } else {
          setNotice('已发起 AI 一键引导配置，请在对话窗口按提示逐步完成。')
        }
        return
      }
      // Standalone fallback when mounted without DSH host callback
      const prompt = buildGuidedSetupPrompt(provider, { statusLabel })
      try {
        await navigator.clipboard?.writeText(prompt)
      } catch {
        // Ignore clipboard rejection
      }
      setNotice('已复制 AI 引导配置提示词，请粘贴到 DeepSeek 对话框中发送即可开始。')
    } finally {
      setBusyAction(null)
    }
  }

  const handleClearCache = async () => {
    const res = await props.api.clearCloudocCache()
    setNotice(`已清理 ${res.cleared} 条缓存`)
    await refreshAll(false)
  }

  const lockedCardHeight = viewportWidth >= 1340 ? 495 : viewportWidth >= 900 ? 375 : undefined
  const qqStatus = getStatus('qqdocs')
  const wpsStatus = getStatus('wps')
  const feishuStatus = getStatus('feishu')
  const dingtalkStatus = getStatus('dingtalk')
  const availableUpdatesCount = (updateReport?.updates ?? []).filter((u) => u.hasUpdate).length
  const isInitialProbing = !initialLoadDone && probeReport === null

  const connectedCount = [qqStatus, wpsStatus, feishuStatus, dingtalkStatus].filter(
    (s) => s?.state === 'connected',
  ).length
  const wpsCliInstalled =
    wpsStatus?.state !== 'missing_cli' &&
    Boolean(wpsStatus?.cliVersion || wpsStatus?.state === 'connected' || wpsStatus?.state === 'unauthenticated')
  const dingtalkCliInstalled =
    dingtalkStatus?.state !== 'missing_cli' &&
    Boolean(
      dingtalkStatus?.cliVersion ||
        dingtalkStatus?.state === 'connected' ||
        dingtalkStatus?.state === 'unauthenticated' ||
        dingtalkStatus?.state === 'error',
    )
  const dingtalkProfiles = dingtalkStatus?.profiles ?? []

  const handleDingtalkProfileChange = async (nextProfile: string) => {
    setDingtalkProfile(nextProfile)
    setBusyAction('dingtalk:save_profile')
    try {
      await props.api.saveCloudocSettings({ dingtalk: { profile: nextProfile } })
      setNotice(
        nextProfile
          ? `已切换钉钉企业 Profile 为 ${nextProfile}（不影响终端默认 dws Profile）`
          : '已切换为跟随当前终端默认 dws 企业 Profile',
      )
      await refreshAll(true)
    } finally {
      setBusyAction(null)
    }
  }

  const handleDingtalkWikiToggle = async (checked: boolean) => {
    setDingtalkEnableWiki(checked)
    await props.api.saveCloudocSettings({ dingtalk: { enableWiki: checked } })
    setNotice(checked ? '已开启钉钉个人知识库浏览' : '已关闭钉钉个人知识库浏览')
    await refreshAll(false)
  }

  return (
    <div
      data-testid="cloudoc-settings-scroll"
      style={{
        flex: '1 1 auto',
        width: '100%',
        height: '100%',
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        scrollbarGutter: 'stable',
      }}
    >
      <div
        data-testid="cloudoc-settings-page"
        style={{
          padding: '14px 18px 20px',
          maxWidth: viewportWidth >= 1340 ? 1480 : 1120,
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
      <style>{`@keyframes cloudoc-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } } @keyframes cloudoc-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.95; } }`}</style>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{t('title')}</h2>
          <div style={{ fontSize: 12.5, color: 'var(--dsh-muted, #5d6a7e)' }}>{t('subtitle')}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="settings-check-updates"
            disabled={checkingUpdates}
            onClick={() => void refreshUpdates(true)}
            style={{
              border: availableUpdatesCount > 0 ? '1px solid #3b5bdb' : '1px solid var(--dsh-border, #c9d2e0)',
              background: availableUpdatesCount > 0 ? 'rgba(59, 91, 219, 0.1)' : 'var(--dsh-surface, #ffffff)',
              color: availableUpdatesCount > 0 ? '#2646b8' : 'inherit',
              borderRadius: 8,
              padding: '6px 12px',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {checkingUpdates
              ? '检查更新中…'
              : availableUpdatesCount > 0
                ? `检查更新 (${availableUpdatesCount} 项可用)`
                : '检查更新'}
          </button>
          <button
            type="button"
            data-testid="settings-probe-all"
            disabled={probing}
            onClick={() => void refreshAll(true)}
            style={{
              border: '1px solid var(--dsh-border, #c9d2e0)',
              background: 'var(--dsh-surface, #ffffff)',
              borderRadius: 8,
              padding: '6px 12px',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {probing ? '探测中…' : t('probeAll')}
          </button>
          <button
            type="button"
            data-testid="settings-clear-cache"
            onClick={() => void handleClearCache()}
            style={{
              border: '1px solid var(--dsh-border, #c9d2e0)',
              background: 'var(--dsh-surface, #ffffff)',
              borderRadius: 8,
              padding: '6px 12px',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {t('clearCache')} ({probeReport?.cacheEntries ?? 0})
          </button>
        </div>
      </div>

      {/* Connected Progress Bar */}
      <div
        data-testid="setup-progress-bar"
        style={{
          border: '1px solid var(--dsh-border, #dfe5ee)',
          borderRadius: 10,
          padding: '8px 12px',
          background: 'var(--dsh-surface, #ffffff)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 10,
          fontSize: 12,
        }}
      >
        <strong>
          {isInitialProbing
            ? '我的云文档接入进度：正在探测连接状态…'
            : `我的云文档接入进度：${connectedCount} / 4 个平台已连接`}
        </strong>
        <div
          style={{
            flex: 1,
            minWidth: 160,
            height: 8,
            borderRadius: 999,
            background: 'var(--dsh-surface-3, #eef2f7)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: isInitialProbing ? '35%' : `${Math.round((connectedCount / 4) * 100)}%`,
              background: isInitialProbing
                ? 'linear-gradient(90deg, #93c5fd, #3b5bdb)'
                : 'linear-gradient(90deg, #1677ff, #0b875b)',
              animation: isInitialProbing ? 'cloudoc-pulse 1.2s ease-in-out infinite' : undefined,
              transition: 'width 0.2s ease',
            }}
          />
        </div>
        <span style={{ color: 'var(--dsh-muted, #5d6a7e)' }}>
          {probing
            ? '正在检测各平台本地凭据与连通性，请稍候…'
            : (
                <>
                  每个平台均支持「✨ AI 引导」或「手动配置」任选其一，完成后即可在对话中输入 <code>#</code> 使用
                </>
              )}
        </span>
      </div>

      {notice && (
        <div
          data-testid="settings-notice"
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 8,
            background: 'rgba(59, 91, 219, 0.1)',
            color: '#3b5bdb',
            fontSize: 12.5,
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {notice}
        </div>
      )}

      {/* Four Guided Setup Cards: 4-col single row on wide desktop, compact 2x2 on medium, 1-col on narrow */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            viewportWidth >= 1340
              ? 'repeat(4, minmax(0, 1fr))'
              : viewportWidth >= 900
                ? 'repeat(2, minmax(0, 1fr))'
                : 'minmax(0, 1fr)',
          gap: 11,
          marginBottom: 8,
          alignItems: 'stretch',
        }}
      >
        {/* 1. Tencent Docs Guided Card */}
        <div
          data-testid="provider-card-qqdocs"
          style={{
            border: '1px solid var(--dsh-border, #dfe5ee)',
            borderTop: '3px solid #1677ff',
            borderRadius: 11,
            padding: '12px 13px',
            background: 'var(--dsh-surface, #ffffff)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
            ...(lockedCardHeight ? { height: lockedCardHeight } : {}),
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>腾讯文档 · 官方远程 MCP</strong>
            <span
              data-testid="status-badge-qqdocs"
              style={{
                background: statusBadgeStyle(qqStatus?.state, probing).bg,
                color: statusBadgeStyle(qqStatus?.state, probing).fg,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              {statusBadgeStyle(qqStatus?.state, probing).label}
            </span>
          </div>
          <div style={{ fontSize: 11.8, color: 'var(--dsh-muted, #5d6a7e)', lineHeight: 1.4, minHeight: 33 }}>
            免企业 · 免安装 CLI · 免建应用（免费约 2,000 次/天）
          </div>

          {isInitialProbing ? (
            <ProbingProviderPanel provider="qqdocs" accentColor="#1677ff" />
          ) : qqStatus?.state === 'connected' ? (
            <ConnectedProviderPanel
              provider="qqdocs"
              details={[
                { label: '接入方式', value: qqStatus.transport || 'Remote HTTP MCP' },
                { label: '当前能力', value: qqStatus.accountLabel || '腾讯文档个人 MCP' },
                {
                  label: '个人 Token',
                  value: settings?.qqdocs.maskedToken || '已安全保存在本地（0600）',
                },
                ...(qqStatus.quotaHint ? [{ label: '免费额度', value: qqStatus.quotaHint }] : []),
              ]}
              testing={busyAction === 'qqdocs:test_connection'}
              clearing={busyAction === 'qqdocs:clear_config'}
              onTest={() => void handleSetupAction('qqdocs', 'test_connection')}
              onClear={() => void handleSetupAction('qqdocs', 'clear_config')}
            />
          ) : (
            <>
              <SetupMethodTabs
                provider="qqdocs"
                mode={setupModes.qqdocs}
                accentColor="#1677ff"
                onChange={(mode) => setProviderMode('qqdocs', mode)}
              />

              {setupModes.qqdocs === 'ai' ? (
                <AiGuidedSetupPanel
                  provider="qqdocs"
                  accent="linear-gradient(90deg, #1677ff, #3b5bdb)"
              softBg="rgba(22, 119, 255, 0.05)"
              borderColor="rgba(22, 119, 255, 0.22)"
              steps={[
                '打开腾讯文档 MCP 官方授权页，遇 QQ / 微信扫码登录自动暂停等你确认',
                '协助生成并安全写入个人 Token（本地 0600 文件，不回显明文）',
                '自动试拉个人文档根目录并验证可被 # 检索',
              ]}
              busy={busyAction === 'qqdocs:ai_setup'}
              testing={busyAction === 'qqdocs:test_connection'}
              onStartAi={() => void handleStartGuidedSetup('qqdocs')}
              onTest={() => void handleSetupAction('qqdocs', 'test_connection')}
            />
          ) : (
            <div
              data-testid="manual-panel-qqdocs"
              style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1, minHeight: 0, overflowY: 'auto' }}
            >
              <StepRow index={1} done={Boolean(settings?.qqdocs.hasToken)} title="获取个人 MCP Token">
                <div>用个人 QQ / 微信打开官方授权页生成并复制 Token：</div>
                <a
                  href="https://docs.qq.com/open/auth/mcp.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-block',
                    alignSelf: 'flex-start',
                    background: '#1677ff',
                    color: '#fff',
                    borderRadius: 6,
                    padding: '4px 10px',
                    fontSize: 11.8,
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  打开腾讯文档 MCP 授权页 ↗
                </a>
              </StepRow>

              <StepRow index={2} done={false} title="粘贴 Token 并保存验证">
                <div style={{ color: 'var(--dsh-muted, #5d6a7e)' }}>
                  直接填原始 Token（无需手加 <code>Bearer</code> 前缀）
                  {settings?.qqdocs.hasToken ? ` · 当前：${settings.qqdocs.maskedToken}` : ''}
                </div>
                <input
                  type="password"
                  data-testid="qqdocs-token-input"
                  value={qqToken}
                  placeholder={settings?.qqdocs.hasToken ? '输入新 Token 以覆盖' : '粘贴腾讯文档个人 Token'}
                  onChange={(e) => setQqToken(e.target.value)}
                  style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '6px 8px',
                borderRadius: 7,
                border: '1px solid var(--dsh-border, #c9d2e0)',
              }}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-testid="save-qqdocs-btn"
                    onClick={async () => {
                      await props.api.saveCloudocSettings({ qqdocs: { token: qqToken } })
                      setQqToken('')
                      setNotice('腾讯文档 Token 已保存，正在探测连接…')
                      await handleSetupAction('qqdocs', 'test_connection')
                    }}
                    style={{
                      border: 'none',
                      background: '#1677ff',
                      color: '#fff',
                      borderRadius: 7,
                      padding: '5px 11px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    保存并验证
                  </button>
                  <button
                    type="button"
                    data-testid="test-qqdocs-btn"
                    disabled={busyAction === 'qqdocs:test_connection'}
                    onClick={() => void handleSetupAction('qqdocs', 'test_connection')}
                    style={{
                      border: '1px solid var(--dsh-border, #c9d2e0)',
                      background: 'var(--dsh-surface, #ffffff)',
                      borderRadius: 7,
                      padding: '5px 10px',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {busyAction === 'qqdocs:test_connection' ? '测试中…' : '测试试拉目录'}
                  </button>
                </div>
              </StepRow>
            </div>
          )}
            </>
          )}

          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {actionResults.qqdocs && (
              <div
                data-testid="result-qqdocs"
                style={{
                  fontSize: 11.5,
                  lineHeight: 1.45,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: actionResults.qqdocs.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                  color: actionResults.qqdocs.ok ? '#0b875b' : '#c92a2a',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  maxHeight: 84,
                  overflowY: 'auto',
                  boxSizing: 'border-box',
                }}
              >
                {actionResults.qqdocs.message}
              </div>
            )}

            <UpdateStrip
              info={getUpdate('qqdocs')}
              busy={busyAction === 'qqdocs:upgrade_cli' || busyAction === 'qqdocs:test_connection'}
              onUpgrade={async () => {
                await handleSetupAction('qqdocs', 'upgrade_cli')
                await refreshUpdates(true)
              }}
              onRefreshSchema={async () => {
                await handleSetupAction('qqdocs', 'upgrade_cli')
                await refreshUpdates(true)
              }}
            />
          </div>
        </div>

        {/* 2. WPS Guided Card */}
        <div
          data-testid="provider-card-wps"
          style={{
            border: '1px solid var(--dsh-border, #dfe5ee)',
            borderTop: '3px solid #e0522b',
            borderRadius: 11,
            padding: '12px 13px',
            background: 'var(--dsh-surface, #ffffff)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
            ...(lockedCardHeight ? { height: lockedCardHeight } : {}),
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>WPS 金山文档 · 个人版</strong>
            <span
              data-testid="status-badge-wps"
              style={{
                background: statusBadgeStyle(wpsStatus?.state, probing).bg,
                color: statusBadgeStyle(wpsStatus?.state, probing).fg,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              {statusBadgeStyle(wpsStatus?.state, probing).label}
            </span>
          </div>
          <div style={{ fontSize: 11.8, color: 'var(--dsh-muted, #5d6a7e)', lineHeight: 1.4, minHeight: 33 }}>
            免企业 · 官方 <code>kdocs-cli</code>（系统钥匙串 Keychain 存储）
          </div>

          {isInitialProbing ? (
            <ProbingProviderPanel provider="wps" accentColor="#e0522b" />
          ) : wpsStatus?.state === 'connected' ? (
            <ConnectedProviderPanel
              provider="wps"
              details={[
                { label: '接入方式', value: wpsStatus.transport || 'kdocs-cli (Keychain)' },
                { label: '个人账号', value: wpsStatus.accountLabel || 'WPS 个人账号 (Keychain)' },
                { label: 'CLI 版本', value: wpsStatus.cliVersion || 'kdocs-cli' },
              ]}
              testing={busyAction === 'wps:test_connection'}
              clearing={busyAction === 'wps:clear_config'}
              onTest={() => void handleSetupAction('wps', 'test_connection')}
              onClear={() => void handleSetupAction('wps', 'clear_config')}
            />
          ) : (
            <>
              <SetupMethodTabs
                provider="wps"
                mode={setupModes.wps}
                accentColor="#e0522b"
                onChange={(mode) => setProviderMode('wps', mode)}
              />

              {setupModes.wps === 'ai' ? (
                <AiGuidedSetupPanel
                  provider="wps"
                  accent="linear-gradient(90deg, #e0522b, #d9480f)"
              softBg="rgba(224, 82, 43, 0.05)"
              borderColor="rgba(224, 82, 43, 0.22)"
              steps={[
                '检测本地 kdocs-cli，未安装时经你确认后自动完成安装',
                '唤起浏览器登录 WPS 个人账号（遇扫码暂停等你操作），凭据加密存入系统钥匙串',
                '自动试拉个人金山文档根目录并验证可被 # 检索',
              ]}
              busy={busyAction === 'wps:ai_setup'}
              testing={busyAction === 'wps:test_connection'}
              onStartAi={() => void handleStartGuidedSetup('wps')}
              onTest={() => void handleSetupAction('wps', 'test_connection')}
            />
          ) : (
            <div
              data-testid="manual-panel-wps"
              style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1, minHeight: 0, overflowY: 'auto' }}
            >
              <StepRow index={1} done={wpsCliInstalled} title="检测 / 安装官方 kdocs-cli">
                {wpsCliInstalled ? (
                  <div style={{ color: '#0b875b' }}>
                    已就绪：{wpsStatus?.cliVersion || 'kdocs-cli'}（无需企业认证）
                  </div>
                ) : (
                  <>
                    <div>未检测到本地 <code>kdocs-cli</code>，点击直接安装：</div>
                    <CommandInstallLine
                      text={KDOCS_INSTALL_CMD}
                      testId="install-wps-cli-btn"
                      busy={busyAction === 'wps:install_cli'}
                      accent="#e0522b"
                      onInstall={() => void handleSetupAction('wps', 'install_cli')}
                    />
                  </>
                )}
              </StepRow>

              <StepRow index={2} done={false} title="一键个人账号浏览器登录">
                <div style={{ color: 'var(--dsh-muted, #5d6a7e)' }}>
                  点击下方按钮会自动唤起浏览器登录 WPS 个人账号，凭据加密保存在系统钥匙串。
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-testid="wps-login-btn"
                    disabled={busyAction === 'wps:login_cli'}
                    onClick={() => void handleSetupAction('wps', 'login_cli')}
                    style={{
                      border: 'none',
                      background: '#e0522b',
                      color: '#fff',
                      borderRadius: 7,
                      padding: '5px 11px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {busyAction === 'wps:login_cli' ? '等待浏览器授权…' : '浏览器登录 WPS'}
                  </button>
                  <button
                    type="button"
                    data-testid="test-wps-btn"
                    disabled={busyAction === 'wps:test_connection'}
                    onClick={() => void handleSetupAction('wps', 'test_connection')}
                    style={{
                      border: '1px solid var(--dsh-border, #c9d2e0)',
                      background: 'var(--dsh-surface, #ffffff)',
                      borderRadius: 7,
                      padding: '5px 10px',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {busyAction === 'wps:test_connection' ? '测试中…' : '测试试拉目录'}
                  </button>
                </div>
              </StepRow>
            </div>
          )}
            </>
          )}

          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {actionResults.wps && (
              <div
                data-testid="result-wps"
                style={{
                  fontSize: 11.5,
                  lineHeight: 1.45,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: actionResults.wps.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                  color: actionResults.wps.ok ? '#0b875b' : '#c92a2a',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  maxHeight: 84,
                  overflowY: 'auto',
                  boxSizing: 'border-box',
                }}
              >
                {actionResults.wps.message}
              </div>
            )}

            <UpdateStrip
              info={getUpdate('wps')}
              busy={busyAction === 'wps:upgrade_cli' || busyAction === 'wps:test_connection'}
              onUpgrade={async () => {
                await handleSetupAction('wps', 'upgrade_cli')
                await refreshUpdates(true)
              }}
              onRefreshSchema={() => void handleSetupAction('wps', 'test_connection')}
            />
          </div>
        </div>

        {/* 3. Feishu Guided Card */}
        <div
          data-testid="provider-card-feishu"
          style={{
            border: '1px solid var(--dsh-border, #dfe5ee)',
            borderTop: '3px solid #009c9c',
            borderRadius: 11,
            padding: '12px 13px',
            background: 'var(--dsh-surface, #ffffff)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
            ...(lockedCardHeight ? { height: lockedCardHeight } : {}),
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>飞书文档 · 个人 BYO</strong>
            <span
              data-testid="status-badge-feishu"
              style={{
                background: statusBadgeStyle(feishuStatus?.state, probing).bg,
                color: statusBadgeStyle(feishuStatus?.state, probing).fg,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              {statusBadgeStyle(feishuStatus?.state, probing).label}
            </span>
          </div>
          <div style={{ fontSize: 11.8, color: 'var(--dsh-muted, #5d6a7e)', lineHeight: 1.4, minHeight: 33 }}>
            免营业执照 · 个人自建应用 + <code>user_access_token</code>（15 分钟缓存防限流）
          </div>

          {isInitialProbing ? (
            <ProbingProviderPanel provider="feishu" accentColor="#009c9c" />
          ) : feishuStatus?.state === 'connected' ? (
            <ConnectedProviderPanel
              provider="feishu"
              details={[
                { label: '接入方式', value: feishuStatus.transport || 'lark-cli (user_access_token)' },
                { label: '个人账号', value: feishuStatus.accountLabel || '飞书个人账号 (BYO)' },
                {
                  label: 'App ID',
                  value: settings?.feishu.maskedAppId || '已安全保存在本地（0600）',
                },
                { label: '知识库 Wiki', value: settings?.feishu.enableWiki ? '已启用' : '未启用' },
                ...(feishuStatus.quotaHint ? [{ label: '月度额度', value: feishuStatus.quotaHint }] : []),
              ]}
              testing={busyAction === 'feishu:test_connection'}
              clearing={busyAction === 'feishu:clear_config'}
              onTest={() => void handleSetupAction('feishu', 'test_connection')}
              onClear={() => void handleSetupAction('feishu', 'clear_config')}
            />
          ) : (
            <>
              <SetupMethodTabs
                provider="feishu"
                mode={setupModes.feishu}
                accentColor="#009c9c"
                onChange={(mode) => setProviderMode('feishu', mode)}
              />

              {setupModes.feishu === 'ai' ? (
                <AiGuidedSetupPanel
                  provider="feishu"
                  accent="linear-gradient(90deg, #009c9c, #0b875b)"
              softBg="rgba(0, 156, 156, 0.05)"
              borderColor="rgba(0, 156, 156, 0.22)"
              steps={[
                '打开飞书开放平台：先确认处于免费「企业/团队」身份（免营业执照），再建自建应用并开通 drive:drive:readonly',
                '自动保存 App 凭证（0600）、安装 lark-cli 并仅申请最小只读权限完成 OAuth 授权',
                '自动试拉个人飞书云文档根目录并验证可被 # 检索',
              ]}
              busy={busyAction === 'feishu:ai_setup'}
              testing={busyAction === 'feishu:test_connection'}
              onStartAi={() => void handleStartGuidedSetup('feishu')}
              onTest={() => void handleSetupAction('feishu', 'test_connection')}
            />
          ) : (
            <div
              data-testid="manual-panel-feishu"
              style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1, minHeight: 0, overflowY: 'auto' }}
            >
              <StepRow
                index={1}
                done={Boolean(settings?.feishu.hasAppId && settings?.feishu.hasAppSecret)}
                title="创建个人自建应用并配回调与权限"
              >
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <a
                    href="https://open.feishu.cn/app"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      background: '#009c9c',
                      color: '#fff',
                      borderRadius: 6,
                      padding: '3px 9px',
                      fontSize: 11.5,
                      fontWeight: 600,
                      textDecoration: 'none',
                    }}
                  >
                    打开飞书开放平台 ↗
                  </a>
                  <span style={{ color: 'var(--dsh-muted, #5d6a7e)' }}>
                    请先切换到免费「企业/团队」身份（纯个人版会被 21001 策略拦截），开通{' '}
                    <code>drive:drive:readonly</code> 并发布版本
                  </span>
                </div>
                <div>安全设置 → 重定向 URL：</div>
                <CopyLine text={LARK_REDIRECT_URI} id="feishu-redirect" copiedKey={copiedKey} onCopy={handleCopy} />
                <input
                  type="text"
                  data-testid="feishu-appid-input"
                  value={feishuAppId}
                  placeholder={settings?.feishu.hasAppId ? `App ID (${settings.feishu.maskedAppId})` : '填入 App ID (cli_xxxx)'}
                  onChange={(e) => setFeishuAppId(e.target.value)}
                  style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '5px 8px',
                borderRadius: 7,
                border: '1px solid var(--dsh-border, #c9d2e0)',
              }}
                />
                <input
                  type="password"
                  data-testid="feishu-secret-input"
                  value={feishuAppSecret}
                  placeholder={settings?.feishu.hasAppSecret ? `App Secret (${settings.feishu.maskedAppSecret})` : '填入 App Secret'}
                  onChange={(e) => setFeishuAppSecret(e.target.value)}
                  style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '5px 8px',
                borderRadius: 7,
                border: '1px solid var(--dsh-border, #c9d2e0)',
              }}
                />
                <label style={{ fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={feishuEnableWiki}
                    onChange={(e) => setFeishuEnableWiki(e.target.checked)}
                  />{' '}
                  同时浏览知识库 Wiki（需 <code>wiki:wiki:readonly</code>）
                </label>
                <button
                  type="button"
                  data-testid="save-feishu-btn"
                  onClick={async () => {
                    await props.api.saveCloudocSettings({
                      feishu: {
                        transport: feishuTransport,
                        enableWiki: feishuEnableWiki,
                        ...(feishuAppId ? { appId: feishuAppId } : {}),
                        ...(feishuAppSecret ? { appSecret: feishuAppSecret } : {}),
                      },
                    })
                    setFeishuAppId('')
                    setFeishuAppSecret('')
                    setNotice('飞书 App 凭证已安全保存（0600）')
                    await refreshAll(true)
                  }}
                  style={{
                    alignSelf: 'flex-start',
                    border: 'none',
                    background: '#009c9c',
                    color: '#fff',
                    borderRadius: 7,
                    padding: '5px 11px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  保存 App 凭证
                </button>
              </StepRow>

              <StepRow index={2} done={false} title="安装 lark-cli 并授权个人身份">
                <CommandInstallLine
                  text={LARK_CLI_INSTALL_CMD}
                  testId="install-feishu-cli-btn"
                  busy={busyAction === 'feishu:install_cli'}
                  accent="#009c9c"
                  onInstall={() => void handleSetupAction('feishu', 'install_cli')}
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    data-testid="feishu-login-btn"
                    disabled={busyAction === 'feishu:login_cli'}
                    onClick={() => void handleSetupAction('feishu', 'login_cli')}
                    style={{
                      border: 'none',
                      background: '#009c9c',
                      color: '#fff',
                      borderRadius: 7,
                      padding: '5px 11px',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {busyAction === 'feishu:login_cli' ? '等待浏览器授权…' : '浏览器登录飞书'}
                  </button>
                  <button
                    type="button"
                    data-testid="test-feishu-btn"
                    disabled={busyAction === 'feishu:test_connection'}
                    onClick={() => void handleSetupAction('feishu', 'test_connection')}
                    style={{
                      border: '1px solid var(--dsh-border, #c9d2e0)',
                      background: 'var(--dsh-surface, #ffffff)',
                      borderRadius: 7,
                      padding: '5px 10px',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {busyAction === 'feishu:test_connection' ? '测试中…' : '测试试拉目录'}
                  </button>
                </div>
              </StepRow>
            </div>
          )}
            </>
          )}

          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {actionResults.feishu && (
              <div
                data-testid="result-feishu"
                style={{
                  fontSize: 11.5,
                  lineHeight: 1.45,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: actionResults.feishu.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                  color: actionResults.feishu.ok ? '#0b875b' : '#c92a2a',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  maxHeight: 84,
                  overflowY: 'auto',
                  boxSizing: 'border-box',
                }}
              >
                {actionResults.feishu.message}
              </div>
            )}

            <UpdateStrip
              info={getUpdate('feishu')}
              busy={busyAction === 'feishu:upgrade_cli' || busyAction === 'feishu:test_connection'}
              onUpgrade={async () => {
                await handleSetupAction('feishu', 'upgrade_cli')
                await refreshUpdates(true)
              }}
              onRefreshSchema={() => void handleSetupAction('feishu', 'test_connection')}
            />
          </div>
        </div>

        {/* 4. DingTalk Enterprise Docs Guided Card */}
        <div
          data-testid="provider-card-dingtalk"
          style={{
            border: '1px solid var(--dsh-border, #dfe5ee)',
            borderTop: '3px solid #0089ff',
            borderRadius: 11,
            padding: '12px 13px',
            background: 'var(--dsh-surface, #ffffff)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            minWidth: 0,
            ...(lockedCardHeight ? { height: lockedCardHeight } : {}),
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>钉钉文档 · 企业用户</strong>
            <span
              data-testid="status-badge-dingtalk"
              style={{
                background: statusBadgeStyle(dingtalkStatus?.state, probing).bg,
                color: statusBadgeStyle(dingtalkStatus?.state, probing).fg,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 600,
              }}
            >
              {statusBadgeStyle(dingtalkStatus?.state, probing).label}
            </span>
          </div>
          <div style={{ fontSize: 11.8, color: 'var(--dsh-muted, #5d6a7e)', lineHeight: 1.4, minHeight: 33 }}>
            官方 <code>dws</code> CLI · 仅支持<strong>已加入钉钉企业</strong>的用户（需企业管理员在「CLI 访问管理」开启授权）
          </div>

          {isInitialProbing ? (
            <ProbingProviderPanel provider="dingtalk" accentColor="#0089ff" />
          ) : dingtalkStatus?.state === 'connected' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0, overflowY: 'auto' }}>
              <ConnectedProviderPanel
                provider="dingtalk"
                details={[
                  { label: '接入方式', value: dingtalkStatus.transport || 'dws CLI (Enterprise User OAuth)' },
                  { label: '企业账号', value: dingtalkStatus.accountLabel || '钉钉企业用户 (dws)' },
                  {
                    label: '当前 Profile',
                    value: dingtalkProfile || '跟随终端默认 dws Profile',
                  },
                  { label: '个人知识库', value: dingtalkEnableWiki ? '已启用' : '未启用' },
                ]}
                testing={busyAction === 'dingtalk:test_connection'}
                clearing={busyAction === 'dingtalk:clear_config'}
                onTest={() => void handleSetupAction('dingtalk', 'test_connection')}
                onClear={() => void handleSetupAction('dingtalk', 'clear_config')}
              />

              <div
                style={{
                  border: '1px solid var(--dsh-border, #dfe5ee)',
                  borderRadius: 9,
                  padding: '8px 10px',
                  background: 'var(--dsh-surface-2, #f7f9fc)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 12,
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontWeight: 600 }}>目标企业 Profile（仅对本插件生效，不修改终端默认）：</span>
                  <select
                    data-testid="dingtalk-profile-select"
                    value={dingtalkProfile}
                    disabled={busyAction === 'dingtalk:save_profile'}
                    onChange={(e) => void handleDingtalkProfileChange(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: 7,
                      border: '1px solid var(--dsh-border, #c9d2e0)',
                      background: 'var(--dsh-surface, #ffffff)',
                      color: 'inherit',
                      fontSize: 12,
                    }}
                  >
                    <option value="">跟随终端默认 dws Profile</option>
                    {dingtalkProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.id})
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    data-testid="dingtalk-wiki-checkbox"
                    checked={dingtalkEnableWiki}
                    onChange={(e) => void handleDingtalkWikiToggle(e.target.checked)}
                  />{' '}
                  在「我的文档」根目录同时展示个人知识库（<code>myWikiSpace</code>）
                </label>
              </div>
            </div>
          ) : (
            <>
              <SetupMethodTabs
                provider="dingtalk"
                mode={setupModes.dingtalk}
                accentColor="#0089ff"
                onChange={(mode) => setProviderMode('dingtalk', mode)}
              />

              {setupModes.dingtalk === 'ai' ? (
                <AiGuidedSetupPanel
                  provider="dingtalk"
                  accent="linear-gradient(90deg, #0089ff, #1677ff)"
                  softBg="rgba(0, 137, 255, 0.05)"
                  borderColor="rgba(0, 137, 255, 0.22)"
                  steps={[
                    '自动检查并安装官方 dws CLI（dingtalk-workspace-cli）',
                    '弹出可见浏览器完成已有钉钉企业的用户态 OAuth 授权（不引导新建企业）',
                    '多企业用户按 --profile 隔离绑定目标企业并试拉全类型文档目录',
                  ]}
                  busy={busyAction === 'dingtalk:ai_setup'}
                  testing={busyAction === 'dingtalk:test_connection'}
                  onStartAi={() => void handleStartGuidedSetup('dingtalk')}
                  onTest={() => void handleSetupAction('dingtalk', 'test_connection')}
                />
              ) : (
                <div
                  data-testid="manual-panel-dingtalk"
                  style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1, minHeight: 0, overflowY: 'auto' }}
                >
                  <StepRow index={1} done={dingtalkCliInstalled} title="安装官方 dws CLI">
                    <CommandInstallLine
                      text={DWS_CLI_INSTALL_CMD}
                      testId="install-dingtalk-cli-btn"
                      busy={busyAction === 'dingtalk:install_cli'}
                      accent="#0089ff"
                      onInstall={() => void handleSetupAction('dingtalk', 'install_cli')}
                    />
                  </StepRow>

                  <StepRow index={2} done={false} title="授权已有钉钉企业身份">
                    <div style={{ fontSize: 11.5, color: 'var(--dsh-muted, #5d6a7e)', lineHeight: 1.5 }}>
                      请使用<strong>已加入企业</strong>的钉钉账号扫码授权；如提示不在 CLI 授权白名单，请联系当前企业管理员在{' '}
                      <a
                        href="https://open-dev.dingtalk.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#0089ff' }}
                      >
                        钉钉开发者后台 → CLI 访问管理 ↗
                      </a>{' '}
                      中开启权限。
                    </div>

                    {dingtalkProfiles.length > 0 && (
                      <select
                        data-testid="dingtalk-profile-select"
                        value={dingtalkProfile}
                        disabled={busyAction === 'dingtalk:save_profile'}
                        onChange={(e) => void handleDingtalkProfileChange(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '5px 8px',
                          borderRadius: 7,
                          border: '1px solid var(--dsh-border, #c9d2e0)',
                          background: 'var(--dsh-surface, #ffffff)',
                          color: 'inherit',
                          fontSize: 12,
                        }}
                      >
                        <option value="">跟随终端默认 dws Profile</option>
                        {dingtalkProfiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label} ({p.id})
                          </option>
                        ))}
                      </select>
                    )}

                    <label style={{ fontSize: 11.5 }}>
                      <input
                        type="checkbox"
                        data-testid="dingtalk-wiki-checkbox"
                        checked={dingtalkEnableWiki}
                        onChange={(e) => void handleDingtalkWikiToggle(e.target.checked)}
                      />{' '}
                      同时浏览个人知识库（<code>myWikiSpace</code>）
                    </label>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        data-testid="dingtalk-login-btn"
                        disabled={busyAction === 'dingtalk:login_cli'}
                        onClick={() => void handleSetupAction('dingtalk', 'login_cli')}
                        style={{
                          border: 'none',
                          background: '#0089ff',
                          color: '#fff',
                          borderRadius: 7,
                          padding: '5px 11px',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {busyAction === 'dingtalk:login_cli' ? '等待浏览器授权…' : '浏览器登录钉钉（已有企业）'}
                      </button>
                      <button
                        type="button"
                        data-testid="test-dingtalk-btn"
                        disabled={busyAction === 'dingtalk:test_connection'}
                        onClick={() => void handleSetupAction('dingtalk', 'test_connection')}
                        style={{
                          border: '1px solid var(--dsh-border, #c9d2e0)',
                          background: 'var(--dsh-surface, #ffffff)',
                          borderRadius: 7,
                          padding: '5px 10px',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {busyAction === 'dingtalk:test_connection' ? '测试中…' : '测试试拉目录'}
                      </button>
                    </div>
                  </StepRow>
                </div>
              )}
            </>
          )}

          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {dingtalkStatus?.state === 'error' && dingtalkStatus.message && !actionResults.dingtalk && (
              <div
                data-testid="error-dingtalk"
                style={{
                  fontSize: 11.5,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: 'rgba(201, 42, 42, 0.1)',
                  color: '#c92a2a',
                  lineHeight: 1.45,
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  maxHeight: 84,
                  overflowY: 'auto',
                  boxSizing: 'border-box',
                }}
              >
                {dingtalkStatus.message}
              </div>
            )}

            {actionResults.dingtalk && (
              <div
                data-testid="result-dingtalk"
                style={{
                  fontSize: 11.5,
                  padding: '6px 9px',
                  borderRadius: 7,
                  background: actionResults.dingtalk.ok ? 'rgba(11, 135, 91, 0.1)' : 'rgba(201, 42, 42, 0.1)',
                  color: actionResults.dingtalk.ok ? '#0b875b' : '#c92a2a',
                  lineHeight: 1.45,
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  maxHeight: 84,
                  overflowY: 'auto',
                  boxSizing: 'border-box',
                }}
              >
                {actionResults.dingtalk.message}
              </div>
            )}

            <UpdateStrip
              info={getUpdate('dingtalk')}
              busy={busyAction === 'dingtalk:upgrade_cli' || busyAction === 'dingtalk:test_connection'}
              onUpgrade={async () => {
                await handleSetupAction('dingtalk', 'upgrade_cli')
                await refreshUpdates(true)
              }}
              onRefreshSchema={() => void handleSetupAction('dingtalk', 'test_connection')}
            />
          </div>
        </div>
      </div>
      </div>
    </div>
  )
}
