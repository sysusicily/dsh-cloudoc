/**
 * Web / Desktop Shell entry point for `@sysusicily/dsh-cloudoc`.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-gateway/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { createElement, useEffect, useState, type ReactElement } from 'react'
import type { CloudocNode, CloudocProviderId } from '../shared/protocol.js'
import { CloudocComposerBar, detectAtTrigger, detectHashTrigger } from './CloudocComposerBar.js'
import { CloudocMentionPopover } from './CloudocMentionPopover.js'
import { CloudocNativeOverlay, formatInlineCloudocRef, replaceHashTokenInEditor } from './CloudocNativeOverlay.js'
import {
  CLOUDOC_USER_TEXT_NODE_ID,
  CloudocReference,
  cloudocReferenceRule,
  ensureCloudocRefStyles,
  getCloudocRefUrl,
  rememberCloudocRefUrl,
  type CloudocUserTextRule,
} from './CloudocReference.js'
import { CloudocSettingsPage, type GuidedSetupLaunchResult } from './CloudocSettingsPage.js'
import { createTranslator, type Translator } from './i18n.js'
import { CloudocIcon } from './Icon.js'
import { en, NS, zh } from './locales.js'
import { cloudocRemote, type CloudocApi } from './remote.js'
import { buildGuidedSetupPrompt } from './setup-prompts.js'
import './slots.js'

export const PANEL_ID = 'dsh-cloudoc'
export const CLOUDOC_REFERENCE_SOURCE = 'cloudoc'

export const inject = ['slots', 'locale', 'remote'] as const

async function unwrap<T>(pending: Promise<RemoteResult<T>>): Promise<T> {
  const result = await pending
  if (result.ok !== true) {
    throw new Error(`dsh-cloudoc remote failed: ${result.error.message}`)
  }
  return result.value
}

function getOptionalService<T>(ctx: Context, name: string): T | undefined {
  try {
    const getter = ctx as unknown as { get?: (key: string, required?: boolean) => unknown }
    if (typeof getter.get === 'function') {
      return getter.get(name, false) as T | undefined
    }
    return (ctx as unknown as Record<string, unknown>)[name] as T | undefined
  } catch {
    return undefined
  }
}

function openCloudocSettingsPanel(ctx: Context): void {
  const layout = getOptionalService<{ selectPanel?: (id: string | null) => void }>(ctx, 'layout')
  if (typeof layout?.selectPanel === 'function') {
    layout.selectPanel(PANEL_ID)
    return
  }
  const maybeUi = getOptionalService<{ openPanel?: (id: string) => void; selectPanel?: (id: string) => void }>(
    ctx,
    'ui',
  )
  if (typeof maybeUi?.selectPanel === 'function') {
    maybeUi.selectPanel(PANEL_ID)
    return
  }
  if (typeof maybeUi?.openPanel === 'function') {
    maybeUi.openPanel(PANEL_ID)
    return
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dsh:open-panel', { detail: { panelId: PANEL_ID } }))
  }
}

interface SessionBindingLike {
  readonly sessionId: string
  readonly ctx: unknown
}

export interface DraftChipSpan {
  readonly offset: number
  readonly length: number
}

interface InputStateSnapshotLike {
  readonly draft?: string
  readonly draftRev?: number
  readonly phase?: string
  readonly occurrences?: ReadonlyArray<DraftChipSpan>
  readonly claim?: { readonly token?: string }
}

interface DraftSnapshotLike {
  readonly command?: { readonly token?: string }
  readonly quotes?: ReadonlyArray<DraftChipSpan>
}

interface ReferenceInsertLike {
  readonly source: string
  readonly ref: string
  readonly label: string
  readonly appearance?: 'session' | 'file' | 'folder' | 'browser-tab'
  readonly clipboardText: string
}

interface TokenSpanLike {
  readonly start: number
  readonly end: number
  readonly draftRev: number
}

interface SessionInputLike {
  submit?(mode?: string, source?: string): void
  state?: { getSnapshot(): InputStateSnapshotLike }
  readonly draftSnapshot?: DraftSnapshotLike
  caretSpan?(): { readonly start: number; readonly end: number }
  insertReference?(ref: ReferenceInsertLike, span: TokenSpanLike): boolean
  addReferences?(refs: readonly ReferenceInsertLike[]): boolean
  focus?(): void
}

interface InputTriggersLike {
  registerSource?(source: {
    readonly trigger: '@' | '/'
    readonly name: string
    readonly showGroupTitle?: boolean
    candidates: () => Promise<readonly never[]>
    onPick: () => undefined
    openReference?: (
      session: unknown,
      reference: { readonly ref: string; readonly appearance?: string },
    ) => boolean
    codec: {
      clipboardText(ref: string): string
      serialize(ref: string, signal?: AbortSignal): Promise<string>
    }
  }): () => void
}

interface UiConversationLike {
  userText?: {
    register?(rule: CloudocUserTextRule): () => void
  }
}

interface UiWorkspaceLike {
  openWorkspace?(
    workspaceId: string,
    beforeOpen?: (sessionId: string) => void,
    options?: Record<string, unknown>,
  ): Promise<void>
  startSession?(
    workspaceId?: string,
    options?: { prompt?: string; whenDraftExists?: 'replace' | 'append' | 'keep' },
  ): void
}

interface WorkspacesLike {
  list?: { getSnapshot(): { items?: ReadonlyArray<{ workspaceId: string }> } }
  initializeDefault?: () => Promise<{ workspaceId: string } | undefined>
}

interface SessionsLike {
  binding?(sessionId: string): SessionBindingLike | undefined
  scope?(sessionId: string): unknown
}

interface ConversationLike {
  input?: {
    requestDraftInitialization?(
      binding: SessionBindingLike,
      options: { prompt?: string; whenDraftExists?: 'replace' | 'append' | 'keep' },
    ): string
    for?(actx: unknown): SessionInputLike
  }
}

/**
 * Convert a clipboard-projection offset (`InputState.draft`) into a detect-projection
 * offset (`TokenSpan`) where each chip (reference, command, or quote) occupies 1 char (`U+FFFC`).
 */
