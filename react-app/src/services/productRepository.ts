import { productosBase } from '../data/products.ts'
import type { Product, ProductColor } from '../data/productTypes.ts'
import type { ApiClient } from './api.ts'

const clone = <T,>(value: T): T => structuredClone(value)

/** Convierte un producto de la API (precio y stock llegan como números decimales) al modelo del frontend. */
export function normalizeProduct(value: unknown): Product {
  if (!value || typeof value !== 'object') throw new Error('Producto inválido')
  const row = value as Record<string, unknown>
  const base = productosBase.find((product) => product.id === row.id)
  const price = Number(row.precio)
  if (typeof row.id !== 'string' || !row.id.trim() || typeof row.nombre !== 'string'
    || !row.nombre.trim() || typeof row.categoria !== 'string' || !row.categoria.trim()
    || !Number.isFinite(price) || price < 0) throw new Error('Datos de producto inválidos')
  const colors = row.colores ?? base?.colores ?? []
  if (!Array.isArray(colors) || !colors.every((color: unknown) => {
    if (!color || typeof color !== 'object') return false
    const item = color as Record<string, unknown>
    return ['nombre', 'color', 'imagen'].every((key) => typeof item[key] === 'string')
  })) throw new Error('Colores inválidos')
  return {
    id: row.id, nombre: row.nombre, categoria: row.categoria, precio: price,
    descripcion: typeof row.descripcion === 'string' ? row.descripcion : '',
    imagen: typeof row.imagen === 'string' && row.imagen ? row.imagen : base?.imagen ?? 'img/logo-albedo.png',
    colores: clone(colors as ProductColor[]),
    ...(row.oferta === true ? { oferta: true } : {}),
    ...(typeof row.codigo === 'string' ? { codigo: row.codigo } : {}),
    ...(row.stock !== undefined && row.stock !== null ? { stock: Number(row.stock) } : {}),
    ...(row.stockCritico !== undefined && row.stockCritico !== null ? { stockCritico: Number(row.stockCritico) } : {}),
  }
}

/** Campos que acepta el backend. La imagen se conserva; los productos nuevos usan el logo como marcador. */
function payload(product: Partial<Product>) {
  const { id, nombre, descripcion, precio, categoria, imagen, colores, codigo, stock, stockCritico, oferta } = product
  return { id, nombre, descripcion, precio, categoria, imagen: imagen || 'img/logo-albedo.png', colores: colores ?? [],
    codigo, stock, stockCritico: stockCritico ?? '', oferta: oferta ?? false }
}

// CRUD de productos contra /api/v1/productos. Leer es público; crear, editar y eliminar exigen ROLE_ADMIN en el servidor.
export function createProductRepository(api: ApiClient) {
  const path = (id: string) => `/productos/${encodeURIComponent(id)}`
  return {
    async list(): Promise<Product[]> {
      const rows = await api<unknown[]>('/productos', { auth: false })
      if (!Array.isArray(rows)) throw new Error('El catálogo recibido no es válido')
      return rows.map(normalizeProduct)
    },
    async create(product: Product) {
      return normalizeProduct(await api('/productos', { method: 'POST', body: payload(product) }))
    },
    async update(id: string, changes: Partial<Omit<Product, 'id'>>) {
      const body: Record<string, unknown> = payload(changes)
      delete body.id
      return normalizeProduct(await api(path(id), { method: 'PATCH', body }))
    },
    async remove(id: string) {
      await api(path(id), { method: 'DELETE' })
    },
  }
}
