export const icons = ['folder', 'finance', 'economics', 'language', 'math', 'book', 'science', 'target',
  'macro', 'bank', 'accounting', 'tax', 'probability', 'statistics', 'law', 'management'] as const
export const themes = ['system', 'light', 'dark'] as const
export const modes = ['review', 'hard', 'new', 'all'] as const
export const counts = [10, 20, 50, 'all'] as const
export const modeLabels = {
  review: 'Обычное повторение', hard: 'Только сложные', new: 'Новые карточки', all: 'Все карточки',
} as const
export type LibraryIcon = typeof icons[number]
export type Theme = typeof themes[number]
export type Mode = typeof modes[number]
export type Count = typeof counts[number]
export type Preferences = { theme: Theme; haptic: boolean; mode: Mode; count: Count; reverse: boolean; randomOrder: boolean; tourSeen: boolean }
export type Progress = {
  attempts: number; correct: number; errors: number; level: number; streak: number; last: number; due: number
}
export type CardFields = { question: string; answer: string; alternatives: string[]; note: string }
export type Card = CardFields & { id: string; progress?: Progress }
export type Library = { id: string; name: string; description: string; icon: LibraryIcon; updatedAt: number; cards: Card[]; demo?: string }
export type Activity = { attempts: number; correct: number }
export type History = Activity & { sessions: number; chain: number; lastDay: string; days: Record<string, Activity> }
export type AppData = { schema: 2; libraries: Library[]; settings: Preferences; history: History }

export const limits = { name: 90, description: 400, question: 500, answer: 1000, note: 1000, alternatives: 12, rows: 5000, file: 4 * 1024 * 1024, archive: 8 * 1024 * 1024 }
export const defaults: Preferences = { theme: 'system', haptic: true, mode: 'review', count: 20, reverse: false, randomOrder: true, tourSeen: false }
export const emptyHistory = (): History => ({ attempts: 0, correct: 0, sessions: 0, chain: 0, lastDay: '', days: {} })
export const initialData = (): AppData => ({ schema: 2, libraries: [], settings: { ...defaults }, history: emptyHistory() })
export const makeCard = (fields: CardFields): Card => ({ ...fields, id: crypto.randomUUID() })
export const makeLibrary = (fields: Pick<Library, 'name' | 'icon' | 'description'>): Library => ({
  ...fields, id: crypto.randomUUID(), updatedAt: Date.now(), cards: [],
})
export const replaceLibrary = (data: AppData, library: Library): AppData => ({
  ...data,
  libraries: data.libraries.map(current => current.id === library.id ? { ...library, updatedAt: Date.now() } : current),
})
export const learned = (card: Card) => (card.progress?.level ?? 0) > 0
export const percent = (part: number, total: number) => total ? Math.round(part / total * 100) : 0
