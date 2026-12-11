import { describe, expect, it } from 'vitest'
import { buildTitleViews } from '../lib/catalogView.ts'
import { emptyData } from '../lib/privateData.ts'
import type { Catalog, Title } from '../lib/types.ts'
import { checkOff } from '../lib/watchActions.ts'
import { DEFAULT_QUERY, browse, filterEntries, reviveQuery, groupEntries, normalize, sortableTitle, sortEntries, switchUniverse, toEntries, type ListEntry, type ListQuery } from './listQuery.ts'

const t = (id: string, over: Partial<Title>): Title => ({
  id,
  title: id,
  type: 'movie',
  releaseDate: '2020-01-01',
  universe: 'mcu',
  saga: 'Infinity Saga',
  phase: 1,
  chronoIndex: null,
  studio: 'Marvel Studios',
  tmdbId: null,
  posterPath: null,
  ...over,
})

const catalog: Catalog = {
  schemaVersion: 1,
  generatedAt: '',
  titles: [
    t('iron-man', { title: 'Iron Man', releaseDate: '2008-05-02', chronoIndex: 3 }),
    t('cap', { title: 'Captain America: The First Avenger', releaseDate: '2011-07-22', chronoIndex: 1 }),
    t('the-avengers', { title: 'The Avengers', releaseDate: '2012-05-04', chronoIndex: 4 }),
    t('shield', { title: 'Agents of S.H.I.E.L.D.', type: 'series', universe: 'other', releaseDate: '2013-09-24', phase: null }),
    t('wandavision', { title: 'WandaVision', type: 'series', saga: 'Multiverse Saga', phase: 4, releaseDate: '2021-01-15', chronoIndex: 5 }),
    t('doomsday', { title: 'Avengers: Doomsday', saga: 'Multiverse Saga', phase: 6, releaseDate: '2026-12-18', chronoIndex: 6 }),
  ],
  seasons: [
    { id: 'shield-s1', titleId: 'shield', number: 1, label: 'Season 1', episodeCount: 22, premiereDate: '2013-09-24', phase: null },
    { id: 'wandavision-s1', titleId: 'wandavision', number: 1, label: 'Season 1', episodeCount: 9, premiereDate: '2021-01-15', phase: 4 },
  ],
}

const ctx = { now: '2026-10-16T00:00:00Z', newId: (() => { let i = 0; return () => `w${++i}` })() }
let data = checkOff(emptyData(ctx.now), ctx, 'iron-man', '2018-06-19')
data = checkOff(data, ctx, 'the-avengers', '2019-06-19')
const views = buildTitleViews(catalog, data, '2026-10-16')
const entries = toEntries(views, false)
const q = (over: Partial<ListQuery>) => ({ ...DEFAULT_QUERY, ...over })
const ids = (es: ListEntry[]) => es.map((e) => e.key)

describe('filterEntries', () => {
  it('splits MCU from other Marvel', () => {
    expect(ids(filterEntries(entries, q({ universe: 'other' })))).toEqual(['shield'])
  })
  it('filters by type, saga, phase and status', () => {
    expect(ids(filterEntries(entries, q({ type: 'series' })))).toEqual(['wandavision'])
    expect(ids(filterEntries(entries, q({ sagas: ['Multiverse Saga'] })))).toEqual(['wandavision', 'doomsday'])
    expect(ids(filterEntries(entries, q({ phase: 4 })))).toEqual(['wandavision'])
    expect(ids(filterEntries(entries, q({ status: 'watched' })))).toEqual(['iron-man', 'the-avengers'])
    expect(ids(filterEntries(entries, q({ status: 'upcoming' })))).toEqual(['doomsday'])
  })
  it('searches ignoring case and punctuation', () => {
    expect(normalize('Agents of S.H.I.E.L.D.')).toContain('shield')
    expect(ids(filterEntries(entries, q({ universe: 'other', search: 'shield' })))).toEqual(['shield'])
    expect(ids(filterEntries(entries, q({ search: 'WANDA' })))).toEqual(['wandavision'])
  })
})

