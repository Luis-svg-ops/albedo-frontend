import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, access } from 'node:fs/promises'
import vm from 'node:vm'
import { createCartRepository, CART_KEY } from '../src/services/cartRepository.ts'
import { createCartState } from '../src/services/cartState.ts'
import { productImageUrl } from '../src/services/productSelection.ts'

const item = { id: 'chaqueta-cordillera', nombre: 'Chaqueta Cordillera', precio: 59990,
  imagen: 'img/chaqueta-cordillera.png', color: 'Negro', cantidad: 1 }
function setup() {
  const data = new Map()
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }
  const state = createCartState(storage)
  const cart = state.repository
  return { data, storage, state, cart }
}
test('agregar suma unidades de la misma variante; colores distintos permanecen separados', () => {
  const { cart } = setup()
  cart.add(item); cart.add(item); cart.add({ ...item, color: 'Naranja' })
  assert.deepEqual(cart.list().map((row) => [row.color, row.cantidad]), [['Negro', 2], ['Naranja', 1]])
})
test('aumentar y disminuir actualiza inmediatamente cantidades, contador y total', () => {
  const { cart, state } = setup()
  cart.add(item)
  cart.updateQuantity(item.id, item.color, 3)
  assert.equal(state.getSnapshot().total, 179970)
  assert.equal(state.getSnapshot().count, 3)
  cart.updateQuantity(item.id, item.color, 1)
  assert.equal(state.getSnapshot().items[0].cantidad, 1)
  assert.equal(state.getSnapshot().total, 59990)
})
test('rechaza cantidades inválidas sin modificar almacenamiento', () => {
  const { cart, data } = setup(); cart.add(item)
  const original = data.get(CART_KEY)
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '2']) {
    assert.throws(() => cart.updateQuantity(item.id, item.color, value))
    assert.throws(() => cart.add({ ...item, cantidad: value }))
    assert.equal(data.get(CART_KEY), original)
  }
})
test('eliminar respeta color; vaciar deja contador y total en cero', () => {
  const { cart, state } = setup(); cart.add(item); cart.add({ ...item, color: 'Naranja' })
  cart.remove(item.id, item.color)
  assert.equal(cart.list()[0].color, 'Naranja')
  cart.clear()
  assert.deepEqual(state.getSnapshot(), { items: [], count: 0, total: 0, error: '' })
})
test('otra instancia recupera productos y cantidades persistidos sin migrar claves', () => {
  const { cart, storage } = setup(); cart.add({ ...item, cantidad: 4 })
  assert.deepEqual(createCartRepository(storage).list(), [{ ...item, cantidad: 4 }])
})
test('cambios de otra pestaña con igual contador actualizan contenido; clear también', () => {
  const { state, storage, data } = setup(); state.repository.add(item)
  let updates = 0
  const unsubscribe = state.subscribe(() => updates++)
  const other = createCartRepository(storage)
  other.remove(item.id, item.color); other.add({ ...item, color: 'Naranja', precio: 100 })
  state.storageChanged(CART_KEY)
  assert.equal(state.getSnapshot().count, 1)
  assert.equal(state.getSnapshot().items[0].color, 'Naranja')
  assert.equal(state.getSnapshot().total, 100)
  assert.equal(updates, 1)
  data.clear(); state.storageChanged(null)
  assert.equal(state.getSnapshot().count, 0)
  unsubscribe()
})
test('snapshot estable, claves ajenas ignoradas y recuperación tras error de lectura', () => {
  const { state, data } = setup(); state.repository.add(item)
  const snapshot = state.getSnapshot()
  assert.equal(state.getSnapshot(), snapshot)
  data.set(CART_KEY, '{dañado'); state.storageChanged('otra-clave')
  assert.equal(state.getSnapshot(), snapshot)
  state.storageChanged(CART_KEY)
  assert.ok(state.getSnapshot().error)
  assert.equal(state.getSnapshot().count, 1)
  assert.equal(data.get(CART_KEY), '{dañado')
  data.set(CART_KEY, JSON.stringify([item])); state.refresh()
  assert.equal(state.getSnapshot().error, '')
})
test('JSON corrupto no se sobrescribe al agregar', () => {
  const { data, cart } = setup(); data.set(CART_KEY, '{corrupto')
  assert.throws(() => cart.add(item))
  assert.equal(data.get(CART_KEY), '{corrupto')
})
test('fallo de escritura conserva carrito y snapshot anteriores', () => {
  const { storage, state } = setup(); state.repository.add(item)
  storage.setItem = () => { throw new Error('QuotaExceededError') }
  assert.throws(() => state.repository.updateQuantity(item.id, item.color, 2))
  assert.equal(state.getSnapshot().count, 1)
  assert.equal(state.repository.list()[0].cantidad, 1)
})
test('rutas de imágenes relativas y prefijadas no duplican el directorio; todos los originales existen', async () => {
  assert.equal(productImageUrl('img/a.png'), '/Sitio%20Old/img/a.png')
  assert.equal(productImageUrl('/Sitio%20Old/img/a.png'), '/Sitio%20Old/img/a.png')
  assert.equal(productImageUrl('https://example.test/a.png'), 'https://example.test/a.png')
  const source = await readFile(new URL('../../Sitio Old/productos.js', import.meta.url), 'utf8')
  const products = vm.runInNewContext(source + '\nproductosBase', { localStorage: { getItem: () => null } })
  for (const product of products) {
    for (const path of [product.imagen, ...(product.colores ?? []).map((color) => color.imagen)]) {
      await access(new URL(`../../Sitio Old/${path}`, import.meta.url))
    }
  }
})
