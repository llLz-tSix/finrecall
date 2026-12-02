import { useMemo, useState } from 'react'
import { Download, FileUp, Share } from 'lucide-react'
import { libraryFilename, makeLibraryFile, readLibraryFile } from '../archive'
import { canShareFile, decodeText, downloadFile } from '../imports'
import { limits, makeCard, makeLibrary, type Library } from '../model'
import { ErrorMessage, Glyph, Heading, Loading, type Save } from '../ui'

export function ShareLibrary({ library, back }: { library: Library; back: () => void }) {
  const file = useMemo(() => new File([makeLibraryFile(library)], libraryFilename, { type: 'application/json' }), [library])
  const nativeShare = canShareFile(file)
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  async function share() {
    setError('')
    setSharing(true)
    try { await navigator.share({ files: [file] }) }
    catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setError('Не удалось открыть отправку файла. Скачай его и прикрепи к сообщению в чате.')
      }
    } finally { setSharing(false) }
  }
  return <div className="stack">
    <Heading title="Поделиться летлибом" description={library.name} back={back} />
    <section className="panel form-panel form">
      <p className="muted">{nativeShare
        ? 'Выбери Telegram в меню отправки или скачай файл, чтобы прикрепить его к сообщению.'
        : 'Скачай файл и прикрепи его к сообщению в чате. Получатель сможет добавить летлиб в Letlib | FU.'}</p>
      {nativeShare && <button className="button primary wide" disabled={sharing} onClick={share}><Share size={18} />Отправить файл</button>}
      <button className={'button wide ' + (nativeShare ? 'secondary' : 'primary')} disabled={sharing} onClick={() => downloadFile(file)}>
        <Download size={18} />Скачать файл
      </button>
      <ErrorMessage message={error} />
    </section>
  </div>
}

const nameKey = (name: string) => name.trim().normalize('NFC').toLocaleLowerCase('ru')
function suggestedName(name: string, libraries: Library[]) {
  const names = new Set(libraries.map(item => nameKey(item.name)))
  if (!names.has(nameKey(name))) return name
  for (let index = 1; ; index++) {
    const tail = index === 1 ? ' (копия)' : ' (копия ' + index + ')'
    const candidate = name.slice(0, limits.name - tail.length).trimEnd() + tail
    if (!names.has(nameKey(candidate))) return candidate
  }
}

export function ImportLibrary({ libraries, back, save, busy, done }: {
  libraries: Library[]; back: () => void; save: Save; busy: boolean; done: (id: string) => void
}) {
  const [preview, setPreview] = useState<ReturnType<typeof readLibraryFile>>()
  const [name, setName] = useState('')
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const collision = preview && libraries.some(library =>
    nameKey(library.name) === nameKey(preview.name) || nameKey(library.name) === nameKey(name))
  async function read(file: File) {
    setPreview(undefined); setName(''); setError(''); setFileName(file.name); setReading(true)
    try {
      if (!file.size || file.size > limits.archive) throw new Error('Выбери непустой JSON-файл летлиба размером до 8 МБ.')
      const pack = readLibraryFile(decodeText(await file.arrayBuffer()))
      setName(suggestedName(pack.name, libraries))
      setPreview(pack)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось прочитать файл летлиба.')
    } finally { setReading(false) }
  }
  return <div className="stack">
    <Heading title="Импортировать летлиб" back={back} />
    <label className="panel upload">
      <FileUp size={29} /><strong>{fileName || 'Выбрать файл летлиба'}</strong><small>JSON · до 8 МБ</small>
      <input type="file" aria-label="Выбрать файл летлиба" accept=".json,application/json" disabled={busy || reading} onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void read(file)
      }} />
    </label>
    {reading && <Loading>Читаем летлиб…</Loading>}
    <ErrorMessage message={error} />
    {preview && <form className="panel form-panel form" onSubmit={async event => {
      event.preventDefault()
      if (busy || !name.trim()) return
      const library = { ...makeLibrary({ name: name.trim(), description: preview.description, icon: preview.icon }),
        cards: preview.cards.map(makeCard) }
      if (await save(data => ({ ...data, libraries: [...data.libraries, library] }))) done(library.id)
    }}>
      <div className="demo-header"><span className="library-icon"><Glyph icon={preview.icon} /></span>
        <div><h2>{preview.name}</h2><p className="muted">Карточек: {preview.cards.length}</p></div></div>
      {preview.description && <p>{preview.description}</p>}
      {collision && <p className="hint muted">Летлиб с таким названием уже есть. Можно переименовать новую копию перед добавлением.</p>}
      <label className="field">Название копии<input required maxLength={limits.name} value={name} onChange={event => setName(event.target.value)} disabled={busy} /></label>
      {!!preview.cards.length && <ul className="plain preview-list">{preview.cards.slice(0, 4).map((card, index) =>
        <li key={index}><div><strong>{card.question}</strong><small>{card.answer}</small>
          {!!card.alternatives.length && <small>{card.alternatives.join(' · ')}</small>}</div></li>)}</ul>}
      <button className="button primary wide" disabled={busy || !name.trim()}>Добавить летлиб</button>
    </form>}
  </div>
}