describe('sortEntries and groupEntries', () => {
  const mcu = filterEntries(entries, DEFAULT_QUERY)
  it('release order groups by year', () => {
    const groups = groupEntries(sortEntries(mcu, 'release'), 'release')
    expect(groups.map((g) => g.label)).toEqual(['2008', '2011', '2012', '2021', '2026'])
    expect(groups[0].watched).toBe(1)
  })
  it('story order follows the timeline as one run', () => {
    const sorted = sortEntries(mcu, 'story')
    expect(ids(sorted)).toEqual(['cap', 'iron-man', 'the-avengers', 'wandavision', 'doomsday'])
    expect(groupEntries(sorted, 'story').map((g) => g.label)).toEqual(['In story order'])
  })
  it('title order ignores leading articles', () => {
    expect(sortableTitle('The Avengers')).toBe('Avengers')
    expect(ids(sortEntries(mcu, 'title'))).toEqual(['the-avengers', 'doomsday', 'cap', 'iron-man', 'wandavision'])
  })
  it('last watched puts recent first and unwatched last', () => {
    const groups = groupEntries(sortEntries(mcu, 'last-watched'), 'last-watched')
    expect(groups.map((g) => g.label)).toEqual(['Watched in 2019', 'Watched in 2018', 'Not watched yet'])
  })
  it('saga order groups with progress', () => {
    const groups = groupEntries(sortEntries(mcu, 'saga'), 'saga')
    expect(groups.map((g) => [g.label, g.watched, g.items.length])).toEqual([
      ['Infinity Saga', 2, 3],
      ['Multiverse Saga', 0, 2],
    ])
  })
})

describe('release order, by season', () => {
  // Two shows whose seasons alternate, like Daredevil and Jessica Jones.
  const shows: Catalog = {
    schemaVersion: 1,
    generatedAt: '',
    titles: [
      t('dd', { title: 'Daredevil', type: 'series', releaseDate: '2015-04-10', phase: null }),
      t('jj', { title: 'Jessica Jones', type: 'series', releaseDate: '2015-11-20', phase: null }),
      t('aou', { title: 'Avengers: Age of Ultron', releaseDate: '2015-05-01', phase: 2 }),
    ],
    seasons: [
      { id: 'dd-s1', titleId: 'dd', number: 1, label: 'Season 1', episodeCount: 13, premiereDate: '2015-04-10', phase: null },
      { id: 'dd-s2', titleId: 'dd', number: 2, label: 'Season 2', episodeCount: 13, premiereDate: '2016-03-18', phase: null },
      { id: 'jj-s1', titleId: 'jj', number: 1, label: 'Season 1', episodeCount: 13, premiereDate: '2015-11-20', phase: null },
      { id: 'jj-s2', titleId: 'jj', number: 2, label: 'Season 2', episodeCount: 13, premiereDate: '2018-03-08', phase: null },
      { id: 'dd-s3', titleId: 'dd', number: 3, label: 'Season 3', episodeCount: 13, premiereDate: '2018-10-19', phase: null },
    ],
  }
  const c = { now: '2026-10-16T00:00:00Z', newId: (() => { let i = 0; return () => `s${++i}` })() }
  const watched = checkOff(emptyData(c.now), c, 'dd', '2020-01-01', 'dd-s1')
  const v = buildTitleViews(shows, watched, '2026-10-16')

  it('interleaves seasons with each other and with movies by premiere date', () => {
    const sorted = sortEntries(toEntries(v, true), 'release-seasons')
    expect(sorted.map((e) => e.key)).toEqual(['dd-s1', 'aou', 'jj-s1', 'dd-s2', 'jj-s2', 'dd-s3'])
    expect(groupEntries(sorted, 'release-seasons').map((g) => [g.label, g.items.length, g.watched])).toEqual([
      ['2015', 3, 1],
      ['2016', 1, 0],
      ['2018', 2, 0],
    ])
  })

  it('gives each season its own status, so filters work per season', () => {
    const e = toEntries(v, true)
    expect(ids(filterEntries(e, q({ status: 'watched' })))).toEqual(['dd-s1'])
    expect(ids(filterEntries(e, q({ type: 'series', status: 'unwatched' }))).sort()).toEqual(['dd-s2', 'dd-s3', 'jj-s1', 'jj-s2'])
  })

  it('other sorts keep one row per show', () => {
    expect(toEntries(v, false).map((e) => e.key).sort()).toEqual(['aou', 'dd', 'jj'])
  })
})

