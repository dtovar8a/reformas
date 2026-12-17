// Panel de versiones: estado del borrador, guardar versión y abrir una anterior.

import { useMemo, useState } from 'react';
import { dateTime } from '../model/format';
import type { Id } from '../model/types';
import { isDirty, useEditor } from '../state/editor';
import { Confirm, Dialog } from '../ui/Dialog';

export function useDirty(): boolean {
  const plan = useEditor((s) => s.doc.plan);
  const baseJson = useEditor((s) => s.baseJson);
  return useMemo(() => isDirty({ doc: { plan, bg: null }, baseJson }), [plan, baseJson]);
}

export function VersionsPanel({ onSave }: { onSave: () => void }) {
  const versions = useEditor((s) => s.versions);
  const baseVersion = useEditor((s) => s.baseVersion);
  const dirty = useDirty();
  const [confirm, setConfirm] = useState<Id | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = versions.find((v) => v.id === baseVersion);
  const byId = new Map(versions.map((v) => [v.id, v]));

  const open = async (id: Id) => {
    setError(null);
    try {
      await useEditor.getState().openVersion(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="panel-section">
      <h3 className="panel-title">Versiones</h3>
      <div className={`draft-card ${dirty ? 'is-dirty' : ''}`}>
        <strong>Borrador</strong>
        <span className="muted small">
          {base ? `Parte de la versión ${base.number} · ${base.name}` : 'Todavía no hay ninguna versión guardada.'}
        </span>
        <span className="small">{dirty ? 'Tiene cambios que no están en ninguna versión.' : base ? 'Sin cambios desde esa versión.' : 'Sin cambios.'}</span>
        <span className="muted small">El borrador se guarda solo mientras trabajas. Una versión es una copia fija que puedes volver a abrir.</span>
      </div>
      <button type="button" className="btn btn-primary" onClick={onSave}>
        Guardar versión…
      </button>
      {error && <p className="error small">{error}</p>}
      <ol className="version-list" reversed>
        {[...versions].reverse().map((v) => {
          const parent = v.parent ? byId.get(v.parent) : null;
          return (
            <li key={v.id} className={v.id === baseVersion ? 'is-base' : ''} aria-current={v.id === baseVersion ? 'true' : undefined}>
              <div className="version-head">
                <span className="version-num">v{v.number}</span>
                <span className="version-name">{v.name}</span>
              </div>
              <div className="muted small">
                {dateTime(v.date)}
                {parent && parent.number !== v.number - 1 ? ` · parte de la v${parent.number}` : ''}
              </div>
              {v.note && <p className="version-note">{v.note}</p>}
              {v.id !== baseVersion || dirty ? (
                <button type="button" className="btn btn-small" onClick={() => (dirty ? setConfirm(v.id) : void open(v.id))}>
                  {v.id === baseVersion ? 'Volver a esta versión' : 'Abrir'}
                </button>
              ) : (
                <span className="tag">Abierta</span>
              )}
            </li>
          );
        })}
      </ol>
      {confirm && (
        <Confirm
          title="Abrir otra versión"
          text="El borrador tiene cambios que no están en ninguna versión. Si abres otra, puedes recuperarlos con Deshacer mientras no cierres el proyecto."
          confirm="Abrir"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const id = confirm;
            setConfirm(null);
            void open(id);
          }}
        />
      )}
    </section>
  );
}

export function SaveVersionDialog({ onClose }: { onClose: () => void }) {
  const versions = useEditor((s) => s.versions);
  const number = versions.reduce((m, v) => Math.max(m, v.number), 0) + 1;
  const placeholder = number === 1 ? 'Estado actual' : `Versión ${number}`;
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await useEditor.getState().saveVersion(name, note);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={`Guardar versión ${number}`}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Nombre</span>
        <input value={name} placeholder={placeholder} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="field">
        <span className="field-label">Nota (qué cambia)</span>
        <textarea value={note} rows={3} onChange={(e) => setNote(e.target.value)} placeholder="Por ejemplo: cocina abierta al salón" />
      </label>
      {number === 1 && <p className="muted small">Consejo: guarda la primera versión con el plano tal como está hoy, antes de la reforma.</p>}
      {error && <p className="error small">{error}</p>}
    </Dialog>
  );
}
