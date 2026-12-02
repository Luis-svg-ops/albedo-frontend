import { useSyncExternalStore } from 'react'
import { productosBase } from '../data/products'
import type { Product } from '../data/productTypes'
import { createProductRepository } from './productRepository'
import { api } from './sessionStore'
import { errorMessage } from './api'

type ProductSnapshot = { products: Product[]; error: string; loading: boolean }
const initialSnapshot: ProductSnapshot = { products: productosBase, error: '', loading: true }
let snapshot = initialSnapshot
let request: Promise<void> | null = null
const listeners = new Set<() => void>()

export const productRepository = createProductRepository(api)

function publish(next: ProductSnapshot) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

/** Vuelve a pedir el catálogo al backend (por ejemplo, después de una compra o de editar un producto). */
export function reloadProducts(): Promise<void> {
  request ??= productRepository.list()
    .then((products) => publish({ products, error: '', loading: false }))
    .catch((cause) => publish({ products: snapshot.loading ? productosBase : snapshot.products, loading: false,
      error: `No se pudo cargar el catálogo desde el servidor. ${errorMessage(cause)} Se muestra el catálogo de referencia.` }))
    .finally(() => { request = null })
  return request
}

function subscribe(listener: () => void) {
  if (!listeners.size && snapshot.loading) void reloadProducts()
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function useProducts() {
  return useSyncExternalStore(subscribe, () => snapshot, () => initialSnapshot)
}
