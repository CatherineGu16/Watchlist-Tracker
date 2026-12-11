import { currentSagaName } from './sagaNames.ts'
import { summarizeTitle, type TitleSummary } from './status.ts'
import type { Catalog, PartialDate, PrivateData, Season, Title, Watch } from './types.ts'
import { showProgress, watchProgress, type ShowProgress, type WatchProgress } from './watchProgress.ts'

export interface TitleView {
  title: Title
  seasons: Season[]
  watches: Watch[]
  summary: TitleSummary
  /** One record for a movie or special; one per season, in order, for a show. */
  progress: WatchProgress[]
  /** Shows only. */
  show: ShowProgress | null
}

/** Public catalog + your custom titles and overrides + your watches → what the screen shows. */
export function buildTitleViews(catalog: Catalog, data: PrivateData, today: PartialDate): TitleView[] {
  const placement = data.groupPlacement?.values ?? {}
  const titles = [...catalog.titles, ...data.customTitles.filter((t) => !t.deleted)].map((t) => {
    const moved = t.collection && placement[t.collection] ? { ...t, universe: placement[t.collection]! } : t
    const title = data.titleOverrides[t.id] ? { ...moved, ...data.titleOverrides[t.id], id: t.id } : moved
    return title.saga === currentSagaName(title.saga) ? title : { ...title, saga: currentSagaName(title.saga) }
  })
  const seasons = [...catalog.seasons, ...data.customSeasons.filter((s) => !s.deleted)]
  const seasonsBy = groupBy(seasons, (s) => s.titleId)
  const watchesBy = groupBy(
    data.watches.filter((w) => !w.deleted),
    (w) => w.titleId,
  )

  return titles.map((title) => {
    const mySeasons = (seasonsBy.get(title.id) ?? []).sort((a, b) => a.number - b.number)
    const myWatches = watchesBy.get(title.id) ?? []
    const summary = summarizeTitle(title, mySeasons, myWatches, today)
    if (title.type !== 'series') {
      const progress = [watchProgress(myWatches, null, title.releaseDate, today)]
      return { title, seasons: mySeasons, watches: myWatches, summary, progress, show: null }
    }
    const seasonsProgress = mySeasons.map((s) => watchProgress(myWatches.filter((w) => w.seasonId === s.id), s, s.premiereDate, today))
    return { title, seasons: mySeasons, watches: myWatches, summary, progress: seasonsProgress, show: showProgress(seasonsProgress, today) }
  })
}

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const x of xs) {
    const k = key(x)
    const list = m.get(k)
    if (list) list.push(x)
    else m.set(k, [x])
  }
  return m
}
