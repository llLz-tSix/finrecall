import { ArrowRight, ChartNoAxesColumn, Flame, Folder, Layers, Play, Plus, Settings2 } from 'lucide-react'
import { type AppData, percent } from '../model'
import { getStats } from '../training'
import { Brand, CountValue, Empty, Forward, IconButton, LibraryRow } from '../ui'
import { telegramName } from '../telegram'

type HomeProps = {
  data: AppData; create: () => void; add: () => void; train: () => void; browse: () => void
  stats: () => void; settings: () => void; demos: () => void; openLibrary: (id: string) => void
  tour?: () => void; dismissTour: () => void
}
export function Home({ data, create, add, train, browse, stats, settings, demos, openLibrary, tour, dismissTour }: HomeProps) {
  const summary = getStats(data)
  const score = percent(summary.learned, summary.total)
  const recent = [...data.libraries].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3)
  return <div className="home">
    <Brand action={<IconButton label="Настройки приложения" onClick={settings}><Settings2 size={21} /></IconButton>} />
    <div className="hero" data-tour="welcome">
      <p>{telegramName ? 'Привет, ' + telegramName + '!' : 'Привет!'}</p>
      <h1>{data.history.attempts ? <>Продолжим<br />обучение?</> : <>Начнём<br />обучение?</>}</h1>
    </div>
    <div className="panel home-metrics">
      <div className="ring" aria-label={'Изучено ' + score + '%'} role="img">
        <svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="36" className="ring-track" />
          <circle cx="42" cy="42" r="36" pathLength="100" strokeDasharray={Math.max(score, 1) + ' 100'} className="ring-value" /></svg>
        <strong><CountValue value={score + '%'} /></strong>
      </div>
      <div className="learned-count"><span>Изучено карточек</span><strong><CountValue value={summary.learned + ' из ' + summary.total} /></strong></div>
      <div className="streak"><strong><Flame size={20} aria-hidden="true" /><CountValue value={summary.streak} /></strong><span>дней подряд</span></div>
    </div>
    <button className="button primary wide home-train" data-tour="training" onClick={train}><Play size={19} fill="currentColor" aria-hidden="true" />
      <span>Начать повторение</span><ArrowRight size={21} aria-hidden="true" /></button>
    <div className="shortcuts">
      <button className="panel shortcut" onClick={data.libraries.length ? add : create}>{data.libraries.length ? <Layers /> : <Plus />}
        <span>{data.libraries.length ? <>Пополнить<br />летлиб</> : <>Создать<br />летлиб</>}</span></button>
      <button className="panel shortcut" onClick={browse}><Folder /><span>Мои<br />летлибы</span></button>
      <button className="panel shortcut" onClick={stats}><ChartNoAxesColumn /><span>Статистика</span></button>
    </div>
    {tour && <aside className="panel form-panel form section-space tour-offer">
      <div><h2>Первый раз в Letlib | FU?</h2><p className="muted hint">Пройдёмся по главным кнопкам за минуту.</p></div>
      <div className="page-actions">
        <button className="button primary compact" onClick={tour}>Пройти обучение</button>
        <button className="button secondary compact" onClick={dismissTour}>Пропустить обучение</button>
      </div>
    </aside>}
    <section className="home-libraries" aria-labelledby="recent-heading">
      <div className="heading-line"><h2 id="recent-heading">Мои летлибы</h2><Forward onClick={browse}>Все</Forward></div>
      {recent.length ? <div className="list">{recent.map(library =>
        <LibraryRow key={library.id} library={library} open={() => openLibrary(library.id)} />)}</div>
        : <Empty icon={<Folder />} title="Летлибов пока нет" actions={<>
          <button className="button outline compact" onClick={create}>Создать летлиб</button>
          <button className="link" onClick={demos}>Каталог летлибов <ArrowRight size={15} /></button>
        </>}>Создай первый летлиб, чтобы начать обучение</Empty>}
    </section>
  </div>
}
