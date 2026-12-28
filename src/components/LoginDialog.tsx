'use client';

import type { FormEvent } from 'react';
import { callApi } from './api';
import { Dialog } from './Dialog';
import { useAction } from './useAction';

export function LoginDialog({ onClose }: { onClose: () => void }) {
  const { run, error, isBusy } = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    if (await run(() => callApi('session', 'POST', credentials))) onClose();
  }

  return (
    <Dialog title="Entrar" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p>Solo hace falta para cambiar algo. Ver el árbol es libre.</p>
        <label>
          Usuario
          <input name="user" autoComplete="username" autoCapitalize="none" required />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={isBusy}>{isBusy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </Dialog>
  );
}
