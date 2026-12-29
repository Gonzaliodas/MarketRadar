# Verificación v0.3.0

- npm audit: 0 vulnerabilidades conocidas reportadas en el árbol instalado durante la verificación. No equivale a una auditoría completa de seguridad.
- Generación Prisma y compilación TypeScript/Vite correctas.
- PostgreSQL 18.7 temporal: dos migraciones aplicadas; catálogo inicial cargado.
- 12 pruebas automatizadas superadas con BD temporal, incluidas pruebas de hash con sal diferente, limitación de intentos, modo invitado sin credenciales, registro, login, rechazo de JWT alterado, caducidad, revocación al cerrar sesión, protección contra origen no permitido y separación de favoritos entre dos usuarios.
- Navegador local con BD temporal: diseño de escritorio (1440 px) y móvil (390 px), registro, login, seguimiento de invitado separado, favoritos privados persistentes al entrar de nuevo, cierre de sesión y ausencia de desbordamiento horizontal en móvil.
- Prisma 6.12.0 y dotenv preservan la solución temporal de compatibilidad de v0.2. Migrar a versión mantenida antes del despliegue.

Pendiente: comprobar en el entorno del usuario Windows, integrar API externa, añadir funcionalidades de seguridad necesarias para una aplicación pública y desplegar.

# Verificación v0.4.0

- 21 pruebas automatizadas superadas, incluidas las dos de PostgreSQL ejecutadas con un clúster temporal 19.0 beta de pruebas, no la base personal. Las dos migraciones anteriores se aplicaron correctamente.
- TypeScript y Vite compilan. npm audit: 0 vulnerabilidades conocidas reportadas en esta ejecución.
- Consulta HTTPS real al BCRP desde el backend: serie PD04638PD, última observación válida 28/12/2026, 3.49857142857143 PEN por USD. La respuesta incluía un aviso de proveedor después del JSON válido; se marcó providerWarning. Una respuesta válida independiente también se verificó con curl.
- Navegador: interfaz de Fuentes externas usando la respuesta real capturada del BCRP, conversión de USD 100 a PEN 349.86, traslado del costo a Rentabilidad, estado de Mercado Libre sin configurar, diseño de escritorio 1440 px y móvil 390 px sin desbordamiento.
- Mercado Libre: pruebas controladas de contrato y permisos, no consulta real autorizada. Pendientes: credencial legítima, comprobación con cuenta de vendedor real, OAuth completo y renovación. Los datos demo siguen aislados.
- No se modificó el esquema de datos en v0.4. Pendiente probar desde Windows del usuario y preparar despliegue seguro.

# Verificación v0.5.0

- PostgreSQL 18.7 temporal: aplicadas las tres migraciones y **26 pruebas automatizadas superadas** sin omisiones. Las pruebas OAuth usan respuestas simuladas; se verificaron configuración HTTPS, cifrado autenticado, parámetros OAuth/PKCE, sesión y state de un solo uso, rechazo de un sitio distinto de Perú, aislamiento de cuenta local, rotación concurrente de refresh token, invalid_grant y desconexión.
- TypeScript/Vite compilan; npm audit reporta 0 vulnerabilidades conocidas en esta ejecución (no sustituye auditoría de seguridad).
- Navegador aislado HTTPS con certificado desechable y proveedor simulado: inicio de sesión, redirección a autorización, callback real hacia el servidor local, conservación de sesión segura, vinculación, listado de publicaciones de prueba, desconexión, 1440 px y 390 px sin desbordamiento.
- El BCRP mantiene la implementación de v0.4 previamente probada con el proveedor real. No se obtuvo ni usó ningún Client Secret, token o cuenta real de Mercado Libre.
- Pendientes: registro de la app en DevCenter y aceptación del callback HTTPS local (no verificada), autorización real, prueba en Windows del usuario y validación de permisos y disponibilidad de los endpoints con el proveedor. Desvincular elimina tokens locales, no revoca el permiso remoto.

# Verificación v0.6.0

- Prisma 7.10.1 con adaptador PostgreSQL y configuración de migración separada. Overrides reproducibles de Effect 3.22.6 y mysql2 3.27.0; npm audit reportó 0 vulnerabilidades conocidas durante las pruebas.
- PostgreSQL 18.7 temporal: las tres migraciones se aplicaron y las **29 pruebas** finalizaron correctamente, sin omisiones. Se comprobó la persistencia, las sesiones, el OAuth simulado y la cuenta de propietario creada una sola vez, sin registro público, cookies Secure/HttpOnly, rechazo de origen no permitido, cabeceras de seguridad y origen HTTPS detrás de un proxy simulado.
- Generación Prisma y compilación TypeScript/Vite correctas.
- Se agregó render.yaml (plan Free), workflow CI y guía de despliegue con Neon independiente, sin transferir datos privados ni claves.
- La URL pública, el comportamiento del proxy real, la conexión al Neon del usuario y la autorización de Mercado Libre aún no se han verificado. El modo público es una demo acotada, no producción auditada. No se han trasladado datos ni credenciales de la cuenta del usuario.
