# MarketRadar — Vincular Mercado Libre Perú (OAuth 2.0)

**Actualización v0.6:** el portal rechazó localhost. Para registrar la aplicación y vincular la cuenta real, sigue [despliegue en Render + Neon](despliegue-render-neon.md). Esta guía conserva el procedimiento HTTPS local de v0.5 como referencia de desarrollo, no como solución aceptada por el portal.

> Versión local para práctica profesional. El flujo está implementado y probado con un proveedor simulado y PostgreSQL temporal; falta autorizar una aplicación real en DevCenter. El catálogo interno continúa siendo de demostración. No abras el servidor de desarrollo a Internet.

## 1. Actualizar el proyecto sin perder los datos

Detén el servidor anterior (Ctrl+C). Conserva la carpeta v0.4 y una copia de seguridad de tu base. Extrae v0.5 en carpeta separada y copia tu antiguo **server/.env** a la nueva carpeta. Conserva DATABASE_URL y JWT_SECRET. No copies node_modules. Desde la raíz de MarketRadar en la terminal VS Code (CMD):

```cmd
npm ci
npm run db:generate
npm run db:deploy
npm run dev
```

La migración añade dos tablas; no necesitas otra base de datos. No ejecutes seed si ya tienes datos. Abre http://localhost:5173. Inicia sesión en MarketRadar y abre http://localhost:5173/api/auth/me en el mismo navegador; anota el campo user.id (no correo, no ID de vendedor). Es la cuenta local autorizada.

## 2. Registrar la aplicación oficial

Ve a https://developers.mercadolibre.com.pe/ y abre DevCenter/Mis aplicaciones. Inicia sesión con tu propia cuenta. Consulta https://developers.mercadolibre.com.pe/primeros-pasos-in-house y https://developers.mercadolibre.com.pe/autenticacion-y-autorizacion.

- Nombre: MarketRadar (elige variante si no es único).
- Descripción: «Consulta de catálogo y publicaciones propias para análisis de rentabilidad y seguimiento comercial».
- Unidad de negocio: Mercado Libre, no Mercado Pago.
- Scopes: read (solo lectura) y offline_access para renovar credenciales. Permisos funcionales: Usuarios y los permisos de consulta del catálogo y publicaciones necesarios; no solicites escritura, mensajes, pagos, publicidad ni otros permisos innecesarios.
- Redirect URI: **https://localhost:3443/api/integrations/mercadolibre/callback** (candidato para desarrollo local). El proveedor exige HTTPS y coincidencia exacta del URI registrado; no hemos podido confirmar que DevCenter acepte localhost. Si lo rechaza, no lo fuerces: hace falta un origen HTTPS admitido por el proveedor, con el mismo callback. No uses un callback de terceros ajeno ni compartas códigos de autorización. Consulta al usuario antes de publicar servicios.
- PKCE: si activaste la opción PKCE del portal, usa ML_PKCE=true. Se calcula S256 con verificador aleatorio. Si está desactivada, usa false y sigue utilizando state.

Obtendrás APP ID (Client ID) y Client Secret. **No pegues el secreto en el chat, capturas, frontend ni GitHub**. Solo en server/.env privado.

## 3. HTTPS local en Windows (solo si el proveedor acepta el URI local)