export function clipboardOffsetToDetectOffset(
  clipboardOffset: number,
  chips: readonly DraftChipSpan[],
): number {
  let delta = 0
  for (const chip of chips) {
    if (chip.length <= 0) continue
    if (chip.offset + chip.length <= clipboardOffset) {
      delta += chip.length - 1
    } else if (chip.offset < clipboardOffset) {
      delta += clipboardOffset - chip.offset - 1
    }
  }
  return Math.max(0, clipboardOffset - delta)
}

function overlapsAnyChip(start: number, end: number, chips: readonly DraftChipSpan[]): boolean {
  return chips.some((c) => c.length > 0 && start < c.offset + c.length && end > c.offset)
}

/**
 * Locate the active `#<query>` token in `InputState.draft` (skipping any `#` inside
 * existing reference/command/quote chips) and return its detect-coordinate `[start, end)` span.
 */
export function findHashTokenSpanInDraft(
  draft: string,
  query: string,
  chips: readonly DraftChipSpan[],
  caretDetectOffset?: number,
): { start: number; end: number } | null {
  const token = `#${query}`
  const candidates: Array<{ detectStart: number; detectEnd: number }> = []

  const collectMatches = (needle: string): void => {
    if (needle.length === 0) return
    let searchFrom = 0
    while (searchFrom <= draft.length - needle.length) {
      const idx = draft.indexOf(needle, searchFrom)
      if (idx < 0) break
      const end = idx + needle.length
      if (!overlapsAnyChip(idx, end, chips)) {
        candidates.push({
          detectStart: clipboardOffsetToDetectOffset(idx, chips),
          detectEnd: clipboardOffsetToDetectOffset(end, chips),
        })
      }
      searchFrom = idx + 1
    }
  }

  collectMatches(token)
  if (candidates.length === 0 && query.length > 0) {
    collectMatches('#')
  }
  if (candidates.length === 0) return null

  if (typeof caretDetectOffset === 'number') {
    const exact = candidates.find((c) => c.detectEnd === caretDetectOffset)
    if (exact) return { start: exact.detectStart, end: exact.detectEnd }
    const before = candidates.filter((c) => c.detectEnd <= caretDetectOffset)
    if (before.length > 0) {
      const nearest = before[before.length - 1]
      return { start: nearest.detectStart, end: nearest.detectEnd }
    }
  }

  const last = candidates[candidates.length - 1]
  return { start: last.detectStart, end: last.detectEnd }
}

