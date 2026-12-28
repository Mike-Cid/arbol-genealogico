'use client';

import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { fromInputDate, lifespan, toInputDate } from '@/lib/dates';
import { currentPartners, fullName, searchPeople } from '@/lib/relatives';
import type { Person, PersonPatch } from '@/lib/tree';

/** Partners are not part of the form: they are added from the page of the person they are with. */
export type PersonDraft = Required<Omit<PersonPatch, 'partners' | 'divorced'>>;

export const EMPTY_DRAFT: PersonDraft = {
  firstName: '', lastName: '', birthDate: '', deathDate: '', birthPlace: '', notes: '', parents: [],
};

export interface FormExtras {
  message: string;
  isParentToo: boolean;
}

const MAX_LISTED = 8;

interface Props {
  initial: PersonDraft;
  /** People who can be chosen as parents; without any, the form does not ask. */
  parentOptions: Person[];
  /** When adding someone's partner: the child who may be theirs too. */
  childName?: string;
  submitLabel: string;
  asksForMessage?: boolean;
  error: string;
  isBusy: boolean;
  onSubmit: (draft: PersonDraft, extras: FormExtras) => void;
  onCancel: () => void;
}

export function PersonForm({ initial, parentOptions, childName, submitLabel, asksForMessage, error, isBusy, onSubmit, onCancel }: Props) {
  const [parents, setParents] = useState(initial.parents);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    onSubmit(
      {
        firstName: text('firstName'),
        lastName: text('lastName'),
        birthDate: fromInputDate(text('birthDate')),
        deathDate: fromInputDate(text('deathDate')),
        birthPlace: text('birthPlace'),
        notes: text('notes'),
        parents,
      },
      { message: text('message'), isParentToo: form.has('isParentToo') },
    );
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>
        Nombre
        <input name="firstName" defaultValue={initial.firstName} maxLength={80} required autoComplete="off" />
      </label>
      <label>
        Apellidos
        <input name="lastName" defaultValue={initial.lastName} maxLength={120} autoComplete="off" />
      </label>
      {parentOptions.length > 0 && <ParentsField options={parentOptions} selected={parents} onChange={setParents} />}
      {childName && (
        <label className="check">
          <input type="checkbox" name="isParentToo" defaultChecked />
          También es padre o madre de {childName}
        </label>
      )}
      <div className="form-pair">
        <label>
          Nacimiento
          <input name="birthDate" defaultValue={toInputDate(initial.birthDate)} placeholder="14/03/1921" autoComplete="off" />
        </label>
        <label>
          Fallecimiento
          <input name="deathDate" defaultValue={toInputDate(initial.deathDate)} placeholder="Si procede" autoComplete="off" />
        </label>
      </div>
      <p className="hint">Si no sabes la fecha exacta, basta con el año.</p>
      <label>
        Lugar de nacimiento
        <input name="birthPlace" defaultValue={initial.birthPlace} maxLength={120} autoComplete="off" />
      </label>
      <label>
        Notas
        <textarea name="notes" defaultValue={initial.notes} rows={4} maxLength={4000} />
      </label>
      {asksForMessage && (
        <label>
          Mensaje para el administrador
          <textarea name="message" rows={2} maxLength={1000} placeholder="Opcional: cómo lo sabes, qué falta…" />
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button className="button primary" disabled={isBusy}>{isBusy ? 'Guardando…' : submitLabel}</button>
        <button type="button" className="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

interface ParentsFieldProps {
  options: Person[];
  selected: string[];
  onChange: (ids: string[]) => void;
}

function ParentsField({ options, selected, onChange }: ParentsFieldProps) {
  const [query, setQuery] = useState('');
  const chosen = options.filter(({ id }) => selected.includes(id));
  const available = options.filter(({ id }) => !selected.includes(id));
  const hasSearch = options.length > MAX_LISTED;
  // Before typing, offer the few there are or, in a long list, whoever has been with the parent already chosen.
  const offered = hasSearch ? available.filter(({ id }) => chosen.some(({ partners }) => partners.includes(id))) : available;
  const results = query.trim() ? searchPeople(available, query) : offered;

  function choose(person: Person) {
    const partners = currentPartners(person).filter((id) => available.some((other) => other.id === id));
    const isCoupleClear = !selected.length && partners.length === 1;
    onChange([...selected, person.id, ...(isCoupleClear ? partners : [])]);
    setQuery('');
  }

  return (
    <fieldset>
      <legend>Padres</legend>
      {chosen.map((person) => (
        <button
          key={person.id}
          type="button"
          className="chip"
          aria-label={`Quitar a ${fullName(person)} de padres`}
          onClick={() => onChange(selected.filter((id) => id !== person.id))}
        >
          {fullName(person)} <X aria-hidden />
        </button>
      ))}
      {selected.length < 2 && (
        <>
          {hasSearch && (
            <input
              type="search"
              aria-label="Buscar al padre o a la madre"
              placeholder={selected.length ? 'Buscar al otro' : 'Buscar al padre o a la madre'}
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault(); // Enter picks the first result instead of sending the form.
                if (results.length) choose(results[0]);
              }}
            />
          )}
          {results.map((person) => (
            <button key={person.id} type="button" className="result" onClick={() => choose(person)}>
              <Plus aria-hidden /> {fullName(person)} <span>{lifespan(person)}</span>
            </button>
          ))}
          {query.trim() && !results.length && <p>Nadie con ese nombre</p>}
        </>
      )}
    </fieldset>
  );
}
