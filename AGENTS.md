# Contexto del Proyecto: Heccom (SaaS E-Commerce Multi-Tenant PWA)

**Heccom** es una plataforma SaaS de E-Commerce Multi-Tenant en formato **PWA (Progressive Web App)** para negocios locales (alimentos, ropa, suplementos, etc.), inspirada en los patrones de arquitectura de **Salesforce B2C Commerce (SFRA)** y desarrollo Full Stack PWA. Cada negocio opera bajo su propio subdominio (`tienda.heccom.mx`) compartiendo una sola base de código y una sola base de datos PostgreSQL.

## 1. Stack Tecnológico
- **Frontend:** React + Vite + TypeScript + TailwindCSS + `vite-plugin-pwa` (Service Worker y Web Push Notifications).
- **Backend / API:** Node.js + TypeScript con arquitectura modular por Middlewares, Controllers, Engines y ViewModels.
- **Base de Datos y Storage:** PostgreSQL (Supabase) con Row Level Security (RLS) estricto por `tenant_id` y transformación dinámica de imágenes.

## 2. Requerimientos Funcionales Clave
- **Multi-tenancy:** Un middleware global (`tenantResolver.ts`) resuelve el `tenant_id` y `tenant_settings` leyendo el subdominio (con fallback por header/query para desarrollo en `localhost`).
- **Storefront (`/`):**
  - **PLP:** Filtros, ordenamiento y paginación configurable desde `tenant_settings.plp_page_size` (por defecto `12`). Filtros y página sincronizados en los query params de la URL.
  - **PDP:** Modelo de productos estilo SFCC (`standard`, `master` y `variation` / SKUs), swatches que actualizan precio, inventario (`ATS`) y galería de fotos dinámicamente, más soporte para video corto.
  - **Mini Cart, Carrito y Guest Checkout:** Mini Cart en drawer bajo demanda, carrito completo con cupones/promociones y checkout sin registro obligatorio.
  - **Entrega:** Recoger en tienda (`pickup`) o Envío a domicilio (`delivery`).
  - **Pagos:** Por defecto transferencia, efectivo contra entrega o pago en sucursal (notificando por correo, Web Push y enlace prellenado de WhatsApp al negocio). Opcionalmente (opt-in por tenant), cada negocio puede conectar sus propias credenciales de Stripe o Mercado Pago.
- **Business Manager Lite (`/admin`):**
  - Accesible en `tienda.heccom.mx/admin`, pero aislado con `React.lazy()` en un bundle independiente para que el Storefront público nunca descargue código del admin.
  - Roles por tenant: `owner` y `staff`.
  - Módulos inspirados en el BM de SFCC (diseño mobile-first): Products & Catalogs (`standard`/`master`/`variation`), Inventory (`ATS` y `perpetual`), Pricebooks (`list` y `sale`), Online Marketing (`campaigns`, `promotions`, `coupons`), Orders y Settings (`plp_page_size`, branding, datos bancarios, WhatsApp, pasarelas opt-in).

## 3. Reglas de Arquitectura y Rendimiento
- **Separación estricta por archivos y secciones:** Mantener módulos separados para `PLP`, `PDP`, `MiniCart`, `Cart`, `Checkout`, `Admin`, `Middlewares`, `Controllers`, `Engines` y `ViewModels`.
- **Reutilización de Engines:** Toda la lógica core vive en `src/server/engines/` (`searchEngine`, `productEngine`, `pricingEngine`, `promoEngine`, `inventoryEngine`, `notificationEngine`). `searchEngine.ts` se reutiliza en el PLP, las sugerencias del buscador y el buscador interno del `/admin`.
- **Equivalencia de Endpoints (SFRA):**
  - `GET /api/search/show`, `GET /api/search/grid`, `GET /api/search/suggestions`
  - `GET /api/product/:slug`, `GET /api/product/variation`
  - `GET /api/cart`, `GET /api/cart/minicart`, `POST /api/cart/add`, `PATCH /api/cart/update`, `POST /api/cart/coupon`
  - `POST /api/checkout/place-order`
  - `/api/admin/*`
