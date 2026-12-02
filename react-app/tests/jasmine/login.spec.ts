import { createLoginService, LOGIN_SESSION_KEY } from '../../src/services/loginService'
import { validateLoginEmail, validateLoginPassword } from '../../src/services/loginValidation'
import { ApiError } from '../../src/services/api'
import { authResponse, createApiMock, createStorageMock } from './storageMock'

describe('Login: validación local y autenticación contra el backend', () => {
  let mock: ReturnType<typeof createStorageMock>
  it('LOG-01 limita el correo a los dominios originales, sin espacios ni formatos inválidos', () => {
    for (const email of ['a@gmail.com', 'A@DUOC.CL', 'a@profesor.duoc.cl']) expect(validateLoginEmail(email)).toBe('')
    expect(validateLoginEmail('')).toBe('Debe ingresar su correo electrónico')
    expect(validateLoginEmail(' a@gmail.com')).toBe('El correo no puede contener espacios')
    expect(validateLoginEmail('sin-arroba')).toBe('El formato del correo no es válido')
    expect(validateLoginEmail('a@hotmail.com')).toBe('Solo se acepta @gmail.com, @duoc.cl o @profesor.duoc.cl')
    expect(validateLoginEmail('a'.repeat(100) + '@gmail.com')).toBe('El correo no puede superar los 100 caracteres')
  })
  it('LOG-02 aplica mínimo diez caracteres y conserva letras, números y símbolos permitidos', () => {
    expect(validateLoginPassword('Admin2026#')).toBe('')
    expect(validateLoginPassword('')).toBe('Debe ingresar su contraseña')
    expect(validateLoginPassword('Admin2026##')).toBe('')
    expect(validateLoginPassword('Corta12#')).toBe('La contraseña debe tener al menos 10 caracteres')
    expect(validateLoginPassword('Abcde123 #')).toBe('La contraseña no puede contener espacios')
    expect(validateLoginPassword('123456789#')).toBe('La contraseña debe contener al menos una letra')
    expect(validateLoginPassword('Abcdefghi#')).toBe('La contraseña debe contener al menos un número')
    expect(validateLoginPassword('Abcdef1234')).toBe('Debe contener un símbolo: % & $ # / ( ) = " !')
    expect(validateLoginPassword('Abcd12_34#')).toBe('La contraseña contiene caracteres no permitidos')
  })
  beforeEach(() => { mock = createStorageMock() })
  it('LOG-03 envía correo normalizado y contraseña a POST /auth/login sin token previo', async () => {
    const api = createApiMock(() => authResponse())
    await createLoginService(mock.storage, api).authenticate('MARIA@DUOC.CL', 'Cumbre2026#')
    expect(api).toHaveBeenCalledOnceWith('/auth/login', { method: 'POST', auth: false, body: { correo: 'maria@duoc.cl', contrasena: 'Cumbre2026#' } })
  })
  it('LOG-04 un 401 del servidor responde credenciales incorrectas sin guardar sesión', async () => {
    const api = createApiMock(() => { throw new ApiError(401, 'Correo o contraseña incorrectos.') })
    const result = await createLoginService(mock.storage, api).authenticate('maria@duoc.cl', 'Cumbre2026#')
    expect(result.status).toBe('incorrect')
    expect(mock.values.has(LOGIN_SESSION_KEY)).toBeFalse()
  })
  it('LOG-05 datos con formato inválido no llegan al servidor ni reemplazan la sesión previa', async () => {
    const api = createApiMock()
    mock.values.set(LOGIN_SESSION_KEY, 'sesión previa')
    expect((await createLoginService(mock.storage, api).authenticate('sin formato', 'Admin2026#')).status).toBe('invalid')
    expect(api).not.toHaveBeenCalled()
    expect(mock.values.get(LOGIN_SESSION_KEY)).toBe('sesión previa')
  })
  it('LOG-06 guarda los datos del usuario y su token JWT, nunca la contraseña', async () => {
    const api = createApiMock(() => authResponse({ tipoUsuario: 'Administrador', roles: ['ROLE_ADMIN'] }))
    const result = await createLoginService(mock.storage, api).authenticate('maria@duoc.cl', 'Cumbre2026#')
    if (result.status !== 'success') { fail('Se esperaba autenticación'); return }
    expect(result.destination).toBe('admin.html')
    expect(JSON.parse(mock.values.get(LOGIN_SESSION_KEY)!)).toEqual({ run: '11111111-1', nombre: 'María', apellidos: 'Pérez Soto',
      correo: 'maria@duoc.cl', tipoUsuario: 'Administrador', token: 'jwt-de-prueba' })
    expect(mock.values.get(LOGIN_SESSION_KEY)).not.toContain('Cumbre2026#')
  })
  it('LOG-07 cada rol recibe su destino y un rol desconocido queda como Cliente', async () => {
    for (const [role, destination] of [['Vendedor', 'vendedor.html'], ['Cliente', 'index.html'], ['Desconocido', 'index.html']]) {
      const result = await createLoginService(mock.storage, createApiMock(() => authResponse({ tipoUsuario: role }))).authenticate('maria@duoc.cl', 'Cumbre2026#')
      if (result.status !== 'success') { fail('Se esperaba autenticación'); return }
      expect(result.destination).toBe(destination)
      expect(result.session.tipoUsuario).toBe(role === 'Vendedor' ? 'Vendedor' : 'Cliente')
    }
  })
  it('LOG-08 sin conexión con el servidor se propaga el error y no se crea sesión', async () => {
    const api = createApiMock(() => { throw new ApiError(0, 'No se pudo conectar con el servidor.') })
    await expectAsync(createLoginService(mock.storage, api).authenticate('maria@duoc.cl', 'Cumbre2026#')).toBeRejectedWithError(/conectar/)
    expect(mock.values.has(LOGIN_SESSION_KEY)).toBeFalse()
  })
  it('LOG-09 una respuesta sin token o un fallo al guardar impiden informar acceso exitoso', async () => {
    const noToken = createApiMock(() => authResponse({ token: '' }))
    await expectAsync(createLoginService(mock.storage, noToken).authenticate('maria@duoc.cl', 'Cumbre2026#')).toBeRejected()
    mock.values.set(LOGIN_SESSION_KEY, 'anterior')
    mock.storage.setItem.and.throwError('Cuota agotada')
    await expectAsync(createLoginService(mock.storage, createApiMock(() => authResponse())).authenticate('maria@duoc.cl', 'Cumbre2026#')).toBeRejected()
    expect(mock.values.get(LOGIN_SESSION_KEY)).toBe('anterior')
  })
})
