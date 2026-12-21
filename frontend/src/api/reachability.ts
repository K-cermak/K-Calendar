import { ref } from 'vue'
import type { Middleware } from 'openapi-fetch'
import { FROM_CACHE_HEADER, GATEWAY_FAILURES } from '@/offline'
import { api } from './client'
import { queryClient } from './queryClient'

/**
 * Whether the server answered the last request. A phone with a network can still be cut off from
 * a self-hosted server, and then the app is as offline as without one (SPEC 12).
 */
export const serverReachable = ref(true)

const RETRY_MS = [2_000, 5_000, 10_000, 30_000]
let attempts = 0
let timer: ReturnType<typeof setTimeout> | undefined

function reached(): void {
  attempts = 0
  clearTimeout(timer)
  timer = undefined
  if (serverReachable.value) return
  serverReachable.value = true
  // What the app shows came from the cache.
  void queryClient.invalidateQueries()
}

function lost(): void {
  serverReachable.value = false
  if (timer !== undefined) return
  const delay = RETRY_MS[Math.min(attempts, RETRY_MS.length - 1)]
  attempts += 1
  timer = setTimeout(() => {
    timer = undefined
    void tryServer()
  }, delay)
}

// The service worker never answers the health check from its cache.
async function tryServer(): Promise<void> {
  await api.GET('/api/v1/health').catch(() => undefined)
}

function tryNow(): void {
  if (serverReachable.value) return
  clearTimeout(timer)
  timer = undefined
  void tryServer()
}

/** Tells from every API call whether the server can be reached. */
export const reachability = {
  onResponse({ response }) {
    if (response.headers.has(FROM_CACHE_HEADER) || GATEWAY_FAILURES.includes(response.status))
      lost()
    else reached()
  },
  onError({ error }) {
    // A request the app gave up on says nothing about the server.
    if (!(error instanceof DOMException && error.name === 'AbortError')) lost()
  },
} satisfies Middleware

/** Follows every API call to tell whether the server can be reached, and retries while not. */
export function watchServer(): void {
  api.use(reachability)
  window.addEventListener('online', tryNow)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tryNow()
  })
}
