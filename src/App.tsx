import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ActiveFilterChips, FilterDrawer, FilterSidebar } from './components/Filters.tsx'
import { BrowseHeader } from './components/BrowseHeader.tsx'
import { Home } from './components/Home.tsx'
import { AppBar, TabBar } from './components/Navigation.tsx'
import { Settings } from './components/Settings.tsx'
import { TitleDetail } from './components/TitleDetail.tsx'
import { TitleList } from './components/TitleList.tsx'
import { ToastProvider } from './components/Toast.tsx'
import { TitleForm } from './components/TitleForm.tsx'
import { Toolbar } from './components/Toolbar.tsx'
import { SyncChip } from './components/SyncChip.tsx'
import { StoreContext, SyncContext } from './store/StoreContext.tsx'
import { loadServices, useTitleViews, useWatchlistState, type AppServices } from './store/useWatchlist.ts'
import type { WatchlistStore } from './store/watchlistStore.ts'
import { DEFAULT_QUERY, browse, reviveQuery, switchUniverse, type FilterValues, type ListEntry, type ListQuery } from './ui/listQuery.ts'
import { useActions, type OpenDetailOptions } from './ui/useActions.ts'
import { usePersistentState } from './ui/usePersistentState.ts'
import { useRoute } from './ui/route.ts'

export default function App() {
  const [services, setServices] = useState<AppServices | null>(null)
  useEffect(() => {
    void loadServices().then(setServices)
  }, [])

  if (!services) return <p className="p-6 text-muted">Loading…</p>
  return (
    <StoreContext.Provider value={services.store}>
      <SyncContext.Provider value={services.sync}>
        <ToastProvider>
          <Shell store={services.store} />
        </ToastProvider>
      </SyncContext.Provider>
    </StoreContext.Provider>
  )
}


function Shell({ store }: { store: WatchlistStore }) {
  const state = useWatchlistState(store)
  const views = useTitleViews(store)
  const { route, openTitle, closeTitle } = useRoute()
  const [query, setQuery] = usePersistentState<ListQuery>('watchlist.query.v1', DEFAULT_QUERY, reviveQuery)
  const [editLatestFor, setEditLatestFor] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [form, setForm] = useState<{ open: boolean; editingId: string | null }>({ open: false, editingId: null })

  const openDetail = useCallback(
    (id: string, opts?: OpenDetailOptions) => {
      setEditLatestFor(opts?.editLatest ? id : null)
      openTitle(id)
    },
    [openTitle],
  )
  const actions = useActions(openDetail)

  // A new page starts at its top; the list's scroll position would otherwise carry over to Home.
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [route.page])

  const deferred = useDeferredValue(query)
  const list = useMemo(() => browse(views, deferred), [views, deferred])

  const update = (patch: Partial<ListQuery>) => setQuery((q) => ({ ...q, ...patch }))
  const filterValues: FilterValues = { sagas: query.sagas, phase: query.phase, status: query.status }
  const toggleEntry = useCallback(
    (e: ListEntry) => actions.toggle(e.view, e.season),
    [actions],
  )

  const openView = route.titleId ? (views.find((v) => v.title.id === route.titleId) ?? null) : null
  const openSettings = () => setSettingsOpen(true)
  const openAdd = () => setForm({ open: true, editingId: null })
  const editingView = form.editingId ? (views.find((v) => v.title.id === form.editingId) ?? null) : null

  return (
    // The page itself never scrolls, only the content above the tab bar: on a page that scrolls, the iOS
    // home screen app launches with a viewport short by the status bar, cutting off the tab bar.
    <div className="flex h-full flex-col">
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl pb-6 lg:max-w-6xl lg:pb-24">
          <AppBar
            page={route.page}
            onSettings={openSettings}
            syncChip={<SyncChip onSettings={openSettings} />}
            actions={
              <button onClick={openAdd} className="mr-1 hidden min-h-10 items-center gap-1.5 rounded-lg bg-raised px-3 font-bold hover:bg-line lg:inline-flex">
                <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
                  <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                Add title
              </button>
            }
          />
          {state.error && (
            <p role="alert" className="mx-3 mb-3 rounded-lg bg-danger/15 p-3 text-sm text-danger sm:mx-4">
              {state.error}
            </p>
          )}
          {!state.durable && (
            <p className="mx-3 mb-3 rounded-lg bg-raised p-3 text-sm sm:mx-4">This browser is blocking storage, so changes last only until you close the tab.</p>
          )}
          {state.data.watches.length === 0 && (
            <div className="mx-3 mb-6 rounded-xl border border-line bg-surface p-4 sm:mx-4">
              <p className="font-bold">Start checking things off, or bring in your history.</p>
              <p className="mt-1 text-sm text-muted">Already set up on another device? Connect sync or import a backup in Settings.</p>
              <button onClick={openSettings} className="mt-3 min-h-11 rounded-lg bg-raised px-4 text-sm font-bold hover:bg-line">
                Open Settings
              </button>
            </div>
          )}

          {route.page === 'home' ? (
            <main>
              <Home views={views} actions={actions} onOpen={openDetail} />
            </main>
          ) : (
            <main>
              <BrowseHeader
                views={views}
                list={list}
                universe={query.universe}
                onUniverse={(u) => setQuery((q) => switchUniverse(q, u))}
                onOpen={openDetail}
              />
              <div className="mt-4 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
                <FilterSidebar value={filterValues} onChange={update} sagas={list.sagas} phases={list.phases} />
                <div className="min-w-0">
                  <Toolbar query={query} onChange={update} onOpenFilters={() => setFiltersOpen(true)}>
                    <ActiveFilterChips value={filterValues} onChange={update} />
                  </Toolbar>
                  <TitleList
                    groups={list.groups}
                    showYear={list.showYear}
                    onToggle={toggleEntry}
                    onOpen={openDetail}
                    filtered={list.filtered}
                    onClearFilters={() => update({ type: 'all', sagas: [], phase: null, status: 'all', search: '' })}
                  />
                </div>
              </div>
              <FilterDrawer
                open={filtersOpen}
                onOpenChange={setFiltersOpen}
                value={filterValues}
                onApply={update}
                countFor={list.countFor}
                noun={list.noun}
                sagas={list.sagas}
                phases={list.phases}
              />
            </main>
          )}
        </div>
      </div>

      {/* Backs the status bar so the list doesn't scroll visibly behind it above the stuck toolbar. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-bg" />
      <TabBar page={route.page} onAdd={openAdd} />
      <TitleDetail
        view={openView}
        actions={actions}
        editLatest={editLatestFor === route.titleId}
        onClose={closeTitle}
        onEditTitle={(v) => setForm({ open: true, editingId: v.title.id })}
      />
      <TitleForm
        open={form.open}
        onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
        views={views}
        editing={editingView}
        onSave={(input, seasons) => (editingView ? actions.updateTitle(editingView.title.id, input) : actions.addTitle(input, seasons))}
        onOpenExisting={(id) => {
          setForm({ open: false, editingId: null })
          openDetail(id)
        }}
      />
      <Settings open={settingsOpen} onOpenChange={setSettingsOpen} actions={actions} />
    </div>
  )
}
