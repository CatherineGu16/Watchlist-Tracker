import { describe, expect, it } from 'vitest'
import { emptyData, mergeData, parsePrivateData, revertTo, sameContent } from './privateData.ts'
import type { PrivateData, Season, Title, Watch } from './types.ts'

const w = (id: string, updatedAt: string, over: Partial<Watch> = {}): Watch => ({
  id,
  titleId: 't',
  seasonId: null,
  startDate: '2020',
  endDate: '2020',
  approximate: false,
  episodesWatched: null,
  note: '',
  createdAt: updatedAt,
  updatedAt,
  ...over,
})
const data = (watches: Watch[], over: Partial<PrivateData> = {}): PrivateData => ({ ...emptyData('2026-01-01T00:00:00Z'), watches, ...over })

describe('mergeData', () => {
  it('keeps watches from both sides and the newer edit of shared ones', () => {
    const a = data([w('1', '2026-01-01', { endDate: '2020' }), w('2', '2026-01-01')])
    const b = data([w('1', '2026-02-01', { endDate: '2021' }), w('3', '2026-01-01')])
    const m = mergeData(a, b)
    expect(m.watches.map((x) => x.id).sort()).toEqual(['1', '2', '3'])
    expect(m.watches.find((x) => x.id === '1')?.endDate).toBe('2021')
  })
  it('lets a newer delete win, and a newer edit beat an older delete', () => {
    expect(mergeData(data([w('1', '2026-01-01')]), data([w('1', '2026-02-01', { deleted: true })])).watches[0].deleted).toBe(true)
    expect(mergeData(data([w('1', '2026-01-01', { deleted: true })]), data([w('1', '2026-02-01')])).watches[0].deleted).toBeUndefined()
  })
  it('is order-independent', () => {
    const a = data([w('1', '2026-01-01'), w('2', '2026-03-01', { endDate: '2023' })])
    const b = data([w('1', '2026-02-01', { endDate: '2022' }), w('2', '2026-01-01')])
    const sort = (d: PrivateData) => [...d.watches].sort((x, y) => x.id.localeCompare(y.id))
    expect(sort(mergeData(a, b))).toEqual(sort(mergeData(b, a)))
  })
  it('merges overrides per title', () => {
    const a = data([], { titleOverrides: { x: { universe: 'other' } } })
    const b = data([], { titleOverrides: { x: { saga: 'X-Men' } } })
    expect(mergeData(a, b).titleOverrides.x).toEqual({ universe: 'other', saga: 'X-Men' })
  })
})

describe('parsePrivateData', () => {
  it('accepts an exported file and fills optional fields', () => {
    const raw = JSON.parse(JSON.stringify(data([w('1', '2026-01-01')])))
    delete raw.watches[0].note
    delete raw.customTitles
    const parsed = parsePrivateData(raw)
    expect(parsed.watches[0].note).toBe('')
    expect(parsed.customTitles).toEqual([])
  })
  it('rejects files that are not backups', () => {
    expect(() => parsePrivateData([])).toThrow(/backup/)
    expect(() => parsePrivateData({ schemaVersion: 2, watches: [] })).toThrow(/version/)
    expect(() => parsePrivateData({ schemaVersion: 1 })).toThrow(/watches/)
    expect(() => parsePrivateData({ schemaVersion: 1, watches: [{ ...w('1', 'x'), endDate: 'last week' }] })).toThrow(/bad date/)
    expect(() => parsePrivateData({ schemaVersion: 1, watches: [{ titleId: 't' }] })).toThrow(/no id/)
  })
})

const title = (id: string, updatedAt: string): Title => ({
  id, title: id, type: 'movie', releaseDate: '2020', universe: 'other', saga: 'Other', phase: null, chronoIndex: null,
  studio: '', tmdbId: null, posterPath: null, custom: true, updatedAt,
})
const season = (id: string, updatedAt: string): Season => ({
  id, titleId: 'custom-x', number: 1, label: 'Season 1', episodeCount: 8, premiereDate: '2020', phase: null, custom: true, updatedAt,
})
/** Something in every synced field, so a field one function forgets shows up as a difference. */
const full = (): PrivateData => ({
  ...emptyData('2026-01-01T00:00:00Z'),
  watches: [w('1', '2026-01-01'), w('2', '2026-01-02', { deleted: true })],
  customTitles: [title('custom-x', '2026-01-01')],
  customSeasons: [season('custom-x-s1', '2026-01-01')],
  titleOverrides: { x: { universe: 'other' } },
  groupPlacement: { values: { netflix: 'other' }, updatedAt: '2026-01-03' },
})

describe('every synced field', () => {
  it('survives a round trip through a backup file', () => {
    const d = full()
    expect(sameContent(parsePrivateData(JSON.parse(JSON.stringify(d))), d)).toBe(true)
  })
  it('merges the same whichever side comes first', () => {
    const a = full()
    const b: PrivateData = {
      ...emptyData('2026-02-01T00:00:00Z'),
      watches: [w('1', '2026-02-01', { endDate: '2021' }), w('3', '2026-02-01')],
      customTitles: [title('custom-x', '2026-02-01'), title('custom-y', '2026-02-01')],
      titleOverrides: { y: { saga: 'X-Men' } },
      groupPlacement: { values: { 'fox-xmen': 'mcu' }, updatedAt: '2026-02-01' },
    }
    expect(sameContent(mergeData(a, b), mergeData(b, a))).toBe(true)
  })
  it('is restored by undo, including records the edit dropped', () => {
    const before = full()
    const after: PrivateData = { ...emptyData('2026-02-01T00:00:00Z'), watches: [w('9', '2026-02-01')] }
    const undone = revertTo(after, before, { now: '2026-03-01T00:00:00Z', newId: () => 'n' })
    const live = (d: PrivateData) => ({ ...d, watches: d.watches.filter((x) => !x.deleted).map((x) => x.id).sort() })
    expect(live(undone).watches).toEqual(['1'])
    expect(undone.customTitles.map((t) => t.id)).toEqual(['custom-x'])
    expect(undone.customSeasons.map((x) => x.id)).toEqual(['custom-x-s1'])
    expect(undone.titleOverrides).toEqual(before.titleOverrides)
    expect(undone.groupPlacement).toEqual({ values: before.groupPlacement!.values, updatedAt: '2026-03-01T00:00:00Z' })
  })
})

describe('sameContent', () => {
  it('ignores order and the top-level timestamp', () => {
    const d = full()
    const shuffled = { ...d, updatedAt: '2030-01-01', watches: [...d.watches].reverse() }
    expect(sameContent(d, shuffled)).toBe(true)
  })
  it('notices a change in any field', () => {
    const d = full()
    expect(sameContent(d, { ...d, titleOverrides: { x: { universe: 'mcu' } } })).toBe(false)
    expect(sameContent(d, { ...d, customSeasons: [] })).toBe(false)
    // Which device's placement wins the next merge depends on its timestamp, so that counts too.
    expect(sameContent(d, { ...d, groupPlacement: { ...d.groupPlacement!, updatedAt: '2026-05-01' } })).toBe(false)
  })
})
