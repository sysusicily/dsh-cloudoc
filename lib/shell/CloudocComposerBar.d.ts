import { type ReactElement } from 'react';
import { type CloudocCitation } from '../shared/protocol.js';
import { type Translator } from './i18n.js';
import type { CloudocApi } from './remote.js';
export interface CloudocComposerSubmitPayload {
    text: string;
    citations: CloudocCitation[];
}
export interface CloudocComposerBarProps {
    api: Pick<CloudocApi, 'listCloudocNodes' | 'searchCloudocNodes' | 'setSessionCitations'>;
    sessionId?: string;
    visible?: boolean;
    debounceMs?: number;
    onSubmit?: (payload: CloudocComposerSubmitPayload) => void;
    onOpenSettings?: () => void;
    t?: Translator;
}
/**
 * Detect an active `#query` trigger at the end of `text` ONLY when `#` is at
 * start-of-string or immediately preceded by whitespace (never mid-word or URL fragments like `https://a.com#top`).
 */
export declare function detectHashTrigger(text: string): {
    query: string;
    startIndex: number;
} | null;
/** @deprecated Kept as alias for backwards compatibility; triggers on `#`. */
export declare const detectAtTrigger: typeof detectHashTrigger;
export declare function CloudocComposerBar(props: CloudocComposerBarProps): ReactElement | null;
//# sourceMappingURL=CloudocComposerBar.d.ts.map