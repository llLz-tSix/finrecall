import { describe, expect, it } from 'vitest'
import { deserialize, makeArchive, makeLibraryFile, readArchive, readLibraryFile, serialize } from '../src/archive'
import { initialData, makeLibrary } from '../src/model'
import { ConflictError, maxBlocks, maxKeys, maxValue, Repository, root, splitSnapshot, type KeyValue } from '../src/storage'

class Memory implements KeyValue {
  map = new Map<string, string>()
  failBlock = false
  failRemove = false
  lateRoot = ''
  lostResponse = false
  deferRoot = false
  async keys() { return [...this.map.keys()] }
  async get(key: string) { return this.map.get(key) ?? '' }
  async getMany(keys: string[]) { return Object.fromEntries(keys.map(key => [key, this.map.get(key) ?? ''])) }
  async set(key: string, value: string) {
    if (key !== root && this.failBlock) throw new Error('SDK write failure')
    if (key.length > 128 || Buffer.byteLength(value, 'utf8') > maxValue || (!this.map.has(key) && this.map.size >= maxKeys)) throw new Error('SDK limit')
    if (key === root && this.deferRoot) { this.lateRoot = value; throw new Error('SDK timeout') }
    this.map.set(key, value)
    if (key === root && this.lostResponse) throw new Error('SDK timeout')
  }
  async remove(keys: string[]) {
    if (this.failRemove) throw new Error('SDK remove failure')
    keys.forEach(key => this.map.delete(key))
  }
}

const withLibrary = (name = 'Микроэкономика') => {
  const state = initialData()
  state.libraries.push(makeLibrary({ name, icon: 'folder', description: '' }))
  return state
}

describe('Схема и архив', () => {
  it('разделяет летлиб и архив и читает старый экспорт без прогресса', () => {
    const data = withLibrary()
    const library = data.libraries[0]
    const fields = { question: 'a', answer: 'b', alternatives: ['c'], note: 'd' }
    library.cards.push({ ...fields, id: 'secret', progress: { attempts: 1, correct: 1, errors: 0, last: 1, level: 1, streak: 1, due: 2 } })
    const shared = makeLibraryFile(library)
    expect(shared).not.toContain('secret')
    expect(shared).not.toContain('progress')
    expect(readLibraryFile(shared).cards).toEqual([fields])
    expect(readLibraryFile(JSON.stringify({ format: 'finrecall-library', schema: 2, library })).cards).toEqual([fields])
    expect(() => readLibraryFile(makeArchive(data))).toThrow('отдельного летлиба')
    expect(() => readArchive(shared)).toThrow()
    expect(() => readLibraryFile(shared.replace('"schema": 3', '"schema": 99'))).toThrow('версия')
    expect(() => readLibraryFile(shared.replace('"answer": "b"', '"answer": 2'))).toThrow('данные')
  })
  it('добавляет настройки порядка и обзора в прежнюю схему и сохраняет выбор', () => {
    const data = initialData()
    const { randomOrder: _order, tourSeen: _tour, ...previous } = data.settings
    expect(deserialize({ ...data, settings: previous }).settings).toMatchObject({ randomOrder: true, tourSeen: false })
    data.settings.randomOrder = false
    data.settings.tourSeen = true
    expect(deserialize(JSON.parse(serialize(data))).settings).toMatchObject({ randomOrder: false, tourSeen: true })
  })
  it('сериализует и восстанавливает пользовательские данные', () => {
    const data = withLibrary('金融 📚 <i>')
    expect(deserialize(JSON.parse(serialize(data)))).toEqual(data)
    expect(readArchive(makeArchive(data))).toEqual(data)
  })
  it('отклоняет слишком новую схему, некорректные поля и дубли ID', () => {
    const current = withLibrary()
    expect(() => deserialize({ ...current, schema: 3 })).toThrow()
    expect(() => deserialize({ ...current, libraries: [...current.libraries, ...current.libraries] })).toThrow()
    expect(() => readArchive('{"format":"wrong"}')).toThrow()
    expect(() => deserialize({ ...current, settings: { ...current.settings, haptic: 'yes' } })).toThrow()
  })
  it('переносит ранний JSON с прежней схемой и дополняет новые поля', () => {
    const data = withLibrary()
    const legacy = { schema: 1, settings: { theme: 'dark', haptic: false }, libraries: [
      { id: 'lib', name: 'Термины', updatedAt: 7, cards: [{ id: 'card', question: 'Вопрос', answer: 'Ответ' }] },
    ], history: data.history }
    expect(deserialize(legacy)).toMatchObject({
      schema: 2, settings: { theme: 'dark', haptic: false, count: 20, reverse: false, mode: 'review' },
      libraries: [{ icon: 'folder', description: '', cards: [{ alternatives: [], note: '' }] }],
    })
  })
})

