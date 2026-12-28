import { type ReactElement } from 'react';
import type { CloudocProviderId } from '../shared/protocol.js';
import { type Translator } from './i18n.js';
import type { CloudocApi } from './remote.js';
export interface GuidedSetupLaunchResult {
    ok: boolean;
    mode: 'submitted' | 'prefilled' | 'clipboard';
    message: string;
}
export interface CloudocSettingsPageProps {
    api: CloudocApi;
    t?: Translator;
    onStartGuidedSetup?: (provider: CloudocProviderId, statusLabel?: string) => Promise<GuidedSetupLaunchResult> | GuidedSetupLaunchResult | void;
}
export declare function CloudocSettingsPage(props: CloudocSettingsPageProps): ReactElement;
//# sourceMappingURL=CloudocSettingsPage.d.ts.map