La sesión segura requiere HTTPS. Usa certificados de desarrollo confiables, no omitas las advertencias del navegador. Puedes usar mkcert (proyecto oficial https://github.com/FiloSottile/mkcert/releases). Descarga el ejecutable Windows de la arquitectura de tu equipo, renómbralo mkcert.exe y colócalo en una carpeta tools en la raíz del proyecto. Si ya tienes mkcert instalado, usa el comando mkcert directamente.

En CMD desde la raíz:

```cmd
mkdir server\certs
tools\mkcert.exe -install
tools\mkcert.exe -key-file server\certs\localhost-key.pem -cert-file server\certs\localhost.pem localhost 127.0.0.1
```

mkcert -install instala una autoridad de certificación de desarrollo de confianza local. Úsalo solamente en tu equipo de desarrollo, desde el binario oficial. No compartas la clave raíz de mkcert ni los archivos privados; server/certs/ y claves están excluidos de Git. Reinicia el navegador si es necesario. No uses los certificados de mkcert para publicar en Internet.

Detén npm run dev con Ctrl+C. Genera una clave de cifrado independiente con:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Completa las variables siguientes en **server/.env** (edita las que ya existen; no dupliques PORT ni COOKIE_SECURE, no borres DATABASE_URL ni JWT_SECRET):

```dotenv
PORT=3443
HOST=127.0.0.1
COOKIE_SECURE=true
APP_ORIGIN=https://localhost:3443
TLS_KEY_PATH=certs/localhost-key.pem
TLS_CERT_PATH=certs/localhost.pem
ML_CLIENT_ID=
ML_CLIENT_SECRET=
ML_TOKEN_KEY=
ML_ALLOWED_USER_ID=
ML_PKCE=true
```

- ML_CLIENT_ID: APP ID. ML_CLIENT_SECRET: secreto oficial de la app.
- ML_TOKEN_KEY: 64 caracteres hexadecimales recién generados, diferentes de JWT_SECRET. No pierdas esta clave: si cambia, habrá que desconectar y autorizar nuevamente.
- ML_ALLOWED_USER_ID: user.id que anotaste de tu cuenta local. Si usas otra cuenta local verás «Acceso restringido».
- ML_PKCE debe coincidir con la configuración de DevCenter.
- ML_ACCESS_TOKEN de v0.4 ya no se usa; quítalo del .env.

Compila y ejecuta el backend con la interfaz compilada (no Vite en 5173 durante OAuth):

```cmd
npm run build
npm start
```

Abre **https://localhost:3443**. La sesión HTTP antigua no se migra a HTTPS: inicia sesión de nuevo. Si aparece una advertencia de certificado, detente y corrige la configuración de confianza. En Fuentes externas → Mercado Libre Perú → Conectar Mercado Libre. Autoriza en el portal oficial con una cuenta vendedora peruana. El proveedor redirigirá a la pantalla de Fuentes externas. Una conexión exitosa muestra nombre e ID de vendedor, y habilita las consultas de catálogo y publicaciones propias.

Si el portal no acepta localhost, la misma app soporta un origen HTTPS exacto con proxy inverso (COOKIE_SECURE=true, APP_ORIGIN=https://tu-origen, callback exacto, servidor privado HTTP detrás del proxy, sin TLS_KEY_PATH/TLS_CERT_PATH). No despliegues esta app tal cual o abras túneles públicos sin revisar seguridad, permisos, acceso privado y configuración del proxy.

## 4. Qué aporta esta versión

- OAuth Authorization Code; state aleatorio ligado a la sesión local, hash de state en BD, 10 minutos, un solo uso. PKCE S256 cuando habilitado.
- Una sola cuenta local propietaria. Cookie HttpOnly/Secure, SameSite=Lax exclusivamente en modo OAuth HTTPS para permitir el retorno de navegación desde Mercado Libre; el resto conserva Strict. Las escrituras requieren header específico y control de origen; callback valida state y sesión.
- Intercambio de código por tokens en backend en el endpoint fijo del proveedor. Se verifica cuenta MPE y su ID.
- Access y refresh tokens cifrados con AES-256-GCM (IV aleatorio y contexto de usuario/vendedor/tipo), clave externa a BD. No se devuelven secretos al navegador. El refresh se realiza al consultar si el token vence en 60 segundos o menos; una fila User se bloquea en PostgreSQL durante la rotación para evitar uso simultáneo del refresh token de un solo uso. No hay renovación en segundo plano. Un fallo de red puede obligar a autorizar de nuevo.
- Desvincular elimina localmente los tokens e intentos asociados. **No revoca el permiso en Mercado Libre**; para revocar también ve a los permisos de aplicaciones autorizadas de tu cuenta Mercado Libre.
- Consultas exclusivamente de lectura, hasta 20 publicaciones propias activas en PEN y catálogo oficial de Perú. No compara precios reales de otros vendedores. Los permisos dependen de DevCenter.
- No se almacenan las publicaciones reales, ni se hace seguimiento automático de precios en v0.5.

## 5. Diagnóstico

| Estado | Qué revisar |
|---|---|
| Pendiente de autorización | Configuración completa, PostgreSQL migrado, JWT_SECRET y ML_TOKEN_KEY diferentes; HTTPS y COOKIE_SECURE=true. Reinicia el servidor. |
| Requiere sesión | Inicia sesión en la aplicación usando el origen HTTPS exacto. |
| Acceso restringido | ML_ALLOWED_USER_ID debe ser el ID de tu cuenta MarketRadar. |
| Listo para conectar | Haz clic en Conectar Mercado Libre y autoriza en el sitio oficial. |
| Callback inválido | La autorización caducó, se inició desde otra sesión o ya se usó. Inicia de nuevo. |
| Cuenta no peruana | Autoriza una cuenta del sitio MPE. |
| Fallo de autorización | Revisa URI exacto registrado, APP ID, Secret, permisos read/offline_access, PKCE y vigencia. No compartas los secretos. |
| Requiere reconexión | El refresh devolvió invalid_grant, o los tokens no pueden descifrarse. Autoriza de nuevo o desvincula. |
| 403 al consultar | Revisa el permiso funcional específico en DevCenter. No otorgues permiso de escritura solo para consultar. |

Fuentes oficiales: https://developers.mercadolibre.com.pe/primeros-pasos-in-house ; https://developers.mercadolibre.com.pe/autenticacion-y-autorizacion ; https://developers.mercadolibre.com.pe/es_ar/permisos-funcionales ; https://developers.mercadolibre.com.pe/gestion-de-identidades-y-accesos-oauth-y-tokens ; https://github.com/FiloSottile/mkcert

Para producción: revisar migración de Prisma a versión mantenida, HTTPS público válido, protección de proxy y límites distribuidos, gestión de secretos, revocación oficial, backups, verificación de correo, pruebas con cuenta legítima y auditoría de seguridad. No exponer esta versión de práctica tal cual.
