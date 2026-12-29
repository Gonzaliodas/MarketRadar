# MarketRadar — v0.6.0

Aplicación web Full Stack de inteligencia comercial de Gonzalo. Catálogo comparativo, cálculo de rentabilidad, seguimiento de productos y cuentas privadas con PostgreSQL.

> El catálogo interno y sus tendencias siguen siendo de demostración. La sección Fuentes externas consulta el tipo de cambio oficial del BCRP y permite vincular una cuenta autorizada de Mercado Libre Perú mediante OAuth con tokens cifrados. No mezcla datos ficticios con datos de terceros. Incluye un modo demostración pública HTTPS, de bajo tráfico, con acceso de propietario. Sigue el [despliegue Render + Neon](docs/despliegue-render-neon.md); no expongas el servidor de desarrollo a Internet.

## 1. Requisitos
- Node.js 22.12+ o 24 LTS (recomendado 24), npm y Visual Studio Code.
- PostgreSQL y pgAdmin para las cuentas y el catálogo persistente.
- Git (opcional, recomendado).

El ZIP trae el código completo. No incluye node_modules, archivos .env reales, bases de datos ni credenciales. Si usas v0.5 o anterior, **detén los servidores y conserva tu carpeta anterior como respaldo**. Extrae v0.6 en otra carpeta, no sobrescribas tus cambios personales. Puedes copiar tu `server/.env` local anterior a la nueva carpeta si ya configuraste PostgreSQL y conservar JWT_SECRET si ya lo configuraste. No copies node_modules.

## Actualizar desde v0.4/v0.5 con PostgreSQL listo

1. Detén el servidor anterior con Ctrl+C. Conserva la carpeta y la BD como respaldo.
2. Extrae el ZIP en una carpeta nueva; abre la que contiene package.json en VS Code.
3. Copia solo tu archivo anterior `server/.env` a `server/.env` de la nueva carpeta. No lo compartas.
4. Desde la raíz, ejecuta `npm ci`, `npm run db:generate`, `npm run db:deploy` y `npm run dev`.
5. Abre http://localhost:5173 y entra en **Fuentes externas**. La migración v0.5 añade MercadoLibreConnection y MercadoLibreAttempt, sin borrar datos existentes. No vuelvas a ejecutar seed si tu catálogo ya funciona.

## 2. Prueba rápida como invitado

Abre la carpeta MarketRadar (la que contiene package.json) con VS Code. En su terminal integrada ejecuta:

```sh
npm ci
npm run dev
```

Abre http://localhost:5173. El backend escucha en http://127.0.0.1:3001 (modo local). No necesitas crear un .env para iniciar como invitado. Los comandos utilizan dotenv en lugar de --env-file-if-exists y Prisma 7.10.1 utiliza el adaptador PostgreSQL. Si quieres usar la BD, genera el cliente con npm run db:generate.

## 3. Activar PostgreSQL y las cuentas

1. Detén dev con Ctrl+C. En pgAdmin abre tu servidor PostgreSQL. Crea una base nueva llamada `marketradar` si aún no existe; si vienes de v0.2 puedes reutilizar la tuya (la migración nueva no elimina tablas ni datos).
2. En VS Code, dentro de la carpeta server, crea el archivo .env si no existe. Puedes copiar .env.example; no sustituyas la configuración que ya funciona.
3. Configura la conexión. Cambia TU_PASSWORD por la contraseña real de tu usuario de PostgreSQL (codifica en URL caracteres reservados como @ → %40). Si tu usuario/puerto es otro, ajusta esos campos.
   ```dotenv
   DATABASE_URL="postgresql://postgres:TU_PASSWORD@localhost:5432/marketradar?schema=public"
   PORT=3001
   JWT_SECRET=
   COOKIE_SECURE=false
   ```
4. Genera un secreto JWT **privado para tu equipo** desde la terminal:
   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
   Copia los 64 caracteres generados después de JWT_SECRET=. No los compartas ni los subas a GitHub. El archivo .env está excluido en .gitignore.
