import { useEffect, type MouseEvent, type ReactElement } from 'react'
import { ALL_PROVIDER_IDS, type CloudocProviderId } from '../shared/protocol.js'

export const CLOUDOC_USER_TEXT_NODE_ID = 'cloudoc'
export const CLOUDOC_REF_STYLE_ID = 'dsh-cloudoc-ref-styles'

const PROVIDER_ALT = ALL_PROVIDER_IDS.join('|')
const CLOUDOC_MENTION_PATTERN = new RegExp(
  `#云文档\\[((?:(?!#云文档\\[|\\]\\()[^\\r\\n])+?)\\]\\((${PROVIDER_ALT}):([^)\\s]+)\\)`,
  'g',
)

const PROVIDER_SET: ReadonlySet<string> = new Set<string>(ALL_PROVIDER_IDS)

function isCloudocProviderId(value: string): value is CloudocProviderId {
  return PROVIDER_SET.has(value)
}

export interface CloudocUserTextData {
  readonly provider: CloudocProviderId
  readonly docId: string
  readonly label: string
}

export interface CloudocUserTextNode {
  readonly id: typeof CLOUDOC_USER_TEXT_NODE_ID
  readonly start: number
  readonly end: number
  readonly data: CloudocUserTextData
}

export interface CloudocUserTextRule {
  readonly id: typeof CLOUDOC_USER_TEXT_NODE_ID
  readonly order: number
  match(this: void, text: string, from: number): CloudocUserTextNode | undefined
}

/**
 * Match the nearest `#云文档[title](provider:id)` citation at or after `from`.
 */
export function nextCloudocMention(text: string, from = 0): CloudocUserTextNode | undefined {
  if (from >= text.length) return undefined
  const re = new RegExp(CLOUDOC_MENTION_PATTERN.source, 'g')
  re.lastIndex = Math.max(0, from)
  let match = re.exec(text)
  while (match !== null) {
    const [, rawLabel, rawProvider, rawDocId] = match
    if (rawLabel && rawProvider && rawDocId && isCloudocProviderId(rawProvider)) {
      return {
        id: CLOUDOC_USER_TEXT_NODE_ID,
        start: match.index,
        end: match.index + match[0].length,
        data: {
          provider: rawProvider,
          docId: rawDocId,
          label: rawLabel,
        },
      }
    }
    match = re.exec(text)
  }
  return undefined
}

/**
 * DSH `uiConversation.userText` rule that highlights `#云文档[title](provider:id)`
 * inside user message bubbles and queue previews.
 * Order 15 sits after secret-mask (0) and session (10), before command/skill/plugin (20) and file/folder (30).
 */
export const cloudocReferenceRule: CloudocUserTextRule = {
  id: CLOUDOC_USER_TEXT_NODE_ID,
  order: 15,
  match(text, from) {
    return nextCloudocMention(text, from)
  },
}

/**
 * Distinct teal highlight palette so cloud doc references visually stand apart
 * from DSH's default `--dsw-alias-state-business-primary` (blue) reference chips
 * in both light and dark themes.
 */
