import type { TitleView } from './catalogView.ts'
import { compareWatches, hasDatedWatch, isFinished, isOpen, isReleased, itemStatus, watchDates, type ItemStatus } from './status.ts'
import type { PartialDate, Season, Watch } from './types.ts'

/** What your watches add up to for one movie or special (no season), or one season of a show. */
export interface WatchProgress<S extends Season | null = Season | null> {
  season: S
  status: ItemStatus
  /** Oldest first. */
  watches: Watch[]
  /** Oldest first. */
  finished: Watch[]
  /** The open watch updated most recently. */
  open: Watch | null
  /** Has a dated watch: a tap on its checkmark opens the title instead of un-checking it. */
  locked: boolean
  /** Episodes into the open watch. */
  episodesDone: number
  episodeCount: number | null
  /** The open watch has reached the season's last episode. */
  atEnd: boolean
  lastWatched: PartialDate | null
}

export type SeasonProgress = WatchProgress<Season>

/** Where you are with a show as a whole. */
export interface ShowProgress {
  /** In season order. */
  seasons: SeasonProgress[]
  /** The season whose open watch was updated most recently. */
  current: SeasonProgress | null
  /** Other seasons with an open watch, most recently updated first. */
  alsoOpen: SeasonProgress[]
  /** The first released, unwatched season after the highest one watched (or the first, if none are). */
  nextSeason: Season | null
  /** The first season that hasn't premiered yet. */
  upcomingSeason: Season | null
}

export function watchProgress<S extends Season | null>(
  watches: Watch[],
  season: S,
  releaseDate: PartialDate | null,
  today: PartialDate,
): WatchProgress<S> {
  const sorted = [...watches].sort(compareWatches)
  const open = mostRecentlyUpdated(sorted.filter(isOpen))[0] ?? null
  const episodeCount = season?.episodeCount ?? null
  const episodesDone = open?.episodesWatched ?? 0
  return {
    season,
    status: itemStatus(sorted, releaseDate, today),
    watches: sorted,
    finished: sorted.filter(isFinished),
    open,
    locked: hasDatedWatch(sorted),
    episodesDone,
    episodeCount,
    atEnd: open !== null && episodeCount !== null && episodesDone >= episodeCount,
    lastWatched: watchDates(sorted).at(-1) ?? null,
  }
}

export function showProgress(seasons: SeasonProgress[], today: PartialDate): ShowProgress {
  const [current = null, ...alsoOpen] = seasons
    .filter((p) => p.open !== null)
    .sort((a, b) => b.open!.updatedAt.localeCompare(a.open!.updatedAt))
  const highestWatched = Math.max(0, ...seasons.filter((p) => p.status === 'watched').map((p) => p.season.number))
  return {
    seasons,
    current,
    alsoOpen,
    nextSeason: seasons.find((p) => p.status === 'unwatched' && p.season.number > highestWatched)?.season ?? null,
    upcomingSeason: seasons.find((p) => !isReleased(p.season.premiereDate, today))?.season ?? null,
  }
}

/** The progress of a movie or special (season null), or of one of a show's seasons. */
export function progressOf(view: TitleView, season: Season | null): WatchProgress {
  const found = view.progress.find((p) => (p.season?.id ?? null) === (season?.id ?? null))
  if (!found) throw new Error(`${view.title.title} has no progress for ${season?.label ?? 'the title itself'}`)
  return found
}

function mostRecentlyUpdated(watches: Watch[]): Watch[] {
  return [...watches].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}
