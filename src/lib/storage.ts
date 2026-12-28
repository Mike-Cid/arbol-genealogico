import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** The only door to stored data. Keys use "/" like R2 keys do, so R2 can replace these four functions. */
const root = () => path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || 'data');
const fileFor = (key: string) => path.join(root(), key);

function nullIfMissing(error: NodeJS.ErrnoException) {
  if (error.code === 'ENOENT') return null;
  throw error;
}

export async function read(key: string): Promise<Buffer | null> {
  return readFile(fileFor(key)).catch(nullIfMissing);
}

export async function write(key: string, content: Buffer | string): Promise<void> {
  const file = fileFor(key);
  await mkdir(path.dirname(file), { recursive: true });
  // Rename is atomic: a crash half-way never leaves a truncated tree.
  await writeFile(`${file}.tmp`, content);
  await rename(`${file}.tmp`, file);
}

/** Names directly under a prefix, in alphabetical order. */
export async function list(prefix: string): Promise<string[]> {
  const names = (await readdir(fileFor(prefix)).catch(nullIfMissing)) ?? [];
  return names.filter((name) => !name.endsWith('.tmp')).sort();
}

export async function remove(key: string): Promise<void> {
  await rm(fileFor(key), { force: true });
}
