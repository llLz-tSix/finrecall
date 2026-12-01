import { learned, percent, type AppData, type Card, type Count, type History, type Mode, type Progress } from './model'

const dayMs = 86_400_000
const intervals = [0, 1, 3, 7, 14, 30]
const digits = /\p{N}/u
const math = /[=<>+*/^×÷±≤≥≠−]/u
const negation = /^(не|ни|нет|без|нельзя|никогда|отсутствие|not|no|never|none|cannot|without|nobody|nothing|neither|nor)$/u
const superDigit = '⁰¹²³⁴⁵⁶⁷⁸⁹'

export function normalize(value: string) {
  const clean = value.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, group => '^' + [...group].map(char => superDigit.indexOf(char)).join(''))
    .normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/⁄/g, '/').trim()
  if (digits.test(clean) || math.test(clean)) {
    return clean.replace(/[−‐–—]/g, '-').replace(/\s*([=<>+*/^×÷±≤≥≠-])\s*/g, '$1')
      .replace(/\s+/g, ' ').replace(/[?!]+$/u, '').replace(/(\d)\.$/, '$1').trim()
  }
  return clean.replace(/[’‘]/g, "'").replace(/[.!?,:;«»“”"]/g, ' ')
    .replace(/[‐–—]/g, '-').replace(/[()\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim()
}

export const answerOptions = (card: Card, reverse: boolean) => reverse ? [card.question] : [card.answer, ...card.alternatives]
export const promptFor = (card: Card, reverse: boolean) => reverse ? card.answer : card.question

export function checkAnswer(value: string, options: string[]): 'correct' | 'close' | 'wrong' {
  const answer = normalize(value)
  if (!answer) return 'wrong'
  const alternatives = options.map(normalize)
  if (alternatives.includes(answer)) return 'correct'
  if (digits.test(answer) || math.test(answer)) return 'wrong'
  const words = answer.split(' ')
  if (words.length < 5) return 'wrong'
  const tokens = new Set(words)
  return alternatives.some(expected => {
    if (digits.test(expected) || math.test(expected)) return false
    const reference = expected.split(' ')
    if (reference.length < 5) return false
    const polarity = (items: string[]) => items.filter(word => negation.test(word) || /n't$/.test(word)).join(' ')
    if (polarity(words) !== polarity(reference)) return false
    const unique = new Set(reference)
    const common = [...unique].filter(word => tokens.has(word)).length
    return common / Math.max(unique.size, tokens.size) >= 0.75
  }) ? 'close' : 'wrong'
}

export function advanceProgress(previous: Progress | undefined, correct: boolean, now: number): Progress {
  const level = correct ? Math.min((previous?.level ?? 0) + 1, 5) : Math.max((previous?.level ?? 0) - 1, 0)
  return {
    attempts: (previous?.attempts ?? 0) + 1, correct: (previous?.correct ?? 0) + Number(correct),
    errors: (previous?.errors ?? 0) + Number(!correct), level,
    streak: correct ? (previous?.streak ?? 0) + 1 : 0, last: now, due: now + (correct ? intervals[level] * dayMs : 0),
  }
}

export const hard = (card: Card) => Boolean(card.progress?.errors && (card.progress.streak < 2 || card.progress.errors > card.progress.correct))
export const due = (card: Card, now: number) => Boolean(card.progress && card.progress.due <= now)
export function selectCards(cards: Card[], mode: Mode, count: Count, now = Date.now()) {
  const selected = cards.filter(card => {
    if (mode === 'new') return !card.progress
    if (mode === 'hard') return hard(card)
    if (mode === 'review') return !card.progress || due(card, now)
    return true
  }).sort((a, b) => {
    const priority = (card: Card) => due(card, now) ? (hard(card) ? 0 : 1) : card.progress ? 3 : 2
    return priority(a) - priority(b) || (a.progress?.due ?? 0) - (b.progress?.due ?? 0)
  })
  return count === 'all' ? selected : selected.slice(0, count)
}

export type Attempt = { id: string; correct: boolean; retry: boolean }
export type Run = { queue: string[]; position: number; total: number; attempts: Attempt[]; reverse: boolean }
export const newRun = (cards: Card[], reverse: boolean): Run => ({
  queue: cards.map(card => card.id), position: 0, total: cards.length, attempts: [], reverse,
})
export function recordAttempt(run: Run, correct: boolean): Run {
  const id = run.queue[run.position]
  const retry = run.attempts.some(attempt => attempt.id === id)
  const queue = [...run.queue]
  if (!correct && !retry) queue.splice(run.position + 3, 0, id)
  return { ...run, queue, attempts: [...run.attempts, { id, correct, retry }] }
}

export const dayKey = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part, i) => String(part).padStart(i ? 2 : 4, '0')).join('-')
export function shiftedDay(date: Date, offset: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + offset)
  return dayKey(next)
}

export function recordActivity(history: History, correct: boolean, now: Date): History {
  const today = dayKey(now)
  const oldest = shiftedDay(now, -29)
  const days = Object.fromEntries(Object.entries(history.days).filter(([date]) => date >= oldest && date <= today))
  const day = days[today] ?? { attempts: 0, correct: 0 }
  days[today] = { attempts: day.attempts + 1, correct: day.correct + Number(correct) }
  const chain = history.lastDay === today ? history.chain : history.lastDay === shiftedDay(now, -1) ? history.chain + 1 : 1
  return { ...history, days, lastDay: today, chain, attempts: history.attempts + 1, correct: history.correct + Number(correct) }
}

export function getStats(data: AppData, now = new Date()) {
  const cards = data.libraries.flatMap(library => library.cards)
  const { history } = data
  return {
    total: cards.length, learned: cards.filter(learned).length, due: cards.filter(card => due(card, now.getTime())).length,
    accuracy: percent(history.correct, history.attempts), attempts: history.attempts, sessions: history.sessions,
    streak: [dayKey(now), shiftedDay(now, -1)].includes(history.lastDay) ? history.chain : 0,
    hard: data.libraries.flatMap(library => library.cards.filter(hard).map(card => ({ card, library })))
      .sort((a, b) => (b.card.progress?.errors ?? 0) - (a.card.progress?.errors ?? 0)).slice(0, 8),
  }
}
