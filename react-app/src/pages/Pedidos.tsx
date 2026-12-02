import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { api, useSession } from '../services/sessionStore'
import { changeOrderStatus, getOrder, listOrders, orderStatuses } from '../services/commerceService'
import type { ShopOrder } from '../services/commerceService'
import { formatPrice } from '../services/productSelection'
import { errorMessage } from '../services/api'

// Lista y detalle de órdenes leídos desde el backend (/api/v1/boletas).
export default function Pedidos() {
  const { user } = useSession()
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const id = params.get('id')
  // Cada respuesta se guarda junto a la consulta que la pidió; mientras no coincida, la página está cargando.
  const requestKey = `${id ?? 'lista'}|${user?.correo ?? ''}|${user?.tipoUsuario ?? ''}`
  const [loaded, setLoaded] = useState<{ key: string; orders: ShopOrder[]; order: ShopOrder | null; error: string }>(
    { key: '', orders: [], order: null, error: '' })
  const [statusError, setStatusError] = useState('')

  useEffect(() => {
    let active = true
    const request = id ? getOrder(api, id).then((order) => ({ orders: [], order }))
      : listOrders(api, user).then((orders) => ({ orders, order: null }))
    request.then((data) => { if (active) setLoaded({ key: requestKey, ...data, error: '' }) },
      (cause) => { if (active) setLoaded({ key: requestKey, orders: [], order: null, error: errorMessage(cause) }) })
    return () => { active = false }
  }, [id, user, requestKey])

  const loading = loaded.key !== requestKey
  const { orders, order } = loaded
  const error = statusError || (loading ? '' : loaded.error)

  async function updateStatus(status: string) {
    if (!order) return
    try {
      const updated = await changeOrderStatus(api, user, order.id, status)
      setLoaded((current) => ({ ...current, order: updated }))
      setStatusError('')
    } catch (cause) { setStatusError(errorMessage(cause)) }
  }

  // El detalle vuelve a la lista desde la que se abrió (cliente, vendedor o administrador).
  const listPath = pathname.startsWith('/admin') ? '/admin-ordenes.html' : pathname.startsWith('/vendedor') ? '/vendedor-ordenes.html' : '/mis-pedidos.html'
  const detailPath = pathname.startsWith('/admin') ? '/admin-orden-detalle.html' : pathname.startsWith('/vendedor') ? '/vendedor-orden-detalle.html' : '/pedido-detalle.html'
  return <main className="container py-5"><h1>{id ? 'Detalle del pedido' : user?.tipoUsuario === 'Cliente' ? 'Mis pedidos' : 'Órdenes de compra'}</h1>
    {error && <p className="alert alert-danger" role="alert">{error}</p>}
    {loading && <p role="status">Cargando…</p>}
    {!loading && (id ? !order ? <p role="alert">Pedido no encontrado o sin permiso para consultarlo.</p> : <>
      <h2>{order.numeroOrden}</h2><p>{order.fechaTexto} · Estado: <strong>{order.estado}</strong></p>
      <p>{order.cliente.nombre} {order.cliente.apellidos} · {order.cliente.correo}</p>
      {order.entrega && <section><h3>Entrega</h3><p>{order.entrega.metodo === 'retiro' ? 'Retiro coordinado (simulado)' : [`${order.entrega.calle} ${order.entrega.numero}`, order.entrega.unidad, order.entrega.comuna, order.entrega.region].filter(Boolean).join(', ')}</p></section>}
      <ul>{order.productos.map((item, index) => <li key={`${item.id}-${index}`}>{item.nombre}{item.color && ` · ${item.color}`} · {item.cantidad} × {formatPrice(item.precio)} = {formatPrice(item.subtotal)}</li>)}</ul>
      <p>Total: <strong>{formatPrice(order.total)}</strong></p>
      {user?.tipoUsuario === 'Administrador' && <><label htmlFor="estado-pedido">Estado del pedido</label><select id="estado-pedido" className="form-select" value={order.estado} onChange={(event) => { void updateStatus(event.target.value) }}>
        {orderStatuses.map((status) => <option key={status}>{status}</option>)}</select></>}
      <Link to={listPath}>Volver a pedidos</Link>
    </> : <>{!orders.length && !error && <p>No hay pedidos registrados.</p>}<ul className="list-group">{orders.map((row) => <li className="list-group-item" key={row.id}>
      <Link to={`${detailPath}?id=${encodeURIComponent(row.id)}`}>{row.numeroOrden}</Link> · {row.fechaTexto} · {row.estado} · {formatPrice(row.total)}{user?.tipoUsuario !== 'Cliente' && ` · ${row.cliente.correo}`}</li>)}</ul></>)}
  </main>
}
