import { computed, ref } from 'vue'
import { serverReachable } from '@/api/reachability'

const network = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
let listening = false
const online = computed(() => network.value && serverReachable.value)

/**
 * Whether the app can talk to the server: the browser has a network and the server answers.
 * Offline the app is read-only (SPEC 12).
 */
export function useOnline() {
  if (!listening && typeof window !== 'undefined') {
    listening = true
    const update = () => (network.value = navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
  }
  return online
}

/** Whether the browser has a network, to tell it apart from a server out of reach. */
export function useNetwork() {
  useOnline()
  return network
}
