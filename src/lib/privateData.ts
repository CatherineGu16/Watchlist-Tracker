import { isPartialDate } from './partialDate.ts'
import type { PrivateData, Season, Title, Watch } from './types.ts'
import type { EditContext } from './watchActions.ts'

/**
 * Every synced field of PrivateData, declared once with how it behaves. Empty, parse, merge, undo
 * and sync's change check are all built from this table, so a new field is one entry here, and
 * leaving it out doesn't compile.
 */
interface FieldKind<T> {
  empty: () => T
  /** Import and sync: checks a field read from a file. */
  parse: (raw: unknown) => T
  /** Combines two devices' copies. */
  merge: (a: T, b: T) => T
  /** Undo: brings back the snapshot's value as a new edit, so it also wins on other devices. */
  revert: (current: T, snapshot: T, now: string) => T
  /** The value with its order normalised, for comparing content. */
  canonical: (value: T) => unknown
}

type SyncedFields = Omit<PrivateData, 'schemaVersion' | 'updatedAt'>
type FieldName = keyof SyncedFields
type Synced = { id: string; updatedAt?: string; deleted?: boolean }
type Placement = PrivateData['groupPlacement']

const FIELDS: { [K in FieldName]-?: FieldKind<SyncedFields[K]> } = {
  watches: records(parseWatches),
  // Titles and seasons you added: drop anything malformed rather than letting it break the list.
  customTitles: records((raw) =>
    (Array.isArray(raw) ? (raw as Title[]) : []).filter(
      (t) => isObject(t) && typeof t.id === 'string' && typeof t.title === 'string' && ['movie', 'series', 'special'].includes(t.type),
    ),
  ),
  customSeasons: records((raw) =>
    (Array.isArray(raw) ? (raw as Season[]) : []).filter(
      (s) => isObject(s) && typeof s.id === 'string' && typeof s.titleId === 'string' && typeof s.number === 'number',
    ),
  ),
  titleOverrides: {
    empty: () => ({}),
    parse: (raw) => (isObject(raw) ? (raw as PrivateData['titleOverrides']) : {}),
    merge: (a, b) => {
      const out = { ...a }
      for (const [id, o] of Object.entries(b)) out[id] = { ...out[id], ...o }
      return out
    },
    revert: (_current, snapshot) => snapshot,
    canonical: sortedEntries,
  },
  groupPlacement: {
    empty: () => undefined,
    parse: (raw) => (isObject(raw) && isObject((raw as { values?: unknown }).values) ? (raw as Placement) : undefined),
    merge: (a, b) => (!a ? b : !b ? a : b.updatedAt > a.updatedAt ? b : a),
    // A restored placement is a new choice, so it must beat whatever other devices synced meanwhile.
    revert: (current, snapshot, now) =>
      JSON.stringify(current?.values ?? {}) === JSON.stringify(snapshot?.values ?? {}) ? current : { values: snapshot?.values ?? {}, updatedAt: now },
    // Its updatedAt counts too: it decides which device's choice wins the next merge.
    canonical: (p) => (p ? { u: p.updatedAt, v: sortedEntries(p.values) } : null),
  },
}

const FIELD_NAMES = Object.keys(FIELDS) as FieldName[]

/** A list of records that sync one by one: the newer updatedAt wins, and deletes travel as tombstones. */
function records<T extends Synced>(parse: (raw: unknown) => T[]): FieldKind<T[]> {
  return {
    empty: () => [],
    parse,
    merge: newestById,
    revert: revertRecords,
    canonical: (xs) => [...xs].sort((x, y) => x.id.localeCompare(y.id)),
  }
}

export function emptyData(now: string): PrivateData {
  return { schemaVersion: 1, updatedAt: now, ...eachField((kind) => kind.empty()) }
}

/**
 * Combines two copies of your data, field by field: the newer edit wins, and deletes travel as
 * tombstones. Used for Import (merge) and GitHub sync.
 */
export function mergeData(a: PrivateData, b: PrivateData): PrivateData {
  return {
    schemaVersion: 1,
    updatedAt: a.updatedAt > b.updatedAt ? a.updatedAt : b.updatedAt,
    ...eachField((kind, key) => kind.merge(a[key], b[key])),
  }
}