/**
 * Insert a selected cloud document as a native DSH `ReferenceChip` (identical to `+` / `@file`),
 * atomically replacing the `#<query>` trigger span inside the session's Lexical draft editor.
 */
export function insertNativeCloudocReference(
  ctx: Context,
  sessionId: string | undefined,
  node: CloudocNode,
  query: string,
): boolean {
  const ref = formatInlineCloudocRef(node).trim()
  rememberCloudocRefUrl(ref, node.url)

  if (!sessionId) return false
  // Only insert a ReferenceChip when `inputTriggers` is mounted so send-time serialization succeeds
  if (!getOptionalService<InputTriggersLike>(ctx, 'inputTriggers')) return false

  const sessions = getOptionalService<SessionsLike>(ctx, 'sessions')
  const conversation = getOptionalService<ConversationLike>(ctx, 'conversation')
  const actx = sessions?.scope?.(sessionId) ?? sessions?.binding?.(sessionId)?.ctx
  if (!actx || typeof conversation?.input?.for !== 'function') return false

  const input = conversation.input.for(actx)
  if (!input) return false

  const refInsert: ReferenceInsertLike = {
    source: CLOUDOC_REFERENCE_SOURCE,
    ref,
    label: node.title,
    appearance: node.kind === 'folder' ? 'folder' : 'file',
    clipboardText: ref,
  }

  const snap = input.state?.getSnapshot?.()
  if (snap && typeof snap.draft === 'string' && typeof snap.draftRev === 'number' && typeof input.insertReference === 'function') {
    const chips: DraftChipSpan[] = [...(snap.occurrences ?? [])]
    const cmdToken = snap.claim?.token ?? input.draftSnapshot?.command?.token
    if (cmdToken) {
      const trimmedCmd = cmdToken.trimEnd()
      if (trimmedCmd.length > 0 && snap.draft.startsWith(trimmedCmd)) {
        chips.push({ offset: 0, length: trimmedCmd.length })
      }
    }
    if (input.draftSnapshot?.quotes?.length) {
      chips.push(...input.draftSnapshot.quotes)
    }

    const caretDetect = input.caretSpan?.().end
    const span = findHashTokenSpanInDraft(snap.draft, query, chips, caretDetect)
    if (span) {
      const applied = input.insertReference(refInsert, {
        start: span.start,
        end: span.end,
        draftRev: snap.draftRev,
      })
      if (applied) {
        input.focus?.()
        return true
      }
    }
  }

  if (typeof input.addReferences === 'function' && input.addReferences([refInsert])) {
    input.focus?.()
    return true
  }

  return false
}

