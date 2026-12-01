import { localStorageAdapter, type KeyValue } from './storage'

type Callback<T> = (error: string | Error | null, data: T) => void
type Insets = Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>
interface Cloud {
  getKeys?: (callback: Callback<string[]>) => void
  getItem?: (key: string, callback: Callback<string | undefined>) => void
  getItems?: (keys: string[], callback: Callback<Record<string, string>>) => void
  setItem?: (key: string, value: string, callback: Callback<boolean>) => void
  removeItems?: (keys: string[], callback: Callback<boolean>) => void
}
interface TelegramApp {
  initData?: string
  initDataUnsafe?: { user?: { first_name?: string } }
  platform?: string
  isVersionAtLeast?: (version: string) => boolean
  ready?: () => void
  expand?: () => void
  colorScheme?: 'dark' | 'light'
  themeParams?: { bg_color?: string }
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  viewportHeight?: number
  viewportStableHeight?: number
  safeAreaInset?: Insets
  contentSafeAreaInset?: Insets
  enableClosingConfirmation?: () => void
  disableClosingConfirmation?: () => void
  onEvent?: (event: string, fn: () => void) => void
  offEvent?: (event: string, fn: () => void) => void
  BackButton?: { show?: () => void; hide?: () => void; onClick?: (fn: () => void) => void; offClick?: (fn: () => void) => void }
  HapticFeedback?: {
    notificationOccurred?: (type: 'success' | 'warning' | 'error') => void
    impactOccurred?: (style: 'light') => void
    selectionChanged?: () => void
  }
  CloudStorage?: Cloud
}
declare global { interface Window { Telegram?: { WebApp?: TelegramApp } } }

const sdk = window.Telegram?.WebApp
export const telegram = sdk && (sdk.initData || (sdk.platform && sdk.platform !== 'unknown')) ? sdk : undefined
export const isTelegramLaunch = Boolean(telegram || /(?:^|[#&])tgWebApp(?:Data|Platform)=/.test(window.location.hash))
export const telegramName = telegram?.initDataUnsafe?.user?.first_name
export const supported = (version: string) => telegram?.isVersionAtLeast?.(version) ?? false

function request<T>(invoke: (callback: Callback<T>) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const error = () => new Error('Telegram CloudStorage не подтвердил операцию. Проверьте соединение и повторите.')
    const timer = window.setTimeout(() => reject(error()), 15_000)
    try {
      invoke((failure, result) => {
        window.clearTimeout(timer)
        if (failure || result === undefined || result === false) reject(error())
        else resolve(result)
      })
    } catch {
      window.clearTimeout(timer)
      reject(error())
    }
  })
}
export function storageAdapter(): KeyValue {
  if (!isTelegramLaunch) {
    try { return localStorageAdapter(window.localStorage) }
    catch { throw new Error('В этом браузере недоступно локальное хранилище.') }
  }
  if (!telegram) throw new Error('SDK Telegram не загрузился. Проверьте соединение и откройте приложение снова.')
  const cloud = telegram.CloudStorage
  if (!supported('6.9') || !cloud?.getKeys || !cloud.getItem || !cloud.getItems || !cloud.setItem || !cloud.removeItems) {
    throw new Error('Эта версия Telegram не поддерживает CloudStorage. Обновите Telegram и откройте приложение снова.')
  }
  return {
    keys: () => request(callback => cloud.getKeys!(callback)),
    get: key => request(callback => cloud.getItem!(key, (error, value) => callback(error, value ?? ''))),
    getMany: keys => request(callback => cloud.getItems!(keys, callback)),
    async set(key, value) { await request<boolean>(callback => cloud.setItem!(key, value, callback)) },
    async remove(keys) {
      for (let i = 0; i < keys.length; i += 64) {
        await request<boolean>(callback => cloud.removeItems!(keys.slice(i, i + 64), callback))
      }
    },
  }
}

export function syncViewport() {
  const style = document.documentElement.style
  const viewport = window.visualViewport
  const height = Math.min(viewport?.height ?? window.innerHeight, telegram?.viewportHeight || Infinity)
  style.setProperty('--app-height', Math.round(height) + 'px')
  const baseline = telegram?.viewportStableHeight || window.innerHeight
  const keyboard = baseline - height > 100
  document.documentElement.classList.toggle('keyboard-open', keyboard)
  for (const side of ['top', 'left', 'bottom', 'right'] as const) {
    const inset = (telegram?.safeAreaInset?.[side] ?? 0) + (telegram?.contentSafeAreaInset?.[side] ?? 0)
    style.setProperty('--tg-' + side, inset + 'px')
  }
}

export function startTelegram() {
  telegram?.ready?.()
  telegram?.expand?.()
  syncViewport()
}
export function hapticFeedback(enabled: boolean, type: 'success' | 'warning' | 'error' | 'selection' | 'light') {
  if (!enabled || !supported('6.1')) return
  const native = telegram?.HapticFeedback
  if (type === 'selection') native?.selectionChanged?.()
  else if (type === 'light') native?.impactOccurred?.('light')
  else native?.notificationOccurred?.(type)
}
