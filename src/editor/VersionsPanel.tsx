// Panel de versiones: estado del borrador, guardar versión, abrir una anterior, editarla y borrarla.

import { useMemo, useRef, useState } from 'react';
import { dateTime } from '../model/format';
import type { Id, VersionInfo } from '../model/types';
import { isDirty, refVersion, useEditor, versionPlan } from '../state/editor';
import { planJson } from '../storage/repository';
import { Confirm, Dialog } from '../ui/Dialog';
import { Help } from '../ui/Help';

export function useDirty(): boolean {
  const plan = useEditor((s) => s.doc.plan);
  const baseJson = useEditor((s) => s.baseJson);
  // Mientras se arrastra algo no se compara en cada movimiento: se mira al soltar.
  const dragging = useEditor((s) => s.gestureBase !== null);
  const checked = useRef(plan);
  if (!dragging) checked.current = plan;
  const p = checked.current;
  return useMemo(() => isDirty({ doc: { plan: p, bg: null }, baseJson }), [p, baseJson]);
}

export function VersionsPanel({ onSave }: { onSave: () => void }) {
  const versions = useEditor((s) => s.versions);
  const baseVersion = useEditor((s) => s.baseVersion);
  const ref = useEditor(refVersion);
  const setRefVersion = useEditor((s) => s.setRefVersion);
  const dirty = useDirty();
  const [confirm, setConfirm] = useState<Id | null>(null);
  const [editing, setEditing] = useState<{ id: Id; replace: boolean } | null>(null);
  const [deleting, setDeleting] = useState<VersionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = versions.find((v) => v.id === baseVersion);
  const byId = new Map(versions.map((v) => [v.id, v]));

  const remove = async (v: VersionInfo) => {
    setError(null);
    try {
      await useEditor.getState().deleteVersion(v.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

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
        <Help summary="Se guarda solo mientras trabajas.">Una versión es una copia fija que puedes volver a abrir, comparar con otras o usar de referencia para las obras.</Help>
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={onSave}>
          Guardar versión…
        </button>
        {base && dirty && (
          <button type="button" className="btn" onClick={() => setEditing({ id: base.id, replace: true })} title="Sustituye el plano de esa versión por el del borrador">
            Guardar en la v{base.number}…
          </button>
        )}
      </div>
      {error && <p className="error small">{error}</p>}
      {ref && (
        <div className="version-ref">
          <label className="field-inline">
            <span>Comparar con</span>
            <select aria-label="Comparar con" value={ref.id} disabled={versions.length < 2} onChange={(e) => void setRefVersion(e.target.value)}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  v{v.number} · {v.name}
                </option>
              ))}
            </select>
          </label>
          <Help summary="La versión de referencia, normalmente el estado actual de la vivienda.">
            Con ella se miden las obras (derribos y muros nuevos), el presupuesto, la hoja impresa, la comparación de versiones y los avisos de estructura.
          </Help>
        </div>
      )}
      <ol className="version-list" reversed>
        {[...versions].reverse().map((v) => {
          const parent = v.parent ? byId.get(v.parent) : null;
          return (
            <li key={v.id} className={v.id === baseVersion ? 'is-base' : ''} aria-current={v.id === baseVersion ? 'true' : undefined}>
              <div className="version-head">
                <span className="version-num">v{v.number}</span>
                <span className="version-name">{v.name}</span>
                {v.id === ref?.id && versions.length > 1 && (
                  <span className="tag" title="Con ella se comparan las obras, el presupuesto y los avisos">
                    Referencia
                  </span>
                )}
              </div>
              <div className="muted small">
                {dateTime(v.date)}
                {v.edited ? ` · cambiada el ${dateTime(v.edited)}` : ''}
                {parent && parent.number !== v.number - 1 ? ` · parte de la v${parent.number}` : ''}
              </div>
              {v.note && <p className="version-note">{v.note}</p>}
              <div className="version-actions">
                {v.id !== baseVersion || dirty ? (
                  <button type="button" className="btn btn-small" onClick={() => (dirty ? setConfirm(v.id) : void open(v.id))}>
                    {v.id === baseVersion ? 'Volver a esta versión' : 'Abrir'}
                  </button>
                ) : (
                  <span className="tag">Abierta</span>
                )}
                <span className="version-tools">
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => setEditing({ id: v.id, replace: false })} aria-label={`Editar la versión ${v.number}`}>
                    Editar…
                  </button>
                  <button type="button" className="btn btn-small btn-ghost btn-danger-quiet" onClick={() => setDeleting(v)} aria-label={`Eliminar la versión ${v.number}`}>
                    Eliminar…
                  </button>
                </span>
              </div>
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
      {editing && <EditVersionDialog id={editing.id} replace={editing.replace} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm
          title={`Eliminar la versión ${deleting.number}`}
          text={<DeleteText v={deleting} />}
          confirm="Eliminar"
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const v = deleting;
            setDeleting(null);
            void remove(v);
          }}
        />
      )}
    </section>
  );
}

