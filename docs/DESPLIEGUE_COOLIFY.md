# Despliegue en Coolify con Docker

## Requisitos

- Un repositorio Git accesible para Coolify.
- Coolify con acceso al repositorio (GitHub App o deploy key).
- La imagen se construye con `node:22-bookworm-slim` y Yarn 4.12.0 vía Corepack (no hace falta instalar nada en el servidor).
- `Dockerfile` y `yarn.lock` en la raíz del repositorio.

## Creación de la aplicación

1. En Coolify, crea una nueva aplicación desde el repositorio.
2. Selecciona **Dockerfile** como Build Pack.
3. Usa el `Dockerfile` de la raíz del repositorio.
4. Configura el puerto interno como `3000`.
5. Configura `/api/health` como endpoint de healthcheck.
6. Registra las variables de `.env.example`.
7. Marca todas las variables `NEXT_PUBLIC_*` como **Build Variable** en Coolify.
8. Mantén las variables secretas y de servicio como variables de runtime.
9. Despliega y revisa los logs de construcción y arranque.

Las variables `NEXT_PUBLIC_*` quedan incrustadas en el bundle durante el build.
Las demás se leen al iniciar el contenedor. No expongas secretos de servidor como build args.

El build falla a propósito si faltan `NEXT_PUBLIC_SUPABASE_URL` o `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
La imagen usa `TZ=America/Mexico_City`.

## Dominio y HTTPS

Asigna el dominio en Coolify. Traefik gestionará el proxy y el certificado TLS.
La aplicación ya envía `Strict-Transport-Security`; conserva HTTPS habilitado.
La CSP se calcula durante el build a partir de las variables públicas configuradas.

## Tareas programadas (opcional)

Hoy no hay `vercel.json`, así que en Vercel tampoco corre ningún cron. Si se quieren los resúmenes
por correo, crea dos **Scheduled Tasks** en Coolify (se ejecutan dentro del contenedor, que no trae `curl`):

```bash
node -e "fetch('http://127.0.0.1:3000/api/notifications/daily-summary',{method:'POST',headers:{Authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>process.exit(r.ok?0:1))"
```

y lo mismo con `weekly-summary`. Ambas rutas son `POST` y exigen `CRON_SECRET`.

## Diferencias con Vercel

- Speed Insights no se renderiza fuera de Vercel.
- No hay Vercel Cron: si se quieren resúmenes, usar Scheduled Tasks de Coolify (ver arriba).
- Las previews por pull request se configuran por separado.
- `VERCEL` no existe fuera de Vercel: la CSP deja fuera los orígenes de Vercel (Speed Insights, barra de previews).
- El healthcheck (`HEALTHCHECK` del Dockerfile y `/api/health`) no pasa por el proxy de sesión ni consulta Supabase.

## Prueba local sin Docker

```bash
NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... yarn build && cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/ && node .next/standalone/server.js
```

La aplicación quedará disponible en `http://localhost:3000`.

## Límites conocidos

La IP del cliente para el rate limit sale del último salto de `X-Forwarded-For`, que agrega Traefik.

- **Traefik directo (Coolify):** deja `TRUSTED_PROXY_HOPS` vacío o en `1`, y no definas `CLIENT_IP_HEADER`.
- **Cloudflare delante de Traefik:** define `CLIENT_IP_HEADER=cf-connecting-ip` (Cloudflare siempre lo sobrescribe con la IP real).
  - `TRUSTED_PROXY_HOPS=2` y `CLIENT_IP_HEADER=cf-connecting-ip` solo son confiables si el origen está **cerrado a los rangos de IP de Cloudflare**
    (<https://www.cloudflare.com/ips/>), con el firewall o las reglas del VPS aceptando solo esas IPs en 80/443.
    Si el origen acepta conexiones directas, cualquiera puede saltarse Cloudflare y falsificar `cf-connecting-ip` y `X-Forwarded-For`.
- Si `X-Forwarded-For` trae menos entradas que `TRUSTED_PROXY_HOPS`, se descarta y la petición cuenta como `unknown`:
  todas esas peticiones comparten un mismo contador.
- No uses `CLIENT_IP_HEADER=x-forwarded-for`: si lo haces, se toma el último valor de la lista, nunca el primero.

El rate limit se mantiene en memoria por instancia. Con una réplica funciona igual o mejor
que en serverless. Con varias réplicas, cada una cuenta por separado.

## Rollback

En Coolify, vuelve a desplegar la imagen anterior conservada en el historial.
Verifica `/api/health`, las cabeceras de seguridad y las funciones críticas tras el cambio.
