import 'dotenv/config';
import cors from 'cors';
import express, { Router } from 'express';
import { adminRouter } from './controllers/admin/index.js';
import * as cartController from './controllers/cart.js';
import * as checkoutController from './controllers/checkout.js';
import * as productController from './controllers/product.js';
import * as reviewsController from './controllers/reviews.js';
import * as searchController from './controllers/search.js';
import { getPublicTenant } from './controllers/tenant.js';
import { cacheControl } from './middlewares/cacheControl.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { tenantResolver } from './middlewares/tenantResolver.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'heccom-api',
      timestamp: new Date().toISOString(),
    });
  });

  const apiRouter = Router();
  apiRouter.use(tenantResolver);

  apiRouter.get('/tenant', cacheControl({ maxAgeSeconds: 60 }), getPublicTenant);

  // Endpoints equivalentes SFRA — Search
  apiRouter.get(
    '/search/show',
    cacheControl({ maxAgeSeconds: 30, staleWhileRevalidateSeconds: 60 }),
    searchController.show
  );
  apiRouter.get(
    '/search/grid',
    cacheControl({ maxAgeSeconds: 30, staleWhileRevalidateSeconds: 60 }),
    searchController.grid
  );
  apiRouter.get(
    '/search/suggestions',
    cacheControl({ maxAgeSeconds: 30 }),
    searchController.suggestions
  );

  // Endpoints equivalentes SFRA — Product (/variation y /:slug/recommendations antes de /:slug)
  apiRouter.get('/product/variation', productController.variation);
  apiRouter.get(
    '/product/:slug/recommendations',
    cacheControl({ maxAgeSeconds: 60 }),
    productController.recommendations
  );
  apiRouter.get('/product/:slug', productController.show);

  // Opiniones de clientes (tienda y producto)
  apiRouter.get('/reviews', cacheControl({ maxAgeSeconds: 30 }), reviewsController.getReviews);
  apiRouter.post('/reviews/:id/helpful', reviewsController.voteHelpful);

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
