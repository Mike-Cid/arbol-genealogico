'use client';

import { ImagePlus } from 'lucide-react';
import { useState } from 'react';
import { callApi } from './api';
import { PhotoEditor } from './PhotoEditor';
import { useAction } from './useAction';

interface Props {
  label: string;
  /** Whose page the photo goes on; the first one is the person it was added from. */
  personIds: string[];
  onDone: () => void;
}

/** A button that asks for photos, lets the user frame each one, and saves them. */
export function PhotoUpload({ label, personIds, onDone }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const { run, error, isBusy } = useAction();
  const [owner, ...companions] = personIds;

  async function save(photo: Blob) {
    const form = new FormData();
    form.set('photo', photo, 'foto.jpg');
    companions.forEach((id) => form.append('with', id));
    if (!(await run(() => callApi(`people/${owner}/photos`, 'POST', form)))) return;
    const [, ...rest] = files;
    setFiles(rest);
    if (!rest.length) onDone();
  }

  return (
    <>
      <label className="button" aria-disabled={isBusy}>
        <ImagePlus aria-hidden /> {label}
        {/* Naming the types makes iPhones convert HEIC to JPEG. */}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={isBusy}
          onChange={(event) => {
            setFiles([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
      </label>
      {files.length > 0 && (
        <PhotoEditor
          key={files.length}
          file={files[0]}
          remaining={files.length - 1}
          isGroup={companions.length > 0}
          error={error}
          isBusy={isBusy}
          onSave={save}
          onClose={() => setFiles([])}
        />
      )}
    </>
  );
}
