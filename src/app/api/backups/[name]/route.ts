import { requireRole, respond } from '@/lib/http';
import { restoreBackup } from '@/lib/store';

export const POST = (_: Request, { params }: { params: Promise<{ name: string }> }) =>
  respond(async () => {
    await requireRole('admin');
    await restoreBackup((await params).name);
  });
