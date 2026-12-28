import { createElement, useEffect, useState } from 'react';
import { CloudocComposerBar, detectAtTrigger, detectHashTrigger } from './CloudocComposerBar.js';
import { CloudocMentionPopover } from './CloudocMentionPopover.js';
import { CloudocNativeOverlay, formatInlineCloudocRef, replaceHashTokenInEditor } from './CloudocNativeOverlay.js';
import { CloudocSettingsPage } from './CloudocSettingsPage.js';
import { createTranslator } from './i18n.js';
import { CloudocIcon } from './Icon.js';
import { en, NS, zh } from './locales.js';
import { cloudocRemote } from './remote.js';
import { buildGuidedSetupPrompt } from './setup-prompts.js';
import './slots.js';
export const PANEL_ID = 'dsh-cloudoc';
export const inject = ['slots', 'locale', 'remote'];
async function unwrap(pending) {
    const result = await pending;
    if (result.ok !== true) {
        throw new Error(`dsh-cloudoc remote failed: ${result.error.message}`);
    }
    return result.value;
}
function getOptionalService(ctx, name) {
    try {
        const getter = ctx;
        if (typeof getter.get === 'function') {
            return getter.get(name, false);
        }
        return ctx[name];
    }
    catch {
        return undefined;
    }
}
function openCloudocSettingsPanel(ctx) {
    const layout = getOptionalService(ctx, 'layout');
    if (typeof layout?.selectPanel === 'function') {
        layout.selectPanel(PANEL_ID);
        return;
    }
    const maybeUi = getOptionalService(ctx, 'ui');
    if (typeof maybeUi?.selectPanel === 'function') {
        maybeUi.selectPanel(PANEL_ID);
        return;
    }
    if (typeof maybeUi?.openPanel === 'function') {
        maybeUi.openPanel(PANEL_ID);
        return;
    }
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dsh:open-panel', { detail: { panelId: PANEL_ID } }));
    }
}
export async function startGuidedSetupChat(ctx, provider, statusLabel) {
    const prompt = buildGuidedSetupPrompt(provider, { statusLabel });
    const uiWorkspace = getOptionalService(ctx, 'uiWorkspace');
    const workspaces = getOptionalService(ctx, 'workspaces');
    const sessions = getOptionalService(ctx, 'sessions');
    const conversation = getOptionalService(ctx, 'conversation');
    const layout = getOptionalService(ctx, 'layout');
    // Primary path: open/create a blank session in the active workspace, initialize draft, switch to chat, and auto-submit
    if (typeof uiWorkspace?.openWorkspace === 'function' &&
        typeof sessions?.binding === 'function' &&
        typeof conversation?.input?.requestDraftInitialization === 'function') {
        try {
            let targetWorkspaceId = workspaces?.list?.getSnapshot?.().items?.[0]?.workspaceId;
            if (!targetWorkspaceId && typeof workspaces?.initializeDefault === 'function') {
                const created = await workspaces.initializeDefault();
                targetWorkspaceId = created?.workspaceId;
            }
            if (targetWorkspaceId) {
                let openedBinding;
                let draftApplied = false;
                await uiWorkspace.openWorkspace(targetWorkspaceId, (sessionId) => {
                    const binding = sessions.binding?.(sessionId);
                    if (!binding)
                        return;
                    openedBinding = binding;
                    const res = conversation.input?.requestDraftInitialization?.(binding, {
                        prompt,
                        whenDraftExists: 'replace',
                    });
                    draftApplied = res === 'applied';
                });
                if (draftApplied && openedBinding?.ctx && typeof conversation.input?.for === 'function') {
                    const input = conversation.input.for(openedBinding.ctx);
                    if (typeof input?.submit === 'function') {
                        // Give the conversation view one short tick to mount & display optimistic submission
                        await new Promise((resolve) => setTimeout(resolve, 120));
                        const snap = input.state?.getSnapshot?.();
                        if (!snap || (snap.phase === 'plain' && (snap.draft ?? '').trim().length > 0)) {
                            input.submit('normal', 'click');
                            return {
                                ok: true,
                                mode: 'submitted',
                                message: '已自动发起 AI 引导配置对话，请跟随对话提示逐步完成。',
                            };
                        }
                    }
                    return {
                        ok: true,
                        mode: 'prefilled',
                        message: '已切回对话页并填入引导指令，点击发送即可开始配置。',
                    };
                }
            }
        }
        catch {
            // Fall through to startSession / clipboard fallback
        }
    }
    // Secondary path: use uiWorkspace.startSession to open chat and prefill the guided setup prompt
    if (typeof uiWorkspace?.startSession === 'function') {
        try {
            uiWorkspace.startSession(undefined, {
                prompt,
                whenDraftExists: 'replace',
            });
            return {
                ok: true,
                mode: 'prefilled',
                message: '已新建对话并填入 AI 引导配置指令，按回车即可开始逐步配置。',
            };
        }
        catch {
            // Fall through to clipboard fallback
        }
    }
    // Fallback path: copy prompt to clipboard and return to chat view
    try {
        await navigator.clipboard?.writeText(prompt);
    }
    catch {
        // Ignore clipboard rejection in non-secure/headless environments
    }
    if (typeof layout?.selectPanel === 'function') {
        layout.selectPanel(null);
    }
    return {
        ok: true,
        mode: 'clipboard',
        message: '已复制 AI 引导配置指令并切回对话页，粘贴发送即可开始逐步配置。',
    };
}
function NativeComposerOverlaySeat(props) {
    const [enabled, setEnabled] = useState(true);
    useEffect(() => {
        void props.api
            .getCloudocSettings()
            .then((cfg) => setEnabled(cfg.showComposerBar))
            .catch(() => { });
    }, [props.api]);
    return createElement(CloudocNativeOverlay, {
        api: props.api,
        sessionId: props.sessionId,
        enabled,
        onOpenSettings: props.onOpenSettings,
        t: props.t,
    });
}
export async function apply(ctx) {
    await ctx.remote.$mount(cloudocRemote);
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-cloudoc: dictionaries');
    const hostBound = ctx.locale.bind(NS);
    const t = createTranslator((key) => hostBound(key));
    const usesColonKeys = ctx.get('remote:cloudoc', false) !== undefined;
    const remoteKey = usesColonKeys ? 'remote:cloudoc' : 'remote.cloudoc';
    ctx.inject([remoteKey], (subCtx) => {
        const svc = subCtx.remote.cloudoc;
        const api = {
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
        };
        subCtx.slots.inject('sidebar.panellist', () => subCtx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 46,
            locale: NS,
            label: () => t('panel'),
        }, CloudocIcon));
        subCtx.slots.inject('main', () => subCtx.slots.register({
            name: 'main',
            key: PANEL_ID,
            locale: NS,
        }, () => createElement(CloudocSettingsPage, {
            api,
            t,
            onStartGuidedSetup: (provider, statusLabel) => startGuidedSetupChat(subCtx, provider, statusLabel),
        })));
        // Mount zero-footprint `#` listener inside DSH's native `conversation.input.overlay` slot
        subCtx.slots.inject('conversation.input.overlay', () => subCtx.slots.register({
            name: 'conversation.input.overlay',
            id: `${PANEL_ID}-overlay`,
            order: 25,
            locale: NS,
        }, (slotProps) => createElement(NativeComposerOverlaySeat, {
            sessionId: slotProps?.sessionId,
            api,
            t,
            onOpenSettings: () => openCloudocSettingsPanel(subCtx),
        })));
    });
}
export { buildGuidedSetupPrompt, CloudocComposerBar, CloudocIcon, CloudocMentionPopover, CloudocNativeOverlay, cloudocRemote, CloudocSettingsPage, createTranslator, detectAtTrigger, detectHashTrigger, formatInlineCloudocRef, replaceHashTokenInEditor, };
//# sourceMappingURL=index.js.map