import { z } from 'zod';
import { readBody, requireRole, respond } from '@/lib/http';
import { resolveSuggestion } from '@/lib/store';

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    await requireRole('admin');
    const { accept } = z.object({ accept: z.boolean() }).parse(await readBody(request));
    await resolveSuggestion((await params).id, accept);
  });
