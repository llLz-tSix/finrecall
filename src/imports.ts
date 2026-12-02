import { limits, makeCard, type Card, type CardFields } from './model'
import { normalize } from './training'

export type Mapping = { question: number; answer: number; alternatives: number; note: number; header: boolean }
export type Sheet = { name: string; rows: string[][] }
const separators = [';', ',', '\t']
const emptyTable = 'В файле нет строк с данными.'

export function textRows(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).filter(line => line.trim())
  if (lines.length > limits.rows) throw new Error('В одном импорте может быть не более 5000 строк.')
  return lines.map(line => {
    const cut = /[—;\t]|\s+[-–]\s+/.exec(line)
    if (!cut) return [line.trim()]
    return [line.slice(0, cut.index).trim(), line.slice(cut.index + cut[0].length).trim()]
  })
}

function delimited(text: string, separator: string, rowCap: number): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let closed = false
  const pushCell = () => {
    row.push(cell.trim())
    cell = ''
    closed = false
    if (row.length > 128) throw new Error('В таблице должно быть не больше 128 столбцов.')
  }
  for (let i = 0; i <= text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === undefined) throw new Error('Незакрытые кавычки в CSV.')
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (char === '"') { quoted = false; closed = true }
      else cell += char
    } else if (char === separator) {
      pushCell()
    } else if (char === undefined || char === '\n' || char === '\r') {
      pushCell()
      if (char === '\r' && text[i + 1] === '\n') i++
      if (row.some(Boolean)) rows.push(row)
      row = []
      if (rows.length >= rowCap) return rows
    } else if (char === '"' && !cell.trim() && !closed) {
      quoted = true
    } else if (!closed || !char.trim()) {
      cell += char
    } else {
      throw new Error('Некорректное поле в кавычках в CSV.')
    }
  }
  return rows
}
export function csvRows(source: string) {
  const text = source.replace(/^\uFEFF/, '')
  const declared = /^sep=([;,\t])\r?\n/i.exec(text)
  const input = declared ? text.slice(declared[0].length) : text
  const ranked = separators.map(separator => {
    try {
      const sample = delimited(input, separator, 15)
      const frequencies = new Map<number, number>()
      for (const row of sample) if (row.length > 1) frequencies.set(row.length, (frequencies.get(row.length) ?? 0) + 1)
      const score = Math.max(0, ...[...frequencies].map(([width, count]) => count * 100 + width / 10 - (sample.length - count) * 10))
      return { separator, score }
    } catch { return { separator, score: -1 } }
  }).sort((a, b) => b.score - a.score)
  if (!declared && ranked[0].score <= 0) throw new Error('В CSV нужны минимум два столбца. Проверьте разделители и кавычки.')
  const rows = delimited(input, declared?.[1] ?? ranked[0].separator, limits.rows + 2)
  if (rows.length > limits.rows + 1) throw new Error('В одном импорте может быть не более 5000 строк данных.')
  return rows
}

export function guessMapping(rows: string[][]): Mapping {
  const labels = (rows[0] ?? []).map(normalize)
  const question = labels.findIndex(value => /^(вопрос|термин|слово|question|term|word|front)$/u.test(value))
  const answer = labels.findIndex(value => /^(ответ|перевод|определение|answer|translation|definition|back)$/u.test(value))
  return {
    question: question < 0 ? 0 : question, answer: answer < 0 ? 1 : answer, header: question >= 0 && answer >= 0,
    alternatives: labels.findIndex(value => /^(варианты|альтернативы|alternatives)$/u.test(value)),
    note: labels.findIndex(value => /^(заметка|примечание|note)$/u.test(value)),
  }
}

export function decodeText(bytes: ArrayBuffer) {
  const raw = new Uint8Array(bytes)
  const name = raw[0] === 255 && raw[1] === 254 ? 'utf-16le'
    : raw[0] === 254 && raw[1] === 255 ? 'utf-16be' : 'utf-8'
  try {
    const text = new TextDecoder(name, { fatal: true }).decode(raw)
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)) throw new Error()
    return text
  } catch {
    throw new Error('Не удалось прочитать текст. Сохраните файл в UTF-8 или UTF-16 с BOM.')
  }
}