const CLOUDOC_REF_CSS = `
.dsh-cloudoc-ref-chip {
  --dsh-cloudoc-ref-fg: #0f766e;
  --dsh-cloudoc-ref-bg: rgba(15, 118, 110, 0.10);
  --dsh-cloudoc-ref-bg-hover: rgba(15, 118, 110, 0.17);
  --dsh-cloudoc-ref-ring: rgba(15, 118, 110, 0.24);
  display: inline;
  max-width: 100%;
  margin: 0 2px;
  padding: 1px 6px 1px 5px;
  border: 0;
  border-radius: 5px;
  background: var(--dsh-cloudoc-ref-bg);
  color: var(--dsh-cloudoc-ref-fg);
  font: inherit;
  font-weight: 500;
  line-height: inherit;
  text-align: inherit;
  white-space: inherit;
  overflow-wrap: anywhere;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
body[data-ds-dark-theme] .dsh-cloudoc-ref-chip {
  --dsh-cloudoc-ref-fg: #2dd4bf;
  --dsh-cloudoc-ref-bg: rgba(45, 212, 191, 0.14);
  --dsh-cloudoc-ref-bg-hover: rgba(45, 212, 191, 0.22);
  --dsh-cloudoc-ref-ring: rgba(45, 212, 191, 0.34);
}
button.dsh-cloudoc-ref-chip {
  cursor: pointer;
  transition: background-color 120ms ease;
}
button.dsh-cloudoc-ref-chip:hover {
  background: var(--dsh-cloudoc-ref-bg-hover);
  text-decoration: underline;
  text-underline-offset: 2px;
}
button.dsh-cloudoc-ref-chip:focus-visible {
  outline: 2px solid var(--dsh-cloudoc-ref-ring);
  outline-offset: 1px;
}
.dsh-cloudoc-ref-icon {
  display: inline;
  width: 1em;
  height: 1em;
  margin-right: 4px;
  vertical-align: -0.125em;
}
`.trim()

export function ensureCloudocRefStyles(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): void {
  if (!doc || doc.getElementById(CLOUDOC_REF_STYLE_ID)) return
  const head = doc.head ?? doc.documentElement
  if (!head) return
  const style = doc.createElement('style')
  style.id = CLOUDOC_REF_STYLE_ID
  style.textContent = CLOUDOC_REF_CSS
  head.appendChild(style)
}

const cloudocUrlByRef = new Map<string, string>()

export function rememberCloudocRefUrl(ref: string, url?: string): void {
  if (!ref || !url) return
  cloudocUrlByRef.set(ref, url)
  if (cloudocUrlByRef.size > 500) {
    const oldest = cloudocUrlByRef.keys().next().value
    if (oldest !== undefined) cloudocUrlByRef.delete(oldest)
  }
}

export function getCloudocRefUrl(ref: string): string | undefined {
  return cloudocUrlByRef.get(ref)
}

export function clearCloudocRefUrls(): void {
  cloudocUrlByRef.clear()
}

export interface CloudocReferenceProps {
  readonly node: CloudocUserTextNode
  readonly raw: string
  readonly interactive?: boolean
}

function CloudDocInlineGlyph(): ReactElement {
  return (
    <svg
      className="dsh-cloudoc-ref-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6.5 19h11a4.5 4.5 0 0 0 .9-8.91A6 6 0 0 0 6.8 8.3 4 4 0 0 0 6.5 19Z" />
      <path d="M9.5 13h5" />
      <path d="M9.5 15.8h3.5" />
    </svg>
  )
}

/**
 * Render one `#云文档[title](provider:id)` citation inside a user message bubble
 * or queue preview using a teal highlight distinct from DSH's default blue chip.
 */
export function CloudocReference({ node, raw, interactive = false }: CloudocReferenceProps): ReactElement {
  useEffect(() => {
    ensureCloudocRefStyles()
  }, [])

  const url = interactive ? getCloudocRefUrl(raw) : undefined
  const contents = (
    <>
      <CloudDocInlineGlyph />
      {node.data.label}
    </>
  )

  if (!url) {
    return (
      <span
        className="dsh-cloudoc-ref-chip"
        data-cloudoc-ref={node.data.provider}
        data-cloudoc-doc-id={node.data.docId}
        title={raw}
      >
        {contents}
      </span>
    )
  }

  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    if (
      event.detail > 1 ||
      (event.detail !== 0 && event.currentTarget.ownerDocument.getSelection()?.isCollapsed === false)
    ) {
      return
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  return (
    <button
      type="button"
      className="dsh-cloudoc-ref-chip"
      data-cloudoc-ref={node.data.provider}
      data-cloudoc-doc-id={node.data.docId}
      title={raw}
      onClick={handleClick}
    >
      {contents}
    </button>
  )
}