5. Desde la raíz ejecuta:
   ```sh
   npm run db:generate
   npm run db:deploy
   npm run db:seed
   npm run dev
   ```
   Las migraciones añaden Session, MercadoLibreConnection y MercadoLibreAttempt; conservan Category, Product, Listing, PriceObservation, User y WatchedProduct. Seed carga/restaura los registros ficticios (no elimina las cuentas y favoritos). Si no hay URL o secreto válido, el acceso por cuenta permanece desactivado.
6. Abre http://localhost:5173, entra en **Mi cuenta**, selecciona **Crear cuenta** y utiliza un correo de práctica y una contraseña única de al menos 12 caracteres.
7. Guarda un producto, cierra sesión y vuelve a entrar: el producto debe aparecer en Seguimiento. Los favoritos previos de invitado permanecen en el navegador por separado. No utilices una contraseña real que uses en otros servicios.

## 4. Arquitectura y API
| Método | Ruta | Propósito |
|---|---|---|
| GET | /api/health | Estado y versión del servidor |
| GET | /api/products | Catálogo de prueba |
| POST | /api/profit | Rentabilidad |
| GET | /api/auth/me | Estado de autenticación |
| POST | /api/auth/register | Registro e inicio de sesión |
| POST | /api/auth/login | Inicio de sesión |
| POST | /api/auth/logout | Revocación de sesión |
| GET | /api/integrations/exchange-rate | Tipo USD/PEN oficial del BCRP |
| GET | /api/integrations/mercadolibre/status | Estado de autorización local |
| POST | /api/integrations/mercadolibre/authorize | Inicia OAuth (sesión + origen autorizado) |
| GET | /api/integrations/mercadolibre/callback | Valida state y completa OAuth |
| POST | /api/integrations/mercadolibre/disconnect | Elimina tokens locales (sesión + origen autorizado) |
| GET | /api/integrations/mercadolibre/catalog?q=... | Catálogo identificado de Perú (requiere permiso) |
| GET | /api/integrations/mercadolibre/listings | Hasta 20 publicaciones propias activas (requiere permiso) |
| GET | /api/watchlist | IDs del usuario autenticado |
| PUT | /api/watchlist/:productId | Guardar |
| DELETE | /api/watchlist/:productId | Quitar |

Las mutaciones autenticadas usan el header X-MarketRadar-Request: 1. El frontend lo incorpora automáticamente y las cookies se envían en peticiones del mismo origen. Las rutas de seguimiento obtienen el ID de usuario de la sesión validada en el servidor, no de la entrada del cliente. Véase docs/autenticacion.md para el flujo detallado.

Consulta [docs/oauth-mercadolibre.md](docs/oauth-mercadolibre.md) para la guía anterior de OAuth en Windows y HTTPS local (Mercado Libre rechazó localhost; usa la guía de despliegue público), y [docs/integraciones.md](docs/integraciones.md) para el BCRP y las consultas externas.

## 5. Pruebas y compilación
```sh
npm audit
npm test
npm run build
npm start
```
Con el build se sirve también desde http://localhost:3001. No arranques start al mismo tiempo que dev.

Pruebas normales: casos sin BD. Para las dos pruebas de integración PostgreSQL, usa exclusivamente una base **temporal, desechable, exclusiva y migrada** al configurar TEST_DATABASE_URL; no la base personal ni producción. Las pruebas siembran datos y crean/eliminan cuentas de prueba.

## 6. Próximas etapas
- Migración de Prisma a una versión mantenida antes del despliegue. La auditoría actual no sustituye una auditoría de seguridad.
- Validación de OAuth y consultas con una aplicación de DevCenter y una cuenta vendedora real; las pruebas del proveedor son controladas, no se usó una credencial real.
- Historial automatizado y alertas.
- Antes de servir al público: HTTPS, COOKIE_SECURE=true, APP_ORIGIN exacto, configuración de proxy/protección distribuida, verificación de correo, recuperación de contraseña, pruebas y revisión de seguridad.
- GitHub y despliegue. No hay repositorio remoto creado.

## 7. Tu práctica
Inspecciona las tablas User, Session y WatchedProduct en pgAdmin o con npm run db:studio. Observa que passwordHash no contiene la contraseña original, el JWT no está en localStorage y cada producto guardado está asociado a una cuenta.
