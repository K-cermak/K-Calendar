import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './client'
import { reachability, serverReachable } from './reachability'

vi.mock('./client', () => ({ api: { GET: vi.fn(), use: vi.fn() } }))

const respond = (status = 200, headers: Record<string, string> = {}) =>
  reachability.onResponse({ response: new Response(null, { status, headers }) } as never)
const fail = (error: unknown) => reachability.onError({ error } as never)
const tries = vi.mocked(api.GET)

describe('serverReachable', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    tries.mockReset()
  })
  afterEach(() => {
    respond()
    vi.useRealTimers()
  })

  it('is lost on an answer from the service worker’s cache, and back once the server answers', async () => {
    respond(200, { 'X-From-Cache': '1' })
    expect(serverReachable.value).toBe(false)
    tries.mockImplementation(() => Promise.resolve(respond()) as never)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(tries).toHaveBeenCalledWith('/api/v1/health')
    expect(serverReachable.value).toBe(true)
  })

  it('is lost without an answer and on a proxy’s gateway error, but not on the server’s own errors', () => {
    fail(new TypeError('Failed to fetch'))
    expect(serverReachable.value).toBe(false)
    respond(404)
    expect(serverReachable.value).toBe(true)
    respond(502)
    expect(serverReachable.value).toBe(false)
  })

  it('is kept when the app itself gives a request up', () => {
    fail(new DOMException('Aborted', 'AbortError'))
    expect(serverReachable.value).toBe(true)
  })

  it('tries the server less and less often while it stays away', async () => {
    tries.mockImplementation(() => Promise.resolve(fail(new TypeError('Failed to fetch'))) as never)
    fail(new TypeError('Failed to fetch'))
    await vi.advanceTimersByTimeAsync(2_000)
    expect(tries).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(tries).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(tries).toHaveBeenCalledTimes(2)
  })
})
