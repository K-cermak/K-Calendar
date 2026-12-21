/** Shared by the service worker and the app; free of anything the worker cannot load. */

export interface OccurrenceList {
  timezone: string
  now: string
  items: { start: string; end: string; all_day: boolean }[]
}

export const API_CACHE_NAME = 'api-v1'

/** Set on a response the service worker gave from its cache because the server did not answer. */
export const FROM_CACHE_HEADER = 'X-From-Cache'

/** What a proxy in front of a server that is down answers with. */
export const GATEWAY_FAILURES: readonly number[] = [502, 503, 504]

/**
 * The occurrences of a list that fall into [start, end). All values are wall-clock strings in the
 * same display zone, so comparing them as text is comparing times: no zone is involved.
 */
export function occurrencesWithin<T extends OccurrenceList>(
  list: T,
  start: string,
  end: string,
): T {
  const items = list.items.filter((item) =>
    item.start === item.end
      ? item.start >= start && item.start < end
      : item.start < end && item.end > start,
  )
  return { ...list, items }
}
