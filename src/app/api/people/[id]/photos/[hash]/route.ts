import { requireRole, respond } from '@/lib/http';
import { changeTree } from '@/lib/store';
import { removePhoto, setPortrait } from '@/lib/tree';

type Context = { params: Promise<{ id: string; hash: string }> };

/** Makes this photo the person's portrait in the tree. */
export const PATCH = (_: Request, { params }: Context) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const { id, hash } = await params;
    await changeTree((tree) => setPortrait(tree, id, hash));
  });

export const DELETE = (_: Request, { params }: Context) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const { id, hash } = await params;
    await changeTree((tree) => removePhoto(tree, id, hash));
  });