export async function startGuidedSetupChat(
  ctx: Context,
  provider: CloudocProviderId,
  statusLabel?: string,
): Promise<GuidedSetupLaunchResult> {
  const prompt = buildGuidedSetupPrompt(provider, { statusLabel })

  const uiWorkspace = getOptionalService<UiWorkspaceLike>(ctx, 'uiWorkspace')
  const workspaces = getOptionalService<WorkspacesLike>(ctx, 'workspaces')
  const sessions = getOptionalService<SessionsLike>(ctx, 'sessions')
  const conversation = getOptionalService<ConversationLike>(ctx, 'conversation')
  const layout = getOptionalService<{ selectPanel?: (id: string | null) => void }>(ctx, 'layout')

  // Primary path: open/create a blank session in the active workspace, initialize draft, switch to chat, and auto-submit
  if (
    typeof uiWorkspace?.openWorkspace === 'function' &&
    typeof sessions?.binding === 'function' &&
    typeof conversation?.input?.requestDraftInitialization === 'function'
  ) {
    try {
      let targetWorkspaceId = workspaces?.list?.getSnapshot?.().items?.[0]?.workspaceId
      if (!targetWorkspaceId && typeof workspaces?.initializeDefault === 'function') {
        const created = await workspaces.initializeDefault()
        targetWorkspaceId = created?.workspaceId
      }

      if (targetWorkspaceId) {
        let openedBinding: SessionBindingLike | undefined
        let draftApplied = false

        await uiWorkspace.openWorkspace(targetWorkspaceId, (sessionId) => {
          const binding = sessions.binding?.(sessionId)
          if (!binding) return
          openedBinding = binding
          const res = conversation.input?.requestDraftInitialization?.(binding, {
            prompt,
            whenDraftExists: 'replace',
          })
          draftApplied = res === 'applied'
        })

        if (draftApplied && openedBinding?.ctx && typeof conversation.input?.for === 'function') {
          const input = conversation.input.for(openedBinding.ctx)
          if (typeof input?.submit === 'function') {
            // Give the conversation view one short tick to mount & display optimistic submission
            await new Promise((resolve) => setTimeout(resolve, 120))
            const snap = input.state?.getSnapshot?.()
            if (!snap || (snap.phase === 'plain' && (snap.draft ?? '').trim().length > 0)) {
              input.submit('normal', 'click')
              return {
                ok: true,
                mode: 'submitted',
                message: '已自动发起 AI 引导配置对话，请跟随对话提示逐步完成。',
              }
            }
          }
          return {
            ok: true,
            mode: 'prefilled',
            message: '已切回对话页并填入引导指令，点击发送即可开始配置。',
          }
        }
      }
    } catch {
      // Fall through to startSession / clipboard fallback
    }
  }

  // Secondary path: use uiWorkspace.startSession to open chat and prefill the guided setup prompt
  if (typeof uiWorkspace?.startSession === 'function') {
    try {
      uiWorkspace.startSession(undefined, {
        prompt,
        whenDraftExists: 'replace',
      })
      return {
        ok: true,
        mode: 'prefilled',
        message: '已新建对话并填入 AI 引导配置指令，按回车即可开始逐步配置。',
      }
    } catch {
      // Fall through to clipboard fallback
    }
  }

  // Fallback path: copy prompt to clipboard and return to chat view
  try {
    await navigator.clipboard?.writeText(prompt)
  } catch {
    // Ignore clipboard rejection in non-secure/headless environments
  }
  if (typeof layout?.selectPanel === 'function') {
    layout.selectPanel(null)
  }
  return {
    ok: true,
    mode: 'clipboard',
    message: '已复制 AI 引导配置指令并切回对话页，粘贴发送即可开始逐步配置。',
  }
}

function NativeComposerOverlaySeat(props: {
  sessionId?: string
  api: CloudocApi
  t: Translator
  onOpenSettings: () => void
  onInsertNativeReference?: (node: CloudocNode, query: string) => boolean
}): ReactElement {
  const [enabled, setEnabled] = useState(true)

  useEffect(() => {
    void props.api
      .getCloudocSettings()
      .then((cfg) => setEnabled(cfg.showComposerBar))
      .catch(() => {})
  }, [props.api])

  return createElement(CloudocNativeOverlay, {
    api: props.api,
    sessionId: props.sessionId,
    enabled,
    onOpenSettings: props.onOpenSettings,
    onInsertNativeReference: props.onInsertNativeReference,
    t: props.t,
  })
}

