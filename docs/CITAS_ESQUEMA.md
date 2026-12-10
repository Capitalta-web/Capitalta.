# Citas: esquema de producción, sesión y service role

> Documento del PR #7 (borrador). Antes de fusionar, confirmar el esquema real de `citas` en producción:
>
> ```sql
> SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='citas' ORDER BY ordinal_position;
> ```

## Esquema esperado

`citas (id uuid, solicitud_id uuid not null, analista_id uuid, fecha_hora timestamp not null)`.

- `fecha_hora` es `timestamp` **sin zona**: se guarda la hora de pared de America/Mexico_City (`YYYY-MM-DDTHH:MM:SS`).
- `solicitud_id` sale del body y se valida contra la sesión (la solicitud debe ser del usuario).
- `analista_id` solo lo asigna un admin; para un cliente se ignora.

## Autorización de `/api/citas`

| Método | Reglas |
| --- | --- |
| `POST` | Rate limit por IP (5/min) → sesión (401/503) → cuerpo ≤ 8 KB (413/400) → validación → la solicitud debe ser del usuario o ser admin (403) → insert. |
| `GET` | Sesión (401/503). `solicitud_id`: del usuario o admin (403). `cliente_id`: el propio usuario o admin (403). |

Las lecturas y la comprobación de propiedad usan el cliente **con la sesión del usuario** (anon key + cookies), así que RLS actúa como segunda capa.

## Insert con service role (desactivado por defecto)

En el backup de producción solo aparece una política `SELECT` sobre `citas` (`capitalta-backup-20261010/01_politicas_antes.sql:3`).
Si no existe política `INSERT`, el insert con el cliente del usuario falla con RLS (el endpoint responde 403 «No hay permiso para registrar la cita»).

Para no cambiar políticas en este PR, el insert con service role queda **preparado pero apagado**:

```env
CITAS_INSERT_WITH_SERVICE_ROLE=true
SUPABASE_SERVICE_ROLE_KEY=<ya configurada en el servidor>
```

- Con `true`, el insert se hace con `createSupabaseServerClient({ admin: true })`, **solo después** de validar sesión, cuerpo, rate limit y propiedad de la solicitud (o rol admin). Un cliente jamás puede elegir `analista_id`.
- Con cualquier otro valor (o sin definir) se usa el cliente del usuario y RLS decide.
- Si está en `true` y falta la service role, responde 503.
- La variable **no** está en `.env.example` para no chocar con el PR #5; agregarla ahí al rebasar.

## Archivos copiados temporalmente del PR #5

Este PR sale de `main`, que no tiene los helpers de seguridad. Se copiaron **sin cambios** (mismos nombres y rutas que en `security/app-hardening-v3`, commit `3f63077`) para que el rebase sea trivial; al rebasar sobre el #5 se descartan estas copias:

`src/utils/auth/serverAuth.js`, `src/utils/auth/roles.js`, `src/utils/auth/apiGuards.js`, `src/utils/security/rateLimit.js`, `src/utils/http/body.js`, `src/utils/http/serverError.js`, `src/utils/documentos/paths.js`.

Archivo propio de este PR (no existe en el #5): `src/utils/auth/userClient.js` (cliente de Supabase con la sesión del usuario).
