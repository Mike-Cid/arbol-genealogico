import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AwsV4Signer } from 'aws4fetch';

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

const ATTEMPTS = 6;
const FIRST_WAIT = 200;
const ATTEMPT_TIMEOUT = 20_000;

/** Sends a signed request to the bucket; a missing object gives null and any other failure throws. */
async function askR2(method: string, target: string, body?: Buffer | string): Promise<Buffer | null> {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ENDPOINT || !R2_BUCKET) throw new Error('R2_ENDPOINT and R2_BUCKET are needed to use R2');
  const signer = {
    method,
    url: `${R2_ENDPOINT.replace(/\/$/, '')}/${R2_BUCKET}${target}`,
    accessKeyId: R2_ACCESS_KEY_ID!,
    secretAccessKey: R2_SECRET_ACCESS_KEY!,
    service: 's3',
    region: 'auto',
  };

  // Every request can be safely repeated: writing or removing twice leaves the same result.
  for (let attempt = 1; ; attempt++) {
    let problem: Error;
    try {
      const signal = AbortSignal.timeout(ATTEMPT_TIMEOUT);
      const { url, headers } = await new AwsV4Signer(signer).sign();
      // Never a Request object: Next.js turns its body into a stream without length, which R2 rejects.
      const response = await fetch(url, { method, headers, body: body as BodyInit, cache: 'no-store', signal });
      const content = Buffer.from(await response.arrayBuffer());
      if (response.ok) return content;
      const reason = content.toString();
      // A wrong bucket is also a 404, and must not pass for an empty tree.
      if (response.status === 404 && reason.includes('NoSuchKey')) return null;
      problem = new Error(`R2 answered ${response.status} to ${method} ${target}: ${reason.slice(0, 300)}`);
      if (response.status < 500 && response.status !== 429) attempt = ATTEMPTS;
    } catch (error) {
      problem = new Error(`R2 could not be reached for ${method} ${target}`, { cause: error });
    }
    if (attempt >= ATTEMPTS) throw problem;
    console.warn(`Attempt ${attempt} failed, trying again.`, problem);
    // R2 takes one write per second on the same object, so the waits add up to several seconds.
    await new Promise((resolve) => setTimeout(resolve, FIRST_WAIT * 2 ** (attempt - 1)));
  }
}

const r2: Storage = {
  read: (key) => askR2('GET', `/${key}`),
  async write(key, content) {
    await askR2('PUT', `/${key}`, content);
  },
  async list(prefix) {
    const names: string[] = [];
    let next = '';
    do {
      const query = new URLSearchParams({ 'list-type': '2', prefix: `${prefix}/` });
      if (next) query.set('continuation-token', next);
      const page = (await askR2('GET', `?${query}`))!.toString();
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
