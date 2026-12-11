import type { Collection, PartialDate, PrivateData, Universe, Watch } from './types.ts'

/** Pure edits to PrivateData. Every changed record gets a fresh updatedAt so sync merges pick it. */

export interface EditContext {
  now: string
  newId: () => string
}

export type Edit = (data: PrivateData, ctx: EditContext) => PrivateData

export function emptyData(now: string): PrivateData {
  return { schemaVersion: 1, updatedAt: now, watches: [], customTitles: [], customSeasons: [], titleOverrides: {} }
}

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

/**
 * Restores an earlier snapshot as new edits, so undo also wins over the change on other devices:
 * records that differ or went missing get the snapshot's version with a fresh updatedAt; records added since are deleted.
 */
export function revertTo(current: PrivateData, snapshot: PrivateData, ctx: EditContext): PrivateData {
  return {
    ...snapshot,
    updatedAt: ctx.now,
    watches: revertRecords(current.watches, snapshot.watches, ctx.now),
    customTitles: revertRecords(current.customTitles, snapshot.customTitles, ctx.now),
    customSeasons: revertRecords(current.customSeasons, snapshot.customSeasons, ctx.now),
    // A restored placement is a new choice, so it must beat whatever other devices synced meanwhile.
    ...(JSON.stringify(current.groupPlacement?.values ?? {}) === JSON.stringify(snapshot.groupPlacement?.values ?? {})
      ? { groupPlacement: current.groupPlacement }
      : { groupPlacement: { values: snapshot.groupPlacement?.values ?? {}, updatedAt: ctx.now } }),
  }
}

function revertRecords<T extends { id: string; updatedAt?: string; deleted?: boolean }>(current: T[], snapshot: T[], now: string): T[] {
  const before = new Map(snapshot.map((x) => [x.id, x]))
  const ids = new Set(current.map((x) => x.id))
  const reverted = current.map((x) => {
    const old = before.get(x.id)
    if (!old) return x.deleted ? x : { ...x, deleted: true, updatedAt: now }
    return JSON.stringify(old) === JSON.stringify(x) ? x : { ...old, updatedAt: now }
  })
  // Records the edit dropped outright (a Replace import) come back too.
  const dropped = snapshot.filter((x) => !ids.has(x.id)).map((x) => ({ ...x, updatedAt: now }))
  return [...reverted, ...dropped]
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
