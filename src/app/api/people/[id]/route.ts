import { readBody, requireRole, respond } from '@/lib/http';
import { changeTree } from '@/lib/store';
import { personPatchSchema, removePerson, updatePerson } from '@/lib/tree';

type Context = { params: Promise<{ id: string }> };

export const PATCH = (request: Request, { params }: Context) =>
  respond(async () => {
    await requireRole('admin');
    const { id } = await params;
    const patch = personPatchSchema.parse(await readBody(request));
    await changeTree((tree) => updatePerson(tree, id, patch));
  });

export const DELETE = (_: Request, { params }: Context) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const { id } = await params;
    await changeTree((tree) => removePerson(tree, id));
  });
