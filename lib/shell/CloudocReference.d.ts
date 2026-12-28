import { type ReactElement } from 'react';
import { type CloudocProviderId } from '../shared/protocol.js';
export declare const CLOUDOC_USER_TEXT_NODE_ID = "cloudoc";
export declare const CLOUDOC_REF_STYLE_ID = "dsh-cloudoc-ref-styles";
export interface CloudocUserTextData {
    readonly provider: CloudocProviderId;
    readonly docId: string;
    readonly label: string;
}
export interface CloudocUserTextNode {
    readonly id: typeof CLOUDOC_USER_TEXT_NODE_ID;
    readonly start: number;
    readonly end: number;
    readonly data: CloudocUserTextData;
}
export interface CloudocUserTextRule {
    readonly id: typeof CLOUDOC_USER_TEXT_NODE_ID;
    readonly order: number;
    match(this: void, text: string, from: number): CloudocUserTextNode | undefined;
}
/**
 * Match the nearest `#云文档[title](provider:id)` citation at or after `from`.
 */
export declare function nextCloudocMention(text: string, from?: number): CloudocUserTextNode | undefined;
/**
 * DSH `uiConversation.userText` rule that highlights `#云文档[title](provider:id)`
 * inside user message bubbles and queue previews.
 * Order 15 sits after secret-mask (0) and session (10), before command/skill/plugin (20) and file/folder (30).
 */
export declare const cloudocReferenceRule: CloudocUserTextRule;
export declare function ensureCloudocRefStyles(doc?: Document | undefined): void;
export declare function rememberCloudocRefUrl(ref: string, url?: string): void;
export declare function getCloudocRefUrl(ref: string): string | undefined;
export declare function clearCloudocRefUrls(): void;
export interface CloudocReferenceProps {
    readonly node: CloudocUserTextNode;
    readonly raw: string;
    readonly interactive?: boolean;
}
/**
 * Render one `#云文档[title](provider:id)` citation inside a user message bubble
 * or queue preview using a teal highlight distinct from DSH's default blue chip.
 */
export declare function CloudocReference({ node, raw, interactive }: CloudocReferenceProps): ReactElement;
//# sourceMappingURL=CloudocReference.d.ts.map