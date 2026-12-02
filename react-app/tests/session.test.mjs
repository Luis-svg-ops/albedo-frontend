import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessionState } from '../src/services/sessionState.ts'
import { LOGIN_SESSION_KEY } from '../src/services/loginService.ts'

const session = { run: '11111111-1', nombre: 'Amalia', apellidos: 'Pérez', correo: 'amalia@duoc.cl', tipoUsuario: 'Cliente', token: 'token-de-prueba' }
const auth = { ...session, roles: ['ROLE_CLIENTE'] }
function setup(api = async () => auth) {
  const values = new Map()
  const removed = []
  const storage = { getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) }, removeItem: (key) => { removed.push(key); values.delete(key) } }
  return { values, storage, removed, state: createSessionState(storage, api) }
}

test('visitante y sesiones inválidas no se presentan como autenticados', () => {
  const { state, values } = setup()
  assert.equal(state.getSnapshot().user, null)
  for (const raw of ['{corrupto', 'null', '[]', JSON.stringify({ ...session, nombre: '' }), JSON.stringify({ ...session, tipoUsuario: 'Superadmin' })]) {
    values.set(LOGIN_SESSION_KEY, raw); state.storageChanged(LOGIN_SESSION_KEY)
    assert.equal(state.getSnapshot().user, null)
    assert.ok(state.getSnapshot().error)
  }
})
test('una sesión antigua sin token se descarta: hay que volver a iniciar sesión contra el backend', () => {
  const { state, values } = setup()
  const { token, ...old } = session
  void token
  values.set(LOGIN_SESSION_KEY, JSON.stringify(old)); state.storageChanged(LOGIN_SESSION_KEY)
  assert.equal(state.getSnapshot().user, null)
  assert.equal(state.getSnapshot().error, '')
  assert.equal(values.has(LOGIN_SESSION_KEY), false)
})
test('recupera una sesión con token para los tres roles y expone el token al cliente HTTP', () => {
  for (const role of ['Cliente', 'Administrador', 'Vendedor']) {
    const { storage, values } = setup()
    values.set(LOGIN_SESSION_KEY, JSON.stringify({ ...session, tipoUsuario: role }))
    const state = createSessionState(storage, async () => auth)
    assert.deepEqual(state.getSnapshot().user, { ...session, tipoUsuario: role })
    assert.equal(state.token(), session.token)
  }
})
test('iniciar sesión guarda datos y token (nunca la contraseña) y notifica a la interfaz', async () => {
  const calls = []
  const { state, values } = setup(async (path, request) => { calls.push({ path, request }); return auth })
  let notifications = 0
  state.subscribe(() => notifications++)
  const result = await state.loginService.authenticate('Amalia@duoc.cl', 'Cumbre2026#')
  assert.equal(result.status, 'success')
  assert.equal(result.destination, 'index.html')
  assert.deepEqual(calls, [{ path: '/auth/login', request: { method: 'POST', auth: false, body: { correo: 'amalia@duoc.cl', contrasena: 'Cumbre2026#' } } }])
  const saved = JSON.parse(values.get(LOGIN_SESSION_KEY))
  assert.equal(saved.token, session.token)
  assert.equal('contrasena' in saved, false)
  assert.equal(state.getSnapshot().user.nombre, 'Amalia')
  assert.equal(notifications, 1)
})
test('cerrar sesión elimina solo la sesión y conserva carrito y preferencias', () => {
  const { state, values, removed } = setup()
  for (const key of [LOGIN_SESSION_KEY, 'carritoAlbedo', 'albedo:theme:guest']) values.set(key, key === LOGIN_SESSION_KEY ? JSON.stringify(session) : 'conservar')
  state.getSnapshot()
  state.logout()
  assert.deepEqual(removed, [LOGIN_SESSION_KEY])
  assert.equal(state.getSnapshot().user, null)
  assert.equal(values.get('carritoAlbedo'), 'conservar')
  assert.equal(state.token(), null)
})