- **Lazy Loading Integral y DIS:**
  - Code splitting por ruta y componentes pesados.
  - Helper de imágenes estilo DIS (`disImageHelper.ts`) que solicita perfiles WebP dinámicos (`thumb`: 150px, `plp`: 450px, `pdp`: 1000px) con `loading="lazy"` y `decoding="async"`.

## 4. Estructura de Carpetas Obligatoria
```text
src/
├── shared/
│   ├── helpers/disImageHelper.ts
│   └── types/
├── server/
│   ├── middlewares/ (tenantResolver, authAdmin, cacheControl, errorHandler)
│   ├── engines/     (searchEngine, productEngine, pricingEngine, promoEngine, inventoryEngine, notificationEngine)
│   ├── models/      (productTileModel, productFullModel, cartModel, miniCartModel)
│   └── controllers/ (search, product, cart, checkout, admin/*)
└── client/
    ├── core/        (router, store, apiClient, pwa)
    ├── storefront/  (layout, minicart, plp, pdp, cart, checkout)
    └── admin/       (layout, products, inventory, marketing, orders, settings)
```

## 5. Convenciones Técnicas y Estado de Fases
- **Fase 1 (Base arquitectónica y esqueleto):**
  - Proyecto inicializado con Vite + React + TypeScript + TailwindCSS + `vite-plugin-pwa`.
  - Esquema PostgreSQL/Supabase (`supabase/migrations/001_initial_schema.sql`) con índices compuestos por `tenant_id` y RLS estricto (`ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY`).
  - `tenantResolver.ts`, `disImageHelper.ts`, esqueleto de `searchEngine.ts` (respetando `plp_page_size`) y `AppRouter.tsx` con aislamiento total de `/admin` mediante `React.lazy()`.
- **Regla de aislamiento de bundles:** Ningún archivo bajo `src/client/core/` o `src/client/storefront/` debe importar estáticamente desde `src/client/admin/`.
- **Regla de aislamiento de datos (RLS):** Toda tabla multi-tenant incluye `tenant_id NOT NULL` y políticas RLS basadas en `public.current_tenant_id()` / `public.is_tenant_admin(tenant_id)` / `public.is_tenant_owner(tenant_id)`.

## 6. Auto-QA Obligatorio
Esta regla aplica en **todas las tareas futuras, sin excepción**:

1. **Nunca dar una tarea por terminada solo con `typecheck` y `build`.** Compilar no garantiza que funcione.
2. **Probar realmente lo que se acaba de cambiar antes de responder:**
   - **Lógica / helpers:** Ejecutar un script o test con casos válidos e inválidos (casos límite).
   - **Backend / API:** Levantar el servidor local (si no está corriendo) y probar los endpoints modificados con peticiones HTTP reales (`curl` o script), verificando códigos de estado y respuestas.
   - **Frontend / UI:** Si hay herramienta de navegador o Playwright disponible, abrir la vista modificada, probar el flujo completo y revisar que no haya errores en consola ni en red.
3. **Higiene de datos:** Ejecutar pruebas **solo contra `dev`** (nunca contra `prod`) y eliminar cualquier registro de prueba creado durante el QA.
4. **Ciclo de corrección:** Si alguna prueba falla, corregir el código y volver a probar hasta que todo pase.
5. **Reporte obligatorio:** Incluir siempre al final de la respuesta una sección **"Resultados de Auto-QA"** con cada caso probado y su estado (`PASS` / `FAIL`).

## 7. Regla de Migraciones de Base de Datos (Autorización Explícita)
- **NUNCA** ejecutar `npm run db:migrate:dev` ni `npm run db:migrate:prod` sin **autorización explícita del usuario en ese mismo turno**.
- **Siempre correr primero** `npm run db:status:dev` (o `npm run db:status:prod`), mostrar los archivos pendientes y preguntar textualmente:
  > *"¿Me autorizas ejecutar [archivos] en [entorno]?"*
- Para producción, `db:migrate:prod` exige además el flag `-- --confirm-prod`.
