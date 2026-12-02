import { useState } from 'react'
import { ArrowRight, BookOpen, Download, FileUp, Folder, Layers, Pencil, Play, Plus, Search, Share, Sparkles, Trash2 } from 'lucide-react'
import { libraryFilename, makeLibraryFile } from '../archive'
import { copyDemo, demoLibraries } from '../demo'
import { saveDownload } from '../imports'
import { icons, learned, limits, makeCard, makeLibrary, percent, replaceLibrary, type AppData, type Card, type CardFields, type Library, type LibraryIcon } from '../model'
import { due, hard, normalize } from '../training'
import { Bar, Empty, ErrorMessage, Glyph, Heading, iconNames, IconButton, LibraryRow, type Save } from '../ui'

export type Confirm = (title: string, detail: string, action: () => Promise<boolean> | boolean, label?: string) => void
type Actions = { save: Save; busy: boolean }
export function Libraries({ data, create, demos, importLibrary, open }: { data: AppData; create: () => void; demos: () => void; importLibrary: () => void; open: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const entries = [...data.libraries].sort((a, b) => b.updatedAt - a.updatedAt)
    .filter(library => !query.trim() || normalize(library.name + ' ' + library.description).includes(normalize(query)))
  return <>
    <Heading title="Мои летлибы" description="Твои подборки слов, терминов и определений." />
    <div className="page-actions">
      <button className="button primary" data-tour="create" onClick={create}><Plus size={19} />Создать летлиб</button>
      <button className="button secondary" data-tour="catalog" onClick={demos}><Sparkles size={18} />Каталог летлибов</button>
      <button className="button secondary import-library-action" data-tour="import-library" onClick={importLibrary}>
        <FileUp size={18} aria-hidden="true" /><span>Импортировать летлиб</span>
      </button>
    </div>
    {!!data.libraries.length && <label className="input-shell"><Search size={19} /><input type="search" aria-label="Поиск летлибов"
      placeholder="Поиск летлибов" value={query} onChange={event => setQuery(event.target.value)} /></label>}
    {entries.length ? <div className="list section-space">{entries.map(library => <LibraryRow key={library.id} library={library} open={() => open(library.id)} />)}</div>
      : <Empty title={query ? 'Ничего не найдено' : 'Летлибов пока нет'} icon={<Folder />}>
        {query ? 'Попробуй изменить запрос.' : 'Создай подборку или начни с готовых материалов.'}
      </Empty>}
  </>
}
function CatalogAction({ data, demo, save, busy, open }: Actions & {
  data: AppData; demo: typeof demoLibraries[number]; open: (id: string) => void
}) {
  const current = data.libraries.find(library => library.demo === demo.id)
  return <button className="button secondary compact wide" disabled={busy} onClick={async () => {
    if (current) { open(current.id); return }
    const library = copyDemo(demo)
    if (await save(state => ({ ...state, libraries: [...state.libraries, library] }))) open(library.id)
  }}>{current ? <ArrowRight size={17} /> : <Plus size={17} />}{current ? 'Открыть летлиб' : 'Добавить летлиб'}</button>
}

export function Examples({ data, save, busy, back, open, preview }: Actions & {
  data: AppData; back: () => void; open: (id: string) => void; preview: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const needle = normalize(query)
  const matches = demoLibraries.filter(demo => !needle || [demo.name, demo.description, ...demo.cards.map(([question]) => question)]
    .some(field => normalize(field).includes(needle)))
  return <>
    <Heading title="Каталог летлибов" description="Готовые подборки для самостоятельной учёбы." back={back} />
    <label className="input-shell catalog-search"><Search size={19} /><input type="search" aria-label="Поиск по каталогу"
      placeholder="Тема или термин" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {!matches.length && <Empty title="По этому запросу ничего нет">Попробуй другую тему или термин.</Empty>}
    <div className="list">{matches.map(demo => <article className="panel demo-card" key={demo.id}>
        <div className="demo-header"><span className="library-icon"><Glyph icon={demo.icon} /></span>
          <div><h2>{demo.name}</h2><p>Карточек: {demo.cards.length}</p></div></div>
        <p>{demo.description}</p>
        <div className="page-actions">
          <button className="button secondary compact" onClick={() => preview(demo.id)}><BookOpen size={17} />Предпросмотр</button>
          <CatalogAction data={data} demo={demo} save={save} busy={busy} open={open} />
        </div>
      </article>)}</div>
  </>
}

export function CatalogPreview({ id, data, save, busy, back, open }: Actions & {
  id: string; data: AppData; back: () => void; open: (id: string) => void
}) {
  const demo = demoLibraries.find(entry => entry.id === id)
  if (!demo) return <Heading title="Летлиб недоступен" back={back} />
  return <div className="stack">
    <Heading title={demo.name} description={demo.description} back={back} />
    <div className="panel form-panel form">
      <div className="demo-header"><span className="library-icon"><Glyph icon={demo.icon} /></span>
        <div><h2>Примеры карточек</h2><p className="muted">Всего карточек: {demo.cards.length}</p></div></div>
      <ul className="plain preview-list">{demo.cards.slice(0, 5).map(([question, answer, alternative]) =>
        <li key={question}><div><strong>{question}</strong><small>{answer}</small>
          {alternative && <small>Также подходит: {alternative}</small>}</div></li>)}</ul>
      <CatalogAction data={data} demo={demo} save={save} busy={busy} open={open} />
    </div>
  </div>
}
export function LibraryForm({ library, back, done, save, busy }: Actions & { library?: Library; back: () => void; done: (id: string) => void }) {
  const [name, setName] = useState(library?.name ?? '')
  const [description, setDescription] = useState(library?.description ?? '')
  const [icon, setIcon] = useState<LibraryIcon>(library?.icon ?? 'folder')
  return <>
    <Heading title={library ? 'Редактировать летлиб' : 'Новый летлиб'} back={back} />
    <form className="form panel form-panel" onSubmit={async event => {
      event.preventDefault()
      if (!name.trim()) return
      const fields = { name: name.trim(), description: description.trim(), icon }
      const updated = library ? { ...library, ...fields } : makeLibrary(fields)
      if (await save(data => library ? replaceLibrary(data, updated) : { ...data, libraries: [...data.libraries, updated] })) done(updated.id)
    }}>
      <label className="field">Название<input value={name} onChange={event => setName(event.target.value)} required maxLength={limits.name} placeholder="Например, Микроэкономика" /></label>
      <label className="field">Описание <small>необязательно</small><textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} maxLength={limits.description} placeholder="О чём эта подборка?" /></label>
      <fieldset><legend>Иконка</legend><div className="icon-picker">{icons.map(item =>
        <IconButton key={item} label={iconNames[item]} aria-pressed={icon === item} onClick={() => setIcon(item)}><Glyph icon={item} /></IconButton>)}</div></fieldset>
      <button className="button primary wide" disabled={busy || !name.trim()}>{library ? 'Сохранить летлиб' : 'Создать летлиб'}</button>
    </form>
  </>
}
export function LibraryDetail({ library, back, edit, add, train, share, editCard, save, busy, confirm, removed }: Actions & {
  library: Library; back: () => void; edit: () => void; add: () => void; train: () => void; share: () => void
  editCard: (id: string) => void; confirm: Confirm; removed: () => void
}) {
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(50)
  const term = normalize(query)
  const list = library.cards.filter(card => !term || [card.question, card.answer, card.note, ...card.alternatives].some(value => normalize(value).includes(term)))
  const total = library.cards.length
  const completed = library.cards.filter(learned).length
  const ready = library.cards.filter(card => due(card, Date.now())).length
  return <>
    <Heading title={library.name} description={library.description} back={back}
      action={<IconButton className="surface" label="Редактировать летлиб" onClick={edit}><Pencil size={20} /></IconButton>} />
    <div className="panel detail-progress"><span className="library-icon"><Glyph icon={library.icon} /></span>
      <div><div className="heading-line"><strong>{completed} из {total} изучено</strong><small>{ready} к повторению</small></div>
        <Bar value={percent(completed, total)} label="Прогресс летлиба" /></div></div>
    <div className="page-actions">
      <button className="button primary" onClick={train} disabled={!total}><Play size={17} fill="currentColor" />Тренироваться</button>
      <button className="button secondary" data-tour="add-cards" onClick={add}><Plus size={19} />Добавить</button>
    </div>
    <section className="stack card-section" aria-labelledby="cards-title">
      <div className="heading-line"><h2 id="cards-title">Карточки</h2><span className="muted">{total}</span></div>
      {!!total && <label className="input-shell"><Search size={19} /><input type="search" aria-label="Поиск карточек" placeholder="Поиск по словам и ответам"
        value={query} onChange={event => { setQuery(event.target.value); setShown(50) }} /></label>}
      {!list.length && <Empty icon={<BookOpen />} title={query ? 'Ничего не найдено' : 'Карточек пока нет'}>
        {query ? 'Попробуй изменить запрос.' : 'Добавь карточку вручную или импортируй список.'}
      </Empty>}
      {!!list.length && <ul className="list plain">{list.slice(0, shown).map(card =>
        <li className="panel card-row" key={card.id}>
          <div><strong>{card.question}</strong><p>{card.answer}</p>
            <small className={hard(card) ? 'warning' : 'muted'}>{hard(card) ? 'Сложная' : learned(card) ? 'Изучена' : card.progress ? 'На повторение' : 'Новая'}
              {card.progress && ' · Уровень ' + card.progress.level + ' из 5'}</small></div>
          <IconButton label={'Редактировать «' + card.question + '»'} onClick={() => editCard(card.id)}><Pencil size={17} /></IconButton>
          <IconButton label={'Удалить «' + card.question + '»'} className="danger-text" disabled={busy} onClick={() => confirm('Удалить карточку?',
            'Карточка и её индивидуальный прогресс будут удалены.', () => save(data => replaceLibrary(data, { ...library, cards: library.cards.filter(item => item.id !== card.id) })), 'Удалить')}><Trash2 size={17} /></IconButton>
        </li>)}</ul>}
      {shown < list.length && <button className="button secondary" onClick={() => setShown(shown + 50)}>Показать ещё</button>}
    </section>
    <div className="page-actions footer-actions">
      <button className="button secondary" data-tour="share" onClick={share}><Share size={18} />Поделиться летлибом</button>
      <button className="button secondary" onClick={() => saveDownload(libraryFilename, makeLibraryFile(library))}><Download size={18} />Экспортировать</button>
      <button className="button danger" disabled={busy} onClick={() => confirm('Удалить летлиб?',
        '«' + library.name + '» и все её карточки будут удалены. Общая статистика попыток сохранится.', async () => {
          const success = await save(data => ({ ...data, libraries: data.libraries.filter(item => item.id !== library.id) }))
          if (success) removed()
          return success
        }, 'Удалить')}><Trash2 size={17} />Удалить</button>
    </div>
  </>
}

export function CardForm({ library, card, back, save, busy }: Actions & { library: Library; card?: Card; back: () => void }) {
  const [question, setQuestion] = useState(card?.question ?? '')
  const [answer, setAnswer] = useState(card?.answer ?? '')
  const [alternatives, setAlternatives] = useState(card?.alternatives.join('\n') ?? '')
  const [note, setNote] = useState(card?.note ?? '')
  const [error, setError] = useState('')
  return <>
    <Heading title={card ? 'Редактировать карточку' : 'Новая карточка'} description={library.name} back={back} />
    <form className="form panel form-panel" onSubmit={async event => {
      event.preventDefault()
      const fields: CardFields = { question: question.trim(), answer: answer.trim(), note: note.trim(),
        alternatives: [...new Set(alternatives.split('\n').map(item => item.trim()).filter(Boolean))] }
      if (!fields.question || !fields.answer || fields.alternatives.length > limits.alternatives || fields.alternatives.some(item => item.length > limits.answer)) {
        setError('Заполни вопрос и ответ. Допускается до 12 дополнительных вариантов, каждый до 1000 символов.')
        return
      }
      setError('')
      const cards = card ? library.cards.map(item => item.id === card.id ? { ...item, ...fields } : item) : [...library.cards, makeCard(fields)]
      if (await save(data => replaceLibrary(data, { ...library, cards }))) back()
    }}>
      <label className="field">Вопрос, термин или слово<input value={question} onChange={event => setQuestion(event.target.value)} placeholder="Например, Ликвидность" required maxLength={limits.question} /></label>
      <label className="field">Правильный ответ<textarea rows={2} value={answer} onChange={event => setAnswer(event.target.value)} required maxLength={limits.answer} /></label>
      <label className="field">Альтернативные ответы <small>по одному на строку</small><textarea rows={2} value={alternatives} onChange={event => setAlternatives(event.target.value)} maxLength={limits.alternatives * (limits.answer + 1)} /></label>
      <label className="field">Заметка <small>необязательно</small><textarea rows={2} value={note} onChange={event => setNote(event.target.value)} maxLength={limits.note} /></label>
      <ErrorMessage message={error} />
      <button className="button primary wide" disabled={busy || !question.trim() || !answer.trim()}>Сохранить карточку</button>
    </form>
  </>
}

export function AddMaterials({ library, back, manual, importText, importFile }: {
  library: Library; back: () => void; manual: () => void; importText: () => void; importFile: () => void
}) {
  const items = [[Pencil, 'Добавить вручную', 'Одна карточка с ответом и заметкой', manual],
    [Layers, 'Вставить текст', 'Новый термин и ответ на каждой строке', importText],
    [Download, 'Импортировать файл', 'TXT, CSV или XLSX · до 4 МБ', importFile]] as const
  return <><Heading title="Пополнить летлиб" description={library.name} back={back} />
    <div className="list">{items.map(([Icon, name, description, action]) => <button key={name} className="panel library-row" onClick={action}>
      <span className="library-icon"><Icon size={22} /></span><span className="library-row-body"><strong>{name}</strong><small>{description}</small></span><ArrowRight size={17} />
    </button>)}</div></>
}
