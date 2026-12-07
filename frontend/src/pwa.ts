import { registerSW } from 'virtual:pwa-register'
import { API_CACHE_NAME } from './offline'

const HOUR_MS = 60 * 60 * 1000
const LAST_USER_KEY = 'lastUserId'
const HINT_DISMISSED_KEY = 'installHintDismissed'

/**
 * Registers the service worker. A new version waits until the user asks for it through
 * onUpdate's reload, since reloading by itself could throw away what they are typing (SPEC 12).
 */
export function registerServiceWorker(onUpdate: (reload: () => Promise<void>) => void): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  const update = registerSW({
    onNeedRefresh: () =>
      onUpdate(() => {
        // The plugin reloads only a page that a worker already controlled when it loaded; a page
        // the very first worker took over (clientsClaim) would stay on the old version.
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
          once: true,
        })
        return update(true)
      }),
    onRegisteredSW: (_url, registration) => {
      if (!registration) return
      // An installed app can stay open for days; it looks for a new version now and then.
      const check = () => void registration.update().catch(() => undefined)
      setInterval(check, HOUR_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })
}

/** Cached API responses are personal data: they go on sign-out and when the user changes. */
export async function clearPersonalCaches(): Promise<void> {
  if (!('caches' in window)) return
  await caches.delete(API_CACHE_NAME).catch(() => false)
}

/** Notices a different account than last time, even across restarts, and drops its caches. */
export async function rememberUser(userId: number | null): Promise<void> {
  let last: string | null = null
  try {
    last = localStorage.getItem(LAST_USER_KEY)
    if (userId === null) localStorage.removeItem(LAST_USER_KEY)
    else localStorage.setItem(LAST_USER_KEY, String(userId))
  } catch {
    // Without storage the caches are still cleared on sign-out.
  }
  if (last !== null && userId !== null && last !== String(userId)) await clearPersonalCaches()
}

/**
 * Keeps --viewport-top and --viewport-height on the part of the page the on-screen keyboard leaves
 * free, and --viewport-bottom on the part below it, which iOS leaves in the layout under the
 * keyboard. A sheet stands on it, so a field near its end can still be scrolled into view.
 */
export function trackVisualViewport(): void {
  const viewport = window.visualViewport
  if (!viewport) return
  const root = document.documentElement
  const update = () => {
    root.style.setProperty('--viewport-top', `${viewport.offsetTop}px`)
    root.style.setProperty('--viewport-height', `${viewport.height}px`)
    const below = window.innerHeight - viewport.offsetTop - viewport.height
    root.style.setProperty('--viewport-bottom', `${Math.max(0, below)}px`)
  }
  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', update)
  update()
}

/** The app opened from the iOS Home Screen, which has no system back gesture. */
export function iosHomeScreenApp(): boolean {
  return 'standalone' in navigator && (navigator as { standalone?: boolean }).standalone === true
}

export function isIosSafariTab(): boolean {
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone =
    ('standalone' in navigator && (navigator as { standalone?: boolean }).standalone === true) ||
    matchMedia('(display-mode: standalone)').matches
  return ios && !standalone
}

/** Whether to ask an iOS Safari user to add the app to the Home Screen (SPEC 12). */
export function wantsInstallHint(): boolean {
  if (!isIosSafariTab()) return false
  try {
    return localStorage.getItem(HINT_DISMISSED_KEY) === null
  } catch {
    return true
  }
}

export function dismissInstallHint(): void {
  try {
    localStorage.setItem(HINT_DISMISSED_KEY, '1')
  } catch {
    // Without storage the hint simply comes back next time.
  }
}

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let installPrompt: InstallPrompt | null = null

/** Browsers that offer installing announce it once, early; the event is kept for the button. */
export function captureInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    installPrompt = event as InstallPrompt
  })
}

export function canInstall(): boolean {
  return installPrompt !== null
}

export async function install(): Promise<boolean> {
  if (!installPrompt) return false
  await installPrompt.prompt()
  const { outcome } = await installPrompt.userChoice
  installPrompt = null
  return outcome === 'accepted'
}

export function isInstalled(): boolean {
  return matchMedia('(display-mode: standalone)').matches
}
