import { useCallback, useEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, Folder, HardDrive, House, Settings as SettingsIcon } from 'lucide-react'
import { makeArchive } from './archive'
import { saveDownload } from './imports'
import { initialData, type AppData } from './model'
import { Home } from './pages/Home'
import { AddMaterials, CardForm, Examples, Libraries, LibraryDetail, LibraryForm, type Confirm } from './pages/Libraries'
import { Import } from './pages/Import'
import { Settings } from './pages/Settings'
import { Stats } from './pages/Stats'
import { Results, Study, StudySetup } from './pages/Study'
import { ConflictError, Repository } from './storage'
import { hapticFeedback, isTelegramLaunch, storageAdapter, supported, syncViewport, telegram } from './telegram'
import { Brand, Empty, ErrorMessage, Heading, LibraryRow, Loading, Modal } from './ui'
import type { Run } from './training'

const tabs = [
  ['home', 'Главная', House], ['libraries', 'Библиотеки', Folder], ['stats', 'Статистика', ChartNoAxesColumn],
  ['settings', 'Настройки', SettingsIcon],
] as const
type Tab = typeof tabs[number][0]
type Route =
  | { view: Tab }
  | { view: 'examples' | 'create'; origin: Tab }
  | { view: 'choose' }
  | { view: 'library'; id: string; origin?: Tab }
  | { view: 'edit' | 'add'; id: string }
  | { view: 'card'; id: string; cardId?: string }
  | { view: 'import'; id: string; source: 'text' | 'file' }
  | { view: 'setup'; id?: string }
  | { view: 'study' | 'results'; id: string; run: Run }
type Confirmation = { title: string; detail: string; action: () => Promise<boolean> | boolean; label: string }