/** Import: merge keeps edits from both; replace swaps in the file as-is. */
export function importBackup(data: PrivateData, incoming: PrivateData, mode: 'merge' | 'replace'): PrivateData {
  return mode === 'merge' ? mergeData(data, incoming) : incoming
}

/**
 * Restores an earlier snapshot as new edits, so undo also wins over the change on other devices:
 * records that differ or went missing get the snapshot's version with a fresh updatedAt; records added since are deleted.
 */
export function revertTo(current: PrivateData, snapshot: PrivateData, ctx: EditContext): PrivateData {
  return { schemaVersion: 1, updatedAt: ctx.now, ...eachField((kind, key) => kind.revert(current[key], snapshot[key], ctx.now)) }
}

/** Content equality, ignoring order and the top-level timestamp. Covers every synced field. */
export function sameContent(a: PrivateData, b: PrivateData): boolean {
  const canon = (d: PrivateData) => JSON.stringify(FIELD_NAMES.map((key) => (FIELDS[key] as FieldKind<unknown>).canonical(d[key])))
  return canon(a) === canon(b)
}

/** Checks a file someone picked for Import before it can touch your data. */
export function parsePrivateData(input: unknown): PrivateData {
  if (!isObject(input)) fail('not a JSON object')
  const o = input as Record<string, unknown>
  if (o.schemaVersion !== 1) fail('unknown version')
  return {
    schemaVersion: 1,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : new Date(0).toISOString(),
    ...eachField((kind, key) => kind.parse(o[key])),
  }
}

function fail(msg: string): never {
  throw new Error(`This doesn't look like a watchlist backup: ${msg}`)
}

function parseWatches(raw: unknown): Watch[] {
  if (!Array.isArray(raw)) fail('missing watches')
  const dateOrNull = (v: unknown) => v === null || (typeof v === 'string' && isPartialDate(v))
  ;(raw as unknown[]).forEach((w, i) => {
    if (!isObject(w)) fail(`watch ${i + 1} is not an object`)
    const x = w as Record<string, unknown>
    if (typeof x.id !== 'string' || typeof x.titleId !== 'string') fail(`watch ${i + 1} has no id`)
    if (!(x.seasonId === null || typeof x.seasonId === 'string')) fail(`watch ${i + 1} has a bad season`)
    if (!dateOrNull(x.startDate) || !dateOrNull(x.endDate)) fail(`watch ${i + 1} has a bad date`)
    if (typeof x.updatedAt !== 'string') fail(`watch ${i + 1} has no timestamp`)
  })
  return (raw as Watch[]).map((w) => ({
    ...w,
    approximate: Boolean(w.approximate),
    episodesWatched: typeof w.episodesWatched === 'number' ? w.episodesWatched : null,
    note: typeof w.note === 'string' ? w.note : '',
    createdAt: typeof w.createdAt === 'string' ? w.createdAt : w.updatedAt,
  }))
}

/**
 * Builds every synced field with `build`. A field that comes out undefined (no group placement)
 * is left out rather than stored as an undefined key.
 */
function eachField(build: <K extends FieldName>(kind: FieldKind<SyncedFields[K]>, key: K) => SyncedFields[K]): SyncedFields {
  const out: Record<string, unknown> = {}
  // TypeScript widens FIELDS[key] to the union of every kind; each entry is typed by its own key above.
  const one = <K extends FieldName>(key: K) => build(FIELDS[key] as unknown as FieldKind<SyncedFields[K]>, key)
  for (const key of FIELD_NAMES) {
    const value = one(key)
    if (value !== undefined) out[key] = value
  }
  return out as SyncedFields
}

/** Per id, the newer updatedAt wins; on a tie, a delete wins so it can't be undone by an older copy. */
function newestById<T extends Synced>(xs: T[], ys: T[]): T[] {
  const out = new Map<string, T>()
  for (const x of [...xs, ...ys]) {
    const have = out.get(x.id)
    const [t, h] = [x.updatedAt ?? '', have?.updatedAt ?? '']
    if (!have || t > h || (t === h && x.deleted)) out.set(x.id, x)
  }
  return [...out.values()]
}

function revertRecords<T extends Synced>(current: T[], snapshot: T[], now: string): T[] {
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

function sortedEntries(o: object): [string, unknown][] {
  return Object.entries(o).sort(([x], [y]) => x.localeCompare(y))
}

function isObject(v: unknown): v is object {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
