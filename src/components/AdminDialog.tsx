'use client';

import { Download, Upload } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '@/lib/dates';
import { fullName } from '@/lib/relatives';
import type { BackupSummary, Suggestion } from '@/lib/store';
import type { PersonPatch, Tree } from '@/lib/tree';
import { callApi } from './api';
import { ConfirmButton } from './ConfirmButton';
import { Dialog } from './Dialog';
import { useAction } from './useAction';

const FIELD_LABELS: Record<keyof PersonPatch, string> = {
  firstName: 'Nombre',
  lastName: 'Apellidos',
  birthDate: 'Nacimiento',
  deathDate: 'Fallecimiento',
  birthPlace: 'Lugar de nacimiento',
  notes: 'Notas',
  parents: 'Padres',
  partners: 'Parejas',
  divorced: 'Divorcio de',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

interface Props {
  tree: Tree;
  suggestions: Suggestion[];
  backups: BackupSummary[];
  onClose: () => void;
}

export function AdminDialog({ tree, suggestions, backups, onClose }: Props) {
  const { run, error, isBusy } = useAction();
  const [file, setFile] = useState<File | null>(null);
  const byId = new Map(tree.people.map((person) => [person.id, person]));

  const importFile = () =>
    run(async () => {
      let content: unknown;
      try {
        content = JSON.parse(await file!.text());
      } catch {
        throw new Error('Ese archivo no es un JSON válido.');
      }
      await callApi('tree', 'PUT', content);
      setFile(null);
    });

  function describe(field: keyof PersonPatch, value: string | string[] | undefined) {
    if (!value?.length) return 'vacío';
    if (Array.isArray(value)) return value.map((id) => (byId.has(id) ? fullName(byId.get(id)!) : 'alguien ya quitado')).join(' y ');
    return field === 'birthDate' || field === 'deathDate' ? formatDate(value) : value;
  }

  return (
    <Dialog title="Administrar" onClose={onClose}>
      {error && <p className="error" role="alert">{error}</p>}
      <section>
        <h3>Sugerencias de la familia</h3>
        {!suggestions.length && <p className="hint">No hay ninguna pendiente.</p>}
        <ul className="rows">
          {suggestions.map(({ id, personId, changes, message, createdAt }) => {
            const person = byId.get(personId);
            if (!person) return null;
            return (
              <li key={id}>
                <strong>{fullName(person)}</strong> <small>{when(createdAt)}</small>
                <dl className="changes">
                  {(Object.keys(changes) as (keyof PersonPatch)[]).map((field) => (
                    <div key={field}>
                      <dt>{FIELD_LABELS[field]}</dt>
                      <dd><del>{describe(field, person[field])}</del> <ins>{describe(field, changes[field])}</ins></dd>
                    </div>
                  ))}
                </dl>
                {message && <p className="notes">«{message}»</p>}
                <div className="form-actions">
                  <button type="button" className="button primary" disabled={isBusy} onClick={() => run(() => callApi(`suggestions/${id}`, 'POST', { accept: true }))}>
                    {Object.keys(changes).length ? 'Aplicar' : 'Hecho'}
                  </button>
                  <button type="button" className="button" disabled={isBusy} onClick={() => run(() => callApi(`suggestions/${id}`, 'POST', { accept: false }))}>
                    Descartar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h3>Importar y exportar</h3>
        <p className="hint">Importar sustituye el árbol entero. Antes se guarda una copia del actual.</p>
        <div className="form-actions">
          <label className="button">
            <Upload aria-hidden /> {file ? file.name : 'Elegir JSON'}
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                event.target.value = '';
              }}
            />
          </label>
          <a className="button" href="/api/tree" download><Download aria-hidden /> Exportar</a>
        </div>
        {file && (
          <div className="form-actions">
            <button type="button" className="button primary" disabled={isBusy} onClick={importFile}>
              {tree.people.length ? 'Sustituir el árbol' : 'Importar'}
            </button>
            <button type="button" className="button" onClick={() => setFile(null)}>Cancelar</button>
          </div>
        )}
      </section>
      <section>
        <h3>Copias de seguridad</h3>
        <p className="hint">Una por semana si hay cambios, y otra antes de importar o restaurar. Se guardan las 12 últimas.</p>
        <ul className="rows">
          {backups.map(({ name, createdAt, reason, peopleCount }) => (
            <li key={name} className="backup">
              <span>{when(createdAt)} <small>{reason}, {peopleCount} personas</small></span>
              <ConfirmButton
                question="¿Volver a esta copia?"
                confirmLabel="Restaurar"
                disabled={isBusy}
                onConfirm={() => run(() => callApi(`backups/${name}`, 'POST'))}
              >
                Restaurar
              </ConfirmButton>
            </li>
          ))}
        </ul>
        {!backups.length && <p className="hint">Todavía no hay ninguna.</p>}
      </section>
    </Dialog>
  );
}
