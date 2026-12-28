import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AwsClient } from 'aws4fetch';

/** The only door to stored data. Keys look like "photos/abc". */
interface Storage {
  read(key: string): Promise<Buffer | null>;
  write(key: string, content: Buffer | string): Promise<void>;
  /** Names directly under a prefix, in alphabetical order. */
  list(prefix: string): Promise<string[]>;
  remove(key: string): Promise<void>;
}

const root = () => path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || 'data');
const fileFor = (key: string) => path.join(root(), key);

function nullIfMissing(error: NodeJS.ErrnoException) {
  if (error.code === 'ENOENT') return null;
  throw error;
}

const folder: Storage = {
  read: (key) => readFile(fileFor(key)).catch(nullIfMissing),
  async write(key, content) {
    const file = fileFor(key);
    await mkdir(path.dirname(file), { recursive: true });
    // Rename is atomic: a crash half-way never leaves a truncated tree.
    await writeFile(`${file}.tmp`, content);
    await rename(`${file}.tmp`, file);
  },
  async list(prefix) {
    const names = (await readdir(fileFor(prefix)).catch(nullIfMissing)) ?? [];
    return names.filter((name) => !name.endsWith('.tmp')).sort();
  },
  remove: (key) => rm(fileFor(key), { force: true }),
};

/** Sends a signed request to the bucket; a missing object gives null and any other failure throws. */
async function askR2(method: string, target: string, body?: Buffer | string): Promise<Response | null> {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ENDPOINT || !R2_BUCKET) throw new Error('R2_ENDPOINT and R2_BUCKET are needed to use R2');
  const client = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID!,
    secretAccessKey: R2_SECRET_ACCESS_KEY!,
    service: 's3',
    region: 'auto',
    retries: 3,
  });
  const url = `${R2_ENDPOINT.replace(/\/$/, '')}/${R2_BUCKET}${target}`;
  const response = await client.fetch(url, { method, body: body as BodyInit, cache: 'no-store' });
  if (response.ok) return response;
  const reason = await response.text();
  // A wrong bucket is also a 404, and must not pass for an empty tree.
  if (response.status === 404 && reason.includes('NoSuchKey')) return null;
  throw new Error(`R2 answered ${response.status} to ${method} ${target}: ${reason.slice(0, 300)}`);
}

const r2: Storage = {
  async read(key) {
    const response = await askR2('GET', `/${key}`);
    return response && Buffer.from(await response.arrayBuffer());
  },
  async write(key, content) {
    await askR2('PUT', `/${key}`, content);
  },
  async list(prefix) {
    const names: string[] = [];
    let next = '';
    do {
      const query = new URLSearchParams({ 'list-type': '2', prefix: `${prefix}/` });
      if (next) query.set('continuation-token', next);
      const page = await (await askR2('GET', `?${query}`))!.text();
      for (const [, key] of page.matchAll(/<Key>([^<]+)<\/Key>/g)) names.push(key.slice(prefix.length + 1));
      next = /<NextContinuationToken>([^<]+)</.exec(page)?.[1] ?? '';
    } while (next);
    return names.sort();
  },
  async remove(key) {
    await askR2('DELETE', `/${key}`);
  },
};

export const usesR2 = () => Boolean(process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);
const storage = () => (usesR2() ? r2 : folder);

export const read: Storage['read'] = (key) => storage().read(key);
export const write: Storage['write'] = (key, content) => storage().write(key, content);
export const list: Storage['list'] = (prefix) => storage().list(prefix);
export const remove: Storage['remove'] = (key) => storage().remove(key);
