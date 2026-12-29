import type { Group } from './branches';
import { byBirth } from './relatives';
import type { Person } from './tree';

/** The space each person takes: the portrait on top and the name below. */
export const NODE = { width: 124, height: 152 };
export const PORTRAIT = 80;
const GROUP_GAP = 36;
const GENERATION_GAP = 104;

export interface Point { x: number; y: number }
export interface PartnerLine { ids: [string, string]; from: Point; to: Point }
/** The stretch a couple's children share, before it splits into one line for each. */
export interface Stem { parents: string[]; x: number; top: number; bottom: number }
export interface ChildLine { parents: string[]; child: string; path: string }
export interface TreeLayout {
  positions: Map<string, Point>;
  partnerLines: PartnerLine[];
  stems: Stem[];
  childLines: ChildLine[];
  width: number;
  height: number;
}

const centerX = (point: Point) => point.x + NODE.width / 2;
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Brothers and sisters are ordered by the one who was born into the family, not by who married in. */
const bornInto = ({ members }: Group) => members.find(({ parents }) => parents.length) ?? members[0];
const byBirthOfGroup = (a: Group, b: Group) => byBirth(bornInto(a), bornInto(b));

type Side = 'left' | 'right';

/** A group with its place: the middle of its box, and its generation. */
interface Placed {
  group: Group;
  members: Person[];
  x: number;
  row: number;
}

const widthOf = ({ members }: Placed) => members.length * NODE.width;
const personX = ({ x, members }: Placed, index: number) => x + (index - (members.length - 1) / 2) * NODE.width;
const shift = (block: Placed[], distance: number) => block.forEach((placed) => { placed.x += distance; });

/** The middle between the first and the last of some people. */
function middleOf(block: Placed[], isIncluded: (person: Person) => boolean): number {
  const xs = block.flatMap((placed) => placed.members.flatMap((person, index) => (isIncluded(person) ? personX(placed, index) : [])));
  return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
}

/** Moves a block sideways until it touches, without overlapping, the ones already placed. */
function putBeside(placed: Placed[], block: Placed[], side: Side) {
  const sign = side === 'right' ? 1 : -1;
  const edge = (items: Placed[], direction: number) => Math.max(...items.map((item) => direction * item.x + widthOf(item) / 2));
  const distanceBetween = (a: Placed[], b: Placed[]) => edge(a, sign) + edge(b, -sign) + GROUP_GAP;
  const rows = [...new Set(block.map(({ row }) => row))];
  const inRow = (items: Placed[], row: number) => items.filter((item) => item.row === row);
  const distances = rows.map((row) => distanceBetween(inRow(placed, row), inRow(block, row))).filter(Number.isFinite);
  // Without a shared generation there is nothing to touch, so line up with the whole block instead.
  const distance = distances.length ? Math.max(...distances) : distanceBetween(placed, block);
  shift(block, sign * distance);
}

/**
 * Places every group so that parents are one row above their children and centred over them.
 * Each block is a list of groups placed relative to each other, joined from the youngest generation up.
 */
function placeGroups(groups: Group[]): Placed[] {
  const pending = new Set(groups);
  const take = (candidates: Iterable<Group>) => {
    const taken = [...candidates].filter((group) => pending.has(group)).sort(byBirthOfGroup);
    taken.forEach((group) => pending.delete(group));
    return taken;
  };

  function placeWithChildren(group: Group, row: number, side: Side): Placed[] {
    const children = take(group.children);
    const blocks = children.map((child, index) =>
      placeWithChildren(child, row + 1, index < (children.length - 1) / 2 ? 'left' : 'right'),
    );
    blocks.forEach((block, index) => index && putBeside(blocks.slice(0, index).flat(), block, 'right'));

    // Partners go on the side where their own parents have room.
    const isBornFirst = group.members[0] === bornInto(group);
    const members = isBornFirst === (side === 'right') ? group.members : group.members.toReversed();
    const own: Placed = { group, members, x: 0, row };
    centerOver(own, blocks);
    const block = [own, ...blocks.flat()];
    members.forEach((member) => placeInLaws(member, own, block, side));
    return block;
  }

  /** Adds the parents of someone who married in, with their other children next to the couple. */
  function placeInLaws(member: Person, own: Placed, block: Placed[], side: Side) {
    const [parents] = take([...own.group.parents].filter((group) => !group.isBlood && group.members.some(({ id }) => member.parents.includes(id))));
    if (!parents) return;
    for (const sibling of take(parents.children)) {
      const siblingBlock = placeWithChildren(sibling, own.row, side);
      putBeside(block, siblingBlock, side);
      block.push(...siblingBlock);
    }
    const ids = new Set(parents.members.map(({ id }) => id));
    const placed: Placed = { group: parents, members: parents.members, x: 0, row: own.row - 1 };
    placed.x = middleOf(block, (person) => person.parents.some((id) => ids.has(id)));
    const isTaken = block.some((other) => overlap(placed, other) > 0);
    if (isTaken) putBeside(block, [placed], side);
    block.push(placed);
    parents.members.forEach((parent) => placeInLaws(parent, placed, block, side));
  }

  const blocks: Placed[] = [];
  while (pending.size) {
    // Blood relatives first, from the oldest generation known.
    let [top] = [...pending].sort((a, b) => Number(b.isBlood) - Number(a.isBlood));
    const climbed = new Set<Group>();
    while (!climbed.has(top)) {
      climbed.add(top);
      top = [...top.parents].find((group) => pending.has(group) && group.isBlood === top.isBlood) ?? top;
    }
    take([top]);
    const block = placeWithChildren(top, 0, 'right');
    if (blocks.length) putBeside(blocks, block, 'right');
    blocks.push(...block);
  }
  return blocks;
}

