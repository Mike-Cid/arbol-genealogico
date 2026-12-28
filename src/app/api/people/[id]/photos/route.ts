import { HttpError, requireRole, respond } from '@/lib/http';
import { changeTree, readTree, savePhoto } from '@/lib/store';
import { addPhoto, findPerson } from '@/lib/tree';

const MAX_PHOTO_BYTES = 20 * 1024 * 1024;

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    await requireRole('admin', 'family');
    const { id } = await params;
    if (Number(request.headers.get('content-length')) > MAX_PHOTO_BYTES) {
      throw new HttpError(413, 'La foto pesa más de 20 MB. Prueba con una más pequeña.');
    }
    const form = await request.formData();
    const photo = form.get('photo');
    if (!(photo instanceof File)) throw new HttpError(400, 'Falta la foto.');
    // "with" lists the relatives who also appear in the photo.
    const ids = [id, ...form.getAll('with').map(String)];
    const tree = await readTree();
    ids.forEach((personId) => findPerson(tree, personId));
    const hash = await savePhoto(Buffer.from(await photo.arrayBuffer()));
    await changeTree((current) => addPhoto(current, ids, hash));
  });
