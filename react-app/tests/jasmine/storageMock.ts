import type { StoragePort } from '../../src/data/productTypes'
import type { CartItem } from '../../src/services/cartRepository'
import type { ApiClient, ApiRequest } from '../../src/services/api'
import type { AuthResponse } from '../../src/services/loginService'

// Nunca toca el localStorage real del navegador ni los datos de la tienda.
export function createStorageMock() {
  const values = new Map<string, string>()
  const storage = jasmine.createSpyObj<StoragePort>('StoragePort', ['getItem', 'setItem'])
  storage.getItem.and.callFake((key) => values.get(key) ?? null)
  storage.setItem.and.callFake((key, value) => { values.set(key, value) })
  return { values, storage }
}

export const cartItem: CartItem = {
  id: 'chaqueta-cordillera', nombre: 'Chaqueta Cordillera', precio: 59990,
  imagen: 'img/chaqueta-cordillera.png', color: 'Negro', cantidad: 1,
}

/** Respuesta típica de /auth/login y /auth/register. El token es ficticio. */
export function authResponse(overrides: Partial<AuthResponse> = {}): AuthResponse {
  return { token: 'jwt-de-prueba', run: '11111111-1', nombre: 'María', apellidos: 'Pérez Soto', correo: 'maria@duoc.cl',
    tipoUsuario: 'Cliente', roles: ['ROLE_CLIENTE'], ...overrides }
}

/**
 * Backend simulado: un espía con la misma firma que el cliente HTTP real.
 * Cada prueba indica qué responde según la ruta; así no se depende de un servidor encendido.
 */
export function createApiMock(handler: (path: string, request: ApiRequest) => unknown = () => null) {
  const api = jasmine.createSpy('api').and.callFake(async (path: string, request: ApiRequest = {}) => handler(path, request))
  return api as jasmine.Spy & ApiClient
}

/** Respuesta HTTP para simular window.fetch en las pruebas de páginas que usan el cliente global. */
export function jsonResponse(body: unknown, status = 200) {
  return new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
