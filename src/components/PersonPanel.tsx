'use client';

import { Pencil, Trash2, UserPlus, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Role } from '@/lib/auth';
import { formatDate } from '@/lib/dates';
import { childrenOf, currentPartners, fullName, peopleToDraw } from '@/lib/relatives';
import type { Person, PersonPatch, Tree } from '@/lib/tree';
import { callApi } from './api';
import { ConfirmButton } from './ConfirmButton';
import { EMPTY_DRAFT, PersonForm } from './PersonForm';
import type { FormExtras, PersonDraft } from './PersonForm';
import { Photos } from './Photos';
import { useAction } from './useAction';

type NewRelative = 'child' | 'partner' | 'parent' | 'sibling';
type Mode = 'view' | 'edit' | NewRelative;

const RELATIVE_LABELS: Record<NewRelative, string> = {
  child: 'Hijo o hija',
  partner: 'Pareja',
  parent: 'Padre o madre',
  sibling: 'Hermano o hermana',
};

export interface AddedPerson {
  id: string;
  firstName: string;
  parents: string[];
}

interface Props {
  tree: Tree;
  person: Person;
  role: Role | null;
  onSelect: (id: string) => void;
  onPickPeople: () => void;
  onAdded: (person: AddedPerson) => void;
  onClose: () => void;
}

/** Children start with the couple as parents, and brothers and sisters with the same ones. */
function initialParents(relative: NewRelative, person: Person): string[] {
  if (relative === 'sibling') return person.parents;
  if (relative !== 'child') return [];
  // With several partners the other parent is a guess, so it is left to choose.
  const partners = currentPartners(person);
  return [person.id, ...(partners.length === 1 ? partners : [])];
}

/** Only those who can really be the parents, never the whole family. */
function parentOptions(tree: Tree, mode: Mode, { id, parents, partners }: Person): Person[] {
  if (mode === 'edit') return tree.people.filter((other) => other.id !== id);
  if (mode === 'child') return tree.people.filter((other) => other.id === id || partners.includes(other.id));
  if (mode === 'sibling') return tree.people.filter((other) => parents.includes(other.id));
  return [];
}

