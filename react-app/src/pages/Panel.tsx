import { Link } from 'react-router-dom'
import { useSession } from '../services/sessionStore'
export default function Panel() {
  const { user } = useSession()
  return <main className="container py-5"><h1>Panel {user?.tipoUsuario === 'Administrador' ? 'administrador' : 'vendedor'}</h1><p>Hola, {user?.nombre}. {user?.tipoUsuario === 'Administrador' ? 'Gestiona productos, órdenes y usuarios.' : 'Puedes consultar productos y órdenes con su detalle.'}</p>
    <nav className="commerce-actions" aria-label="Gestión de la tienda"><Link className="btn btn-outline-secondary" to={user?.tipoUsuario === 'Administrador' ? '/admin-productos.html' : '/vendedor-productos.html'}>Productos</Link><Link className="btn btn-outline-secondary" to={user?.tipoUsuario === 'Administrador' ? '/admin-ordenes.html' : '/vendedor-ordenes.html'}>Órdenes</Link>{user?.tipoUsuario === 'Administrador' && <Link className="btn btn-outline-secondary" to="/admin-usuarios.html">Usuarios</Link>}</nav>
    <p className="commerce-notice">El menú se adapta a tu rol, pero quien decide los permisos es el backend: cada petición lleva tu token JWT y el servidor valida el rol.</p>
  </main>
}
