import { getDisImageUrl } from '../../shared/helpers/disImageHelper.js';
import { resolveProductImages } from '../../shared/helpers/resolveProductImages.js';
import type {
  CartItem,
  CartViewModel,
  FulfillmentMethod,
} from '../../shared/types/index.js';
import type { CatalogIndex } from '../db/catalogIndex.js';
import type { StoredCart } from '../db/cartRepository.js';
import { inventoryEngine } from '../engines/inventoryEngine.js';
import { pricingEngine } from '../engines/pricingEngine.js';
import { promoEngine } from '../engines/promoEngine.js';
import { formatCurrency } from './productTileModel.js';

export interface BuildCartOptions {
  currency?: string;
  locale?: string;
  shippingCents?: number;
  freeShippingMinCents?: number | null;
  maxOrderQty?: number;
}

export function buildEmptyCartViewModel(
  cartId: string,
  currency = 'MXN',
  locale = 'es-MX',
  fulfillmentMethod: FulfillmentMethod | null = null
): CartViewModel {
  const zero = formatCurrency(0, currency, locale);
  return {
    id: cartId,
    itemCount: 0,
    items: [],
    appliedCouponCodes: [],
    appliedDiscounts: [],
    fulfillmentMethod,
    totals: {
      currency,
      subtotalCents: 0,
      discountCents: 0,
      shippingCents: 0,
      totalCents: 0,
      formattedSubtotal: zero,
      formattedDiscount: zero,
      formattedShipping: zero,
      formattedTotal: zero,
    },
  };
}

/**
 * Construye el ViewModel completo del carrito (`/api/cart`) resolviendo precios
 * desde `pricingEngine`, stock `ATS` desde `inventoryEngine`, imágenes `thumb` (150px WebP)
 * vía `disImageHelper` y descuentos/cupones vía `promoEngine`.
 */
export async function buildCartViewModel(
  cart: StoredCart,
  index: CatalogIndex,
  options: BuildCartOptions = {}
): Promise<CartViewModel> {
  const currency = options.currency ?? 'MXN';
  const locale = options.locale ?? 'es-MX';
  const baseShippingCents = Math.max(0, options.shippingCents ?? 0);
  const maxOrderQty = options.maxOrderQty ?? 10;

  if (cart.items.length === 0) {
    return buildEmptyCartViewModel(cart.id, currency, locale, cart.fulfillmentMethod);
  }

  const resolvedItems: CartItem[] = [];
  for (const storedItem of cart.items) {
    const product = index.byId.get(storedItem.productId);
    if (!product || !product.isOnline) continue;

    const master = product.masterId ? index.byId.get(product.masterId) : null;
    const pricing = pricingEngine.resolveVariantPricing(index, product.id);
    const inventory = inventoryEngine.getVariantInventory(index, product.id);
    const unitPriceCents = pricing.effectiveCents;
    const lineTotalCents = unitPriceCents * storedItem.quantity;
    const productMedia = (index.mediaByProduct.get(product.id) ?? []).filter(
      (m) => m.type === 'image'
    );
    const masterMedia = master
      ? (index.mediaByProduct.get(master.id) ?? []).filter((m) => m.type === 'image')
      : [];
    const resolvedImages = resolveProductImages(
      { media: productMedia, variationAttributes: product.variationAttributes },
      { media: masterMedia }
    );
    const imagePath =
      resolvedImages.images[0]?.path ??
      product.primaryImagePath ??
      master?.primaryImagePath ??
      null;

    resolvedItems.push({
      id: storedItem.id,
      productId: product.id,
      sku: product.sku,
      slug: master?.slug ?? product.slug,
      name: master ? master.name : product.name,
      quantity: storedItem.quantity,
      imagePath,
      thumbUrl: getDisImageUrl(imagePath, 'thumb'),
      unitPriceCents,
      lineTotalCents,
      formattedUnitPrice: formatCurrency(unitPriceCents, currency, locale),
      formattedLineTotal: formatCurrency(lineTotalCents, currency, locale),
      maxAvailable: inventory.perpetual
        ? maxOrderQty
        : Math.min(maxOrderQty, inventory.ats),
      inStock: inventory.perpetual || inventory.ats >= storedItem.quantity,
      variationAttributes:
        Object.keys(product.variationAttributes).length > 0
          ? product.variationAttributes
          : undefined,
    });
  }

  const subtotalCents = resolvedItems.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const promoResult = await promoEngine.evaluateCartDiscounts({
    tenantId: cart.tenantId,
    items: resolvedItems,
    couponCodes: cart.appliedCoupons,
    shippingCents: baseShippingCents,
    currency,
    locale,
  });

  const discountCents = promoResult.orderDiscountCents;
  const effectiveSubtotalCents = Math.max(0, subtotalCents - discountCents);
  const freeMin =
    typeof options.freeShippingMinCents === 'number' && options.freeShippingMinCents > 0
      ? options.freeShippingMinCents
      : null;
  const qualifiesFreeShipping = freeMin !== null && effectiveSubtotalCents >= freeMin;
  const shippingCents = qualifiesFreeShipping
    ? 0
    : Math.max(0, baseShippingCents - promoResult.shippingDiscountCents);
  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);
  const itemCount = resolvedItems.reduce((sum, item) => sum + item.quantity, 0);

  return {
    id: cart.id,
    itemCount,
    items: resolvedItems,
    appliedCouponCodes: cart.appliedCoupons,
    appliedDiscounts: promoResult.appliedDiscounts,
    fulfillmentMethod: cart.fulfillmentMethod,
    totals: {
      currency,
      subtotalCents,
      discountCents,
      shippingCents,
      totalCents,
      formattedSubtotal: formatCurrency(subtotalCents, currency, locale),
      formattedDiscount: formatCurrency(discountCents, currency, locale),
      formattedShipping: formatCurrency(shippingCents, currency, locale),
      formattedTotal: formatCurrency(totalCents, currency, locale),
    },
  };
}
