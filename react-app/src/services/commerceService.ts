import type { ApiClient } from './api.ts'
import { orderFromApi, type Order } from './checkoutService.ts'
import type { SessionUser } from './sessionState.ts'
import type { RegistrationValues } from './registrationValidation.ts'
import { validateRegistration } from './registrationValidation.ts'
import { registrationPayload } from './registrationService.ts'
import { regiones } from '../data/regions.ts'

export type Delivery = {
  nombre: string; apellidos: string; correo: string; telefono: string
  region: string; comuna: string; calle: string; numero: string; unidad: string
  metodo: 'domicilio' | 'retiro'
}
export const emptyDelivery: Delivery = { nombre: '', apellidos: '', correo: '', telefono: '', region: '', comuna: '', calle: '', numero: '', unidad: '', metodo: 'domicilio' }
export function validateDelivery(value: Delivery): string {
  if (!value.nombre.trim() || value.nombre.length > 50 || !value.apellidos.trim() || value.apellidos.length > 100) return 'Ingresa nombre y apellidos válidos.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.correo) || value.correo.length > 100) return 'Ingresa un correo válido.'
  if (!/^\+?[0-9 ]{8,15}$/.test(value.telefono)) return 'Ingresa un teléfono válido.'
  if (value.metodo !== 'domicilio' && value.metodo !== 'retiro') return 'Selecciona una entrega válida.'
  if (value.metodo === 'domicilio' && (!Object.hasOwn(regiones, value.region) || !regiones[value.region]?.includes(value.comuna) || value.calle.trim().length < 3 || value.calle.length > 150 || !/^\d{1,7}$/.test(value.numero) || value.unidad.length > 20)) return 'Completa región, comuna, calle y número válidos.'
  return ''
}

/** Perfil del usuario según el backend (GET /auth/me y /usuarios). Nunca incluye la contraseña. */
export type UserProfile = {
  id?: number; run: string; nombre: string; apellidos: string; correo: string; tipoUsuario: string; roles?: string[]
  region?: string | null; comuna?: string | null; calle?: string | null; numeroDomicilio?: string | null; numeroUnidad?: string | null
}
/** Datos de entrega precargados desde la sesión y, si está disponible, desde el perfil guardado en el servidor. */
export function deliveryFor(user: SessionUser | null, profile?: UserProfile | null): Delivery {
  if (!user) return { ...emptyDelivery }
  return { ...emptyDelivery, nombre: user.nombre, apellidos: user.apellidos, correo: user.correo,
    region: profile?.region ?? '', comuna: profile?.comuna ?? '', calle: profile?.calle ?? '',
    numero: profile?.numeroDomicilio ?? '', unidad: profile?.numeroUnidad ?? '' }
}
export function fetchProfile(api: ApiClient) {
  return api<UserProfile>('/auth/me')
}

export type ShopOrder = Order
export const orderStatuses = ['Pendiente', 'En preparación', 'Enviado', 'Entregado', 'Cancelado'] as const

/** Un cliente ve solo sus compras; administrador y vendedor ven todas. El servidor aplica la misma regla. */
export async function listOrders(api: ApiClient, user: SessionUser | null): Promise<ShopOrder[]> {
  if (!user) return []
  const rows = await api<unknown[]>(user.tipoUsuario === 'Cliente' ? '/boletas/mias' : '/boletas')
  return rows.map(orderFromApi)
}
export async function getOrder(api: ApiClient, id: string): Promise<ShopOrder> {
  return orderFromApi(await api(`/boletas/${encodeURIComponent(id)}`))
}
export async function changeOrderStatus(api: ApiClient, user: SessionUser | null, id: string, status: string): Promise<ShopOrder> {
  if (user?.tipoUsuario !== 'Administrador') throw new Error('Solo el administrador puede cambiar estados.')
  if (!orderStatuses.some((item) => item === status)) throw new Error('Estado inválido.')
  return orderFromApi(await api(`/boletas/${encodeURIComponent(id)}/estado`, { method: 'PATCH', body: { estado: status } }))
}

// Gestión de usuarios (solo administrador; el servidor exige ROLE_ADMIN).
export const userRoles = ['Cliente', 'Vendedor', 'Administrador'] as const
export function listUsers(api: ApiClient) {
  return api<UserProfile[]>('/usuarios')
}
export function createManagedUser(api: ApiClient, values: RegistrationValues, role: string) {
  if (!userRoles.some((item) => item === role)) throw new Error('Rol inválido.')
  const errors = validateRegistration(values)
  if (Object.keys(errors).length) throw new Error(Object.values(errors).join(' '))
  return api<UserProfile>('/usuarios', { method: 'POST', body: { ...registrationPayload(values), tipoUsuario: role } })
}
export function changeUserRole(api: ApiClient, id: number, role: string) {
  if (!userRoles.some((item) => item === role)) throw new Error('Rol inválido.')
  return api<UserProfile>(`/usuarios/${id}/rol`, { method: 'PATCH', body: { tipoUsuario: role } })
}
