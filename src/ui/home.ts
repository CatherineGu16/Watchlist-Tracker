import type { TitleView } from '../lib/catalogView.ts'
import { comparePartialDates } from '../lib/partialDate.ts'
import type { Season, Watch } from '../lib/types.ts'
import type { WatchProgress } from '../lib/watchProgress.ts'

export interface HomeItem {
  view: TitleView
  season: Season | null
  watch: Watch
  progress: WatchProgress
}

/** Every movie or season in progress, most recently touched first. */
export function continueWatching(views: TitleView[]): HomeItem[] {
  return views
    .flatMap((view) => view.progress.flatMap((progress) => (progress.open ? [{ view, season: progress.season, watch: progress.open, progress }] : [])))
    .sort((a, b) => b.watch.updatedAt.localeCompare(a.watch.updatedAt))
}

/**
 * The latest finished watches with a date, newest first, one entry per movie or season.
 * Watches with no date never show here: there's no "when" to sort them by.
 */
export function recentlyWatched(views: TitleView[], limit = 5): HomeItem[] {
  return views
    .flatMap((view) =>
      view.progress.flatMap((progress) => {
        const watch = progress.finished.filter((w) => w.endDate !== null).sort(newestEnd)[0]
        return watch ? [{ view, season: progress.season, watch, progress }] : []
      }),
    )
    .sort((a, b) => newestEnd(a.watch, b.watch))
    .slice(0, limit)
}

const newestEnd = (a: Watch, b: Watch) => comparePartialDates(b.endDate!, a.endDate!) || b.updatedAt.localeCompare(a.updatedAt)

/**
 * What to watch next: MCU titles that are out and you haven't finished or started, in release order,
 * so it picks up wherever your watching left off.
 */
export function upNext(views: TitleView[], limit = 6): TitleView[] {
  return views
    .filter((v) => v.title.universe === 'mcu' && v.title.releaseDate !== null)
    .filter((v) => v.summary.status !== 'watched' && v.summary.status !== 'upcoming' && !v.progress.some((p) => p.open))
    .sort((a, b) => comparePartialDates(a.title.releaseDate!, b.title.releaseDate!) || a.title.title.localeCompare(b.title.title))
    .slice(0, limit)
}
