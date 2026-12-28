import { randomUUID } from 'node:crypto'
import { formatCitationsPromptBlock, type CloudocCitation } from '../shared/protocol.js'

export const CLOUDOC_CONTEXT_KIND = 'dsh-cloudoc:citations'

export interface ContextMessage {
  id: string
  role: string
  content: Array<{ type: string; text?: string }>
  source?: {
    kind: string
    form: string
    sections?: Array<{ name: string; text: string }>
  }
}

export interface PreStepPayload {
  step?: number
  messages?: ContextMessage[]
  agent?: {
    session?: {
      id?: string
    }
  }
}

export interface PreStepDecision {
  kind: 'allow' | 'reject' | string
  messages: ContextMessage[]
  [key: string]: unknown
}

type StepListener = (payload: PreStepPayload, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>

interface EventContextLike {
  on(event: string, listener: StepListener): unknown
}

export interface InstallCloudocCitationContextOptions {
  getSessionCitations: (sessionId: string) => CloudocCitation[]
  clearSessionCitations?: (sessionId: string) => void
}

function createCitationContextMessage(text: string): ContextMessage {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: CLOUDOC_CONTEXT_KIND,
      form: 'snapshot',
      sections: [{ name: CLOUDOC_CONTEXT_KIND, text }],
    },
  }
}

/**
 * Installs the `agent/pre-step` hook that appends lightweight cloud document citations
 * attached via the `@` composer bar so the Agent knows it can call `read_cloudoc` on demand.
 */
export function installCloudocCitationContext(
  ctx: object,
  options: InstallCloudocCitationContextOptions,
): (() => void) | undefined {
  const events = ctx as Partial<EventContextLike>
  if (typeof events.on !== 'function') return undefined

  const listener: StepListener = async (payload, next) => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    if (typeof payload.step === 'number' && payload.step > 0) return decision

    const sessionId = payload.agent?.session?.id
    if (!sessionId) return decision

    const citations = options.getSessionCitations(sessionId)
    if (!citations || citations.length === 0) return decision

    const block = formatCitationsPromptBlock(citations)
    if (!block) return decision

    const alreadyInjected = decision.messages.some((m) => m.source?.kind === CLOUDOC_CONTEXT_KIND)
    if (alreadyInjected) return decision

    options.clearSessionCitations?.(sessionId)

    return {
      ...decision,
      messages: [...decision.messages, createCitationContextMessage(block)],
    }
  }

  const off = events.on('agent/pre-step', listener)
  return typeof off === 'function' ? (off as () => void) : undefined
}
