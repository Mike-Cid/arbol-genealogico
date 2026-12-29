import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import * as storage from './storage';
import { EMPTY_TREE, TreeError, findPerson, normalizeTree, parseTree, updatePerson } from './tree';
import type { PersonPatch, Tree } from './tree';

const DAY = 24 * 60 * 60 * 1000;
export const BACKUP_INTERVAL = 7 * DAY;
export const MAX_BACKUPS = 12;
const PHOTO_GRACE = MAX_BACKUPS * BACKUP_INTERVAL;

const TREE_KEY = 'tree.json';
const SUGGESTIONS_KEY = 'suggestions.json';
const UNUSED_PHOTOS_KEY = 'unused-photos.json';

export type BackupReason = 'semanal' | 'importación' | 'restauración';
export interface Backup {
  createdAt: string;
  reason: BackupReason;
  tree: Tree;
}
export interface BackupSummary {
  name: string;
  createdAt: string;
  reason: BackupReason;
  peopleCount: number;
}
export interface Suggestion {
  id: string;
  personId: string;
  changes: PersonPatch;
  message: string;
  createdAt: string;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const content = await storage.read(key);
  return content ? JSON.parse(content.toString('utf8')) : fallback;
}
const writeJson = (key: string, value: unknown) => storage.write(key, JSON.stringify(value, null, 2));
const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Writes run one after another. globalThis, because Next can load this module once per route.
const shared = globalThis as typeof globalThis & { storeQueue?: Promise<unknown> };
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = (shared.storeQueue ?? Promise.resolve()).then(task);
  shared.storeQueue = result.catch(() => {});
  return result;
}

// Parsing fills in fields that did not exist when the file was saved.
export const readTree = async () => parseTree(await readJson<unknown>(TREE_KEY, EMPTY_TREE));
export const readSuggestions = () => readJson<Suggestion[]>(SUGGESTIONS_KEY, []);

/** Applies a change to the tree, taking the weekly backup first when one is due. */
export function changeTree(change: (tree: Tree) => Tree | Promise<Tree>, reason: BackupReason = 'semanal') {
  return inOrder(() => applyChange(change, reason));
}

async function applyChange(change: (tree: Tree) => Tree | Promise<Tree>, reason: BackupReason) {
  const current = await readTree();
  const next = normalizeTree(await change(current));
  if (isEqual(current, next)) return;

  await backUp(current, reason);
  await writeJson(TREE_KEY, next);
  // The change is saved by now: reporting a failure here would make people repeat it.
  await tidyUp(next).catch((error) => console.error('Tidying up failed; the next change will try again.', error));
}

/** Drops the suggestions and photos that a new tree leaves behind. */
async function tidyUp(next: Tree) {
  const ids = new Set(next.people.map((person) => person.id));
  const suggestions = await readSuggestions();
  const alive = suggestions.filter((suggestion) => ids.has(suggestion.personId));
  if (alive.length < suggestions.length) await writeJson(SUGGESTIONS_KEY, alive);
  await dropUnusedPhotos(next);
}

async function readBackup(name: string): Promise<Backup | null> {
  const backup = await readJson<Backup | null>(`backups/${name}`, null);
  return backup && { ...backup, tree: parseTree(backup.tree) };
}

async function backUp(tree: Tree, reason: BackupReason) {
  if (tree.people.length === 0) return;
  const names = await storage.list('backups');
  const latest = names.length ? await readBackup(names.at(-1)!) : null;
  if (latest) {
    if (isEqual(latest.tree, tree)) return;
    const age = Date.now() - Date.parse(latest.createdAt);
    if (reason === 'semanal' && age < BACKUP_INTERVAL) return;
  }

  const createdAt = new Date().toISOString();
  const name = `${createdAt.replace(/[:.]/g, '-')}.json`;
  await writeJson(`backups/${name}`, { createdAt, reason, tree } satisfies Backup);
  const expired = [...names, name].slice(0, -MAX_BACKUPS);
  await Promise.all(expired.map((old) => storage.remove(`backups/${old}`)));
}

export async function listBackups(): Promise<BackupSummary[]> {
  const names = await storage.list('backups');
  const summaries = await Promise.all(
    names.map(async (name) => {
      const backup = await readBackup(name);
      return backup && { name, createdAt: backup.createdAt, reason: backup.reason, peopleCount: backup.tree.people.length };
    }),
  );
  return summaries.filter((summary) => summary !== null).reverse();
}

