# MarketRadar v0.6: demo pública HTTPS con Render, Neon y GitHub

Objetivo: publicar frontend, backend y base de demostración; obtener una URL HTTPS real para el formulario de Mercado Libre Perú. No se expone el servidor de desarrollo ni se traslada la base personal. No es un servicio SaaS multiusuario: es una demo de portafolio con acceso privado del propietario.

## 1. Código en GitHub (Windows, VS Code)

Extrae MarketRadar-v0.6.zip en una carpeta distinta de v0.5. Abre la carpeta **MarketRadar** (raíz de package.json y render.yaml). Antes de subir, verifica que no haya archivos .env, certificados, credenciales, dumps, node_modules ni dist. .gitignore excluye secretos, pero no garantiza detectar un secreto que se haya pegado en un archivo fuente. El ZIP original limpio no contiene tus datos.

Crea un repositorio nuevo privado en https://github.com/new, llamado MarketRadar. Para subir desde tu PC usando Git, crea el repositorio **vacío** (sin README, licencia ni .gitignore); si ya tiene README, clónalo primero a otra carpeta y copia allí los archivos fuente limpios de v0.6 sin sobrescribir .git. Si ChatGPT subirá el código por ti, puedes crear el repo con README y dar acceso exclusivamente a ese repositorio desde la conexión de GitHub.

Para un repo vacío y Git configurado con tu cuenta, desde la raíz en CMD:

```cmd
git init
git add .
git status --short
git commit -m "MarketRadar v0.6 - demo publica"
git branch -M main
git remote add origin https://github.com/Gonzaliodas/MarketRadar.git
git push -u origin main
```

Si el repositorio tiene otro nombre, usa el URL que GitHub te da. Verifica **git status** antes de commit y no fuerces un push si existe historial. El repo puede seguir privado; Render necesita la autorización de GitHub.

## 2. PostgreSQL nuevo (Neon)

En https://neon.com/ crea una cuenta y proyecto **MarketRadar** en el plan Free. Crea una BD nueva (puedes usar la predeterminada del proyecto). Elige una región cercana a la región de Render. No importes tu base existente. En el dashboard de Neon, abre Connect y guarda exclusivamente en el panel privado de Render dos URL completas:

- DATABASE_URL: conexión **pooled** (pooler).
- DIRECT_URL: conexión **direct** (sin pooler), para las migraciones.

Las dos deben ser de esa misma base remota, incluir la contraseña y TLS (`sslmode=require` o `sslmode=verify-full`). Conserva los parámetros proporcionados por Neon. No pegues las URL en GitHub, capturas, chat ni frontend. Neon administra su PostgreSQL; no necesitas pgAdmin para este proceso.

## 3. Render: publica la aplicación completa

En https://dashboard.render.com/ inicia sesión y vincula tu GitHub. Opción sencilla: New > Blueprint y elige el repositorio MarketRadar que contiene render.yaml. La configuración solicita DATABASE_URL, DIRECT_URL y JWT_SECRET. Comprueba que sea un Web Service **Free**, sin servicios de pago. Si el nombre marketradar está ocupado, modifica el nombre al desplegar (el hostname real lo asigna Render).

También puedes crear manualmente New > Web Service con estos valores (raíz del repo, no client ni server):

| Campo | Valor |
|---|---|
| Runtime | Node |
| Branch | main (o rama que contiene v0.6) |
| Root Directory | vacío |
| Instance Type | Free |
| Build Command | npm ci --include=dev && npm run db:generate && npm run build |
| Start Command | npm run start:cloud |
| Health Check Path | /api/health |

Variables privadas en Environment:

| Nombre | Valor |
|---|---|
| PUBLIC_DEMO | true |
| COOKIE_SECURE | true |
| DATABASE_URL | URL pooled de Neon, con TLS |
| DIRECT_URL | URL direct de Neon, con TLS |
| JWT_SECRET | 64 caracteres hexadecimales aleatorios |
| OWNER_EMAIL | opcional, correo privado del propietario |
| OWNER_INITIAL_PASSWORD | opcional, contraseña inicial única de 16 a 128 caracteres |

Genera JWT_SECRET en CMD o PowerShell, con Node 22.12+ o 24 LTS:

```cmd
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copia ese resultado solamente a Render. Para activar la cuenta privada, usa OWNER_EMAIL y OWNER_INITIAL_PASSWORD; al primer arranque se crea si no existe. Una vez que confirmes que puedes acceder, elimina OWNER_INITIAL_PASSWORD de Render. El inicio no restablece una contraseña ya creada. No incluyas el archivo server/.env local. No ajustes PORT manualmente, no cargues certificados locales ni actives TLS_KEY_PATH o TLS_CERT_PATH. Render provee HTTPS y RENDER_EXTERNAL_URL; solo si utilizas un dominio propio, configura APP_ORIGIN con el origen HTTPS exacto sin barra final. 
El inicio valida las variables, aplica las migraciones, carga el catálogo ficticio (sin datos personales) e inicia Express, que sirve los archivos compilados de React. No uses npm run dev en Render. GitHub Actions ejecuta las pruebas unitarias y build; las pruebas de persistencia requieren una BD temporal adicional.

## 4. Comprobar el despliegue

Espera a que Render marque el servicio Live y copia **la URL que realmente asignó**. No inventes un hostname. Abre la URL y luego /api/health; debe devolver `status: ok`, `version: 0.6.0`, `storage: postgresql` y `mode: public-demo`. Comprueba Explorar productos, Rentabilidad, Fuentes externas y acceso del propietario (si configuraste la cuenta). Sin credenciales, los visitantes permanecen invitados y el registro de cuentas está deshabilitado. Las instancias gratuitas pueden suspenderse por inactividad; el primer acceso puede demorar.

## 5. Completar Mercado Libre Perú

Abre https://developers.mercadolibre.com.pe/devcenter/ con tu cuenta. Para el campo que solicita dominio público, introduce el HTTPS real de MarketRadar. El Redirect URI es esa misma URL, seguida exactamente por:

```
/api/integrations/mercadolibre/callback
```

No uses localhost, una URL ficticia ni un callback ajeno. Render proporciona HTTPS público; **eso no garantiza que Mercado Libre apruebe el dominio compartido onrender.com ni la app**. Si el portal rechaza ese dominio por sus reglas, necesitarás un dominio propio que controles, configurarlo en Render y usar ese HTTPS exacto. No compres nada sin decidirlo antes.

Completa el formulario con el nombre MarketRadar, descripción «Consulta de catálogo y publicaciones propias para análisis de rentabilidad y seguimiento comercial», unidad Mercado Libre y permisos mínimos de lectura y renovación de tokens que requiera el flujo (read/offline_access). Una vez autorizada la aplicación, inicia sesión con tu cuenta privada de MarketRadar y abre /api/auth/me en el mismo navegador; guarda el valor user.id. Es el ID interno de MarketRadar, no tu ID de vendedor.

En las variables privadas de Render agrega:

- ML_CLIENT_ID: APP ID de DevCenter.
- ML_CLIENT_SECRET: secreto de DevCenter.
- ML_TOKEN_KEY: otra clave aleatoria de 64 caracteres hexadecimales, distinta a JWT_SECRET.
- ML_ALLOWED_USER_ID: el ID interno anterior.
- ML_PKCE: true si habilitaste PKCE en DevCenter; false si no.

Guarda y vuelve a desplegar. En Fuentes externas, pulsa Conectar Mercado Libre, inicia sesión en el sitio oficial, revisa y concede únicamente los permisos necesarios. Luego verifica las consultas permitidas. Si Mercado Libre devuelve 403, revisa permisos y aprobación; no fuerces accesos. Los datos de la cuenta de vendedor nunca se muestran a invitados. No se finge ningún dato real del marketplace.

## 6. Desarrollo local separado

Conserva tu v0.5 y tu base local. Para desarrollar v0.6, copia tu configuración local privada a server/.env, comprueba que PUBLIC_DEMO=false, conserva DATABASE_URL local y JWT_SECRET, y ejecuta npm ci, npm run db:generate, npm run db:deploy, npm run dev. No copies variables ni credenciales de la nube a tu entorno local. v0.6 conserva el esquema v0.5. Usa Node 22.12+ o 24 LTS (preferible 24).

Limitaciones: despliegue demo de bajo tráfico con límites en memoria por instancia, no una plataforma de producción auditada. Revisa los términos y límites vigentes de los planes Free, disponibilidad, respaldos, uso de datos y permiso de Mercado Libre. No se han creado ni autorizado cuentas de terceros desde el ZIP. No hay URL pública hasta terminar el despliegue.

Documentación:
- https://render.com/docs/web-services
- https://render.com/docs/blueprint-spec
- https://render.com/docs/free
- https://neon.com/docs/connect/connect-from-any-app
- https://developers.mercadolibre.com.pe/autenticacion-y-autorizacion
