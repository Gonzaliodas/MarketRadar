# Modelo relacional — MarketRadar 0.3

## Diagrama entidad-relación

```mermaid
erDiagram
    CATEGORY ||--o{ PRODUCT : clasifica
    PRODUCT ||--o{ LISTING : agrupa
    LISTING ||--o{ PRICE_OBSERVATION : registra
    USER ||--o{ WATCHED_PRODUCT : guarda
    USER ||--o{ SESSION : inicia
    PRODUCT ||--o{ WATCHED_PRODUCT : aparece

    CATEGORY {
        string id PK
        string slug UK
        string name UK
    }
    PRODUCT {
        string id PK
        string categoryId FK
        string name
    }
    LISTING {
        string id PK
        string productId FK
        string source
        string externalId
        string seller
        string currency
        decimal currentPrice
    }
    PRICE_OBSERVATION {
        string id PK
        string listingId FK
        decimal price
        datetime observedAt
    }
    USER {
        string id PK
        string email UK
        string passwordHash
    }
    SESSION {
        string id PK
        string userId FK
        datetime expiresAt
    }
    WATCHED_PRODUCT {
        string userId PK, FK
        string productId PK, FK
        datetime createdAt
    }
```

User y WatchedProduct almacenan las cuentas y favoritos privados. Session permite revocar sesiones. Como invitado el seguimiento continúa siendo local al navegador.

## ¿Por qué tres tablas comerciales?

Producto: representa el producto que comparamos.
Publicación: cada vendedor tiene su propia oferta, precio y moneda.
Observación de precio: conserva el precio en un momento concreto. No se sobrescribe el historial al cambiar el precio actual.

Category evita repetir el nombre de la categoría y organiza los productos. La clave única de publicación es (source, externalId), y la clave única de observación es (listingId, observedAt). Los importes utilizan DECIMAL(12,2) para almacenar cantidades monetarias sin representar centavos como números binarios de punto flotante en la base de datos.

## Ejercicio SQL en pgAdmin

Ejecutar en la base marketradar, después de db:seed:

```sql
SELECT p.name AS producto,
       COUNT(l.id) AS ofertas,
       MIN(l."currentPrice") AS menor_precio,
       MAX(l."currentPrice") AS mayor_precio
FROM "Product" AS p
JOIN "Listing" AS l ON l."productId" = p.id
WHERE l.active AND l.source = 'demo' AND l.currency = 'PEN'
GROUP BY p.id, p.name
ORDER BY menor_precio;
```

La consulta calcula cuántas publicaciones ficticias tiene cada producto y sus precios mínimo y máximo.

## Flujo de lectura

React -> GET /api/products -> Express -> repositorio PostgreSQL -> Prisma -> PostgreSQL.
La API transforma relaciones en un objeto JSON cómodo para React. La tendencia muestra el menor precio observado por día, hasta siete días de los datos almacenados (días históricos ficticios). La versión inicial solo compara publicaciones de demostración activas en PEN.

## Advertencias

- No son datos reales de mercado, ni siquiera en modo PostgreSQL.
- No existe todavía un proceso automático de captura de observaciones.
- Las contraseñas se guardan como hashes scrypt; no se almacenan en texto plano.
- Los archivos de configuración .env se excluyen de Git y de los ZIP entregables.
