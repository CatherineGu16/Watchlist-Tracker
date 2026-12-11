import type { TitleView } from '../lib/catalogView.ts'
import { comparePartialDates } from '../lib/partialDate.ts'
import type { ItemStatus } from '../lib/status.ts'
import type { PartialDate, Season, TitleType, Universe } from '../lib/types.ts'
import { currentSagaName } from '../lib/sagaNames.ts'
import { sagaRank } from './sagas.ts'

/** "release-seasons" lists each season of a show on its own, by premiere date. */
export type SortKey = 'release' | 'release-seasons' | 'story' | 'title' | 'last-watched' | 'saga'
export type TypeFilter = 'all' | TitleType

export interface ListQuery {
  universe: Universe
  type: TypeFilter
  sagas: string[]
  phase: number | null
  status: ItemStatus | 'all'
  search: string
  sort: SortKey
}

/** The part of the query set from the Filters drawer or sidebar. */
export type FilterValues = Pick<ListQuery, 'sagas' | 'phase' | 'status'>
export const NO_FILTERS: FilterValues = { sagas: [], phase: null, status: 'all' }

export const DEFAULT_QUERY: ListQuery = {
  universe: 'mcu',
  type: 'all',
  sagas: [],
  phase: null,
  status: 'all',
  search: '',
  sort: 'release',
}

/**
 * One row of the list: a whole title, or (in "Release by season") one season of a show,
 * carrying that season's own date, status and watches.
 */
export interface ListEntry {
  key: string
  view: TitleView
  season: Season | null
  releaseDate: PartialDate | null
  status: ItemStatus
  lastWatched: PartialDate | null
  watchCount: number
}

export interface ListGroup {
  key: string
  label: string
  /** Saga groups get a color and progress. */
  saga?: string
  items: ListEntry[]
  watched: number
}

export function toEntries(views: TitleView[], bySeason: boolean): ListEntry[] {
  return views.flatMap((view): ListEntry[] => {
    if (!bySeason || !view.show || view.seasons.length === 0) {
      const { status, lastWatched, watchCount } = view.summary
      return [{ key: view.title.id, view, season: null, releaseDate: view.title.releaseDate, status, lastWatched, watchCount }]
    }
    return view.show.seasons.map(({ season, status, lastWatched, finished }) => ({
      key: season.id,
      view,
      season,
      releaseDate: season.premiereDate,
      status,
      lastWatched,
      watchCount: finished.length,
    }))
  })
}

const SORTS: SortKey[] = ['release', 'release-seasons', 'story', 'title', 'last-watched', 'saga']
const TYPES: TypeFilter[] = ['all', 'movie', 'series', 'special']
const STATUSES: (ItemStatus | 'all')[] = ['all', 'watched', 'in-progress', 'unwatched', 'upcoming']

/**
 * Reads list settings saved on this device. Anything missing, renamed in a later version, or
 * damaged falls back to its default instead of breaking the list. Search is never restored.
 */
export function reviveQuery(saved: unknown): ListQuery {
  const s = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>
  const pick = <T,>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback)
  return {
    universe: pick(s.universe, ['mcu', 'other'] as const, DEFAULT_QUERY.universe),
    type: pick(s.type, TYPES, DEFAULT_QUERY.type),
    sagas: Array.isArray(s.sagas) ? s.sagas.filter((x): x is string => typeof x === 'string').map(currentSagaName) : [],
    phase: typeof s.phase === 'number' && Number.isInteger(s.phase) ? s.phase : null,
    status: pick(s.status, STATUSES, DEFAULT_QUERY.status),
    search: '',
    sort: pick(s.sort, SORTS, DEFAULT_QUERY.sort),
  }
}

/** Ignores case, accents and punctuation: "shield" finds "Agents of S.H.I.E.L.D.". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

const matchesPhase = (e: ListEntry, phase: number) =>
  e.season ? (e.season.phase ?? e.view.title.phase) === phase : e.view.title.phase === phase || e.view.seasons.some((s) => s.phase === phase)

export function filterEntries(entries: ListEntry[], q: ListQuery): ListEntry[] {
  const needle = normalize(q.search)
  return entries.filter(
    (e) =>
      e.view.title.universe === q.universe &&
      (q.type === 'all' || e.view.title.type === q.type) &&
      (q.sagas.length === 0 || q.sagas.includes(e.view.title.saga)) &&
      (q.phase === null || matchesPhase(e, q.phase)) &&
      (q.status === 'all' || e.status === q.status) &&
      (!needle || normalize(e.view.title.title).includes(needle)),
  )
}

const seasonNo = (e: ListEntry) => e.season?.number ?? 0

const byRelease = (a: ListEntry, b: ListEntry) =>
  comparePartialDates(a.releaseDate ?? '9999', b.releaseDate ?? '9999') ||
  a.view.title.title.localeCompare(b.view.title.title) ||
  seasonNo(a) - seasonNo(b)

const COMPARE: Record<SortKey, (a: ListEntry, b: ListEntry) => number> = {
  release: byRelease,
  'release-seasons': byRelease,
  saga: (a, b) => sagaRank(a.view.title.saga) - sagaRank(b.view.title.saga) || a.view.title.saga.localeCompare(b.view.title.saga) || byRelease(a, b),
  story: (a, b) => (a.view.title.chronoIndex ?? Infinity) - (b.view.title.chronoIndex ?? Infinity) || byRelease(a, b),
  title: (a, b) => sortableTitle(a.view.title.title).localeCompare(sortableTitle(b.view.title.title)) || seasonNo(a) - seasonNo(b),
  // Most recent first; never-watched at the end in release order.
  'last-watched': (a, b) => {
    const x = a.lastWatched
    const y = b.lastWatched
    if (x && y) return comparePartialDates(y, x) || byRelease(a, b)
    if (x) return -1
    if (y) return 1
    return byRelease(a, b)
  },
}

/** "The Avengers" files under A. */
export function sortableTitle(title: string): string {
  return title.replace(/^(the|a|an)\s+/i, '')
}

