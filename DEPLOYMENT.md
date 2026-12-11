# Guía de Despliegue — Heccom v1.0 (Supabase + Vercel)

Heccom opera con **un solo repositorio** y dos entornos aislados en Supabase + Vercel:

| Rama Git | Entorno Vercel | Proyecto Supabase | Dominio sugerido |
| :--- | :--- | :--- | :--- |
| `develop` | **Preview** | `heccom-dev` | `*.dev.heccom.mx` (o URL de Preview) |
| `main` | **Production** | `heccom-prod` | `*.heccom.mx` |

---

## 1. Configuración inicial en Supabase (`heccom-dev` y `heccom-prod`)

Ejecuta los pasos en este orden exacto dentro del **SQL Editor** de Supabase (con rol `postgres` / `service_role`):

1. **Esquema consolidado v1.0:**
   Ejecuta completo el archivo [`supabase/migrations/001_initial_schema.sql`](./supabase/migrations/001_initial_schema.sql).
   - Crea las 32 tablas multi-tenant, índices compuestos por `tenant_id`, funciones RPC atómicas (`reserve_inventory_ats`, `release_inventory_ats`) y políticas RLS estrictas.
2. **Carga inicial de datos (Seed 1:1):**
   Ejecuta completo [`supabase/seed.sql`](./supabase/seed.sql).
   - Es 100% idempotente (`ON CONFLICT (...) DO UPDATE`) y envuelto en `BEGIN; ... COMMIT;`.
   - Para regenerarlo desde local en cualquier momento: `npm run seed:generate`.
3. **Bucket de Supabase Storage:**
   - En **Storage → Buckets**, crea un bucket público con el nombre de tu entorno:
     - En `heccom-dev`: **`heccom-dev`**
     - En `heccom-prod`: **`heccom-prod`**
   - Estructura automática de carpetas que usa el backend:
     - `<tenant_slug>/media/<archivo>` (Media Library, productos, avatares, banners)
     - `<tenant_slug>/feedback/<archivo>` (capturas y videos de tickets QA)
   - *Opcional:* Si deseas migrar los activos de demostración de `public/demo/` a Supabase Storage, sube las carpetas `fitnessqueenmx/`, `partnerco/` y `probiosaludable/` al bucket de tu entorno (`heccom-dev` / `heccom-prod`).

---

## 2. Variables de Entorno en Vercel

En **Vercel → Project Settings → Environment Variables**, asigna cada conjunto de credenciales según el entorno:

### Production (rama `main` → `heccom-prod`)
- `APP_ENV` = `production`
- `NODE_ENV` = `production`
- `BASE_DOMAIN` = `heccom.mx`
- `DEV_MOCK_TENANT` = `false`
- `SUPABASE_URL` = URL del proyecto `heccom-prod`
- `SUPABASE_ANON_KEY` = Anon Key de `heccom-prod`
- `SUPABASE_SERVICE_ROLE_KEY` = Service Role Key de `heccom-prod`
- `SUPABASE_STORAGE_BUCKET` = `heccom-prod`
- `VITE_SUPABASE_URL` = URL del proyecto `heccom-prod`
- `VITE_SUPABASE_STORAGE_BUCKET` = `heccom-prod`
- `VITE_API_BASE_URL` = `/api`

### Preview (rama `develop` → `heccom-dev`)
- `APP_ENV` = `development`
- `NODE_ENV` = `production`
- `BASE_DOMAIN` = `dev.heccom.mx`
- `DEV_MOCK_TENANT` = `false`
- `SUPABASE_URL` = URL del proyecto `heccom-dev`
- `SUPABASE_ANON_KEY` = Anon Key de `heccom-dev`
- `SUPABASE_SERVICE_ROLE_KEY` = Service Role Key de `heccom-dev`
- `SUPABASE_STORAGE_BUCKET` = `heccom-dev`
- `VITE_SUPABASE_URL` = URL del proyecto `heccom-dev`
- `VITE_SUPABASE_STORAGE_BUCKET` = `heccom-dev`
- `VITE_API_BASE_URL` = `/api`

---

## 3. Verificación post-despliegue

1. Abre `https://<tu-dominio>/api/health` y confirma una respuesta como:
   ```json
   {
     "status": "ok",
     "service": "heccom-api",
     "env": "production",
     "db": "connected",
     "supabaseHost": "<tu-proyecto>.supabase.co",
     "storageBucket": "heccom-prod"
   }
   ```
2. Verifica en `/admin/content/media` que al subir una imagen se guarde en tu bucket (`heccom-dev` o `heccom-prod`) bajo `<tenant_slug>/media/...` y devuelva su URL pública de Supabase Storage.
