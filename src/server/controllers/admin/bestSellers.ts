import type { NextFunction, Request, Response } from 'express';
import { getDisImageUrl } from '../../../shared/helpers/disImageHelper.js';
import { formatSoldCount } from '../../../shared/helpers/soldCountFormatter.js';
import { loadCatalogIndex } from '../../engines/productEngine.js';
import { loadTenantSalesMetrics } from '../../engines/salesMetricsEngine.js';
import { inventoryEngine } from '../../engines/inventoryEngine.js';
import { pricingEngine } from '../../engines/pricingEngine.js';
import { AppError } from '../../middlewares/errorHandler.js';

/**
 * GET /api/admin/catalog/best-sellers
 * Devuelve el ranking de productos más vendidos del tenant con unidades vendidas,
 * ingresos totales, posición global y posición dentro de su categoría.
 */
export async function listAdminBestSellers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.tenantId || !req.tenantSettings) {
      throw new AppError(400, 'TENANT_REQUIRED', 'Tenant no resuelto');
    }

    const categorySlug =
      typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    const index = await loadCatalogIndex(req.tenantId);
    const sales = await loadTenantSalesMetrics(req.tenantId, index, { forceRefresh });

    const categories = [...index.snapshot.categories]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({ id: c.id, slug: c.slug, name: c.name }));

    const rows = sales.rankedProducts
      .map((metric) => {
        const product = index.byId.get(metric.productId);
        if (!product) return null;

        const catIds = index.snapshot.productCategories[product.id] ?? [];
        const productCats = catIds
          .map((cid) => index.categoriesById.get(cid))
          .filter((c): c is NonNullable<typeof c> => Boolean(c));

        if (categorySlug && !productCats.some((c) => c.slug === categorySlug)) {
          return null;
        }
        if (
          q &&
          !product.name.toLowerCase().includes(q) &&
          !product.sku.toLowerCase().includes(q)
        ) {
          return null;
        }

        const pricing = pricingEngine.resolveProductPricing(index, product);
        const inventory = inventoryEngine.getProductInventory(index, product);
        const categoryRank = categorySlug
          ? (() => {
              const cat = productCats.find((c) => c.slug === categorySlug);
              const pos = metric.ranksByCategory[categorySlug];
              return cat && pos
                ? { position: pos, categorySlug: cat.slug, categoryName: cat.name }
                : metric.bestCategoryRank;
            })()
          : metric.bestCategoryRank;

        return {
          productId: product.id,
          slug: product.slug,
          sku: product.sku,
          name: product.name,
          imageUrl: getDisImageUrl(product.primaryImagePath, 'thumb'),
          isOnline: product.isOnline,
          inStock: inventory.inStock,
          ats: inventory.ats,
          perpetual: inventory.perpetual,
          priceCents: pricing.saleCents ?? pricing.listCents ?? 0,
          soldCount: metric.soldCount,
          soldLabel: formatSoldCount(metric.soldCount),
          revenueCents: metric.revenueCents,
          globalRank: metric.globalRank,
          categoryRank,
          isBestSeller: metric.isBestSeller,
          categories: productCats.map((c) => ({ slug: c.slug, name: c.name })),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const totalUnitsSold = rows.reduce((sum, r) => sum + r.soldCount, 0);
    const totalRevenueCents = rows.reduce((sum, r) => sum + r.revenueCents, 0);

    res.json({
      currency: req.tenantSettings.currency ?? 'MXN',
      summary: {
        productsWithSales: rows.length,
        totalUnitsSold,
        totalRevenueCents,
      },
      categories,
      items: rows,
    });
  } catch (error) {
    next(error);
  }
}
