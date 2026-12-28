import { readBody, requireRole, respond } from '@/lib/http';
import { importTree, readTree } from '@/lib/store';
import { parseTree } from '@/lib/tree';

export async function GET() {
  return new Response(JSON.stringify(await readTree(), null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="arbol-telleria.json"',
      'Cache-Control': 'no-store',
    },
  });
}

export const PUT = (request: Request) =>
  respond(async () => {
    await requireRole('admin');
    await importTree(parseTree(await readBody(request)));
  });
