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
    onInsertNativeReference?: (node: CloudocNode, query: string) => boolean;
    t?: Translator;
}
export declare function replaceHashTokenInEditor(editor: HTMLElement, tokenLength: number, replacement: string, query?: string): boolean;
export declare function formatInlineCloudocRef(node: CloudocNode): string;
export declare function CloudocNativeOverlay(props: CloudocNativeOverlayProps): ReactElement | null;
//# sourceMappingURL=CloudocNativeOverlay.d.ts.map