import { comparePartialDates, isOnOrBefore } from './partialDate.ts'
import type { PartialDate, Season, Title, Watch } from './types.ts'

export type ItemStatus = 'watched' | 'in-progress' | 'unwatched' | 'upcoming'

/** Finished: has an end date, or has no dates at all ("watched, date unknown"). */
export function isFinished(w: Watch): boolean {
  return !w.deleted && (w.endDate !== null || w.startDate === null)
}

/**
 * A finished watch with a date. Once a movie or season has one, its checkmark only shows that it's
 * watched: a tap opens the title instead of un-checking it, so a stray tap can't lose the date.
 */
export function hasDatedWatch(watches: Watch[]): boolean {
  return watches.some((w) => isFinished(w) && (w.startDate !== null || w.endDate !== null))
}

/** Open: started, not finished yet. */
export function isOpen(w: Watch): boolean {
  return !w.deleted && w.startDate !== null && w.endDate === null
}

export function isReleased(date: PartialDate | null, today: PartialDate): boolean {
  return date !== null && isOnOrBefore(date, today)
}

/** The status of one movie, special or season, given only its own watches. */
export function itemStatus(watches: Watch[], releaseDate: PartialDate | null, today: PartialDate): ItemStatus {
  if (watches.some(isFinished)) return 'watched'
  if (watches.some(isOpen)) return 'in-progress'
  return isReleased(releaseDate, today) ? 'unwatched' : 'upcoming'
}

export function seasonStatus(season: Season, watches: Watch[], today: PartialDate): ItemStatus {
  return itemStatus(watches.filter((w) => w.seasonId === season.id), season.premiereDate, today)
}

export interface TitleSummary {
  status: ItemStatus
  /** Series only: released seasons finished / released seasons. */
  seasonsDone: number
  seasonsReleased: number
  /** Movies: finished watches. Series: complete runs (the fewest watches of any released season). */
  watchCount: number
  firstWatched: PartialDate | null
  lastWatched: PartialDate | null
}

export function summarizeTitle(
  title: Title,
  seasons: Season[],
  watches: Watch[],
  today: PartialDate,
): TitleSummary {
  const mine = watches.filter((w) => w.titleId === title.id && !w.deleted)
  const dates = watchDates(mine)
  const firstWatched = dates[0] ?? null
  const lastWatched = dates.at(-1) ?? null

  if (title.type !== 'series') {
    const status = itemStatus(mine, title.releaseDate, today)
    return { status, seasonsDone: 0, seasonsReleased: 0, watchCount: mine.filter(isFinished).length, firstWatched, lastWatched }
  }

  const mySeasons = seasons.filter((s) => s.titleId === title.id)
  const released = mySeasons.filter((s) => isReleased(s.premiereDate, today))
  const statuses = released.map((s) => seasonStatus(s, mine, today))
  const seasonsDone = statuses.filter((s) => s === 'watched').length
  const watchCount =
    released.length === 0
      ? 0
      : Math.min(...released.map((s) => mine.filter((w) => w.seasonId === s.id && isFinished(w)).length))

  let status: ItemStatus
  if (released.length === 0) status = 'upcoming'
  else if (seasonsDone === released.length) status = 'watched'
  else if (seasonsDone > 0 || statuses.includes('in-progress')) status = 'in-progress'
  else status = 'unwatched'

  return { status, seasonsDone, seasonsReleased: released.length, watchCount, firstWatched, lastWatched }
}

/** Each watch's end date, or its start date while open, oldest first. Undated watches have none. */
export function watchDates(watches: Watch[]): PartialDate[] {
  return watches
    .map((w) => w.endDate ?? w.startDate)
    .filter((d): d is PartialDate => d !== null)
    .sort(comparePartialDates)
}

/** Oldest first; a watch with no dates sorts first since it's usually the earliest viewing. */
export function compareWatches(a: Watch, b: Watch): number {
  const x = a.startDate ?? a.endDate ?? ''
  const y = b.startDate ?? b.endDate ?? ''
  return x < y ? -1 : x > y ? 1 : a.createdAt.localeCompare(b.createdAt)
}
