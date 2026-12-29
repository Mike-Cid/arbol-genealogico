import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkLogin, createSession, readSession } from '@/lib/auth';
import * as store from '@/lib/store';
import { addPhoto, parseTree, removePerson, removePhoto, updatePerson } from '@/lib/tree';

const tree = parseTree({ people: [{ id: 'a', firstName: 'Ana' }, { id: 'b', firstName: 'Blas' }] });
const rename = (firstName: string) => store.changeTree((current) => updatePerson(current, 'a', { firstName }));
const days = (count: number) => vi.setSystemTime(Date.now() + count * 24 * 60 * 60 * 1000);
let dir: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01') });
  dir = mkdtempSync(path.join(tmpdir(), 'tree-'));
  vi.stubEnv('DATA_DIR', dir);
  await store.importTree(tree);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true });
});

describe('backups', () => {
  it('makes one a week at most, and none without changes', async () => {
    await rename('Uno');
    await rename('Dos');
    expect(await store.listBackups()).toHaveLength(1);
    days(8);
    await rename('Dos');
    expect(await store.listBackups()).toHaveLength(1);
    await rename('Tres');
    expect(await store.listBackups()).toHaveLength(2);
  });

  it('keeps the last twelve', async () => {
    for (let week = 0; week < 15; week++) {
      await rename(`Semana ${week}`);
      days(7);
    }
    expect(await store.listBackups()).toHaveLength(12);
  });

  it('backs up before importing and can go back', async () => {
    await rename('Antes');
    await store.importTree({ founder: '', people: [] });
    const [latest] = await store.listBackups();
    expect(latest.reason).toBe('importación');
    await store.restoreBackup(latest.name);
    expect((await store.readTree()).people[0].firstName).toBe('Antes');
    await expect(store.restoreBackup('../tree.json')).rejects.toThrow(/ya no existe/);
  });

  it('does not lose simultaneous changes', async () => {
    await Promise.all([rename('Ana María'), store.changeTree((current) => updatePerson(current, 'b', { notes: 'hola' }))]);
    const { people } = await store.readTree();
    expect([people[0].firstName, people[1].notes]).toEqual(['Ana María', 'hola']);
  });
});

describe('photos', () => {
  const picture = () =>
    sharp({ create: { width: 40, height: 30, channels: 3, background: '#a33' } }).jpeg().toBuffer();
  const storedPhotos = () => readdirSync(path.join(dir, 'photos'));

  it('stores the same photo once', async () => {
    expect(await store.savePhoto(await picture())).toBe(await store.savePhoto(await picture()));
    expect(storedPhotos()).toHaveLength(1);
  });

  it('keeps a removed photo for twelve weeks, then deletes it', async () => {
    const hash = await store.savePhoto(await picture());
    await store.changeTree((current) => addPhoto(current, ['a', 'b'], hash));
    for (const id of ['a', 'b']) {
      expect(storedPhotos()).toEqual([hash]);
      await store.changeTree((current) => removePhoto(current, id, hash));
    }
    days(80);
    await rename('Pronto');
    expect(storedPhotos()).toEqual([hash]);
    days(5);
    await rename('Tarde');
    expect(storedPhotos()).toEqual([]);
  });

  it('rejects files that are not photos', async () => {
    await expect(store.savePhoto(Buffer.from('hola'))).rejects.toThrow(/No se ha podido leer/);
  });
});

describe('suggestions', () => {
  it('stores only what changes and applies it when accepted', async () => {
    await store.addSuggestion('a', { firstName: 'Ana', birthPlace: 'Azpeitia' }, '');
    const [suggestion] = await store.readSuggestions();
    expect(suggestion.changes).toEqual({ birthPlace: 'Azpeitia' });
    await store.resolveSuggestion(suggestion.id, true);
    expect((await store.readTree()).people[0].birthPlace).toBe('Azpeitia');
    expect(await store.readSuggestions()).toEqual([]);
  });

  it('changes nothing when rejected, and goes away with its person', async () => {
    await store.addSuggestion('a', { firstName: 'Otra' }, '');
    await store.resolveSuggestion((await store.readSuggestions())[0].id, false);
    expect((await store.readTree()).people[0].firstName).toBe('Ana');
    await store.addSuggestion('a', { firstName: 'Otra' }, '');
    await store.changeTree((current) => removePerson(current, 'a'));
    expect(await store.readSuggestions()).toEqual([]);
  });
});

describe('sessions', () => {
  beforeEach(() => {
    vi.stubEnv('ADMIN_USER', 'admin');
    vi.stubEnv('ADMIN_PASSWORD', 'one');
    vi.stubEnv('FAMILY_USER', 'familia');
    vi.stubEnv('FAMILY_PASSWORD', '');
    vi.stubEnv('SESSION_SECRET', 'secret');
  });

  it('accepts only the right password, and never an empty one', () => {
    expect(checkLogin('admin', 'one')).toBe('admin');
    expect(checkLogin('admin', 'two')).toBeNull();
    expect(checkLogin('familia', '')).toBeNull();
  });

  it('rejects tampered, expired and outdated sessions', () => {
    const token = createSession('family');
    expect(readSession(token)).toBe('family');
    expect(readSession(token.replace('family', 'admin'))).toBeNull();
    const admin = createSession('admin');
    vi.stubEnv('ADMIN_PASSWORD', 'changed');
    expect(readSession(admin)).toBeNull();
    days(31);
    expect(readSession(token)).toBeNull();
  });
});

it('does not report a failure when the change is saved and only the tidying up fails', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  writeFileSync(path.join(dir, 'suggestions.json'), '{broken');
  await rename('Guardada');
  expect((await store.readTree()).people[0].firstName).toBe('Guardada');
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
