import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Calculator, ChartColumn, ChevronRight, CircleAlert, Dice5, FlaskConical, Folder, Landmark, Languages, Layers, LoaderCircle, Network, ReceiptText, Scale, Target, TrendingUp, Wallet, X, Globe2, BookText } from 'lucide-react'
import { learned, percent, type AppData, type Library, type LibraryIcon } from './model'
import mark from './assets/finuniversity.svg'

export type Save = (update: (data: AppData) => AppData) => Promise<boolean>
const glyphs = {
  folder: Folder, finance: Landmark, economics: TrendingUp, language: Languages,
  math: Calculator, book: BookOpen, science: FlaskConical, target: Target,
  macro: Globe2, bank: Wallet, accounting: BookText, tax: ReceiptText,
  probability: Dice5, statistics: ChartColumn, law: Scale, management: Network,
}
export const iconNames: Record<LibraryIcon, string> = {
  folder: 'Папка', finance: 'Финансы', economics: 'Экономика', language: 'Языки',
  math: 'Математика', book: 'Книга', science: 'Наука', target: 'Цель',
  macro: 'Макроэкономика', bank: 'Банк', accounting: 'Учёт', tax: 'Налоги',
  probability: 'Вероятность', statistics: 'Статистика', law: 'Право', management: 'Менеджмент',
}
export function Glyph({ icon, size = 22 }: { icon: LibraryIcon; size?: number }) {
  const Icon = glyphs[icon]
  return <Icon size={size} aria-hidden="true" />
}
export function IconButton({ label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" className={'icon-button ' + className} aria-label={label} title={label} {...props} />
}
export function Brand({ back, action }: { back?: () => void; action?: ReactNode }) {
  return <header className="brand">
    <span>{back && <IconButton label="Назад" onClick={back}><ArrowLeft size={22} /></IconButton>}</span>
    <div className="brand-lockup"><img src={mark} alt="" width="31" height="33" /><span>Letlib | FU</span></div>
    <span>{action}</span>
  </header>
}
export function Heading({ title, description, back, action }: { title: string; description?: string; back?: () => void; action?: ReactNode }) {
  return <div className="page-heading">
    {back && <button type="button" className="link back-link" onClick={back}><ArrowLeft size={17} /> Назад</button>}
    <div className="heading-line"><h1>{title}</h1>{action}</div>
    {description && <p>{description}</p>}
  </div>
}
export function CountValue({ value }: { value: string | number }) {
  return <span className="count-value"><span key={value}>{value}</span></span>
}
export function Bar({ value, label }: { value: number; label: string }) {
  return <div className="bar" role="progressbar" aria-label={label} aria-valuenow={Math.min(100, value)} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ width: Math.min(100, value) + '%' }} />
  </div>
}
export function Empty({ title, children, actions, icon = <Layers /> }: { title: string; children?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return <div className="panel empty"><div className="empty-icon" aria-hidden="true">{icon}</div>
    <h3>{title}</h3>{children && <p>{children}</p>}{actions && <div className="empty-actions">{actions}</div>}
  </div>
}
export function ErrorMessage({ message }: { message?: string }) {
  return message ? <div role="alert" className="notice error"><CircleAlert size={18} /><span>{message}</span></div> : null
}
export function Loading({ children }: { children: ReactNode }) {
  return <div className="notice" role="status"><LoaderCircle className="spinner" size={18} /> {children}</div>
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog ref={dialog} className="modal" aria-label={title} onCancel={event => { event.preventDefault(); close() }}>
    <div className="modal-content">
      <div className="heading-line"><h2>{title}</h2><IconButton label="Закрыть" onClick={close}><X size={21} /></IconButton></div>
      {children}
    </div>
  </dialog>
}
export function LibraryRow({ library, open }: { library: Library; open: () => void }) {
  const completed = library.cards.filter(learned).length
  const score = percent(completed, library.cards.length)
  return <button type="button" className="panel library-row" onClick={open}>
    <span className="library-icon"><Glyph icon={library.icon} /></span>
    <span className="library-row-body"><strong>{library.name}</strong><small>{completed} из {library.cards.length} изучено</small>
      <span className="mini-bar" aria-hidden="true"><span style={{ width: score + '%' }} /></span>
    </span>
    <span className="row-percent">{score}%</span><ChevronRight size={17} aria-hidden="true" />
  </button>
}
export function Forward({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="link" onClick={onClick}>{children}<ArrowRight size={16} aria-hidden="true" /></button>
}
