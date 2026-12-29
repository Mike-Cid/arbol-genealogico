import { read } from '@/lib/storage';

const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

/** Says whether the site is up and can reach its data. The reason of a failure stays in the server log. */
export async function GET() {
  try {
    await read('tree.json');
    return Response.json({ status: 'ok' }, NO_STORE);
  } catch (error) {
    console.error(error);
    return Response.json({ status: 'error' }, { ...NO_STORE, status: 503 });
  }
}