export function restoreBackup(name: string) {
  return changeTree(async () => {
    const names = await storage.list('backups');
    const backup = names.includes(name) ? await readBackup(name) : null;
    if (!backup) throw new TreeError('Esa copia ya no existe.');
    return backup.tree;
  }, 'restauración');
}

export function importTree(tree: Tree) {
  return changeTree(async () => {
    const stored = new Set(await storage.list('photos'));
    return {
      ...tree,
      people: tree.people.map((person) => ({ ...person, photos: person.photos.filter((hash) => stored.has(hash)) })),
    };
  }, 'importación');
}

/** Stores a photo under the hash of its content, so the same photo never takes up space twice. */
export async function savePhoto(original: Buffer): Promise<string> {
  let full: Buffer;
  let thumb: Buffer;
  try {
    // Re-encoding also drops the metadata, including where the photo was taken.
    const image = sharp(original).rotate();
    full = await image.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    thumb = await image.clone().resize(320, 320, { fit: 'cover', position: 'attention' }).webp({ quality: 78 }).toBuffer();
  } catch {
    throw new TreeError('No se ha podido leer la foto. Prueba con un JPG, PNG o WebP.');
  }
  const hash = createHash('sha256').update(full).digest('hex');
  // The thumb goes first: a hash listed under photos/ always has both sizes.
  await storage.write(`thumbs/${hash}`, thumb);
  await storage.write(`photos/${hash}`, full);
  return hash;
}

export function readPhoto(hash: string, size: 'thumb' | 'full') {
  if (!/^[0-9a-f]{64}$/.test(hash)) return Promise.resolve(null);
  return storage.read(`${size === 'thumb' ? 'thumbs' : 'photos'}/${hash}`);
}

/** Deletes photos that neither the tree nor any backup has cited for twelve weeks. */
async function dropUnusedPhotos(tree: Tree) {
  const backups = await Promise.all((await storage.list('backups')).map(readBackup));
  const used = new Set(
    [tree, ...backups.map((backup) => backup?.tree ?? EMPTY_TREE)].flatMap(({ people }) =>
      people.flatMap((person) => person.photos),
    ),
  );
  const previous = await readJson<Record<string, string>>(UNUSED_PHOTOS_KEY, {});
  const unusedSince: Record<string, string> = {};
  for (const hash of await storage.list('photos')) {
    if (used.has(hash)) continue;
    const since = previous[hash] ?? new Date().toISOString();
    if (Date.now() - Date.parse(since) > PHOTO_GRACE) {
      await storage.remove(`photos/${hash}`);
      await storage.remove(`thumbs/${hash}`);
    } else {
      unusedSince[hash] = since;
    }
  }
  if (!isEqual(previous, unusedSince)) await writeJson(UNUSED_PHOTOS_KEY, unusedSince);
}

export function addSuggestion(personId: string, proposed: PersonPatch, message: string) {
  return inOrder(async () => {
    const tree = await readTree();
    const person = findPerson(tree, personId);
    const changes = Object.fromEntries(
      Object.entries(proposed).filter(([field, value]) => !isEqual(value, person[field as keyof PersonPatch])),
    ) as PersonPatch;
    if (!Object.keys(changes).length && !message) throw new TreeError('No has cambiado nada todavía.');
    updatePerson(tree, personId, changes); // Rejects impossible relationships before the admin sees them.
    const suggestion = { id: randomUUID(), personId, changes, message, createdAt: new Date().toISOString() };
    await writeJson(SUGGESTIONS_KEY, [...(await readSuggestions()), suggestion]);
  });
}

export function resolveSuggestion(id: string, accept: boolean) {
  return inOrder(async () => {
    const suggestion = (await readSuggestions()).find((candidate) => candidate.id === id);
    if (!suggestion) throw new TreeError('Esa sugerencia ya está resuelta.');
    if (accept) await applyChange((tree) => updatePerson(tree, suggestion.personId, suggestion.changes), 'semanal');
    await writeJson(SUGGESTIONS_KEY, (await readSuggestions()).filter((candidate) => candidate.id !== id));
  });
}
