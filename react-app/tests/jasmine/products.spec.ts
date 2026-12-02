import { createProductRepository, normalizeProduct } from '../../src/services/productRepository'
import { productCartItem, productImageUrl } from '../../src/services/productSelection'
import { productosBase } from '../../src/data/products'
import { ApiError } from '../../src/services/api'
import { createApiMock } from './storageMock'

describe('Productos: catálogo y CRUD contra /api/v1/productos', () => {
  it('PRO-01 lista el catálogo desde la ruta pública sin enviar token', async () => {
    const api = createApiMock(() => productosBase)
    const products = await createProductRepository(api).list()
    expect(api).toHaveBeenCalledOnceWith('/productos', { auth: false })
    expect(products.length).toBe(15)
    expect(new Set(products.map((product) => product.id)).size).toBe(15)
    expect(products.filter((product) => product.categoria === 'Chaquetas').length).toBe(5)
  })
  it('PRO-02 convierte precio y stock decimales del backend a números y conserva la imagen original', () => {
    const product = normalizeProduct({ ...productosBase[0], precio: '59990.00', stock: 10.0, stockCritico: null, imagen: '' })
    expect(product.precio).toBe(59990)
    expect(product.stock).toBe(10)
    expect(product.stockCritico).toBeUndefined()
    expect(product.imagen).toBe(productosBase[0].imagen)
  })
  it('PRO-03 crear envía POST con los datos del producto', async () => {
    const product = { ...productosBase[0], id: 'admin-prueba' }
    const api = createApiMock(() => product)
    expect((await createProductRepository(api).create(product)).id).toBe('admin-prueba')
    expect(api).toHaveBeenCalledOnceWith('/productos', jasmine.objectContaining({ method: 'POST', body: jasmine.objectContaining({ id: 'admin-prueba', precio: product.precio }) }))
  })
  it('PRO-04 actualizar usa PATCH y no intenta cambiar el identificador', async () => {
    const api = createApiMock(() => ({ ...productosBase[0], precio: 45000 }))
    expect((await createProductRepository(api).update(productosBase[0].id, { precio: 45000 })).precio).toBe(45000)
    const [path, request] = api.calls.argsFor(0) as [string, { method: string; body: Record<string, unknown> }]
    expect(path).toBe('/productos/' + productosBase[0].id)
    expect(request.method).toBe('PATCH')
    expect('id' in request.body).toBeFalse()
  })
  it('PRO-05 eliminar usa DELETE con el ID codificado', async () => {
    const api = createApiMock()
    await createProductRepository(api).remove('id con espacio')
    expect(api).toHaveBeenCalledOnceWith('/productos/id%20con%20espacio', { method: 'DELETE' })
  })
  it('PRO-06 datos inválidos recibidos del servidor se rechazan', async () => {
    await expectAsync(createProductRepository(createApiMock(() => [{ id: 'x', nombre: 'X', categoria: 'C', precio: -1 }])).list()).toBeRejected()
    await expectAsync(createProductRepository(createApiMock(() => ({ datos: 'no es lista' }))).list()).toBeRejected()
  })
  it('PRO-07 un 403 (por ejemplo, un vendedor) se propaga con el mensaje del servidor', async () => {
    const api = createApiMock(() => { throw new ApiError(403, 'Tu rol no tiene permiso para realizar esta acción.') })
    await expectAsync(createProductRepository(api).remove(productosBase[0].id)).toBeRejectedWithError(/permiso/)
  })
  it('PRO-08 selecciona imagen y color correctos y evita duplicar prefijos de imagen', () => {
    const product = productosBase[0]
    const color = product.colores[1]
    const item = productCartItem(product, color.nombre)
    expect(item).toEqual(jasmine.objectContaining({ id: product.id, precio: product.precio, imagen: color.imagen, color: color.nombre, cantidad: 1 }))
    const url = productImageUrl(item.imagen)
    expect(url).toBe('/Sitio%20Old/' + color.imagen)
    expect(productImageUrl(url)).toBe(url)
  })
})
