import type { CloudocProviderId } from '../shared/protocol.js';
export interface GuidedSetupContext {
    statusLabel?: string;
    hasCredentials?: boolean;
    cliInstalled?: boolean;
}
export declare function getProviderDisplayName(provider: CloudocProviderId): string;
/**
 * Build a fast, zero-friction guided setup prompt that pops open the user's real visible
 * desktop browser immediately via `configure_cloudoc` (never trapping the user in an invisible
 * headless browser or wasting time probing unavailable desktop permissions).
 */
export declare function buildGuidedSetupPrompt(provider: CloudocProviderId, ctx?: GuidedSetupContext): string;
//# sourceMappingURL=setup-prompts.d.ts.map