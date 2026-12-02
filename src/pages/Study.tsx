import { useRef, useState, type PointerEvent } from 'react'
import { ArrowRight, BookOpen, Check, ChevronRight, Pencil, Play, RotateCcw, Trophy, X } from 'lucide-react'
import { counts, learned, modeLabels, modes, percent, replaceLibrary, type AppData, type Card, type Count, type Library, type Mode } from '../model'
import { advanceProgress, answerOptions, checkAnswer, newRun, promptFor, recordActivity, recordAttempt, selectCards, type Run } from '../training'
import { hapticFeedback } from '../telegram'
import { Bar, Brand, CountValue, Empty, Heading, type Save } from '../ui'

export function StudySetup({ data, libraryId, initialMode, back, start, browse }: {
  data: AppData; libraryId?: string; initialMode?: Mode; back: () => void; start: (id: string, run: Run) => void; browse: () => void
}) {
  const [id, setId] = useState(libraryId ?? [...data.libraries].sort((a, b) => b.updatedAt - a.updatedAt).find(item => item.cards.length)?.id ?? '')
  const [mode, setMode] = useState<Mode>(initialMode ?? data.settings.mode)
  const [count, setCount] = useState<Count>(data.settings.count)
  const [reverse, setReverse] = useState(data.settings.reverse)
  const eligible = data.libraries.filter(item => item.cards.length)
  const library = eligible.find(item => item.id === id)
  const [randomOrder, setRandomOrder] = useState(data.settings.randomOrder)
  const cards = library ? selectCards(library.cards, mode, count, { randomOrder: false }) : []
  return <>
    <Heading title="Настроить тренировку" back={back} />
    {!eligible.length ? <Empty icon={<BookOpen />} title="Нет карточек для тренировки"
      actions={<button className="button primary" onClick={browse}>Открыть летлибы</button>}>Добавь карточки или скопируй готовый летлиб.</Empty>
      : <div className="panel form-panel form">
        <label className="field">Летлиб<select value={id} onChange={event => setId(event.target.value)}>
          <option value="" disabled>Выбрать летлиб</option>
          {eligible.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <fieldset><legend>Режим</legend><div className="radio-list">{modes.map(item =>
          <label className="check option" key={item}><input type="radio" name="mode" value={item} checked={mode === item} onChange={() => setMode(item)} />{modeLabels[item]}</label>)}</div></fieldset>
        <fieldset><legend>Количество карточек</legend><div className="segmented">{counts.map(item =>
          <button key={item} type="button" aria-pressed={count === item} onClick={() => setCount(item)}>{item === 'all' ? 'Все' : item}</button>)}</div></fieldset>
        <label className="check"><input type="checkbox" checked={reverse} onChange={event => setReverse(event.target.checked)} />От ответа к вопросу</label>
        <label className="check"><input type="checkbox" checked={randomOrder} onChange={event => setRandomOrder(event.target.checked)} />Случайный порядок</label>
        <div className="hint muted" aria-live="polite">{cards.length ? 'Карточек в тренировке: ' + cards.length : 'Нет карточек для этого режима. Попробуй выбрать другой.'}</div>
        <button className="button primary wide" disabled={!library || !cards.length} onClick={() => {
          if (library) start(library.id, newRun(selectCards(library.cards, mode, count, { randomOrder }), reverse, randomOrder))
        }}><Play size={17} fill="currentColor" />Начать тренировку</button>
      </div>}
  </>
}

export function Study({ library, run, next, finish, leave, save, busy, haptic }: {
  library: Library; run: Run; next: (run: Run) => void; finish: (run: Run) => void; leave: () => void; save: Save; busy: boolean; haptic: boolean
}) {
  const [value, setValue] = useState('')
  const [result, setResult] = useState<'correct' | 'close' | 'wrong'>()
  const [manual, setManual] = useState(false)
  const [previous, setPrevious] = useState<{ caption: string; text: string }>()
  const input = useRef<HTMLTextAreaElement>(null)
  const graded = useRef(false)
  const submitting = useRef(false)
  const card = library.cards.find(card => card.id === run.queue[run.position])
  if (!card) return <Empty title="Карточка недоступна" actions={<button className="button secondary" onClick={leave}>Выйти</button>} />
  const choices = answerOptions(card, run.reverse)
  const retry = run.attempts.some(attempt => attempt.id === card.id)
  const prompt = {
    caption: retry ? 'Повторная попытка' : run.reverse ? 'Вспомни вопрос или слово' : library.demo === 'english' ? 'Переведи слово' : 'Вспомни ответ',
    text: promptFor(card, run.reverse),
  }
  const direction = library.demo === 'english' ? (run.reverse ? 'Русский → English' : 'English → Русский') : undefined
  const asked = run.attempts.filter(attempt => !attempt.retry).length
  const right = result === 'correct' || manual
  const correctCount = run.attempts.filter(attempt => attempt.correct).length + Number(Boolean(result && right))
  const wrongCount = run.attempts.filter(attempt => !attempt.correct).length + Number(Boolean(result && !right))
  const position = Math.min(run.total, asked + Number(!retry))
  const isLast = result ? run.position === recordAttempt(run, right).queue.length - 1 : false
  function grade(skip = false) {
    if (graded.current || (!value.trim() && !skip)) return
    graded.current = true
    const verdict = skip ? 'wrong' : checkAnswer(value, choices)
    setResult(verdict)
    input.current?.blur()
    hapticFeedback(haptic, verdict === 'correct' ? 'success' : verdict === 'close' || skip ? 'warning' : 'error')
  }
  function keepAnswerFocused(event: PointerEvent<HTMLButtonElement>) {
    if (document.activeElement === input.current) event.preventDefault()
  }
  async function continueRun() {
    if (!result || !card || busy || submitting.current) return
    submitting.current = true
    hapticFeedback(haptic, 'light')
    const updated = recordAttempt(run, right)
    const last = updated.position === updated.queue.length - 1
    const now = new Date()
    const saved = await save(data => {
      const latest = data.libraries.find(item => item.id === library.id)
      if (!latest || !latest.cards.some(item => item.id === card.id)) throw new Error('Карточка больше не доступна.')
      const history = recordActivity(data.history, right, now)
      const cards = latest.cards.map(item => item.id === card.id ? { ...item, progress: advanceProgress(item.progress, right, now.getTime()) } : item)
      return { ...replaceLibrary(data, { ...latest, cards }), history: { ...history, sessions: history.sessions + Number(last) } }
    }).finally(() => { submitting.current = false })
    if (!saved) return
    if (last) finish(updated)
    else {
      setPrevious(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined : prompt)
      graded.current = false
      setValue('')
      setResult(undefined)
      setManual(false)
      next({ ...updated, position: updated.position + 1 })
    }
  }
  return <div className="study">
    <Brand back={leave} />
    <div className="study-meta"><div><BookOpen size={20} /><span>{library.name}</span></div>
      <strong><CountValue value={String(position).padStart(2, '0')} /> / {String(run.total).padStart(2, '0')}</strong></div>
    <Bar value={percent(asked, run.total)} label="Пройдено основных карточек" />
    <div className="prompt-stack">
      <div className="panel prompt-frame" aria-hidden="true" />
      {previous && <div key={'out-' + run.position} className="prompt prompt-out" aria-hidden="true"
        onAnimationEnd={event => { if (event.animationName === 'card-out') setPrevious(undefined) }}>
        <div className="prompt-body"><p>{previous.caption}</p><div className="prompt-title">{previous.text}</div>{direction && <small>{direction}</small>}</div>
      </div>}
      <article key={run.position} className={'prompt' + (run.position ? ' prompt-in' : '')} tabIndex={0} aria-label="Текущая карточка">
        <div className="prompt-body"><p>{prompt.caption}</p><h1 className="prompt-title">{prompt.text}</h1>{direction && <small>{direction}</small>}</div>
      </article>
    </div>
    <form className="study-form" onSubmit={event => { event.preventDefault(); if (result) void continueRun(); else grade() }}>
      <label className={'input-shell answer-input' + (right ? ' answer-accepted' : result === 'wrong' && value.trim() ? ' graded-input' : '')}>
        <Pencil size={21} /><textarea ref={input} rows={1} aria-label="Твой ответ" placeholder="Твой ответ…"
        readOnly={Boolean(result)} aria-invalid={Boolean(result && !right)}
        autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" maxLength={2200} value={value}
        onChange={event => setValue(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            if (!result) grade()
          }
        }} /></label>
      <button className="button primary wide study-check" disabled={busy || (!result && !value.trim())} onPointerDown={keepAnswerFocused}>
        {!result ? 'Проверить' : isLast ? 'Завершить тренировку' : 'Следующая карточка'}<ArrowRight size={20} />
      </button>
      <div className="study-secondary">{!result
        ? <button className="button secondary wide" type="button" onPointerDown={keepAnswerFocused} onClick={() => grade(true)}>Не знаю</button>
        : result !== 'correct' && !!value.trim() && <label className="check"><input type="checkbox" disabled={busy} checked={manual}
          onChange={event => setManual(event.target.checked)} />Засчитать мой ответ</label>}</div>
    </form>
    <div className="panel scoreboard" aria-label={'Верно: ' + correctCount + ', ошибок: ' + wrongCount}>
      <strong className="positive"><Check size={25} /><CountValue value={correctCount} /></strong><strong className="danger-text"><X size={25} /><CountValue value={wrongCount} /></strong>
    </div>
    {result &&
      <article className={'panel answer-result ' + (right ? 'success' : result === 'close' ? 'similar' : 'incorrect')} aria-live="polite">
        <strong>{right ? <Check size={20} /> : <X size={20} />}{right ? 'Верно' : result === 'close' ? 'Похожий ответ' : 'Неверно'}</strong>
        <p><span>Правильный вариант</span> {choices.join(' · ')}</p>
        {card.note && <p><span>Заметка</span> {card.note}</p>}
        {result === 'close' && <p className="muted">Формулировки похожи. Проверь смысл ответа.</p>}
      </article>}
  </div>
}

