import { createSessionState } from '../../src/services/sessionState'
import { LOGIN_SESSION_KEY } from '../../src/services/loginService'
import { ApiError } from '../../src/services/api'
import { authResponse, createApiMock, createStorageMock } from './storageMock'

describe('Sesión: estado reactivo con token JWT y conservación de datos', () => {
  const session = { run: '11111111-1', nombre: 'María', apellidos: 'Pérez Soto', correo: 'maria@duoc.cl', tipoUsuario: 'Cliente', token: 'jwt-de-prueba' }
  let mock: ReturnType<typeof createStorageMock>
  let storage: ReturnType<typeof createStorageMock>['storage'] & { removeItem: jasmine.Spy }
  let api: ReturnType<typeof createApiMock>
  let state: ReturnType<typeof createSessionState>
  beforeEach(() => {
    mock = createStorageMock()
    storage = { ...mock.storage, removeItem: jasmine.createSpy('removeItem').and.callFake((key: string) => { mock.values.delete(key) }) }
    api = createApiMock(() => authResponse())
    state = createSessionState(storage, api)
  })
  it('SES-01 recupera una sesión con token y lo entrega al cliente HTTP', () => {
    mock.values.set(LOGIN_SESSION_KEY, JSON.stringify(session))
    expect(state.getSnapshot().user?.nombre).toBe(session.nombre)
    expect(state.token()).toBe('jwt-de-prueba')
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('SES-02 un login exitoso persiste la sesión antes de notificar al observador', async () => {
    const observer = jasmine.createSpy('observer').and.callFake(() => {
      expect(JSON.parse(mock.values.get(LOGIN_SESSION_KEY)!).token).toBe('jwt-de-prueba')
    })
    const unsubscribe = state.subscribe(observer)
    expect((await state.loginService.authenticate(session.correo, 'Cumbre2026#')).status).toBe('success')
    expect(state.getSnapshot().user?.nombre).toBe(session.nombre)
    expect(observer).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
  it('SES-03 credenciales rechazadas por el servidor no crean ni anuncian una sesión', async () => {
    api.and.callFake(async () => { throw new ApiError(401, 'Correo o contraseña incorrectos.') })
    const observer = jasmine.createSpy('observer')
    const unsubscribe = state.subscribe(observer)
    expect((await state.loginService.authenticate(session.correo, 'Incorrecta2026#')).status).toBe('incorrect')
    expect(state.getSnapshot().user).toBeNull()
    expect(mock.values.has(LOGIN_SESSION_KEY)).toBeFalse()
    expect(observer).not.toHaveBeenCalled()
    unsubscribe()
  })
  it('SES-04 cerrar sesión solo elimina su clave (y con ella el token) y conserva los demás datos', () => {
    mock.values.set(LOGIN_SESSION_KEY, JSON.stringify(session))
    for (const key of ['carritoAlbedo', 'albedo:theme:guest']) mock.values.set(key, 'conservar')
    state.logout()
    expect(storage.removeItem).toHaveBeenCalledOnceWith(LOGIN_SESSION_KEY)
    expect(state.getSnapshot().user).toBeNull()
    expect(state.token()).toBeNull()
    for (const key of ['carritoAlbedo', 'albedo:theme:guest']) expect(mock.values.get(key)).toBe('conservar')
  })
  it('SES-05 fallo al eliminar conserva la sesión y no publica un cierre falso', () => {
    mock.values.set(LOGIN_SESSION_KEY, JSON.stringify(session)); state.refresh()
    storage.removeItem.and.throwError('Almacenamiento bloqueado')
    expect(() => state.logout()).toThrowError()
    expect(state.getSnapshot().user?.nombre).toBe(session.nombre)
    expect(mock.values.has(LOGIN_SESSION_KEY)).toBeTrue()
  })
  it('SES-06 otra instancia recibe login, logout y limpieza de almacenamiento', async () => {
    const other = createSessionState(storage, api)
    await state.loginService.authenticate(session.correo, 'Cumbre2026#')
    other.storageChanged(LOGIN_SESSION_KEY)
    expect(other.getSnapshot().user?.nombre).toBe(session.nombre)
    state.logout(); other.storageChanged(LOGIN_SESSION_KEY)
    expect(other.getSnapshot().user).toBeNull()
    mock.values.set(LOGIN_SESSION_KEY, JSON.stringify(session)); other.storageChanged(LOGIN_SESSION_KEY)
    mock.values.clear(); other.storageChanged(null)
    expect(other.getSnapshot().user).toBeNull()
  })
  it('SES-07 roles inválidos y lectura bloqueada no conceden acceso; una sesión antigua sin token se descarta', () => {
    const raw = JSON.stringify({ ...session, tipoUsuario: 'Superadmin' })
    mock.values.set(LOGIN_SESSION_KEY, raw)
    expect(state.getSnapshot().user).toBeNull()
    expect(state.getSnapshot().error).not.toBe('')
    expect(mock.values.get(LOGIN_SESSION_KEY)).toBe(raw)
    const { token, ...old } = session
    void token
    mock.values.set(LOGIN_SESSION_KEY, JSON.stringify(old)); state.refresh()
    expect(state.getSnapshot().user).toBeNull()
    expect(mock.values.has(LOGIN_SESSION_KEY)).toBeFalse()
    storage.getItem.and.throwError('Almacenamiento bloqueado'); state.refresh()
    expect(state.getSnapshot().user).toBeNull()
  })
})
