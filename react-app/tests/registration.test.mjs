import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { regiones } from '../src/data/regions.ts'
import { emptyRegistration, validateRegistration, validateRut } from '../src/services/registrationValidation.ts'

const valid = { ...emptyRegistration, rutNumero: '11111111', digitoVerificador: '1', nombre: 'María', apellidos: 'Pérez Soto',
  correo: 'maria@duoc.cl', region: 'Biobío', comuna: 'Concepción', calle: 'Avenida Los Carrera', numeroDomicilio: '1234',
  tipoDomicilio: 'Casa', codigoPostal: '4030000', contrasena: 'Cumbre026#', confirmarContrasena: 'Cumbre026#' }
function setup() {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  return { values, storage }
}
const source = await readFile(new URL('../../Sitio Old/registro.js', import.meta.url), 'utf8')
function legacy(storage, values = valid) {
  const ids = { runRegistro: 'rutNumero', dvRegistro: 'digitoVerificador' }
  for (const field of Object.keys(valid)) if (!['rutNumero', 'digitoVerificador'].includes(field)) ids[field + 'Registro'] = field
  const elements = {}, handlers = {}
  function element(id) {
    return elements[id] ??= { value: values[ids[id]] ?? '', disabled: id === 'comunaRegistro', textContent: '', className: '',
      classList: { add() {}, remove() {} }, appendChild() {},
      addEventListener: (event, fn) => { handlers[id + ':' + event] = fn } }
  }
  const context = vm.createContext({ localStorage: storage,
    document: { addEventListener: (event, fn) => fn(), getElementById: element, createElement: () => ({}) }, setTimeout() {} })
  vm.runInContext(source.replace('const regiones =', 'const regiones = globalThis.regionesOriginales ='), context)
  handlers['regionRegistro:change'](); handlers['tipoDomicilioRegistro:change']()
  return { elements, handlers, regions: JSON.parse(JSON.stringify(context.regionesOriginales)) }
}
test('regiones y comunas React son idénticas al catálogo local original', () => {
  const old = legacy(setup().storage)
  assert.deepEqual(regiones, old.regions)
  assert.equal(Object.keys(regiones).length, 16)
})
test('RUT módulo 11 coincide con el original, incluidos DV K, cero y errores', () => {
  for (const [body, digit] of [['12345678', '5'], ['11111111', '1'], ['1000005', 'K'], ['1000013', '0'], ['11111111', '2'], ['', ''], ['123', '1']]) {
    const page = legacy(setup().storage, { ...valid, rutNumero: body, digitoVerificador: digit })
    page.handlers['formularioRegistro:submit']({ preventDefault() {} })
    const oldError = page.elements.feedbackRunRegistro.textContent
    assert.equal(validateRut(body, digit), oldError === 'RUT válido' ? '' : oldError)
  }
})
test('región/comuna inconsistentes, departamento vacío y confirmación distinta se rechazan', () => {
  const errors = validateRegistration({ ...valid, region: 'Maule', tipoDomicilio: 'Departamento', confirmarContrasena: 'Otra2026##' })
  assert.ok(errors.comuna); assert.ok(errors.numeroUnidad); assert.ok(errors.confirmarContrasena)
  assert.ok(validateRegistration({ ...valid, region: 'toString' }).region)
})
