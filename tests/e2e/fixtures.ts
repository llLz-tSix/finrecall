import { strToU8, zipSync } from 'fflate'
import type { Page } from '@playwright/test'

export const sdkURL = /^https:\/\/telegram\.org\/js\/telegram-web-app\.js/
export async function mockTelegram(page: Page, initial: Record<string, string> = {}) {
  const cloud = { ...initial }
  const calls: string[] = []
  let fail = false
  await page.exposeFunction('cloudIO', (action: string, arg?: string | string[], val?: string) => {
    calls.push(action)
    switch (action) {
      case 'keys': return { data: Object.keys(cloud) }
      case 'get': return { data: cloud[arg as string] }
      case 'many': return { data: Object.fromEntries((arg as string[]).map(key => [key, cloud[key] ?? ''])) }
      case 'set': {
        if (fail && arg !== 'finrecall_root') { fail = false; return { error: 'Ошибка записи' } }
        if (!/^[\w-]{1,128}$/.test(arg as string) || Buffer.byteLength(val!, 'utf8') > 4096) return { error: 'Лимит' }
        cloud[arg as string] = val!
        return { data: true }
      }
      case 'remove': for (const key of arg as string[]) delete cloud[key]; return { data: true }
      default: return { data: true }
    }
  })
  await page.route(sdkURL, route => route.fulfill({ contentType: 'text/javascript', body: `
    (() => {
      const wrappers = (action, ...args) => {
        const callback = args.pop();
        window.cloudIO(action, ...args).then(result => callback(result.error || null, result.data));
      };
      const listeners = new Map();
      const visual = window.mockTelegram = { ready: false, expanded: false, backVisible: false, confirm: false, haptics: [], selectionCount: 0, impacts: [] };
      window.Telegram = { WebApp: {
        platform: 'android', initData: 'fixture=1', initDataUnsafe: { user: { first_name: 'Ирина' } },
        isVersionAtLeast: () => true, colorScheme: 'dark', viewportHeight: 840, viewportStableHeight: 840,
        safeAreaInset: { top: 24, bottom: 8 }, contentSafeAreaInset: { top: 6, bottom: 3 },
        ready: () => { visual.ready = true; }, expand: () => { visual.expanded = true; },
        setBackgroundColor() {}, setHeaderColor() {},
        enableClosingConfirmation: () => { visual.confirm = true; }, disableClosingConfirmation: () => { visual.confirm = false; },
        onEvent: (event, fn) => listeners.set(event, fn), offEvent: (event, fn) => { if (listeners.get(event) === fn) listeners.delete(event); },
        BackButton: {
          show: () => { visual.backVisible = true; }, hide: () => { visual.backVisible = false; },
          onClick: fn => { visual.back = fn; }, offClick: fn => { if (visual.back === fn) visual.back = null; }
        },
        HapticFeedback: {
          notificationOccurred: type => visual.haptics.push(type),
          selectionChanged: () => { visual.selectionCount++; },
          impactOccurred: style => visual.impacts.push(style)
        },
        CloudStorage: {
          getKeys: (...args) => wrappers('keys', ...args), getItem: (...args) => wrappers('get', ...args),
          getItems: (...args) => wrappers('many', ...args), setItem: (...args) => wrappers('set', ...args),
          removeItems: (...args) => wrappers('remove', ...args)
        }
      }};
      visual.keyboard = height => { Telegram.WebApp.viewportHeight = height; listeners.get('viewportChanged')?.(); };
      visual.theme = theme => { Telegram.WebApp.colorScheme = theme; listeners.get('themeChanged')?.(); };
    })();
  ` }))
  return { cloud, calls, failNextWrite: () => { fail = true } }
}

export function sampleWorkbook() {
  const sheets = [
    { name: 'Пустой', rows: [] },
    { name: 'Термины', rows: [['Урок', 'Значение', 'Слово'], ['1', 'Валовый внутренний продукт', 'ВВП']] },
  ]
  const ss = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const xml = (content: string) => strToU8('<?xml version="1.0" encoding="UTF-8"?>' + content)
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>'),
    '_rels/.rels': xml('<Relationships xmlns="' + packageRelations + '"><Relationship Id="rId1" Type="' + office + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    'xl/workbook.xml': xml('<workbook xmlns="' + ss + '" xmlns:r="' + office + '"><sheets>' + sheets.map(({ name }, i) => '<sheet name="' + name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': xml('<Relationships xmlns="' + packageRelations + '">' + sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + office + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>'),
  }
  sheets.forEach(({ rows }, i) => {
    files['xl/worksheets/sheet' + (i + 1) + '.xml'] = xml('<worksheet xmlns="' + ss + '"><sheetData>'
      + rows.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((value, j) =>
        '<c r="' + String.fromCharCode(65 + j) + (i + 1) + '" t="inlineStr"><is><t>' + value + '</t></is></c>').join('') + '</row>').join('') + '</sheetData></worksheet>')
  })
  return Buffer.from(zipSync(files))
}
