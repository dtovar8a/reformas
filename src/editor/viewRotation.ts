// Giro de la vista 2D para las capas del plano: el dibujo gira con la vista, pero los textos, las
// cotas y los candados se dibujan derechos, para que se lean en pantalla (y en la hoja impresa).

import { createContext, useContext } from 'react';

/** Giro de la vista en grados (horario); 0 sin girar. */
export const ViewRotation = createContext(0);

export const useViewRotation = (): number => useContext(ViewRotation);

/** Giro que deja derecho en pantalla lo que se dibuja en (x, y); nada si la vista no está girada. */
export const uprightAt = (rot: number, x: number, y: number): string | undefined => (rot % 360 ? `rotate(${Math.round(-rot * 100) / 100} ${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100})` : undefined);
