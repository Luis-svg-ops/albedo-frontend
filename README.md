# ALBEDO Outdoor · Frontend (Evaluación Parcial 3)

Tienda académica de ropa outdoor hecha con React 19, TypeScript, Vite, React Router y Bootstrap. En la EP3 el frontend se conecta con fetch al backend Spring Boot [`albedo-backend`](https://github.com/Luis-svg-ops/albedo-backend), que gestiona usuarios, roles, productos y boletas con JWT. El pago sigue siendo simulado: no hay cobro real.

## Requisitos

- Node.js 24 y npm.
- Google Chrome, para las pruebas Jasmine/Karma.
- El backend `albedo-backend` en ejecución (por defecto en `http://localhost:18473`).

## Ejecutar en Windows

1. Inicia el backend siguiendo su README.
2. Opcional: copia `react-app/.env.example` a `react-app/.env` si el backend usa otra URL. La variable es `VITE_API_URL` y por defecto vale `http://localhost:18473/api/v1`.
3. Desde la raíz del repositorio:

```powershell
npm.cmd --prefix .\react-app ci
npm.cmd --prefix .\react-app run dev -- --port 5173
```

4. Abre `http://localhost:5173`. El backend acepta peticiones (CORS) desde ese origen, así que conviene no cambiar el puerto.

Si el backend no responde, el catálogo muestra los productos de referencia con un aviso, pero no se puede iniciar sesión ni comprar.

## Roles

| Rol | Qué puede hacer |
|---|---|
| Visitante | Ver catálogo y fichas de producto, registrarse e iniciar sesión. |
| Cliente | Lo anterior, más carrito, compra y consulta de **sus** pedidos. El registro público siempre crea un Cliente. |
| Vendedor | Ver productos y todos los pedidos con su detalle. No compra ni edita. |
| Administrador | Acceso completo: CRUD de productos, cambio de estado de pedidos, creación de usuarios y cambio de rol. No compra. |

Los permisos los decide el backend con el token. El frontend solo oculta lo que cada rol no puede usar.

## Integración con el backend

- `src/services/api.ts`: cliente HTTP. Agrega `Authorization: Bearer <token>` y convierte los errores del servidor en mensajes legibles. Si el token vence (401), cierra la sesión.
- `loginService.ts` y `registrationService.ts`: `POST /auth/login` y `POST /auth/register`. Ambos devuelven los datos del usuario junto con el token.
- `productRepository.ts`: `GET/POST/PATCH/DELETE /productos`.
- `checkoutService.ts`: `POST /boletas`. Envía solo producto, color y cantidad; el total y el stock los calcula el servidor.
- `commerceService.ts`: perfil (`/auth/me`), pedidos (`/boletas`, `/boletas/mias`, cambio de estado) y gestión de usuarios (`/usuarios`).

El navegador guarda solo la sesión (datos del usuario y token, nunca la contraseña), el carrito y el tema. La clave antigua `usuariosAlbedo`, que tenía contraseñas en texto plano, se borra al iniciar.

La documentación completa de la API está en Swagger: `http://localhost:18473/swagger-ui.html`.

## Verificar

```powershell
npm.cmd --prefix .\react-app run build
npm.cmd --prefix .\react-app run lint
npm.cmd --prefix .\react-app run test:unit
npm.cmd --prefix .\react-app test
```

- `test:unit`: Jasmine en Karma con ChromeHeadless (101 pruebas). El backend se simula, así que no necesita servidor.
- `test`: pruebas de Node (56 pruebas).
- Si Chrome está instalado en otra ruta, define `CHROME_BIN`.

## Estructura

- `react-app/src/App.tsx`: rutas de tienda, contenido, pedidos y paneles por rol.
- `react-app/src/pages/`: Login, Registro, Carrito, Pedidos, GestionProductos, GestionUsuarios y Panel.
- `react-app/src/services/`: integración con la API, sesión, carrito y validaciones.
- `react-app/tests/`: pruebas Jasmine (`tests/jasmine/`) y Node (`*.test.mjs`).
- `Sitio Old/`: páginas originales de la primera etapa, servidas en `/Sitio%20Old/`. Estas páginas aún usan localStorage y no forman parte de la integración EP3.
- `docs/`: documentos de evaluaciones anteriores (ERS, testing).

## Límites

Es un proyecto académico. El pago es simulado y la configuración de seguridad está pensada para ejecución local, no para producción. Usa datos ficticios.
