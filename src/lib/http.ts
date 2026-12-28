import { cookies } from 'next/headers';
import { ZodError } from 'zod';
import { SESSION_COOKIE, readSession } from './auth';
import type { Role } from './auth';
import { TreeError } from './tree';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function currentRole(): Promise<Role | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requireRole(...allowed: Role[]) {
  const role = await currentRole();
  if (!role) throw new HttpError(401, 'Tu sesión ha caducado. Vuelve a entrar.');
  if (!allowed.includes(role)) throw new HttpError(403, 'Eso solo puede hacerlo el administrador.');
}

export async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'No se han entendido los datos enviados.');
  }
}

/** Runs an action and answers with what it returns, or with an error message the page can show as is. */
export async function respond(action: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json((await action()) ?? { ok: true });
  } catch (error) {
    const message = error instanceof ZodError ? `Revisa la ficha: ${error.issues[0].message}.` : (error as Error).message;
    if (error instanceof HttpError) return Response.json({ message }, { status: error.status });
    if (error instanceof TreeError || error instanceof ZodError) return Response.json({ message }, { status: 422 });
    console.error(error);
    return Response.json({ message: 'Algo ha fallado al guardar. Inténtalo otra vez.' }, { status: 500 });
  }
}
