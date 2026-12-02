// Cliente HTTP único para hablar con el backend Spring Boot (API REST /api/v1).
// Agrega el token JWT en el encabezado Authorization y traduce los errores del servidor.

const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
export const API_BASE = (env?.VITE_API_URL ?? 'http://localhost:18473/api/v1').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly codigo: string
  constructor(status: number, message: string, codigo = '') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.codigo = codigo
  }
}

export type ApiRequest = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; auth?: boolean }
export type ApiClient = <T = unknown>(path: string, request?: ApiRequest) => Promise<T>
type FetchLike = (input: string, init: RequestInit) => Promise<Response>

const statusMessages: Record<number, string> = {
  401: 'Tu sesión no es válida o expiró. Vuelve a iniciar sesión.',
  403: 'Tu rol no tiene permiso para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
}

/**
 * @param getToken devuelve el token guardado al iniciar sesión (o null si no hay sesión).
 * @param onExpired se llama cuando el servidor rechaza un token enviado (401), para cerrar la sesión local.
 */
export function createApiClient(baseUrl: string, fetchImpl: FetchLike, getToken: () => string | null = () => null,
  onExpired: () => void = () => {}): ApiClient {
  return async function api<T>(path: string, { method = 'GET', body, auth = true }: ApiRequest = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const token = auth ? getToken() : null
    if (token) headers.Authorization = `Bearer ${token}`

    let response: Response
    try {
      response = await fetchImpl(baseUrl + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    } catch {
      throw new ApiError(0, 'No se pudo conectar con el servidor. Verifica que el backend esté encendido e inténtalo de nuevo.')
    }

    const text = await response.text()
    let data: unknown = null
    if (text) {
      try { data = JSON.parse(text) } catch { data = null }
    }
    if (!response.ok) {
      if (response.status === 401 && token) onExpired()
      const row = data && typeof data === 'object' ? data as Record<string, unknown> : {}
      const message = typeof row.mensaje === 'string' && row.mensaje ? row.mensaje
        : statusMessages[response.status] ?? `El servidor respondió con un error (${response.status}).`
      throw new ApiError(response.status, message, typeof row.codigo === 'string' ? row.codigo : '')
    }
    return data as T
  }
}

export function errorMessage(cause: unknown, fallback = 'Ocurrió un error inesperado. Inténtalo nuevamente.') {
  return cause instanceof Error && cause.message ? cause.message : fallback
}
