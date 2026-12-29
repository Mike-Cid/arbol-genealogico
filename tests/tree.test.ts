import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatDate, fromInputDate, isPartialDate, lifespan, toInputDate } from '@/lib/dates';
import { groupFamily, initiallyClosed, openFor, visibleGroups } from '@/lib/branches';
import { NODE, layoutTree } from '@/lib/layout';
import { bloodBranches, directLine, peopleToDraw, photosByPeople, portraitOf, sharedPhotos } from '@/lib/relatives';
import type { Tree } from '@/lib/tree';
import { addPerson, findPerson, newPersonSchema, parseTree, removePerson, updatePerson, addPhoto, removePhoto, setPortrait } from '@/lib/tree';

const example = () => parseTree(JSON.parse(readFileSync('examples/telleria-ejemplo.json', 'utf8')));
const minimal = (people: object[]) => parseTree({ people });

describe('tree', () => {
  it('makes partnerships mutual and pairs people who share a child', () => {
    const tree = minimal([
      { id: 'a', firstName: 'A' },
      { id: 'b', firstName: 'B' },
      { id: 'c', firstName: 'C', parents: ['a', 'b'] },
    ]);
    expect(findPerson(tree, 'a').partners).toEqual(['b']);
    expect(findPerson(tree, 'b').partners).toEqual(['a']);
  });

  it.each([
    ['unknown relatives', [{ id: 'a', firstName: 'A', parents: ['x'] }], /no está en el árbol/],
    ['repeated ids', [{ id: 'a', firstName: 'A' }, { id: 'a', firstName: 'B' }], /mismo identificador/],
    ['ancestor cycles', [{ id: 'a', firstName: 'A', parents: ['b'] }, { id: 'b', firstName: 'B', parents: ['a'] }], /antepasado/],
    ['impossible dates', [{ id: 'a', firstName: 'A', birthDate: '1950-02-31' }], /fecha no válida/],
    ['missing names', [{ id: 'a' }], /persona 1, firstName/],
  ])('rejects %s', (_, people, message) => {
    expect(() => minimal(people)).toThrow(message);
  });

  it('adds a parent, and refuses a third one', () => {
    const parent = newPersonSchema.parse({ firstName: 'Rosa', children: ['nora'] });
    const tree = addPerson(example(), 'rosa', parent);
    expect(findPerson(tree, 'nora').parents).toEqual(['elena', 'rosa']);
    expect(() => addPerson(tree, 'otra', parent)).toThrow(/dos padres/);
  });

  it('removes a partner on both sides', () => {
    const tree = minimal([{ id: 'a', firstName: 'A', partners: ['b'] }, { id: 'b', firstName: 'B' }]);
    expect(findPerson(updatePerson(tree, 'a', { partners: [] }), 'b').partners).toEqual([]);
  });

  it('leaves no trace of a removed person', () => {
    expect(JSON.stringify(removePerson(example(), 'mikel'))).not.toContain('"mikel"');
  });

  it('follows the direct line without siblings or cousins', () => {
    const line = directLine(example(), 'mikel');
    expect([...line].sort()).toEqual([
      'ander', 'carmen', 'ignacio', 'jose', 'julian', 'laura', 'lucia', 'maite', 'mikel', 'pilar', 'sofia', 'unai',
    ]);
  });
});

describe('blood relatives', () => {
  it('counts the founders and their descendants, by branch, but not whoever married in', () => {
    const tree = example();
    expect(tree.founder).toBe('ignacio');
    const blood = bloodBranches(tree);
    expect([...blood.keys()].sort()).toEqual([
      'ana', 'ander', 'carmen', 'elena', 'ignacio', 'irene', 'jose', 'lucia', 'mikel', 'nora', 'unai',
    ]);
    expect(['carmen', 'ana', 'nora', 'jose', 'unai'].map((id) => blood.get(id))).toEqual([-1, 0, 0, 1, 1]);
  });

  it('keeps the founder when their partner gets parents', () => {
    const parent = newPersonSchema.parse({ firstName: 'Bisabuela', children: ['carmen'] });
    const tree = addPerson(example(), 'bis', parent);
    expect(tree.founder).toBe('ignacio');
    expect(bloodBranches(tree).has('bis')).toBe(false);
  });
});

