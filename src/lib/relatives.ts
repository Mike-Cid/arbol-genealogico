import type { Person, Tree } from './tree';

export const fullName = (person: Pick<Person, 'firstName' | 'lastName'>) =>
  `${person.firstName} ${person.lastName}`.trim();

export const childrenOf = (tree: Tree, id: string) => tree.people.filter((person) => person.parents.includes(id));

export const currentPartners = ({ partners, divorced }: Person) => partners.filter((id) => !divorced.includes(id));

const plain = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** The first people whose name contains every word typed, ignoring accents and capitals. */
export function searchPeople(people: Person[], query: string): Person[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return people.filter((person) => words.every((word) => plain(fullName(person)).includes(word))).slice(0, 8);
}

export const byBirth = (a: Person, b: Person) => (a.birthDate || '9999').localeCompare(b.birthDate || '9999');

function indexFamily(people: Person[]) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const children = new Map<string, string[]>(people.map(({ id }) => [id, []]));
  for (const { id, parents } of people) parents.forEach((parent) => children.get(parent)!.push(id));
  return { byId, children };
}

/** Everyone reached from the starting ids by following `next`, the starting ids included. */
function reach(from: string[], next: (id: string) => string[]): Set<string> {
  const found = new Set(from);
  for (const id of found) next(id).forEach((relative) => found.add(relative));
  return found;
}

/** The person without parents who has the most descendants; the first one listed wins a tie. */
export function guessFounder(people: Person[]): string {
  const { children } = indexFamily(people);
  let founder = '';
  let largest = 0;
  for (const { id, parents } of people) {
    if (parents.length) continue;
    const { size } = reach([id], (current) => children.get(current)!);
    if (size > largest) [founder, largest] = [id, size];
  }
  return founder;
}

/** The person, their partners, and everyone they descend from or who descends from them. */
export function directLine(tree: Tree, id: string): Set<string> {
  const { byId, children } = indexFamily(tree.people);
  return new Set([
    ...byId.get(id)!.partners,
    ...reach([id], (current) => byId.get(current)!.parents),
    ...reach([id], (current) => children.get(current)!),
  ]);
}

/**
 * The founder's blood relatives, each with the branch they belong to: the position of the founder's child
 * they descend from, or -1 outside those branches. Whoever had children with the founder counts as well.
 */
export function bloodBranches(tree: Tree): Map<string, number> {
  const { byId, children } = indexFamily(tree.people);
  const founder = byId.get(tree.founder);
  if (!founder) return new Map();

  const ancestors = reach([founder.id], (id) => byId.get(id)!.parents);
  const relatives = reach([...ancestors], (id) => children.get(id)!);
  const branches = new Map([...relatives].map((id) => [id, -1]));
  const ownChildren = children.get(founder.id)!.map((id) => byId.get(id)!).sort(byBirth);
  ownChildren.forEach((child, index) => {
    child.parents.forEach((parent) => branches.set(parent, -1));
    reach([child.id], (id) => children.get(id)!).forEach((id) => branches.set(id, index));
  });
  return branches;
}

/**
 * The people to draw. A divorced couple without children is separated once either of them has a new partner,
 * and whoever was only in the family through that couple is left out.
 */
export function peopleToDraw(tree: Tree): Person[] {
  const { byId, children } = indexFamily(tree.people);
  const hasNewPartner = (person: Person) => person.partners.length > person.divorced.length;
  const isOver = (person: Person, partnerId: string) =>
    person.divorced.includes(partnerId) &&
    !children.get(person.id)!.some((id) => byId.get(id)!.parents.includes(partnerId)) &&
    (hasNewPartner(person) || hasNewPartner(byId.get(partnerId)!));

  const people = tree.people.map((person) => ({
    ...person,
    partners: person.partners.filter((id) => !isOver(person, id)),
  }));
  if (!tree.founder) return people;

  const drawn = new Map(people.map((person) => [person.id, person]));
  const connected = (from: Map<string, Person>) =>
    reach([tree.founder], (id) => [...from.get(id)!.partners, ...from.get(id)!.parents, ...children.get(id)!]);
  const before = connected(byId);
  const after = connected(drawn);
  return people.filter(({ id }) => after.has(id) || !before.has(id));
}

/** Photos that show several people, which therefore are nobody's portrait unless someone chooses them. */
export function sharedPhotos(tree: Tree): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const hash of tree.people.flatMap(({ photos }) => photos)) (seen.has(hash) ? shared : seen).add(hash);
  return shared;
}

/** A person's photos, from those where they are alone to those with the most people. */
export function photosByPeople(tree: Tree, person: Person): string[] {
  const peopleIn = (hash: string) => tree.people.filter(({ photos }) => photos.includes(hash)).length;
  return person.photos.toSorted((a, b) => peopleIn(a) - peopleIn(b));
}

/** The photo that stands for a person in the tree: the chosen one or, if none, the first where they are alone. */
export function portraitOf(person: Person, shared: Set<string>): string | undefined {
  return person.portrait || person.photos.find((hash) => !shared.has(hash));
}
