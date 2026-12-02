import { createRegistrationService, registrationPayload } from '../../src/services/registrationService'
import { validateRegistration, validateRut } from '../../src/services/registrationValidation'
import { validatePassword } from '../../src/services/passwordPolicy'
import { ApiError } from '../../src/services/api'
import { registrationFixture as valid } from './registrationFixture'
import { authResponse, createApiMock } from './storageMock'

describe('Registro: validaciones y alta en el backend', () => {
  it('REG-01 RUT módulo 11 admite DV numérico, K y cero y rechaza dígitos erróneos', () => {
    expect(validateRut('12345678', '5')).toBe('')
    expect(validateRut('1000005', 'k')).toBe('')
    expect(validateRut('1000013', '0')).toBe('')
    expect(validateRut('11111111', '2')).toBe('El RUT ingresado no es válido')
    expect(validateRut('123', '1')).not.toBe('')
  })
  it('REG-02 fecha de nacimiento es opcional y rechaza fechas inválidas o futuras', () => {
    const now = new Date(2026, 10, 5)
    expect(validateRegistration(valid, now).fechaNacimiento).toBeUndefined()
    for (const date of ['1899-01-01', '2026-02-31', '2027-01-01']) expect(validateRegistration({ ...valid, fechaNacimiento: date }, now).fechaNacimiento).toBeDefined()
    expect(validateRegistration({ ...valid, fechaNacimiento: '2000-03-23' }, now).fechaNacimiento).toBeUndefined()
  })
  it('REG-03 la comuna debe pertenecer a una región conocida', () => {
    expect(validateRegistration(valid).comuna).toBeUndefined()
    expect(validateRegistration({ ...valid, region: 'Maule' }).comuna).toBeDefined()
    expect(validateRegistration({ ...valid, region: 'toString' }).region).toBeDefined()
  })
  it('REG-04 domicilio numérico, código postal y departamento tienen restricciones originales', () => {
    const errors = validateRegistration({ ...valid, numeroDomicilio: '12A', codigoPostal: '123', tipoDomicilio: 'Departamento' })
    expect(errors.numeroDomicilio).toBe('Ingrese solamente números')
    expect(errors.codigoPostal).toBe('El código postal debe contener exactamente 7 números')
    expect(errors.numeroUnidad).toBe('Ingrese el número del departamento')
    expect(validateRegistration({ ...valid, tipoDomicilio: 'Departamento', numeroUnidad: '504' }).numeroUnidad).toBeUndefined()
    expect(validateRegistration(valid).numeroUnidad).toBeUndefined()
  })
  it('REG-05 nombres, correo y confirmación inválidos muestran errores específicos', () => {
    const errors = validateRegistration({ ...valid, nombre: '123', apellidos: '', correo: 'maria@hotmail.com', confirmarContrasena: 'Otra2026##' })
    expect(errors.nombre).toBe('Ingrese un nombre válido')
    expect(errors.apellidos).toBe('Ingrese apellidos válidos')
    expect(errors.correo).toContain('Solo se acepta')
    expect(errors.confirmarContrasena).toBe('Las contraseñas no coinciden')
  })
  it('REG-06 la política compartida acepta diez o más caracteres y mantiene los símbolos', () => {
    expect(validatePassword(valid.contrasena)).toBe('')
    expect(validatePassword('Cumbre2026#Larga')).toBe('')
    expect(validatePassword('Corta12#')).not.toBe('')
    expect(validatePassword('Cumbre2026@')).toContain('Debe contener un símbolo')
  })
  it('REG-07 el cuerpo enviado no incluye rol ni confirmación: el servidor asigna CLIENTE', () => {
    const payload = registrationPayload({ ...valid, tipoUsuario: 'Administrador' } as typeof valid)
    expect('tipoUsuario' in payload).toBeFalse()
    expect('confirmarContrasena' in payload).toBeFalse()
    expect(payload.run).toBe('11111111-1')
    expect(payload.fechaNacimiento).toBeNull()
    expect(payload.numeroUnidad).toBe('')
  })
  it('REG-08 un 409 del servidor (correo o RUT ya registrado) se muestra como error del formulario', async () => {
    const api = createApiMock(() => { throw new ApiError(409, 'Correo o RUN ya registrados.') })
    const result = await createRegistrationService(api).register(valid)
    if (result.status !== 'invalid') { fail('Se esperaba duplicado'); return }
    expect(result.errors.correo).toContain('ya se encuentran registrados')
  })
  it('REG-09 datos inválidos no llegan al servidor', async () => {
    const api = createApiMock()
    expect((await createRegistrationService(api).register({ ...valid, correo: 'maria@hotmail.com' })).status).toBe('invalid')
    expect(api).not.toHaveBeenCalled()
  })
  it('REG-10 una cuenta válida se crea con POST /auth/register y la respuesta trae el token', async () => {
    const api = createApiMock(() => authResponse())
    const result = await createRegistrationService(api).register({ ...valid, contrasena: 'Cumbre2026#Larga', confirmarContrasena: 'Cumbre2026#Larga' })
    if (result.status !== 'success') { fail('Se esperaba registro'); return }
    expect(result.auth.token).toBe('jwt-de-prueba')
    expect(api).toHaveBeenCalledOnceWith('/auth/register', jasmine.objectContaining({ method: 'POST', auth: false }))
    expect((api.calls.argsFor(0)[1] as { body: { contrasena: string } }).body.contrasena).toBe('Cumbre2026#Larga')
  })
  it('REG-11 sin conexión el error se propaga y no se informa éxito', async () => {
    const api = createApiMock(() => { throw new ApiError(0, 'No se pudo conectar con el servidor.') })
    await expectAsync(createRegistrationService(api).register(valid)).toBeRejectedWithError(/conectar/)
  })
  it('REG-12 un 400 del servidor muestra su mensaje sin marcar campos', async () => {
    const api = createApiMock(() => { throw new ApiError(400, 'contrasena: La contraseña debe tener entre 10 y 72 caracteres') })
    const result = await createRegistrationService(api).register(valid)
    expect(result.status).toBe('invalid')
    expect(result.message).toContain('entre 10 y 72')
  })
})
