import type { TitleView } from '../lib/catalogView.ts'
import type { Season } from '../lib/types.ts'

export type SeriesNote =
  | { kind: 'watching'; season: Season; episodes: number | null }
  | { kind: 'new-season'; season: Season }
  | { kind: 'next-season'; season: Season }
  | null

/**
 * The one thing worth saying about a show in the list, in priority order: the season you're in
 * the middle of, a season that came out after you caught up, or the next announced season.
 */
export function seriesNote(view: TitleView): SeriesNote {
  const { show } = view
  if (!show) return null
  if (show.current) return { kind: 'watching', season: show.current.season, episodes: show.current.open?.episodesWatched ?? null }
  // Behind on a season released after ones you've seen.
  const watchedAny = show.seasons.some((p) => p.status === 'watched')
  if (watchedAny && show.nextSeason) return { kind: 'new-season', season: show.nextSeason }
  if ((view.summary.status === 'watched' || view.summary.seasonsReleased === 0) && show.upcomingSeason) {
    return { kind: 'next-season', season: show.upcomingSeason }
  }
  return null
}

export const shortSeason = (s: Season) => `S${s.number}`
