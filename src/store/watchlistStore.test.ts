import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it, vi } from 'vitest'
import { importBackup } from '../lib/privateData.ts'
import { checkOff } from '../lib/watchActions.ts'
import { indexedDbBackend, memoryBackend, type StorageBackend } from './storage.ts'
import { createWatchlistStore } from './watchlistStore.ts'

let n = 0
const newId = () => `id${++n}`
const clock = () => new Date('2026-10-16T12:00:00Z')
const tick = (titleId: string) => (d: Parameters<typeof checkOff>[0], c: Parameters<typeof checkOff>[1]) => checkOff(d, c, titleId, '2026-10-16')

describe('watchlist store', () => {
  it('survives a reload (new store, same IndexedDB)', async () => {
    const factory = new IDBFactory()
    const first = createWatchlistStore(indexedDbBackend(factory), clock, newId)
    await first.init()
    first.apply(tick('iron-man-2008'), 'Checked off Iron Man')
    first.apply(tick('thor-2011'), 'Checked off Thor')
    await first.flush()

    const reloaded = createWatchlistStore(indexedDbBackend(factory), clock, newId)
    await reloaded.init()
    expect(reloaded.getState().data.watches.map((w) => w.titleId)).toEqual(['iron-man-2008', 'thor-2011'])
  })

  it('coalesces bursts of edits into few writes, ending with the latest data', async () => {
    const backend = memoryBackend()
    const save = vi.spyOn(backend, 'save')
    const store = createWatchlistStore(backend, clock, newId)
    await store.init()
    for (let i = 0; i < 10; i++) store.apply(tick(`t${i}`), 'x')
    await store.flush()
    expect(save.mock.calls.length).toBeLessThanOrEqual(2)
    expect((await backend.load())?.watches).toHaveLength(10)
  })

  it('undo reverts the last edit and saves it', async () => {
    const backend = memoryBackend()
    const store = createWatchlistStore(backend, clock, newId)
    await store.init()
    store.apply(tick('a'), 'Checked off A')
    store.apply(tick('b'), 'Checked off B')
    store.undo()
    await store.flush()
    const live = (await backend.load())!.watches.filter((w) => !w.deleted)
    expect(live.map((w) => w.titleId)).toEqual(['a'])
  })

  it('undo reports when there is nothing left, e.g. after another device’s changes merged in', async () => {
    const store = createWatchlistStore(memoryBackend(), clock, newId)
    await store.init()
    store.apply(tick('a'), 'Checked off A')
    store.applySynced({ ...store.getState().data, watches: [...store.getState().data.watches] })
    expect(store.undo()).toBe(false)
    expect(store.getState().data.watches.filter((w) => !w.deleted)).toHaveLength(1)
  })

  it('an Undo tied to one edit refuses once something else changed after it', async () => {
    const store = createWatchlistStore(memoryBackend(), clock, newId)
    await store.init()
    const checkedOff = store.apply(tick('movie'), 'Checked off movie')!
    store.apply(tick('season'), 'Changed episode count') // e.g. a quiet episode tap
    expect(store.undo(checkedOff)).toBe(false)
    expect(store.getState().data.watches.filter((w) => !w.deleted).map((w) => w.titleId)).toEqual(['movie', 'season'])

    const latest = store.apply(tick('third'), 'Checked off third')!
    expect(store.undo(latest)).toBe(true)
    expect(store.getState().data.watches.filter((w) => !w.deleted).map((w) => w.titleId)).toEqual(['movie', 'season'])
  })

  it('reports save failures without losing the change on screen', async () => {
    const failing: StorageBackend = { kind: 'indexeddb', load: async () => null, save: async () => Promise.reject(new Error('quota')) }
    const store = createWatchlistStore(failing, clock, newId)
    await store.init()
    store.apply(tick('a'), 'x')
    await store.flush()
    expect(store.getState().error).toContain('quota')
    expect(store.getState().data.watches).toHaveLength(1)
  })

  it('keeps an edit that throws from changing anything', async () => {
    const store = createWatchlistStore(memoryBackend(), clock, newId)
    await store.init()
    store.apply(() => {
      throw new Error('No watch x')
    }, 'bad')
    expect(store.getState().error).toBe('No watch x')
    expect(store.getState().data.watches).toHaveLength(0)
    expect(store.undo()).toBe(false)
  })

  it('imports by merge or replace, and either can be undone', async () => {
    const store = createWatchlistStore(memoryBackend(), clock, newId)
    await store.init()
    store.apply(tick('local'), 'x')
    const incoming = { ...store.getState().data, watches: [{ ...store.getState().data.watches[0], id: 'other', titleId: 'remote' }] }
    const titles = () => store.getState().data.watches.filter((w) => !w.deleted).map((w) => w.titleId).sort()
    store.apply((d) => importBackup(d, incoming, 'merge'), 'Imported backup')
    expect(titles()).toEqual(['local', 'remote'])
    store.apply((d) => importBackup(d, incoming, 'replace'), 'Replaced data from backup')
    expect(titles()).toEqual(['remote'])
    store.undo()
    expect(titles()).toEqual(['local', 'remote'])
  })
})
