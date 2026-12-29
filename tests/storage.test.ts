import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { GET as getHealth } from '@/app/api/health/route';
import * as storage from '@/lib/storage';

const PAGE_SIZE = 2;
const objects = new Map<string, Buffer>();
let server: Server;
/** What goes wrong with the next requests: a status, or a connection that drops. */
let failures: (number | 'drop')[] = [];

/** The few answers of R2 that the storage relies on. */
beforeAll(async () => {
  server = createServer(async (request, response) => {
    const failure = failures.shift();
    if (failure === 'drop') return request.socket.destroy();
    if (failure) return response.writeHead(failure).end('<Code>Busy</Code>');
    const url = new URL(request.url!, 'http://localhost');
    const [, bucket, ...rest] = url.pathname.split('/');
    const key = rest.join('/');
    const answer = (status: number, body: Buffer | string = '') => response.writeHead(status).end(body);
    if (!request.headers.authorization?.includes('Credential=key/')) return answer(403, '<Code>AccessDenied</Code>');
    if (bucket !== 'bucket') return answer(404, '<Code>NoSuchBucket</Code>');
    if (url.searchParams.has('list-type')) {
      const names = [...objects.keys()].filter((name) => name.startsWith(url.searchParams.get('prefix')!)).sort();
      const start = Number(url.searchParams.get('continuation-token') ?? 0);
      const more = start + PAGE_SIZE < names.length;
      const page = names.slice(start, start + PAGE_SIZE).map((name) => `<Contents><Key>${name}</Key></Contents>`);
      return answer(200, page.join('') + (more ? `<NextContinuationToken>${start + PAGE_SIZE}</NextContinuationToken>` : ''));
    }
    if (request.method === 'PUT') {
      if (!request.headers['content-length']) return answer(411, '<Code>MissingContentLength</Code>');
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk);
      objects.set(key, Buffer.concat(chunks));
      return answer(200);
    }
    if (request.method === 'DELETE') {
      objects.delete(key);
      return answer(204);
    }
    return objects.has(key) ? answer(200, objects.get(key)) : answer(404, '<Code>NoSuchKey</Code>');
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

beforeEach(() => {
  objects.clear();
  failures = [];
  vi.stubEnv('R2_ENDPOINT', `http://localhost:${(server.address() as AddressInfo).port}/`);
  vi.stubEnv('R2_BUCKET', 'bucket');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
});

it('writes, reads, lists every page and removes in R2', async () => {
  const photo = Buffer.from([0, 255, 128, 10]);
  for (const name of ['c', 'a', 'e', 'b', 'd']) await storage.write(`photos/${name}`, photo);
  await storage.write('tree.json', '{"nombre":"José"}');
  expect(await storage.read('photos/a')).toEqual(photo);
  expect((await storage.read('tree.json'))!.toString()).toBe('{"nombre":"José"}');
  expect(await storage.list('photos')).toEqual(['a', 'b', 'c', 'd', 'e']);
  await storage.remove('photos/a');
  expect(await storage.read('photos/a')).toBeNull();
});

it('does not mistake a wrong bucket or a wrong key for an empty tree', async () => {
  vi.stubEnv('R2_BUCKET', 'other');
  await expect(storage.read('tree.json')).rejects.toThrow(/NoSuchBucket/);
  vi.stubEnv('R2_BUCKET', '');
  await expect(storage.read('tree.json')).rejects.toThrow(/R2_BUCKET/);
  vi.stubEnv('R2_BUCKET', 'bucket');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'wrong');
  await expect(storage.read('tree.json')).rejects.toThrow(/403/);
});

it('reports in /api/health whether the data can be reached, without saying why not', async () => {
  const healthy = await getHealth();
  expect([healthy.status, await healthy.json()]).toEqual([200, { status: 'ok' }]);

  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubEnv('R2_BUCKET', 'other');
  const broken = await getHealth();
  expect([broken.status, await broken.json()]).toEqual([503, { status: 'error' }]);
  expect(log).toHaveBeenCalledOnce();
});

it.each([
  ['a dropped connection', ['drop', 'drop']],
  ['a busy bucket', [429, 503, 429, 500]],
] as const)('gets over %s without the caller noticing', async (_, problems) => {
  failures = [...problems];
  await storage.write('tree.json', 'saved');
  failures = [...problems];
  expect((await storage.read('tree.json'))!.toString()).toBe('saved');
  expect(failures).toEqual([]);
}, 15_000);

it('hands fetch the whole body, because Next.js drops the length of a Request object', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch');
  await storage.write('tree.json', 'content');
  const [input, init] = fetchSpy.mock.calls[0];
  expect(input).not.toBeInstanceOf(Request);
  expect(init?.body).toBe('content');
  fetchSpy.mockRestore();
});
