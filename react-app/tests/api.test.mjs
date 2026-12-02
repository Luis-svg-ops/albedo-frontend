import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError, createApiClient } from '../src/services/api.ts'
import { createLoginService, LOGIN_SESSION_KEY } from '../src/services/loginService.ts'
import { createRegistrationService, registrationPayload } from '../src/services/registrationService.ts'
import { createCheckoutService, orderFromApi } from '../src/services/checkoutService.ts'
import { createCartRepository, CART_KEY } from '../src/services/cartRepository.ts'
import { listOrders, changeOrderStatus } from '../src/services/commerceService.ts'
import { emptyRegistration } from '../src/services/registrationValidation.ts'

// Servidor simulado: registra cada petición y responde lo que indique cada prueba.
function fakeFetch(respond) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init, body: init.body === undefined ? undefined : JSON.parse(init.body) })
    const { status = 200, body = null } = await respond(url, init)
    return new Response(body === null ? '' : JSON.stringify(body), { status })
  }
  return { calls, fetchImpl }
}
function memoryStorage() {
  const values = new Map()
  return { values, storage: { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } } }
}
const auth = { token: 'jwt-prueba', run: '11111111-1', nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl', tipoUsuario: 'Cliente', roles: ['ROLE_CLIENTE'] }
const boleta = { id: 7, numeroOrden: 'ORD-0007', fecha: '2026-12-02T18:00:00Z', estado: 'Pendiente', total: 119980,
  cliente: { run: '11111111-1', nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl' },
  entrega: { metodo: 'retiro', nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl', telefono: '912345678' },
  productos: [{ id: 'chaqueta-cordillera', nombre: 'Chaqueta Cordillera', color: 'Negro', cantidad: 2, precio: 59990, subtotal: 119980 }] }

test('el cliente HTTP envía el token Bearer y el JSON a la ruta versionada', async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({ body: [] }))
  const api = createApiClient('http://servidor/api/v1', fetchImpl, () => 'abc')
  await api('/boletas', { method: 'POST', body: { a: 1 } })
  assert.equal(calls[0].url, 'http://servidor/api/v1/boletas')
  assert.equal(calls[0].headers.Authorization, 'Bearer abc')
  assert.equal(calls[0].headers['Content-Type'], 'application/json')
  assert.deepEqual(calls[0].body, { a: 1 })
})
test('las rutas públicas no envían token y los errores usan el mensaje del servidor', async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({ status: 409, body: { codigo: 'stock_insuficiente', mensaje: 'No hay stock suficiente.' } }))
  const api = createApiClient('http://servidor/api/v1', fetchImpl, () => 'abc')
  await assert.rejects(api('/productos', { auth: false }), (error) => error instanceof ApiError && error.status === 409
    && error.codigo === 'stock_insuficiente' && error.message === 'No hay stock suficiente.')
  assert.equal(calls[0].headers.Authorization, undefined)
})
test('un 401 con token cierra la sesión local; sin conexión se informa claramente', async () => {
  let expired = 0
  const api = createApiClient('http://s', fakeFetch(() => ({ status: 401 })).fetchImpl, () => 'vencido', () => expired++)
  await assert.rejects(api('/auth/me'), (error) => error.status === 401)
  assert.equal(expired, 1)
  const offline = createApiClient('http://s', async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(offline('/productos'), (error) => error.status === 0 && /backend/.test(error.message))
})
test('login: credenciales incorrectas (401) no guardan sesión; datos inválidos ni siquiera llaman al servidor', async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({ status: 401, body: { codigo: 'credenciales_invalidas', mensaje: 'Correo o contraseña incorrectos.' } }))
  const { storage, values } = memoryStorage()
  const login = createLoginService(storage, createApiClient('http://s', fetchImpl))
  assert.equal((await login.authenticate('maria@duoc.cl', 'Cumbre2026#')).status, 'incorrect')
  assert.equal((await login.authenticate('sin-arroba', 'x')).status, 'invalid')
  assert.equal(calls.length, 1)
  assert.equal(values.has(LOGIN_SESSION_KEY), false)
})
test('login dirige a cada rol a su panel', async () => {
  for (const [tipoUsuario, destination] of [['Administrador', 'admin.html'], ['Vendedor', 'vendedor.html'], ['Cliente', 'index.html']]) {
    const { storage } = memoryStorage()
    const login = createLoginService(storage, async () => ({ ...auth, tipoUsuario }))
    assert.equal((await login.authenticate('maria@duoc.cl', 'Cumbre2026#')).destination, destination)
  }
})
test('registro envía RUN con guion, sin confirmación ni rol, y recibe el token', async () => {
  const values = { ...emptyRegistration, rutNumero: '11111111', digitoVerificador: '1', nombre: 'María', apellidos: 'Pérez',
    correo: 'Maria@duoc.cl', region: 'Biobío', comuna: 'Concepción', calle: 'Avenida Los Carrera', numeroDomicilio: '1234',
    tipoDomicilio: 'Casa', codigoPostal: '4030000', contrasena: 'Cumbre026#', confirmarContrasena: 'Cumbre026#' }
  const payload = registrationPayload({ ...values, tipoUsuario: 'Administrador' })
  assert.equal(payload.run, '11111111-1')
  assert.equal(payload.correo, 'maria@duoc.cl')
  assert.equal('confirmarContrasena' in payload, false)
  assert.equal('tipoUsuario' in payload, false)
  const ok = createRegistrationService(async () => auth)
  assert.equal((await ok.register(values)).auth.token, 'jwt-prueba')
  const duplicated = createRegistrationService(async () => { throw new ApiError(409, 'duplicado') })
  const result = await duplicated.register(values)
  assert.equal(result.status, 'invalid'); assert.ok(result.errors.correo)
})
test('checkout envía solo producto, color y cantidad; el servidor calcula el total; luego vacía el carrito', async () => {
  const { storage, values } = memoryStorage()
  const cart = createCartRepository(storage)
  cart.add({ id: 'chaqueta-cordillera', nombre: 'Chaqueta Cordillera', precio: 1, imagen: 'img/x.png', color: 'Negro', cantidad: 2 })
  const { calls, fetchImpl } = fakeFetch(() => ({ status: 201, body: boleta }))
  const checkout = createCheckoutService(createApiClient('http://s', fetchImpl, () => 'jwt'), cart)
  const delivery = { metodo: 'retiro', nombre: 'María', apellidos: 'Pérez', correo: 'maria@duoc.cl', telefono: '912345678',
    region: '', comuna: '', calle: '', numero: '', unidad: '' }
  assert.equal((await checkout.pay('rechazado', delivery)).status, 'rechazado')
  assert.equal(calls.length, 0)
  const result = await checkout.pay('aprobado', delivery)
  assert.deepEqual(calls[0].body.items, [{ productoId: 'chaqueta-cordillera', color: 'Negro', cantidad: 2 }])
  assert.equal('precio' in calls[0].body.items[0], false)
  assert.equal(result.order.numeroOrden, 'ORD-0007')
  assert.equal(result.order.total, 119980)
  assert.equal(JSON.parse(values.get(CART_KEY)).length, 0)
})
test('órdenes: el cliente consulta /boletas/mias, admin y vendedor /boletas; solo el admin cambia estados', async () => {
  const { calls, fetchImpl } = fakeFetch(() => ({ body: [boleta] }))
  const api = createApiClient('http://s', fetchImpl, () => 'jwt')
  await listOrders(api, { tipoUsuario: 'Cliente' })
  await listOrders(api, { tipoUsuario: 'Vendedor' })
  assert.deepEqual(calls.map((call) => call.url), ['http://s/boletas/mias', 'http://s/boletas'])
  await assert.rejects(changeOrderStatus(api, { tipoUsuario: 'Vendedor' }, '7', 'Enviado'))
  assert.equal(orderFromApi(boleta).productos[0].subtotal, 119980)
})