export function PersonPanel({ tree, person, role, onSelect, onPickPeople, onAdded, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('view');
  const [notice, setNotice] = useState('');
  const { run, error, isBusy } = useAction();
  const name = fullName(person);
  const isEdit = mode === 'edit';

  async function submit(draft: PersonDraft, { message }: FormExtras) {
    let id = '';
    const done = await run(async () => {
      if (isEdit) return sendChanges(draft, message);
      ({ id } = await callApi<{ id: string }>('people', 'POST', {
        ...draft,
        partners: mode === 'partner' ? [person.id] : [],
        children: mode === 'parent' ? [person.id] : [],
      }));
    });
    if (!done) return;
    setMode('view');
    if (isEdit) noticeSuggestion();
    else onAdded({ id, firstName: draft.firstName, parents: draft.parents });
  }

  /** The administrator changes the page; the family suggests the change. */
  function sendChanges(changes: PersonPatch, message = '') {
    if (role === 'admin') return callApi(`people/${person.id}`, 'PATCH', changes);
    return callApi('suggestions', 'POST', { personId: person.id, changes, message });
  }

  function noticeSuggestion() {
    if (role === 'family') setNotice('Sugerencia enviada. El administrador la revisará.');
  }

  async function setDivorced(partnerId: string, isDivorced: boolean) {
    const others = person.divorced.filter((id) => id !== partnerId);
    setNotice('');
    if (await run(() => sendChanges({ divorced: isDivorced ? [...others, partnerId] : others }))) noticeSuggestion();
  }

  if (mode !== 'view') {
    const editTitle = role === 'admin' ? `Editar a ${person.firstName}` : 'Sugerir un cambio';
    const editSubmitLabel = role === 'admin' ? 'Guardar' : 'Enviar sugerencia';
    return (
      <Panel title={isEdit ? editTitle : `${RELATIVE_LABELS[mode]} de ${person.firstName}`} onClose={onClose}>
        <PersonForm
          key={mode}
          initial={isEdit ? person : { ...EMPTY_DRAFT, parents: initialParents(mode, person) }}
          parentOptions={parentOptions(tree, mode, person)}
          submitLabel={isEdit ? editSubmitLabel : 'Añadir al árbol'}
          asksForMessage={isEdit && role === 'family'}
          error={error}
          isBusy={isBusy}
          onSubmit={submit}
          onCancel={() => setMode('view')}
        />
      </Panel>
    );
  }

  const byId = new Map(tree.people.map((relative) => [relative.id, relative]));
  const lookUp = (ids: string[]) => ids.map((id) => byId.get(id)!);
  const divorceLabel = role === 'admin' ? 'Se han divorciado' : 'Sugerir divorcio';
  const undoLabel = role === 'admin' ? 'Deshacer divorcio' : 'Sugerir que siguen juntos';
  const relatives: { label: string; people: Person[]; divorce?: boolean }[] = [
    { label: 'Padres', people: lookUp(person.parents) },
    { label: 'Pareja', people: lookUp(currentPartners(person)), divorce: true },
    { label: 'Divorcio', people: lookUp(person.divorced), divorce: false },
    { label: 'Hijos', people: childrenOf(tree, person.id) },
  ].filter(({ people }) => people.length);

  const options = (Object.keys(RELATIVE_LABELS) as NewRelative[]).filter(
    (relative) =>
      (relative !== 'parent' || person.parents.length < 2) && (relative !== 'sibling' || person.parents.length > 0),
  );

  return (
    <Panel title={name} onClose={onClose}>
      {!peopleToDraw(tree).some(({ id }) => id === person.id) && (
        <p className="notice">Ya no se dibuja en el árbol: tras el divorcio hay una nueva pareja y no tuvieron hijos.</p>
      )}
      <Photos tree={tree} person={person} canEdit={role !== null} onPickPeople={onPickPeople} />
      <dl className="facts">
        {(person.birthDate || person.birthPlace) && (
          <div>
            <dt>Nacimiento</dt>
            <dd>{[person.birthDate && formatDate(person.birthDate), person.birthPlace].filter(Boolean).join(', ')}</dd>
          </div>
        )}
        {person.deathDate && (
          <div>
            <dt>Fallecimiento</dt>
            <dd>{formatDate(person.deathDate)}</dd>
          </div>
        )}
        {relatives.map(({ label, people, divorce }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {people.map((relative) => (
                <div key={relative.id} className="relative">
                  <button type="button" className="link" onClick={() => onSelect(relative.id)}>
                    {fullName(relative)}
                  </button>
                  {role && divorce !== undefined && (
                    <button
                      type="button"
                      className="button"
                      disabled={isBusy}
                      aria-label={`${divorce ? divorceLabel : undoLabel}: ${person.firstName} y ${relative.firstName}`}
                      onClick={() => setDivorced(relative.id, divorce)}
                    >
                      {divorce ? divorceLabel : undoLabel}
                    </button>
                  )}
                </div>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      {person.notes && <p className="notes">{person.notes}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {role && (
        <div className="panel-actions">
          <button type="button" className="button" onClick={() => { setNotice(''); setMode('edit'); }}>
            <Pencil aria-hidden /> {role === 'admin' ? 'Editar ficha' : 'Sugerir un cambio'}
          </button>
          <h3>Añadir a la familia</h3>
          <div className="button-grid">
            {options.map((relative) => (
              <button key={relative} type="button" className="button" onClick={() => setMode(relative)}>
                <UserPlus aria-hidden /> {RELATIVE_LABELS[relative]}
              </button>
            ))}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <ConfirmButton
            question={`¿Quitar a ${name} del árbol?`}
            confirmLabel="Quitar"
            disabled={isBusy}
            onConfirm={async () => {
              if (await run(() => callApi(`people/${person.id}`, 'DELETE'))) onClose();
            }}
          >
            <Trash2 aria-hidden /> Quitar del árbol
          </ConfirmButton>
        </div>
      )}
    </Panel>
  );
}

export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside className="panel" aria-label={title}>
      <header className="panel-header">
        <h2>{title}</h2>
        <button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}><X /></button>
      </header>
      {children}
    </aside>
  );
}
