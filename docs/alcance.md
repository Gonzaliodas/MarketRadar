# Alcance y objetivos

**Problema:** vendedores pequeños necesitan comparar precios y entender los costos comerciales.
**Usuario objetivo:** emprendedor de comercio electrónico en Perú.
**MVP 0.1:** dashboard, catálogo filtrable, seguimiento local y cálculo de rentabilidad.
**Incremento 0.2:** PostgreSQL, Prisma, migraciones, seed y API que consulta un repositorio; modo en memoria opcional.
**Incremento 0.3:** cuentas, JWT, sesiones revocables y favoritos por usuario.
**Criterios de aceptación 0.2:** sin duplicados al repoblar, relaciones y restricciones de precio, datos consultables desde la API, filtros consistentes, fuente demo visible, sin fallback silencioso ante fallo de BD.

## Siguientes incrementos
1. Migrar Prisma a una versión mantenida y revisar seguridad antes del despliegue.
2. Registro de aplicación en el marketplace autorizado y pruebas de OAuth con las credenciales del propietario; tokens solo en servidor.
3. Reemplazar el catálogo demo con endpoints reales tras confirmar permisos y límites.
4. Captura periódica de precios, alertas y documentación OpenAPI.
5. Pruebas visuales, despliegue y publicación del repositorio, sin secretos.

No prometer cobertura de todos los marketplaces ni presentar los datos de demostración como datos reales.
