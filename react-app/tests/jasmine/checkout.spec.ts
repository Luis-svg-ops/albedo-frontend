import { CART_KEY, createCartRepository } from '../../src/services/cartRepository'
import { createCheckoutService, orderFromApi } from '../../src/services/checkoutService'
import { emptyDelivery, type Delivery } from '../../src/services/commerceService'
import { ApiError } from '../../src/services/api'
import { cartItem, createApiMock, createStorageMock } from './storageMock'

export const boletaApi = {
  id: 1, numeroOrden: 'ORD-0001', fecha: '2026-11-04T12:00:00Z', estado: 'Pendiente', total: 179970.0,
  cliente: { run: '11111111-1', nombre: 'María', apellidos: 'Pérez Soto', correo: 'maria@duoc.cl' },
  entrega: { metodo: 'retiro', nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl', telefono: '912345678',
    region: null, comuna: null, calle: null, numero: null, unidad: null },
  productos: [
    { id: 'chaqueta-cordillera', nombre: 'Chaqueta Cordillera', color: 'Negro', cantidad: 2, precio: 59990.0, subtotal: 119980.0 },
    { id: 'chaqueta-cordillera', nombre: 'Chaqueta Cordillera', color: 'Naranja', cantidad: 1, precio: 59990.0, subtotal: 59990.0 },
  ],
}

describe('Checkout: compra registrada en el backend (pago simulado)', () => {
  const retiro: Delivery = { ...emptyDelivery, nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl', telefono: '912345678', metodo: 'retiro' }
  let mock: ReturnType<typeof createStorageMock>
  let cart: ReturnType<typeof createCartRepository>
  let api: ReturnType<typeof createApiMock>
  let checkout: ReturnType<typeof createCheckoutService>
  beforeEach(() => {
    mock = createStorageMock()
    cart = createCartRepository(mock.storage)
    api = createApiMock(() => boletaApi)
    checkout = createCheckoutService(api, cart)
  })

  it('PAG-01 un carrito vacío impide comprar y no llama al servidor', async () => {
    await expectAsync(checkout.pay('aprobado', retiro)).toBeRejectedWithError(/Agrega productos/)
    expect(api).not.toHaveBeenCalled()
  })
  it('PAG-02 rechazar conserva exactamente el carrito y no registra orden', async () => {
    cart.add({ ...cartItem, cantidad: 2 })
    const saved = mock.values.get(CART_KEY)
    expect((await checkout.pay('rechazado', retiro)).status).toBe('rechazado')
    expect(mock.values.get(CART_KEY)).toBe(saved)
    expect(api).not.toHaveBeenCalled()
  })
  it('PAG-03 aprobar envía solo producto, color y cantidad; el total lo calcula el servidor', async () => {
    cart.add({ ...cartItem, cantidad: 2 }); cart.add({ ...cartItem, color: 'Naranja' })
    const response = await checkout.pay('aprobado', retiro)
    if (response.status !== 'aprobado') { fail('Se esperaba aprobación'); return }
    const [path, request] = api.calls.argsFor(0) as [string, { method: string; body: { items: unknown[] } }]
    expect(path).toBe('/boletas'); expect(request.method).toBe('POST')
    expect(request.body.items).toEqual([
      { productoId: 'chaqueta-cordillera', color: 'Negro', cantidad: 2 },
      { productoId: 'chaqueta-cordillera', color: 'Naranja', cantidad: 1 },
    ])
    expect(response.order.numeroOrden).toBe('ORD-0001')
    expect(response.order.total).toBe(179970)
    expect(response.order.productos.map((item) => item.subtotal)).toEqual([119980, 59990])
    expect(cart.list()).toEqual([])
  })
  it('PAG-04 domicilio envía la dirección; retiro no la envía', async () => {
    cart.add(cartItem)
    await checkout.pay('aprobado', { ...retiro, metodo: 'domicilio', region: 'Biobío', comuna: 'Concepción', calle: 'Avenida Los Carrera', numero: '1234' })
    expect((api.calls.argsFor(0)[1] as { body: { entrega: Record<string, string> } }).body.entrega).toEqual(jasmine.objectContaining({ metodo: 'domicilio', region: 'Biobío', calle: 'Avenida Los Carrera', numero: '1234' }))
    cart.add(cartItem)
    await checkout.pay('aprobado', retiro)
    expect('region' in (api.calls.argsFor(1)[1] as { body: { entrega: object } }).body.entrega).toBeFalse()
  })
  it('PAG-05 stock insuficiente (409) conserva el carrito y propaga el mensaje', async () => {
    api.and.callFake(async () => { throw new ApiError(409, 'No hay stock suficiente de Chaqueta Cordillera.') })
    cart.add(cartItem)
    await expectAsync(checkout.pay('aprobado', retiro)).toBeRejectedWithError(/stock suficiente/)
    expect(cart.list()).toEqual([cartItem])
  })
  it('PAG-06 datos de entrega inválidos se rechazan antes de llamar al servidor', async () => {
    cart.add(cartItem)
    await expectAsync(checkout.pay('aprobado', emptyDelivery)).toBeRejected()
    await expectAsync(checkout.pay('azar' as 'aprobado', retiro)).toBeRejected()
    expect(api).not.toHaveBeenCalled()
  })
  it('PAG-07 si no se puede vaciar el carrito la compra queda registrada con una advertencia', async () => {
    cart.add(cartItem)
    mock.storage.setItem.and.throwError('No se pudo vaciar')
    const response = await checkout.pay('aprobado', retiro)
    if (response.status !== 'aprobado') { fail('Se esperaba aprobación'); return }
    expect(response.warning).toContain('quedó registrada')
    expect(api).toHaveBeenCalledTimes(1)
  })
  it('PAG-08 convierte la boleta del backend al modelo de orden con fecha legible', () => {
    const order = orderFromApi(boletaApi)
    expect(order.id).toBe('1')
    expect(order.cliente.correo).toBe('maria@duoc.cl')
    expect(order.entrega?.metodo).toBe('retiro')
    expect(order.entrega?.calle).toBe('')
    expect(order.fechaTexto).not.toBe('')
    expect(() => orderFromApi(null)).toThrowError()
  })
})
