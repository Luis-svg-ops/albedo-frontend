import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import { readFile, access } from 'node:fs/promises'
import { validateLoginEmail, validateLoginPassword } from '../src/services/loginValidation.ts'

const original = await readFile(new URL('../../Sitio Old/login.js', import.meta.url), 'utf8')
function setup() {
  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value) } }
  return { values, storage }
}
function legacy(storage, email = '', password = '') {
  const handlers = {}
  const elements = {}
  for (const id of ['formularioLogin', 'correoLogin', 'contrasenaLogin', 'mensajeResultadoLogin', 'feedbackCorreoLogin', 'feedbackContrasenaLogin']) {
    elements[id] = { value: id === 'correoLogin' ? email : id === 'contrasenaLogin' ? password : '',
      textContent: '', className: '', classList: { add() {}, remove() {} },
      addEventListener: (event, handler) => { handlers[id + ':' + event] = handler } }
  }
  const context = vm.createContext({ localStorage: storage, document: {
    addEventListener: (event, handler) => handler(), getElementById: (id) => elements[id],
  }, setTimeout() {} })
  vm.runInContext(original, context)
  return { handlers, elements }
}
test('validación de correo conserva todos los mensajes y precedencia del JavaScript original', () => {
  for (const email of ['', ' ', ' cliente@gmail.com', 'a b@gmail.com', 'a'.repeat(95) + '@gmail.com', 'sin-arroba', 'a@hotmail.com', 'Cliente@GMAIL.COM', 'a@duoc.cl', 'a@profesor.duoc.cl']) {
    const { elements, handlers } = legacy(setup().storage, email)
    handlers['correoLogin:input']()
    assert.equal(validateLoginEmail(email), elements.feedbackCorreoLogin.textContent, email)
  }
})
test('validación conserva reglas originales de contraseña y amplía la longitud a mínimo diez', () => {
  for (const password of ['', 'Abcde123 #', '123456789#', 'Abcdefghi#', 'Abcdef1234', 'Abcd12_34#', 'Admin2026#', 'Ábcdef123#']) {
    const { elements, handlers } = legacy(setup().storage, '', password)
    handlers['contrasenaLogin:input']()
    assert.equal(validateLoginPassword(password), elements.feedbackContrasenaLogin.textContent, password)
  }
  assert.equal(validateLoginPassword('Admin2026##'), '')
  assert.equal(validateLoginPassword('123'), 'La contraseña debe tener al menos 10 caracteres')
})
test('los archivos originales de Registro y los paneles siguen disponibles', async () => {
  for (const path of ['registro.html', 'admin.html', 'vendedor.html']) await access(new URL(`../../Sitio Old/${path}`, import.meta.url))
})