function overlap(a: Placed, b: Placed): number {
  return a.row === b.row ? (widthOf(a) + widthOf(b)) / 2 + GROUP_GAP - Math.abs(a.x - b.x) : 0;
}

/** Centres a group over its children, spreading them when an in-law's parents are in the way. */
function centerOver(own: Placed, blocks: Placed[][]) {
  const below = blocks.flat();
  const ids = new Set(own.members.map(({ id }) => id));
  const isChild = (person: Person) => person.parents.some((id) => ids.has(id));
  const parentIds = new Set(below.flatMap(({ members }) => members.filter(isChild).flatMap(({ parents }) => parents)));
  // Someone may have children on their own: then they, and not the couple, go in the middle.
  const offset = middleOf([own], ({ id }) => parentIds.has(id)) - own.x;

  own.x = middleOf(below, isChild) - offset;
  for (let tries = 0; tries < 50; tries++) {
    const other = below.find((placed) => overlap(own, placed) > 0.01);
    if (!other) return;
    const index = blocks.findIndex((block) => block.includes(other));
    const isRight = other.x >= own.x;
    if (blocks.length === 1) {
      shift(below.filter(({ row }) => row <= own.row), (isRight ? 1 : -1) * overlap(own, other));
    } else {
      // Moving the last blocks also moves the centre, but only by half.
      const from = isRight ? Math.max(index, 1) : Math.min(index + 1, blocks.length - 1);
      shift(blocks.slice(from).flat(), 2 * overlap(own, other));
    }
    own.x = middleOf(below, isChild) - offset;
  }
}

export function layoutTree(groups: Group[]): TreeLayout {
  if (!groups.length) return { positions: new Map(), partnerLines: [], stems: [], childLines: [], width: 0, height: 0 };
  const placed = placeGroups(groups);
  const left = Math.min(...placed.map((item) => item.x - widthOf(item) / 2));
  const right = Math.max(...placed.map((item) => item.x + widthOf(item) / 2));
  const rows = placed.map(({ row }) => row);
  const firstRow = Math.min(...rows);

  const positions = new Map<string, Point>();
  for (const item of placed) {
    item.members.forEach(({ id }, index) =>
      positions.set(id, {
        x: personX(item, index) - NODE.width / 2 - left,
        y: (item.row - firstRow) * (NODE.height + GENERATION_GAP),
      }),
    );
  }

  const people = placed.flatMap(({ members }) => members);
  const stems = new Map(people.flatMap(({ parents }) => stem(parents, positions) ?? []).map((line) => [line.parents.toSorted().join('+'), line]));
  return {
    positions,
    partnerLines: people.flatMap((person) => partnerLines(person, positions)),
    stems: [...stems.values()],
    childLines: people.flatMap((person) => childLine(person, positions) ?? []),
    width: right - left,
    height: (Math.max(...rows) - firstRow) * (NODE.height + GENERATION_GAP) + NODE.height,
  };
}

function partnerLines({ id, partners }: Person, positions: Map<string, Point>): PartnerLine[] {
  const middle = (person: string) => {
    const point = positions.get(person)!;
    return { x: centerX(point), y: point.y + PORTRAIT / 2 };
  };
  return partners
    .filter((partner) => id < partner && positions.has(partner))
    .map((partner) => ({ ids: [id, partner], from: middle(id), to: middle(partner) }));
}

/** Where the line to the children leaves the names of their parents. */
function splitPoint(parents: string[], positions: Map<string, Point>): Point | null {
  const points = parents.flatMap((id) => positions.get(id) ?? []);
  if (!points.length) return null;
  return { x: average(points.map(centerX)), y: Math.max(...points.map(({ y }) => y)) + NODE.height };
}

function stem(parents: string[], positions: Map<string, Point>): Stem | null {
  const split = splitPoint(parents, positions);
  const [first, second] = parents.flatMap((id) => positions.get(id) ?? []);
  // Only partners side by side leave a gap to come down through.
  if (!split || !second || Math.abs(first.x - second.x) > NODE.width) return null;
  return { parents, x: split.x, top: first.y + PORTRAIT / 2, bottom: split.y };
}

function childLine({ id, parents }: Person, positions: Map<string, Point>): ChildLine | null {
  const start = splitPoint(parents, positions);
  if (!start) return null;
  const child = positions.get(id)!;
  const endX = centerX(child);
  const middleY = (start.y + child.y) / 2;
  const path = `M${start.x} ${start.y}C${start.x} ${middleY + 20} ${endX} ${middleY - 20} ${endX} ${child.y}`;
  return { parents, child: id, path };
}