describe('divorces', () => {
  const couple = (more: object[] = [], partners = ['b']) =>
    minimal([{ id: 'a', firstName: 'A', partners, divorced: ['b'] }, { id: 'b', firstName: 'B' }, ...more]);
  const drawn = (tree: ReturnType<typeof couple>) => peopleToDraw(tree).map(({ id }) => id).sort();
  const next = { id: 'n', firstName: 'N' };
  const child = { id: 'c', firstName: 'C', parents: ['a', 'b'] };

  it('is mutual and ends when either side undoes it', () => {
    expect(findPerson(couple(), 'b').divorced).toEqual(['a']);
    expect(findPerson(updatePerson(couple(), 'b', { divorced: [] }), 'a').divorced).toEqual([]);
  });

  it.each([
    ['stays without a new partner', couple(), ['a', 'b']],
    ['leaves when there is a new partner', couple([next], ['b', 'n']), ['a', 'n']],
    ['stays with a new partner if they had children', couple([next, child], ['b', 'n']), ['a', 'b', 'c', 'n']],
  ])('an ex %s', (_, tree, expected) => {
    expect(drawn(tree)).toEqual(expected);
  });

  it('never hides people who were not connected to the family yet', () => {
    expect(drawn(minimal([{ id: 'a', firstName: 'A' }, { id: 'z', firstName: 'Z' }]))).toEqual(['a', 'z']);
  });
});

const drawable = (tree: Tree) => groupFamily(peopleToDraw(tree), bloodBranches(tree));

describe('six generations', () => {
  const big = parseTree(JSON.parse(readFileSync('examples/telleria-6-generaciones.json', 'utf8')));
  const family = drawable(big);
  const visibleIds = (closed: Set<string>) =>
    visibleGroups(family, closed, big.founder).flatMap(({ members }) => members.map(({ id }) => id));

  it('has two founders, four children per family and at most 200 people', () => {
    expect(big.people).toHaveLength(196);
    expect(bloodBranches(big).size).toBe(2 + 4 + 16 + 32 + 48 + 56);
    family.groups.forEach(({ children }) => expect([0, 4]).toContain(children.size));
  });

  it('starts with the first two generations', () => {
    expect(visibleIds(initiallyClosed(family))).toHaveLength(10);
  });

  it('opens only the branch that leads to someone', () => {
    const last = big.people.at(-1)!.id;
    const visible = visibleIds(openFor(last, family, initiallyClosed(family), big.founder));
    expect(visible).toContain(last);
    const rows = new Set(visible.map((id) => family.groupOf.get(id)!).flatMap(({ parents }) => [...parents]));
    expect(rows.size).toBe(5); // One open family per generation.
  });

  it('opens the children of someone already on screen without closing the rest', () => {
    const child = big.people.find(({ parents }) => parents.includes(big.founder))!.id;
    const opened = openFor(child, family, initiallyClosed(family), big.founder);
    expect(visibleIds(opened)).toHaveLength(10 + 6);
    expect(openFor(child, family, opened, big.founder)).toBe(opened);
  });
});