export function Results({ library, run, home, retry }: { library: Library; run: Run; home: () => void; retry: (run: Run) => void }) {
  const first = run.attempts.filter(attempt => !attempt.retry)
  const errors = run.attempts.filter(attempt => !attempt.correct)
  const repeats = run.attempts.filter(attempt => attempt.retry)
  const correct = run.attempts.filter(attempt => attempt.correct)
  const tough: Card[] = library.cards.filter(card => errors.some(attempt => attempt.id === card.id))
  const completed = library.cards.filter(card => learned(card) && correct.some(attempt => attempt.id === card.id)).length
  return <div className="stack">
    <Heading title="Тренировка завершена" description={library.name} />
    <section className="panel result-summary">
      <span className="library-icon"><Trophy size={26} /></span>
      <strong>{percent(correct.length, run.attempts.length)}%</strong>
      <p>Точность по всем попыткам</p>
      <div className="result-grid"><div><b>{completed}</b><small>Изучено</small></div><div><b>{errors.length}</b><small>Ошибок</small></div><div><b>{repeats.length}</b><small>Повторных попыток</small></div></div>
      <p>С первой попытки: {first.filter(attempt => attempt.correct).length} из {first.length}</p>
    </section>
    {!!tough.length && <section className="stack"><h2>Сложные карточки</h2><ul className="plain list">
      {tough.map(card => <li className="panel result-row" key={card.id}><strong>{card.question}</strong><small>{card.answer}</small></li>)}</ul></section>}
    {!!tough.length && <button className="button primary wide" onClick={() => retry(newRun(
      selectCards(tough, 'all', 'all', { randomOrder: run.randomOrder }), run.reverse, run.randomOrder,
    ))}><RotateCcw size={18} />Повторить ошибки</button>}
    <button className="button secondary wide" onClick={home}>На главную <ChevronRight size={18} /></button>
  </div>
}
