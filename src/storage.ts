import { deserialize, serialize } from './archive'
import { initialData, type AppData } from './model'

type SnapshotEncoding = 'utf8' | 'utf16'

export interface KeyValue {
  snapshotEncoding?: SnapshotEncoding
  keys(): Promise<string[]>
  get(key: string): Promise<string>
  getMany(keys: string[]): Promise<Record<string, string>>
  set(key: string, value: string): Promise<void>
  remove(keys: string[]): Promise<void>
}

export const prefix = 'finrecall_'
export const root = prefix + 'root'
export const maxValue = 4096
export const maxKeys = 1024
export const maxBlocks = 480
const blockSize = 4000
const staleAfter = 24 * 60 * 60 * 1000
const writeWindow = 5 * 60 * 1000
type Manifest = { version: string; count: number }
export class ConflictError extends Error {
  constructor(message = 'Данные изменились в другом окне или на другом устройстве. Скачайте несохранённую копию и загрузите актуальное состояние.') { super(message) }
}

function inspect(text: string): Manifest | undefined {
  if (!text) return undefined
  const head = JSON.parse(text) as Partial<Manifest> | null
  if (!head || typeof head.version !== 'string' || !/^\d{13}-[\da-f-]{36}$/.test(head.version)
    || typeof head.count !== 'number' || !Number.isInteger(head.count) || head.count < 0 || head.count > maxBlocks)
    throw new Error('Повреждён индекс хранилища Letlib | FU.')
  return { version: head.version, count: head.count }
}
const blockPrefix = (head: Manifest) => prefix + 'v_' + head.version + '_'
const blockKeys = (head: Manifest) => Array.from({ length: head.count }, (_, i) => blockPrefix(head) + i)

function utf8Width(character: string) {
  const point = character.codePointAt(0)!
  if (point <= 0x7f) return 1
  if (point <= 0x7ff) return 2
  return point <= 0xffff ? 3 : 4
}

export function splitSnapshot(value: string, encoding: SnapshotEncoding = 'utf8') {
  const blocks: string[] = []
  let current = ''
  let size = 0
  for (const character of value) {
    const width = encoding === 'utf16' ? character.length : utf8Width(character)
    if (size + width > blockSize) {
      blocks.push(current)
      current = ''
      size = 0
    }
    current += character
    size += width
  }
  if (current) blocks.push(current)
  if (blocks.length > maxBlocks) throw new Error('Превышен лимит хранилища Letlib | FU. Экспортируйте архив и уменьшите объём летлиба.')
  return blocks
}

export class Repository {
  private queue: Promise<unknown> = Promise.resolve()
  private revision: string | undefined
  constructor(private readonly kv: KeyValue) {}

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation)
    this.queue = next.catch(() => {})
    return next
  }

  load() {
    return this.enqueue(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = await this.kv.get(root)
        const head = inspect(before)
        const blocks = []
        if (head) {
          const keys = blockKeys(head)
          for (let i = 0; i < keys.length; i += 32) {
            const batch = keys.slice(i, i + 32)
            const values = await this.kv.getMany(batch)
            blocks.push(...batch.map(key => values[key]))
          }
        }
        if (await this.kv.get(root) !== before) continue
        if (blocks.some(block => !block || block.length > maxValue)) throw new Error('В хранилище отсутствует часть данных.')
        const data = blocks.length ? deserialize(JSON.parse(blocks.join(''))) : initialData()
        this.revision = before
        return data
      }
      throw new ConflictError()
    })
  }

  save(data: AppData) { return this.enqueue(() => this.commit(splitSnapshot(serialize(data), this.kv.snapshotEncoding), false)) }
  erase() { return this.enqueue(() => this.commit([], true)) }

  private async commit(blocks: string[], erase: boolean) {
    if (this.revision === undefined) throw new Error('Сначала загрузите данные.')
    const before = await this.kv.get(root)
    if (before !== this.revision) throw new ConflictError()
    const old = inspect(before)
    const started = Date.now()
    const next = { version: started + '-' + crypto.randomUUID(), count: blocks.length }
    const keys = blockKeys(next)
    const index = JSON.stringify(next)
    let listed = await this.kv.keys()
    // Only collect abandoned generations whose writers have exceeded their commit window.
    const orphaned = listed.filter(key => {
      const match = /^finrecall_v_(\d{13})-[\da-f-]{36}_\d+$/.exec(key)
      return match && started - Number(match[1]) > staleAfter && !(old && key.startsWith(blockPrefix(old)))
    })
    if (orphaned.length) {
      if (await this.kv.get(root) !== before) throw new ConflictError()
      try {
        await this.kv.remove(orphaned)
        const removed = new Set(orphaned)
        listed = listed.filter(key => !removed.has(key))
      } catch {
        listed = await this.kv.keys()
      }
    }
    if (listed.length + keys.length + Number(!listed.includes(root)) > maxKeys) {
      throw new Error('Недостаточно места в облаке для безопасного сохранения.')
    }
    let published = false
    try {
      for (let i = 0; i < keys.length; i += 8) {
        const results = await Promise.allSettled(keys.slice(i, i + 8).map((key, j) => this.kv.set(key, blocks[i + j])))
        const failure = results.find(item => item.status === 'rejected')
        if (failure?.status === 'rejected') throw failure.reason
      }
      if (Date.now() - started > writeWindow) throw new Error('Запись заняла слишком много времени. Повторите сохранение.')
      if (await this.kv.get(root) !== before) throw new ConflictError()
      published = true
      await this.kv.set(root, index).catch(() => {})
      // The write can succeed even when the SDK loses its response.
      const current = await this.kv.get(root).catch(() => undefined)
      if (current === undefined || current === before) {
        throw new ConflictError('Хранилище не подтвердило запись. Скачайте несохранённую копию и загрузите сохранённые данные.')
      }
      if (current !== index) throw new ConflictError()
      this.revision = index
    } catch (error) {
      try {
        if (!published && keys.length) await this.kv.remove(keys)
      } catch { /* Orphans are eligible for later collection. */ }
      throw error
    }

    const retired = erase ? listed.filter(key => key.startsWith(prefix + 'v_')) : old ? blockKeys(old) : []
    if (retired.length) {
      try {
        if (await this.kv.get(root) !== index) throw new ConflictError()
        await this.kv.remove(retired)
      } catch (error) {
        if (erase) throw new Error('Личный архив очищен, но облако не подтвердило удаление старых блоков. Повторите удаление.', { cause: error })
        // A later save collects retired generations if cleanup was interrupted.
      }
    }
  }
}

export function localStorageAdapter(storage: Storage): KeyValue {
  return {
    snapshotEncoding: 'utf16',
    async keys() { return Object.keys(storage).filter(key => key.startsWith(prefix)) },
    async get(key) { return storage.getItem(key) ?? '' },
    async getMany(keys) { return Object.fromEntries(keys.map(key => [key, storage.getItem(key) ?? ''])) },
    async set(key, value) {
      try { storage.setItem(key, value) }
      catch { throw new Error('Браузер не смог сохранить данные. Проверьте доступность и свободное место в локальном хранилище.') }
    },
    async remove(keys) { for (const key of keys) storage.removeItem(key) },
  }
}
