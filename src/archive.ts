import { counts, defaults, emptyHistory, icons, limits, modes, themes, type AppData } from './model'

function invalid(): never { throw new Error('Архив повреждён или имеет неподдерживаемый формат.') }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid()
  return value as Record<string, unknown>
}
function string(value: unknown, max: number, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) invalid()
  return value
}
function integer(value: unknown, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max) invalid()
  return value
}
function bool(value: unknown) {
  if (typeof value !== 'boolean') invalid()
  return value
}
function list(value: unknown, max = Number.MAX_SAFE_INTEGER): unknown[] {
  if (!Array.isArray(value) || value.length > max) invalid()
  return value
}
function choice<T>(value: unknown, options: readonly T[]): T {
  const match = options.find(option => option === value)
  if (match === undefined) invalid()
  return match
}
function identifier(value: unknown, used: Set<string>) {
  const id = string(value, 128, true)
  if (used.has(id)) invalid()
  used.add(id)
  return id
}
function activity(value: unknown) {
  const item = record(value)
  const attempts = integer(item.attempts)
  return { attempts, correct: integer(item.correct, attempts) }
}
function calendarDay(value: unknown) {
  const day = string(value, 10)
  const date = new Date(day + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) invalid()
  return day
}

export function deserialize(value: unknown): AppData {
  const source = record(value)
  const migrating = source.schema === 1
  if (!migrating && source.schema !== 2) throw new Error('Эта версия данных FinRecall не поддерживается.')
  const settings = { ...(migrating ? defaults : {}), ...record(source.settings ?? (migrating ? {} : null)) } as Record<string, unknown>
  const history = record(source.history ?? (migrating ? emptyHistory() : null))
  const days = Object.fromEntries(Object.entries(record(history.days)).map(([day, item]) => [calendarDay(day), activity(item)])
    .sort(([a], [b]) => String(a).localeCompare(String(b))).slice(-30))
  const libraryIds = new Set<string>()
  const maxDate = 8_640_000_000_000_000
  return {
    schema: 2,
    settings: {
      theme: choice(settings.theme, themes), haptic: bool(settings.haptic),
      mode: choice(settings.mode, modes), count: choice(settings.count, counts), reverse: bool(settings.reverse),
    },
    history: {
      ...activity(history), sessions: integer(history.sessions), days,
      chain: integer(history.chain ?? (migrating ? Number(Boolean(history.lastDay)) : undefined)),
      lastDay: history.lastDay === '' ? '' : calendarDay(history.lastDay),
    },
    libraries: list(source.libraries).map(value => {
      const library = record(value)
      const cardIds = new Set<string>()
      return {
        id: identifier(library.id, libraryIds), name: string(library.name, limits.name, true),
        description: string(library.description ?? (migrating ? '' : undefined), limits.description),
        icon: choice(library.icon ?? (migrating ? 'folder' : undefined), icons), updatedAt: integer(library.updatedAt, maxDate),
        ...(library.demo === undefined ? {} : { demo: string(library.demo, 128, true) }),
        cards: list(library.cards).map(value => {
          const card = record(value)
          const fields = {
            id: identifier(card.id, cardIds), question: string(card.question, limits.question, true),
            answer: string(card.answer, limits.answer, true), note: string(card.note ?? (migrating ? '' : undefined), limits.note),
            alternatives: list(card.alternatives ?? (migrating ? [] : undefined), limits.alternatives).map(value => string(value, limits.answer, true)),
          }
          if (card.progress === undefined) return fields
          const progress = record(card.progress)
          const stats = activity(progress)
          const errors = integer(progress.errors, stats.attempts)
          if (errors + stats.correct !== stats.attempts) invalid()
          return { ...fields, progress: { ...stats, errors, level: integer(progress.level, 5),
            streak: integer(progress.streak, stats.correct), last: integer(progress.last, maxDate), due: integer(progress.due, maxDate) } }
        }),
      }
    }),
  }
}
export const serialize = (data: AppData) => JSON.stringify(deserialize(data))
export const makeArchive = (data: AppData) => JSON.stringify({ format: 'finrecall', data }, null, 2)
export function readArchive(text: string) {
  const value = record(JSON.parse(text.replace(/^\uFEFF/, '')))
  if (value.format !== 'finrecall') invalid()
  return deserialize(value.data)
}
