/**
 * Web / Desktop Shell entry point for `@sysusicily/dsh-cloudoc`.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { CloudocProviderId } from '../shared/protocol.js';
import { CloudocComposerBar, detectAtTrigger, detectHashTrigger } from './CloudocComposerBar.js';
import { CloudocMentionPopover } from './CloudocMentionPopover.js';
import { CloudocNativeOverlay, formatInlineCloudocRef, replaceHashTokenInEditor } from './CloudocNativeOverlay.js';
import { CloudocSettingsPage, type GuidedSetupLaunchResult } from './CloudocSettingsPage.js';
import { createTranslator, type Translator } from './i18n.js';
import { CloudocIcon } from './Icon.js';
import { cloudocRemote, type CloudocApi } from './remote.js';
import { buildGuidedSetupPrompt } from './setup-prompts.js';
import './slots.js';
export declare const PANEL_ID = "dsh-cloudoc";
export declare const inject: readonly ["slots", "locale", "remote"];
export declare function startGuidedSetupChat(ctx: Context, provider: CloudocProviderId, statusLabel?: string): Promise<GuidedSetupLaunchResult>;
export declare function apply(ctx: Context): Promise<void>;
export { buildGuidedSetupPrompt, CloudocComposerBar, CloudocIcon, CloudocMentionPopover, CloudocNativeOverlay, cloudocRemote, CloudocSettingsPage, createTranslator, detectAtTrigger, detectHashTrigger, formatInlineCloudocRef, replaceHashTokenInEditor, };
export type { CloudocApi, GuidedSetupLaunchResult, Translator };
//# sourceMappingURL=index.d.ts.map