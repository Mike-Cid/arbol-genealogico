import { randomUUID } from 'node:crypto';
import { readBody, requireRole, respond } from '@/lib/http';
import { changeTree } from '@/lib/store';
import { addPerson, newPersonSchema } from '@/lib/tree';

export const POST = (request: Request) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const person = newPersonSchema.parse(await readBody(request));
    const id = randomUUID();
    await changeTree((tree) => addPerson(tree, id, person));
    return { id };
  });
