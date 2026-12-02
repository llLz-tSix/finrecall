import { useLayoutEffect, useRef, useState } from 'react'
import { ErrorMessage } from './ui'

export type TourStep = { anchor: string; title: string; text: string }
type Box = { left: number; top: number; width: number; height: number }
type Placement = { hole: Box; panel: Box }

const clamp = (point: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, point))

export function SpotlightTour({ step, index, total, busy, error, move, finish }: {
  step: TourStep; index: number; total: number; busy: boolean; error: string
  move: (index: number) => void; finish: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const bounds = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [placement, setPlacement] = useState<Placement>()

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])

  useLayoutEffect(() => {
    const target = document.querySelector<HTMLElement>('[data-tour="' + step.anchor + '"]')
    const boundary = bounds.current
    const card = panel.current
    if (!target || !boundary || !card) return
    let frame = 0
    const measure = () => {
      const area = boundary.getBoundingClientRect()
      const rect = target.getBoundingClientRect()
      const left = Math.max(area.left, rect.left - 6)
      const top = Math.max(area.top, rect.top - 6)
      const right = Math.min(area.right, rect.right + 6)
      const bottom = Math.min(area.bottom, rect.bottom + 6)
      const width = Math.min(350, area.width)
      const height = Math.min(card.offsetHeight, area.height)
      const roomBelow = area.bottom - bottom - 12
      const roomAbove = top - area.top - 12
      const panelTop = height <= roomBelow || roomBelow >= roomAbove ? bottom + 12 : top - height - 12
      setPlacement(previous => {
        const nextPlacement = {
          hole: { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) },
          panel: { left: clamp(rect.left + rect.width / 2 - width / 2, area.left, area.right - width),
            top: clamp(panelTop, area.top, area.bottom - height), width, height },
        }
        return previous && JSON.stringify(previous) === JSON.stringify(nextPlacement) ? previous : nextPlacement
      })
    }
    const queueMeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    target.scrollIntoView({ block: 'center', behavior: 'instant' })
    measure()
    next.current?.focus({ preventScroll: true })
    const observer = new ResizeObserver(queueMeasure)
    for (const element of [target, boundary, card]) observer.observe(element)
    window.addEventListener('scroll', queueMeasure, true)
    window.addEventListener('resize', queueMeasure)
    window.visualViewport?.addEventListener('resize', queueMeasure)
    window.visualViewport?.addEventListener('scroll', queueMeasure)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', queueMeasure, true)
      window.removeEventListener('resize', queueMeasure)
      window.visualViewport?.removeEventListener('resize', queueMeasure)
      window.visualViewport?.removeEventListener('scroll', queueMeasure)
    }
  }, [step.anchor, index])

  return <dialog ref={dialog} className="spotlight-tour" aria-label="Знакомство с Letlib | FU"
    onCancel={event => { event.preventDefault(); if (!busy) finish() }}>
    <div ref={bounds} className="tour-bounds" aria-hidden="true" />
    <div className="tour-hole" aria-hidden="true" style={placement?.hole} />
    <section ref={panel} className="panel tour-panel" style={placement ? {
      left: placement.panel.left, top: placement.panel.top, width: placement.panel.width,
    } : undefined}>
      <div key={index} className="tour-copy" aria-live="polite">
        <p className="muted hint">Шаг {index + 1} из {total}</p>
        <h2>{step.title}</h2><p>{step.text}</p>
      </div>
      <ErrorMessage message={error} />
      <div className="tour-actions">
        <button className="button secondary compact" disabled={index === 0 || busy} onClick={() => move(index - 1)}>Назад</button>
        <button className="link" disabled={busy} onClick={finish}>Пропустить</button>
        <button ref={next} className="button primary compact" disabled={busy} onClick={() => index + 1 === total ? finish() : move(index + 1)}>
          {index + 1 === total ? 'Закончить обучение' : 'Далее'}
        </button>
      </div>
    </section>
  </dialog>
}
