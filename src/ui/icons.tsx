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
/** Girar a la izquierda (al contrario que las agujas del reloj). */
export const IconRotateLeft = () => (
  <Icon>
    <path d="M4 4.5v5h5" />
    <path d="M4.4 9.5A8 8 0 1 1 5 15.5" />
    <rect x="9.5" y="9.5" width="5" height="5" rx="0.6" />
  </Icon>
);
/** Girar a la derecha (como las agujas del reloj). */
export const IconRotateRight = () => (
  <Icon>
    <path d="M20 4.5v5h-5" />
    <path d="M19.6 9.5A8 8 0 1 0 19 15.5" />
    <rect x="9.5" y="9.5" width="5" height="5" rx="0.6" />
  </Icon>
);
/** Flecha que señala hacia dónde queda el «arriba» del plano con la vista girada deg grados. */
export const IconNorth = ({ deg }: { deg: number }) => (
  <Icon>
    <g transform={`rotate(${Math.round(deg * 10) / 10} 12 12)`}>
      <path d="M12 3l6 17-6-4.2L6 20z" fill="currentColor" />
    </g>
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
/** Tres puntos en vertical: el menú ⋮. */
export const IconMore = () => (
  <Icon>
    <circle cx="12" cy="5.5" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="12" cy="18.5" r="1.6" fill="currentColor" stroke="none" />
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
export const IconMinus = () => (
  <Icon>
    <path d="M5 12h14" />
  </Icon>
);
/** Enchufe: placa redonda con las dos clavijas. */
export const IconPlug = () => (
  <Icon>
    <circle cx="12" cy="12" r="8" />
    <circle cx="9" cy="12" r="1.2" fill="currentColor" />
    <circle cx="15" cy="12" r="1.2" fill="currentColor" />
  </Icon>
);
/** Estructura: una viga sobre un pilar. */
export const IconLock = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
);
/** Reflejar: dos medias figuras a los lados de un eje. */
export const IconMirror = () => (
  <Icon>
    <path d="M12 3v18" strokeDasharray="2 2.5" />
    <path d="M9 7 4 17h5z" />
    <path d="M15 7l5 10h-5z" fill="currentColor" />
  </Icon>
);
/** Duplicar: dos hojas, una sobre otra. */
export const IconDuplicate = () => (
  <Icon>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Icon>
);
/** Eliminar: papelera. */
export const IconTrash = () => (
  <Icon>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
  </Icon>
);
export const IconColumn = () => (
  <Icon>
    <path d="M3 5h18v4H3z" />
    <path d="M9.5 9v11h5V9" fill="currentColor" />
  </Icon>
);
export const IconAlert = () => (
  <Icon>
    <path d="M12 4l9 16H3z" />
    <path d="M12 10v4.5" />
    <circle cx="12" cy="17.2" r="0.6" fill="currentColor" />
  </Icon>
);
export const IconPrint = () => (
  <Icon>
    <path d="M7 9V3h10v6" />
    <path d="M7 17H4v-7h16v7h-3" />
    <path d="M7 14h10v7H7z" />
  </Icon>
);
export const IconBudget = () => (
  <Icon>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
    <path d="M9 8h6M9 12h6M9 16h3" />
  </Icon>
);
export const IconPlay = () => (
  <Icon>
    <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconPause = () => (
  <Icon>
    <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconPrev = () => (
  <Icon>
    <path d="M6 5v14" />
    <path d="M18 5.5v13L8.5 12z" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconNext = () => (
  <Icon>
    <path d="M18 5v14" />
    <path d="M6 5.5v13l9.5-6.5z" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconClose = () => (
  <Icon size={22}>
    <path d="M6 6l12 12M18 6L6 18" strokeWidth={2} />
  </Icon>
);
export const IconChevronDown = () => (
  <Icon>
    <path d="M6 9.5l6 6 6-6" />
  </Icon>
);
export const IconChevronUp = () => (
  <Icon>
    <path d="M6 14.5l6-6 6 6" />
  </Icon>
);
