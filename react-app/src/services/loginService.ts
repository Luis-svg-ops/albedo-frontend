import type { StoragePort } from '../data/productTypes.ts'
import { ApiError, type ApiClient } from './api.ts'
import { validateLoginEmail, validateLoginPassword } from './loginValidation.ts'

export const LOGIN_SESSION_KEY = 'usuarioSesionAlbedo'
// Clave antigua donde se guardaban usuarios con contraseñas en texto plano. Ya no se usa y se elimina al iniciar.
export const LEGACY_USERS_KEY = 'usuariosAlbedo'
export type LoginRole = 'Administrador' | 'Vendedor' | 'Cliente'

/** Respuesta de /auth/login y /auth/register: datos del usuario + token JWT. */
export type AuthResponse = {
  token: string; run: string; nombre: string; apellidos: string; correo: string; tipoUsuario: string; roles: string[]
}
/** Lo que se guarda en el navegador: datos para mostrar y el token. Nunca la contraseña. */
export type LoginSession = { run: string; nombre: string; apellidos: string; correo: string; tipoUsuario: LoginRole; token: string }
export type LoginDestination = 'admin.html' | 'vendedor.html' | 'index.html'
export type LoginResult =
  | { status: 'invalid'; errors: { email: string; password: string }; message: string }
  | { status: 'incorrect'; message: string }
  | { status: 'success'; session: LoginSession; destination: LoginDestination }

export function roleFrom(tipoUsuario: unknown): LoginRole {
  return tipoUsuario === 'Administrador' || tipoUsuario === 'Vendedor' ? tipoUsuario : 'Cliente'
}
export function destinationFor(role: LoginRole): LoginDestination {
  return role === 'Administrador' ? 'admin.html' : role === 'Vendedor' ? 'vendedor.html' : 'index.html'
}

export function createLoginService(storage: StoragePort, api: ApiClient, onSessionChange = () => {}) {
  function saveSession(auth: AuthResponse): LoginSession {
    if (!auth || typeof auth.token !== 'string' || !auth.token) throw new Error('El servidor no entregó un token válido.')
    const session: LoginSession = { run: auth.run ?? '', nombre: auth.nombre, apellidos: auth.apellidos ?? '',
      correo: auth.correo, tipoUsuario: roleFrom(auth.tipoUsuario), token: auth.token }
    storage.setItem(LOGIN_SESSION_KEY, JSON.stringify(session))
    onSessionChange()
    return session
  }
  return {
    saveSession,
    async authenticate(email: string, password: string): Promise<LoginResult> {
      const errors = { email: validateLoginEmail(email), password: validateLoginPassword(password) }
      if (errors.email || errors.password) return { status: 'invalid', errors, message: 'Revisa los datos ingresados.' }
      let auth: AuthResponse
      try {
        auth = await api<AuthResponse>('/auth/login', { method: 'POST', auth: false,
          body: { correo: email.trim().toLowerCase(), contrasena: password } })
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 401) return { status: 'incorrect', message: 'Correo o contraseña incorrectos.' }
        throw cause
      }
      const session = saveSession(auth)
      return { status: 'success', session, destination: destinationFor(session.tipoUsuario) }
    },
  }
}
