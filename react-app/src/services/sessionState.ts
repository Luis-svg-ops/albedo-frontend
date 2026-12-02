import type { StoragePort } from '../data/productTypes.ts'
import type { ApiClient } from './api.ts'
import { createLoginService, LOGIN_SESSION_KEY, type LoginRole } from './loginService.ts'

export type SessionUser = { run: string; nombre: string; apellidos: string; correo: string; tipoUsuario: LoginRole; token: string }
export type SessionSnapshot = { user: SessionUser | null; error: string }
export type SessionStoragePort = StoragePort & Pick<Storage, 'removeItem'>
const visitor: SessionSnapshot = { user: null, error: '' }

class OldSession extends Error {}

function sessionUser(value: unknown): SessionUser {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Sesión inválida')
  const row = value as Record<string, unknown>
  // Una sesión de la versión anterior (sin token) ya no sirve: hay que iniciar sesión contra el backend.
  if (typeof row.token !== 'string' || !row.token) throw new OldSession()
  if (typeof row.nombre !== 'string' || !row.nombre.trim() || typeof row.correo !== 'string'
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.correo.trim())
    || typeof row.tipoUsuario !== 'string'
    || !['Cliente', 'Administrador', 'Vendedor'].includes(row.tipoUsuario)) throw new Error('Sesión inválida')
  return { run: typeof row.run === 'string' ? row.run : '', nombre: row.nombre.trim(),
    apellidos: typeof row.apellidos === 'string' ? row.apellidos : '', correo: row.correo,
    tipoUsuario: row.tipoUsuario as LoginRole, token: row.token }
}

// Observa la sesión guardada. La crean el Login y el Registro con la respuesta del backend.
export function createSessionState(storage: SessionStoragePort, api: ApiClient) {
  let snapshot = visitor
  let initialized = false
  const listeners = new Set<() => void>()
  function refresh() {
    let next: SessionSnapshot
    try {
      const raw = storage.getItem(LOGIN_SESSION_KEY)
      next = raw === null ? visitor : { user: sessionUser(JSON.parse(raw)), error: '' }
    } catch (cause) {
      if (cause instanceof OldSession) {
        storage.removeItem(LOGIN_SESSION_KEY)
        next = visitor
      } else {
        next = { user: null, error: 'No se pudo leer una sesión válida. Revisa el almacenamiento o vuelve a iniciar sesión.' }
      }
    }
    initialized = true
    if (JSON.stringify(next) !== JSON.stringify(snapshot)) {
      snapshot = next
      listeners.forEach((listener) => listener())
    }
  }
  return {
    loginService: createLoginService(storage, api, refresh),
    refresh,
    getSnapshot() { if (!initialized) refresh(); return snapshot },
    getServerSnapshot: () => visitor,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    storageChanged(key: string | null) { if (key === LOGIN_SESSION_KEY || key === null) refresh() },
    token() { if (!initialized) refresh(); return snapshot.user?.token ?? null },
    logout() {
      // No usar clear(): carrito y preferencias permanecen intactos. El token simplemente se descarta.
      storage.removeItem(LOGIN_SESSION_KEY)
      refresh()
    },
  }
}
