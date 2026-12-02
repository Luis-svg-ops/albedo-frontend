# ERS V3 · ALBEDO Outdoor

Versión 3.0 (borrador): 2 de diciembre de 2026. Evaluación Parcial 3 de DSY1104 Desarrollo Fullstack II. Esta versión amplía la ERS V2 (frontend React con persistencia local): agrega un backend Spring Boot con base de datos relacional, autenticación JWT y roles, y conecta el frontend a la API. La ERS V1 y la V2 se conservan como antecedentes.

## 1. Propósito, alcance y fuentes

Construir una tienda web fullstack de ropa outdoor en la que:

- el **backend** expone una API REST versionada (`/api/v1`) documentada con Swagger, guarda los datos en PostgreSQL y protege las rutas con Spring Security, roles y tokens JWT;
- el **frontend** React consume esa API con `fetch`, y adapta la navegación y las acciones al rol del usuario.

Fuentes: instrucciones de la EP3 (Anexo 1), Kit de Seguridad del curso (JWT + roles) e indicaciones del docente en clase: solo el cliente compra, el administrador no compra, los roles se guardan en las tablas `roles` y `usuario_roles`, el registro asigna CLIENTE, y login y registro devuelven los datos del usuario junto con el token.

Repositorios: `albedo-backend` y `albedo-frontend` (GitHub, públicos).

## 2. Actores

| Actor | Descripción |
|---|---|
| Visitante | Usuario sin sesión. Ve el catálogo, se registra o inicia sesión. |
| Cliente | Cuenta creada por registro público. Compra y consulta solo sus pedidos. |
| Vendedor | Cuenta creada por el administrador. Consulta productos y todos los pedidos con su detalle; no edita ni compra. |
| Administrador | Acceso completo a productos, pedidos y usuarios. No compra. |

Sistemas externos: ninguno real para pagos o envíos (el pago es simulado).

## 3. Requisitos funcionales y trazabilidad

| ID | Requisito y criterio de aceptación | Backend (API) | Frontend / pruebas |
|---|---|---|---|
| RF-01 | Componentes reutilizables (Header, Navbar, Footer, tarjetas) y navegación accesible. | — | App, Header, ProductCard; components.spec |
| RF-02 | El catálogo se obtiene del backend. Si el servidor no responde, se muestra el catálogo de referencia con un aviso. | `GET /productos`, `GET /productos/{id}`, `GET /categorias` | productRepository, productStore; PRO-01, PRO-06 |
| RF-03 | Búsqueda, filtro por categoría, orden y ficha por ID; un ID inexistente informa y permite volver. | `GET /productos/{id}` (404) | Productos, ProductoDetalle; EP2-12/13 |
| RF-04 | El administrador crea, edita y elimina productos; los cambios se guardan en la base de datos. El vendedor solo los consulta. | `POST`, `PATCH`, `DELETE /productos` (ADMIN) | GestionProductos; PRO-03 a PRO-05, PRO-07 |
| RF-05 | Registro público con validación de RUN, nombres, correo permitido, dirección y contraseña. El servidor asigna siempre CLIENTE y rechaza correos o RUN duplicados. | `POST /auth/register` (201, 400, 409) | Registro, registrationService; REG-07 a REG-12, RUI |
| RF-06 | Inicio de sesión contra el backend. La respuesta trae los datos del usuario y el token JWT; credenciales incorrectas no crean sesión. | `POST /auth/login` (200, 401) | Login, loginService; LOG, LUI |
| RF-07 | La sesión guarda los datos del usuario y el token (nunca la contraseña). Cerrar sesión o un token vencido (401) la eliminan. | Filtro JWT | api.ts, sessionState; SES, api.test |
| RF-08 | Carrito con variantes por color, cambio de cantidades, eliminar y vaciar, con total recalculado. | — | Carrito, cartRepository; CAR (Node) |
| RF-09 | Solo un cliente puede comprar. Visitantes ven una invitación a iniciar sesión; vendedor y administrador ven un aviso. | `POST /boletas` solo CLIENTE (403 para otros) | Carrito, ProductCard, Header; EP2-15 |
| RF-10 | Datos de entrega autocompletados con el perfil del servidor; domicilio requiere región, comuna y dirección. | `GET /auth/me` | DeliveryForm, commerceService; EP2-01 a EP2-04 |
| RF-11 | La compra crea una boleta con su detalle. El frontend envía solo producto, color y cantidad; el servidor calcula precios y total, y descuenta stock. Sin stock se rechaza. | `POST /boletas` (201, 409) | checkoutService; PAG-01 a PAG-08 |
| RF-12 | El cliente consulta sus pedidos y su detalle; no puede ver pedidos ajenos. | `GET /boletas/mias`, `GET /boletas/{id}` (404 si es ajeno) | Pedidos; EP2-07 |
| RF-13 | Vendedor y administrador consultan todas las boletas; solo el administrador cambia su estado. | `GET /boletas` (ADMIN, VENDEDOR), `PATCH /boletas/{id}/estado` (ADMIN) | Pedidos; EP2-08, EP2-09 |
| RF-14 | El administrador lista usuarios, crea usuarios con rol y cambia roles; no puede quitarse su propio rol de administrador. | `GET`, `POST /usuarios`, `PATCH /usuarios/{id}/rol` (ADMIN) | GestionUsuarios; EP2-10, EP2-11 |
| RF-15 | La API está documentada en Swagger, con esquema Bearer para probar rutas privadas. | springdoc / OpenApiConfig | Anexo 2 y Anexo 3 |
| RF-16 | Contenido editorial (Nosotros, Blog, Contacto) y tema claro/oscuro se mantienen de la V2. | — | Contenido, ThemeProvider; pruebas de tema |

