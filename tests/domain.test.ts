import { describe, expect, it } from 'vitest'
import { applyImport, csvRows, decodeText, guessMapping, previewRows, textRows } from '../src/imports'
import { initialData, learned, makeCard } from '../src/model'
import { activityCalendar, activitySeries, advanceProgress, answerOptions, checkAnswer, newRun, promptFor, getStats, recordActivity, recordAttempt, selectCards } from '../src/training'
import { copyDemo, demoLibraries } from '../src/demo'

const card = (question: string, answer = 'ответ', alternatives: string[] = []) => makeCard({ question, answer, alternatives, note: '' })

describe('Каталог летлибов', () => {
  it('содержит 12 тематических подборок с 20 уникальными карточками в каждой', () => {
    expect(demoLibraries).toHaveLength(12)
    expect(new Set(demoLibraries.map(demo => demo.id)).size).toBe(12)
    expect(new Set(demoLibraries.map(demo => demo.icon)).size).toBe(12)
    for (const demo of demoLibraries) {
      expect(demo.description.trim()).not.toBe('')
      expect(demo.cards).toHaveLength(20)
      expect(new Set(demo.cards.map(([question]) => question)).size).toBe(20)
      for (const fields of demo.cards) expect(fields.every(field => !!field?.trim())).toBe(true)
    }
    const first = copyDemo(demoLibraries[0])
    const second = copyDemo(demoLibraries[0])
    expect(first.cards[0].id).not.toBe(second.cards[0].id)
    expect(first.cards.every(item => !item.progress)).toBe(true)
    expect(first.cards.map(item => item.answer)).toEqual(second.cards.map(item => item.answer))
  })
})

describe('Проверка ответов', () => {
  it('нормализует Unicode, пробелы, кавычки, регистр и ё', () => {
    expect(checkAnswer('  «СЧЁТ   на оплату!» ', ['счет на оплату'])).toBe('correct')
    expect(checkAnswer('ｈｅｌｌｏ', ['hello'])).toBe('correct')
    expect(checkAnswer('cafe\u0301', ['Café'])).toBe('correct')
  })
  it('принимает альтернативы и задаёт один однозначный вопрос при обратной тренировке', () => {
    const item = card('Nevertheless', 'Тем не менее', ['Однако'])
    expect(checkAnswer('однако', answerOptions(item, false))).toBe('correct')
    expect(promptFor(item, true)).toBe('Тем не менее')
    expect(answerOptions(item, true)).toEqual(['Nevertheless'])
  })
  it('не принимает близкие короткие слова и числовые ошибки', () => {
    expect(checkAnswer('кот', ['кит'])).toBe('wrong')
    expect(checkAnswer('', ['да'])).toBe('wrong')
    expect(checkAnswer('  1 000 ', ['1 000'])).toBe('correct')
    expect(checkAnswer('42.', ['42'])).toBe('correct')
    expect(checkAnswer('-42', ['42'])).toBe('wrong')
    expect(checkAnswer('0.5', ['0.05'])).toBe('wrong')
  })
  it('сохраняет формулы, скобки и операторы', () => {
    expect(checkAnswer('f(x) = x + 1', ['f(x)=x+1'])).toBe('correct')
    expect(checkAnswer('2(x+1)', ['2x+1'])).toBe('wrong')
    expect(checkAnswer('x−1', ['x-1'])).toBe('correct')
    expect(checkAnswer('x/2', ['x*2'])).toBe('wrong')
    expect(checkAnswer('x²', ['x^2'])).toBe('correct')
    expect(checkAnswer('x²', ['x2'])).toBe('wrong')
  })
  it('отличает отрицание и предлагает ручную оценку похожего определения', () => {
    const expected = 'устойчивый рост общего уровня цен в экономике'
    expect(checkAnswer('устойчивый рост общего уровня цен в рыночной экономике', [expected])).toBe('close')
    expect(checkAnswer('не устойчивый рост общего уровня цен в экономике', [expected])).toBe('wrong')
    expect(checkAnswer('продолжительное снижение общего уровня цен', [expected])).toBe('wrong')
    expect(checkAnswer('the liability does not increase after the event', ['the liability does increase after the event'])).toBe('wrong')
  })
})

