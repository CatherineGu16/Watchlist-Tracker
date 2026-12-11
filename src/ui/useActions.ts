import { useMemo } from 'react'
import type { TitleView } from '../lib/catalogView.ts'
import { todayIso } from '../lib/partialDate.ts'
import { checkOffDecision } from '../lib/checkOff.ts'
import { importBackup } from '../lib/privateData.ts'
import type { Collection, PrivateData, Season, Universe, Watch } from '../lib/types.ts'
import {
  checkOff,
  deleteWatch,
  finishWatch,
  logWatch,
  resetGroupPlacement,
  setEpisodes,
  setGroupPlacement,
  startSeason,
  updateWatch,
  type Edit,
  type NewWatch,
  type WatchPatch,
} from '../lib/watchActions.ts'
import { useToast } from '../components/toastContext.ts'
import {
  addCustomTitle,
  addSeason,
  deleteCustomSeason,
  deleteCustomTitle,
  newCustomTitleId,
  nextSeasonNumber,
  updateCustomSeason,
  updateCustomTitle,
  type SeasonInput,
  type TitleInput,
} from '../lib/customTitles.ts'
import { useStore } from '../store/StoreContext.tsx'
import { catalog } from '../store/useWatchlist.ts'

/** Every change goes through here: apply, save, and confirm with an Undo. */
export interface OpenDetailOptions {
  /** Jump straight to editing the latest watch's date. */
  editLatest?: boolean
}

export function useActions(openDetail?: (titleId: string, opts?: OpenDetailOptions) => void) {
  const store = useStore()
  const toast = useToast()

  return useMemo(() => {
    /**
     * Undo for one specific edit. Refused if anything changed after it (another edit, or another
     * device's changes merging in), so it can never revert something the confirmation isn't about.
     */
    const undoOf = (id: number) => ({
      label: 'Undo',
      onClick: () => {
        if (!store.undo(id)) toast('Can’t undo that now: something else changed since.')
      },
    })
    const run = (label: string, edit: Edit) => {
      const id = store.apply(edit, label)
      if (id !== null) toast(label, [undoOf(id)])
    }

    return {
      /**
       * The checkmark of a movie, special or season (season null for the first two). When the tap
       * should open the title, `openTitle` does it; by default that's the detail panel.
       */
      toggle(v: TitleView, season: Season | null, openTitle = () => openDetail?.(v.title.id)) {
        const decision = checkOffDecision(v, season, todayIso())
        if (decision.kind === 'open-title') return openTitle()
        if (decision.kind === 'uncheck') return run(decision.label, decision.edit)
        const id = store.apply(decision.edit, decision.label)
        if (id === null) return
        const followUp =
          decision.followUp === 'change-date'
            ? { label: 'Change date', onClick: () => openDetail?.(v.title.id, { editLatest: true }) }
            : { label: 'Open', onClick: () => openDetail?.(v.title.id) }
        toast(decision.label, [...(openDetail ? [followUp] : []), undoOf(id)])
      },
      logWatch(v: TitleView, w: Omit<NewWatch, 'titleId'>, label = `Logged a watch of ${v.title.title}`) {
        run(label, (d, c) => logWatch(d, c, { ...w, titleId: v.title.id }))
      },
      updateWatch(id: string, patch: WatchPatch, label = 'Updated watch') {
        run(label, (d, c) => updateWatch(d, c, id, patch))
      },
      deleteWatch(id: string, label = 'Removed watch') {
        run(label, (d, c) => deleteWatch(d, c, id))
      },
      startSeason(v: TitleView, s: Season) {
        const today = todayIso()
        run(`Started ${v.title.title} ${s.label}`, (d, c) => startSeason(d, c, v.title.id, s.id, today))
      },
      finishWatch(v: TitleView, w: Watch) {
        const today = todayIso()
        const season = v.seasons.find((s) => s.id === w.seasonId)
        run(`Finished ${v.title.title}${season ? ` ${season.label}` : ''}`, (d, c) => finishWatch(d, c, w.id, today))
      },
      markSeasonWatched(v: TitleView, s: Season) {
        const today = todayIso()
        run(`Checked off ${v.title.title} ${s.label}`, (d, c) => checkOff(d, c, v.title.id, today, s.id))
      },
      /** For seasons watched long ago: counts toward the show without inventing a date. */
      markSeasonsWatchedUndated(v: TitleView, seasons: Season[]) {
        run(`Marked ${seasons.length === 1 ? seasons[0].label : `${seasons.length} seasons`} watched`, (d, c) =>
          seasons.reduce((acc, s) => logWatch(acc, c, { titleId: v.title.id, seasonId: s.id, startDate: null, endDate: null }), d),
        )
      },
      /** Returns the new title's id so the caller can open it. */
      addTitle(input: TitleInput, seasons: SeasonInput[]): string | null {
        const id = newCustomTitleId(input.title, () => crypto.randomUUID())
        const label = `Added ${input.title.trim()}`
        const undoId = store.apply((d, c) => addCustomTitle(d, c, id, input, seasons), label)
        if (undoId === null) return null
        toast(label, [...(openDetail ? [{ label: 'Open', onClick: () => openDetail(id) }] : []), undoOf(undoId)])
        return id
      },
      updateTitle(id: string, input: TitleInput) {
        run(`Updated ${input.title.trim()}`, (d, c) => updateCustomTitle(d, c, id, input))
      },
      deleteTitle(v: TitleView) {
        run(`Deleted ${v.title.title}`, (d, c) => deleteCustomTitle(d, c, v.title.id))
      },
      addSeason(v: TitleView, input: SeasonInput) {
        run(`Added Season ${nextSeasonNumber(v.seasons)} to ${v.title.title}`, (d, c) => addSeason(d, c, v.title, catalog.seasons, input))
      },
      updateSeason(v: TitleView, s: Season, input: SeasonInput) {
        run(`Updated ${v.title.title} ${s.label}`, (d, c) => updateCustomSeason(d, c, s.id, input))
      },
      deleteSeason(v: TitleView, s: Season) {
        run(`Deleted ${v.title.title} ${s.label}`, (d, c) => deleteCustomSeason(d, c, s.id))
      },
      /** Moves a whole group between tabs; null puts it back where it's recommended. */
      setGroupPlacement(group: Collection, label: string, universe: Universe | null, recommended: Universe) {
        const to = universe ?? recommended
        run(`${label} now in ${to === 'mcu' ? 'MCU' : 'Other Marvel'}`, (d, c) => setGroupPlacement(d, c, group, universe))
      },
      resetGroupPlacement() {
        run('Back to the recommended placement', (d, c) => resetGroupPlacement(d, c))
      },
      importBackup(incoming: PrivateData, mode: 'merge' | 'replace') {
        run(mode === 'merge' ? 'Imported backup' : 'Replaced data from backup', (d) => importBackup(d, incoming, mode))
      },
      /** Episode stepper: saved quietly, no toast for every tap. */
      setEpisodes(watchId: string, episodes: number, episodeCount: number | null) {
        store.apply((d, c) => setEpisodes(d, c, watchId, episodes, episodeCount), 'Changed episode count')
      },
    }
  }, [store, toast, openDetail])
}
