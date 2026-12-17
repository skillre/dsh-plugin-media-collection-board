/**
 * Small line-art icon set (16px grid, currentColor). No emoji, no external
 * assets — matches DSH's own thin-stroke icon language.
 */
import React from 'react'

export interface IconProps {
  size?: number
  filled?: boolean
}

function Svg(props: IconProps & { children: React.ReactNode }): React.ReactElement {
  const size = props.size ?? 16
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {props.children}
    </svg>
  )
}

export function IconSearch(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2 13.5 13.5" />
    </Svg>
  )
}

export function IconClose(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8" />
    </Svg>
  )
}

export function IconPlus(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M8 2.8v10.4M2.8 8h10.4" />
    </Svg>
  )
}

export function IconSettings(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2 4.6h6.2M11.4 4.6H14M2 8h2M6.2 8H14M2 11.4h5.2M10.5 11.4H14" />
      <circle cx="9.8" cy="4.6" r="1.5" />
      <circle cx="4.6" cy="8" r="1.5" />
      <circle cx="8.9" cy="11.4" r="1.5" />
    </Svg>
  )
}

export function IconSliders(props: IconProps): React.ReactElement {
  return <IconSettings {...props} />
}

export function IconStar(props: IconProps): React.ReactElement {
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 16 16"
      fill={props.filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 2.1l1.78 3.66 4.02.58-2.9 2.84.68 4.02L8 11.3 4.42 13.2l.68-4.02L2.2 6.34l4.02-.58z" />
    </svg>
  )
}

export function IconNote(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M3 2.6h7.2l2.8 2.8v8H3z" />
      <path d="M5.4 7.4h5M5.4 10h3.4" />
    </Svg>
  )
}

export function IconChevronRight(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M6 3.6 10.4 8 6 12.4" />
    </Svg>
  )
}

export function IconMore(props: IconProps): React.ReactElement {
  return (
    <svg width={props.size ?? 16} height={props.size ?? 16} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="3.6" cy="8" r="1.15" fill="currentColor" />
      <circle cx="8" cy="8" r="1.15" fill="currentColor" />
      <circle cx="12.4" cy="8" r="1.15" fill="currentColor" />
    </svg>
  )
}

export function IconInbox(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.4 8.6 4 3.4h8l1.6 5.2v3.8H2.4z" />
      <path d="M2.4 8.6h3.2l.8 1.6h3.2l.8-1.6h3.2" />
    </Svg>
  )
}

export function IconTag(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.4 3.6v4.1l5.4 5.4a1.2 1.2 0 0 0 1.7 0l2.4-2.4a1.2 1.2 0 0 0 0-1.7L6.5 3.6H2.4z" />
      <circle cx="5" cy="6.2" r="1" />
    </Svg>
  )
}

export function IconSidebar(props: IconProps & { opened?: boolean }): React.ReactElement {
  return (
    <Svg {...props}>
      <rect x="2.2" y="2.6" width="11.6" height="10.8" rx="1.5" />
      <path d="M6.2 2.6v10.8" />
      {props.opened === false ? <path d="M9 6.2 11 8l-2 1.8" /> : <path d="M11 6.2 9 8l2 1.8" />}
    </Svg>
  )
}

export function IconExpand(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M6 2.5H2.5V6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
    </Svg>
  )
}

export function IconCollapse(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.5 6H6V2.5M13.5 6H10V2.5M10 13.5V10h3.5M6 13.5V10H2.5" />
    </Svg>
  )
}

export function IconArrowLeft(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M9.6 3.4 5 8l4.6 4.6" />
    </Svg>
  )
}

export function IconCopy(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <rect x="5.4" y="5.4" width="7.6" height="7.6" rx="1.5" />
      <path d="M10.6 5.4V4A1.4 1.4 0 0 0 9.2 2.6H4A1.4 1.4 0 0 0 2.6 4v5.2A1.4 1.4 0 0 0 4 10.6h1.4" />
    </Svg>
  )
}

export function IconRefresh(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M13.2 8.2A5.2 5.2 0 1 1 11.6 4.5" />
      <path d="M13.4 2.5v2.9h-2.9" />
    </Svg>
  )
}

export function IconExternal(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M9.2 2.6h4.2v4.2M13.4 2.6 7.6 8.4M6.6 3.6H3.9A1.3 1.3 0 0 0 2.6 4.9v7.2a1.3 1.3 0 0 0 1.3 1.3h7.2a1.3 1.3 0 0 0 1.3-1.3V9.4" />
    </Svg>
  )
}

export function IconList(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M5.4 4h8M5.4 8h8M5.4 12h8" />
      <circle cx="2.9" cy="4" r="0.7" fill="currentColor" stroke="none" />
      <circle cx="2.9" cy="8" r="0.7" fill="currentColor" stroke="none" />
      <circle cx="2.9" cy="12" r="0.7" fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function IconGrid(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <rect x="2.4" y="2.4" width="4.6" height="4.6" rx="1" />
      <rect x="9" y="2.4" width="4.6" height="4.6" rx="1" />
      <rect x="2.4" y="9" width="4.6" height="4.6" rx="1" />
      <rect x="9" y="9" width="4.6" height="4.6" rx="1" />
    </Svg>
  )
}

export function IconFilter(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2 3.6h12M4.4 8h7.2M6.6 12.4h2.8" />
    </Svg>
  )
}

export function IconMenu(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
    </Svg>
  )
}

export function IconTasks(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8" r="5.4" />
      <path d="M8 5v3.2l2.2 1.3" />
    </Svg>
  )
}

export function IconChat(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.6 3.6h10.8v7.2H7.4l-3 2.4v-2.4H2.6z" />
    </Svg>
  )
}

export function IconTrash(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.8 4.4h10.4M6 4.4V2.8h4v1.6M4.2 4.4l.6 8.8h6.4l.6-8.8" />
    </Svg>
  )
}

export function IconCheck(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M3 8.3l3.2 3.2L13 4.8" />
    </Svg>
  )
}

export function IconFolder(props: IconProps): React.ReactElement {
  return (
    <Svg {...props}>
      <path d="M2.2 4.1h4.1l1.4 1.5h6.1v6.8H2.2z" />
    </Svg>
  )
}

/** Portrait card with a bookmark notch — the plugin's own mark. */
export function IconCardBookmark(props: IconProps): React.ReactElement {
  const size = props.size ?? 17
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3.9" y="2" width="10.2" height="14" rx="2.3" />
      <path d="M10.9 2.2v4.9l-1.5-1.25L7.9 7.1V2.2" />
    </svg>
  )
}

/** Compact return-to-collection mark: a bookmark with a leftward return arrow. */
export function IconCollectionReturn(props: IconProps): React.ReactElement {
  const size = props.size ?? 16
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 7.1h5.2M4.6 4.5 2 7.1l2.6 2.6" />
      <path d="M8.2 2.3h5.3v11.4L10.85 11.6 8.2 13.7z" />
    </svg>
  )
}
