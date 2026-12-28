import { setTimeout as wait } from 'node:timers/promises';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { SESSION_COOKIE, SESSION_SECONDS, checkLogin, createSession } from '@/lib/auth';
import { HttpError, readBody, respond } from '@/lib/http';

const loginSchema = z.object({ user: z.string(), password: z.string() });
const FAILED_LOGIN_DELAY = 800;

export const POST = (request: Request) =>
  respond(async () => {
    const { user, password } = loginSchema.parse(await readBody(request));
    const role = checkLogin(user.trim(), password);
    if (!role) {
      await wait(FAILED_LOGIN_DELAY);
      throw new HttpError(401, 'El usuario o la contraseña no coinciden.');
    }
    (await cookies()).set(SESSION_COOKIE, createSession(role), {
      httpOnly: true,
      sameSite: 'lax',
      secure: new URL(request.url).protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
      maxAge: SESSION_SECONDS,
      path: '/',
    });
  });

export const DELETE = () => respond(async () => {
    (await cookies()).delete(SESSION_COOKIE);
  });