describe('reviveQuery', () => {
  it('restores valid saved settings but never the search', () => {
    expect(reviveQuery({ ...DEFAULT_QUERY, universe: 'other', sort: 'release-seasons', phase: 4, sagas: ['Fox X-Men'], search: 'loki' })).toEqual({
      ...DEFAULT_QUERY,
      universe: 'other',
      sort: 'release-seasons',
      phase: 4,
      sagas: ['Fox X-Men'],
      search: '',
    })
  })
  it('reads group names saved before the Marvel and Disney+ names as their new ones', () => {
    expect(reviveQuery({ sagas: ['X-Men', 'Spider-Man', 'Classic Marvel', 'Infinity Saga'] }).sagas).toEqual([
      'Fox X-Men',
      'Sony Spider-Man',
      'Classic films',
      'Infinity Saga',
    ])
  })
  it('replaces anything damaged or unknown with defaults instead of failing', () => {
    expect(reviveQuery({ sort: 'bogus', universe: 'nope', type: 'x', sagas: 'notarray', status: 7, phase: '4' })).toEqual(DEFAULT_QUERY)
    expect(reviveQuery(null)).toEqual(DEFAULT_QUERY)
    expect(reviveQuery('junk')).toEqual(DEFAULT_QUERY)
    expect(reviveQuery({ sagas: ['Infinity Saga', 3, null] }).sagas).toEqual(['Infinity Saga'])
  })
})

describe('browse', () => {
  it('lists the universe in groups, with its saga and phase options', () => {
    const list = browse(views, q({}))
    expect(list.groups.map((g) => g.key)).toEqual(['2008', '2011', '2012', '2021', '2026'])
    expect(list.sagas).toEqual(['Infinity Saga', 'Multiverse Saga'])
    expect(list.phases).toEqual([1, 4, 6])
  })
  it('counts what other filter values would show, for the Filters drawer', () => {
    expect(browse(views, q({})).countFor({ sagas: ['Multiverse Saga'], phase: null, status: 'all' })).toBe(2)
    expect(browse(views, q({ type: 'movie' })).countFor({ sagas: ['Multiverse Saga'], phase: null, status: 'all' })).toBe(1)
  })
  it('knows when search or filters narrow the list', () => {
    expect(browse(views, q({})).filtered).toBe(false)
    expect(browse(views, q({ search: 'iron' })).filtered).toBe(true)
    expect(browse(views, q({ type: 'movie' })).filtered).toBe(true)
  })
  it('shows a year on each row only when the groups are not years already', () => {
    expect(browse(views, q({ sort: 'release' })).showYear).toBe(false)
    expect(browse(views, q({ sort: 'release-seasons' })).showYear).toBe(false)
    expect(browse(views, q({ sort: 'title' })).showYear).toBe(true)
  })
  it('calls a row a result when seasons are listed on their own', () => {
    expect(browse(views, q({ sort: 'release-seasons' })).noun).toBe('result')
    expect(browse(views, q({ sort: 'release' })).noun).toBe('title')
  })
  it('counts watched titles per universe, and per saga in saga order', () => {
    const list = browse(views, q({}))
    expect(list.universes).toEqual({ mcu: { done: 2, total: 5 }, other: { done: 0, total: 1 } })
    expect(list.sagaProgress).toEqual([
      { saga: 'Infinity Saga', done: 2, total: 3 },
      { saga: 'Multiverse Saga', done: 0, total: 2 },
    ])
  })
})

describe('switchUniverse', () => {
  it('drops the saga and phase filters, which belong to one universe', () => {
    expect(switchUniverse(q({ sagas: ['Infinity Saga'], phase: 1, status: 'watched' }), 'other')).toEqual(q({ universe: 'other', status: 'watched' }))
  })
  it('moves story order to release order for Other Marvel, which has no timeline', () => {
    expect(switchUniverse(q({ sort: 'story' }), 'other').sort).toBe('release')
    expect(switchUniverse(q({ universe: 'other', sort: 'title' }), 'mcu').sort).toBe('title')
  })
  it('changes nothing when the universe stays the same', () => {
    const same = q({ sagas: ['Infinity Saga'] })
    expect(switchUniverse(same, 'mcu')).toBe(same)
  })
})
