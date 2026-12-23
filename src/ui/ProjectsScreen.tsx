// Lista de proyectos: crear, abrir, editar datos, exportar e importar (en .zip) y eliminar. Con los
// proyectos en GitHub, también el estado de la sincronización, los avisos de los cambios hechos a la vez en
// otro dispositivo (se arreglan solos) y lo que falle (con Reintentar y Revisar la conexión).

import { useCallback, useEffect, useRef, useState } from 'react';
import { date } from '../model/format';
import { flushSave } from '../state/pendingSave';
import { GitHubFileStore } from '../storage/githubStore';
import type { ProjectInput, ProjectSummary, Repository } from '../storage/repository';
import { exportProjects, importProjects, importSummary } from '../storage/transfer';
import { Confirm, Dialog } from './Dialog';
import { downloadBlob } from './download';
import { IconPlus } from './icons';
import { SyncBadge, useSyncStatus } from './SyncBadge';
import { ThemeToggle } from './theme';

interface Props {
  repo: Repository;
  onOpen: (dir: string) => void;
  /** Cambiar dónde se guardan los proyectos (con github, directamente la conexión con GitHub). */
  onChangeStorage: (github?: boolean) => void;
}

export function ProjectsScreen({ repo, onOpen, onChangeStorage }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProjectSummary | 'new' | null>(null);
  const [removing, setRemoving] = useState<ProjectSummary | null>(null);
  // Exportando o importando (texto del botón) y lo que ha pasado al importar.
  const [busy, setBusy] = useState<string | null>(null);
  const [report, setReport] = useState<{ text: string; errors: string[] } | null>(null);
  const [resolving, setResolving] = useState<{ dir: string; keep: 'mine' | 'theirs' } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sync = useSyncStatus(repo.fs);
  const revision = sync?.revision ?? 0;

  const reload = useCallback(async () => {
    try {
      setProjects(await repo.list());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [repo]);

  // Lo que llega de GitHub (revision) vuelve a leer la lista.
  useEffect(() => {
    void reload();
  }, [reload, revision]);

  // Al entrar en la lista, se baja lo nuevo de GitHub (y se sube lo pendiente del proyecto que se acaba de cerrar).
  useEffect(() => {
    void repo.fs.refresh?.();
  }, [repo]);

  const where = repo.fs.kind === 'carpeta' ? `en la carpeta «${repo.fs.label}»` : repo.fs.kind === 'github' ? `en GitHub («${repo.fs.label}»)` : 'en este navegador';
  // Los conflictos se arreglan solos; aquí, solo los que no se han podido (algo dañado).
  const conflicts = sync?.stuck ?? [];
  const nameOf = (dir: string) => (dir === '' ? 'Tus muebles y precios propios' : `«${projects?.find((p) => p.dir === dir)?.meta.name ?? dir}»`);

  const doExport = async (list: ProjectSummary[], file: string) => {
    setBusy('export');
    setReport(null);
    try {
      // Lo último del proyecto que se acaba de cerrar, ya guardado.
      await flushSave();
      downloadBlob(await exportProjects(repo, list.map((p) => p.dir)), file);
    } catch (e) {
      setError(`No se ha podido exportar: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const doImport = async (files: File[]) => {
    if (!files.length) return;
    setBusy('import');
    setReport(null);
    try {
      const run = () =>
        importProjects(
          repo,
          files.map((f) => ({ name: f.name, data: f })),
        );
      // En GitHub, todo lo importado sube junto, en un commit.
      const r = repo.fs instanceof GitHubFileStore ? await repo.fs.batch(run) : await run();
      setReport({ text: importSummary(r), errors: r.errors });
      await reload();
    } catch (e) {
      setError(`No se ha podido importar: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="projects">
      <header className="projects-head">
        <div>
          <p className="eyebrow">Diseño de viviendas</p>
          <h1>Reformas</h1>
        </div>
        <div className="head-actions">
          <span className="muted small">Proyectos guardados {where}</span>
          <SyncBadge fs={repo.fs} />
          <button type="button" className="btn btn-ghost" onClick={() => onChangeStorage()}>
            Cambiar
          </button>
          <ThemeToggle />
        </div>
      </header>

      <main className="projects-main">
        <div className="projects-bar">
          <h2>Proyectos</h2>
          <div className="projects-bar-actions">
            <button type="button" className="btn" disabled={!!busy} title="Proyectos exportados desde Reformas (.zip), uno o varios a la vez" onClick={() => fileRef.current?.click()}>
              {busy === 'import' ? 'Importando…' : 'Importar…'}
            </button>
            {!!projects?.length && (
              <button
                type="button"
                className="btn"
                disabled={!!busy}
                title="Todos los proyectos en un .zip, con tus muebles y tus precios"
                onClick={() => void doExport(projects, `Reformas - proyectos ${new Date().toISOString().slice(0, 10)}.zip`)}
              >
                {busy === 'export' ? 'Exportando…' : 'Exportar todos'}
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              <IconPlus /> Nuevo proyecto
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip"
            multiple
            hidden
            data-testid="import-file"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              void doImport(files);
            }}
          />
        </div>
        {report && (
          <div className={report.errors.length ? 'warn-box import-report' : 'import-report'} role="status">
            {report.text && <p>{report.text}</p>}
            {report.errors.map((m) => (
              <p key={m}>{m}</p>
            ))}
            <button type="button" className="btn-link" onClick={() => setReport(null)}>
              Cerrar
            </button>
          </div>
        )}
        {sync?.state === 'error' && (
          <div className="warn-box sync-error-box" role="alert">
            <p>
              <strong>No se puede sincronizar con GitHub.</strong> {sync.message} Lo de este dispositivo sigue guardado aquí
              {sync.pending ? ' y se subirá cuando se pueda' : ''}.
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn-small" onClick={() => repo.fs instanceof GitHubFileStore && void repo.fs.sync()}>
                Reintentar
              </button>
              <button type="button" className="btn btn-small" onClick={() => onChangeStorage(true)}>
                Revisar la conexión
              </button>
            </div>
          </div>
        )}
        {!!sync?.notices.length && (
          <div className="import-report sync-notices" role="status">
            {sync.notices.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
            <button type="button" className="btn-link" onClick={() => repo.fs instanceof GitHubFileStore && void repo.fs.dismissNotices()}>
              Entendido
            </button>
          </div>
        )}
        {conflicts.length > 0 && (
          <div className="warn-box conflict-box" role="alert">
            <p>
              <strong>Ha cambiado aquí y en otro dispositivo, y no se ha podido juntar solo</strong> (algo está dañado). No se ha perdido nada, pero no se
              sincroniza hasta que elijas con qué quedarte. Si dudas, exporta antes el proyecto.
            </p>
            <ul className="conflict-list">
              {conflicts.map((dir) => (
                <li key={dir}>
                  <span className="conflict-name">{nameOf(dir)}</span>
                  <button type="button" className="btn btn-small" onClick={() => setResolving({ dir, keep: 'mine' })}>
                    Quedarme con lo de este dispositivo
                  </button>
                  <button type="button" className="btn btn-small" onClick={() => setResolving({ dir, keep: 'theirs' })}>
                    Quedarme con lo de GitHub
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {projects === null && !error && <p className="muted">Cargando…</p>}
        {projects?.length === 0 && (
          <div className="empty">
            <p>Todavía no hay proyectos.</p>
            <p className="muted">Crea uno por vivienda o por reforma, por ejemplo «Reforma Mayor, 1 2ºB».</p>
          </div>
        )}
        <ul className="project-grid">
          {projects?.map((p) => (
            <li key={p.dir} className={`project-card${conflicts.includes(p.dir) ? ' has-conflict' : ''}`}>
              <button type="button" className="project-open" onClick={() => onOpen(p.dir)}>
                <span className="project-name">{p.meta.name}</span>
                {p.meta.address && <span className="project-address">{p.meta.address}</span>}
                <span className="project-meta">
                  {p.versions === 0 ? 'Sin versiones' : p.versions === 1 ? '1 versión' : `${p.versions} versiones`} · modificado el {date(p.meta.modified)}
                </span>
                {p.meta.notes && <span className="project-notes">{p.meta.notes}</span>}
                {conflicts.includes(p.dir) && <span className="project-conflict">Conflicto con otro dispositivo</span>}
              </button>
              <div className="project-actions">
                <button type="button" className="btn btn-small" onClick={() => setEditing(p)}>
                  Editar datos
                </button>
                <button type="button" className="btn btn-small" disabled={!!busy} title="El proyecto en un .zip, con sus versiones y su plano de fondo, para guardarlo o llevarlo a otro sitio" onClick={() => void doExport([p], `${p.meta.name}.zip`)}>
                  Exportar
                </button>
                <button type="button" className="btn btn-small btn-danger-quiet" onClick={() => setRemoving(p)}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      </main>

      {editing && (
        <ProjectDialog
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (editing === 'new') {
              const created = await repo.create(input);
              setEditing(null);
              onOpen(created.dir);
            } else {
              await repo.saveMeta(editing.dir, { ...editing.meta, ...input, modified: new Date().toISOString() });
              setEditing(null);
              await reload();
            }
          }}
        />
      )}
      {resolving && (
        <Confirm
          title={resolving.keep === 'mine' ? 'Quedarme con lo de este dispositivo' : 'Quedarme con lo de GitHub'}
          text={
            resolving.keep === 'mine' ? (
              <>Lo de este dispositivo en {nameOf(resolving.dir)} se sube a GitHub y sustituye a lo que guardó el otro dispositivo (queda en el historial de GitHub).</>
            ) : (
              <>Se trae lo de GitHub para {nameOf(resolving.dir)} y se descartan los cambios de este dispositivo que no se habían subido. Si quieres guardarlos, exporta antes el proyecto.</>
            )
          }
          confirm={resolving.keep === 'mine' ? 'Subir lo de aquí' : 'Traer lo de GitHub'}
          danger={resolving.keep === 'theirs'}
          onCancel={() => setResolving(null)}
          onConfirm={async () => {
            const { dir, keep } = resolving;
            setResolving(null);
            try {
              if (repo.fs instanceof GitHubFileStore) await repo.fs.resolve(dir, keep);
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
            await reload();
          }}
        />
      )}
      {removing && (
        <Confirm
          title="Eliminar proyecto"
          text={
            <>
              Se borra «{removing.meta.name}» con su plano, su borrador y {removing.versions === 1 ? 'su versión' : `sus ${removing.versions} versiones`}. No se puede deshacer.
            </>
          }
          confirm="Eliminar"
          danger
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const dir = removing.dir;
            setRemoving(null);
            try {
              await repo.remove(dir);
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
            await reload();
          }}
        />
      )}
    </div>
  );
}

function ProjectDialog({ initial, onClose, onSave }: { initial: ProjectSummary | null; onClose: () => void; onSave: (input: ProjectInput) => Promise<void> }) {
  const [name, setName] = useState(initial?.meta.name ?? '');
  const [address, setAddress] = useState(initial?.meta.address ?? '');
  const [notes, setNotes] = useState(initial?.meta.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!name.trim()) {
      setError('El proyecto necesita un nombre.');
      return;
    }
    setBusy(true);
    try {
      await onSave({ name, address, notes });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={initial ? 'Datos del proyecto' : 'Nuevo proyecto'}
      onClose={onClose}
      onSubmit={() => void submit()}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {initial ? 'Guardar' : 'Crear y abrir'}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Reforma Mayor, 1 2ºB" autoFocus required />
      </label>
      <label className="field">
        <span className="field-label">Dirección</span>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Calle, número, piso, ciudad" />
      </label>
      <label className="field">
        <span className="field-label">Notas</span>
        <textarea value={notes} rows={3} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {initial && initial.dir !== initial.meta.name && (
        <p className="muted small">La carpeta del proyecto sigue llamándose «{initial.dir}».</p>
      )}
      {error && <p className="error small">{error}</p>}
    </Dialog>
  );
}
