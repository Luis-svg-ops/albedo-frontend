import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, useSession } from '../services/sessionStore'
import { changeUserRole, createManagedUser, listUsers, userRoles } from '../services/commerceService'
import type { UserProfile } from '../services/commerceService'
import { emptyRegistration } from '../services/registrationValidation'
import type { RegistrationValues } from '../services/registrationValidation'
import { regiones } from '../data/regions'
import { errorMessage } from '../services/api'
import TextField from '../components/ui/TextField'

const labels: Record<keyof RegistrationValues, string> = { rutNumero: 'RUT sin puntos', digitoVerificador: 'Dígito verificador', nombre: 'Nombre', apellidos: 'Apellidos', correo: 'Correo', fechaNacimiento: 'Fecha de nacimiento (opcional)', region: 'Región', comuna: 'Comuna', calle: 'Calle', numeroDomicilio: 'Número domicilio', tipoDomicilio: 'Tipo domicilio', numeroUnidad: 'Número departamento', codigoPostal: 'Código postal', contrasena: 'Contraseña', confirmarContrasena: 'Confirmar contraseña' }

// Usuarios guardados en el backend (/api/v1/usuarios). Solo el administrador entra a esta página y el servidor lo vuelve a exigir.
export default function GestionUsuarios() {
  const { user } = useSession()
  const [users, setUsers] = useState<UserProfile[]>([])
  const [values, setValues] = useState({ ...emptyRegistration })
  const [role, setRole] = useState('Cliente')
  const [roleDrafts, setRoleDrafts] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try { setUsers(await listUsers(api)); setError('') }
    catch (cause) { setError(errorMessage(cause)) }
  }, [])
  useEffect(() => {
    let active = true
    listUsers(api).then((rows) => { if (active) setUsers(rows) },
      (cause) => { if (active) setError(errorMessage(cause)) })
    return () => { active = false }
  }, [])

  function edit(key: keyof RegistrationValues, value: string) {
    setValues((previous) => ({ ...previous, [key]: value, ...(key === 'region' ? { comuna: '' } : {}) }))
  }
  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await createManagedUser(api, values, role)
      setValues({ ...emptyRegistration }); setRole('Cliente'); setError(''); setMessage('Usuario creado en el servidor.')
      await load()
    } catch (cause) { setError(errorMessage(cause)); setMessage('') }
    finally { setBusy(false) }
  }
  async function saveRole(row: UserProfile) {
    if (row.id === undefined) return
    const next = roleDrafts[row.id] ?? row.tipoUsuario
    try {
      await changeUserRole(api, row.id, next)
      setMessage(`Rol de ${row.nombre} actualizado a ${next}.`); setError('')
      await load()
    } catch (cause) { setError(errorMessage(cause)); setMessage('') }
  }

  const visible = users.filter((row) => `${row.nombre} ${row.apellidos} ${row.correo}`.toLowerCase().includes(query.toLowerCase()))
  return <main className="container py-5"><h1>Administrar usuarios</h1><p>Los usuarios y sus roles se guardan en el backend. Las contraseñas se almacenan cifradas con BCrypt y nunca se muestran.</p>
    {error && <p role="alert" className="alert alert-danger">{error}</p>}{message && <p role="status">{message}</p>}
    <TextField label="Buscar usuario" value={query} onChange={(e) => setQuery(e.target.value)} />
    <div className="table-responsive my-3"><table className="table commerce-table"><caption>Usuarios registrados</caption>
      <thead><tr><th>Nombre</th><th>Correo</th><th>RUN</th><th>Rol</th><th>Acciones</th></tr></thead>
      <tbody>{visible.map((row) => {
        const self = row.correo.toLowerCase() === user?.correo.toLowerCase()
        return <tr key={row.correo}><td>{row.nombre} {row.apellidos}</td><td>{row.correo}</td><td>{row.run}</td>
          <td><label className="visually-hidden" htmlFor={`rol-${row.id}`}>Rol de {row.nombre}</label>
            <select id={`rol-${row.id}`} className="form-select" value={roleDrafts[row.id ?? -1] ?? row.tipoUsuario} disabled={self}
              onChange={(e) => setRoleDrafts((drafts) => ({ ...drafts, [row.id ?? -1]: e.target.value }))}>
              {userRoles.map((r) => <option key={r}>{r}</option>)}</select></td>
          <td>{self ? <span className="small">Tu cuenta (no puedes quitarte el rol de administrador)</span>
            : <button type="button" className="btn btn-outline-secondary" onClick={() => { void saveRole(row) }}>Guardar rol de {row.nombre}</button>}</td></tr>
      })}</tbody></table></div>
    {!users.length && !error && <p>Sin usuarios registrados.</p>}
    <form className="commerce-form" onSubmit={create}><h2>Crear usuario</h2><div className="row g-3">
      {(Object.keys(values) as (keyof RegistrationValues)[]).map((key) => {
        const choices = key === 'region' ? Object.keys(regiones) : key === 'comuna' ? regiones[values.region] ?? [] : key === 'tipoDomicilio' ? ['Casa', 'Departamento'] : null
        return <div className="col-12 col-md-6" key={key}>{choices ? <><label className="form-label" htmlFor={`usuario-${key}`}>{labels[key]}</label><select className="form-select" id={`usuario-${key}`} value={values[key]} onChange={(e) => edit(key, e.target.value)}><option value="">Selecciona</option>{choices.map((choice) => <option key={choice}>{choice}</option>)}</select></> : <TextField id={`usuario-${key}`} label={labels[key]} value={values[key]} maxLength={key === 'contrasena' || key === 'confirmarContrasena' ? 72 : 150} type={key.includes('ontrasena') ? 'password' : key === 'fechaNacimiento' ? 'date' : key === 'correo' ? 'email' : 'text'} autoComplete={key.includes('ontrasena') ? 'new-password' : undefined} onChange={(e) => edit(key, e.target.value)} />}</div>
      })}
      <div className="col-12"><label htmlFor="usuario-rol">Rol</label><select id="usuario-rol" className="form-select" value={role} onChange={(e) => setRole(e.target.value)}>{userRoles.map((r) => <option key={r}>{r}</option>)}</select></div>
    </div><div className="commerce-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Guardando…' : 'Crear usuario'}</button><button type="button" className="btn btn-outline-secondary" onClick={() => { setValues({ ...emptyRegistration }); setRole('Cliente') }}>Limpiar formulario</button></div></form>
  </main>
}
