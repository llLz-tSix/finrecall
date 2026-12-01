import { useState } from 'react'
import { Activity, BookCheck, ChartNoAxesColumn, Clock3, Flame, Layers, Percent, TriangleAlert } from 'lucide-react'
import { type AppData } from '../model'
import { getStats, shiftedDay } from '../training'
import { Empty, Heading, LibraryRow } from '../ui'

export function Stats({ data, open }: { data: AppData; open: (id: string) => void }) {
  const [range, setRange] = useState<7 | 30>(7)
  const now = new Date()
  const summary = getStats(data, now)
  const days = Array.from({ length: range }, (_, index) => {
    const day = shiftedDay(now, index - range + 1)
    return { day, count: data.history.days[day]?.attempts ?? 0 }
  })
  const max = Math.max(1, ...days.map(day => day.count))
  const activity = days.reduce((total, day) => total + day.count, 0)
  const formatDay = (day: string) => day.slice(8) + '.' + day.slice(5, 7)
  const metrics = [
    [Layers, summary.total, 'Всего карточек'], [BookCheck, summary.learned, 'Изучено'], [Clock3, summary.due, 'К повторению'],
    [Percent, summary.accuracy + '%', 'Точность'], [ChartNoAxesColumn, summary.sessions, 'Завершено тренировок'], [Flame, summary.streak, 'Дней подряд'],
  ] as const
  return <>
    <Heading title="Статистика" />
    <div className="metrics-grid">{metrics.map(([Icon, value, label]) => <div className="panel statistic" key={label}>
      <Icon size={18} /><strong>{value}</strong><span>{label}</span>
    </div>)}</div>
    <section className="panel activity">
      <div className="heading-line"><div><h2>Активность</h2><p>{activity} попыток за {range} дней</p></div>
        <div className="segmented chart-options">{([7, 30] as const).map(item =>
          <button key={item} type="button" aria-label={item + ' дней'} aria-pressed={range === item} onClick={() => setRange(item)}>{item} д.</button>)}</div>
      </div>
      <div className={'chart period-' + range} role="img" aria-label={'Активность по дням. ' + days.map(({ day, count }) => formatDay(day) + ' — ' + count).join(', ')}>
        {days.map(({ day, count }) => <div key={day} title={formatDay(day) + ' · ' + count}><span style={{ height: Math.max(3, count / max * 100) + '%' }} data-active={count > 0} /></div>)}
      </div>
      <div className="dates"><span>{formatDay(days[0].day)}</span><span>{formatDay(days[Math.floor(range / 2)].day)}</span><span>{formatDay(days[range - 1].day)}</span></div>
    </section>
    <section className="stack section-space"><h2>Прогресс библиотек</h2>
      {data.libraries.length ? <div className="list">{data.libraries.map(library => <LibraryRow key={library.id} library={library} open={() => open(library.id)} />)}</div>
        : <Empty icon={<Activity />} title="Ещё нет материалов">Прогресс появится, когда добавишь карточки и начнёшь тренировку.</Empty>}
    </section>
    {!!summary.attempts && <section className="stack section-space"><h2>Сложные карточки</h2>
      {summary.hard.length ? <div className="list">{summary.hard.map(({ card, library }) => <button className="panel hard-row" key={library.id + card.id} onClick={() => open(library.id)}>
        <TriangleAlert size={18} /><span><strong>{card.question}</strong><small>{library.name}</small></span><small>{card.progress?.errors} ош.</small></button>)}</div>
        : <p className="muted hint">Пока нет сложных карточек.</p>}
    </section>}
    <p className="muted hint section-space">Карточка считается изученной с первого уровня. Точность учитывает все ответы, включая повторные попытки.</p>
  </>
}
