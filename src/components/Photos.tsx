'use client';

import { ImagePlus, Trash2, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { fullName } from '@/lib/relatives';
import type { Person, Tree } from '@/lib/tree';
import { callApi, photoUrl } from './api';
import { ConfirmButton } from './ConfirmButton';
import { PhotoUpload } from './PhotoUpload';
import { PhotoViewer } from './PhotoViewer';
import { useAction } from './useAction';

interface Props {
  tree: Tree;
  person: Person;
  canEdit: boolean;
  /** Starts choosing on the tree who else is in the photo. */
  onPickPeople: () => void;
}

export function Photos({ tree, person, canEdit, onPickPeople }: Props) {
  const [chosen, setChosen] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [isEnlarged, setIsEnlarged] = useState(false);
  const { run, error, isBusy } = useAction();
  const { photos } = person;
  const current = photos.includes(chosen) ? chosen : photos[0];
  const others = tree.people.filter(({ id, photos: theirs }) => current && id !== person.id && theirs.includes(current));

  return (
    <section className="photos" aria-label="Fotos">
      {current && (
        <button type="button" className="photo-main" aria-label="Ampliar la foto" onClick={() => setIsEnlarged(true)}>
          <img src={photoUrl(current)} alt={`Foto de ${fullName(person)}`} />
        </button>
      )}
      {current && isEnlarged && (
        <PhotoViewer tree={tree} photos={photos} current={current} onChange={setChosen} onClose={() => setIsEnlarged(false)} />
      )}
      {others.length > 0 && <p className="hint">Con {others.map(({ firstName }) => firstName).join(', ')}</p>}
      {photos.length > 1 && (
        <div className="photo-strip">
          {photos.map((hash, index) => (
            <button key={hash} type="button" aria-label={`Ver foto ${index + 1}`} aria-pressed={hash === current} onClick={() => setChosen(hash)}>
              <img src={photoUrl(hash, 'thumb')} alt="" />
            </button>
          ))}
        </div>
      )}
      {canEdit && (
        <div className="photo-actions">
          <button type="button" className="button" aria-expanded={isAdding} onClick={() => setIsAdding(!isAdding)}>
            <ImagePlus aria-hidden /> Añadir foto
          </button>
          {isAdding && (
            <div className="photo-options" role="group" aria-label="¿Quién sale en la foto?">
              <PhotoUpload label={`Solo ${person.firstName}`} personIds={[person.id]} onDone={() => setIsAdding(false)} />
              <button type="button" className="button" onClick={onPickPeople}>
                <UsersRound aria-hidden /> Añadir personas
              </button>
            </div>
          )}
          {current && !isAdding && (
            <ConfirmButton
              key={current}
              question={`¿Quitar esta foto de la ficha de ${person.firstName}?`}
              confirmLabel="Quitar"
              disabled={isBusy}
              onConfirm={() => run(() => callApi(`people/${person.id}/photos/${current}`, 'DELETE'))}
            >
              <Trash2 aria-hidden /> Quitar foto
            </ConfirmButton>
          )}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
