import { z } from 'zod';
import { isPartialDate } from './dates';
import { fullName, guessFounder } from './relatives';

const MAX_PARENTS = 2;

/** An error whose message is written for the person using the page. */
export class TreeError extends Error {}

const partialDate = z
  .string()
  .refine((value) => value === '' || isPartialDate(value), 'fecha no válida (usa AAAA, AAAA-MM o AAAA-MM-DD)');

const idList = z.array(z.string().min(1)).max(50);

const editableFields = {
  firstName: z.string().trim().min(1, 'falta el nombre').max(80),
  lastName: z.string().trim().max(120),
  birthDate: partialDate,
  deathDate: partialDate,
  birthPlace: z.string().trim().max(120),
  notes: z.string().trim().max(4000),
  parents: idList,
  partners: idList,
  divorced: idList,
};

export const personPatchSchema = z.object(editableFields).partial();

const personFields = {
  firstName: editableFields.firstName,
  lastName: editableFields.lastName.default(''),
  birthDate: partialDate.default(''),
  deathDate: partialDate.default(''),
  birthPlace: editableFields.birthPlace.default(''),
  notes: editableFields.notes.default(''),
  parents: idList.default([]),
  partners: idList.default([]),
  /** Partners this person is divorced from; always a subset of partners. */
  divorced: idList.default([]),
};

export const newPersonSchema = z.object({ ...personFields, children: idList.default([]) });

const treeSchema = z.object({
  /** Whose family this is: blood relatives are counted from this person. */
  founder: z.string().default(''),
  people: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        ...personFields,
        photos: z.array(z.string().regex(/^[0-9a-f]{64}$/, 'foto no válida')).default([]),
        /** The photo chosen for the tree, if any; always one of photos. */
        portrait: z.string().default(''),
      }),
    )
    .max(5000),
});

export type Tree = z.infer<typeof treeSchema>;
export type Person = Tree['people'][number];
export type PersonPatch = z.infer<typeof personPatchSchema>;
export type NewPerson = z.infer<typeof newPersonSchema>;

export const EMPTY_TREE: Tree = { founder: '', people: [] };

export function parseTree(input: unknown): Tree {
  const result = treeSchema.safeParse(input);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    const where = typeof path[1] === 'number' ? ` (persona ${path[1] + 1}, ${String(path[2] ?? 'ficha')})` : '';
    throw new TreeError(`El JSON no tiene el formato esperado${where}: ${message}`);
  }
  return normalizeTree(result.data);
}

/** Checks every relationship and makes partnerships and divorces mutual. Two people who share a child count as partners. */
export function normalizeTree(tree: Tree): Tree {
  const byId = new Map(tree.people.map((person) => [person.id, person]));
  if (byId.size !== tree.people.length) throw new TreeError('Hay dos personas con el mismo identificador.');

  const partners = new Map(tree.people.map((person) => [person.id, new Set<string>()]));
  const divorced = new Map(tree.people.map((person) => [person.id, new Set<string>()]));
  const pair = (a: string, b: string) => {
    partners.get(a)!.add(b);
    partners.get(b)!.add(a);
  };

  for (const person of tree.people) {
    for (const id of [...person.parents, ...person.partners]) {
      if (!byId.has(id)) throw new TreeError(`${fullName(person)} apunta a alguien que no está en el árbol («${id}»).`);
      if (id === person.id) throw new TreeError(`${fullName(person)} no puede ser familiar de sí mismo/a.`);
    }
    if (new Set(person.parents).size > MAX_PARENTS) {
      throw new TreeError(`${fullName(person)} ya tiene dos padres.`);
    }
    person.partners.forEach((id) => pair(person.id, id));
  }
  for (const { parents } of tree.people) {
    const [first, second] = new Set(parents);
    if (second) pair(first, second);
  }
  for (const person of tree.people) {
    for (const id of person.divorced) {
      if (!partners.get(person.id)!.has(id)) continue;
      divorced.get(person.id)!.add(id);
      divorced.get(id)!.add(person.id);
    }
  }
  assertNoAncestorCycle(tree, byId);

  return {
    founder: byId.has(tree.founder) ? tree.founder : guessFounder(tree.people),
    people: tree.people.map((person) => ({
      ...person,
      parents: [...new Set(person.parents)],
      partners: [...partners.get(person.id)!],
      divorced: [...divorced.get(person.id)!],
      photos: [...new Set(person.photos)],
      portrait: person.photos.includes(person.portrait) ? person.portrait : '',
    })),
  };
}

function assertNoAncestorCycle(tree: Tree, byId: Map<string, Person>) {
  const done = new Set<string>();
  const open = new Set<string>();
  const visit = (id: string) => {
    if (done.has(id)) return;
    const person = byId.get(id)!;
    if (open.has(id)) throw new TreeError(`${fullName(person)} aparece como su propio antepasado.`);
    open.add(id);
    person.parents.forEach(visit);
    open.delete(id);
    done.add(id);
  };
  tree.people.forEach(({ id }) => visit(id));
}

export function findPerson(tree: Tree, id: string): Person {
  const person = tree.people.find((candidate) => candidate.id === id);
  if (!person) throw new TreeError('Esa persona ya no está en el árbol.');
  return person;
}

export function addPerson(tree: Tree, id: string, { children, ...data }: NewPerson): Tree {
  children.forEach((child) => findPerson(tree, child));
  const people = tree.people.map((person) =>
    children.includes(person.id) ? { ...person, parents: [...person.parents, id] } : person,
  );
  return normalizeTree({ ...tree, people: [...people, { ...data, id, photos: [], portrait: '' }] });
}

export function updatePerson(tree: Tree, id: string, patch: PersonPatch): Tree {
  findPerson(tree, id);
  const withoutId = (ids: string[]) => ids.filter((other) => other !== id);
  const people = tree.people.map((person) => {
    if (person.id === id) return { ...person, ...patch };
    // The edited person's lists decide, so what is removed there is removed on both sides.
    return {
      ...person,
      partners: patch.partners ? withoutId(person.partners) : person.partners,
      divorced: patch.divorced ? withoutId(person.divorced) : person.divorced,
    };
  });
  return normalizeTree({ ...tree, people });
}

export function removePerson(tree: Tree, id: string): Tree {
  findPerson(tree, id);
  const withoutId = (ids: string[]) => ids.filter((other) => other !== id);
  const people = tree.people
    .filter((person) => person.id !== id)
    .map((person) => ({
      ...person,
      parents: withoutId(person.parents),
      partners: withoutId(person.partners),
      divorced: withoutId(person.divorced),
    }));
  return normalizeTree({ ...tree, people });
}

/** Puts one photo on the page of everyone who appears in it. */
export function addPhoto(tree: Tree, ids: string[], hash: string): Tree {
  ids.forEach((id) => findPerson(tree, id));
  const people = tree.people.map((person) =>
    ids.includes(person.id) ? { ...person, photos: [...person.photos, hash] } : person,
  );
  return normalizeTree({ ...tree, people });
}

export function setPortrait(tree: Tree, id: string, hash: string): Tree {
  if (!findPerson(tree, id).photos.includes(hash)) throw new TreeError('Esa foto ya no está en la ficha.');
  const people = tree.people.map((person) => (person.id === id ? { ...person, portrait: hash } : person));
  return normalizeTree({ ...tree, people });
}

export function removePhoto(tree: Tree, id: string, hash: string): Tree {
  findPerson(tree, id);
  const people = tree.people.map((person) =>
    person.id === id ? { ...person, photos: person.photos.filter((photo) => photo !== hash) } : person,
  );
  return normalizeTree({ ...tree, people });
}
