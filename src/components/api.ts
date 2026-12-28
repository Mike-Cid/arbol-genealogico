/** Calls the API, gives back its answer, and throws an Error whose message can be shown to the user. */
export async function callApi<T = unknown>(path: string, method: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(`/api/${path}`, {
    method,
    headers: isForm || body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: isForm ? body : JSON.stringify(body),
  }).catch(() => {
    throw new Error('No hay conexión. Comprueba tu internet e inténtalo otra vez.');
  });
  if (response.ok) return response.json();
  const { message } = await response.json().catch(() => ({}));
  throw new Error(message ?? 'Algo ha fallado. Inténtalo otra vez.');
}

export const photoUrl = (hash: string, size?: 'thumb') => `/api/photos/${hash}${size ? `?size=${size}` : ''}`;