## 4. Reglas de negocio

- El registro público crea siempre un Cliente. Vendedores y administradores los crea un administrador; el primer administrador se crea al iniciar el backend con variables de entorno.
- Contraseña: mínimo 10 caracteres, con letra, número y uno de los símbolos `% & $ # / ( ) = " !`. Correos permitidos: `@gmail.com`, `@duoc.cl` y `@profesor.duoc.cl`.
- Las contraseñas se guardan cifradas con BCrypt y nunca se devuelven en las respuestas.
- Solo el rol Cliente puede comprar. El administrador no compra.
- El dueño de una boleta es el usuario del token; los datos de entrega (destinatario, teléfono, dirección) se guardan aparte.
- El precio de cada línea y el total los calcula el servidor con el precio vigente del producto. El stock se descuenta en la misma operación; si no alcanza, la compra se rechaza completa.
- Estados de boleta: Pendiente, En preparación, Enviado, Entregado y Cancelado. Solo el administrador los cambia.
- Un producto se identifica por su ID, que no se modifica al editar.

## 5. Requisitos no funcionales

| ID | Criterio | Evidencia |
|---|---|---|
| RNF-01 | Backend en capas (controlador, servicio, repositorio, DTO) con Spring Boot 4 y Java 21. | Código en `albedo-backend` |
| RNF-02 | Base de datos relacional PostgreSQL 17 con JPA/Hibernate. | Tablas usuarios, roles, usuario_roles, productos, producto_colores, categorias, boletas, detalle_boleta |
| RNF-03 | Seguridad: Spring Security sin sesión de servidor (STATELESS), JWT firmado (HS512) con expiración, permisos por rol en cada ruta, CORS limitado al origen del frontend. | SecurityConfig, JwtService |
| RNF-04 | Secretos fuera del código: contraseña de la base, clave JWT y datos del administrador inicial van en `.env`, excluido de Git. | `.gitignore`, `.env.example` |
| RNF-05 | Errores con formato uniforme `{codigo, mensaje}` y código HTTP adecuado (400, 401, 403, 404, 409). | Manejadores de excepciones |
| RNF-06 | Rutas versionadas (`/api/v1`) y documentadas en Swagger. | `/swagger-ui.html` |
| RNF-07 | Frontend en TypeScript estricto, responsive y accesible (etiquetas, foco, mensajes). | Build, lint y pruebas de UI |
| RNF-08 | Pruebas automatizadas: Jasmine/Karma (101) y Node (56) en el frontend, con el backend simulado. | `npm run test:unit`, `npm test` |
| RNF-09 | Historial de commits claro en repositorios públicos. | GitHub |

## 6. Modelo de datos

`USUARIO` (id, run, nombre, apellidos, correo, contraseña cifrada, fecha de nacimiento, dirección) ↔ `ROLES` mediante `USUARIO_ROLES`.
`USUARIO` 1—N `BOLETA` (número de orden, fecha, estado, total, datos de entrega).
`BOLETA` 1—N `DETALLE_BOLETA` (producto, color, cantidad, precio unitario, subtotal).
`PRODUCTO` (id, nombre, descripción, precio, stock, stock crítico, imagen, colores) N—1 `CATEGORIA`.

## 7. Límites

- El pago y el envío son simulados; no se piden ni guardan datos bancarios.
- No hay recuperación de contraseña por correo ni verificación de identidad.
- La configuración está pensada para ejecución local (HTTP, `localhost`). Producción requeriría HTTPS, gestión de secretos y despliegue.
- Las páginas de `Sitio Old` (primera etapa) se conservan como antecedente y siguen usando localStorage; no forman parte de la integración EP3.

## 8. Aceptación

Se acepta cuando: el backend arranca contra PostgreSQL y responde en Swagger; los cuatro actores recorren sus flujos en el frontend (registro, login, compra, pedidos, gestión de productos, estados y usuarios) con los permisos indicados; las pruebas automatizadas pasan; y la documentación (Anexo 2, Anexo 3, manual de usuario y README) coincide con el sistema entregado.