export async function readMaterials(file: File): Promise<{ sheets: Sheet[]; table: boolean }> {
  if (!file.size) throw new Error(emptyTable)
  if (file.size > limits.file) throw new Error('Файл больше 4 МБ. Разделите его на несколько частей.')
  const extension = file.name.split('.').at(-1)?.toLowerCase()
  if (!extension || !['txt', 'csv', 'xlsx'].includes(extension)) throw new Error('Поддерживаются только TXT, CSV и XLSX.')
  let sheets: Sheet[]
  if (extension === 'xlsx') {
    const worker = new Worker(new URL('./xlsx.worker.ts', import.meta.url), { type: 'module' })
    try {
      sheets = await new Promise<Sheet[]>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Чтение XLSX заняло слишком много времени. Уменьшите файл.')), 12_000)
        worker.onmessage = ({ data }: MessageEvent<{ sheets?: Sheet[]; error?: string }>) => {
          clearTimeout(timer)
          if (data.sheets) resolve(data.sheets)
          else reject(new Error(data.error ?? 'Не удалось прочитать XLSX.'))
        }
        worker.onerror = () => { clearTimeout(timer); reject(new Error('Не удалось обработать XLSX.')) }
        worker.postMessage(file)
      })
    } finally { worker.terminate() }
  } else {
    const text = decodeText(await file.arrayBuffer())
    if (!text.trim()) throw new Error(emptyTable)
    sheets = [{ name: file.name, rows: extension === 'csv' ? csvRows(text) : textRows(text) }]
  }
  if (!sheets.some(sheet => sheet.rows.some(row => row.some(Boolean)))) throw new Error(emptyTable)
  return { sheets, table: extension !== 'txt' }
}

export type PreviewRow = { index: number; fields: CardFields; kind: 'new' | 'duplicate' | 'invalid' }
export function previewRows(rows: string[][], columns: Mapping, cards: Card[]) {
  const known = new Set(cards.map(card => normalize(card.question)))
  const preview: PreviewRow[] = []
  const counts = { new: 0, duplicate: 0, invalid: 0 }
  rows.forEach((row, i) => {
    if ((columns.header && i === 0) || !row.some(Boolean)) return
    const question = row[columns.question]?.trim() ?? ''
    const answer = row[columns.answer]?.trim() ?? ''
    const alternatives = (row[columns.alternatives] ?? '').split(/\r?\n|\|/).map(value => value.trim()).filter(Boolean)
    const note = row[columns.note]?.trim() ?? ''
    const key = normalize(question)
    let kind: PreviewRow['kind'] = 'new'
    if (columns.question === columns.answer || !key || !answer || question.length > limits.question
      || answer.length > limits.answer || note.length > limits.note || alternatives.length > limits.alternatives
      || alternatives.some(value => value.length > limits.answer)) kind = 'invalid'
    else if (known.has(key)) kind = 'duplicate'
    else known.add(key)
    counts[kind]++
    preview.push({ index: i + 1, kind, fields: { question, answer, alternatives, note } })
  })
  return { preview, counts }
}

export function applyImport(cards: Card[], preview: PreviewRow[], update: boolean) {
  const result = [...cards]
  const positions = new Map<string, number>()
  cards.forEach((card, i) => {
    const key = normalize(card.question)
    if (!positions.has(key)) positions.set(key, i)
  })
  for (const { kind, fields } of preview) {
    if (kind === 'invalid') continue
    const key = normalize(fields.question)
    const index = positions.get(key)
    if (index === undefined) {
      positions.set(key, result.length)
      result.push(makeCard(fields))
    } else if (update) {
      result[index] = { ...result[index], ...fields }
    }
  }
  return result
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = file.name
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function canShareFile(file: File) {
  try { return typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true }
  catch { return false }
}

export function saveDownload(name: string, content: string, mime = 'application/json') {
  const file = new File([content], name, { type: mime })
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (appleMobile && canShareFile(file)) {
    void navigator.share({ files: [file] }).catch(error => {
      if (error?.name !== 'AbortError') downloadFile(file)
    })
  } else downloadFile(file)
}
