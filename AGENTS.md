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

## 6. Estándar Profesional de Auto-QA Obligatorio
Esta regla aplica en **todas las tareas futuras, sin excepción**. No te limites a verificar únicamente lo que el usuario menciona; debes auditar proactivamente estas **8 dimensiones** en cada entrega antes de decir "listo":

1. **Principio de Evidencia Real (Cero Asunciones):**
   - Que compile (`typecheck`, `build`) o pasen tests unitarios **NO** significa que funcione.
   - Verifica el comportamiento real en navegador (DOM, estilos computados, red y base de datos). Si algo no pudiste probarlo en ejecución real, decláralo explícitamente como **`NO VERIFICADO`** en lugar de marcarlo como `PASS`.
2. **Auditoría Visual, Responsive y Colisiones (`390x844` y `1440x900`):**
   - Cero desbordamiento horizontal (`scrollWidth <= innerWidth`).
   - Hit-testing real en botones/inputs clave: ningún elemento fijo o flotante (drawers, dropdowns, sticky bars, FABs, toasts) puede tapar ni interceptar clics de otro elemento.
   - Áreas táctiles cómodas en móvil (mínimo `40–44px`), sin encabezados inflados ni textos cortados o duplicados.
   - Todo modal/drawer debe bloquear el scroll del fondo, cerrarse con `Escape` y al tocar el backdrop.
3. **Matriz de los 5 Estados en cada pantalla/componente:**
   - **Loading:** sin parpadeos bruscos ni spinners infinitos.
   - **Empty:** con 0 datos (0 reseñas, 0 ventas, carrito vacío, sin resultados) no debe mostrar bloques rotos ni vacíos.
   - **Error:** ante fallos de red (`500`) o validación (`400`), mostrar mensaje claro y recuperable sin pantalla blanca.
   - **Success:** feedback visual claro y estado actualizado.
   - **Edge cases:** textos muy largos, cantidades extremas, doble clic rápido (evitar race conditions o envíos duplicados).
4. **Temas (Light/Dark), Contraste y Accesibilidad:**
   - Probar emulando OS en `colorScheme: 'dark'` y `'light'`.
   - Verificar con `getComputedStyle` que el cambio de tema altera colores reales (fondo, tarjetas, inputs, texto) y mantiene contraste legible en toda la app.
   - Botones de solo ícono deben tener `aria-label` y foco visible.
5. **Persistencia, Navegación y Regresión (Smoke Test):**
   - Recargar la página (`F5`) debe conservar sesión, carrito, tema elegido y filtros de URL sin perder estado.
   - Botones Atrás/Adelante del navegador deben funcionar correctamente.
   - Al tocar un módulo, correr un smoke test rápido del flujo crítico completo (`Home → PLP → PDP → Carrito → Checkout → Cuenta → BM`) para asegurar cero regresiones.
6. **Consola, Red, Media y Rendimiento:**
   - Cero `console.error` y cero `pageerror` no capturados.
   - Cero peticiones HTTP `4xx`/`5xx` inesperadas y sin llamadas duplicadas innecesarias al montar componentes.
   - Cero imágenes rotas (`naturalWidth > 0`) en todas las vistas.
7. **Seguridad, Multi-tenant, DB e Higiene:**
   - Aislamiento estricto por `tenant_id` y permisos RBAC (`401`/`403`).
   - Correr `db:status:dev` antes de probar; **NUNCA** migrar `dev` ni `prod` sin autorización explícita del usuario en ese mismo turno.
   - Limpiar al 100% los datos de prueba en `dev`; **NUNCA** tocar `heccom-prod`.
8. **Regla de Aprendizaje Continuo (Post-Mortem):**
   - Cada vez que el usuario reporte un bug que se le pasó al QA, además de corregirlo, debes identificar la **CLASE GENERAL** del error (ej. colisión de `z-index`, override de CSS del SO, estado desincronizado) y revisar todo el proyecto buscando si ese mismo patrón falla en otras pantallas.
9. **Reporte obligatorio:**
   - Incluir siempre al final de la respuesta una sección **"Resultados de Auto-QA"** con cada caso probado y su estado (`PASS` / `FAIL` / `NO VERIFICADO`).

## 7. Regla de Migraciones de Base de Datos (Autorización Explícita)
- **NUNCA** ejecutar `npm run db:migrate:dev` ni `npm run db:migrate:prod` sin **autorización explícita del usuario en ese mismo turno**.
- **Siempre correr primero** `npm run db:status:dev` (o `npm run db:status:prod`), mostrar los archivos pendientes y preguntar textualmente:
  > *"¿Me autorizas ejecutar [archivos] en [entorno]?"*
- Para producción, `db:migrate:prod` exige además el flag `-- --confirm-prod`.
