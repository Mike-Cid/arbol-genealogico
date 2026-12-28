'use client';

import { X } from 'lucide-react';
import { fullName } from '@/lib/relatives';
import type { Tree } from '@/lib/tree';
import { PhotoUpload } from './PhotoUpload';

interface Props {
  tree: Tree;
  /** The person the photo was started from, followed by everyone picked. */
  pickedIds: string[];
  onRemove: (id: string) => void;
  onClose: () => void;
}

/** Shown while the user taps on the tree everyone who is in a photo. */
export function PhotoPeopleBar({ tree, pickedIds, onRemove, onClose }: Props) {
  const byId = new Map(tree.people.map((person) => [person.id, person]));
  const [owner, ...others] = pickedIds.flatMap((id) => byId.get(id) ?? []);
  return (
    <aside className="photo-bar" aria-label="Personas de la foto">
      <h2>¿Quién sale con {owner.firstName}?</h2>
      <p className="hint">Toca en el árbol a todos los que salgan, o búscalos arriba.</p>
      {others.length > 0 && (
        <div className="picked-people">
          {others.map((person) => (
            <button key={person.id} type="button" className="chip" aria-label={`Quitar a ${fullName(person)} de la foto`} onClick={() => onRemove(person.id)}>
              {person.firstName} <X aria-hidden />
            </button>
          ))}
        </div>
      )}
      <div className="form-actions">
        <PhotoUpload label="Elegir foto" personIds={pickedIds} onDone={onClose} />
        <button type="button" className="button" onClick={onClose}>Cancelar</button>
      </div>
    </aside>
  );
}
