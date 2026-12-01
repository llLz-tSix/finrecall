import { unzipSync, strFromU8 } from 'fflate'
import readXlsxFile from 'read-excel-file/browser'
import { limits } from './model'

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  const sizeError = 'В книге слишком много данных. Оставьте до 5000 строк и 128 столбцов на листе.'
  try {
    const buffer = await file.arrayBuffer()
    let bytes = 0
    let entries = 0
    const worksheets = unzipSync(new Uint8Array(buffer), { filter: entry => {
      bytes += entry.originalSize
      if (bytes > 20 * 1024 * 1024 || ++entries > 250) throw new Error(sizeError)
      return /^xl\/worksheets\/[^/]+\.xml$/i.test(entry.name)
    } })
    for (const content of Object.values(worksheets)) {
      const xml = strFromU8(content)
      for (const match of xml.matchAll(/<c\b[^>]*\br=["']([A-Z]+)(\d+)["']/g)) {
        const col = [...match[1]].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0)
        if (col > 128 || Number(match[2]) > limits.rows + 1) throw new Error(sizeError)
      }
    }
    const workbook = await readXlsxFile(buffer, { parseNumber: value => value })
    const sheets = workbook.map(({ sheet, data }) => {
      if (data.length > limits.rows + 1 || data.some(row => row.length > 128)) throw new Error(sizeError)
      return { name: sheet, rows: data.map(row => row.map(cell => cell === null ? ''
        : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell))) }
    })
    self.postMessage({ sheets })
  } catch (error) {
    self.postMessage({ error: error instanceof Error && error.message === sizeError ? sizeError : 'Не удалось прочитать XLSX. Проверьте формат и целостность файла.' })
  }
}
