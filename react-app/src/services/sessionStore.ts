import { useSyncExternalStore } from 'react'
import { API_BASE, createApiClient } from './api'
import { LEGACY_USERS_KEY } from './loginService'
import { createSessionState } from './sessionState'

const storage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
  removeItem: (key: string) => window.localStorage.removeItem(key),
}

// Los usuarios ahora viven en el backend: se borra la lista antigua que guardaba contraseñas en texto plano.
try { storage.removeItem(LEGACY_USERS_KEY) } catch { /* almacenamiento no disponible */ }

/** Cliente HTTP de la app: envía el token de la sesión y la cierra si el servidor lo rechaza. */
export const api = createApiClient(API_BASE, (input, init) => window.fetch(input, init),
  () => sessionState.token(), () => sessionState.logout())
export const sessionState = createSessionState(storage, api)
export const sessionLoginService = sessionState.loginService

function subscribe(listener: () => void) {
  const unsubscribe = sessionState.subscribe(listener)
  function onStorage(event: StorageEvent) {
    try { if (event.storageArea === window.localStorage) sessionState.storageChanged(event.key) }
    catch { sessionState.refresh() }
  }
  window.addEventListener('storage', onStorage)
  sessionState.refresh()
  return () => { unsubscribe(); window.removeEventListener('storage', onStorage) }
}
export function useSession() {
  return useSyncExternalStore(subscribe, sessionState.getSnapshot, sessionState.getServerSnapshot)
}
