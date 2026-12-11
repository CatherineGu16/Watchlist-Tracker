import { describe, expect, it } from 'vitest'
import { buildTitleViews } from './catalogView.ts'
import { emptyData } from './privateData.ts'
import type { Catalog, PrivateData } from './types.ts'
import { checkOff, logWatch, setEpisodes, startSeason, updateWatch, type EditContext } from './watchActions.ts'
import { progressOf } from './watchProgress.ts'

const TODAY = '2026-10-16'
const catalog: Catalog = {
  schemaVersion: 1,
  generatedAt: '',
  titles: [
    {
      id: 'dd', title: 'Daredevil: Born Again', type: 'series', releaseDate: '2025-03-04', universe: 'mcu', saga: 'Multiverse Saga',
      phase: 5, chronoIndex: null, studio: 'Marvel Studios', tmdbId: null, posterPath: null,
    },
    {
      id: 'ff', title: 'The Fantastic Four: First Steps', type: 'movie', releaseDate: '2025-07-25', universe: 'mcu', saga: 'Multiverse Saga',
      phase: 6, chronoIndex: null, studio: 'Marvel Studios', tmdbId: null, posterPath: null,
    },
  ],
  seasons: [
    { id: 'dd-s1', titleId: 'dd', number: 1, label: 'Season 1', episodeCount: 9, premiereDate: '2025-03-04', phase: 5 },
    { id: 'dd-s2', titleId: 'dd', number: 2, label: 'Season 2', episodeCount: 8, premiereDate: '2026-03-24', phase: 6 },
    { id: 'dd-s3', titleId: 'dd', number: 3, label: 'Season 3', episodeCount: 8, premiereDate: '2026-09', phase: 6 },
    { id: 'dd-s4', titleId: 'dd', number: 4, label: 'Season 4', episodeCount: null, premiereDate: '2027', phase: 6 },
  ],
}

/** Each edit gets a later clock, so "updated most recently" follows the order of edits. */
const ctx = (): EditContext => {
  let i = 0
  let tick = 0
  return {
    get now() {
      return `2026-10-16T00:00:${String(++tick).padStart(2, '0')}Z`
    },
    newId: () => `w${++i}`,
  }
}
const views = (data: PrivateData) => buildTitleViews(catalog, data, TODAY)
const show = (data: PrivateData) => views(data)[0].show!
const movie = (data: PrivateData) => views(data)[1]

describe('Current season', () => {
  it('is the season whose open watch was updated most recently, not the first one started', () => {
    const c = ctx()
    let d = startSeason(emptyData(''), c, 'dd', 'dd-s2', TODAY)
    d = startSeason(d, c, 'dd', 'dd-s1', TODAY)
    expect(show(d).current?.season.number).toBe(1)
    d = setEpisodes(d, c, 'w1', 3, 8)
    expect(show(d).current?.season.number).toBe(2)
    expect(show(d).alsoOpen.map((p) => p.season.number)).toEqual([1])
  })
  it('is empty when nothing is open', () => {
    expect(show(checkOff(emptyData(''), ctx(), 'dd', TODAY, 'dd-s1')).current).toBeNull()
  })
})

describe('Next season', () => {
  it('is the first released season when none are watched', () => {
    expect(show(emptyData('')).nextSeason?.number).toBe(1)
  })
  it('is the first unwatched season after the highest one watched', () => {
    expect(show(checkOff(emptyData(''), ctx(), 'dd', TODAY, 'dd-s1')).nextSeason?.number).toBe(2)
  })
  it('skips a season left unwatched behind you', () => {
    expect(show(checkOff(emptyData(''), ctx(), 'dd', TODAY, 'dd-s2')).nextSeason?.number).toBe(3)
  })
  it('is empty once caught up, even with a gap behind you', () => {
    const d = checkOff(emptyData(''), ctx(), 'dd', TODAY, 'dd-s3')
    expect(show(d).nextSeason).toBeNull()
  })
})

describe('Upcoming season', () => {
  it('is the first season not out yet, judged as a partial date', () => {
    expect(show(emptyData('')).upcomingSeason?.number).toBe(4)
  })
})

describe('Watch progress of one season', () => {
  it('counts episodes of the open watch and knows when they reach the end', () => {
    const c = ctx()
    let d = startSeason(emptyData(''), c, 'dd', 'dd-s2', TODAY)
    d = setEpisodes(d, c, 'w1', 7, 8)
    const view = views(d)[0]
    const s2 = progressOf(view, view.seasons[1])
    expect([s2.status, s2.episodesDone, s2.episodeCount, s2.atEnd]).toEqual(['in-progress', 7, 8, false])
    const done = progressOf(views(setEpisodes(d, c, 'w1', 8, 8))[0], view.seasons[1])
    expect(done.atEnd).toBe(true)
  })
  it('locks once it has a dated watch, but not for "date unknown"', () => {
    const undated = logWatch(emptyData(''), ctx(), { titleId: 'dd', seasonId: 'dd-s1', startDate: null, endDate: null })
    expect(show(undated).seasons[0].locked).toBe(false)
    expect(show(checkOff(emptyData(''), ctx(), 'dd', TODAY, 'dd-s1')).seasons[0].locked).toBe(true)
  })
  it('lists finished watches oldest first and keeps the latest date', () => {
    const c = ctx()
    let d = checkOff(emptyData(''), c, 'dd', '2025-04-01', 'dd-s1')
    d = checkOff(d, c, 'dd', '2026-01-10', 'dd-s1')
    const s1 = show(d).seasons[0]
    expect(s1.finished.map((w) => w.endDate)).toEqual(['2025-04-01', '2026-01-10'])
    expect(s1.lastWatched).toBe('2026-01-10')
  })
})

describe('Watch progress of a movie', () => {
  it('has one record with no season', () => {
    const view = movie(checkOff(emptyData(''), ctx(), 'ff', TODAY))
    expect(view.show).toBeNull()
    expect(view.progress).toHaveLength(1)
    const p = progressOf(view, null)
    expect([p.season, p.status, p.locked, p.finished.length]).toEqual([null, 'watched', true, 1])
  })
  it('follows the latest open watch', () => {
    const c = ctx()
    let d = logWatch(emptyData(''), c, { titleId: 'ff', seasonId: null, startDate: '2026-10-01', endDate: null })
    d = logWatch(d, c, { titleId: 'ff', seasonId: null, startDate: '2026-10-02', endDate: null })
    d = updateWatch(d, c, 'w1', { note: 'paused' })
    expect(progressOf(movie(d), null).open?.id).toBe('w1')
  })
})
