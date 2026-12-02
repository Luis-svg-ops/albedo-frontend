import { ApiError, type ApiClient } from './api.ts'
import type { AuthResponse } from './loginService.ts'
import { validateRegistration, type RegistrationValues, type RegistrationErrors } from './registrationValidation.ts'

export type RegistrationResult =
  | { status: 'invalid'; errors: RegistrationErrors; message: string }
  | { status: 'success'; message: string; auth: AuthResponse }

/** Datos que se envían al backend. Nunca incluye la confirmación de contraseña ni un rol: el servidor asigna CLIENTE. */
export function registrationPayload(values: RegistrationValues) {
  return {
    run: `${values.rutNumero.trim()}-${values.digitoVerificador.trim().toUpperCase()}`,
    nombre: values.nombre.trim(), apellidos: values.apellidos.trim(), correo: values.correo.trim().toLowerCase(),
    contrasena: values.contrasena, fechaNacimiento: values.fechaNacimiento || null,
    region: values.region, comuna: values.comuna, calle: values.calle.trim(), numeroDomicilio: values.numeroDomicilio.trim(),
    tipoDomicilio: values.tipoDomicilio, numeroUnidad: values.tipoDomicilio === 'Departamento' ? values.numeroUnidad.trim() : '',
    codigoPostal: values.codigoPostal.trim(),
  }
}

export function createRegistrationService(api: ApiClient, now = () => new Date()) {
  return {
    async register(values: RegistrationValues): Promise<RegistrationResult> {
      const errors = validateRegistration(values, now())
      if (Object.keys(errors).length) return { status: 'invalid', errors, message: 'No se pudo crear la cuenta. Revisa los campos marcados en rojo.' }
      try {
        const auth = await api<AuthResponse>('/auth/register', { method: 'POST', auth: false, body: registrationPayload(values) })
        return { status: 'success', message: 'Cuenta creada correctamente. Ya iniciaste sesión como cliente.', auth }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 409) return { status: 'invalid',
          errors: { correo: 'El correo o el RUT ya se encuentran registrados' },
          message: 'No se pudo crear la cuenta porque el correo o el RUT ya están registrados.' }
        if (cause instanceof ApiError && cause.status === 400) return { status: 'invalid', errors: {}, message: cause.message }
        throw cause
      }
    },
  }
}
