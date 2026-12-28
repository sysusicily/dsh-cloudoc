import type { ReactElement } from 'react'

export function CloudocIcon(props: { size?: number }): ReactElement {
  const size = props.size ?? 18
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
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
