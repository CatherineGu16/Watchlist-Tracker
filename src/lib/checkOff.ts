import type { TitleView } from './catalogView.ts'
import type { PartialDate, Season } from './types.ts'
import { checkOff, deleteWatch, type Edit } from './watchActions.ts'
import { progressOf } from './watchProgress.ts'

export type CheckOffDecision =
  | { kind: 'check'; edit: Edit; label: string; followUp: 'change-date' | 'open' }
  | { kind: 'uncheck'; edit: Edit; label: string }
  | { kind: 'open-title' }

/**
 * What a tap on a movie's or season's checkmark does. It checks off only something with no watches
 * and unchecks only a lone watch with no date. Anything else (a dated watch, several watches, one
 * underway) opens the title instead, so a stray tap can't lose any history.
 */
export function checkOffDecision(view: TitleView, season: Season | null, today: PartialDate): CheckOffDecision {
  const { watches, finished, locked } = progressOf(view, season)
  const name = season ? `${view.title.title} ${season.label}` : view.title.title
  if (locked) return { kind: 'open-title' }
  if (watches.length === 0) {
    return {
      kind: 'check',
      edit: (d, c) => checkOff(d, c, view.title.id, today, season?.id ?? null),
      label: `Checked off ${name}`,
      followUp: season ? 'open' : 'change-date',
    }
  }
  if (watches.length === 1 && finished.length === 1) {
    const { id } = finished[0]
    return { kind: 'uncheck', edit: (d, c) => deleteWatch(d, c, id), label: `Unchecked ${name}` }
  }
  return { kind: 'open-title' }
}
