/**
 * Web / Desktop Shell entry point for `@sysusicily/dsh-cloudoc`.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { CloudocNode, CloudocProviderId } from '../shared/protocol.js';
import { CloudocComposerBar, detectAtTrigger, detectHashTrigger } from './CloudocComposerBar.js';
import { CloudocMentionPopover } from './CloudocMentionPopover.js';
import { CloudocNativeOverlay, formatInlineCloudocRef, replaceHashTokenInEditor } from './CloudocNativeOverlay.js';
import { CLOUDOC_USER_TEXT_NODE_ID, CloudocReference, cloudocReferenceRule } from './CloudocReference.js';
import { CloudocSettingsPage, type GuidedSetupLaunchResult } from './CloudocSettingsPage.js';
import { createTranslator, type Translator } from './i18n.js';
import { CloudocIcon } from './Icon.js';
import { cloudocRemote, type CloudocApi } from './remote.js';
import { buildGuidedSetupPrompt } from './setup-prompts.js';
import './slots.js';
export declare const PANEL_ID = "dsh-cloudoc";
export declare const CLOUDOC_REFERENCE_SOURCE = "cloudoc";
export declare const inject: readonly ["slots", "locale", "remote"];
export interface DraftChipSpan {
    readonly offset: number;
    readonly length: number;
}
/**
 * Convert a clipboard-projection offset (`InputState.draft`) into a detect-projection
 * offset (`TokenSpan`) where each chip (reference, command, or quote) occupies 1 char (`U+FFFC`).
 */
export declare function clipboardOffsetToDetectOffset(clipboardOffset: number, chips: readonly DraftChipSpan[]): number;
/**
 * Locate the active `#<query>` token in `InputState.draft` (skipping any `#` inside
 * existing reference/command/quote chips) and return its detect-coordinate `[start, end)` span.
 */
export declare function findHashTokenSpanInDraft(draft: string, query: string, chips: readonly DraftChipSpan[], caretDetectOffset?: number): {
    start: number;
    end: number;
} | null;
/**
 * Insert a selected cloud document as a native DSH `ReferenceChip` (identical to `+` / `@file`),
 * atomically replacing the `#<query>` trigger span inside the session's Lexical draft editor.
 */
export declare function insertNativeCloudocReference(ctx: Context, sessionId: string | undefined, node: CloudocNode, query: string): boolean;
export declare function startGuidedSetupChat(ctx: Context, provider: CloudocProviderId, statusLabel?: string): Promise<GuidedSetupLaunchResult>;
export declare function apply(ctx: Context): Promise<void>;
export { buildGuidedSetupPrompt, CLOUDOC_USER_TEXT_NODE_ID, CloudocComposerBar, CloudocIcon, CloudocMentionPopover, CloudocNativeOverlay, CloudocReference, cloudocReferenceRule, cloudocRemote, CloudocSettingsPage, createTranslator, detectAtTrigger, detectHashTrigger, formatInlineCloudocRef, replaceHashTokenInEditor, };
export type { CloudocApi, GuidedSetupLaunchResult, Translator };
//# sourceMappingURL=index.d.ts.map