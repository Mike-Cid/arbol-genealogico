'use client';

import { select } from 'd3-selection';
import 'd3-transition';
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom';
import type { ZoomBehavior } from 'd3-zoom';
import { Check, ChevronUp, ChevronsDownUp, ChevronsUpDown, Maximize, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { canClose, countDescendants, foldedView, groupFamily, initiallyClosed, isClosed, openFor, visibleGroups } from '@/lib/branches';
import type { Group } from '@/lib/branches';
import { lifespan } from '@/lib/dates';
import { NODE, PORTRAIT, layoutTree } from '@/lib/layout';
import type { PartnerLine } from '@/lib/layout';
import { bloodBranches, childrenOf, directLine, peopleToDraw, sharedPhotos } from '@/lib/relatives';
import type { Tree } from '@/lib/tree';
import { photoUrl } from './api';

const FIRST_VIEW_SCALE = 0.62;
const MIN_GLIDE_SCALE = 0.38;
const MARGIN = 40;
const IN_LAW_PORTRAIT = 64;
/** Room for the two strokes of a divorce above the line to the children. */
const CROSS_GAP = 16;
const BRANCH_COLORS = ['#b3471d', '#1c6a86', '#7a3b88', '#4b7420', '#b02a5b', '#3a55b0'];

interface Props {
  tree: Tree;
  selectedId: string | null;
  /** Who is in the photo being added, starting with the person it was started from; null when not choosing. */
  pickedIds: string[] | null;
  /** The last person looked for while choosing, to take the view there. */
  searched: { id: string } | null;
  onSelect: (id: string | null) => void;
}

/** Whoever married in has a smaller portrait. */
const portraitRadius = (isBlood: boolean) => (isBlood ? PORTRAIT : IN_LAW_PORTRAIT) / 2;

const branchStyle = (branch: number | undefined) =>
  (branch === undefined || branch < 0 ? {} : { '--branch': BRANCH_COLORS[branch % BRANCH_COLORS.length] }) as CSSProperties;

const glideTime = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650);

/** The part of the screen that the top bar and the person panel leave free. */
function freeArea(hasPanel: boolean) {
  const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
  const isPhone = window.matchMedia('(max-width: 760px)').matches;
  const right = hasPanel && !isPhone ? 420 : 0;
  const bottom = hasPanel && isPhone ? window.innerHeight * 0.6 : (document.querySelector<HTMLElement>('.photo-bar, .view-tools')?.offsetHeight ?? 0) + 20;
  return { top, width: window.innerWidth - right, height: window.innerHeight - top - bottom };
}

