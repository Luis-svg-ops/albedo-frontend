import type { ApiClient } from './api.ts'
import type { createCartRepository } from './cartRepository.ts'
import { validateDelivery, type Delivery } from './commerceService.ts'

export type PaymentResult = 'aprobado' | 'rechazado'
export type OrderItem = { id: string; nombre: string; color: string; cantidad: number; precio: number; subtotal: number }
export type Order = {
  id: string; numeroOrden: string; fecha: string; fechaTexto: string; estado: string
  cliente: { nombre: string; apellidos: string; correo: string; run: string }
  productos: OrderItem[]; total: number
  entrega?: Delivery
}

const text = (value: unknown) => typeof value === 'string' ? value : ''

/** Convierte una boleta del backend (BoletaResponse) al modelo de orden que muestran las páginas. */
export function orderFromApi(value: unknown): Order {
  if (!value || typeof value !== 'object') throw new Error('Orden inválida')
  const row = value as Record<string, unknown>
  const cliente = (row.cliente ?? {}) as Record<string, unknown>
  const entrega = row.entrega as Record<string, unknown> | null | undefined
  const fecha = text(row.fecha)
  return {
    id: String(row.id), numeroOrden: text(row.numeroOrden), fecha,
    fechaTexto: fecha ? new Date(fecha).toLocaleString('es-CL') : '', estado: text(row.estado),
    cliente: { nombre: text(cliente.nombre), apellidos: text(cliente.apellidos), correo: text(cliente.correo), run: text(cliente.run) },
    productos: (Array.isArray(row.productos) ? row.productos : []).map((item: Record<string, unknown>) => ({
      id: text(item.id), nombre: text(item.nombre), color: text(item.color), cantidad: Number(item.cantidad),
      precio: Number(item.precio), subtotal: Number(item.subtotal) })),
    total: Number(row.total),
    ...(entrega ? { entrega: {
      metodo: entrega.metodo === 'retiro' ? 'retiro' : 'domicilio', nombre: text(entrega.nombre), apellidos: text(entrega.apellidos),
      correo: text(entrega.correo), telefono: text(entrega.telefono), region: text(entrega.region), comuna: text(entrega.comuna),
      calle: text(entrega.calle), numero: text(entrega.numero), unidad: text(entrega.unidad) } } : {}),
  }
}

export function createCheckoutService(api: ApiClient, cart: ReturnType<typeof createCartRepository>) {
  return {
    /**
     * El pago sigue siendo una simulación académica; la orden sí se registra en el backend.
     * Solo se envían productos y cantidades: el servidor calcula precios, total y descuenta stock.
     */
    async pay(result: PaymentResult, delivery: Delivery) {
      if (result !== 'aprobado' && result !== 'rechazado') throw new Error('Selecciona un resultado de demostración válido.')
      const deliveryError = validateDelivery(delivery)
      if (deliveryError) throw new Error(deliveryError)
      const items = cart.list()
      if (!items.length) throw new Error('Agrega productos antes de finalizar la compra.')
      if (result === 'rechazado') return { status: 'rechazado' as const }

      const boleta = await api('/boletas', { method: 'POST', body: {
        items: items.map((item) => ({ productoId: item.id, color: item.color || null, cantidad: item.cantidad })),
        entrega: {
          metodo: delivery.metodo, nombre: delivery.nombre.trim(), apellidos: delivery.apellidos.trim(),
          correo: delivery.correo.trim().toLowerCase(), telefono: delivery.telefono.trim(),
          ...(delivery.metodo === 'domicilio' ? { region: delivery.region, comuna: delivery.comuna,
            calle: delivery.calle.trim(), numero: delivery.numero.trim(), unidad: delivery.unidad.trim() } : {}),
        },
      } })
      const order = orderFromApi(boleta)
      let warning = ''
      try { cart.clear() } catch {
        warning = 'La compra quedó registrada, pero no se pudo vaciar el carrito. Vacíalo antes de volver a comprar para no repetir la orden.'
      }
      return { status: 'aprobado' as const, order, warning }
    },
  }
}