export async function apply(ctx: Context): Promise<void> {
  await ctx.remote.$mount(cloudocRemote)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-cloudoc: dictionaries')
  const hostBound = ctx.locale.bind(NS)
  const t = createTranslator((key) => hostBound(key))

  // Register lightweight `cloudoc` reference codec & click-to-open handler with DSH's inputTriggers
  // so native ReferenceChip nodes inserted by `#` serialize cleanly on send and open the cloud doc on click.
  ctx.inject(['inputTriggers'] as unknown as ['slots'], (trigCtx) => {
    const inputTriggers = getOptionalService<InputTriggersLike>(trigCtx, 'inputTriggers')
    const registerSource = inputTriggers?.registerSource
    if (typeof registerSource !== 'function') return
    trigCtx.effect(
      () =>
        registerSource.call(inputTriggers, {
          trigger: '@',
          name: CLOUDOC_REFERENCE_SOURCE,
          showGroupTitle: false,
          candidates: async () => [],
          onPick: () => undefined,
          openReference(_session, { ref }) {
            const url = getCloudocRefUrl(ref)
            if (!url || typeof window === 'undefined') return false
            window.open(url, '_blank', 'noopener,noreferrer')
            return true
          },
          codec: {
            clipboardText: (ref) => ref,
            serialize: async (ref) => ref,
          },
        }),
      'dsh-cloudoc: reference codec',
    )
  })

  // Highlight `#云文档[title](provider:id)` inside sent user message bubbles & queue previews
  // with a distinct teal color so cloud doc citations stand apart from DSH's default blue chips.
  ctx.inject(['uiConversation', 'slots'] as unknown as ['slots'], (convCtx) => {
    const userText = getOptionalService<UiConversationLike>(convCtx, 'uiConversation')?.userText
    const registerRule = userText?.register
    if (!userText || typeof registerRule !== 'function') return
    ensureCloudocRefStyles()
    convCtx.effect(
      () => registerRule.call(userText, cloudocReferenceRule),
      'dsh-cloudoc: user text reference rule',
    )
    convCtx.slots.inject('conversation.user.text.node', () =>
      convCtx.slots.register(
        {
          name: 'conversation.user.text.node',
          key: CLOUDOC_USER_TEXT_NODE_ID,
          priority: 100,
        } as unknown as Parameters<typeof convCtx.slots.register>[0],
        CloudocReference,
      ),
    )
  })

  const usesColonKeys = ctx.get('remote:cloudoc', false) !== undefined
  const remoteKey = usesColonKeys ? 'remote:cloudoc' : 'remote.cloudoc'

  ctx.inject([remoteKey] as ['remote.cloudoc'], (subCtx) => {
    const svc = subCtx.remote.cloudoc
    const api: CloudocApi = {
      probeProviders: (force) => unwrap(svc.probeProviders(force)),
      listCloudocNodes: (req) => unwrap(svc.listCloudocNodes(req)),
      searchCloudocNodes: (req) => unwrap(svc.searchCloudocNodes(req)),
      readCloudocContent: (req) => unwrap(svc.readCloudocContent(req)),
      getCloudocSettings: () => unwrap(svc.getCloudocSettings()),
      saveCloudocSettings: (input) => unwrap(svc.saveCloudocSettings(input)),
      clearCloudocCache: (provider) => unwrap(svc.clearCloudocCache(provider)),
      setSessionCitations: (sessionId, citations) => unwrap(svc.setSessionCitations(sessionId, citations)),
      runCloudocSetupAction: (request) => unwrap(svc.runCloudocSetupAction(request)),
      checkCloudocUpdates: (force) => unwrap(svc.checkCloudocUpdates(force)),
    }

    subCtx.slots.inject('sidebar.panellist', () =>
      subCtx.slots.register(
        {
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 46,
          locale: NS,
          label: () => t('panel'),
        },
        CloudocIcon,
      ),
    )

    subCtx.slots.inject('main', () =>
      subCtx.slots.register(
        {
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        },
        () =>
          createElement(CloudocSettingsPage, {
            api,
            t,
            onStartGuidedSetup: (provider, statusLabel) => startGuidedSetupChat(subCtx, provider, statusLabel),
          }),
      ),
    )

    // Mount zero-footprint `#` listener inside DSH's native `conversation.input.overlay` slot
    subCtx.slots.inject('conversation.input.overlay', () =>
      subCtx.slots.register(
        {
          name: 'conversation.input.overlay',
          id: `${PANEL_ID}-overlay`,
          order: 25,
          locale: NS,
          inject: (sessionId: string) => ({ sessionId }),
        } as unknown as Parameters<typeof subCtx.slots.register>[0],
        (slotProps: { sessionId?: string }) =>
          createElement(NativeComposerOverlaySeat, {
            sessionId: slotProps?.sessionId,
            api,
            t,
            onOpenSettings: () => openCloudocSettingsPanel(subCtx),
            onInsertNativeReference: (node, query) =>
              insertNativeCloudocReference(subCtx, slotProps?.sessionId, node, query),
          }),
      ),
    )
  })
}

export {
  buildGuidedSetupPrompt,
  CLOUDOC_USER_TEXT_NODE_ID,
  CloudocComposerBar,
  CloudocIcon,
  CloudocMentionPopover,
  CloudocNativeOverlay,
  CloudocReference,
  cloudocReferenceRule,
  cloudocRemote,
  CloudocSettingsPage,
  createTranslator,
  detectAtTrigger,
  detectHashTrigger,
  formatInlineCloudocRef,
  replaceHashTokenInEditor,
}
export type { CloudocApi, GuidedSetupLaunchResult, Translator }