export function sortEntries(entries: ListEntry[], sort: SortKey): ListEntry[] {
  return [...entries].sort(COMPARE[sort])
}

const byYear = (e: ListEntry) => {
  const y = e.releaseDate?.slice(0, 4) ?? 'TBA'
  return { key: y, label: y }
}

/** Groups the sorted list into headed sections that carry meaning for each sort. */
export function groupEntries(sorted: ListEntry[], sort: SortKey): ListGroup[] {
  const keyOf: Record<SortKey, (e: ListEntry) => { key: string; label: string; saga?: string }> = {
    release: byYear,
    'release-seasons': byYear,
    saga: ({ view: v }) => ({ key: v.title.saga, label: v.title.saga, saga: v.title.saga }),
    // Story order jumps between phases (Captain Marvel sits among Phase 1), so it's one run.
    story: () => ({ key: 'story', label: 'In story order' }),
    title: ({ view: v }) => {
      const c = sortableTitle(v.title.title)[0]?.toUpperCase() ?? '#'
      const letter = /[A-Z]/.test(c) ? c : '#'
      return { key: letter, label: letter }
    },
    'last-watched': (e) => {
      const y = e.lastWatched?.slice(0, 4)
      return y ? { key: y, label: `Watched in ${y}` } : { key: 'never', label: 'Not watched yet' }
    },
  }

  const groups: ListGroup[] = []
  for (const v of sorted) {
    const g = keyOf[sort](v)
    let last = groups.at(-1)
    if (!last || last.key !== g.key) {
      // Keys stay unique even if a sort ever splits a group.
      const repeat = groups.filter((x) => x.key.split('~')[0] === g.key).length
      last = { ...g, key: repeat ? `${g.key}~${repeat}` : g.key, items: [], watched: 0 }
      groups.push(last)
    }
    last.items.push(v)
    if (v.status === 'watched') last.watched++
  }
  return groups
}

/** The sagas present in a universe, in display order, for filter chips. */
export function sagasIn(views: TitleView[], universe: Universe): string[] {
  return [...new Set(views.filter((v) => v.title.universe === universe).map((v) => v.title.saga))].sort(
    (a, b) => sagaRank(a) - sagaRank(b) || a.localeCompare(b),
  )
}

export function phasesIn(views: TitleView[], universe: Universe): number[] {
  const set = new Set<number>()
  for (const v of views) {
    if (v.title.universe !== universe) continue
    if (v.title.phase !== null) set.add(v.title.phase)
    for (const s of v.seasons) if (s.phase !== null) set.add(s.phase)
  }
  return [...set].sort((a, b) => a - b)
}

export function activeFilterCount(q: ListQuery): number {
  return (q.type !== 'all' ? 1 : 0) + (q.sagas.length ? 1 : 0) + (q.phase !== null ? 1 : 0) + (q.status !== 'all' ? 1 : 0)
}

/** Switching universe drops filters that don't exist on the other side. */
export function switchUniverse(q: ListQuery, universe: Universe): ListQuery {
  if (universe === q.universe) return q
  // Other Marvel has no single timeline to put in story order.
  const sort = universe === 'other' && q.sort === 'story' ? 'release' : q.sort
  return { ...q, universe, sagas: [], phase: null, sort }
}

export interface WatchedCount {
  done: number
  total: number
}

/** Everything the Browse page shows for a query. */
export interface BrowseList {
  groups: ListGroup[]
  /** Filter options in the query's universe. */
  sagas: string[]
  phases: number[]
  /** How many rows other filter values would show, for the Filters drawer. */
  countFor: (f: FilterValues) => number
  /** Search or filters narrow the list. */
  filtered: boolean
  /** Rows show their year unless the groups are years already. */
  showYear: boolean
  /** What one row is: a season on its own in "Release by season", otherwise a title. */
  noun: 'result' | 'title'
  /** Whole titles watched, per universe. */
  universes: Record<Universe, WatchedCount>
  /** Whole titles watched per saga of the query's universe, in saga order. */
  sagaProgress: (WatchedCount & { saga: string })[]
}

export function browse(views: TitleView[], q: ListQuery): BrowseList {
  const bySeason = q.sort === 'release-seasons'
  const entries = toEntries(views, bySeason)
  const sagas = sagasIn(views, q.universe)
  const inUniverse = views.filter((v) => v.title.universe === q.universe)
  return {
    groups: groupEntries(sortEntries(filterEntries(entries, q), q.sort), q.sort),
    sagas,
    phases: phasesIn(views, q.universe),
    countFor: (f) => filterEntries(entries, { ...q, ...f }).length,
    filtered: activeFilterCount(q) > 0 || q.search !== '',
    showYear: q.sort !== 'release' && !bySeason,
    noun: bySeason ? 'result' : 'title',
    universes: {
      mcu: watchedCount(views.filter((v) => v.title.universe === 'mcu')),
      other: watchedCount(views.filter((v) => v.title.universe === 'other')),
    },
    sagaProgress: sagas.map((saga) => ({ saga, ...watchedCount(inUniverse.filter((v) => v.title.saga === saga)) })),
  }
}

function watchedCount(views: TitleView[]): WatchedCount {
  return { done: views.filter((v) => v.summary.status === 'watched').length, total: views.length }
}
