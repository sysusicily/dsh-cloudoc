import { type ReactElement } from 'react';
import { type CloudocNode } from '../shared/protocol.js';
import { type Translator } from './i18n.js';
import type { CloudocApi } from './remote.js';
export interface CloudocNativeOverlayProps {
    api: Pick<CloudocApi, 'listCloudocNodes' | 'searchCloudocNodes' | 'setSessionCitations'>;
    sessionId?: string;
    enabled?: boolean;
    debounceMs?: number;
    onOpenSettings?: () => void;
    t?: Translator;
}
export declare function replaceHashTokenInEditor(editor: HTMLElement, tokenLength: number, replacement: string): boolean;
export declare function formatInlineCloudocRef(node: CloudocNode): string;
/**
 * Zero-footprint overlay mounted inside DSH's `conversation.input.overlay` slot.
 * Listens directly on DeepSeek's native `[data-composer-input]` contentEditable editor
 * and opens the three-column `# 云文档` panel whenever the user types `#`.
 */
export declare function CloudocNativeOverlay(props: CloudocNativeOverlayProps): ReactElement | null;
//# sourceMappingURL=CloudocNativeOverlay.d.ts.map