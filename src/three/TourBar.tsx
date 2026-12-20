// Barra de la visita virtual, encima de la vista 3D: estancia en la que está, avance con una marca por
// estancia (para saltar a ella), anterior, pausa, siguiente, velocidad, grabar vídeo, pasear desde
// donde está y salir.
// Atajos: espacio (pausa), ← y → (estancia anterior y siguiente), Esc (salir).

import { useEffect, type RefObject } from 'react';
import { isTyping } from '../ui/keys';
import { IconNext, IconPause, IconPlay, IconPrev } from '../ui/icons';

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

export function TourBar({ ui, ctl, fillRef, canRecord }: { ui: TourUi; ctl: TourControls; fillRef: RefObject<HTMLDivElement | null>; canRecord: boolean }) {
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
    <div className="tour" role="region" aria-label="Visita virtual" onPointerDown={(e) => e.stopPropagation()}>
      <div className="tour-head">
        <span className="tour-count">
          {i + 1} / {n}
        </span>
        <strong className="tour-name" data-testid="tour-room">
          {ui.names[i]}
        </strong>
        {ui.recording && <span className="tour-rec">{ui.flash ?? 'Grabando'}</span>}
        {!ui.recording && ui.flash && <span className="tour-flash">{ui.flash}</span>}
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
        <button type="button" className="btn btn-small" onClick={ctl.exit} title="Salir de la visita (Esc)">
          Salir
        </button>
      </div>
      {ui.note && <p className="tour-note small muted">{ui.note}</p>}
    </div>
  );
}
