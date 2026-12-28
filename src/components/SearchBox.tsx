'use client';

import { Search } from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { lifespan } from '@/lib/dates';
import { fullName, searchPeople } from '@/lib/relatives';
import type { Person } from '@/lib/tree';

export function SearchBox({ people, onSelect }: { people: Person[]; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = searchPeople(people, query);

  function choose(id: string) {
    setQuery('');
    (document.activeElement as HTMLElement | null)?.blur();
    onSelect(id);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') setQuery('');
    if (!results.length) return;
    if (event.key === 'Enter') choose(results[active].id);
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setActive((active + step + results.length) % results.length);
  }

  return (
    <div className="search">
      <Search aria-hidden />
      <input
        type="search"
        role="combobox"
        aria-label="Buscar en la familia"
        aria-expanded={results.length > 0}
        aria-controls="search-results"
        aria-activedescendant={results.length ? `result-${active}` : undefined}
        placeholder="Buscar a alguien"
        autoComplete="off"
        value={query}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      {query.trim() && (
        <ul id="search-results" role="listbox" aria-label="Resultados">
          {results.map((person, index) => (
            <li
              key={person.id}
              id={`result-${index}`}
              role="option"
              aria-selected={index === active}
              onPointerEnter={() => setActive(index)}
              onClick={() => choose(person.id)}
            >
              {fullName(person)} <span>{lifespan(person)}</span>
            </li>
          ))}
          {!results.length && <li className="empty">Nadie con ese nombre</li>}
        </ul>
      )}
    </div>
  );
}