export function TreeCanvas({ tree, selectedId, pickedIds, searched, onSelect }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown>>(null);
  /** Who the view follows when the tree changes shape, until the user moves it. */
  const followedRef = useRef<string[]>([]);
  const showsAllNextRef = useRef(false);

  const blood = useMemo(() => bloodBranches(tree), [tree]);
  const shared = useMemo(() => sharedPhotos(tree), [tree]);
  const family = useMemo(() => groupFamily(peopleToDraw(tree), blood), [tree, blood]);
  const [closed, setClosed] = useState(() => initiallyClosed(family));
  const groups = useMemo(() => visibleGroups(family, closed, tree.founder), [family, closed, tree.founder]);
  const layout = useMemo(() => layoutTree(groups), [groups]);
  const drawnRef = useRef(layout);
  const isPicking = pickedIds !== null;
  const line = useMemo(() => (selectedId && !isPicking ? directLine(tree, selectedId) : null), [tree, selectedId, isPicking]);

  const moveTo = useCallback((x: number, y: number, scale: number, duration: number) => {
    const target = zoomIdentity.translate(x, y).scale(scale);
    const viewport = select(viewportRef.current!);
    if (duration) viewport.transition().duration(duration).call(zoomRef.current!.transform, target);
    else viewport.call(zoomRef.current!.transform, target);
  }, []);

  const showAll = useCallback(
    (duration: number, minScale = 0) => {
      const free = freeArea(false);
      const fit = Math.min((free.width - MARGIN * 2) / layout.width, (free.height - MARGIN * 2) / layout.height, 1.15);
      const scale = Math.max(fit, minScale);
      moveTo(
        (free.width - layout.width * scale) / 2,
        free.top + Math.max(MARGIN, (free.height - layout.height * scale) / 2),
        scale,
        duration,
      );
    },
    [layout, moveTo],
  );

  const showPeople = useCallback(
    (ids: string[], hasPanel: boolean) => {
      const points = ids.flatMap((id) => layout.positions.get(id) ?? []);
      if (!points.length) return;
      const left = Math.min(...points.map(({ x }) => x));
      const right = Math.max(...points.map(({ x }) => x)) + NODE.width;
      const top = Math.min(...points.map(({ y }) => y));
      const bottom = Math.max(...points.map(({ y }) => y)) + NODE.height;
      const free = freeArea(hasPanel);
      const fit = Math.min((free.width - MARGIN) / (right - left), (free.height - MARGIN) / (bottom - top), 1);
      const scale = Math.max(fit, MIN_GLIDE_SCALE);
      moveTo(
        free.width / 2 - ((left + right) / 2) * scale,
        free.top + free.height / 2 - ((top + bottom) / 2) * scale,
        scale,
        glideTime(),
      );
    },
    [layout, moveTo],
  );

  useLayoutEffect(() => {
    const viewport = select(viewportRef.current!);
    zoomRef.current = zoom<HTMLDivElement, unknown>()
      .scaleExtent([0.03, 2])
      .clickDistance(6)
      .on('zoom', ({ transform, sourceEvent }) => {
        if (sourceEvent) followedRef.current = [];
        contentRef.current!.style.transform = `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`;
        contentRef.current!.style.setProperty('--zoom', String(transform.k));
      });
    viewport.call(zoomRef.current).on('dblclick.zoom', null);
    return () => {
      viewport.on('.zoom', null);
    };
  }, []);

  // The parent mounts a new canvas for each family, so the first view is set only once.
  useEffect(() => {
    if (layout.width) showAll(0, FIRST_VIEW_SCALE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    followedRef.current = selectedId ? [selectedId] : [];
    if (!selectedId) return;
    if (isPicking) {
      // Whoever is in the photo is most likely close family.
      const { parents, partners } = tree.people.find(({ id }) => id === selectedId)!;
      followedRef.current.push(...parents, ...partners, ...childrenOf(tree, selectedId).map(({ id }) => id));
    }
    setClosed((current) => openFor(selectedId, family, current, tree.founder));
  }, [selectedId, isPicking, family, tree]);

  useLayoutEffect(() => {
    if (!searched) return;
    followedRef.current = [searched.id];
    setClosed((current) => openFor(searched.id, family, current, tree.founder));
    // Only a new search moves the view, not a later change in the tree.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searched]);

  useLayoutEffect(() => {
    // Opening a branch moves everyone; keep whoever was drawn before in place, then glide.
    const previous = drawnRef.current;
    drawnRef.current = layout;
    const anchor = [...followedRef.current, tree.founder].find((id) => previous.positions.has(id) && layout.positions.has(id));
    if (anchor && previous !== layout) {
      const [before, after] = [previous.positions.get(anchor)!, layout.positions.get(anchor)!];
      const { x, y, k } = zoomTransform(viewportRef.current!);
      moveTo(x + (before.x - after.x) * k, y + (before.y - after.y) * k, k, 0);
    }
    if (showsAllNextRef.current) showAll(glideTime());
    else showPeople(followedRef.current, selectedId !== null && !isPicking);
    showsAllNextRef.current = false;
  }, [layout, selectedId, isPicking, searched, showPeople, showAll, moveTo, tree.founder]);

  function toggle(group: Group) {
    const ids = group.members.map(({ id }) => id);
    const next = new Set(closed);
    if (isClosed(group, closed)) {
      ids.forEach((id) => next.delete(id));
      followedRef.current = [...ids, ...[...group.children].flatMap(({ members }) => members.map(({ id }) => id))];
    } else {
      ids.forEach((id) => next.add(id));
      followedRef.current = ids;
    }
    setClosed(next);
  }

  const hasClosed = family.groups.some((group) => canClose(group) && isClosed(group, closed));
  function toggleAll() {
    onSelect(null);
    showsAllNextRef.current = true;
    setClosed(hasClosed ? new Set() : foldedView(family));
  }

  const zoomBy = (factor: number) =>
    select(viewportRef.current!).transition().duration(glideTime() / 3).call(zoomRef.current!.scaleBy, factor);

  const dimmed = (...ids: string[]) => (line && !ids.every((id) => line.has(id)) ? ' dimmed' : '');
  const people = groups.flatMap(({ members }) => members);
  const divorces = new Map(people.map(({ id, divorced }) => [id, divorced]));

  return (
    <>
      <div
        ref={viewportRef}
        className="canvas"
        data-focused={line !== null}
        onClick={(event) => !(event.target as Element).closest('button') && onSelect(null)}
      >
        <div ref={contentRef} className="canvas-content" style={{ width: layout.width, height: layout.height }}>
          <svg width={layout.width} height={layout.height} aria-hidden>
            {layout.partnerLines.map((partnerLine) => (
              <PartnerMark
                key={partnerLine.ids.join('+')}
                line={partnerLine}
                isDivorced={divorces.get(partnerLine.ids[0])!.includes(partnerLine.ids[1])}
                radii={[portraitRadius(blood.has(partnerLine.ids[0])), portraitRadius(blood.has(partnerLine.ids[1]))]}
                stemX={layout.stems.find(({ parents }) => partnerLine.ids.every((id) => parents.includes(id)))?.x}
                className={dimmed(...partnerLine.ids)}
              />
            ))}
            {layout.stems.map(({ parents, x, top, bottom }) => {
              const isDivorced = divorces.get(parents[0])!.includes(parents[1]);
              const relative = parents.find((id) => blood.has(id));
              return (
                <path
                  key={parents.join('+')}
                  d={`M${x} ${top + (isDivorced ? CROSS_GAP : 0)}V${bottom}`}
                  pathLength={1}
                  className={(relative ? 'blood' : '') + dimmed(...parents)}
                  style={branchStyle(blood.get(relative ?? ''))}
                />
              );
            })}
            {layout.childLines.map(({ parents, child, path }) => (
              <path
                key={child}
                d={path}
                pathLength={1}
                className={(blood.has(child) ? 'blood' : '') + dimmed(...parents, child)}
                style={branchStyle(blood.get(child))}
              />
            ))}
          </svg>
          {people.map((person) => {
            const { x, y } = layout.positions.get(person.id)!;
            const isBlood = blood.has(person.id);
            const isEx = !isBlood && person.divorced.length > 0 && person.divorced.length === person.partners.length;
            const note = person.divorced.length ? 'Divorcio' : person.deathDate && lifespan(person);
            const isPicked = pickedIds?.includes(person.id) ?? false;
            const portrait = person.photos.find((hash) => !shared.has(hash));
            return (
              <button
                key={person.id}
                type="button"
                className={`person ${isBlood ? 'blood' : 'in-law'}${isEx ? ' ex' : ''}${isPicked ? ' picked' : ''}${dimmed(person.id)}`}
                aria-pressed={isPicking ? isPicked : person.id === selectedId}
                style={{ left: x, top: y, ...NODE, ...branchStyle(blood.get(person.id)) }}
                onClick={() => onSelect(person.id)}
                onFocus={(event) => event.currentTarget.matches(':focus-visible') && showPeople([person.id], line !== null)}
              >
                <span className="portrait-space" style={{ height: PORTRAIT }}>
                  <span className="portrait">
                    {portrait ? (
                      <img src={photoUrl(portrait, 'thumb')} alt="" draggable={false} loading="lazy" />
                    ) : (
                      <span aria-hidden>{person.firstName[0]}{person.lastName[0]}</span>
                    )}
                  </span>
                  {isPicked && <Check className="picked-mark" aria-hidden />}
                </span>
                <strong>
                  {person.deathDate && (
                    <svg className="deceased-mark" viewBox="0 0 8 12" role="img" aria-label="Fallecimiento">
                      <path d="M4 1v10M1 4h6" />
                    </svg>
                  )}
                  {person.firstName}
                </strong>
                <span className="person-surname">{person.lastName}</span>
                {note && <span className="person-note">{note}</span>}
              </button>
            );
          })}
          {groups
            .filter(canClose)
            .map((group) => {
              const [first] = group.members;
              const isShut = isClosed(group, closed);
              const points = group.members.map(({ id }) => layout.positions.get(id)!);
              const names = group.members.map(({ firstName }) => firstName).join(' y ');
              const relative = group.members.find(({ id }) => blood.has(id))!;
              return (
                <button
                  key={first.id}
                  type="button"
                  className={`branch-toggle${isShut ? '' : ' open'}`}
                  aria-expanded={!isShut}
                  aria-label={`${isShut ? 'Ver' : 'Ocultar'} los descendientes de ${names}`}
                  style={{
                    left: (Math.min(...points.map(({ x }) => x)) + Math.max(...points.map(({ x }) => x)) + NODE.width) / 2,
                    top: points[0].y + NODE.height,
                    ...branchStyle(blood.get(relative.id)),
                  }}
                  onClick={() => toggle(group)}
                >
                  {isShut ? <><Plus aria-hidden /> {countDescendants(group)}</> : <ChevronUp aria-hidden />}
                </button>
              );
            })}
        </div>
      </div>
      {people.length > 0 && !isPicking && (
        <div className="view-tools">
          <div className="zoom-controls" role="group" aria-label="Vista del árbol">
            <button type="button" aria-label="Acercar" onClick={() => zoomBy(1.4)}><Plus /></button>
            <button type="button" aria-label="Alejar" onClick={() => zoomBy(1 / 1.4)}><Minus /></button>
            <button type="button" aria-label="Ver todo lo abierto" onClick={() => showAll(glideTime())}><Maximize /></button>
          </div>
          <button type="button" className="fold-button" onClick={toggleAll}>
            {hasClosed ? <><ChevronsUpDown aria-hidden /> Desplegar todo</> : <><ChevronsDownUp aria-hidden /> Contraer</>}
          </button>
          <ul className="legend" aria-label="Leyenda">
            <li><i className="blood-key" /> Familia de sangre</li>
            <li><i /> Familia política</li>
          </ul>
        </div>
      )}
    </>
  );
}

interface PartnerMarkProps {
  line: PartnerLine;
  isDivorced: boolean;
  /** How far each portrait reaches, so that the line ends at its edge. */
  radii: [number, number];
  /** Where the line to their children starts, if they have any. */
  stemX?: number;
  className: string;
}

/** The line between two partners; a divorce is dotted and crossed twice, as genealogists draw it. */
function PartnerMark({ line: { from, to }, isDivorced, radii, stemX, className }: PartnerMarkProps) {
  const direction = Math.sign(to.x - from.x);
  const [startX, endX] = [from.x + direction * radii[0], to.x - direction * radii[1]];
  const crossX = stemX ?? (startX + endX) / 2;
  return (
    <g className={(isDivorced ? 'divorced' : '') + className}>
      <line x1={startX} y1={from.y} x2={endX} y2={to.y} />
      {isDivorced && [-3, 3].map((offset) => (
        <line key={offset} x1={crossX + offset - 4} y1={from.y + 9} x2={crossX + offset + 4} y2={from.y - 9} />
      ))}
    </g>
  );
}
