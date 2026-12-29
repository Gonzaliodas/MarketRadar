# Fuentes externas — MarketRadar v0.5

## BCRP: integración pública que no requiere una cuenta
- Servicio oficial: https://estadisticas.bcrp.gob.pe/estadisticas/series/api/
- Serie diaria PD04638PD: tipo de cambio interbancario de **venta**, soles por dólar.
- Se consultan hasta 45 días recientes para seleccionar la última observación válida disponible a la fecha peruana. Se descartan las observaciones no disponibles (`n.d.`), inválidas o futuras.
- El frontend llama a Express; Express consulta el proveedor por HTTPS. La respuesta incluye fuente, serie, moneda base y destino, tasa, fecha de observación, fecha de consulta y estado de caché. Caché en memoria de 15 minutos, no persistente. Se conserva un dato anterior hasta 24 horas ante fallos, con aviso de caché desactualizada; también se advierte cuando la observación excede siete días.
- Si el BCRP agrega un aviso PHP conocido después de un objeto JSON completo, se lee únicamente el JSON válido y se indica el aviso al usuario; jamás se reconstruye una respuesta incompleta. Otros errores, rechazos o contenido HTML sin JSON válido se muestran como fallo; no se generan datos ficticios. Hay un segundo intento con una ventana temporal ligeramente distinta ante error de respuesta.
- «Actualizar» vuelve a consultar el backend, que puede responder con su caché. Introduce una cantidad en USD, se multiplica por la tasa y puedes enviarla como costo de adquisición en PEN a la calculadora. El valor se redondea a dos decimales allí.
- La tasa no es una cotización ejecutable de banco, tarjeta o casa de cambio. No incluye sus márgenes y comisiones.

## Mercado Libre Perú: OAuth en v0.5

Sigue [oauth-mercadolibre.md](oauth-mercadolibre.md). El token manual de v0.4 ya no se utiliza en el servidor de v0.5. Los tokens los devuelve Mercado Libre al completar OAuth; se cifran por usuario y se renuevan sin pedir que se copien manualmente. La integración permanece desactivada hasta completar la configuración. La prueba con credencial legítima y cuenta real sigue pendiente.

### Qué consulta
- `GET /products/search`: sitio MPE, productos activos, por texto o código de barras. Devuelve identificadores, nombre, dominio y estado. No representa los precios reales de competidores.
- `GET /users/me`, `GET /users/{id}/items/search` (publicaciones activas de la cuenta autorizada) y `GET /items/bulk`: detalles de hasta 20 publicaciones propias, moneda PEN.
- Ni scraping, ni modificación de publicaciones, ni comparación de precios de vendedores ajenos. La disponibilidad depende de las políticas y permisos del proveedor.

### Arquitectura y seguridad
React → Express (/api/integrations) → proveedor HTTPS → validación y normalización → React.
Los secretos se quedan en el servidor. La cuenta local autorizada se comprueba a partir de la sesión del backend. Se usan destinos fijos, límites de longitud, tiempo máximo por solicitud, limitación de consultas y respuestas sin detalles internos de los proveedores. El tipo de cambio BCRP y el estado de configuración son públicos; catálogo y publicaciones de Mercado Libre requieren una sesión autorizada. La información de publicaciones no se guarda en PostgreSQL; sí se guardan las credenciales cifradas y los intentos OAuth en las dos nuevas tablas. Se mantiene el catálogo interno de prueba aislado.

Para producción falta migrar a Prisma mantenido, validar el OAuth con el proveedor, completar la revocación remota y revisar la operación segura de credenciales, y revisar permisos, límites, HTTPS y seguridad general.
