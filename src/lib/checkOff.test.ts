import { describe, expect, it } from 'vitest'
import { buildTitleViews } from './catalogView.ts'
import { checkOffDecision } from './checkOff.ts'
import { emptyData } from './privateData.ts'
import type { Catalog, PrivateData } from './types.ts'
import { checkOff, logWatch, startSeason, type EditContext } from './watchActions.ts'

const TODAY = '2026-10-16'
const catalog: Catalog = {
  schemaVersion: 1,
  generatedAt: '',
  titles: [
    {
      id: 'ff', title: 'The Fantastic Four: First Steps', type: 'movie', releaseDate: '2025-07-25', universe: 'mcu', saga: 'Multiverse Saga',
      phase: 6, chronoIndex: null, studio: 'Marvel Studios', tmdbId: null, posterPath: null,
    },
    {
      id: 'dd', title: 'Daredevil: Born Again', type: 'series', releaseDate: '2025-03-04', universe: 'mcu', saga: 'Multiverse Saga',
      phase: 5, chronoIndex: null, studio: 'Marvel Studios', tmdbId: null, posterPath: null,
    },
  ],
  seasons: [{ id: 'dd-s1', titleId: 'dd', number: 1, label: 'Season 1', episodeCount: 9, premiereDate: '2025-03-04', phase: 5 }],
}

const ctx = (): EditContext => {
  let i = 0
  return { now: '2026-10-16T00:00:00Z', newId: () => `w${++i}` }
}
const views = (data: PrivateData) => buildTitleViews(catalog, data, TODAY)
const tapMovie = (data: PrivateData) => checkOffDecision(views(data)[0], null, TODAY)
const tapSeason = (data: PrivateData) => {
  const show = views(data)[1]
  return checkOffDecision(show, show.seasons[0], TODAY)
}
const live = (data: PrivateData) => data.watches.filter((w) => !w.deleted)
const undated = (data: PrivateData, seasonId: string | null) =>
  logWatch(data, ctx(), { titleId: seasonId ? 'dd' : 'ff', seasonId, startDate: null, endDate: null })

describe('tapping a checkmark', () => {
  it('checks off a movie with no watches as watched today, offering to change the date', () => {
    const decision = tapMovie(emptyData(''))
    expect(decision).toMatchObject({ kind: 'check', label: 'Checked off The Fantastic Four: First Steps', followUp: 'change-date' })
    if (decision.kind !== 'check') return
    expect(live(decision.edit(emptyData(''), ctx()))).toMatchObject([{ titleId: 'ff', seasonId: null, startDate: TODAY, endDate: TODAY }])
  })

  it('checks off a season with no watches, offering to open the show', () => {
    const decision = tapSeason(emptyData(''))
    expect(decision).toMatchObject({ kind: 'check', label: 'Checked off Daredevil: Born Again Season 1', followUp: 'open' })
    if (decision.kind !== 'check') return
    expect(live(decision.edit(emptyData(''), ctx()))).toMatchObject([{ titleId: 'dd', seasonId: 'dd-s1', endDate: TODAY }])
  })

  it('opens the title once it has a dated watch, so a stray tap cannot lose the date', () => {
    expect(tapMovie(checkOff(emptyData(''), ctx(), 'ff', TODAY))).toEqual({ kind: 'open-title' })
    expect(tapSeason(checkOff(emptyData(''), ctx(), 'dd', TODAY, 'dd-s1'))).toEqual({ kind: 'open-title' })
  })

  it('unchecks a lone watch with no date', () => {
    const data = undated(emptyData(''), null)
    const decision = tapMovie(data)
    expect(decision).toMatchObject({ kind: 'uncheck', label: 'Unchecked The Fantastic Four: First Steps' })
    if (decision.kind !== 'uncheck') return
    expect(live(decision.edit(data, ctx()))).toEqual([])
  })

  it('opens the title when there are several undated watches to choose from', () => {
    expect(tapMovie(undated(undated(emptyData(''), null), null))).toEqual({ kind: 'open-title' })
  })

  it('opens the title for a season underway', () => {
    expect(tapSeason(startSeason(emptyData(''), ctx(), 'dd', 'dd-s1', TODAY))).toEqual({ kind: 'open-title' })
  })

  it('opens the title for a movie underway, instead of logging a second watch beside it', () => {
    const started = logWatch(emptyData(''), ctx(), { titleId: 'ff', startDate: TODAY, endDate: null })
    expect(tapMovie(started)).toEqual({ kind: 'open-title' })
  })
})