export function App() {
  const [route, setRoute] = useState<Route>({ view: 'home' })
  const [data, setData] = useState<AppData>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<Confirmation>()
  const [conflict, setConflict] = useState(false)
  const rejected = useRef<AppData | undefined>(undefined)
  const active = useRef(false)
  const repository = useRef<Repository | undefined>(undefined)
  const main = useRef<HTMLElement>(null)

  const load = useCallback(async () => {
    if (active.current) return false
    active.current = true
    setBusy(true); setError('')
    try {
      repository.current ??= new Repository(storageAdapter())
      setData(await repository.current.load())
      setConflict(false); rejected.current = undefined
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось прочитать данные.')
      return false
    } finally { active.current = false; setBusy(false) }
  }, [])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      const explicit = data?.settings.theme
      const theme = explicit === 'light' || explicit === 'dark' ? explicit
        : telegram?.colorScheme ?? (media.matches ? 'dark' : 'light')
      const bg = theme === 'dark' ? '#0b0f14' : '#f3f6fb'
      document.documentElement.dataset.theme = theme
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
      if (supported('6.1')) telegram?.setBackgroundColor?.(bg)
      if (supported('6.9')) telegram?.setHeaderColor?.(bg)
      else if (supported('6.1') && telegram?.themeParams?.bg_color) telegram.setHeaderColor?.(telegram.themeParams.bg_color)
    }
    update()
    media.addEventListener('change', update)
    telegram?.onEvent?.('themeChanged', update)
    return () => { media.removeEventListener('change', update); telegram?.offEvent?.('themeChanged', update) }
  }, [data?.settings.theme])
  useEffect(() => {
    const events = ['viewportChanged', 'safeAreaChanged', 'contentSafeAreaChanged']
    events.forEach(event => telegram?.onEvent?.(event, syncViewport))
    window.visualViewport?.addEventListener('resize', syncViewport)
    window.addEventListener('resize', syncViewport)
    document.addEventListener('focusin', syncViewport)
    document.addEventListener('focusout', syncViewport)
    return () => {
      events.forEach(event => telegram?.offEvent?.(event, syncViewport))
      window.visualViewport?.removeEventListener('resize', syncViewport)
      window.removeEventListener('resize', syncViewport)
      document.removeEventListener('focusin', syncViewport)
      document.removeEventListener('focusout', syncViewport)
    }
  }, [])
  useEffect(() => {
    if (route.view !== 'study') return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    if (supported('6.2')) telegram?.enableClosingConfirmation?.()
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (supported('6.2')) telegram?.disableClosingConfirmation?.()
    }
  }, [route.view])

  function navigate(next: Route) {
    if (active.current) return
    if (!conflict) setError('')
    setRoute(next)
    window.scrollTo(0, 0)
  }
  const ask: Confirm = (title, detail, action, label = 'Подтвердить') => {
    setError('')
    setConfirm({ title, detail, action, label })
  }
  const toTab = (view: Tab) => navigate({ view })
  const openLibrary = (id: string, origin?: Tab) => navigate({ view: 'library', id, origin })
  const create = (origin: Tab) => navigate({ view: 'create', origin })
  function goBack() {
    if (active.current) return
    if (confirm) { setConfirm(undefined); return }
    switch (route.view) {
      case 'examples': case 'create': toTab(route.origin); break
      case 'library': toTab(route.origin ?? 'libraries'); break
      case 'edit': case 'add': openLibrary(route.id); break
      case 'import': navigate({ view: 'add', id: route.id }); break
      case 'card': if (route.cardId) openLibrary(route.id); else navigate({ view: 'add', id: route.id }); break
      case 'setup': if (route.id) openLibrary(route.id); else toTab('home'); break
      case 'study':
        ask('Выйти из тренировки?', 'Попытки, после которых вы перешли дальше, уже сохранены.',
          () => { openLibrary(route.id); return true }, 'Выйти')
        break
      default: toTab('home')
    }
  }
  const isTab = tabs.some(([view]) => view === route.view)
  const needsBack = !isTab || Boolean(confirm)
  useEffect(() => {
    if (!supported('6.1')) return
    const button = telegram?.BackButton
    if (!button) return
    if (needsBack) button.show?.()
    else button.hide?.()
    button.onClick?.(goBack)
    return () => button.offClick?.(goBack)
  })
  useEffect(() => {
    if (route.view !== 'study') main.current?.focus({ preventScroll: true })
  }, [route.view])
  useEffect(() => {
    if (error && !confirm) main.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' })
  }, [error, confirm])

  async function save(update: (state: AppData) => AppData, erase = false) {
    const repo = repository.current
    if (!repo || !data || active.current || conflict) return false
    active.current = true
    setBusy(true); setError('')
    let next: AppData | undefined
    try {
      next = update(data)
      if (erase) await repo.erase()
      else await repo.save(next)
      setData(next)
      return true
    } catch (error) {
      if (error instanceof ConflictError) {
        setConflict(true)
        setConfirm(undefined)
        rejected.current = next
      }
      setError(error instanceof Error ? error.message : 'Сохранение не подтверждено. Повторите действие.')
      if (erase) {
        try { setData(await repo.load()) } catch { /* Continue showing the storage error. */ }
      }
      return false
    } finally { active.current = false; setBusy(false) }
  }

  const library = data && 'id' in route ? data.libraries.find(library => library.id === route.id) : undefined
  let page
  if (data) switch (route.view) {
    case 'home':
      page = <Home data={data} create={() => create('home')} add={() => {
        if (data.libraries.length === 1) navigate({ view: 'add', id: data.libraries[0].id })
        else navigate({ view: 'choose' })
      }} train={() => navigate({ view: 'setup' })} browse={() => toTab('libraries')} stats={() => toTab('stats')}
      settings={() => toTab('settings')} demos={() => navigate({ view: 'examples', origin: 'home' })} openLibrary={id => openLibrary(id, 'home')} />
      break
    case 'libraries':
      page = <Libraries data={data} create={() => create('libraries')} demos={() => navigate({ view: 'examples', origin: 'libraries' })} open={openLibrary} />
      break
    case 'stats': page = <Stats data={data} open={id => openLibrary(id, 'stats')} />; break
    case 'settings': page = <Settings data={data} save={save} busy={busy} confirm={ask} erase={() => save(initialData, true)} />; break
    case 'examples': page = <Examples data={data} save={save} busy={busy} back={goBack} open={openLibrary} />; break
    case 'create': page = <LibraryForm back={goBack} done={openLibrary} save={save} busy={busy} />; break
    case 'choose': page = <><Heading title="Выбрать библиотеку" back={goBack} /><div className="list">
      {data.libraries.map(library => <LibraryRow key={library.id} library={library} open={() => navigate({ view: 'add', id: library.id })} />)}
    </div></>; break
    case 'library': if (library) page = <LibraryDetail key={library.id} library={library} back={goBack} save={save} busy={busy} confirm={ask} removed={() => toTab('libraries')}
      edit={() => navigate({ view: 'edit', id: library.id })} add={() => navigate({ view: 'add', id: library.id })}
      train={() => navigate({ view: 'setup', id: library.id })} editCard={cardId => navigate({ view: 'card', id: library.id, cardId })} />; break
    case 'edit': if (library) page = <LibraryForm library={library} back={goBack} done={openLibrary} save={save} busy={busy} />; break
    case 'card': if (library) page = <CardForm library={library} card={library.cards.find(card => card.id === route.cardId)}
      back={goBack} save={save} busy={busy} />; break
    case 'add': if (library) page = <AddMaterials library={library} back={goBack}
      manual={() => navigate({ view: 'card', id: library.id })}
      importText={() => navigate({ view: 'import', id: library.id, source: 'text' })}
      importFile={() => navigate({ view: 'import', id: library.id, source: 'file' })} />; break
    case 'import': if (library) page = <Import library={library} source={route.source} back={goBack} done={() => openLibrary(library.id)} save={save} busy={busy} />; break
    case 'setup': page = <StudySetup data={data} libraryId={route.id} back={goBack} browse={() => toTab('libraries')}
      start={(id, run) => navigate({ view: 'study', id, run })} />; break
    case 'study': if (library) page = <Study library={library} run={route.run} save={save} busy={busy}
      haptic={data.settings.haptic} leave={goBack} next={run => setRoute({ ...route, run })}
      finish={run => navigate({ view: 'results', id: library.id, run })} />; break
    case 'results': if (library) page = <Results library={library} run={route.run} home={() => toTab('home')}
      retry={run => navigate({ view: 'study', id: library.id, run })} />; break
  }
  const recovery = conflict && <div className="page-actions">
    {!!rejected.current && <button className="button secondary compact" onClick={() => saveDownload('finrecall-unsaved.json', makeArchive(rejected.current!))}>Скачать несохранённую копию</button>}
    <button className="button secondary compact" disabled={busy} onClick={async () => {
      if (await load()) toTab('home')
    }}>Загрузить актуальные данные</button>
  </div>
  return <div className={'app-shell' + (route.view === 'study' ? ' active-study' : '') + (!isTab ? ' nested' : '')}>
    <main ref={main} tabIndex={-1}>
      {!isTelegramLaunch && <div className="local-mode"><HardDrive size={13} aria-hidden="true" /> Локальный режим</div>}
      {!confirm && <ErrorMessage message={error} />}
      {!confirm && recovery}
      {!data ? <><Brand />{busy && <Loading>Загружаем данные…</Loading>}
        {!busy && <button className="button secondary wide" onClick={() => void load()}>Повторить загрузку</button>}</>
        : <div className="page-enter" key={route.view}>{page ?? <Empty title="Библиотека недоступна" actions={<button className="button secondary" onClick={() => toTab('libraries')}>К библиотекам</button>} />}</div>}
      {data && busy && !confirm && <div className="save-status" role="status">Сохраняем изменения…</div>}
    </main>
    {!!data && route.view !== 'study' && <nav className="bottom-nav" aria-label="Основное меню">
      {tabs.map(([view, label, Icon]) => {
        const selected = view === route.view || (view === 'libraries' && !isTab)
        return <button key={view} type="button" aria-current={selected ? 'page' : undefined} onClick={() => {
          if (!active.current && route.view !== view) hapticFeedback(data.settings.haptic, 'selection')
          toTab(view)
        }}>
          <span><Icon size={23} strokeWidth={2} aria-hidden="true" /></span><small>{label}</small>
        </button>
      })}
    </nav>}
    {confirm && <Modal title={confirm.title} close={() => { if (!active.current) setConfirm(undefined) }}>
      <p className="muted">{confirm.detail}</p><ErrorMessage message={error} />
      {busy && <Loading>Сохраняем изменения…</Loading>}
      <div className="page-actions">
        <button className="button primary" disabled={busy} onClick={async () => { if (await confirm.action()) setConfirm(undefined) }}>{confirm.label}</button>
        <button className="button secondary" disabled={busy} onClick={() => setConfirm(undefined)}>Отмена</button>
      </div>
    </Modal>}
  </div>
}
