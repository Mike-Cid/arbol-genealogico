'use client';

import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity } from 'd3-zoom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { fullName } from '@/lib/relatives';
import type { Tree } from '@/lib/tree';
import { photoUrl } from './api';

const MAX_ZOOM = 6;
const SWIPE_DISTANCE = 60;

interface Props {
  tree: Tree;
  photos: string[];
  current: string;
  onChange: (hash: string) => void;
  onClose: () => void;
}

/** A photo as large as the screen allows, with the names of everyone in it below. */
export function PhotoViewer({ tree, photos, current, onChange, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const scaleRef = useRef(1);
  const swipeStartRef = useRef<number | null>(null);
  const index = photos.indexOf(current);
  const names = tree.people.filter((person) => person.photos.includes(current)).map(fullName);

  useEffect(() => {
    const dialog = dialogRef.current!;
    if (!dialog.open) dialog.showModal();
  }, []);

  // Every photo starts whole.
  useEffect(() => {
    const stage = select(stageRef.current!);
    const { clientWidth, clientHeight } = stageRef.current!;
    const behavior = zoom<HTMLDivElement, unknown>()
      .scaleExtent([1, MAX_ZOOM])
      .translateExtent([[0, 0], [clientWidth, clientHeight]])
      .on('zoom', ({ transform }) => {
        scaleRef.current = transform.k;
        imageRef.current!.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`;
      });
    stage.call(behavior).call(behavior.transform, zoomIdentity);
    return () => {
      stage.on('.zoom', null);
    };
  }, [current]);

  function move(step: number) {
    const next = photos[index + step];
    if (next) onChange(next);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  }

  /** Swiping changes photo only while it is whole; once enlarged, dragging moves around it. */
  function onPointerDown({ isPrimary, clientX }: PointerEvent) {
    swipeStartRef.current = isPrimary && scaleRef.current === 1 ? clientX : null;
  }

  function onPointerUp({ clientX }: PointerEvent) {
    const distance = swipeStartRef.current === null || scaleRef.current !== 1 ? 0 : clientX - swipeStartRef.current;
    swipeStartRef.current = null;
    if (Math.abs(distance) > SWIPE_DISTANCE) move(distance > 0 ? -1 : 1);
  }

  return (
    <dialog ref={dialogRef} className="viewer" aria-label="Foto ampliada" onClose={onClose} onKeyDown={onKeyDown}>
      <div ref={stageRef} className="viewer-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <img key={current} ref={imageRef} src={photoUrl(current)} alt={`Foto de ${names.join(', ')}`} draggable={false} />
      </div>
      <button type="button" className="viewer-button close" aria-label="Cerrar" onClick={() => dialogRef.current!.close()}><X /></button>
      {index > 0 && (
        <button type="button" className="viewer-button previous" aria-label="Foto anterior" onClick={() => move(-1)}><ChevronLeft /></button>
      )}
      {index < photos.length - 1 && (
        <button type="button" className="viewer-button next" aria-label="Foto siguiente" onClick={() => move(1)}><ChevronRight /></button>
      )}
      <p className="viewer-names" aria-live="polite">
        {names.join(', ')}
        {photos.length > 1 && <span>{index + 1} de {photos.length}</span>}
      </p>
    </dialog>
  );
}
