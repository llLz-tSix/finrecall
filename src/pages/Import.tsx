import { useState } from 'react'
import { FileUp, Layers } from 'lucide-react'
import { applyImport, guessMapping, previewRows, readMaterials, textRows, type Mapping, type Sheet } from '../imports'
import { replaceLibrary, type Library } from '../model'
import { ErrorMessage, Heading, Loading, type Save } from '../ui'

const emptyMapping = { question: 0, answer: 1, alternatives: -1, note: -1, header: false }
const status = { new: 'Готова', duplicate: 'Дубликат', invalid: 'Ошибка' } as const
const columnLabel = (index: number): string => index < 26 ? String.fromCharCode(65 + index)
  : columnLabel(Math.floor(index / 26) - 1) + String.fromCharCode(65 + index % 26)

export function Import({ library, source, back, done, save, busy }: {
  library: Library; source: 'text' | 'file'; back: () => void; done: () => void; save: Save; busy: boolean
}) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [sheets, setSheets] = useState<Sheet[]>([])
  const [table, setTable] = useState(false)
  const [fileName, setFileName] = useState('')
  const [active, setActive] = useState(0)
  const [map, setMap] = useState<Mapping>(emptyMapping)
  const [update, setUpdate] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const rows = sheets[active]?.rows ?? []
  const width = Math.max(2, ...rows.map(row => row.length))
  const result = previewRows(rows, map, library.cards)
  const valid = result.counts.new + (update ? result.counts.duplicate : 0)
  function select(index: number, inputs = sheets, isTable = table) {
    setActive(index)
    setMap(isTable ? guessMapping(inputs[index].rows) : emptyMapping)
    setExpanded(false)
  }
  function prepareText() {
    try {
      const rows = textRows(text)
      if (!rows.length) throw new Error('Вставьте хотя бы одну строку.')
      setSheets([{ name: 'Текст', rows }])
      setExpanded(false)
      setError('')
    } catch (error) { setError((error as Error).message); setSheets([]) }
  }
  async function prepareFile(file: File) {
    setReading(true); setError(''); setSheets([]); setFileName(file.name)
    try {
      const result = await readMaterials(file)
      setTable(result.table); setSheets(result.sheets); select(0, result.sheets, result.table)
    } catch (error) { setError((error as Error).message) }
    finally { setReading(false) }
  }
  return <div className="stack">
    <Heading title={source === 'text' ? 'Добавить из текста' : 'Импортировать файл'} description={library.name} back={back} />
    {source === 'text'
      ? <div className="panel form-panel form">
        <label className="field">Вопрос и ответ на каждой строке<textarea rows={6} maxLength={1_500_000} value={text}
          placeholder={'Ликвидность — способность актива быстро превращаться в деньги\nOpportunity — возможность'}
          onChange={event => { setText(event.target.value); setSheets([]); setError('') }} /></label>
        <p className="muted hint">Раздели вопрос и ответ тире, табуляцией или точкой с запятой.</p>
        <button className="button secondary wide" onClick={prepareText} disabled={!text.trim() || busy}><Layers size={18} />Предпросмотр</button>
      </div>
      : <label className="panel upload">
        <FileUp size={29} /><strong>{fileName || 'Выбрать файл'}</strong><small>TXT, CSV или XLSX · до 4 МБ</small>
        <input type="file" aria-label="Выбрать файл" accept=".txt,.csv,.xlsx" disabled={busy || reading} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void prepareFile(file)
        }} />
      </label>}
    {reading && <Loading>Читаем файл…</Loading>}
    <ErrorMessage message={error} />
    {!!sheets.length && <>
      {table && <div className="panel form-panel form">
        <h2>Столбцы таблицы</h2>
        {sheets.length > 1 && <label className="field">Лист<select value={active} onChange={event => select(Number(event.target.value))}>
          {sheets.map((sheet, i) => <option value={i} key={i}>{sheet.name}</option>)}</select></label>}
        <div className="column-grid">{(['question', 'answer', 'alternatives', 'note'] as const).map((field, i) =>
          <label className="field" key={field}>{['Вопрос', 'Ответ', 'Альтернативы', 'Заметка'][i]}
            <select value={map[field]} onChange={event => setMap({ ...map, [field]: Number(event.target.value) })}>
              {i >= 2 && <option value={-1}>Пропустить</option>}
              {Array.from({ length: width }, (_, index) => <option key={index} value={index}>{columnLabel(index)}{rows[0]?.[index] ? ' · ' + rows[0][index].slice(0, 55) : ''}</option>)}
            </select></label>)}</div>
        <label className="check"><input type="checkbox" checked={map.header} onChange={event => setMap({ ...map, header: event.target.checked })} />Первая строка содержит заголовки</label>
      </div>}
      <section className="panel form-panel form" aria-labelledby="preview-title">
        <h2 id="preview-title">Предварительный просмотр</h2>
        <div className="import-counts" role="status"><div><strong>{result.counts.new}</strong><span>Новые</span></div>
          <div><strong>{result.counts.duplicate}</strong><span>Дубликаты</span></div><div><strong>{result.counts.invalid}</strong><span>Ошибки</span></div></div>
        {map.question === map.answer && <ErrorMessage message="Выберите разные столбцы для вопроса и ответа." />}
        {!!result.counts.duplicate && <label className="field">Что делать с дубликатами
          <select value={String(update)} onChange={event => setUpdate(event.target.value === 'true')}>
            <option value="false">Пропустить</option><option value="true">Обновить карточки</option></select></label>}
        {!result.preview.length && <p className="muted">Нет строк для импорта.</p>}
        <ul className="plain preview-list">{result.preview.slice(0, expanded ? 50 : 8).map(row =>
          <li key={row.index}><div><strong>{row.fields.question || 'Пустой вопрос'}</strong><small>{row.fields.answer || 'Пустой ответ'}</small></div>
            <span className={'row-status ' + row.kind}>{status[row.kind]}</span></li>)}</ul>
        {result.preview.length > 8 && <button className="link" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Свернуть' : 'Показать до 50 строк'}</button>}
        <div className="page-actions">
          <button className="button primary" disabled={!valid || busy} onClick={async () => {
            if (await save(data => replaceLibrary(data, { ...library, cards: applyImport(library.cards, result.preview, update) }))) done()
          }}>Подтвердить импорт</button>
          <button className="button secondary" onClick={back} disabled={busy}>Отмена</button>
        </div>
      </section>
    </>}
  </div>
}
