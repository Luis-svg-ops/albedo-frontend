import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { cartRepository, cartState, useCart } from '../services/cartStore'
import { createCheckoutService, type Order, type PaymentResult } from '../services/checkoutService'
import { formatPrice, productImageUrl } from '../services/productSelection'
import type { CartItem } from '../services/cartRepository'
import './Carrito.css'
import DeliveryForm from '../components/DeliveryForm'
import { deliveryFor, fetchProfile, validateDelivery } from '../services/commerceService'
import { api, useSession } from '../services/sessionStore'
import { reloadProducts } from '../services/productStore'
import { errorMessage } from '../services/api'

const checkout = createCheckoutService(api, cartRepository)

export default function Carrito() {
  const { user } = useSession()
  return <CartContent key={user?.correo ?? 'visitante'} />
}
function CartContent() {
  const { user } = useSession()
  const isClient = user?.tipoUsuario === 'Cliente'
  const [delivery, setDelivery] = useState(() => deliveryFor(user))
  const { items, total, error: storageError } = useCart()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<PaymentResult>('aprobado')
  const [receipt, setReceipt] = useState<Order | null>(null)
  const [warning, setWarning] = useState('')
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)

  // Precarga la dirección guardada en el perfil del cliente (GET /auth/me) sin pisar lo que ya escribió.
  useEffect(() => {
    if (!isClient) return
    let active = true
    fetchProfile(api).then((profile) => {
      if (!active) return
      const saved = deliveryFor(user, profile)
      setDelivery((current) => ({ ...saved, ...Object.fromEntries(Object.entries(current).filter(([, value]) => value)) }))
    }).catch(() => { /* sin perfil: el formulario queda para completarlo a mano */ })
    return () => { active = false }
  }, [isClient, user])

  function change(action: () => void, success = '') {
    try {
      action()
      setError('')
      setMessage(success)
    } catch {
      setError('No se pudo guardar el cambio. Se conserva el carrito anterior. Revisa el almacenamiento e inténtalo de nuevo.')
    }
  }
  function quantity(item: CartItem, input: HTMLInputElement) {
    const value = input.value
    const number = Number(value)
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
      input.value = String(item.cantidad)
      setError('La cantidad debe ser un número entero mayor que cero. Se conservó la cantidad anterior.')
      return
    }
    change(() => cartRepository.updateQuantity(item.id, item.color, number))
    // También restaura el valor visible si localStorage rechaza la escritura.
    input.value = String(cartState.getSnapshot().items.find((row) => row.id === item.id && row.color === item.color)?.cantidad ?? item.cantidad)
  }
  async function pay() {
    if (submitting.current || receipt || !isClient) return
    const deliveryError = validateDelivery(delivery)
    if (deliveryError) { setError(deliveryError); return }
    submitting.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await checkout.pay(result, delivery)
      if (response.status === 'rechazado') {
        setError('Pago simulado rechazado. No se registró ninguna orden y tu carrito se conserva. Puedes volver a intentar.')
      } else {
        setReceipt(response.order)
        setWarning(response.warning)
        void reloadProducts() // el servidor descontó stock
      }
    } catch (cause) {
      setError(`No se pudo completar la compra. El carrito se conserva. ${errorMessage(cause)}`)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <main className="container py-5 carrito-page">
      <p className="etiqueta">ALBEDO OUTDOOR</p>
      <h1 className="fs-1 mb-4">Carrito de compras</h1>
      {(storageError || error) && <div className="alert alert-danger" role="alert">{storageError || error}
        {storageError && <button type="button" className="btn btn-outline-secondary ms-2" onClick={cartState.refresh}>Reintentar lectura</button>}
      </div>}
      {message && <p role="status" className="alert alert-secondary">{message}</p>}
      {receipt && <section className="alert alert-success" role="status" aria-label="Confirmación de compra">
        <h2 className="h4">Compra registrada</h2>
        <p>Orden <strong>{receipt.numeroOrden}</strong> guardada en el servidor. Total: {formatPrice(receipt.total)}. El pago es simulado: no se realizó ningún cobro real.</p>
        <p>Entrega: {receipt.entrega?.metodo === 'retiro' ? 'Retiro coordinado' : 'Domicilio'}. <Link to={`/pedido-detalle.html?id=${encodeURIComponent(receipt.id)}`}>Consultar pedido</Link></p>
        {warning && <p className="alert alert-warning">{warning}</p>}
        <Link className="btn btn-primary" to="/productos.html">Seguir comprando</Link>
      </section>}
      {!items.length && !storageError && !receipt && <div className="alert alert-secondary" role="status">
        Tu carrito está vacío. <Link to="/productos.html">Ver productos</Link>
      </div>}
      {items.length > 0 && <>
        <div className="table-responsive">
          <table className="table align-middle carrito-tabla">
            <caption className="visually-hidden">Productos y variantes del carrito de compras</caption>
            <thead><tr>{['Producto', 'Color', 'Precio', 'Cantidad', 'Subtotal', 'Acciones'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{items.map((item) => <tr key={JSON.stringify([item.id, item.color])}>
              <td data-label="Producto"><div className="carrito-producto">
                <img src={productImageUrl(item.imagen)} alt={item.nombre} width={60} height={70} />
                <span>{item.nombre}</span>
              </div></td>
              <td data-label="Color">{item.color || 'Sin especificar'}</td>
              <td data-label="Precio">{formatPrice(item.precio)}</td>
              <td data-label="Cantidad"><input className="form-control carrito-input-cantidad" type="number" min={1} step={1}
                value={item.cantidad} aria-label={`Cantidad de ${item.nombre}, ${item.color || 'sin color'}`}
                disabled={busy || !!storageError || !!receipt} onChange={(event) => quantity(item, event.currentTarget)} /></td>
              <td data-label="Subtotal">{formatPrice(item.precio * item.cantidad)}</td>
              <td data-label="Acciones"><button type="button" className="btn btn-outline-danger btn-sm"
                aria-label={`Eliminar ${item.nombre}, ${item.color || 'sin color'}`}
                disabled={busy || !!storageError || !!receipt}
                onClick={() => change(() => cartRepository.remove(item.id, item.color), 'Producto eliminado del carrito.')}>Eliminar</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="carrito-resumen">
          <button type="button" className="btn btn-outline-secondary" disabled={busy || !!storageError || !!receipt}
            onClick={() => change(cartRepository.clear, 'Carrito vaciado.')}>Vaciar carrito</button>
          <p className="carrito-total fw-bold mb-0" aria-live="polite">Total: {formatPrice(total)}</p>
        </div>
        {!receipt && !user && <div className="alert alert-info mt-4" role="status">
          Para finalizar la compra debes iniciar sesión con una cuenta de cliente.{' '}
          <Link to="/login.html">Iniciar sesión</Link> o <Link to="/registro.html">crear una cuenta</Link>.
        </div>}
        {!receipt && user && !isClient && <div className="alert alert-warning mt-4" role="alert">
          Tu cuenta es de tipo {user.tipoUsuario}. Solo los clientes pueden realizar compras.
        </div>}
        {!receipt && isClient && <section className="carrito-pago mt-4" aria-labelledby="pago-titulo">
          <h2 id="pago-titulo" className="h4">Pago simulado · demostración académica</h2>
          <p>No se solicitan datos bancarios ni se realizan cobros reales. Elige el resultado para probar ambos escenarios.</p>
          <DeliveryForm value={delivery} onChange={setDelivery} disabled={busy} />
          <label htmlFor="resultado-pago" className="form-label">Resultado de la demostración</label>
          <select id="resultado-pago" className="form-select" value={result} disabled={busy} onChange={(event) => setResult(event.target.value as PaymentResult)}>
            <option value="aprobado">Pago aprobado</option><option value="rechazado">Pago rechazado</option>
          </select>
          <button type="button" className="btn btn-primary mt-3" disabled={busy || !!storageError} onClick={pay}>
            {busy ? 'Procesando compra…' : 'Finalizar compra'}
          </button>
        </section>}
      </>}
    </main>
  )
}
