# Autenticación y autorización — v0.3

## Flujo

1. El formulario React envía correo y contraseña a Express en JSON.
2. El servidor valida datos y aplica un límite de 10 intentos de autenticación por IP cada 15 minutos.
3. En registro deriva un hash scrypt con una sal aleatoria por contraseña (N=32768, r=8, p=3); guarda correo y hash en User. En login comprueba el hash con comparación de tiempo constante. No devuelve passwordHash.
4. Crea una Session en PostgreSQL y firma un JWT HS256 de una hora. El identificador único de la sesión (jti) y el usuario (sub) vinculan el token a la fila. Verifica firma, algoritmo, issuer, audience, expiración y que la sesión siga activa.
5. Envía el JWT únicamente en una cookie HttpOnly, SameSite=Strict. Secure puede activarse con HTTPS; no se guarda el token en localStorage. Verifica origen y cabecera no simple para las mutaciones; no abre CORS.
6. El middleware de autorización recupera el usuario de Session, luego cada query WatchedProduct aplica su userId.
7. Logout elimina la sesión y borra la cookie; una copia del JWT deja de dar acceso. Las sesiones caducan tanto por JWT como por la fecha guardada en base.

## Aprendizaje

Autenticación responde «¿quién eres?». Autorización responde «¿qué acciones puedes realizar?». Un usuario autenticado no tiene por ello permiso para leer o modificar los favoritos de otra cuenta.

## Limitaciones del entorno local

- No hay verificación de correo ni recuperación de contraseña, segundo factor o comprobación de contraseñas filtradas.
- El rate limiter está en memoria de un proceso; para despliegue real, usar un almacén compartido y configurar correctamente el proxy.
- El servidor escucha en loopback por defecto. COOKIE_SECURE=false solo para desarrollo local sin HTTPS.
- Se usa Prisma 6.12.0 por compatibilidad temporal. Actualizar a una versión mantenida antes de ponerlo en producción.
- JWT_SECRET es un secreto de 32 bytes aleatorios representados en 64 caracteres hexadecimales; no reutilizar ni compartir. Rotarlo invalida los JWT anteriores.
- Las sesiones expiradas se rechazan y se limpian para el usuario al volver a autenticarse; incorporar mantenimiento global al operar en producción.

Referencias técnicas:
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
