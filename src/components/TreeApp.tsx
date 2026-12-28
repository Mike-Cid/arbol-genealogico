'use client';

import { LogIn, LogOut, Settings2, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Role } from '@/lib/auth';
import { currentPartners } from '@/lib/relatives';
import type { BackupSummary, Suggestion } from '@/lib/store';
import type { Tree } from '@/lib/tree';
import { AdminDialog } from './AdminDialog';
import { callApi } from './api';
import { Dialog } from './Dialog';
import { LoginDialog } from './LoginDialog';
import { EMPTY_DRAFT, PersonForm } from './PersonForm';
import type { FormExtras, PersonDraft } from './PersonForm';
import { Panel, PersonPanel } from './PersonPanel';
import type { AddedPerson } from './PersonPanel';
import { PhotoPeopleBar } from './PhotoPeopleBar';
import { SearchBox } from './SearchBox';
import { TreeCanvas } from './TreeCanvas';
import { useAction } from './useAction';

interface Props {
  tree: Tree;
  role: Role | null;
  suggestions: Suggestion[];
  backups: BackupSummary[];
}

/** A parent without a partner in the tree, and the child just added to them. */
interface MissingPartner {
  parentId: string;
  child: AddedPerson;
}

export function TreeApp({ tree, role, suggestions, backups }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState<'anyone' | MissingPartner | null>(null);
  const [missingPartner, setMissingPartner] = useState<MissingPartner | null>(null);
  const [pickedIds, setPickedIds] = useState<string[] | null>(null);
  const [searched, setSearched] = useState<{ id: string } | null>(null);
  const [openDialog, setOpenDialog] = useState<'login' | 'admin' | null>(null);
  const { run, error, isBusy } = useAction();
  const selected = tree.people.find(({ id }) => id === selectedId);
  const isEmpty = tree.people.length === 0;
  const nameOf = (id: string) => tree.people.find((person) => person.id === id)?.firstName ?? '';

  function selectPerson(id: string | null) {
    setAdding(null);
    setPickedIds(null);
    setSelectedId(id);
  }

  /** While choosing who is in a photo, a tap adds or removes someone; the owner of the photo always stays. */
  function pick(id: string | null) {
    if (!pickedIds || !id || id === pickedIds[0]) return;
    setPickedIds(pickedIds.includes(id) ? pickedIds.filter((picked) => picked !== id) : [...pickedIds, id]);
  }

  function search(id: string) {
    if (!pickedIds) return selectPerson(id);
    if (!pickedIds.includes(id)) pick(id);
    setSearched({ id });
  }

  function onAdded(child: AddedPerson) {
    const [parentId, otherParentId] = child.parents;
    const parent = tree.people.find(({ id }) => id === parentId);
    if (parent && !otherParentId && !currentPartners(parent).length) setMissingPartner({ parentId, child });
  }

  async function addPerson(draft: PersonDraft, { isParentToo }: FormExtras) {
    const relatives = typeof adding === 'object' && adding
      ? { partners: [adding.parentId], children: isParentToo ? [adding.child.id] : [] }
      : {};
    let id = '';
    const done = await run(async () => {
      ({ id } = await callApi<{ id: string }>('people', 'POST', { ...draft, ...relatives }));
    });
    if (!done) return;
    selectPerson(id);
    onAdded({ id, firstName: draft.firstName, parents: draft.parents });
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) selectPerson(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main>
      {/* Another founder means another family: start again from its first view. */}
      <TreeCanvas
        key={`tree-${tree.founder}`}
        tree={tree}
        selectedId={selected?.id ?? null}
        pickedIds={pickedIds}
        searched={searched}
        onSelect={pickedIds ? pick : selectPerson}
      />

      <header className="topbar">
        <h1>Familia Telleria</h1>
        {!isEmpty && <SearchBox people={tree.people} onSelect={search} />}
        <nav aria-label="Cuenta">
          {role && (
            <button type="button" className="bar-button" onClick={() => { selectPerson(null); setAdding('anyone'); }}>
              <UserPlus aria-hidden /> <span>Añadir</span>
            </button>
          )}
          {role === 'admin' && (
            <button type="button" className="bar-button" onClick={() => setOpenDialog('admin')}>
              <Settings2 aria-hidden /> <span>Administrar</span>
              {suggestions.length > 0 && <b aria-label={`${suggestions.length} sugerencias pendientes`}>{suggestions.length}</b>}
            </button>
          )}
          {role ? (
            <button
              type="button"
              className="bar-button"
              disabled={isBusy}
              onClick={() => { selectPerson(null); run(() => callApi('session', 'DELETE')); }}
            >
              <LogOut aria-hidden /> <span>Salir</span>
            </button>
          ) : (
            <button type="button" className="bar-button" onClick={() => setOpenDialog('login')}>
              <LogIn aria-hidden /> <span>Entrar</span>
            </button>
          )}
        </nav>
      </header>

      {isEmpty && !adding && (
        <div className="empty-tree">
          <h2>El álbum está por empezar</h2>
          <p>
            {role === 'admin' && 'Importa un JSON desde Administrar o añade a la primera persona.'}
            {role === 'family' && 'Añade a la primera persona de la familia.'}
            {!role && 'Entra con tu usuario para añadir a la primera persona.'}
          </p>
        </div>
      )}

      {selected && !adding && !pickedIds && (
        <PersonPanel
          key={`person-${selected.id}`}
          tree={tree}
          person={selected}
          role={role}
          onSelect={selectPerson}
          onPickPeople={() => setPickedIds([selected.id])}
          onAdded={onAdded}
          onClose={() => selectPerson(null)}
        />
      )}
      {pickedIds && (
        <PhotoPeopleBar tree={tree} pickedIds={pickedIds} onRemove={pick} onClose={() => setPickedIds(null)} />
      )}
      {adding && role && (
        <Panel
          title={adding === 'anyone' ? 'Añadir a alguien' : `Pareja de ${nameOf(adding.parentId)}`}
          onClose={() => setAdding(null)}
        >
          <PersonForm
            initial={EMPTY_DRAFT}
            parentOptions={adding === 'anyone' ? tree.people : []}
            childName={adding === 'anyone' ? undefined : adding.child.firstName}
            submitLabel="Añadir al árbol"
            error={error}
            isBusy={isBusy}
            onSubmit={addPerson}
            onCancel={() => setAdding(null)}
          />
        </Panel>
      )}
      {missingPartner && (
        <Dialog title="¿Añadir a su pareja?" onClose={() => setMissingPartner(null)}>
          <p>
            {missingPartner.child.firstName} ya está en el árbol. {nameOf(missingPartner.parentId)} no tiene pareja en el
            árbol. ¿Quieres añadirla ahora?
          </p>
          <div className="form-actions">
            <button type="button" className="button primary" onClick={() => { setAdding(missingPartner); setMissingPartner(null); }}>
              Añadir pareja
            </button>
            <button type="button" className="button" onClick={() => setMissingPartner(null)}>Ahora no</button>
          </div>
        </Dialog>
      )}
      {openDialog === 'login' && <LoginDialog onClose={() => setOpenDialog(null)} />}
      {openDialog === 'admin' && (
        <AdminDialog tree={tree} suggestions={suggestions} backups={backups} onClose={() => setOpenDialog(null)} />
      )}
    </main>
  );
}
