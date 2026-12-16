import type { CSSProperties } from 'react';
export type WorkspaceIconName =
  | 'home'
  | 'talk'
  | 'habits'
  | 'settings'
  | 'arrow'
  | 'menu'
  | 'close'
  | 'apps'
  | 'logout'
  | 'spark'
  | 'check'
  | 'sun'
  | 'plus'
  | 'chevron'
  | 'mic'
  | 'search'
  | 'edit'
  | 'trash'
  | 'clock'
  | 'keyboard'
  | 'shield';
const paths: Record<WorkspaceIconName, React.ReactNode> = {
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  edit: (
    <>
      <path d="m16 3 5 5-12 12-6 1 1-6Z" />
      <path d="m13 6 5 5" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 16h10" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  home: (
    <>
      <path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M9 21v-8h6v8" />
    </>
  ),
  talk: (
    <>
      <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l-3 2 1.8-5A8.5 8.5 0 1 1 21 11.5Z" />
      <path d="M8 10h8m-8 4h5" />
    </>
  ),
  habits: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="4" />
      <path d="M8 2v4m8-4v4M3 10h18m-13 5 3 3 5-5" />
    </>
  ),
  settings: (
    <>
      <path d="m10 3-.8 2.4-2.1 1.2-2.5-.5-2 3.4 1.7 1.9v2.4l-1.7 1.9 2 3.4 2.5-.5 2.1 1.2.8 2.2h4l.8-2.2 2.1-1.2 2.5.5 2-3.4-1.7-1.9v-2.4l1.7-1.9-2-3.4-2.5.5-2.1-1.2L14 3Z" />
      <circle cx="12" cy="12.5" r="3" />
    </>
  ),
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  apps: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <path d="M14 17.5h7M17.5 14v7" />
    </>
  ),
  logout: (
    <>
      <path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m5-13 5 5-5 5m-7-5h13" />
    </>
  ),
  spark: (
    <>
      <path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z" />
      <path d="m20 2 1 3m-2-1h3" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="m9 5 7 7-7 7" />,
  mic: (
    <>
      <rect x="9" y="2" width="6" height="13" rx="3" />
      <path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6" />
    </>
  ),
};
export function WorkspaceIcon({
  name,
  size = 20,
  style,
}: {
  name: WorkspaceIconName;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      {paths[name]}
    </svg>
  );
}
