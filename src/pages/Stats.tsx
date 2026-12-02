import { useState } from 'react'
import { Activity, BookCheck, ChartNoAxesColumn, Clock3, Flame, Percent, RotateCcw, TriangleAlert } from 'lucide-react'
import { percent, type AppData } from '../model'
import { activityCalendar, activitySeries, getStats } from '../training'
import { Bar, CountValue, Empty, Heading, LibraryRow } from '../ui'

export function Stats({ data, open, reviewErrors }: { data: AppData; open: (id: string) => void; reviewErrors: () => void }) {
  const [range, setRange] = useState<7 | 30>(7)
  const now = new Date()
  const summary = getStats(data, now)
  const days = activitySeries(data.history, now, range)
  const calendar = activityCalendar(data.history, now)
  const max = Math.max(1, ...days.map(day => day.count))
  const activity = days.reduce((total, day) => total + day.count, 0)
  const formatDay = (day: string) => day.slice(8) + '.' + day.slice(5, 7)
  const metrics = [
    [Clock3, summary.due, 'К повторению'], [Percent, summary.attempts ? summary.accuracy + '%' : '—', 'Точность'],
    [ChartNoAxesColumn, summary.sessions, 'Завершено тренировок'], [Flame, summary.streak, 'Дней подряд'],
  ] as const
  return <>
    <Heading title="Статистика" />
    <section className="panel form-panel form stats-overview" data-tour="statistics">
      <div className="heading-line"><div><h2>Освоение материала</h2><p className="muted hint">{summary.learned} из {summary.total} карточек изучено</p></div>
        <strong><CountValue value={percent(summary.learned, summary.total) + '%'} /></strong></div>
      <Bar value={percent(summary.learned, summary.total)} label="Освоение материала" />
    </section>
    <div className="metrics-grid stats-metrics">{metrics.map(([Icon, value, label]) => <div className="panel statistic" key={label}>
      <Icon size={18} /><strong><CountValue value={value} /></strong><span>{label}</span>
    </div>)}</div>
    <section className="panel activity">
      <div className="heading-line"><div><h2>Активность</h2><p>{activity} попыток за {range} дней</p></div>
        <div className="segmented chart-options">{([7, 30] as const).map(item =>
          <button key={item} type="button" aria-label={item + ' дней'} aria-pressed={range === item} onClick={() => setRange(item)}>{item} д.</button>)}</div>
      </div>
      <div key={range} className={'chart period-' + range} role="img" aria-label={'Активность по дням. ' + days.map(({ day, count }) => formatDay(day) + ' — ' + count).join(', ')}>
        {days.map(({ day, count }) => <div key={day} title={formatDay(day) + ' · ' + count}><span style={{ height: Math.max(3, count / max * 100) + '%' }} data-active={count > 0} /></div>)}
      </div>
      <div className="dates"><span>{formatDay(days[0].day)}</span><span>{formatDay(days[Math.floor(range / 2)].day)}</span><span>{formatDay(days[range - 1].day)}</span></div>
    </section>
    <section className="panel form-panel form section-space activity-calendar">
      <div><h2>Календарь активности</h2><p className="muted hint">Последние 30 дней</p></div>
      <div className="calendar-layout">
        <div className="calendar-weekdays" aria-hidden="true"><span>Пн</span><span>Ср</span><span>Пт</span><span>Вс</span></div>
        <div className="calendar-grid" role="img" aria-label={'Календарь активности. ' + calendar.flatMap(item =>
          item ? [formatDay(item.day) + ' — ' + item.count] : []).join(', ')}>
          {calendar.map((item, index) => <span key={item?.day ?? index}
            data-level={item ? item.count === 0 ? 0 : item.count < 5 ? 1 : item.count < 15 ? 2 : 3 : undefined}
            title={item ? formatDay(item.day) + ' · ответов: ' + item.count : undefined} />)}
        </div>
        <div className="calendar-summary"><strong><CountValue value={calendar.filter(item => item && item.count > 0).length} /></strong>
          <span className="muted hint">дней с ответами</span></div>
      </div>
      <div className="calendar-legend hint muted" aria-hidden="true">Меньше <i data-level="0" /><i data-level="1" /><i data-level="2" /><i data-level="3" /> Больше</div>
    </section>
    <section className="stack section-space"><h2>Прогресс летлибов</h2>
      {data.libraries.length ? <div className="list">{data.libraries.map(library => <LibraryRow key={library.id} library={library} open={() => open(library.id)} />)}</div>
        : <Empty icon={<BookCheck />} title="Ещё нет материалов">Прогресс появится, когда добавишь карточки и начнёшь тренировку.</Empty>}
    </section>
    {!!summary.attempts && <section className="stack section-space"><div className="heading-line"><h2>Сложные карточки</h2><Activity size={19} className="muted" /></div>
      {!!summary.hard.length && <button className="button primary wide" onClick={reviewErrors}><RotateCcw size={17} />Повторить ошибки</button>}
      {summary.hard.length ? <div className="list">{summary.hard.map(({ card, library }) => <button className="panel hard-row" key={library.id + card.id} onClick={() => open(library.id)}>
        <TriangleAlert size={18} /><span><strong>{card.question}</strong><small>{library.name}</small></span><small>{card.progress?.errors} ош.</small></button>)}</div>
        : <p className="muted hint">Пока нет сложных карточек.</p>}
    </section>}
    <p className="muted hint section-space">Карточка считается изученной с первого уровня. Точность учитывает все ответы, включая повторные попытки.</p>
  </>
}