/** Qué pasa al borrar una versión: el borrador no cambia, pero lo que dependía de ella sí. */
function DeleteText({ v }: { v: VersionInfo }) {
  const versions = useEditor((s) => s.versions);
  const baseVersion = useEditor((s) => s.baseVersion);
  const obrasRef = useEditor((s) => s.obrasRef);
  const ref = useEditor(refVersion);
  const rest = versions.filter((x) => x.id !== v.id);
  const notes: string[] = [];
  if (v.id === baseVersion) notes.push('El borrador no cambia, pero dejará de partir de una versión: todo lo que tiene contará como cambios sin guardar.');
  if (ref?.id === v.id && rest.length) notes.push(`Es la versión de referencia: pasará a serlo la versión ${rest[0].number}, y las obras y el presupuesto se medirán respecto a ella.`);
  if (obrasRef === v.id && !rest.length) notes.push('Las obras dejarán de verse.');
  return (
    <>
      Se borra del proyecto la versión {v.number} · «{v.name}». No se puede deshacer.
      {notes.map((n) => (
        <span key={n} className="confirm-note">
          {n}
        </span>
      ))}
    </>
  );
}

/**
 * Edita una versión sin crear otra: su nombre y su nota y, si se pide, su plano, que pasa a ser el del
 * borrador.
 */
export function EditVersionDialog({ id, replace: replaceAtStart, onClose }: { id: Id; replace?: boolean; onClose: () => void }) {
  const v = useEditor((s) => s.versions.find((x) => x.id === id));
  const baseVersion = useEditor((s) => s.baseVersion);
  const base = useEditor((s) => s.versions.find((x) => x.id === s.baseVersion));
  const draft = useEditor((s) => s.doc.plan);
  const [name, setName] = useState(v?.name ?? '');
  const [note, setNote] = useState(v?.note ?? '');
  const [replace, setReplace] = useState(!!replaceAtStart);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Solo tiene sentido guardar en ella el borrador si su plano es otro.
  const differs = useMemo(() => {
    const plan = versionPlan(id);
    return !plan || planJson(plan) !== planJson(draft);
  }, [id, draft]);
  if (!v) return null;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const st = useEditor.getState();
      if (replace && differs) await st.saveVersion(name, note, id);
      else await st.renameVersion(id, name, note);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={`Editar la versión ${v.number}`}
      onClose={onClose}
      onSubmit={() => void save()}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="field">
        <span className="field-label">Nota (qué cambia)</span>
        <textarea value={note} rows={3} onChange={(e) => setNote(e.target.value)} />
      </label>
      {differs ? (
        <div className="dialog-option">
          <label className="check">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            Guardar en ella el plano del borrador
          </label>
          <span className="muted small">
            {id === baseVersion
              ? 'Sustituye su plano por el del borrador, con los cambios que tiene. No se crea ninguna versión nueva.'
              : base
                ? `Ojo: el borrador parte de la versión ${base.number}, no de esta. Su plano sustituirá al de esta versión, y el borrador pasará a partir de ella.`
                : 'Su plano se sustituye por el del borrador, y el borrador pasará a partir de ella.'}
          </span>
        </div>
      ) : (
        <p className="muted small">Su plano es igual que el del borrador.</p>
      )}
      {error && <p className="error small">{error}</p>}
    </Dialog>
  );
}

export function SaveVersionDialog({ onClose }: { onClose: () => void }) {
  const versions = useEditor((s) => s.versions);
  const base = useEditor((s) => s.versions.find((v) => v.id === s.baseVersion));
  const dirty = useDirty();
  const number = versions.reduce((m, v) => Math.max(m, v.number), 0) + 1;
  const placeholder = number === 1 ? 'Estado actual' : `Versión ${number}`;
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inBase, setInBase] = useState(false);
  if (inBase && base) return <EditVersionDialog id={base.id} replace onClose={onClose} />;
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
      {base && dirty && (
        <p className="muted small">
          ¿Prefieres no crear otra?{' '}
          <button type="button" className="btn-link" onClick={() => setInBase(true)}>
            Guardar los cambios en la versión {base.number} · {base.name}
          </button>
        </p>
      )}
      {error && <p className="error small">{error}</p>}
    </Dialog>
  );
}
