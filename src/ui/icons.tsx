// Iconos de trazo, 24 × 24, en el color del texto.

import type { ReactNode } from 'react';

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const IconSelect = () => (
  <Icon>
    <path d="M5 3l14 8-6 1.6L10 19z" />
  </Icon>
);
export const IconWall = () => (
  <Icon>
    <path d="M4 5h16v4H8v10H4z" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconDoor = () => (
  <Icon>
    <path d="M3 20h4M17 20h4M7 20V6" />
    <path d="M7 6a14 14 0 0 1 14 14" strokeDasharray="2 2.2" />
  </Icon>
);
export const IconWindow = () => (
  <Icon>
    <rect x="3" y="9" width="18" height="6" />
    <path d="M3 12h18" />
  </Icon>
);
export const IconSofa = () => (
  <Icon>
    <path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" />
    <path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z" />
    <path d="M5 18v2M19 18v2" />
  </Icon>
);
export const IconMeasure = () => (
  <Icon>
    <path d="M3 16L16 3l5 5L8 21z" />
    <path d="M7 12l2 2M10 9l2 2M13 6l2 2" />
  </Icon>
);
export const IconHand = () => (
  <Icon>
    <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.6-2.2L3 15.5a1.6 1.6 0 0 1 2.4-2.1L8 16" />
  </Icon>
);
export const IconUndo = () => (
  <Icon>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Icon>
);
export const IconRedo = () => (
  <Icon>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H10a6 6 0 0 0 0 12h3" />
  </Icon>
);
export const IconFit = () => (
  <Icon>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Icon>
);
export const IconBack = () => (
  <Icon>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
export const IconTheme = () => (
  <Icon>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
  </Icon>
);
export const IconPlus = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
