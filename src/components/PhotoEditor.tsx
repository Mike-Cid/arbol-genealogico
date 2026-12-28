'use client';

import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import type { ZoomBehavior } from 'd3-zoom';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Dialog } from './Dialog';

const FRAME = 300;
const MAX_ZOOM = 5;
const MAX_OUTPUT = 1600;
const ARROW_STEP = 12;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [ARROW_STEP, 0], ArrowRight: [-ARROW_STEP, 0], ArrowUp: [0, ARROW_STEP], ArrowDown: [0, -ARROW_STEP],
};

interface Props {
  file: File;
  /** Photos still waiting after this one. */
  remaining: number;
  /** Photos of several people start whole; a single person's start as the round portrait of the tree. */
  isGroup: boolean;
  error: string;
  isBusy: boolean;
  onSave: (photo: Blob) => void;
  onClose: () => void;
}

export function PhotoEditor({ file, remaining, isGroup, error, isBusy, onSave, onClose }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown>>(null);
  const transformRef = useRef(zoomIdentity);
  const [url, setUrl] = useState('');
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [isRound, setIsRound] = useState(!isGroup);
  const [scale, setScale] = useState(1);
  const [readError, setReadError] = useState('');

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const { width, height } = size ?? { width: 1, height: 1 };
  const longSide = Math.max(width, height);
  const frame = isRound
    ? { width: FRAME, height: FRAME }
    : { width: (FRAME * width) / longSide, height: (FRAME * height) / longSide };
  // At zoom 1 the photo covers the frame exactly.
  const cover = Math.max(frame.width / width, frame.height / height);

  useEffect(() => {
    if (!size) return;
    const shown = { width: width * cover, height: height * cover };
    const element = select(frameRef.current!);
    zoomRef.current = zoom<HTMLDivElement, unknown>()
      .extent([[0, 0], [frame.width, frame.height]])
      .translateExtent([[0, 0], [shown.width, shown.height]])
      .scaleExtent([1, MAX_ZOOM])
      .on('zoom', ({ transform }) => {
        transformRef.current = transform;
        imageRef.current!.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`;
        setScale(transform.k);
      });
    element.call(zoomRef.current);
    const centered = zoomIdentity.translate((frame.width - shown.width) / 2, (frame.height - shown.height) / 2);
    element.call(zoomRef.current.transform, centered);
    return () => {
      element.on('.zoom', null);
    };
  }, [size, width, height, cover, frame.width, frame.height]);

  function onKeyDown(event: KeyboardEvent) {
    const move = ARROWS[event.key];
    if (!move) return;
    event.preventDefault();
    select(frameRef.current!).call(zoomRef.current!.translateBy, ...move);
  }

  function save() {
    const { x, y, k } = transformRef.current;
    const source = { width: frame.width / k / cover, height: frame.height / k / cover };
    const shrink = Math.min(1, MAX_OUTPUT / Math.max(source.width, source.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(source.width * shrink);
    canvas.height = Math.round(source.height * shrink);
    const context = canvas.getContext('2d')!;
    // JPEG has no transparency; without this, transparent areas turn black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      imageRef.current!,
      -x / k / cover, -y / k / cover, source.width, source.height,
      0, 0, canvas.width, canvas.height,
    );
    canvas.toBlob(
      (blob) => (blob ? onSave(blob) : setReadError('No se ha podido preparar la foto. Prueba con otra.')),
      'image/jpeg',
      0.92,
    );
  }

  const message = readError || error;
  return (
    <Dialog title="Ajustar la foto" onClose={onClose}>
      <div className="photo-editor">
        <p className="hint">
          Arrastra para encuadrar y acerca con dos dedos, la rueda o la barra.
          {remaining > 0 && ` Después ${remaining === 1 ? 'queda otra foto' : `quedan ${remaining} fotos`}.`}
        </p>
        <div className="crop-stage">
          <div
            ref={frameRef}
            className="crop-frame"
            style={frame}
            tabIndex={0}
            role="group"
            aria-label="Encuadre. Usa las flechas para mover la foto."
            onKeyDown={onKeyDown}
          >
            {url && (
              <img
                ref={imageRef}
                src={url}
                alt=""
                draggable={false}
                style={{ width: width * cover, height: height * cover }}
                onLoad={({ currentTarget }) => setSize({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}
                onError={() => setReadError('No se ha podido leer la foto. Prueba con un JPG, PNG o WebP.')}
              />
            )}
            {isRound && <span className="crop-circle" />}
          </div>
        </div>
        <label className="crop-zoom">
          <ZoomOut aria-hidden />
          <input
            type="range"
            aria-label="Tamaño de la foto"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={scale}
            disabled={!size}
            onChange={({ target }) => select(frameRef.current!).call(zoomRef.current!.scaleTo, Number(target.value))}
          />
          <ZoomIn aria-hidden />
        </label>
        <div className="crop-shapes" role="group" aria-label="Forma">
          <button type="button" className="button" aria-pressed={isRound} onClick={() => setIsRound(true)}>Retrato</button>
          <button type="button" className="button" aria-pressed={!isRound} onClick={() => setIsRound(false)}>Foto entera</button>
        </div>
        {message && <p className="error" role="alert">{message}</p>}
        <div className="form-actions">
          <button type="button" className="button primary" disabled={isBusy || !size || !!readError} onClick={save}>
            {isBusy ? 'Guardando…' : 'Guardar foto'}
          </button>
          <button type="button" className="button" disabled={isBusy} onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </Dialog>
  );
}
