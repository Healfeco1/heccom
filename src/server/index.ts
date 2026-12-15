import { logEnvBanner } from './config/env.js';
import cors from 'cors';
import express, { Router } from 'express';
import { adminRouter } from './controllers/admin/index.js';
import * as cartController from './controllers/cart.js';
import * as checkoutController from './controllers/checkout.js';
import { getPublicContentAsset } from './controllers/content.js';
import { submitFeedback } from './controllers/feedback.js';
import * as productController from './controllers/product.js';
import * as reviewsController from './controllers/reviews.js';
import * as searchController from './controllers/search.js';
import * as storefrontAuthController from './controllers/storefrontAuth.js';
import { getPublicTenant } from './controllers/tenant.js';
import {
  checkSupabaseConnection,
  getStorageBucketName,
  getSupabaseHost,
  validateServerEnv,
} from './db/supabaseClient.js';
import { cacheControl } from './middlewares/cacheControl.js';
import { httpCompression } from './middlewares/compression.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { authRateLimiter } from './middlewares/rateLimit.js';
import { securityHeaders } from './middlewares/securityHeaders.js';
import { tenantResolver } from './middlewares/tenantResolver.js';
import { runStartupSuperAdminBootstrap } from './services/rbac.js';

export function createApp() {
  logEnvBanner();
  validateServerEnv();
  void runStartupSuperAdminBootstrap();
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(cors({ origin: true, credentials: true }));
  app.use(httpCompression());
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', async (_req, res) => {
    const { status: db, error } = await checkSupabaseConnection();
    const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';

    if (db === 'error') {
      console.error('[Health DB Error]', error);
    }

    const dbErrorMessage =
      error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : error != null
          ? String(error)
          : undefined;

    res.json({
      status: db === 'error' ? 'degraded' : 'ok',
      service: 'heccom-api',
      env,
      db,
      ...(env === 'development' && db === 'error' && dbErrorMessage
        ? { dbError: dbErrorMessage }
        : {}),
      supabaseHost: getSupabaseHost(),
      storageBucket: getStorageBucketName(),
      timestamp: new Date().toISOString(),
    });
  });

  const apiRouter = Router();
  apiRouter.use(tenantResolver);

  apiRouter.get(
    '/tenant',
    cacheControl({
      maxAgeSeconds: 30,
      sMaxAgeSeconds: 300,
      staleWhileRevalidateSeconds: 600,
    }),
    getPublicTenant
  );

  // Endpoints equivalentes SFRA — Search
  apiRouter.get(
    '/search/show',
    cacheControl({
      maxAgeSeconds: 30,
      sMaxAgeSeconds: 180,
      staleWhileRevalidateSeconds: 600,
    }),
    searchController.show
  );
  apiRouter.get(
    '/search/grid',
    cacheControl({
      maxAgeSeconds: 30,
      sMaxAgeSeconds: 180,
      staleWhileRevalidateSeconds: 600,
    }),
    searchController.grid
  );
  apiRouter.get(
    '/search/suggestions',
    cacheControl({
      maxAgeSeconds: 30,
      sMaxAgeSeconds: 180,
      staleWhileRevalidateSeconds: 300,
    }),
    searchController.suggestions
  );

  // Endpoints equivalentes SFRA — Product (/variation y /:slug/recommendations antes de /:slug)
  apiRouter.get('/product/variation', productController.variation);
  apiRouter.get(
    '/product/:slug/recommendations',
    cacheControl({
      maxAgeSeconds: 60,
      sMaxAgeSeconds: 300,
      staleWhileRevalidateSeconds: 600,
    }),
    productController.recommendations
  );
  apiRouter.get(
    '/product/:slug',
    cacheControl({
      maxAgeSeconds: 60,
      sMaxAgeSeconds: 300,
      staleWhileRevalidateSeconds: 600,
    }),
    productController.show
  );

  // Opiniones de clientes (tienda, producto e invitación verificada por compra)
  apiRouter.get(
    '/reviews',
    cacheControl({
      maxAgeSeconds: 30,
      sMaxAgeSeconds: 120,
      staleWhileRevalidateSeconds: 300,
    }),
    reviewsController.getReviews
  );
  apiRouter.get(
    '/reviews/invite/:token',
    cacheControl({ maxAgeSeconds: 0, isPrivate: true }),
    reviewsController.getReviewInvite
  );
  apiRouter.post('/reviews/invite/:token', reviewsController.submitReviewInvite);
  apiRouter.post('/reviews/:id/helpful', reviewsController.voteHelpful);

  // Content Assets / Slots públicos
  apiRouter.get('/content/:id', cacheControl({ maxAgeSeconds: 0, isPrivate: true }), getPublicContentAsset);

  // Feedback, Encuesta de Satisfacción y Reporte de Errores (Tickets QA)
  apiRouter.post(
    '/feedback',
    express.raw({ type: 'multipart/form-data', limit: '30mb' }),
    submitFeedback
  );

  // Endpoints equivalentes SFRA — Cart
  apiRouter.get('/cart', cacheControl({ maxAgeSeconds: 0, isPrivate: true }), cartController.getCart);
  apiRouter.get(
    '/cart/minicart',
    cacheControl({ maxAgeSeconds: 0, isPrivate: true }),
    cartController.getMiniCart
  );
  apiRouter.post('/cart/add', cartController.addItem);
  apiRouter.patch('/cart/update', cartController.updateItem);
  apiRouter.post('/cart/coupon', cartController.applyCoupon);

  // Endpoints equivalentes SFRA — Checkout
  apiRouter.post('/checkout/place-order', checkoutController.placeOrder);
  apiRouter.post('/orders', checkoutController.placeOrder);

  // Cuenta de Cliente Storefront (/api/storefront/auth/*, /api/storefront/account/*, /api/storefront/orders/track)
  apiRouter.post('/auth/login', authRateLimiter, storefrontAuthController.loginCustomer);
  apiRouter.post('/storefront/auth/register', authRateLimiter, storefrontAuthController.registerCustomer);
  apiRouter.post('/storefront/auth/login', authRateLimiter, storefrontAuthController.loginCustomer);
  apiRouter.post('/storefront/auth/logout', storefrontAuthController.logoutCustomer);
  apiRouter.post('/storefront/auth/forgot-password', authRateLimiter, storefrontAuthController.forgotPassword);
  apiRouter.post('/storefront/auth/reset-password', authRateLimiter, storefrontAuthController.resetPassword);
  apiRouter.get(
    '/storefront/account/me',
    cacheControl({ maxAgeSeconds: 0, isPrivate: true }),
    storefrontAuthController.getAccountMe
  );
  apiRouter.patch('/storefront/account/me', storefrontAuthController.updateAccountMe);
  apiRouter.get(
    '/storefront/account/orders',
    cacheControl({ maxAgeSeconds: 0, isPrivate: true }),
    storefrontAuthController.getAccountOrders
  );
  apiRouter.post('/storefront/account/addresses', storefrontAuthController.saveAccountAddress);
  apiRouter.patch(
    '/storefront/account/addresses/:addressId',
    storefrontAuthController.saveAccountAddress
  );
  apiRouter.delete(
    '/storefront/account/addresses/:addressId',
    storefrontAuthController.removeAccountAddress
  );
  apiRouter.post('/storefront/orders/track', storefrontAuthController.trackGuestOrder);

  // Business Manager Lite (/api/admin/*)
  apiRouter.use('/admin', adminRouter);

  app.use('/api', apiRouter);
  app.use(errorHandler);

  return app;
}

const isMainEntry =
  process.argv[1] &&
  (process.argv[1].endsWith('/src/server/index.ts') ||
    process.argv[1].endsWith('/dist-server/server/index.js'));

if (isMainEntry) {
  const port = Number(process.env.PORT) || 3001;
  const app = createApp();
  app.listen(port, () => {
    console.log(`[Heccom API] Servidor escuchando en http://localhost:${port}`);
  });
}