describe('Повторение и статистика', () => {
  it('выводит фактическую активность за 7 и 30 дней и выравнивает календарь по неделям', () => {
    const now = new Date(2026, 11, 2, 12)
    const data = initialData()
    data.history = recordActivity(data.history, false, new Date(2026, 10, 4, 12))
    data.history = recordActivity(data.history, true, now)
    expect(activitySeries(data.history, now, 7).reduce((sum, day) => sum + day.count, 0)).toBe(1)
    const calendar = activityCalendar(data.history, now)
    expect(calendar.length % 7).toBe(0)
    expect(calendar.filter(Boolean)).toHaveLength(30)
    expect(calendar.filter(day => day?.count)).toHaveLength(2)
    expect(calendar.findIndex(item => item?.day === '2026-12-02') % 7).toBe(2)
  })
  it('повышает уровень по интервалам 1, 3, 7, 14 и 30 дней и понижает при ошибке', () => {
    const time = 1760000000000
    const day = 86400000
    let progress = advanceProgress(undefined, true, time)
    expect(progress.due).toBe(time + day)
    for (const interval of [3, 7, 14, 30, 30]) {
      progress = advanceProgress(progress, true, time)
      expect(progress.due - time).toBe(interval * day)
    }
    const error = advanceProgress(progress, false, time)
    expect(error).toMatchObject({ level: 4, due: time, streak: 0, attempts: 7, errors: 1 })
    expect(learned({ ...card('A'), progress: error })).toBe(true)
  })
  it('различает режимы и приоритет просроченных сложных карточек', () => {
    const now = 1760000000000
    const recent = { ...card('A'), progress: advanceProgress(undefined, true, now) }
    const mistake = { ...card('B'), progress: advanceProgress(undefined, false, now) }
    const unseen = card('C')
    const all = [recent, unseen, mistake]
    expect(selectCards(all, 'review', 20, { now })).toEqual([mistake, unseen])
    expect(selectCards(all, 'hard', 10, { now })).toEqual([mistake])
    expect(selectCards(all, 'new', 10, { now })).toEqual([unseen])
    expect(selectCards(all, 'all', 'all', { now })).toHaveLength(3)
  })
  it('вставляет одну повторную попытку через две карточки', () => {
    const cards = ['A', 'B', 'C', 'D'].map(name => card(name))
    let run = recordAttempt(newRun(cards, false), false)
    expect(run.queue).toEqual([cards[0].id, cards[1].id, cards[2].id, cards[0].id, cards[3].id])
    run = recordAttempt({ ...run, position: 3 }, false)
    expect(run.queue).toHaveLength(5)
    expect(run.attempts.map(item => item.retry)).toEqual([false, true])
  })
  it('перемешивает внутри приоритетов и сохраняет порядок исходного списка при отключении', () => {
    const now = 1760000000000
    const difficult = { ...card('A'), progress: advanceProgress(undefined, false, now) }
    const expired = { ...card('B'), progress: advanceProgress(undefined, true, now - 172800000) }
    const newCards = ['C', 'D', 'E'].map(question => card(question))
    const library = [newCards[0], expired, ...newCards.slice(1), difficult]
    const first = selectCards(library, 'all', 'all', { now, random: () => 0 })
    const second = selectCards(library, 'all', 'all', { now, random: () => 0.99 })
    expect(first.slice(0, 2)).toEqual([difficult, expired])
    expect(second.slice(0, 2)).toEqual([difficult, expired])
    expect(first.slice(2)).not.toEqual(second.slice(2))
    expect(new Set(first).size).toBe(library.length)
    expect(selectCards(library, 'all', 10, { now, randomOrder: false })).toEqual(library)
    expect(selectCards(library, 'new', 'all', { now, randomOrder: false })).toEqual(newCards)
    expect(selectCards(library, 'review', 'all', { now, randomOrder: false })).toEqual(library)
    expect(selectCards(library, 'hard', 'all', { now, randomOrder: false })).toEqual([difficult])
  })
  it('считает точность, дни подряд, срок повторения и хранит максимум 30 дней', () => {
    const data = initialData()
    const time = new Date(2026, 9, 1, 12)
    for (let i = 0; i < 32; i++) {
      data.history = recordActivity(data.history, i % 2 === 0, time)
      time.setDate(time.getDate() + 1)
    }
    data.libraries = [{ id: 'one', name: 'Термины', description: '', icon: 'folder', updatedAt: 0, cards: [
      { ...card('A'), progress: advanceProgress(undefined, true, time.getTime() - 172800000) },
      { ...card('B'), progress: advanceProgress(undefined, false, time.getTime()) }, card('C'),
    ] }]
    expect(Object.keys(data.history.days)).toHaveLength(30)
    expect(getStats(data, time)).toMatchObject({ total: 3, learned: 1, due: 2, accuracy: 50, streak: 32, attempts: 32 })
    time.setDate(time.getDate() + 1)
    expect(getStats(data, time).streak).toBe(0)
  })
})

describe('Импорт', () => {
  it('сохраняет дефисы и поддерживает все текстовые разделители', () => {
    expect(textRows('Штаб-квартира — головной офис\nИнфляция - рост цен\nСпрос\tDemand\nЛиквидность; Liquidity\n')).toEqual([
      ['Штаб-квартира', 'головной офис'], ['Инфляция', 'рост цен'], ['Спрос', 'Demand'], ['Ликвидность', 'Liquidity'],
    ])
  })
  it('понимает кавычки, переносы, разделители и порядок столбцов CSV', () => {
    const data = csvRows('Примечание;Ответ;Вопрос\r\n"строка 1\nстрока 2";"Смысл; с ""кавычками""";Термин')
    const map = guessMapping(data)
    expect(map).toMatchObject({ header: true, question: 2, answer: 1, note: 0 })
    expect(previewRows(data, map, []).preview[0].fields).toMatchObject({ question: 'Термин', answer: 'Смысл; с "кавычками"', note: 'строка 1\nстрока 2' })
    expect(csvRows('term,definition\nWord,Meaning')).toHaveLength(2)
    expect(() => csvRows('a;b\n"незакрыто;поле')).toThrow()
  })
  it('обнаруживает дубликаты внутри файла и летлиба и не меняет исходный массив', () => {
    const existing = card('Счёт', 'Старый')
    const rows = textRows('счет — Новый\nСпрос — Demand\nспрос — Search\nНекорректная строка')
    const { counts, preview } = previewRows(rows, guessMapping(rows), [existing])
    expect(counts).toEqual({ new: 1, duplicate: 2, invalid: 1 })
    expect(applyImport([existing], preview, false).map(item => item.answer)).toEqual(['Старый', 'Demand'])
    const updated = applyImport([existing], preview, true)
    expect(updated.map(item => item.answer)).toEqual(['Новый', 'Search'])
    expect(updated[0].id).toBe(existing.id)
    expect(existing.answer).toBe('Старый')
  })
  it('обрабатывает BOM и сообщает о повреждённой кодировке', () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x10, 4]).buffer)).toBe('А')
    expect(() => decodeText(new Uint8Array([0xff, 0x77, 0x80]).buffer)).toThrow('UTF-8')
    expect(() => decodeText(new Uint8Array([0x61, 0, 0x62]).buffer)).toThrow()
  })
})
