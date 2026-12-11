import type { Collection, PartialDate, PrivateData, Universe, Watch } from './types.ts'

/** Pure edits to PrivateData. Every changed record gets a fresh updatedAt so sync merges pick it. */

export interface EditContext {
  now: string
  newId: () => string
}

export type Edit = (data: PrivateData, ctx: EditContext) => PrivateData

export interface NewWatch {
  titleId: string
  seasonId?: string | null
  startDate: PartialDate | null
  endDate: PartialDate | null
  approximate?: boolean
  episodesWatched?: number | null
  note?: string
}

export function logWatch(data: PrivateData, ctx: EditContext, w: NewWatch): PrivateData {
  const watch: Watch = {
    id: ctx.newId(),
    titleId: w.titleId,
    seasonId: w.seasonId ?? null,
    startDate: w.startDate,
    endDate: w.endDate,
    approximate: w.approximate ?? false,
    episodesWatched: w.episodesWatched ?? null,
    note: w.note ?? '',
    createdAt: ctx.now,
    updatedAt: ctx.now,
  }
  return { ...data, updatedAt: ctx.now, watches: [...data.watches, watch] }
}

export type WatchPatch = Partial<Pick<Watch, 'startDate' | 'endDate' | 'approximate' | 'episodesWatched' | 'note'>>

export function updateWatch(data: PrivateData, ctx: EditContext, id: string, patch: WatchPatch): PrivateData {
  if (!data.watches.some((w) => w.id === id && !w.deleted)) throw new Error(`No watch ${id}`)
  return {
    ...data,
    updatedAt: ctx.now,
    watches: data.watches.map((w) => (w.id === id ? { ...w, ...patch, updatedAt: ctx.now } : w)),
  }
}

/** Soft delete: the tombstone tells other devices the watch is gone. */
export function deleteWatch(data: PrivateData, ctx: EditContext, id: string): PrivateData {
  return {
    ...data,
    updatedAt: ctx.now,
    watches: data.watches.map((w) => (w.id === id ? { ...w, deleted: true, updatedAt: ctx.now } : w)),
  }
}

/** Movie, special, or a whole season watched in one go: starts and ends today. */
export function checkOff(data: PrivateData, ctx: EditContext, titleId: string, today: PartialDate, seasonId: string | null = null) {
  return logWatch(data, ctx, { titleId, seasonId, startDate: today, endDate: today })
}

export function startSeason(data: PrivateData, ctx: EditContext, titleId: string, seasonId: string, today: PartialDate) {
  return logWatch(data, ctx, { titleId, seasonId, startDate: today, endDate: null, episodesWatched: 0 })
}

/** Finished watches are assumed complete, so the episode counter is cleared. */
export function finishWatch(data: PrivateData, ctx: EditContext, id: string, today: PartialDate) {
  return updateWatch(data, ctx, id, { endDate: today, episodesWatched: null })
}

export function setEpisodes(data: PrivateData, ctx: EditContext, id: string, episodes: number, episodeCount: number | null) {
  const max = episodeCount ?? Number.POSITIVE_INFINITY
  return updateWatch(data, ctx, id, { episodesWatched: Math.max(0, Math.min(episodes, max)) })
}

/** Puts every group back where the catalog recommends. */
export function resetGroupPlacement(data: PrivateData, ctx: EditContext): PrivateData {
  return { ...data, updatedAt: ctx.now, groupPlacement: { values: {}, updatedAt: ctx.now } }
}

/** Moves a whole group (e.g. the Fox X-Men films) between the MCU and Other Marvel tabs. */
export function setGroupPlacement(data: PrivateData, ctx: EditContext, group: Collection, universe: Universe | null): PrivateData {
  const values = { ...data.groupPlacement?.values }
  if (universe === null) delete values[group]
  else values[group] = universe
  return { ...data, updatedAt: ctx.now, groupPlacement: { values, updatedAt: ctx.now } }
}
