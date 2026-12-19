/**
 * Inline SVG icon set + the orchestrator mark.
 *
 * Everything is drawn in code: no icon fonts, no external images, no SVG
 * packages. Icons inherit currentColor so they follow both DSH themes.
 */
import { useId, type ReactElement } from 'react'

export type IconName =
  | 'board' | 'users' | 'book' | 'sliders' | 'refresh' | 'plus' | 'play' | 'check'
  | 'x' | 'alert' | 'block' | 'clock' | 'chevronDown' | 'chevronRight' | 'lock'
  | 'shield' | 'search' | 'upload' | 'save' | 'sparkles' | 'link' | 'file'
  | 'terminal' | 'message' | 'flag' | 'layers' | 'eye' | 'moon' | 'sun'
  | 'arrowRight' | 'copy' | 'edit' | 'info' | 'wifiOff' | 'zap' | 'gitBranch'
  | 'listChecks' | 'target' | 'cpu' | 'activity' | 'rotate' | 'briefcase'
  | 'code' | 'download' | 'external' | 'circle'

const PATHS: Record<IconName, ReactElement> = {
  board: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  sliders: <><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" /></>,
  refresh: <><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  play: <><path d="M6 3l14 9-14 9V3z" /></>,
  check: <><path d="M20 6 9 17l-5-5" /></>,
  x: <><path d="M18 6 6 18M6 6l12 12" /></>,
  alert: <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 17h.01" /></>,
  block: <><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  chevronDown: <><path d="m6 9 6 6 6-6" /></>,
  chevronRight: <><path d="m9 6 6 6-6 6" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  save: <><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M7 3v6h9V3" /><path d="M7 21v-7h10v7" /></>,
  sparkles: <><path d="m12 2 2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" /><path d="M14 2v6h6" /></>,
  terminal: <><path d="m4 17 6-6-6-6" /><path d="M12 19h8" /></>,
  message: <><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z" /></>,
  flag: <><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><path d="M4 22v-7" /></>,
  layers: <><path d="m12 2 10 5-10 5L2 7l10-5z" /><path d="m2 12 10 5 10-5" /><path d="m2 17 10 5 10-5" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></>,
  moon: <><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  arrowRight: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 16v-5M12 8h.01" /></>,
  wifiOff: <><path d="m2 2 20 20" /><path d="M8.5 16.5a5 5 0 0 1 7 0" /><path d="M5 12.9a10 10 0 0 1 3.5-2.2" /><path d="M15.5 10.7a10 10 0 0 1 3.5 2.2" /><path d="M2 8.8a15 15 0 0 1 4.2-2.6" /><path d="M10.7 5.3a15 15 0 0 1 11.3 3.5" /><path d="M12 20h.01" /></>,
  zap: <><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8z" /></>,
  gitBranch: <><circle cx="6" cy="5" r="2.5" /><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="7" r="2.5" /><path d="M6 7.5v9" /><path d="M18 9.5c0 3.5-4 4.5-7 5.5" /></>,
  listChecks: <><path d="m3 7 2 2 4-4" /><path d="m3 17 2 2 4-4" /><path d="M13 6h8M13 12h8M13 18h8" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
  cpu: <><rect x="5" y="5" width="14" height="14" rx="2" /><rect x="9" y="9" width="6" height="6" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></>,
  activity: <><path d="M22 12h-4l-3 8L9 4l-3 8H2" /></>,
  rotate: <><path d="M3 12a9 9 0 1 0 2.64-6.36" /><path d="M3 3v6h6" /></>,
  briefcase: <><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></>,
  code: <><path d="m16 18 6-6-6-6M8 6l-6 6 6 6" /></>,
  download: <><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 20h16" /></>,
  external: <><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></>,
  circle: <><circle cx="12" cy="12" r="8" /></>,
}

export interface IconProps {
  name: IconName
  size?: number
  className?: string | undefined
  /** Accessible name; when omitted the icon is decorative (aria-hidden). */
  title?: string
  strokeWidth?: number
}

export function Icon({ name, size = 16, className, title, strokeWidth = 1.8 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className === undefined ? 'orch-icon' : `orch-icon ${className}`}
      role={title === undefined ? undefined : 'img'}
      aria-hidden={title === undefined ? true : undefined}
      aria-label={title}
      focusable="false"
    >
      {title === undefined ? null : <title>{title}</title>}
      {PATHS[name]}
    </svg>
  )
}

/**
 * Orchestrator brand mark: three worker nodes fed by one coordinator node,
 * white on an indigo-to-cyan tile. The gradient id is per-instance so the
 * header, empty state, and loading screen can all render it safely.
 */
export function BrandMark({ size = 36 }: { size?: number }) {
  const rawId = useId()
  const id = `orch-mark-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className="orch-brand-mark" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="0.55" stopColor="#4f46e5" />
          <stop offset="1" stopColor="#0891b2" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill={`url(#${id})`} />
      <rect x="1.75" y="1.75" width="36.5" height="36.5" rx="10.25" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
      <g stroke="rgba(255,255,255,0.92)" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M20 14.4 12.4 23.1" />
        <path d="M20 14.4v8.7" />
        <path d="M20 14.4l7.6 8.7" />
      </g>
      <g fill="#ffffff">
        <circle cx="20" cy="11.6" r="3" />
        <circle cx="11.2" cy="26.2" r="2.6" />
        <circle cx="20" cy="26.2" r="2.6" />
        <circle cx="28.8" cy="26.2" r="2.6" />
      </g>
    </svg>
  )
}
