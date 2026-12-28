import { type CloudocCitation } from '../shared/protocol.js';
export declare const CLOUDOC_CONTEXT_KIND = "dsh-cloudoc:citations";
export interface ContextMessage {
    id: string;
    role: string;
    content: Array<{
        type: string;
        text?: string;
    }>;
    source?: {
        kind: string;
        form: string;
        sections?: Array<{
            name: string;
            text: string;
        }>;
    };
}
export interface PreStepPayload {
    step?: number;
    messages?: ContextMessage[];
    agent?: {
        session?: {
            id?: string;
        };
    };
}
export interface PreStepDecision {
    kind: 'allow' | 'reject' | string;
    messages: ContextMessage[];
    [key: string]: unknown;
}
export interface InstallCloudocCitationContextOptions {
    getSessionCitations: (sessionId: string) => CloudocCitation[];
    clearSessionCitations?: (sessionId: string) => void;
}
/**
 * Installs the `agent/pre-step` hook that appends lightweight cloud document citations
 * attached via the `@` composer bar so the Agent knows it can call `read_cloudoc` on demand.
 */
export declare function installCloudocCitationContext(ctx: object, options: InstallCloudocCitationContextOptions): (() => void) | undefined;
//# sourceMappingURL=context.d.ts.map