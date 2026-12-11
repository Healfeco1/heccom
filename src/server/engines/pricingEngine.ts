import type { CatalogIndex } from '../db/catalogIndex.js';
import { getOnlineVariants } from '../db/catalogIndex.js';
import type { CatalogProduct } from '../db/catalogTypes.js';
import type { ProductPrice } from '../../shared/types/index.js';
import { buildProductPrice } from '../models/productTileModel.js';

export interface ResolvedPricing {
  listCents: number | null;
  saleCents: number | null;
  effectiveCents: number;
  /** `true` si el precio es el mínimo entre variantes con precios distintos. */
  priceFrom: boolean;
}

function effectiveOf(list: number | null, sale: number | null): number {
  return sale !== null && (list === null || sale < list) ? sale : (list ?? 0);
}

/**
 * Engine de precios: resuelve `list` y `sale` (pricebooks) por producto.
 * Un `master` toma el precio de su variante más barata ("desde").
 */
export class PricingEngine {
  public resolveVariantPricing(index: CatalogIndex, productId: string): ResolvedPricing {
    const product = index.byId.get(productId);
    const ownPrice = index.snapshot.prices[productId];
    const masterPrice =
      product?.type === 'variation' && product.masterId
        ? index.snapshot.prices[product.masterId]
        : undefined;

    const list = ownPrice?.listCents ?? masterPrice?.listCents ?? null;
    const sale =
      ownPrice?.listCents !== null && ownPrice?.listCents !== undefined
        ? ownPrice.saleCents ?? null
        : ownPrice?.saleCents ?? masterPrice?.saleCents ?? null;

    return {
      listCents: list,
      saleCents: sale,
      effectiveCents: effectiveOf(list, sale),
      priceFrom: false,
    };
  }

  public resolveProductPricing(index: CatalogIndex, product: CatalogProduct): ResolvedPricing {
    if (product.type !== 'master') {
      return this.resolveVariantPricing(index, product.id);
    }

    const variants = getOnlineVariants(index, product).map((variant) =>
      this.resolveVariantPricing(index, variant.id)
    );
    if (variants.length === 0) {
      return { listCents: null, saleCents: null, effectiveCents: 0, priceFrom: false };
    }

    const cheapest = variants.reduce((min, v) => (v.effectiveCents < min.effectiveCents ? v : min));
    const priceFrom = variants.some((v) => v.effectiveCents !== cheapest.effectiveCents);
    return { ...cheapest, priceFrom };
  }

  public getProductPrice(
    index: CatalogIndex,
    productId: string,
    options: { currency?: string; locale?: string } = {}
  ): ProductPrice {
    const pricing = this.resolveVariantPricing(index, productId);
    return buildProductPrice(pricing.listCents, pricing.saleCents, options.currency, options.locale);
  }
}

export const pricingEngine = new PricingEngine();
