// Barra de la visita virtual, encima de la vista 3D: estancia en la que está, avance con una marca por
// estancia (para saltar a ella), anterior, pausa, siguiente, velocidad, grabar vídeo, pasear desde
// donde está y salir. Se puede minimizar (queda el nombre de la estancia y la pausa); en el móvil la
// vista ocupa la pantalla entera y se sale con el aspa de arriba a la derecha.
// Atajos: espacio (pausa), ← y → (estancia anterior y siguiente), Esc (salir).

import { useEffect, type RefObject } from 'react';
import { isTyping } from '../ui/keys';
import { IconChevronDown, IconChevronUp, IconClose, IconNext, IconPause, IconPlay, IconPrev } from '../ui/icons';

export interface TourUi {
  names: string[];
  stopAt: number[];
  duration: number;
  /** Última estancia a la que ha llegado (−1 al entrar). */
  stop: number;
  playing: boolean;
  /** Ha llegado al final. */
  ended: boolean;
  rate: number;
  recording: boolean;
  note: string | null;
  flash: string | null;
}

export interface TourControls {
  toggle(): void;
  go(i: number): void;
  step(dir: 1 | -1): void;
  setRate(r: number): void;
  record(): void;
  /** Deja la visita y sigue en el paseo libre desde donde está. */
  walkHere(): void;
  exit(): void;
}

export const RATES = [0.5, 1, 2];

export function TourBar({
  ui,
  ctl,
  fillRef,
  canRecord,
  minimized,
  onMinimize,
}: {
  ui: TourUi;
  ctl: TourControls;
  fillRef: RefObject<HTMLDivElement | null>;
  canRecord: boolean;
  minimized: boolean;
  onMinimize(min: boolean): void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ') ctl.toggle();
      else if (e.key === 'ArrowRight') ctl.step(1);
      else if (e.key === 'ArrowLeft') ctl.step(-1);
      else if (e.key === 'Escape') ctl.exit();
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [ctl]);

  const n = ui.names.length;
  const i = Math.max(0, ui.stop);
  const lock = ui.recording;
  return (
    <>
      <CloseButton label="Salir de la visita" onClick={ctl.exit} />
      <div className={`tour ${minimized ? 'is-min' : ''}`} role="region" aria-label="Visita virtual" onPointerDown={(e) => e.stopPropagation()}>
        <div className="tour-head">
          <span className="tour-count">
            {i + 1} / {n}
          </span>
          <strong className="tour-name" data-testid="tour-room">
            {ui.names[i]}
          </strong>
          {ui.recording && <span className="tour-rec">{ui.flash ?? 'Grabando'}</span>}
          {!ui.recording && ui.flash && <span className="tour-flash">{ui.flash}</span>}
          <MinimizeButton minimized={minimized} onMinimize={onMinimize} />
        </div>
        <div className="tour-track">
          <div className="tour-fill" ref={fillRef} />
          {ui.stopAt.map((t, k) => (
            <button
              key={k}
              type="button"
              className={`tour-tick ${k <= ui.stop ? 'is-past' : ''}`}
              style={{ left: `${(t / Math.max(1e-6, ui.duration)) * 100}%` }}
              title={ui.names[k]}
              aria-label={`Ir a ${ui.names[k]}`}
              disabled={lock}
              onClick={() => ctl.go(k)}
            />
          ))}
        </div>
        <div className="tour-buttons">
          <button type="button" className="icon-btn" onClick={() => ctl.step(-1)} disabled={lock} aria-label="Estancia anterior" title="Estancia anterior (←)">
            <IconPrev />
          </button>
          <button type="button" className="icon-btn tour-play" onClick={ctl.toggle} disabled={ui.recording && !!ui.flash} aria-label={ui.playing ? 'Pausa' : ui.ended ? 'Ver otra vez' : 'Seguir'} title={ui.playing ? 'Pausa (espacio)' : 'Seguir (espacio)'}>
            {ui.playing ? <IconPause /> : <IconPlay />}
          </button>
          <button type="button" className="icon-btn" onClick={() => ctl.step(1)} disabled={lock || ui.stop >= n - 1} aria-label="Estancia siguiente" title="Estancia siguiente (→)">
            <IconNext />
          </button>
          <label className="field-inline tour-rate">
            <span>Velocidad</span>
            <select value={ui.rate} onChange={(e) => ctl.setRate(Number(e.target.value))} disabled={lock}>
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {String(r).replace('.', ',')}×
                </option>
              ))}
            </select>
          </label>
          <span className="tour-gap" />
          {canRecord && (
            <button type="button" className={`btn btn-small ${ui.recording ? 'btn-danger' : ''}`} onClick={ctl.record} title={ui.recording ? 'Para y descarga lo grabado' : 'Graba la visita entera, desde la entrada, y la descarga como vídeo'}>
              {ui.recording ? 'Parar y guardar' : 'Grabar vídeo'}
            </button>
          )}
          <button type="button" className="btn btn-small" onClick={ctl.walkHere} disabled={lock} title="Deja la visita y sigue paseando a tu aire desde aquí">
            Pasear desde aquí
          </button>
          <button type="button" className="btn btn-small tour-exit" onClick={ctl.exit} title="Salir de la visita (Esc)">
            Salir
          </button>
        </div>
        {ui.note && <p className="tour-note small muted">{ui.note}</p>}
      </div>
    </>
  );
}

/** Minimizar la barra (o volver a enseñarla), en la visita y en el paseo. */
export function MinimizeButton({ minimized, onMinimize }: { minimized: boolean; onMinimize(min: boolean): void }) {
  const label = minimized ? 'Mostrar los controles' : 'Minimizar los controles';
  return (
    <button type="button" className="icon-btn tour-min-btn" onClick={() => onMinimize(!minimized)} aria-label={label} aria-expanded={!minimized} title={label}>
      {minimized ? <IconChevronUp /> : <IconChevronDown />}
    </button>
  );
}

/** El aspa para salir, arriba a la derecha (solo en el móvil, donde la vista ocupa la pantalla entera). */
export function CloseButton({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button type="button" className="v3d-close" onClick={onClick} onPointerDown={(e) => e.stopPropagation()} aria-label={label} title={label}>
      <IconClose />
    </button>
  );
}
