import type { Person } from './tree';

/** Up to this many people, the tree opens whole; beyond it, only the first generations. */
const OPEN_LIMIT = 30;

/** People joined by partnerships, drawn side by side, and the groups above and below them. */
export interface Group {
  members: Person[];
  parents: Set<Group>;
  children: Set<Group>;
  isBlood: boolean;
}

export interface Family {
  groups: Group[];
  groupOf: Map<string, Group>;
}

/** Whoever has several partners ends up between them. */
export function groupFamily(people: Person[], blood: { has(id: string): boolean }): Family {
  const byId = new Map(people.map((person) => [person.id, person]));
  const groupOf = new Map<string, Group>();
  const groups: Group[] = [];
  const collect = (person: Person, group: Group) => {
    if (groupOf.has(person.id)) return;
    groupOf.set(person.id, group);
    group.members.push(person);
    group.isBlood ||= blood.has(person.id);
    person.partners.forEach((id) => byId.has(id) && collect(byId.get(id)!, group));
  };
  // Start at the ends of each chain (one partner or none), then anything left, such as closed loops.
  for (const person of [...people.filter(({ partners }) => partners.length < 2), ...people]) {
    if (groupOf.has(person.id)) continue;
    const group: Group = { members: [], parents: new Set(), children: new Set(), isBlood: false };
    collect(person, group);
    groups.push(group);
  }
  for (const { id, parents } of people) {
    const child = groupOf.get(id)!;
    for (const parentId of parents) {
      const parent = groupOf.get(parentId);
      if (!parent || parent === child) continue;
      child.parents.add(parent);
      parent.children.add(child);
    }
  }
  return { groups, groupOf };
}

export const canClose = (group: Group) => group.isBlood && group.children.size > 0;
const idsOf = (groups: Iterable<Group>) => [...groups].flatMap(({ members }) => members.map(({ id }) => id));

function reach(from: Group[], next: (group: Group) => Iterable<Group>): Set<Group> {
  const found = new Set(from);
  for (const group of found) for (const other of next(group)) found.add(other);
  return found;
}

export const isClosed = (group: Group, closed: Set<string>) => group.members.some(({ id }) => closed.has(id));

/** How many people a group hides when it is closed. */
export const countDescendants = (group: Group) => idsOf(reach([group], ({ children }) => children)).length - group.members.length;

/** The ids to close at first, so that a large family starts with the generations that fit. */
export function initiallyClosed({ groups, groupOf }: Family): Set<string> {
  if (groupOf.size <= OPEN_LIMIT) return new Set();
  let row = groups.filter((group) => group.isBlood && ![...group.parents].some(({ isBlood }) => isBlood));
  const open = new Set<Group>();
  let count = idsOf(row).length;
  while (row.length) {
    const next = [...new Set(row.flatMap(({ children }) => [...children]))].filter((group) => !open.has(group));
    count += idsOf(next).length;
    if (open.size && count > OPEN_LIMIT) break;
    row.forEach((group) => open.add(group));
    row = next;
  }
  return new Set(idsOf(groups.filter((group) => canClose(group) && !open.has(group))));
}

/** The ids to close when folding the tree: back to its first view or, if that shows it whole, to the founders. */
export function foldedView(family: Family): Set<string> {
  const closed = initiallyClosed(family);
  return closed.size ? closed : new Set(idsOf(family.groups.filter(canClose)));
}

/** The groups left to draw once the descendants of every closed group are hidden. */
export function visibleGroups({ groups, groupOf }: Family, closed: Set<string>, founder: string): Group[] {
  const hidden = reach(
    groups.filter((group) => isClosed(group, closed)).flatMap(({ children }) => [...children]),
    ({ children }) => children,
  );
  const root = groupOf.get(founder);
  if (!root) return groups;
  // In-laws' own parents only make sense while the couple that links them is on screen.
  const around = ({ parents, children }: Group) => [...parents, ...children];
  const linked = reach([root], around);
  const linkedOnScreen = reach([root], (group) => around(group).filter((other) => !hidden.has(other)));
  return groups.filter((group) => !hidden.has(group) && (linkedOnScreen.has(group) || !linked.has(group)));
}

/** Opens what is needed to see someone and their children. In a large family everything else is closed. */
export function openFor(id: string, { groups, groupOf }: Family, closed: Set<string>, founder: string): Set<string> {
  const target = groupOf.get(id);
  const root = groupOf.get(founder);
  if (!target || !root) return closed;

  const cameFrom = new Map<Group, Group | null>([[root, null]]);
  for (const group of cameFrom.keys()) {
    for (const other of [...group.parents, ...group.children]) if (!cameFrom.has(other)) cameFrom.set(other, group);
  }
  const path: Group[] = [target];
  for (let group = cameFrom.get(target); group; group = cameFrom.get(group)) path.push(group);

  const isVisible = visibleGroups({ groups, groupOf }, closed, founder).includes(target);
  const startsClosed = !isVisible && groupOf.size > OPEN_LIMIT;
  const next = new Set(startsClosed ? idsOf(groups.filter(canClose)) : closed);
  const toOpen = isVisible ? [target] : [target, ...reach(path.flatMap(({ parents }) => [...parents]), ({ parents }) => parents)];
  idsOf(toOpen).forEach((member) => next.delete(member));
  return next.size === closed.size && [...next].every((member) => closed.has(member)) ? closed : next;
}