describe('Хранение', () => {
  it('делит данные по разрешённому размеру и сохраняет Unicode', () => {
    const text = 'a'.repeat(3999) + '🪶'.repeat(2600) + 'ёж'.repeat(2000) + '金'.repeat(400)
    const blocks = splitSnapshot(text)
    expect(blocks.length).toBeGreaterThan(2)
    expect(blocks.every(block => Buffer.byteLength(block, 'utf8') <= 4000)).toBe(true)
    expect(blocks.join('')).toBe(text)
    expect(blocks[1].startsWith('🪶')).toBe(true)
  })
  it('читает снимок со старыми границами и сохраняет его в блоках UTF-8', async () => {
    const adapter = new Memory()
    const data = withLibrary()
    const fields = { question: 'Термин', answer: 'ё'.repeat(900), alternatives: [], note: '🔖'.repeat(220) }
    data.libraries[0].cards.push({ ...fields, id: 'one' }, { ...fields, id: 'two' })
    const version = Date.now() + '-' + crypto.randomUUID()
    const old = splitSnapshot(serialize(data), 'utf16')
    expect(old).toHaveLength(1)
    expect(Buffer.byteLength(old[0], 'utf8')).toBeGreaterThan(maxValue)
    adapter.map.set(root, JSON.stringify({ version, count: old.length }))
    adapter.map.set('finrecall_v_' + version + '_0', old[0])
    const repo = new Repository(adapter)
    expect(await repo.load()).toEqual(data)
    await repo.save(data)
    expect(await new Repository(adapter).load()).toEqual(data)
    expect([...adapter.map.values()].every(value => Buffer.byteLength(value, 'utf8') <= maxValue)).toBe(true)
  })
  it('отклоняет слишком много блоков до записи', () => {
    expect(() => splitSnapshot('a'.repeat(maxBlocks * 4000 + 1))).toThrow('лимит')
  })
  it('учитывает уже занятые ключи и не изменяет предыдущее состояние', async () => {
    const adapter = new Memory()
    for (let i = 0; i < maxKeys - 1; i++) adapter.map.set('other_' + i, 'reserved')
    const repo = new Repository(adapter)
    await repo.load()
    await expect(repo.save(withLibrary())).rejects.toThrow('места')
    expect(await adapter.get(root)).toBe('')
    expect(adapter.map.size).toBe(maxKeys - 1)
  })
  it('сериализует записи и очищает предыдущую версию', async () => {
    const adapter = new Memory()
    const repo = new Repository(adapter)
    await repo.load()
    await Promise.all([repo.save(withLibrary('Первая')), repo.save(withLibrary('Вторая'))])
    expect(adapter.map.size).toBe(2)
    expect((await new Repository(adapter).load()).libraries[0].name).toBe('Вторая')
  })
  it('при ошибке записи блока сохраняет предыдущую версию и позволяет повторить', async () => {
    const adapter = new Memory()
    const repo = new Repository(adapter)
    await repo.load()
    const initial = withLibrary()
    await repo.save(initial)
    adapter.failBlock = true
    await expect(repo.save(withLibrary('Новая'))).rejects.toThrow('SDK write failure')
    expect(await new Repository(adapter).load()).toEqual(initial)
    expect(adapter.map.size).toBe(2)
    adapter.failBlock = false
    await repo.save(withLibrary('Новая'))
    expect((await repo.load()).libraries[0].name).toBe('Новая')
  })
  it('обнаруживает изменение с другого клиента до перезаписи', async () => {
    const adapter = new Memory()
    const first = new Repository(adapter)
    const second = new Repository(adapter)
    await first.load()
    await second.load()
    await first.save(withLibrary('Первая'))
    await expect(second.save(withLibrary('Вторая'))).rejects.toBeInstanceOf(ConflictError)
    expect((await second.load()).libraries[0].name).toBe('Первая')
  })
  it('при потере ответа подтверждает опубликованное состояние повторным чтением', async () => {
    const adapter = new Memory()
    const repo = new Repository(adapter)
    await repo.load()
    adapter.lostResponse = true
    await repo.save(withLibrary())
    expect((await repo.load()).libraries[0].name).toBe('Микроэкономика')
  })
  it('сохраняет блоки для записи индекса, которая могла завершиться с опозданием', async () => {
    const adapter = new Memory()
    const repo = new Repository(adapter)
    await repo.load()
    await repo.save(withLibrary('До'))
    adapter.deferRoot = true
    await expect(repo.save(withLibrary('После'))).rejects.toBeInstanceOf(ConflictError)
    expect((await new Repository(adapter).load()).libraries[0].name).toBe('До')
    adapter.map.set(root, adapter.lateRoot)
    expect((await new Repository(adapter).load()).libraries[0].name).toBe('После')
  })
  it('удаляет личные блоки, оставляет чужие ключи и блокирует устаревшие записи', async () => {
    const adapter = new Memory()
    adapter.map.set('other_key', 'reserved')
    const repo = new Repository(adapter)
    const second = new Repository(adapter)
    await repo.load()
    await repo.save(withLibrary())
    await second.load()
    await repo.erase()
    expect(await repo.load()).toEqual(initialData())
    expect(await adapter.keys()).toEqual(['other_key', root])
    await expect(second.save(withLibrary())).rejects.toBeInstanceOf(ConflictError)
  })
  it('сообщает об ошибке очистки и завершает удаление при повторе', async () => {
    const adapter = new Memory()
    const repo = new Repository(adapter)
    await repo.load()
    await repo.save(withLibrary())
    adapter.failRemove = true
    await expect(repo.erase()).rejects.toThrow('не подтвердило удаление')
    expect(await repo.load()).toEqual(initialData())
    adapter.failRemove = false
    await repo.erase()
    expect(await adapter.keys()).toEqual([root])
  })
})
