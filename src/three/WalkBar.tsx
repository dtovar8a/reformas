// Paseo libre, encima de la vista 3D: la estancia en la que está, «Ir a» otra estancia, un plano
// pequeño con dónde está y hacia dónde mira (un clic en él lleva allí), el mando para andar en las
// pantallas táctiles y Salir. Se puede minimizar; en el móvil la vista ocupa la pantalla entera, sin el
// plano pequeño, y se sale con el aspa de arriba a la derecha. Teclas: W A S D o flechas para andar (← → giran), Mayús para correr y
// Esc para salir. Con Ctrl, las flechas ← → van de lado y ↑ ↓ suben o bajan la mirada sin moverse.

import { useEffect, useRef, type RefObject } from 'react';
import { isTyping } from '../ui/keys';
import type { Vec } from '../model/types';
import { CloseButton, MinimizeButton } from './TourBar';

export interface WalkUi {
  names: string[];
  /** Estancia en la que está (o la última por la que ha pasado); −1 si ninguna. */
  current: number;
  /** Pantalla táctil: el mando en pantalla y la ayuda para el dedo. */
  touch: boolean;
}

export interface WalkControls {
  key(key: string, down: boolean): void;
  clearKeys(): void;
  /** Mando: x a la derecha e y hacia abajo, hasta 1; null al soltarlo. */
  stick(v: Vec | null): void;
  jump(i: number): void;
  /** Clic en el plano pequeño, en píxeles CSS desde su esquina, y su tamaño. */
  mapClick(px: number, py: number, w: number, h: number): void;
  /** Vuelve a dibujar (el plano pequeño, al aparecer o cambiar de tamaño). */
  redraw(): void;
  exit(): void;
}

const ARROWS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
const MOVE_KEYS = new Set(['w', 'a', 's', 'd', 'shift', ...ARROWS]);
/** Lo que se mueve el mando antes de empezar a andar, en partes de su radio. */
const DEAD = 0.12;

export function WalkBar({
  ui,
  ctl,
  mapRef,
  rootRef,
  minimized,
  onMinimize,
}: {
  ui: WalkUi;
  ctl: WalkControls;
  mapRef: RefObject<HTMLCanvasElement | null>;
  rootRef: RefObject<HTMLDivElement | null>;
  minimized: boolean;
  onMinimize(min: boolean): void;
}) {
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || isTyping(e.target) || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      // Ctrl se apunta, pero sin quedarse la tecla: Ctrl+Z, Ctrl+S… siguen funcionando.
      if (k === 'control') return ctl.key(k, true);
      // Con Ctrl, solo las flechas son del paseo (de lado y mirar arriba o abajo).
      if (e.ctrlKey && !ARROWS.has(k)) return;
      if (k === 'escape') ctl.exit();
      else if (MOVE_KEYS.has(k)) {
        // Por si Ctrl se pulsó fuera de la ventana (o se soltó fuera): manda lo que diga la flecha.
        if (ARROWS.has(k)) ctl.key('control', e.ctrlKey);
        ctl.key(k, true);
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!MOVE_KEYS.has(k) && k !== 'control') return;
      // En minúscula: con Mayús pulsada, la letra llega en mayúscula.
      ctl.key(k, false);
    };
    const onBlur = () => ctl.clearKeys();
    window.addEventListener('keydown', onDown, true);
    window.addEventListener('keyup', onUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown, true);
      window.removeEventListener('keyup', onUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [ctl]);

  // El plano pequeño se dibuja en cuanto está en la página, y de nuevo si cambia de tamaño.
  useEffect(() => {
    const cv = mapRef.current;
    if (!cv) return;
    const ro = new ResizeObserver(() => ctl.redraw());
    ro.observe(cv);
    return () => ro.disconnect();
  }, [ctl, mapRef]);

  const knobRef = useRef<HTMLSpanElement>(null);
  const stickAt = (el: HTMLElement, x: number, y: number) => {
    const r = el.getBoundingClientRect();
    const radius = r.width / 2;
    let dx = (x - (r.left + radius)) / radius;
    let dy = (y - (r.top + radius)) / radius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx * radius * 0.6}px, ${dy * radius * 0.6}px)`;
    ctl.stick(Math.hypot(dx, dy) < DEAD ? { x: 0, y: 0 } : { x: dx, y: dy });
  };
  const stickEnd = () => {
    if (knobRef.current) knobRef.current.style.transform = '';
    ctl.stick(null);
  };

  const help = ui.touch
    ? 'Mueve el mando para andar y arrastra para mirar; toca dos veces un sitio (el suelo, un mueble) para ir hasta allí.'
    : 'Anda con W A S D o las flechas (← → giran; con Mayús, más rápido). Con Ctrl, ← → van de lado y ↑ ↓ miran arriba o abajo. Arrastra para mirar y haz doble clic en un sitio (el suelo, un mueble) para ir hasta allí.';

  return (
    <>
      <CloseButton label="Salir del paseo" onClick={ctl.exit} />
      <canvas
        ref={mapRef}
        className="walk-map"
        role="img"
        aria-label="Plano: dónde estás y hacia dónde miras. Haz clic en él para ir a ese sitio."
        title="Haz clic para ir a ese sitio"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          ctl.mapClick(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
        }}
      />
      <div
        className="walk-stick"
        aria-hidden="true"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          stickAt(e.currentTarget, e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) stickAt(e.currentTarget, e.clientX, e.clientY);
        }}
        onPointerUp={stickEnd}
        onPointerCancel={stickEnd}
      >
        <span ref={knobRef} className="walk-knob" />
      </div>
      <div ref={rootRef} className={`tour walk ${minimized ? 'is-min' : ''}`} role="region" aria-label="Paseo" onPointerDown={(e) => e.stopPropagation()}>
        <div className="tour-head">
          <span className="tour-count">Paseo</span>
          <strong className="tour-name" data-testid="walk-room">
            {ui.names[ui.current] ?? '—'}
          </strong>
          <MinimizeButton minimized={minimized} onMinimize={onMinimize} />
        </div>
        <div className="tour-buttons">
          <label className="field-inline">
            <span>Ir a</span>
            <select
              value={ui.current < 0 ? '' : String(ui.current)}
              onChange={(e) => {
                if (e.target.value !== '') ctl.jump(Number(e.target.value));
                // Sin el foco en la lista, las flechas vuelven a servir para andar.
                e.target.blur();
              }}
            >
              {ui.current < 0 && <option value="">—</option>}
              {ui.names.map((n, i) => (
                <option key={i} value={i}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <span className="tour-gap" />
          <button type="button" className="btn btn-small tour-exit" onClick={ctl.exit} title="Salir del paseo (Esc)">
            Salir
          </button>
        </div>
        <p className="tour-note small muted">{help}</p>
      </div>
    </>
  );
}
