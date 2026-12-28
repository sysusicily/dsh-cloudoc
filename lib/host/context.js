import { randomUUID } from 'node:crypto';
import { formatCitationsPromptBlock } from '../shared/protocol.js';
export const CLOUDOC_CONTEXT_KIND = 'dsh-cloudoc:citations';
function createCitationContextMessage(text) {
    return {
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text }],
        source: {
            kind: CLOUDOC_CONTEXT_KIND,
            form: 'snapshot',
            sections: [{ name: CLOUDOC_CONTEXT_KIND, text }],
        },
    };
}
/**
 * Installs the `agent/pre-step` hook that appends lightweight cloud document citations
 * attached via the `@` composer bar so the Agent knows it can call `read_cloudoc` on demand.
 */
export function installCloudocCitationContext(ctx, options) {
    const events = ctx;
    if (typeof events.on !== 'function')
        return undefined;
    const listener = async (payload, next) => {
        const decision = await next();
        if (decision.kind === 'reject')
            return decision;
        if (typeof payload.step === 'number' && payload.step > 0)
            return decision;
        const sessionId = payload.agent?.session?.id;
        if (!sessionId)
            return decision;
        const citations = options.getSessionCitations(sessionId);
        if (!citations || citations.length === 0)
            return decision;
        const block = formatCitationsPromptBlock(citations);
        if (!block)
            return decision;
        const alreadyInjected = decision.messages.some((m) => m.source?.kind === CLOUDOC_CONTEXT_KIND);
        if (alreadyInjected)
            return decision;
        options.clearSessionCitations?.(sessionId);
        return {
            ...decision,
            messages: [...decision.messages, createCitationContextMessage(block)],
        };
    };
    const off = events.on('agent/pre-step', listener);
    return typeof off === 'function' ? off : undefined;
}
//# sourceMappingURL=context.js.map