'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
  question: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}

export function ConfirmButton({ children, question, confirmLabel, disabled, onConfirm }: Props) {
  const [isAsking, setIsAsking] = useState(false);
  if (!isAsking) {
    return (
      <button type="button" className="button danger" disabled={disabled} onClick={() => setIsAsking(true)}>
        {children}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <button
        type="button"
        className="button danger solid"
        disabled={disabled}
        onClick={() => {
          setIsAsking(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </button>
      <button type="button" className="button" autoFocus onClick={() => setIsAsking(false)}>
        Cancelar
      </button>
    </div>
  );
}
