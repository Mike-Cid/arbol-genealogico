import { requireRole, respond } from '@/lib/http';
import { changeTree } from '@/lib/store';
import { removePhoto } from '@/lib/tree';

export const DELETE = (_: Request, { params }: { params: Promise<{ id: string; hash: string }> }) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const { id, hash } = await params;
    await changeTree((tree) => removePhoto(tree, id, hash));
  });
