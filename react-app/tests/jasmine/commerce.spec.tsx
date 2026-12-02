import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { createApiMock, createStorageMock, cartItem } from './storageMock'
import { registrationFixture } from './registrationFixture'
import { boletaApi } from './checkout.spec'
import { createCartRepository } from '../../src/services/cartRepository'
import { createCheckoutService } from '../../src/services/checkoutService'
import { changeOrderStatus, changeUserRole, createManagedUser, deliveryFor, emptyDelivery, getOrder, listOrders, validateDelivery } from '../../src/services/commerceService'
import type { Delivery } from '../../src/services/commerceService'
import type { SessionUser } from '../../src/services/sessionState'
import DeliveryForm from '../../src/components/DeliveryForm'
import ProductoDetalle from '../../src/pages/ProductoDetalle'
import ProductCard from '../../src/components/ProductCard'
import { productosBase } from '../../src/data/products'
import Contenido from '../../src/pages/Contenido'

describe('EP3: entrega, permisos y pedidos a través de la API', () => {
  const client: SessionUser = { run: '11111111-1', nombre: 'María', apellidos: 'Pérez Soto', correo: 'maria@duoc.cl', tipoUsuario: 'Cliente', token: 'jwt-cliente' }
  const admin: SessionUser = { ...client, correo: 'admin@duoc.cl', tipoUsuario: 'Administrador', token: 'jwt-admin' }
  const seller: SessionUser = { ...client, correo: 'vendedor@duoc.cl', tipoUsuario: 'Vendedor', token: 'jwt-vendedor' }
  const delivery: Delivery = { ...emptyDelivery, nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl', telefono: '912345678', metodo: 'retiro' }
  it('EP2-01 requiere datos personales incluso con retiro', () => { expect(validateDelivery(emptyDelivery)).not.toBe(''); expect(validateDelivery(delivery)).toBe('') })
  it('EP2-02 domicilio requiere región y comuna coherentes', () => {
    expect(validateDelivery({ ...delivery, metodo: 'domicilio' })).not.toBe('')
    expect(validateDelivery({ ...delivery, metodo: 'domicilio', region: 'Biobío', comuna: 'Concepción', calle: 'Calle de prueba', numero: '123' })).toBe('')
    expect(validateDelivery({ ...delivery, metodo: 'domicilio', region: 'Biobío', comuna: 'inexistente', calle: 'Calle', numero: '123' })).not.toBe('')
  })
  it('EP2-03 autocompleta desde la sesión y la dirección del perfil del servidor', () => {
    const filled = deliveryFor(client, { run: client.run, nombre: client.nombre, apellidos: client.apellidos, correo: client.correo, tipoUsuario: 'Cliente',
      region: registrationFixture.region, comuna: registrationFixture.comuna, calle: registrationFixture.calle, numeroDomicilio: '1234', numeroUnidad: null })
    expect(filled.correo).toBe(client.correo); expect(filled.calle).toBe(registrationFixture.calle); expect(filled.numero).toBe('1234'); expect(filled.unidad).toBe('')
  })
  it('EP2-04 invitado inicia sin datos personales', () => { expect(deliveryFor(null)).toEqual(emptyDelivery) })
  it('EP2-05 compra con entrega inválida conserva carrito y no llama al servidor', async () => {
    const mock = createStorageMock(); const cart = createCartRepository(mock.storage); cart.add(cartItem)
    const api = createApiMock(() => boletaApi)
    await expectAsync(createCheckoutService(api, cart).pay('aprobado', emptyDelivery)).toBeRejected()
    expect(cart.list().length).toBe(1); expect(api).not.toHaveBeenCalled()
  })
  it('EP2-06 rechazo seguido de aprobación registra una sola orden con su entrega', async () => {
    const mock = createStorageMock(); const cart = createCartRepository(mock.storage); cart.add(cartItem)
    const api = createApiMock(() => boletaApi)
    const checkout = createCheckoutService(api, cart)
    expect((await checkout.pay('rechazado', delivery)).status).toBe('rechazado')
    expect(cart.list().length).toBe(1)
    await checkout.pay('aprobado', delivery)
    expect(api).toHaveBeenCalledTimes(1)
    expect((api.calls.argsFor(0)[1] as { body: { entrega: { telefono: string } } }).body.entrega.telefono).toBe('912345678')
    expect(cart.list()).toEqual([])
  })
  it('EP2-07 el cliente consulta solo /boletas/mias; un visitante no consulta nada', async () => {
    const api = createApiMock(() => [boletaApi])
    expect((await listOrders(api, client)).length).toBe(1)
    expect(api).toHaveBeenCalledOnceWith('/boletas/mias')
    expect(await listOrders(api, null)).toEqual([])
    expect(api).toHaveBeenCalledTimes(1)
  })
  it('EP2-08 vendedor consulta todas las órdenes pero no cambia estados', async () => {
    const api = createApiMock(() => [boletaApi])
    await listOrders(api, seller)
    expect(api).toHaveBeenCalledOnceWith('/boletas')
    await expectAsync(changeOrderStatus(api, seller, '1', 'Enviado')).toBeRejectedWithError(/administrador/)
    expect(api).toHaveBeenCalledTimes(1)
  })
  it('EP2-09 administrador actualiza estado con PATCH y se rechazan valores arbitrarios', async () => {
    const api = createApiMock(() => ({ ...boletaApi, estado: 'Enviado' }))
    expect((await changeOrderStatus(api, admin, '1', 'Enviado')).estado).toBe('Enviado')
    expect(api).toHaveBeenCalledOnceWith('/boletas/1/estado', { method: 'PATCH', body: { estado: 'Enviado' } })
    await expectAsync(changeOrderStatus(api, admin, '1', 'Inventado')).toBeRejected()
    expect((await getOrder(api, '1')).numeroOrden).toBe('ORD-0001')
  })
  it('EP2-10 alta administrativa valida datos y rol antes de llamar al servidor', async () => {
    const api = createApiMock()
    expect(() => createManagedUser(api, registrationFixture, 'Superadmin')).toThrow()
    expect(() => createManagedUser(api, { ...registrationFixture, correo: 'x@hotmail.com' }, 'Cliente')).toThrow()
    expect(() => changeUserRole(api, 3, 'Jefe')).toThrow()
    expect(api).not.toHaveBeenCalled()
  })
  it('EP2-11 administrador crea un vendedor y cambia roles mediante /usuarios', async () => {
    const api = createApiMock(() => ({}))
    await createManagedUser(api, registrationFixture, 'Vendedor')
    const [path, request] = api.calls.argsFor(0) as [string, { method: string; body: Record<string, unknown> }]
    expect(path).toBe('/usuarios'); expect(request.method).toBe('POST')
    expect(request.body.tipoUsuario).toBe('Vendedor'); expect('confirmarContrasena' in request.body).toBeFalse()
    await changeUserRole(api, 3, 'Cliente')
    expect(api.calls.argsFor(1)).toEqual(['/usuarios/3/rol', { method: 'PATCH', body: { tipoUsuario: 'Cliente' } }])
  })
  it('EP2-16 un correo de entrega distinto viaja solo en la entrega; el dueño lo determina el token', async () => {
    const mock = createStorageMock(); const cart = createCartRepository(mock.storage); cart.add(cartItem)
    const api = createApiMock(() => boletaApi)
    await createCheckoutService(api, cart).pay('aprobado', { ...delivery, correo: 'destinatario@duoc.cl' })
    const body = (api.calls.argsFor(0)[1] as { body: Record<string, unknown> }).body
    expect((body.entrega as { correo: string }).correo).toBe('destinatario@duoc.cl')
    expect(Object.keys(body).sort()).toEqual(['entrega', 'items'])
  })
})

describe('EP2: renderizado, props, eventos y condiciones React', () => {
  let container: HTMLDivElement, root: Root
  beforeEach(() => {
    // El catálogo se pide al backend; aquí se simula sin servidor y se usa el catálogo de referencia.
    spyOn(window, 'fetch').and.callFake(async () => { throw new TypeError('sin servidor en pruebas') })
    container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  })
  afterEach(() => { act(() => root.unmount()); container.remove() })
  it('EP2-12 ficha por ID renderiza nombre real y enlace React', () => { act(() => root.render(<MemoryRouter initialEntries={['/producto-detalle.html?id=chaqueta-cordillera']}><ProductoDetalle /></MemoryRouter>)); expect(container.querySelector('h1')!.textContent).toBe('Chaqueta Cordillera'); expect(container.querySelector('#detalleImagen')).not.toBeNull() })
  it('EP2-13 ID inexistente muestra error y acceso al catálogo', () => { act(() => root.render(<MemoryRouter initialEntries={['/producto-detalle.html?id=inexistente']}><ProductoDetalle /></MemoryRouter>)); expect(container.textContent).toContain('Producto no encontrado'); expect(container.querySelector('a')!.href).toContain('/productos.html') })
  it('EP2-14 props de entrega condicionan la dirección y ejecutan callback', () => { const onChange = jasmine.createSpy('onChange'); act(() => root.render(<DeliveryForm value={{ ...emptyDelivery, metodo: 'retiro' }} onChange={onChange} disabled={false} />)); expect(container.querySelector('#compra-calle')).toBeNull(); act(() => { const select = container.querySelector<HTMLSelectElement>('#compra-metodo')!; select.value = 'domicilio'; select.dispatchEvent(new Event('change', { bubbles: true })) }); expect(onChange).toHaveBeenCalledWith(jasmine.objectContaining({ metodo: 'domicilio' })) })
  it('EP2-15 evento de compra usa producto y actualiza estado visible', () => { const onAdd = jasmine.createSpy('onAdd'); act(() => root.render(<ProductCard product={productosBase[0]} onAdd={onAdd} />)); act(() => container.querySelector<HTMLButtonElement>('.catalogo-agregar-carrito')!.click()); expect(onAdd).toHaveBeenCalledWith(jasmine.objectContaining({ id: productosBase[0].id, precio: productosBase[0].precio })); expect(container.textContent).toContain('Añadido') })
  it('EP2-17 una ruta con nombre heredado de Object no provoca una excepción', () => { act(() => root.render(<MemoryRouter initialEntries={['/constructor.html']}><Contenido /></MemoryRouter>)); expect(container.textContent).toContain('Página no encontrada') })
})
