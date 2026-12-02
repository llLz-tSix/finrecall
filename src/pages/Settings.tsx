import { useState } from 'react'
import { Download, HardDrive, Info, Laptop, Moon, RotateCcw, Sun, Trash2, Upload } from 'lucide-react'
import { makeArchive, readArchive } from '../archive'
import { decodeText, saveDownload } from '../imports'
import { counts, emptyHistory, limits, modeLabels, modes, type AppData, type Preferences } from '../model'
import { telegram } from '../telegram'
import { ErrorMessage, Heading, type Save } from '../ui'
import { type Confirm } from './Libraries'

const themeChoices = [
  ['system', Laptop, 'Системная'], ['light', Sun, 'Светлая'], ['dark', Moon, 'Тёмная'],
] as const

export function Settings({ data, save, busy, confirm, erase, replayTour }: {
  data: AppData; save: Save; busy: boolean; confirm: Confirm; erase: () => Promise<boolean>; replayTour: () => void
}) {
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const settings = data.settings
  const change = (fields: Partial<Preferences>) => save(current => ({ ...current, settings: { ...current.settings, ...fields } }))
  async function restore(file: File) {
    setError(''); setReading(true)
    try {
      if (!file.size || file.size > limits.archive) throw new Error('Выберите непустой JSON-архив до 8 МБ.')
      const text = decodeText(await file.arrayBuffer())
      const restored = readArchive(text)
      confirm('Восстановить архив?', 'Текущие летлибы, прогресс и настройки будут заменены. Летлибов в архиве: ' + restored.libraries.length + '.',
        () => save(() => restored), 'Восстановить')
    } catch (error) {
      setError(error instanceof SyntaxError ? 'Файл не является корректным JSON.' : (error as Error).message)
    } finally { setReading(false) }
  }
  return <div className="stack settings">
    <Heading title="Настройки" />
    <section className="panel form-panel form" aria-labelledby="interface-title">
      <h2 id="interface-title">Оформление</h2>
      <fieldset disabled={busy}><legend className="sr-only">Тема</legend>
        <div className="theme-picker">{themeChoices.map(([theme, Icon, text]) =>
          <button key={theme} type="button" aria-pressed={settings.theme === theme} onClick={() => void change({ theme })}><Icon size={19} />{text}</button>)}</div>
      </fieldset>
      <label className="check"><input type="checkbox" checked={settings.haptic} disabled={busy} onChange={event => void change({ haptic: event.target.checked })} />
        Вибрация при ответе</label>
      <p className="hint muted">Вибрация доступна в поддерживаемых клиентах Telegram.</p>
    </section>
    <section className="panel form-panel form" aria-labelledby="defaults-title">
      <h2 id="defaults-title">Тренировки</h2>
      <label className="field">Режим по умолчанию<select value={settings.mode} disabled={busy}
        onChange={event => void change({ mode: event.target.value as Preferences['mode'] })}>
        {modes.map(mode => <option value={mode} key={mode}>{modeLabels[mode]}</option>)}</select></label>
      <label className="field">Карточек по умолчанию<select value={settings.count} disabled={busy}
        onChange={event => void change({ count: counts.find(item => String(item) === event.target.value) ?? settings.count })}>
        {counts.map(count => <option key={count} value={count}>{count === 'all' ? 'Все' : count}</option>)}</select></label>
      <label className="check"><input type="checkbox" disabled={busy} checked={settings.reverse} onChange={event => void change({ reverse: event.target.checked })} />От ответа к вопросу</label>
      <label className="check"><input type="checkbox" disabled={busy} checked={settings.randomOrder} onChange={event => void change({ randomOrder: event.target.checked })} />Случайный порядок</label>
    </section>
    <section className="panel form-panel form" aria-labelledby="data-title">
      <div className="settings-title"><HardDrive size={19} /><h2 id="data-title">Данные</h2></div>
      <p className="muted hint">{telegram ? 'Хранилище Telegram CloudStorage' : 'Локальный режим · данные хранятся в этом браузере'}</p>
      <button className="button secondary wide" disabled={busy} onClick={() => saveDownload('letlib-archive.json', makeArchive(data))}>
        <Download size={18} />Экспортировать архив</button>
      <label className={'button secondary wide file-button' + (reading || busy ? ' disabled' : '')}>
        <Upload size={18} />{reading ? 'Читаем архив…' : 'Восстановить из архива'}
        <input type="file" accept=".json,application/json" aria-label="Восстановить из архива" disabled={reading || busy} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void restore(file)
        }} />
      </label>
      <ErrorMessage message={error} />
      <button className="button secondary wide" disabled={busy} onClick={() => confirm('Сбросить прогресс?',
        'История тренировок и уровни карточек будут сброшены.', () => save(current => ({
          ...current, history: emptyHistory(), libraries: current.libraries.map(library => ({
            ...library, cards: library.cards.map(({ progress: _progress, ...card }) => card),
          })),
        })), 'Сбросить')}><RotateCcw size={17} />Сбросить прогресс</button>
      <button className="button danger wide" disabled={busy} onClick={() => confirm('Удалить все данные?',
        'Летлибы, настройки и прогресс будут удалены. Для восстановления понадобится экспортированный архив.', erase, 'Удалить данные')}>
        <Trash2 size={17} />Удалить все данные</button>
    </section>
    <section className="panel form-panel form" aria-labelledby="about-title">
      <div className="settings-title"><Info size={19} /><h2 id="about-title">О приложении</h2></div>
      <p className="muted">Letlib | FU — независимый студенческий проект для учащихся Финансового университета при Правительстве Российской Федерации.</p>
      <p className="muted">Каталог содержит авторские учебные материалы. Официальную программу ищи на ресурсах Финуниверситета.</p>
      <button className="button secondary wide" disabled={busy} onClick={replayTour}>Пройти обучение заново</button>
    </section>
  </div>
}