describe('layout', () => {
  it('puts four generations in four rows, without overlaps, and partners side by side', () => {
    const family = drawable(example());
    expect(initiallyClosed(family).size).toBe(0);
    const { positions } = layoutTree(visibleGroups(family, new Set(), 'ignacio'));
    expect(positions.size).toBe(18);
    expect(new Set([...positions.values()].map(({ y }) => y)).size).toBe(4);
    const olderFirst = [['ana', 'jose'], ['ander', 'lucia'], ['maite', 'luis'], ['mikel', 'irene']];
    olderFirst.forEach(([older, younger]) => expect(positions.get(older)!.x).toBeLessThan(positions.get(younger)!.x));
    const nodes = [...positions.values()];
    nodes.forEach((a, i) =>
      nodes.slice(i + 1).forEach((b) => expect(a.y !== b.y || Math.abs(a.x - b.x) >= NODE.width).toBe(true)),
    );
    const [laura, mikel, sofia] = ['laura', 'mikel', 'sofia'].map((id) => positions.get(id)!.x);
    expect((laura - mikel) * (sofia - mikel)).toBeLessThan(0);
  });

  it.each(['telleria-ejemplo', 'telleria-6-generaciones'])('centres parents one row above their children in %s', (file) => {
    const tree = parseTree(JSON.parse(readFileSync(`examples/${file}.json`, 'utf8')));
    const family = drawable(tree);
    const { positions } = layoutTree(family.groups);
    expect(positions.size).toBe(tree.people.length);
    const rowHeight = Math.min(...[...positions.values()].map(({ y }) => y).filter((y) => y > 0));
    for (const { members, children } of family.groups) {
      const ids = members.map(({ id }) => id);
      const born = [...children].flatMap((group) => group.members).filter(({ parents }) => parents.some((id) => ids.includes(id)));
      if (!born.length) continue;
      const parents = [...new Set(born.flatMap((person) => person.parents))].map((id) => positions.get(id)!);
      const middle = (points: { x: number }[]) => (Math.min(...points.map(({ x }) => x)) + Math.max(...points.map(({ x }) => x))) / 2;
      expect(middle(parents)).toBeCloseTo(middle(born.map(({ id }) => positions.get(id)!)));
      born.forEach(({ id }) => expect(positions.get(id)!.y - parents[0].y).toBe(rowHeight));
    }
    const nodes = [...positions.values()];
    nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => expect(a.y !== b.y || Math.abs(a.x - b.x) >= NODE.width).toBe(true)));
  });

  it('draws marriages between cousins, only children with in-laws, and people without family', () => {
    const tree = minimal([
      { id: 'a', firstName: 'A' }, { id: 'b', firstName: 'B', parents: ['a'] }, { id: 'c', firstName: 'C', parents: ['a'] },
      { id: 'd', firstName: 'D', parents: ['b'], partners: ['e'] }, { id: 'e', firstName: 'E', parents: ['c'] },
      { id: 'f', firstName: 'F', parents: ['d', 'e'], partners: ['g'] }, { id: 'g', firstName: 'G', parents: ['h'] },
      { id: 'h', firstName: 'H', partners: ['i'] }, { id: 'i', firstName: 'I' }, { id: 'z', firstName: 'Z' },
    ]);
    const { positions } = layoutTree(drawable(tree).groups);
    expect(positions.size).toBe(10);
    const nodes = [...positions.values()];
    nodes.forEach((a, i) => nodes.slice(i + 1).forEach((b) => expect(a.y !== b.y || Math.abs(a.x - b.x) >= NODE.width).toBe(true)));
  });

  it("hides the in-laws' parents along with the couple that links them", () => {
    const visible = visibleGroups(drawable(example()), new Set(['ignacio', 'carmen']), 'ignacio');
    expect(visible.flatMap(({ members }) => members.map(({ id }) => id)).sort()).toEqual(['carmen', 'ignacio']);
  });

  it('copes with an empty tree', () => {
    expect(layoutTree([])).toMatchObject({ width: 0, height: 0 });
  });
});

describe('dates', () => {
  it('converts between typed and stored dates', () => {
    expect(fromInputDate('4/3/1921')).toBe('1921-03-04');
    expect(fromInputDate('04031921')).toBe('1921-03-04');
    expect(fromInputDate('1921')).toBe('1921');
    expect(isPartialDate(fromInputDate('29/2/2024'))).toBe(true);
    expect(isPartialDate(fromInputDate('29/2/2023'))).toBe(false);
    expect(isPartialDate(fromInputDate('3/14/1921'))).toBe(false);
    expect(fromInputDate('')).toBe('');
    expect(toInputDate('1921-03-04')).toBe('04/03/1921');
    expect(formatDate('1921-03')).toBe('marzo de 1921');
    expect(lifespan({ birthDate: '1921-03-04', deathDate: '1998' })).toBe('1921 – 1998');
  });
});

it('uses the chosen photo as portrait, even a shared one, and forgets it when it is removed', () => {
  const [first, second, group] = ['a', 'b', 'c'].map((letter) => letter.repeat(64));
  let tree = parseTree({ people: [{ id: 'x', firstName: 'Ana' }, { id: 'y', firstName: 'Blas' }] });
  for (const hash of [first, second]) tree = addPhoto(tree, ['x'], hash);
  tree = addPhoto(tree, ['x', 'y'], group);
  const portraits = () => tree.people.map((person) => portraitOf(person, sharedPhotos(tree)));

  expect(portraits()).toEqual([first, undefined]);
  tree = setPortrait(tree, 'x', second);
  expect(portraits()).toEqual([second, undefined]);
  tree = setPortrait(tree, 'x', group);
  expect(portraits()).toEqual([group, undefined]);
  tree = removePhoto(tree, 'x', group);
  expect(portraits()).toEqual([first, group]);
  expect(() => setPortrait(tree, 'x', group)).toThrow(/ya no está/);
});

it('orders photos from alone to the most people, keeping the order they were added in', () => {
  const [three, alone, two, aloneToo] = ['a', 'b', 'c', 'd'].map((letter) => letter.repeat(64));
  let tree = parseTree({ people: ['x', 'y', 'z'].map((id) => ({ id, firstName: id })) });
  tree = addPhoto(tree, ['x', 'y', 'z'], three);
  tree = addPhoto(tree, ['x'], alone);
  tree = addPhoto(tree, ['x', 'y'], two);
  tree = addPhoto(tree, ['x'], aloneToo);
  expect(photosByPeople(tree, findPerson(tree, 'x'))).toEqual([alone, aloneToo, two, three]);
});
